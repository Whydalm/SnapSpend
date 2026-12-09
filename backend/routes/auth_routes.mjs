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

function credentials(data, maxPasswordLength = 128) {
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const password = data.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > maxPasswordLength) {
    throw new HttpError(400, 'Password must contain 8 to ' + maxPasswordLength + ' characters.');
  }
  return { email, password };
}

export async function authRoute(db, req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/auth/me') {
    return json(res, 200, { user: requireUser(db, req) });
  }
  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const token = tokenFrom(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
    setCookie(res, '', 0);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && pathname === '/api/auth/register') {
    const data = await readJson(req);
    const name = cleanText(data.name, 80, 'Name');
    const { email, password } = credentials(data, 16);
    if (!/\p{Lu}/u.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
      throw new HttpError(400, 'Use 8 to 16 characters with an uppercase letter and a special character.');
    }
    if (data.passwordConfirmation !== password) {
      throw new HttpError(400, 'Passwords must match.');
    }
    const salt = randomBytes(16).toString('hex');
    const hash = await deriveKey(password, salt, 64);
    const user = transaction(db, () => {
      const created = db.prepare(`
        INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)
        ON CONFLICT(email) DO NOTHING RETURNING id, name, email
      `).get(name, email, salt + ':' + hash.toString('hex'));
      if (!created) throw new HttpError(409, 'This email is already registered.');
      seedCategories(db, created.id);
      return created;
    });
    startSession(db, req, res, user);
    return json(res, 201, { user });
  }
  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const { email, password } = credentials(await readJson(req));
    const record = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const [salt, expected] = record?.password_hash.split(':') ?? ['00000000000000000000000000000000', '0'.repeat(128)];
    const hash = await deriveKey(password, salt, 64);
    if (!timingSafeEqual(hash, Buffer.from(expected, 'hex')) || !record) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    const user = { id: record.id, name: record.name, email: record.email };
    startSession(db, req, res, user);
    return json(res, 200, { user });
  }
  throw new HttpError(404, 'Authentication endpoint not found.');
}
