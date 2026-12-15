import { useContext, useEffect, useRef, useState } from 'react';
import { Workspace, useQuery } from '../shared/workspace.js';
import { localDate } from '../shared/formatters.js';
import { CategoryOptions, Icon } from '../shared/ui_helpers.js';
import { downloadCsv } from '../shared/csv_download.js';

const empty = { search: '', category: '', from: '', to: '' };

function toQuery(filters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value.trim()) query.set(key, value.trim());
  }
  return query.toString();
}

export function useFilters() {
  const { revision, signal, onError, notify } = useContext(Workspace);
  const [filters, setFilters] = useState(empty);
  const [applied, setApplied] = useState(empty);
  const [expanded, setExpanded] = useState(false);
  const form = useRef(null);
  const timer = useRef(null);
  const query = toQuery(applied);
  const result = useQuery('/receipts?' + query, revision);

  useEffect(() => () => clearTimeout(timer.current), []);

  function apply() {
    clearTimeout(timer.current);
    if (!form.current.reportValidity()) return false;
    notify();
    setApplied(filters);
    return true;
  }

  function change(event) {
    const { name, value } = event.target;
    setFilters(previous => ({ ...previous, [name]: value }));
    if (name !== 'search') return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => form.current?.requestSubmit(), 250);
  }

  function clear() {
    clearTimeout(timer.current);
    setFilters(empty);
    setApplied(empty);
    notify();
  }

  function removeCategory(id) {
    const remove = value => value.category === String(id) ? { ...value, category: '' } : value;
    setFilters(remove);
    setApplied(remove);
  }

  function exportCsv() {
    if (apply()) downloadCsv(toQuery(filters), 'receipts', signal).catch(onError);
  }

  return {
    filters, applied, expanded, form, apply, change, clear, removeCategory, exportCsv,
    toggle() { if (!expanded || apply()) setExpanded(!expanded); },
    receipts: result?.receipts,
    canExport: toQuery(filters) !== query || Boolean(result?.receipts.length),
    filtered: Boolean(query),
  };
}

export function Filters({ state, categories }) {
  const { form, apply, change, filters, expanded, toggle, applied, clear } = state;
  const count = [applied.category, applied.from, applied.to].filter(Boolean).length;
  const today = localDate();
  return <form id="receipt-filters" className="fields" aria-label="Receipt filters" ref={form}
    onSubmit={event => { event.preventDefault(); apply(); }}>
    <div className="search-tools">
      <label className="merchant-search">
        <Icon name="search" />
        <input name="search" type="search" placeholder="Search by merchant" aria-label="Search by merchant"
          maxLength="120" value={filters.search} onChange={change} />
      </label>
      <button type="button" id="filter-toggle" className="secondary" aria-expanded={expanded} aria-controls="extra-filters" onClick={toggle}>
        <Icon name="filter" />Filters<span id="filter-count">{count ? '(' + count + ')' : ''}</span>
      </button>
    </div>
    <div id="extra-filters" className="fields" hidden={!expanded}>
      <div className="receipt-filter-fields">
        <select name="category" aria-label="Category" value={filters.category} onChange={change}>
          <CategoryOptions categories={categories} placeholder="All categories" />
        </select>
        <label>From <input name="from" type="date" min="1000-01-01" max={filters.to && filters.to < today ? filters.to : today}
          value={filters.from} onChange={change} /></label>
        <label>To <input name="to" type="date" min={filters.from || '1000-01-01'} max={today}
          value={filters.to} onChange={change} /></label>
      </div>
      <div className="actions">
        <button>Apply filters</button>
        <button id="receipt-clear-filters" type="button" className="secondary" onClick={clear}>Clear filters</button>
      </div>
    </div>
  </form>;
}
