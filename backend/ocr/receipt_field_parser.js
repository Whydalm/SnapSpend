const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const monthNumbers = new Map(monthNames.flatMap((name, index) => [
  [name.toLowerCase(), index + 1],
  [name.slice(0, 3).toLowerCase(), index + 1],
]));
monthNumbers.set('sept', 9);

function uniqueValue(values) {
  const distinct = new Set(values.filter(Boolean));
  return distinct.size === 1 ? distinct.values().next().value : null;
}

function merchantName(lines) {
  for (const line of lines.slice(0, 6)) {
    const name = line.replace(/^(?:merchant\s*[:#-]\s*|welcome to\s+)/i, '');
    if (name.length > 120 || !/\p{L}{2}/u.test(name) || /[\\|{}]/.test(name)) continue;
    if (/^(?:receipt|tax invoice|invoice|copy|customer copy|sales receipt|sale|date|transaction|order|cashier|store\s*#|thank you|tel|phone|www\.|https?:|gst|hst|pst|total|subtotal|visa|mastercard)\b/i.test(name)) continue;
    if (/^\d+\s|^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b|@|\b\d{3}[- .]\d{3}[- .]\d{4}\b|\b\d+[.,]\d{2}\b/.test(name)) continue;
    return name;
  }
  return null;
}

function isoDate(year, month, day) {
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  const parsed = new Date(date + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function datesOnLine(line) {
  const dates = [];
  for (const [, year, month, day] of line.matchAll(/\b([1-9]\d{3})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    dates.push(isoDate(year, Number(month), Number(day)));
  }
  for (const [, first, second, year] of line.matchAll(/(?<![\d./-])(\d{1,2})[-/.](\d{1,2})[-/.]([1-9]\d{3})\b/g)) {
    const a = Number(first);
    const b = Number(second);
    if (a > 12 || b > 12 || a === b) {
      dates.push(a > 12 ? isoDate(year, b, a) : isoDate(year, a, b));
    }
  }
  for (const [, month, day, year] of line.matchAll(/\b([a-z]{3,9})\.?\s+(\d{1,2}),?\s+([1-9]\d{3})\b/gi)) {
    if (monthNumbers.has(month.toLowerCase())) dates.push(isoDate(year, monthNumbers.get(month.toLowerCase()), Number(day)));
  }
  for (const [, day, month, year] of line.matchAll(/\b(\d{1,2})\s+([a-z]{3,9})\.?\s+([1-9]\d{3})\b/gi)) {
    if (monthNumbers.has(month.toLowerCase())) dates.push(isoDate(year, monthNumbers.get(month.toLowerCase()), Number(day)));
  }
  return dates;
}

function purchaseDate(lines) {
  const dateLabel = /^(?:(?:purchase|transaction|receipt)\s+)?date\b/i;
  const labeled = lines.flatMap((line, index) => {
    if (!dateLabel.test(line)) return [];
    return /^date\s*[:#-]?$/i.test(line) ? [lines[index + 1] ?? ''] : [line];
  });
  const candidates = labeled.length ? labeled : lines.filter(line => !/\b(?:expires?|expiry|valid until)\b/i.test(line));
  return uniqueValue(candidates.flatMap(datesOnLine));
}

function exactAmount(value) {
  const match = value.match(/^(?:CAD\s*)?(?:(?:CA)?\$\s*)?(\d{1,7}|\d{1,3}(?:,\d{3}){1,2})\.(\d{2})(?:\s*CAD)?$/i);
  if (!match) return null;
  const dollars = match[1].replaceAll(',', '');
  if (dollars.length > 7 || Number(dollars) * 100 + Number(match[2]) === 0) return null;
  return Number(dollars) + '.' + match[2];
}

function totalAmount(lines) {
  const totals = /^(grand t[o0]tal|t[o0]tal due|amount due|balance due|t[o0]tal|amount paid)\b\s*[:=]?\s*(.*)$/i;
  const candidates = new Map([['grand total', []], ['total', []], ['due', []]]);
  for (const [index, line] of lines.entries()) {
    const match = line.match(totals);
    if (!match) continue;
    const label = match[1].toLowerCase().replace('0', 'o');
    const values = candidates.get(label) ?? candidates.get('due');
    const amount = exactAmount(match[2] || lines[index + 1] || '');
    if (amount) values.push(amount);
  }
  for (const values of candidates.values()) {
    if (values.length) return uniqueValue(values);
  }
  return uniqueValue(lines.map(line => {
    const match = line.match(/^((?:CA)?\$?\s*\d[\d,]*\.\d{2})\s+TOTAL PURCHASES?$/i);
    return match ? exactAmount(match[1]) : null;
  }));
}

export function suggestReceiptFields(text) {
  const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return {
    merchant: merchantName(lines),
    purchaseDate: purchaseDate(lines),
    amount: totalAmount(lines),
  };
}
