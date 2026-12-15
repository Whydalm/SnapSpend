import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { seedCategories } from '../../db/default_categories.js';
import { one, transaction } from '../../db/database.js';
import { cleanText, HttpError, json, readJson } from '../server/http_helpers.js';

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
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (res.req.secure ? '; Secure' : ''));
}

async function startSession(client, req, user) {
  const now = Date.now();
  const token = randomBytes(32).toString('hex');
  const previous = tokenFrom(req);
  await client.query('DELETE FROM sessions WHERE token_hash = $1 OR expires_at <= $2',
    [previous && digest(previous), now]);
  await client.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [digest(token), user.id, now + sessionSeconds * 1000]);
  return token;
}

export async function requireUser(db, req) {
  const token = tokenFrom(req);
  const user = token && await one(db, `
    SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE token_hash = $1 AND expires_at > $2
  `, [digest(token), Date.now()]);
  if (!user) throw new HttpError(401, 'Please sign in.');
  return user;
}

function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.includes('\0') || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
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
  const user = await requireUser(db, req);
  const data = await readJson(req);
  const currentPassword = passwordValue(data.currentPassword);
  const email = changeEmail ? emailAddress(data.email) : null;
  const password = changeEmail ? null : newPassword(data);
  const record = await one(db, 'SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!await matchesPassword(currentPassword, record?.password_hash)) {
    throw new HttpError(403, 'Current password is incorrect.');
  }
  const nextHash = changeEmail ? null : await hashPassword(password);
  const updated = await transaction(db, async client => {
    const locked = await one(client, 'SELECT password_hash FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    await requireUser(client, req);
    if (locked?.password_hash !== record.password_hash) {
      throw new HttpError(409, 'Your password changed. Enter your current password and try again.');
    }
    if (changeEmail) {
      try {
        return await one(client, 'UPDATE users SET email = $1 WHERE id = $2 RETURNING id, name, email', [email, user.id]);
      } catch (error) {
        if (error.code === '23505') throw new HttpError(409, 'This email is already registered.');
        throw error;
      }
    }
    const account = await one(client, 'UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id, name, email',
      [nextHash, user.id]);
    await client.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2',
      [user.id, digest(tokenFrom(req))]);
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

export function registerAuthRoutes(api, db, turnstile) {
  api.get('/auth/me', async (req, res) => {
    return json(res, 200, { user: await requireUser(db, req) });
  });
  api.put('/auth/email', (req, res) => updateCredentials(db, req, res, true));
  api.put('/auth/password', (req, res) => updateCredentials(db, req, res, false));

  api.post('/auth/logout', async (req, res) => {
    const token = tokenFrom(req);
    if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [digest(token)]);
    setCookie(res, '', 0);
    return json(res, 200, { ok: true });
  });

  api.post('/auth/register', async (req, res) => {
    const data = await readAuthForm(req, turnstile, 'register');
    const name = cleanText(data.name, 80, 'Name');
    const email = emailAddress(data.email);
    const passwordHash = await hashPassword(newPassword(data));
    const { user, token } = await transaction(db, async client => {
      const created = await one(client, `
        INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
        ON CONFLICT(email) DO NOTHING RETURNING id, name, email
      `, [name, email, passwordHash]);
      if (!created) throw new HttpError(409, 'This email is already registered.');
      await seedCategories(client, created.id);
      return { user: created, token: await startSession(client, req, created) };
    });
    setCookie(res, token, sessionSeconds);
    return json(res, 201, { user });
  });

  api.post('/auth/login', async (req, res) => {
    const data = await readAuthForm(req, turnstile, 'login');
    const email = emailAddress(data.email);
    const password = passwordValue(data.password);
    const record = await one(db, 'SELECT id, password_hash FROM users WHERE email = $1', [email]);
    if (!await matchesPassword(password, record?.password_hash)) {
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    const { user, token } = await transaction(db, async client => {
      const account = await one(client,
        'SELECT id, name, email FROM users WHERE id = $1 AND email = $2 AND password_hash = $3 FOR UPDATE',
        [record.id, email, record.password_hash]);
      if (!account) throw new HttpError(401, 'Email or password is incorrect.');
      return { user: account, token: await startSession(client, req, account) };
    });
    setCookie(res, token, sessionSeconds);
    return json(res, 200, { user });
  });
}
