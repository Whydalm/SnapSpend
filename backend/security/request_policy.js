import { rateLimit } from 'express-rate-limit';
import { HttpError, json } from '../server/http_helpers.js';

export function publicOrigin(env = process.env) {
  if (env.NODE_ENV !== 'production' && !env.PUBLIC_ORIGIN) return null;
  const origin = env.PUBLIC_ORIGIN?.trim();
  if (!origin || !/^https:\/\/[a-z\d.-]+$/i.test(origin) || new URL(origin).origin !== origin) {
    throw new Error('Set PUBLIC_ORIGIN to the canonical HTTPS origin without a trailing slash.');
  }
  return origin;
}

export function requestPolicy(origin) {
  return function checkRequest(req, res, next) {
    const host = req.headers.host;
    if (origin) {
      if (!req.secure || 'https://' + host !== origin) {
        throw new HttpError(403, 'Use the public HTTPS address.');
      }
      res.set('Strict-Transport-Security', 'max-age=31536000');
    } else if (!host || !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host)) {
      throw new HttpError(403, 'Use the local SnapSpend address.');
    }
    const expectedOrigin = origin ?? 'http://' + host;
    if (!['GET', 'HEAD'].includes(req.method) && (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin !== undefined && req.headers.origin !== expectedOrigin))) {
      throw new HttpError(403, 'Cross-site requests are not accepted.');
    }
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'geolocation=(), microphone=(), payment=()',
    });
    next();
  };
}

export function authLimit() {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => json(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' }),
  });
}
