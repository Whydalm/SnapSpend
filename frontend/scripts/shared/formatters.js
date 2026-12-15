export const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
export const percent = new Intl.NumberFormat('en-CA', { style: 'percent', maximumFractionDigits: 1 });

export function localDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

export function parseCadCents(value) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}
