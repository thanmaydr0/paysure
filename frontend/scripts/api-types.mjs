import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(frontendRoot, '..');
const backendRoot = path.join(repositoryRoot, 'backend');
const schemaPath = path.join(backendRoot, 'openapi.json');
const docsSchemaPath = path.join(repositoryRoot, 'docs', 'openapi.json');
const generatedPath = path.join(frontendRoot, 'src', 'types', 'generated-api.ts');
const cliPath = path.resolve(
  path.dirname(require.resolve('openapi-typescript')),
  '..',
  'bin',
  'cli.js',
);
const prettierCli = path.join(frontendRoot, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
const prettierConfig = path.join(frontendRoot, '.prettierrc');
const mode = process.argv[2] ?? '--check';

if (mode !== '--check' && mode !== '--write') {
  throw new Error('Use --check or --write.');
}

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status ?? 1}.`);
}

const localPython = [
  path.join(backendRoot, '.venv-acceptance', 'Scripts', 'python.exe'),
  path.join(backendRoot, '.venv', 'Scripts', 'python.exe'),
  path.join(backendRoot, '.venv-acceptance', 'bin', 'python'),
  path.join(backendRoot, '.venv', 'bin', 'python'),
].find((candidate) => {
  if (!existsSync(candidate)) return false;
  const versionCheck = spawnSync(candidate, [
    '-c',
    'import sys; raise SystemExit(sys.version_info[:2] != (3, 11))',
  ]);
  return versionCheck.status === 0;
});
const python =
  process.env.PYTHON ?? localPython ?? (process.platform === 'win32' ? 'py' : 'python3');
const pythonArgs =
  process.env.PYTHON || localPython ? [] : process.platform === 'win32' ? ['-3.11'] : [];
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'paysure-api-types-'));
const temporarySchema = path.join(temporaryDirectory, 'openapi.json');
const temporaryTypes = path.join(temporaryDirectory, 'generated-api.ts');

try {
  run(
    python,
    [...pythonArgs, '-m', 'scripts.export_openapi', '--output', temporarySchema],
    backendRoot,
  );
  run(process.execPath, [cliPath, temporarySchema, '-o', temporaryTypes], frontendRoot);
  run(
    process.execPath,
    [prettierCli, '--config', prettierConfig, '--write', temporaryTypes],
    frontendRoot,
  );

  const [freshSchema, committedSchema, committedDocsSchema, freshTypes, committedTypes] =
    await Promise.all([
      readFile(temporarySchema, 'utf8'),
      readFile(schemaPath, 'utf8').catch(() => ''),
      readFile(docsSchemaPath, 'utf8').catch(() => ''),
      readFile(temporaryTypes, 'utf8'),
      readFile(generatedPath, 'utf8').catch(() => ''),
    ]);

  if (mode === '--write') {
    await Promise.all([
      writeFile(schemaPath, freshSchema, 'utf8'),
      writeFile(docsSchemaPath, freshSchema, 'utf8'),
      writeFile(generatedPath, freshTypes, 'utf8'),
    ]);
    process.stdout.write('OpenAPI schema and generated TypeScript API types updated.\n');
  } else {
    const stale = [];
    if (freshSchema !== committedSchema) stale.push('backend/openapi.json');
    if (freshSchema !== committedDocsSchema) stale.push('docs/openapi.json');
    if (freshTypes !== committedTypes) stale.push('frontend/src/types/generated-api.ts');
    if (stale.length > 0) {
      process.stderr.write(`Generated API contract is stale: ${stale.join(', ')}.\n`);
      process.stderr.write('Run npm run api:types to refresh it.\n');
      process.exitCode = 1;
    } else {
      process.stdout.write('OpenAPI schema and generated TypeScript API types are current.\n');
    }
  }
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
