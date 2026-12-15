import { useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { money as currency } from '../shared/formatters.js';
import { Swatch } from '../shared/ui_helpers.js';
import { useQuery, Workspace } from '../shared/workspace.js';

const compact = new Intl.NumberFormat('en-CA', { notation: 'compact', maximumFractionDigits: 1 });
const dates = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short', year: 'numeric' });

function label(month) {
  return dates.format(new Date(month + '-01T00:00:00Z'));
}

function changeText(current, previous) {
  const currentTotal = currency.format(current.totalCents / 100);
  if (!previous) return currentTotal + ' spent in ' + label(current.month);
  const past = label(previous.month);
  if (!previous.totalCents) return currentTotal + ' spent in ' + label(current.month) + '. No receipts in ' + past + '.';
  const delta = current.totalCents - previous.totalCents;
  if (!delta) return 'Same spending as ' + past + ' (' + currentTotal + ').';
  const direction = delta > 0 ? ' more' : ' less';
  const percent = Math.abs(delta / previous.totalCents * 100);
  const rate = percent < .1 ? '<0.1' : percent.toFixed(1);
  return currency.format(Math.abs(delta) / 100) + direction + ' than ' + past +
    ' (' + rate + '%). Previous total ' + currency.format(previous.totalCents / 100) + '.';
}

function TotalsTable({ months, categories }) {
  const table = useRef(null);
  useLayoutEffect(() => {
    const target = table.current;
    const scroll = () => { target.scrollLeft = target.scrollWidth; };
    const observer = new ResizeObserver(scroll);
    observer.observe(target);
    scroll();
    return () => observer.disconnect();
  }, [months]);

  return <details id="comparison-details">
    <summary>Totals by category</summary>
    <div ref={table} id="comparison-table" role="region" aria-label="Monthly spending by category" tabIndex="0">
      <table aria-label="Monthly totals in CAD">
        <thead><tr><th scope="col">Category</th>
          {months.map(m => <th scope="col" key={m.month}>{label(m.month)}</th>)}
        </tr></thead>
        <tbody>{categories.map(group => <tr key={group.categoryId ?? 'other'}>
          <th scope="row"><Swatch color={group.color} />{group.name}</th>
          {months.map(m => <td key={m.month}>{currency.format((m.values.get(group.categoryId) ?? 0) / 100)}</td>)}
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th>
          {months.map(m => <td key={m.month}>{currency.format(m.totalCents / 100)}</td>)}
        </tr></tfoot>
      </table>
    </div>
  </details>;
}

export function MonthlyComparison({ history, selected, selectMonth }) {
  const { revision } = useContext(Workspace);
  const index = history.indexOf(selected);
  const needsPrevious = index === 0 && selected.month > '1000-01';
  const earlier = useQuery(needsPrevious ? '/reports/summary?month=' + selected.month : null, revision);
  const previous = needsPrevious ? earlier?.months.at(-2) : history[index - 1];
  const months = useMemo(() => history.map(entry => ({
    ...entry, values: new Map(entry.groups.map(group => [group.categoryId, group.totalCents])),
  })), [history]);
  const categories = [...new Map(months.flatMap(entry => entry.groups.map(g => [g.categoryId, g]))).values()];
  const max = Math.max(...months.map(entry => entry.totalCents));

  return <section id="comparison" className="panel" aria-labelledby="comparison-title">
    <div className="row">
      <h2 className="section-title" id="comparison-title">Monthly comparison</h2>
      <span id="comparison-period" className="muted">{label(months[0].month)} – {label(months.at(-1).month)}</span>
    </div>
    <p id="comparison-change" className="amount" aria-live="polite">
      {max || previous?.totalCents ? changeText(selected, previous) : 'No receipts in this period.'}
    </p>
    {max > 0 && <>
      <div id="comparison-bars" role="group" aria-label="Select a spending month">
        {months.map(month => {
          const amount = currency.format(month.totalCents / 100);
          const title = label(month.month) + ' · ' + amount;
          return <button key={month.month} aria-pressed={month.month === selected.month} title={title}
            onClick={() => selectMonth(month.month)}>
            <span className="amount exact">{amount}</span>
            <span className="amount short">${compact.format(month.totalCents / 100)}</span>
            <span className="month-stack">
              {categories.map(group => {
                const cents = month.values.get(group.categoryId);
                return cents ? <span key={group.categoryId ?? 'other'} title={group.name + ' · ' + currency.format(cents / 100)}
                  style={{ height: cents / max * 100 + '%', backgroundColor: group.color }} /> : null;
              })}
            </span>
            {label(month.month).split(' ')[0]}
            <span className="visually-hidden">{' ' + month.month.slice(0, 4)}</span>
            <span className="visually-hidden compact-value">{', ' + amount}</span>
          </button>;
        })}
      </div>
      <TotalsTable months={months} categories={categories} />
    </>}
  </section>;
}
