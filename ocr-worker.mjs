import { createWorker } from 'tesseract.js';
import english from '@tesseract.js-data/eng';

process.once('message', async ({ image }) => {
  let worker;
  try {
    worker = await createWorker('eng', 1, {
      langPath: english.langPath,
      gzip: english.gzip,
      cacheMethod: 'none',
      errorHandler() {
        // Tesseract also rejects the active job. Report it through the catch below.
      },
    });
    const { data } = await worker.recognize(Buffer.from(image, 'base64'));
    process.send({ text: data.text.trim(), confidence: data.confidence });
  } catch {
    process.send({ error: true });
  } finally {
    await worker?.terminate();
    process.disconnect();
  }
});
