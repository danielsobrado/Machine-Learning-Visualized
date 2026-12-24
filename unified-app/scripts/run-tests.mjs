// Run every *.test.mjs under src/, at any depth.
//
// The previous script, `node --test src/**/*.test.mjs`, relied on the shell
// expanding the glob. POSIX sh has no globstar, so `**` behaved like `*` and
// only files exactly one directory deep ran (294 of 469); the nested
// animation model tests never reached CI. Node 20 (CI) cannot expand a
// quoted glob either, so collect the files here instead. This also works
// unchanged on Windows, where npm scripts run under cmd.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(appRoot, 'src');

function collect(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collect(full));
    else if (entry.name.endsWith('.test.mjs')) found.push(full);
  }
  return found;
}

const files = collect(srcRoot).sort();
if (files.length === 0) {
  console.error(`No test files found under ${srcRoot}`);
  process.exit(1);
}
console.log(`Running ${files.length} test files under src/`);

const result = spawnSync(
  process.execPath,
  ['--test', ...process.argv.slice(2), ...files],
  { cwd: appRoot, stdio: 'inherit' },
);
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
