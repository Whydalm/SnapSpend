import { useEffect, useRef } from 'react';
import { money, percent } from '../shared/formatters.js';
import { Swatch } from '../shared/ui_helpers.js';

function draw(canvas, groups, totalCents) {
  const context = canvas.getContext('2d');
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const center = canvas.width / 2;
    const radius = 134;
    const fullCircle = Math.PI * 2;
    context.lineWidth = 39;
    context.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--border').trim();
    context.beginPath();
    context.arc(center, center, radius, 0, fullCircle);
    context.stroke();
    let angle = -Math.PI / 2;
    for (const group of groups) {
      const end = angle + fullCircle * group.totalCents / totalCents;
      context.strokeStyle = group.color;
      context.beginPath();
      const gap = groups.length > 1 ? Math.min(.018, (end - angle) / 4) : 0;
      context.arc(center, center, radius, angle + gap, end - gap);
      context.stroke();
      angle = end;
    }
  }
}

export function SpendingChart({ groups, totalCents }) {
  const canvas = useRef(null);
  useEffect(() => {
    const redraw = () => draw(canvas.current, groups, totalCents);
    redraw();
    document.addEventListener('snapspend:themechange', redraw);
    return () => document.removeEventListener('snapspend:themechange', redraw);
  }, [groups, totalCents]);

  return <div id="spending-chart" aria-live="polite">
    <div className="category-chart">
      <canvas ref={canvas} width="320" height="320" aria-hidden="true" />
      {!groups.length ? <p className="empty">No receipts for this month.</p> :
        <ul className="chart-legend">
          {groups.map(group => <li key={group.categoryId ?? 'other'}>
            <span className="category-name"><Swatch color={group.color} />{group.name}</span>
            <span className="chart-value">
              <strong className="amount">{money.format(group.totalCents / 100)}</strong>
              <span className="chart-share">{percent.format(group.totalCents / totalCents)}</span>
            </span>
          </li>)}
        </ul>}
    </div>
  </div>;
}
