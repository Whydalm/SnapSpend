import { useLayoutEffect, useRef } from 'react';

const paths = {
  settings: 'M10 2h4l.5 2.4 2 .8 2-1.3 2.6 2.7-1.3 2 .8 2L23 11v3l-2.4.5-.8 2 1.3 2-2.6 2.6-2-1.3-2 .8L14 23h-4l-.5-2.4-2-.8-2 1.3-2.6-2.6 1.3-2-.8-2L1 14v-3l2.4-.5.8-2-1.3-2 2.6-2.6 2 1.3 2-.8L10 2Zm5.6 10.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0',
  logout: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  down: 'm6 9 6 6 6-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',
  tag: 'M3 3h9l10 10-9 9L3 12V3Zm5 4a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  add: 'M12 4v16M4 12h16',
  scan: 'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M2 12h20M8 8h8m-8 8h6',
  search: 'M17 17l5 5M3 10.5a7.5 7.5 0 1 0 15 0 7.5 7.5 0 1 0-15 0Z',
  filter: 'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z',
  edit: 'm15 5 4 4M4 16l13-13 4 4L8 20l-5 1z',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
};

export function Icon({ name }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Notice({ id, message, error }) {
  return <p id={id} role="status" className={error ? 'notice error' : 'notice'} hidden={!message}>{message}</p>;
}

export function Dialog({ children, onClose, busy, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const field = dialog.querySelector('[data-focus]');
    field?.focus();
    field?.select?.();
    return () => dialog.close();
  }, []);
  return <dialog {...props} ref={ref} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>{children}</dialog>;
}

export function ConfirmDelete({ type, title, details, name, onClose, onDelete }) {
  const id = type + '-delete';
  return <Dialog id={id} className="panel confirm-dialog" aria-labelledby={id + '-title'}
    aria-describedby={(name ? id + '-name ' : '') + id + '-details'} onClose={onClose}>
    <h2 className="section-title" id={id + '-title'}>{title}</h2>
    {name && <p id={id + '-name'}>{name}</p>}
    <p id={id + '-details'} className="muted">{details}</p>
    <div className="actions confirm-actions">
      <button className="secondary" onClick={onClose}>Cancel</button>
      <button value="delete" className="danger" onClick={() => { onClose(); onDelete(); }}>Delete {type}</button>
    </div>
  </Dialog>;
}

export function Swatch({ color }) {
  return <span className="swatch" aria-hidden="true" style={{ backgroundColor: color }} />;
}

export function CategoryOptions({ categories, placeholder }) {
  return <>
    <option value="">{placeholder}</option>
    {categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
  </>;
}
