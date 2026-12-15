import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { localDate } from '../shared/formatters.js';
import { Icon } from '../shared/ui_helpers.js';

const full = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = new Intl.DateTimeFormat('en-CA', { month: 'short', timeZone: 'UTC' });
const monthDate = month => new Date(month + '-01T00:00:00Z');

export function useSwipe(month, selectMonth) {
  const start = useRef(null);
  return {
    onPointerDown(event) {
      if (event.pointerType !== 'touch') return;
      start.current = event.isPrimary && !event.target.closest('#budget-panel, .month-picker, #comparison-table')
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    },
    onPointerCancel() { start.current = null; },
    onPointerUp(event) {
      if (start.current?.id !== event.pointerId) return;
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const date = monthDate(month);
      date.setUTCMonth(date.getUTCMonth() + (dx < 0 ? 1 : -1));
      if (date.getUTCFullYear() >= 1000) selectMonth(date.toISOString().slice(0, 7));
    },
  };
}

export function MonthCalendar({ month, spending, selectMonth }) {
  const [year, setYear] = useState(null);
  const root = useRef(null);
  const toggle = useRef(null);
  const options = useRef(null);
  const open = year !== null;
  const current = localDate().slice(0, 7);
  const label = full.format(monthDate(month));
  const lastYear = Number(current.slice(0, 4));

  useLayoutEffect(() => {
    if (open) options.current.querySelector('[aria-pressed="true"]')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setYear(null); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function close() {
    setYear(null);
    toggle.current.focus();
  }

  return <div className="month-picker" ref={root}
    onKeyDown={event => { if (event.key === 'Escape' && open) close(); }}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setYear(null); }}>
    <button id="report-month" ref={toggle} className="secondary" aria-label={'Month: ' + label}
      aria-expanded={open} aria-controls="month-popover" aria-describedby="month-swipe-hint"
      onClick={() => setYear(open ? null : Number(month.slice(0, 4)))}>
      <Icon name="calendar" /><span id="report-month-label">{label}</span><Icon name="down" />
    </button>
    <div id="month-popover" className="panel month-popover" role="group" aria-label="Choose a report month" hidden={!open}>
      <div className="row month-year">
        <button id="month-prev-year" className="secondary" disabled={year <= 1000}
          aria-label="Previous year" onClick={() => setYear(year - 1)}>Prev</button>
        <strong id="month-picker-year" aria-live="polite">{year}</strong>
        <button id="month-next-year" className="secondary" disabled={year >= lastYear}
          aria-label="Next year" onClick={() => setYear(year + 1)}>Next</button>
      </div>
      <div id="month-options" ref={options} className="month-options" role="group" aria-label="Months">
        {open && Array.from({ length: 12 }, (_, index) => {
          const value = year + '-' + String(index + 1).padStart(2, '0');
          const date = monthDate(value);
          const hasSpending = spending.includes(value);
          return <button key={index} className="secondary month-option" data-month={value}
            disabled={value > current} data-spending={hasSpending ? '' : undefined} aria-pressed={value === month}
            aria-label={full.format(date) + (hasSpending ? ', has spending' : '')}
            onClick={() => { selectMonth(value); close(); }}>{short.format(date)}</button>;
        })}
      </div>
      <p className="month-legend muted">Has spending</p>
    </div>
  </div>;
}
