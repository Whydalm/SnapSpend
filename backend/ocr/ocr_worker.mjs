import { createWorker, PSM } from 'tesseract.js';
import english from '@tesseract.js-data/eng';
import { reconstructItemLines, suggestReceiptItems } from './receipt_items.mjs';

process.once('message', async ({ image }) => {
  let worker;
  try {
    worker = await createWorker('eng', 1, {
      langPath: english.langPath,
      gzip: english.gzip,
      cacheMethod: 'none',
      errorHandler() {},
    });
    const bytes = Buffer.from(image, 'base64');
    const { data } = await worker.recognize(bytes);
    const text = data.text.trim();
    const primaryItems = suggestReceiptItems(text);
    let supplementalText = '';
    let itemLines = '';
    if (data.confidence < 65 || !primaryItems.length) {
      const supplemental = await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
        .then(() => worker.recognize(bytes, {}, { text: true, tsv: true }))
        .catch(() => null);
      if (supplemental) {
        supplementalText = supplemental.data.text.trim();
        itemLines = reconstructItemLines(supplemental.data.tsv ?? '');
      }
    }
    process.send({ text, confidence: data.confidence, supplementalText, itemLines });
  } catch {
    process.send({ error: true });
  } finally {
    await worker?.terminate();
    process.disconnect();
  }
});
