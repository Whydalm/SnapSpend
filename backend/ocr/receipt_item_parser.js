const itemCode = /^\d{8,14}[:;,."\]]?$/;
const itemPrice = /^(?:\$\s*)?(\d{1,7}\.\d{2})$/;
const totalsLine = /^(?:sub\s*t[o0]tal|grand t[o0]tal|t[o0]tal|amount due|balance due|change due|visa|mastercard|debit card|credit card|cash)\b/i;
const receiptMetadata = /^(?:receipt|invoice|date|transaction|surveys?|www\.|https?:|thank you|store\b|cashier|terminal|rewards?|savings?|discounts?|save\b|hst|gst|pst|tax)\b/i;

export function suggestReceiptItems(text) {
  const items = [];
  const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim());
  for (const [index, line] of lines.entries()) {
    if (totalsLine.test(line)) break;
    if (items.length === 50) break;
    if (receiptMetadata.test(line)) continue;
    const coded = line.match(/^(.+?)\s+\d{8,14}\S{0,2}\s+[^\d$]{0,4}[$s]\s*(\d{1,7})[., ](\d{2})(?:\/\d|[^\d]{0,7})$/u);
    const match = line.match(/^(.+?)\s+(\$?\s*\d{1,7}\.\d{2})(?:\s+[A-Z0])?$/i);
    if (coded) {
      const name = coded[1].replace(/^[^\p{L}\d]+|[^\p{L}\d)]+$/gu, '').trim();
      if (/\p{L}{2}/u.test(name) && name.length <= 120 && !receiptMetadata.test(name)) {
        items.push({ name, quantity: 1, unitPriceCents: Number(coded[2]) * 100 + Number(coded[3]) });
      }
      continue;
    }
    if (!match) continue;
    const unitPrice = itemPrice.exec(match[2])?.[1];
    if (!unitPrice) continue;
    const words = match[1].split(' ');
    const hasCode = itemCode.test(words.at(-1)) || itemCode.test(words[0]);
    if (itemCode.test(words.at(-1))) words.pop();
    if (itemCode.test(words[0])) words.shift();
    let name = words.join(' ').replace(/^[^\p{L}\d]+/u, '').trim();
    let quantity = 1;
    let unitPriceCents = Math.round(Number(unitPrice) * 100);
    const detailed = name.match(/^(.+?)\s+([1-9]\d{0,3})\s*(?:@|x|×)\s*\$?(\d{1,7}\.\d{2})$/i);
    const multiple = name.match(/^([1-9]\d{0,3})\s*[x×]\s+(.+)$/i);
    if (detailed) {
      quantity = Number(detailed[2]);
      const cents = Math.round(Number(detailed[3]) * 100);
      if (cents * quantity !== unitPriceCents) continue;
      name = detailed[1];
      unitPriceCents = cents;
    } else if (multiple) {
      quantity = Number(multiple[1]);
      if (unitPriceCents % quantity) continue;
      unitPriceCents /= quantity;
      name = multiple[2];
    }
    if (!name || name.length > 120 || !/\p{L}{2}/u.test(name) || receiptMetadata.test(name)) continue;
    if (!hasCode && ((index === 0 && quantity === 1) || /\b(?:tax|total|tender|change|balance)\b/i.test(name))) continue;
    items.push({ name, quantity, unitPriceCents });
  }
  return items;
}

function scanWords(tsv) {
  return tsv.split(/\r?\n/).flatMap(line => {
    const columns = line.split('\t');
    if (columns[0] !== '5' || !columns[11]?.trim()) return [];
    const [left, top, width, height] = columns.slice(6, 10).map(Number);
    return [{ left, right: left + width, y: top + height / 2, height, text: columns[11].trim() }];
  });
}

export function itemRegion(tsv) {
  const codes = scanWords(tsv).filter(word => itemCode.test(word.text)).sort((a, b) => a.y - b.y);
  const cluster = codes.filter(word => codes.some(other => other !== word &&
    Math.abs(other.left - word.left) < word.height * 2 && Math.abs(other.y - word.y) < word.height * 4));
  if (cluster.length < 2) return null;
  const height = cluster.map(word => word.height).sort((a, b) => a - b)[Math.floor(cluster.length / 2)];
  return {
    left: Math.min(...cluster.map(word => word.left)) - height * 12,
    right: Math.max(...cluster.map(word => word.right)) + height * 11,
    top: Math.floor(cluster[0].y - height * 2),
    bottom: Math.ceil(cluster.at(-1).y + height * 4),
    height,
  };
}

export function restoreItemPrices(text, sparseLines) {
  const rows = sparseLines.split('\n').filter(Boolean);
  return text.split('\n').map(line => {
    const code = line.match(/\b\d{8,14}/)?.[0];
    if (!code || suggestReceiptItems(line).length) return line;
    const name = line.slice(0, line.indexOf(code)).trim().toLowerCase();
    const matches = rows.filter(row => row.includes(code) || (name.length >= 4 && row.toLowerCase().startsWith(name + ' ')));
    return matches.length === 1 ? matches[0] : line;
  }).join('\n');
}

export function reconstructItemLines(tsv) {
  const words = scanWords(tsv);
  const codes = words.filter(word => itemCode.test(word.text)).sort((a, b) => a.y - b.y);
  return codes.flatMap(code => {
    const line = words.filter(word => Math.abs(word.y - code.y) <= code.height * .85)
      .sort((a, b) => a.left - b.left);
    const prices = line.filter(word => word.left >= code.right && itemPrice.test(word.text));
    if (prices.length !== 1) return [];
    const names = line.filter(word => word.right <= code.left).reverse();
    const parts = [];
    let edge = code.left;
    for (const word of names) {
      if (edge - word.right > code.height * 4) break;
      parts.unshift(word.text);
      edge = word.left;
    }
    return [parts.join(' ') + ' ' + code.text + ' ' + prices[0].text];
  }).join('\n');
}
