import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = path.join(root, ".secrets.baseline");
const pythonCandidates = [
  process.env.PYTHON,
  path.join(root, "backend", ".venv", "Scripts", "python.exe"),
  path.join(root, "backend", ".venv-acceptance", "Scripts", "python.exe"),
  path.join(root, "backend", ".venv", "bin", "python"),
  path.join(root, "backend", ".venv-acceptance", "bin", "python"),
].filter((candidate) => candidate && existsSync(candidate));
const python = pythonCandidates.find((candidate) => {
  const availability = spawnSync(candidate, ["-c", "import detect_secrets"], {
    stdio: "ignore",
  });
  return availability.status === 0;
}) ?? (process.platform === "win32" ? "python" : "python3");
const pythonArgs = [];
const mode = process.argv[2] ?? "--check";
if (mode !== "--check" && mode !== "--write-baseline") {
  throw new Error("Use --check or --write-baseline.");
}

const trackedEnv = spawnSync(
  "git",
  ["ls-files", "--error-unmatch", "--", ".env"],
  {
    cwd: root,
    encoding: "utf8",
  },
);
if (trackedEnv.status === 0) {
  process.stderr.write("Secret scan failed: .env is tracked by Git.\n");
  process.exitCode = 1;
} else {
  process.stdout.write("Tracked .env: no.\n");
}

const scan = spawnSync(
  python,
  [
    ...pythonArgs,
    path.join(root, "scripts", "scan_repo_secrets.py"),
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
);
if (scan.error) throw scan.error;
if (scan.status !== 0) {
  process.stderr.write(scan.stderr);
  throw new Error(
    `detect-secrets scan exited with status ${scan.status ?? 1}.`,
  );
}

const report = JSON.parse(scan.stdout);
const baseline = report.baseline;
const scannedFiles = report.scanned_files;
const findings = Object.values(baseline.results ?? {}).reduce(
  (count, fileFindings) => count + fileFindings.length,
  0,
);
if (findings > 0) {
  for (const [file, entries] of Object.entries(baseline.results ?? {})) {
    for (const entry of entries) {
      process.stderr.write(`${file}:${entry.line_number} ${entry.type}\n`);
    }
  }
}
if (mode === "--write-baseline") {
  await writeFile(
    baselinePath,
    `${JSON.stringify(baseline, null, 2)}\n`,
    "utf8",
  );
  process.stdout.write(
    `Secret scan baseline written with ${findings} finding(s) across ${scannedFiles} files.\n`,
  );
} else {
  if (!existsSync(baselinePath)) {
    process.stderr.write(
      "Secret scan baseline is missing. Run npm run secret-scan -- --write-baseline.\n",
    );
    process.exitCode = 1;
  } else {
    const expected = JSON.parse(await readFile(baselinePath, "utf8"));
    const expectedFindings = Object.values(expected.results ?? {}).reduce(
      (count, fileFindings) => count + fileFindings.length,
      0,
    );
    if (findings !== 0 || expectedFindings !== 0) {
      process.stderr.write(
        `Secret scan failed: current scan has ${findings} finding(s), baseline has ${expectedFindings}. Review and remove any real credentials.\n`,
      );
      process.exitCode = 1;
    } else {
      process.stdout.write(
        `detect-secrets scan: clean (0 findings across ${scannedFiles} files).\n`,
      );
    }
  }
}

const history = spawnSync("git", ["rev-list", "--all", "--count"], {
  cwd: root,
  encoding: "utf8",
});
if (history.status !== 0) throw new Error("Could not inspect Git history.");
const commitCount = Number(history.stdout.trim());
if (commitCount === 0) {
  process.stdout.write(
    "Git history: no commits exist to scan for historical key-like strings.\n",
  );
} else {
  const contents = spawnSync(
    "git",
    ["log", "--all", "--format=", "-p", "--", "."],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (contents.error) throw contents.error;
  if (contents.status !== 0) throw new Error("Could not scan Git history.");
  const historicalPatterns = [
    /AKIA[0-9A-Z]{16}/,
    /AIza[0-9A-Za-z_-]{35}/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  ];
  const assignmentPattern =
    /(?:password|secret|token|api[_-]?key)\s*[:=]\s*["']([^"']{12,})["']/i;
  const placeholderPattern =
    /\b(?:demo|test|example|replace|placeholder|dummy|change[-_]me|local|insecure)\b/i;
  let highEntropyAssignmentFound = false;
  for (const line of contents.stdout.split(/\r?\n/)) {
    if (line.startsWith("+++ b/")) continue;
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const assignment = assignmentPattern.exec(line.slice(1));
    if (!assignment) continue;
    const value = assignment[1];
    if (value.length < 20 || placeholderPattern.test(value)) continue;
    const frequencies = new Map();
    for (const character of value) {
      frequencies.set(character, (frequencies.get(character) ?? 0) + 1);
    }
    const entropy = [...frequencies.values()].reduce((sum, frequency) => {
      const probability = frequency / value.length;
      return sum - probability * Math.log2(probability);
    }, 0);
    if (entropy >= 3.5) {
      highEntropyAssignmentFound = true;
      break;
    }
  }
  if (
    historicalPatterns.some((pattern) => pattern.test(contents.stdout)) ||
    highEntropyAssignmentFound
  ) {
    process.stderr.write(
      "Secret scan failed: key-like material appears in Git history.\n",
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `Git history: ${commitCount} commit(s), no key-like strings detected.\n`,
    );
  }
}
