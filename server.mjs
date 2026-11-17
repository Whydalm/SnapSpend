import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
]);

export function createApp() {
  return createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const asset = req.method === 'GET' && assets.get(pathname);
    if (!asset) {
      res.writeHead(404).end('Not found');
      return;
    }
    try {
      const bytes = await readFile(new URL('./public/' + asset[0], import.meta.url));
      res.writeHead(200, { 'Content-Type': asset[1], 'X-Content-Type-Options': 'nosniff' });
      res.end(bytes);
    } catch (error) {
      console.error(error);
      res.writeHead(500).end('Unable to load page');
    }
  });
}

const port = Number(process.env.PORT ?? 3000);
createApp().listen(port, '127.0.0.1', () => {
  console.log('SnapSpend is running at http://127.0.0.1:' + port);
});
