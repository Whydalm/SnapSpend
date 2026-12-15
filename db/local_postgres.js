import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export function startLocalPostgres() {
  const root = process.env.SNAPSPEND_PG_ROOT;
  if (!root || process.platform !== 'win32') return;
  const executable = join(root, 'pgsql', 'bin', 'pg_ctl.exe');
  const cluster = join(root, 'cluster');
  const run = args => execFileSync(executable, ['-D', cluster, ...args], { windowsHide: true, stdio: 'ignore' });
  try {
    run(['status']);
  } catch (error) {
    if (error.status !== 3) throw error;
    run(['-l', join(root, 'postgres.log'), '-w', 'start']);
  }
}
