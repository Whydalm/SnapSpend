import { fork } from 'node:child_process';
import { HttpError } from '../http_helpers.mjs';

export function createRecognizer({ timeoutMs = 45_000 } = {}) {
  let busy = false;

  return async function recognize(image) {
    if (busy) throw new HttpError(429, 'Another photo is being scanned. Try again shortly.');
    busy = true;
    try {
      return await new Promise((resolve, reject) => {
        const child = fork(new URL('./ocr_worker.mjs', import.meta.url), {
          execArgv: [],
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        let settled = false;
        const timer = setTimeout(() => {
          finish(new HttpError(504, 'Scanning took too long. Try a smaller, clearer photo.'));
        }, timeoutMs);

        function finish(error, result) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          child.kill();
          if (error) reject(error);
          else resolve(result);
        }

        child.once('message', result => {
          if (result.error || typeof result.text !== 'string') {
            finish(new HttpError(422, 'Could not read this image. Try a clear JPEG or PNG photo.'));
          } else {
            finish(null, {
              text: result.text, confidence: result.confidence,
              supplementalText: result.supplementalText, itemLines: result.itemLines,
            });
          }
        });
        child.once('error', () => finish(new HttpError(503, 'The scanner could not start. Try again.')));
        child.once('exit', () => {
          finish(new HttpError(422, 'Could not read this image. Try a clear JPEG or PNG photo.'));
        });
        child.send({ image: image.toString('base64') }, error => {
          if (error) finish(new HttpError(503, 'The scanner could not start. Try again.'));
        });
      });
    } finally {
      busy = false;
    }
  };
}
