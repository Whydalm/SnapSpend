import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { seedCategories, transaction } from '../../db/database.mjs';
import { cleanText, HttpError, json, readJson } from '../http_helpers.mjs';

const deriveKey = promisify(scrypt);
const sessionSeconds = 7 * 24 * 60 * 60;
const cookieName = 'snapspend_session';

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function tokenFrom(req) {
  const cookie = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='));
  const value = cookie?.slice(cookieName.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

function setCookie(res, token, maxAge) {
  res.setHeader('Set-Cookie', cookieName + '=' + token +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge);
}

function startSession(db, req, res, user) {
  const previous = tokenFrom(req);
  if (previous) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(previous));
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(
    digest(token), user.id, now + sessionSeconds * 1000,
  );
  setCookie(res, token, sessionSeconds);
}

export function requireUser(db, req) {
  const token = tokenFrom(req);
  const user = token && db.prepare(`
    SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE token_hash = ? AND expires_at > ?
  `).get(digest(token), Date.now());
  if (!user) throw new HttpError(401, 'Please sign in.');
  return user;
}

function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function passwordValue(value, maxLength = 128) {
  if (typeof value !== 'string' || value.length < 8 || value.length > maxLength) {
    throw new HttpError(400, 'Password must contain 8 to ' + maxLength + ' characters.');
  }
  return value;
}

function newPassword(data) {
  const password = passwordValue(data.password, 16);
  if (/\s/u.test(password)) throw new HttpError(400, 'Remove spaces from the password.');
  if (!/\p{Lu}/u.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
    throw new HttpError(400, 'Use 8 to 16 characters with an uppercase letter and a special character.');
  }
  if (data.passwordConfirmation !== password) {
    throw new HttpError(400, 'Passwords must match.');
  }
  return password;
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await deriveKey(password, salt, 64);
  return salt + ':' + hash.toString('hex');
}

async function matchesPassword(password, savedHash) {
  const [salt, expected] = savedHash?.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
  const hash = await deriveKey(password, salt, 64);
  return timingSafeEqual(hash, Buffer.from(expected, 'hex')) && Boolean(savedHash);
}

async function updateCredentials(db, req, res, changeEmail) {
  const user = requireUser(db, req);
  const data = await readJson(req);
  const currentPassword = passwordValue(data.currentPassword);
  const email = changeEmail ? emailAddress(data.email) : null;
  const password = changeEmail ? null : newPassword(data);
  const findHash = db.prepare('SELECT password_hash FROM users WHERE id = ?');
  const currentHash = findHash.get(user.id)?.password_hash;
  if (!await matchesPassword(currentPassword, currentHash)) {
    throw new HttpError(403, 'Current password is incorrect.');
  }
  const nextHash = changeEmail ? null : await hashPassword(password);

  const updated = transaction(db, () => {
    requireUser(db, req);
    if (findHash.get(user.id)?.password_hash !== currentHash) {
      throw new HttpError(409, 'Your password changed. Enter your current password and try again.');
    }
    if (changeEmail) {
      const account = db.prepare(`
        UPDATE users SET email = ?
        WHERE id = ? AND NOT EXISTS (SELECT 1 FROM users WHERE email = ? AND id <> ?)
        RETURNING id, name, email
      `).get(email, user.id, email, user.id);
      if (!account) throw new HttpError(409, 'This email is already registered.');
      return account;
    }
    const account = db.prepare('UPDATE users SET password_hash = ? WHERE id = ? RETURNING id, name, email')
      .get(nextHash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, digest(tokenFrom(req)));
    return account;
  });
  return json(res, 200, { user: updated });
}

async function readAuthForm(req, turnstile, action) {
  const data = await readJson(req);
  if (!turnstile) return data;
  const hostname = new URL('http://' + req.headers.host).hostname;
  let verified;
  try {
    verified = await turnstile.verify(data.turnstileToken, action, hostname);
  } catch {
    throw new HttpError(503, 'Human verification is temporarily unavailable. Try again.');
  }
  if (!verified) throw new HttpError(403, 'Complete the human verification and try again.');
  return data;
}

export async function authRoute(db, req, res, pathname, turnstile) {
  if (req.method === 'GET' && pathname === '/api/auth/me') {
    return json(res, 200, { user: requireUser(db, req) });
  }
  if (req.method === 'PUT' && (pathname === '/api/auth/email' || pathname === '/api/auth/password')) {
    return updateCredentials(db, req, res, pathname === '/api/auth/email');
  }
  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const token = tokenFrom(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
    setCookie(res, '', 0);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && pathname === '/api/auth/register') {
    const data = await readAuthForm(req, turnstile, 'register');
    const name = cleanText(data.name, 80, 'Name');
    const email = emailAddress(data.email);
    const passwordHash = await hashPassword(newPassword(data));
    const user = transaction(db, () => {
      const created = db.prepare(`
        INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)
        ON CONFLICT(email) DO NOTHING RETURNING id, name, email
      `).get(name, email, passwordHash);
      if (!created) throw new HttpError(409, 'This email is already registered.');
      seedCategories(db, created.id);
      return created;
    });
    startSession(db, req, res, user);
    return json(res, 201, { user });
  }
  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const data = await readAuthForm(req, turnstile, 'login');
    const email = emailAddress(data.email);
    const password = passwordValue(data.password);
    const record = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
    if (!await matchesPassword(password, record?.password_hash)) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    const user = transaction(db, () => {
      const account = db.prepare('SELECT id, name, email FROM users WHERE id = ? AND email = ? AND password_hash = ?')
        .get(record.id, email, record.password_hash);
      if (!account) throw new HttpError(401, 'Email or password is incorrect.');
      startSession(db, req, res, account);
      return account;
    });
    return json(res, 200, { user });
  }
  throw new HttpError(404, 'Authentication endpoint not found.');
}
