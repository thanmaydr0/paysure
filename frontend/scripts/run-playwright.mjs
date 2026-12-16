import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const nodeModules = fileURLToPath(new URL('../node_modules', import.meta.url));
const cli = require.resolve('@playwright/test/cli');
const nodePath = [nodeModules, process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
const childEnv = { ...process.env, NODE_PATH: nodePath };
delete childEnv.NO_COLOR;
const result = spawnSync(process.execPath, [cli, 'test', ...process.argv.slice(2)], {
  env: childEnv,
  stdio: 'inherit',
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
