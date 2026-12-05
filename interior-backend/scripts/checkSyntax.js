// Quick static health check (no database needed):
//   1. `node --check` every source file
//   2. require every route module, which loads all controllers, models and utils,
//      so broken imports / missing exports fail here instead of at request time.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const skip = new Set(['node_modules', '.git']);

const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  }
};
walk(root);

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`✗ ${path.relative(root, file)}\n${err.stderr}`);
  }
}

// Minimal env so modules that read secrets at require time can load.
for (const key of ['USER_JWT_SECRET', 'ADMIN_JWT_SECRET', 'WORKER_JWT_SECRET', 'ADMIN_EMAIL']) {
  process.env[key] = process.env[key] || 'check';
}

const routesDir = path.join(root, 'routes');
for (const name of fs.readdirSync(routesDir)) {
  try {
    const route = require(path.join(routesDir, name));
    if (typeof route !== 'function') throw new Error('does not export an Express router');
    // Express throws at registration time for undefined handlers, so reaching here means
    // every handler referenced by the router exists.
  } catch (err) {
    failed++;
    console.error(`✗ routes/${name}: ${err.message}`);
  }
}
for (const mod of ['../config/socketio', '../cron/emailCron', '../utils/projectCleanup']) {
  try {
    require(mod);
  } catch (err) {
    failed++;
    console.error(`✗ ${mod}: ${err.message}`);
  }
}

console.log(failed ? `\n${failed} problem(s) found` : `✓ ${files.length} files OK, all routes load`);
process.exit(failed ? 1 : 0);
