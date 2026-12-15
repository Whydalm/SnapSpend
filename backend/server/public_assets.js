import { globSync } from 'node:fs';
import { sep } from 'node:path';

const frontend = new URL('../../frontend/', import.meta.url);
export const publicAssets = new Map();

function register(path, contentType) {
  const file = new URL(path, frontend);
  publicAssets.set('/' + path, { file, contentType });
}

publicAssets.set('/', {
  file: new URL('index.html', frontend),
  contentType: 'text/html; charset=utf-8',
});
for (const [pattern, type] of [
  ['styles/**/*.css', 'text/css; charset=utf-8'],
  ['assets/fonts/*.ttf', 'font/ttf'],
  ['assets/icons/*.svg', 'image/svg+xml'],
]) {
  for (const file of globSync(pattern, { cwd: frontend })) {
    register(file.split(sep).join('/'), type);
  }
}

publicAssets.set('/scripts/main.js', {
  file: new URL('dist/main.js', frontend),
  contentType: 'text/javascript; charset=utf-8',
});

const aliases = {
  '/app.js': '/scripts/main.js',
  '/styles.css': '/styles/main.css',
  '/fonts/inter.ttf': '/assets/fonts/inter.ttf',
};

for (const [alias, path] of Object.entries(aliases)) {
  publicAssets.set(alias, publicAssets.get(path));
}
