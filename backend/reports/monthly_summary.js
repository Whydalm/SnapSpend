import { one } from '../../db/database.js';

export async function monthlySummary(db, userId, month, currentMonth) {
  const end = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  const months = [];
  for (let index = Math.max(12000, end - 5); index <= end; index++) {
    const key = Math.floor(index / 12) + '-' + String(index % 12 + 1).padStart(2, '0');
    months.push({ month: key, totalCents: 0, receiptCount: 0, groups: [] });
  }
  const byMonth = new Map(months.map(entry => [entry.month, entry]));
  const { rows } = await db.query(`
    SELECT to_char(r.purchase_date, 'YYYY-MM') AS period,
           c.id AS "categoryId", coalesce(c.name, 'Uncategorized') AS name,
           coalesce(c.color, '#64748b') AS color, sum(r.total_cents) AS "totalCents",
           count(*)::int AS "receiptCount"
    FROM receipts r
    LEFT JOIN categories c ON c.id = r.category_id AND c.user_id = r.user_id
    WHERE r.user_id = $1 AND r.purchase_date >= $2 AND r.purchase_date < $3::date + interval '1 month'
    GROUP BY period, c.id, c.name, c.color
    ORDER BY "totalCents" DESC, name, c.id
  `, [userId, months[0].month + '-01', month + '-01']);
  for (const { period, ...group } of rows) {
    group.totalCents = Number(group.totalCents);
    const entry = byMonth.get(period);
    entry.groups.push(group);
    entry.totalCents += group.totalCents;
    entry.receiptCount += group.receiptCount;
  }
  const budget = await one(db, 'SELECT limit_cents FROM budgets WHERE user_id = $1', [userId]);
  const { rows: spendingMonths } = await db.query(`
    SELECT DISTINCT to_char(purchase_date, 'YYYY-MM') AS month
    FROM receipts
    WHERE user_id = $1 AND purchase_date < $2::date + interval '1 month'
    ORDER BY month
  `, [userId, currentMonth + '-01']);
  const monthsWithSpending = spendingMonths.map(row => row.month);
  return {
    ...months.at(-1), months, monthsWithSpending,
    budgetCents: budget?.limit_cents ?? null,
  };
}
