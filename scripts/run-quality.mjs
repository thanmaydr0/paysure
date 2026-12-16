import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, mkdirSync } from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createConnection } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = path.join(root, "backend");
const frontend = path.join(root, "frontend");
const pythonCandidates = [
  process.env.PYTHON,
  path.join(backend, ".venv", "Scripts", "python.exe"),
  path.join(backend, ".venv-acceptance", "Scripts", "python.exe"),
  path.join(backend, ".venv", "bin", "python"),
  path.join(backend, ".venv-acceptance", "bin", "python"),
].filter((candidate) => candidate && existsSync(candidate));
const python311Candidates = pythonCandidates.filter((candidate) => {
  const versionCheck = spawnSync(
    candidate,
    ["-c", "import sys; raise SystemExit(sys.version_info[:2] != (3, 11))"],
    {
      encoding: "utf8",
    },
  );
  return versionCheck.status === 0;
});
const python =
  python311Candidates[0] ?? (process.platform === "win32" ? "py" : "python3");
const pythonArgs = python === "py" ? ["-3.11"] : [];
const npmCli = path.join(
  path.dirname(process.execPath),
  "node_modules",
  "npm",
  "bin",
  "npm-cli.js",
);
const npm = "npm";
const localUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql+psycopg://postgres@127.0.0.1:55432/postgres";
const database = new URL(localUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(database.hostname)) {
  throw new Error("The quality runner only accepts a local TEST_DATABASE_URL.");
}
const postgresPort = Number(database.port || 5432);

const commonEnv = {
  ...process.env,
  DATABASE_URL: localUrl,
  TEST_DATABASE_URL: localUrl,
  SEED_DEMO_PASSWORD: "demo-only-change-me",
};
if (python311Candidates[0]) commonEnv.PYTHON = python;

function run(command, args, cwd, env = commonEnv) {
  const useWindowsNpmCli = command === npm && process.platform === "win32";
  const executable = useWindowsNpmCli ? process.execPath : command;
  const commandArgs =
    useWindowsNpmCli ? [npmCli, ...args] : args;
  const result = spawnSync(executable, commandArgs, {
    cwd,
    env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited with status ${result.status ?? 1}.`,
    );
  }
}

function findPgCtl() {
  if (process.env.PG_CTL && existsSync(process.env.PG_CTL))
    return process.env.PG_CTL;
  const locator = process.platform === "win32" ? "where.exe" : "which";
  const located = spawnSync(locator, ["pg_ctl"], { encoding: "utf8" });
  if (located.status === 0) {
    const firstPath = located.stdout.trim().split(/\r?\n/)[0];
    if (firstPath && existsSync(firstPath)) return firstPath;
  }
  if (process.platform === "win32") {
    const installRoot = process.env.ProgramFiles ?? "C:\\Program Files";
    const postgresRoot = path.join(installRoot, "PostgreSQL");
    if (existsSync(postgresRoot)) {
      const versions = readdirSync(postgresRoot).sort((left, right) =>
        right.localeCompare(left, undefined, { numeric: true }),
      );
      for (const version of versions) {
        const candidate = path.join(postgresRoot, version, "bin", "pg_ctl.exe");
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error(
    "PostgreSQL pg_ctl was not found. Install PostgreSQL or set PG_CTL.",
  );
}

function postgresReady() {
  return new Promise((resolve) => {
    const socket = createConnection({
      host: database.hostname,
      port: postgresPort,
    });
    const finish = (ready) => {
      socket.destroy();
      resolve(ready);
    };
    socket.setTimeout(1000);
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

async function waitForPostgres() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await postgresReady()) return;
    await delay(1000);
  }
  throw new Error(
    `PostgreSQL did not become ready on ${database.hostname}:${postgresPort}.`,
  );
}

async function waitForBackend(server) {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    if (server.exitCode !== null)
      throw new Error(`Backend stopped with exit ${server.exitCode}.`);
    try {
      const response = await fetch("http://127.0.0.1:8000/health");
      if (response.ok) return;
    } catch {
      await delay(1000);
    }
  }
  throw new Error("Backend did not become ready on 127.0.0.1:8000.");
}

const dataDirectory = process.env.PGDATA ?? path.join(root, ".pgdata");
let pgCtl;
let startedPostgres = false;
let backendServer;
let e2eSchema;
let failure;

try {
  if (!(await postgresReady())) {
    pgCtl = findPgCtl();
    const pgStatus = spawnSync(pgCtl, ["status", "-D", dataDirectory], {
      encoding: "utf8",
    });
    if (pgStatus.status !== 0) {
      throw new Error(
        `No local PostgreSQL cluster is ready at ${dataDirectory}. Set PGDATA or start the database first.`,
      );
    }
    mkdirSync(dataDirectory, { recursive: true });
    run(
      pgCtl,
      [
        "-D",
        dataDirectory,
        "-o",
        `-p ${postgresPort} -h ${database.hostname}`,
        "-l",
        path.join(dataDirectory, "quality-runner.log"),
        "start",
      ],
      root,
    );
    startedPostgres = true;
    await waitForPostgres();
  }

  if (process.env.QUALITY_E2E_ONLY !== "1") {
    mkdirSync(path.join(root, "coverage"), { recursive: true });
  run(python, [...pythonArgs, "-m", "pip", "install", "-e", ".[dev]"], backend);
  run(npm, ["ci"], frontend);

  run(
    python,
    [
      ...pythonArgs,
      "-m",
      "ruff",
      "check",
      "app",
      "scripts",
      "../tests/backend",
    ],
    backend,
  );
  run(
    python,
    [
      ...pythonArgs,
      "-m",
      "ruff",
      "format",
      "--check",
      "app",
      "scripts",
      "../tests/backend",
    ],
    backend,
  );
  run(python, [...pythonArgs, "-m", "mypy", "app", "scripts"], backend);
  run(
    python,
    [
      ...pythonArgs,
      "-m",
      "pytest",
      "-q",
      "--cov=app",
      "--cov-report=term-missing:skip-covered",
      "--cov-report=json:../coverage/backend-coverage.json",
    ],
    backend,
  );
  run(python, [...pythonArgs, "scripts/check_coverage.py"], backend);

  run(npm, ["run", "api:types:check"], frontend);
  run(npm, ["run", "format:check"], frontend);
  run(npm, ["run", "lint"], frontend);
  run(npm, ["run", "typecheck"], frontend);
  run(npm, ["run", "test:coverage"], frontend);
  const browserInstallArgs = ["install"];
  if (process.platform !== "win32") browserInstallArgs.push("--with-deps");
  browserInstallArgs.push("chromium");
  run(
    process.execPath,
    [
      path.join(frontend, "node_modules", "@playwright", "test", "cli.js"),
      ...browserInstallArgs,
    ],
    root,
  );
  }

  e2eSchema = `e2e_${randomBytes(5).toString("hex")}`;
  run(
    python,
    [
      ...pythonArgs,
      "-m",
      "scripts.e2e_schema",
      "create",
      "--schema",
      e2eSchema,
    ],
    backend,
  );
  const serverEnv = {
    ...commonEnv,
    DATABASE_URL: localUrl,
    TEST_DATABASE_URL: localUrl,
    PGOPTIONS: `-c search_path=${e2eSchema},extensions`,
    MAIL_BACKEND: "console",
    REMINDER_SCHEDULER: "false",
    APP_BASE_URL: "http://127.0.0.1:8000",
    FRONTEND_BASE_URL: "http://localhost:5173",
  };
  backendServer = spawn(
    python,
    [
      ...pythonArgs,
      "-m",
      "scripts.e2e_server",
    ],
    { cwd: backend, env: serverEnv, stdio: "inherit" },
  );
  await waitForBackend(backendServer);

  const playwrightEnv = {
    ...commonEnv,
    VITE_API_BASE_URL: "http://127.0.0.1:8000",
    SEED_DEMO_PASSWORD: "demo-only-change-me",
  };
  const uiArgs = ["run", "test:ui"];
  if (process.env.PLAYWRIGHT_GREP) {
    uiArgs.push("--", "--grep", process.env.PLAYWRIGHT_GREP);
  }
  run(npm, uiArgs, frontend, playwrightEnv);
  if (process.env.QUALITY_E2E_ONLY !== "1") {
    run(npm, ["run", "build"], frontend);
    run(process.execPath, [path.join(root, "scripts", "secret-scan.mjs")], root);
  }
  process.stdout.write(
    process.env.QUALITY_E2E_ONLY === "1"
      ? "\nThe focused Playwright run passed.\n"
      : "\nAll backend, frontend, browser, coverage, contract, and secret checks passed.\n",
  );
} catch (error) {
  failure = error;
} finally {
  if (backendServer && backendServer.exitCode === null) {
    backendServer.kill();
    await new Promise((resolve) => backendServer.once("exit", resolve));
  }
  if (e2eSchema) {
    try {
      run(
        python,
        [
          ...pythonArgs,
          "-m",
          "scripts.e2e_schema",
          "drop",
          "--schema",
          e2eSchema,
        ],
        backend,
      );
    } catch (error) {
      failure ??= error;
    }
  }
  if (startedPostgres) {
    const stopped = spawnSync(
      pgCtl,
      ["-D", dataDirectory, "-m", "fast", "stop"],
      {
        cwd: root,
        env: commonEnv,
        stdio: "inherit",
      },
    );
    if (stopped.status !== 0)
      failure ??= new Error(
        "Could not stop the PostgreSQL server started by this run.",
      );
  }
}

if (failure) {
  process.stderr.write(`${failure.stack ?? failure}\n`);
  process.exitCode = 1;
}
