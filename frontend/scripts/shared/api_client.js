export async function api(path, { method = 'GET', data, file, signal } = {}) {
  const options = { method, signal };
  if (file && data) {
    options.body = new FormData();
    options.body.set('file', file);
    options.body.set('receipt', JSON.stringify(data));
  } else if (file) {
    options.headers = { 'Content-Type': file.type };
    options.body = file;
  } else if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api' + path, options);
  if (response.ok && response.headers.get('Content-Type')?.startsWith('text/csv')) return response.blob();
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error || 'The request failed.');
    error.status = response.status;
    throw error;
  }
  return value;
}
