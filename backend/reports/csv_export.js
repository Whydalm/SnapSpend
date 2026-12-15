function csvText(value) {
  const prefix = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(value) ? "'" : '';
  return '"' + prefix + value.replaceAll('"', '""') + '"';
}

function cad(cents) {
  return (cents / 100).toFixed(2);
}

export async function buildReceiptCsv(db, { sql, values }) {
  const { rows } = await db.query(`
    SELECT r.id, r."purchaseDate", r.merchant, r."categoryName", r."totalCents",
           i.name, i.quantity, i.unit_price_cents AS "unitPriceCents"
    FROM (${sql}) r
    LEFT JOIN receipt_items i ON i.receipt_id = r.id
    ORDER BY r."purchaseDate" DESC, r.id DESC, i.position
  `, values);

  let csv = '\uFEFFReceipt ID,Purchase date,Merchant,Category,Receipt total (CAD),Item,Quantity,Unit price (CAD),Line total (CAD)\r\n';
  let lastReceiptId;
  for (const row of rows) {
    const hasItem = row.name !== null;
    csv += [
      row.id, row.purchaseDate, csvText(row.merchant), csvText(row.categoryName ?? 'Uncategorized'),
      row.id === lastReceiptId ? '' : cad(row.totalCents),
      hasItem ? csvText(row.name) : '', row.quantity ?? '',
      hasItem ? cad(row.unitPriceCents) : '', hasItem ? cad(row.unitPriceCents * row.quantity) : '',
    ].join(',') + '\r\n';
    lastReceiptId = row.id;
  }
  return csv;
}
