export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }).end(JSON.stringify(value));
}

export async function readJson(req) {
  const contentType = req.headers['content-type']?.split(';')[0]?.trim();
  if (contentType !== 'application/json') {
    throw new HttpError(415, 'Expected a JSON request.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 16_384) {
      req.resume();
      throw new HttpError(413, 'Request is too large.');
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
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
  if (!result || result.length > maxLength) {
    throw new HttpError(400, label + ' must contain 1 to ' + maxLength + ' characters.');
  }
  return result;
}
