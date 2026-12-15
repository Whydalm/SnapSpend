import { fork } from 'node:child_process';
import { HttpError } from '../server/http_helpers.js';

export function createRecognizer({ timeoutMs = 45_000 } = {}) {
  let busy = false;

  return async function recognize(image, type = 'image/png', previewOnly = false) {
    if (busy) throw new HttpError(429, 'Another file is being processed. Try again shortly.');
    const unreadable = type === 'application/pdf'
      ? 'Could not read this PDF. Choose a valid PDF without a password.'
      : 'Could not read this image. Try a clear JPEG or PNG photo.';
    busy = true;
    try {
      return await new Promise((resolve, reject) => {
        const child = fork(new URL('./ocr_worker.js', import.meta.url), {
          env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP },
          execArgv: ['--max-old-space-size=384'],
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        });
        let settled = false;
        const timer = setTimeout(() => {
          finish(new HttpError(504, 'Scanning took too long. Try a smaller file.'));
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
          if (result.error === 'pages') return finish(new HttpError(422, 'Choose a PDF with up to 5 pages.'));
          if (result.error === 'password') return finish(new HttpError(422, 'Remove the PDF password before uploading.'));
          if (result.error || typeof result[previewOnly ? 'preview' : 'text'] !== 'string') {
            return finish(new HttpError(422, unreadable));
          }
          finish(null, result);
        });
        child.once('error', () => finish(new HttpError(503, 'The scanner could not start. Try again.')));
        child.once('exit', () => {
          finish(new HttpError(422, unreadable));
        });
        child.send({ image: image.toString('base64'), type, previewOnly }, error => {
          if (error) finish(new HttpError(503, 'The scanner could not start. Try again.'));
        });
      });
    } finally {
      busy = false;
    }
  };
}
