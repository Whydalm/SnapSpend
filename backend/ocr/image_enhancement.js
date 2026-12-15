import { createCanvas, loadImage } from '@napi-rs/canvas';

export async function receiptCrops(bytes, region) {
  const image = await loadImage(bytes);
  const left = Math.max(0, region?.left ?? 0);
  const top = Math.max(0, region?.top ?? 0);
  const width = Math.min(image.width, region?.right ?? image.width) - left;
  const height = Math.min(image.height, region?.bottom ?? image.height) - top;
  if (width <= 0 || height <= 0) return {};
  let header;
  if (region && top > region.height * 6) {
    const headerHeight = Math.floor(top / 2);
    const zoom = Math.min(2, 1600 / Math.max(width, headerHeight));
    const crop = createCanvas(Math.ceil(width * zoom), Math.ceil(headerHeight * zoom));
    crop.getContext('2d').drawImage(image, left, 0, width, headerHeight, 0, 0, crop.width, crop.height);
    header = crop.toBuffer('image/png');
  }
  const target = region ? Math.min(4, Math.max(1, Math.round(42 / region.height))) : 2;
  const scale = Math.min(target, 2400 / Math.max(width, height));
  const canvas = createCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image, left, top, width, height, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  const data = pixels.data;
  const stride = w + 1;
  const sums = new Uint32Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[(y * w + x) * 4 + 1];
      sums[(y + 1) * stride + x + 1] = row + sums[y * stride + x + 1];
    }
  }
  const radius = Math.max(10, Math.round(10 * scale));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w, x + radius + 1);
      const total = sums[y1 * stride + x1] - sums[y1 * stride + x0] -
        sums[y0 * stride + x1] + sums[y0 * stride + x0];
      const background = total / ((y1 - y0) * (x1 - x0));
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 240 + (data[i + 1] - background) * 1.7;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return { enhanced: canvas.toBuffer('image/png'), header };
}
