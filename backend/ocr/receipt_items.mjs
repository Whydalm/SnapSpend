const itemCode = /^\d{8,14}[:;,."\]]?$/;
const itemPrice = /^(?:\$\s*)?(\d{1,7}\.\d{2})$/;
const totalsLine = /^(?:sub\s*total|grand total|total due|amount due|balance due|total(?=\s*[:$\d])|change due|visa|mastercard|debit card|credit card|cash)\b/i;
const receiptMetadata = /^(?:receipt|invoice|date|transaction|surveys?|www\.|https?:|thank you|store\b|cashier|terminal|rewards?|savings?|discounts?|save\b|hst|gst|pst|tax)\b/i;

export function suggestReceiptItems(text) {
  const items = [];
  const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim());
  for (const [index, line] of lines.entries()) {
    if (totalsLine.test(line)) break;
    if (items.length === 50) break;
    if (receiptMetadata.test(line)) continue;
    const match = line.match(/^(.+?)\s+(\$?\s*\d{1,7}\.\d{2})(?:\s+[A-Z0])?$/i);
    if (!match) continue;
    const unitPrice = itemPrice.exec(match[2])?.[1];
    if (!unitPrice) continue;
    const words = match[1].split(' ');
    const hasCode = itemCode.test(words.at(-1));
    if (hasCode) words.pop();
    const name = words.join(' ').replace(/^[^\p{L}\d]+/u, '').trim();
    if (!name || name.length > 120 || !/\p{L}{2}/u.test(name) || receiptMetadata.test(name)) continue;
    if (!hasCode && (index === 0 || /\b(?:tax|total|tender|change|balance)\b/i.test(name))) continue;
    items.push({ name, quantity: 1, unitPriceCents: Math.round(Number(unitPrice) * 100) });
  }
  return items;
}

export function reconstructItemLines(tsv) {
  const words = tsv.split(/\r?\n/).flatMap(line => {
    const columns = line.split('\t');
    if (columns[0] !== '5' || !columns[11]?.trim()) return [];
    const [left, top, width, height] = columns.slice(6, 10).map(Number);
    return [{ left, right: left + width, y: top + height / 2, height, text: columns[11].trim() }];
  });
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
