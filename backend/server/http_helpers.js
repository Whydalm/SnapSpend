export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(res, status, value) {
  res.status(status).set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }).json(value);
}

export async function readBody(req, maxBytes) {
  if (Number(req.headers['content-length']) > maxBytes) {
    req.resume();
    throw new HttpError(413, 'Request is too large.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      req.resume();
      throw new HttpError(413, 'Request is too large.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export async function readJson(req, maxBytes = 16_384) {
  const contentType = req.headers['content-type']?.split(';')[0]?.trim();
  if (contentType !== 'application/json') {
    throw new HttpError(415, 'Expected a JSON request.');
  }
  const bytes = await readBody(req, maxBytes);
  return parseJson(bytes.toString('utf8'));
}

export function parseJson(text) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object.');
  }
  return body;
}

export function cleanText(value, maxLength, label) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.includes('\0') || result.length > maxLength) {
    throw new HttpError(400, label + ' must contain 1 to ' + maxLength + ' characters.');
  }
  return result;
}
