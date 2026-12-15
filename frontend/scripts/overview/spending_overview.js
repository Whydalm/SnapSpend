import { useContext, useState } from 'react';
import { useQuery, Workspace } from '../shared/workspace.js';
import { localDate, money } from '../shared/formatters.js';
import { downloadCsv } from '../shared/csv_download.js';
import { Icon } from '../shared/ui_helpers.js';
import { BudgetPlanner } from '../budget/budget_planner.js';
import { MonthCalendar, useSwipe } from './month_calendar.js';
import { MonthlyComparison } from './monthly_comparison.js';
import { SpendingChart } from './spending_chart.js';

function Summary({ report }) {
  const figures = [
    ['Total spent', money.format(report.totalCents / 100)],
    ['Receipts', report.receiptCount],
    ['Top category', report.groups[0]?.name ?? '—'],
  ];
  return <div id="summary" className="grid" aria-live="polite">
    {figures.map(([name, value]) => <div key={name} className="panel">
      <div className="muted">{name}</div><p className="stat amount">{value}</p>
    </div>)}
  </div>;
}

export function Overview({ hidden }) {
  const { revision, notify, signal, onError } = useContext(Workspace);
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [periodEnd, setPeriodEnd] = useState(month);
  const report = useQuery('/reports/summary?month=' + periodEnd, revision);
  const selected = report?.months.find(entry => entry.month === month);

  function selectMonth(value) {
    if (value > localDate().slice(0, 7) || value < '1000-01') return;
    notify();
    const latestEnd = new Date(value + '-01T00:00:00Z');
    latestEnd.setUTCMonth(latestEnd.getUTCMonth() + 5);
    const end = latestEnd.toISOString().slice(0, 7);
    setPeriodEnd(previous => previous < value ? value : previous > end ? end : previous);
    setMonth(value);
  }

  function exportMonth() {
    const [year, number] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
    const query = new URLSearchParams({ from: month + '-01', to: end < localDate() ? end : localDate() });
    downloadCsv(query, month, signal).catch(onError);
  }

  const swipe = useSwipe(month, selectMonth);
  return <section id="overview-screen" data-screen="overview" aria-labelledby="overview-title" hidden={hidden} {...swipe}>
    <div className="row overview-head">
      <h1 id="overview-title" tabIndex="-1">Spending overview</h1>
      {!hidden && <MonthCalendar month={month} spending={report?.monthsWithSpending ?? []} selectMonth={selectMonth} />}
    </div>
    <p id="month-swipe-hint" className="muted month-swipe-hint">Swipe left or right to change the month.</p>
    {selected && <>
      <Summary report={selected} />
      <div id="overview-details" className="overview-details">
        <section className="panel breakdown" aria-labelledby="spending-title">
          <div className="row report-heading">
            <h2 className="section-title" id="spending-title">Spending by category</h2>
            <button id="month-export" className="secondary" title="Export receipts for the selected month"
              disabled={!selected.receiptCount} onClick={exportMonth}><Icon name="download" />Export CSV</button>
          </div>
          <SpendingChart groups={selected.groups} totalCents={selected.totalCents} />
        </section>
        <BudgetPlanner limit={report.budgetCents} spent={selected.totalCents} />
        <MonthlyComparison history={report.months} selected={selected} selectMonth={selectMonth} />
      </div>
    </>}
  </section>;
}
