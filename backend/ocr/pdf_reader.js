import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'))).replaceAll('\\', '/');

function textRows(items) {
  const words = items.filter(item => item.str?.trim());
  words.sort((a, b) => b.transform[5] - a.transform[5]);
  const rows = [];
  for (const word of words) {
    const row = rows.at(-1);
    if (!row || row.y - word.transform[5] > Math.max(1, word.height * .35)) {
      rows.push({ y: word.transform[5], words: [word] });
    } else row.words.push(word);
  }
  return rows.map(row => {
    row.words.sort((a, b) => a.transform[4] - b.transform[4]);
    let line = '';
    let edge = 0;
    for (const word of row.words) {
      if (line && word.transform[4] - edge > word.height * .1) line += ' ';
      line += word.str;
      edge = word.transform[4] + word.width;
    }
    return line.trim();
  }).join('\n');
}

async function render(page, side) {
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
  return canvas;
}

export async function readPdf(bytes, previewOnly, readImage) {
  const task = getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: root + 'standard_fonts/',
    cMapUrl: root + 'cmaps/',
    wasmUrl: root + 'wasm/',
    useSystemFonts: false, maxImageSize: 24000000, stopAtErrors: true, verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 5) return { error: 'pages' };
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      if (previewOnly) {
        const canvas = await render(page, 1100);
        return { preview: canvas.toBuffer('image/jpeg', 85).toString('base64') };
      }
      const text = textRows((await page.getTextContent()).items);
      if (text.length > 100000) return { error: 'invalid' };
      if (/\d[.,]\d{2}\b/.test(text) && /\p{L}{2}/u.test(text)) {
        pages.push({ text, confidence: 100 });
      } else {
        const canvas = await render(page, 2200);
        const scan = await readImage(canvas.toBuffer('image/png'));
        pages.push(scan.text ? scan : { text, confidence: 0 });
      }
      page.cleanup();
    }
    const join = key => pages.map(page => page[key]).filter(Boolean).join('\n');
    return {
      text: join('text'), itemLines: join('itemLines'), supplementalText: join('supplementalText'),
      confidence: Math.min(...pages.map(page => page.confidence)),
    };
  } catch (error) {
    return { error: error.name === 'PasswordException' ? 'password' : 'invalid' };
  } finally {
    await task.destroy();
  }
}
