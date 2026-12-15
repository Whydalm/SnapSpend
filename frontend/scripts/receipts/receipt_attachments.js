import { useContext, useState } from 'react';
import { api } from '../shared/api_client.js';
import { Workspace } from '../shared/workspace.js';
import { Dialog, Notice } from '../shared/ui_helpers.js';
import { scanFeedback, validateFile } from './receipt_scanner.js';

export function Attachment({ receipt, close, review }) {
  const { refresh, signal, onError } = useContext(Workspace);
  const [type, setType] = useState(receipt.attachmentType);
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState({});
  const [scan, setScan] = useState(null);
  const [failedPreview, setFailedPreview] = useState(false);
  const pdf = type === 'application/pdf';
  const path = '/receipts/' + receipt.id;
  const url = '/api' + path + '/image';
  const suggested = scan && (scan.items.length || Object.values(scan.fields).some(Boolean));
  const feedback = !scan?.text ? 'No text found. Try a clearer file or enter the details manually.'
    : suggested ? scanFeedback(scan) : 'Text recognized, but no receipt details could be suggested.';

  async function run(action, file) {
    if (busy) return;
    setBusy(action);
    setStatus({});
    try {
      if (action === 'review') {
        const { receipt: saved } = await api(path, { signal });
        if (!saved.hasImage) {
          setType(null);
          refresh();
          throw new Error('The file was removed. Attach a file to scan it again.');
        }
        if (!signal.aborted) {
          close();
          review(saved, scan);
        }
        return;
      }
      setScan(null);
      if (action === 'scan') {
        setScan(await api(path + '/scan', { method: 'POST', signal }));
        return;
      }
      if (action === 'upload') validateFile(file);
      await api(path + '/image', { method: file ? 'PUT' : 'DELETE', file, signal });
      setFailedPreview(false);
      setType(file?.type ?? null);
      setStatus({ message: file ? 'File saved.' : 'File removed.' });
      refresh();
    } catch (error) {
      onError(error, message => setStatus({ message, error: true }));
    } finally {
      setBusy('');
    }
  }

  return <Dialog id="receipt-photo" className="panel photo-dialog" aria-labelledby="receipt-photo-title" onClose={close} busy={busy}>
    <div className="row photo-heading">
      <h2 className="section-title" id="receipt-photo-title">{pdf ? 'PDF from ' : 'Receipt from '}{receipt.merchant}</h2>
      <button id="photo-close" className="secondary" disabled={!!busy} onClick={close}>Close</button>
    </div>
    <Notice id="photo-status" {...status} />
    {!type ? <form id="photo-form" className="fields" onSubmit={event => {
      event.preventDefault();
      run('upload', event.currentTarget.elements.image.files[0]);
    }}>
      <label>Receipt file <input name="image" type="file" accept="image/jpeg,image/png,application/pdf" aria-describedby="photo-hint" required disabled={!!busy} /></label>
      <p id="photo-hint" className="muted">JPEG, PNG or PDF up to 5 MiB. PDFs can have up to 5 pages.</p>
      <div className="actions"><button id="photo-save" disabled={!!busy}>Upload file</button></div>
    </form> : <>
      {failedPreview ? <p role="alert">Could not display the receipt preview.</p> :
        <img id="photo-preview" alt="Receipt preview" src={pdf ? url + '?preview=1' : url} onError={() => setFailedPreview(true)} />}
      {pdf && <p id="pdf-preview" className="muted">First page · <a id="pdf-download" href={url} download="receipt.pdf">Download PDF</a></p>}
      <button id="photo-remove" className="secondary" disabled={!!busy}
        onClick={() => { if (confirm('Remove the file from this receipt?')) run('remove'); }}>
        {pdf ? 'Remove PDF' : 'Remove photo'}
      </button>
      <section id="photo-scan" className="stack" aria-labelledby="photo-scan-title">
        <h3 id="photo-scan-title">Text from this receipt</h3>
        <div className="actions">
          <button id="photo-scan-start" className="secondary" disabled={!!busy} onClick={() => run('scan')}>Read text</button>
          {!!suggested && <button id="photo-scan-review" disabled={!!busy} onClick={() => run('review')}>Review suggested details</button>}
        </div>
        <Notice id="photo-scan-status" message={busy === 'scan' ? 'Reading the receipt…' : scan && feedback} />
        {scan?.text && <label id="photo-scan-result">Recognized text
          <textarea id="photo-scan-text" rows="9" readOnly value={scan.text} />
        </label>}
      </section>
    </>}
  </Dialog>;
}
