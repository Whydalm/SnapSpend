import { createWorker, PSM } from 'tesseract.js';
import english from '@tesseract.js-data/eng';
import { itemRegion, reconstructItemLines, restoreItemPrices, suggestReceiptItems } from './receipt_item_parser.js';
import { receiptCrops } from './image_enhancement.js';

let worker;

async function readImage(bytes) {
  worker ??= await createWorker('eng', 1, {
    langPath: english.langPath, gzip: english.gzip, cacheMethod: 'none', errorHandler() {},
  });
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  const { data } = await worker.recognize(bytes);
  const result = { text: data.text.trim(), confidence: data.confidence };
  if (data.confidence >= 65 && suggestReceiptItems(result.text).length) return result;
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data: sparse } = await worker.recognize(bytes, {}, { text: true, tsv: true });
    result.supplementalText = sparse.text.trim();
    result.itemLines = reconstructItemLines(sparse.tsv ?? '');
    const region = itemRegion(sparse.tsv ?? '');
    const { enhanced, header } = await receiptCrops(bytes, region);
    if (header && data.confidence < 55) {
      const { data: heading } = await worker.recognize(header, {}, { tsv: true });
      result.header = heading.tsv.split('\n').map(line => line.split('\t'))
        .filter(row => row[0] === '5' && Number(row[10]) > 85 && /\p{L}{3}/u.test(row[11]))
        .slice(0, 3).map(row => row[11]).join('\n');
    }
    if (!enhanced) return result;
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const { data: retry } = await worker.recognize(enhanced);
    const text = region ? restoreItemPrices(retry.text.trim(), result.itemLines) : retry.text.trim();
    if (suggestReceiptItems(text).length > suggestReceiptItems(result.itemLines).length) result.itemLines = text;
    if (!region && retry.confidence > data.confidence && text) {
      result.text = text;
      result.confidence = retry.confidence;
    }
  } catch {
    return result;
  }
  return result;
}

process.once('message', async ({ image, type, previewOnly }) => {
  try {
    const bytes = Buffer.from(image, 'base64');
    const result = type === 'application/pdf'
      ? await (await import('./pdf_reader.js')).readPdf(bytes, previewOnly, readImage)
      : await readImage(bytes);
    process.send(result);
  } catch {
    process.send({ error: 'invalid' });
  } finally {
    await worker?.terminate();
    process.disconnect();
  }
});
