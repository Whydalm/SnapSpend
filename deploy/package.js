import { execFileSync } from 'node:child_process';
import { globSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = [
  'server.js', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'Dockerfile', '.dockerignore',
  'deploy/compose.yaml', 'deploy/Caddyfile', 'deploy/init.sql', 'deploy/start.sh',
  'db/database.js', 'db/database_schema.js', 'db/default_categories.js', 'db/local_postgres.js',
  'frontend/index.html',
  ...globSync([
    'backend/**/*.js', 'frontend/scripts/**/*.js', 'frontend/styles/*.css', 'frontend/assets/icons/*.svg',
    'frontend/assets/fonts/*.ttf', 'frontend/assets/fonts/*.txt',
  ], { cwd: root }),
];
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
const archive = 'data/snapspend-cloud.tar.gz';
execFileSync('tar', ['-czf', archive, ...files], { cwd: root });
console.log('Packaged ' + files.length + ' files in ' + archive);
