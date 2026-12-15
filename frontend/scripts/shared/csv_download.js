import { api } from './api_client.js';

export async function downloadCsv(query, name, signal) {
  const file = await api('/reports/export?' + query, { signal });
  if (signal.aborted) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'snapspend-' + name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
