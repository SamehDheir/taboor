import { spawnSync } from "node:child_process";
import { resolve, join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const cliPath = resolve("src/cli.ts");

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

function runCli(...args: string[]) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", cliPath, ...args],
    {
      cwd: process.cwd(),
      encoding: "utf8",
    },
  );

  if (result.error) {
    throw result.error;
  }

  return result;
}

test("--help displays usage and exits successfully", () => {
  const result = runCli("--help", "--jobs", "missing-jobs.ts");

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Usage: taboor/);
  assert.match(result.stdout, /snapshot/);
  assert.match(result.stdout, /check/);
});

test("-h displays help", () => {
  const result = runCli("-h", "--jobs", "missing-jobs.ts");

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Usage: taboor/);
});

test("--version displays the package version", () => {
  const result = runCli("--version", "--jobs", "missing-jobs.ts");

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `taboor ${packageJson.version}`);
});

test("-v displays the package version", () => {
  const result = runCli("-v", "--jobs", "missing-jobs.ts");

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `taboor ${packageJson.version}`);
});

test("rejects unexpected positional arguments", () => {
  const directory = mkdtempSync(join(tmpdir(), "taboor-test-"));
  const snapshotPath = join(directory, "jobs.snapshot.json");

  try {
    const result = runCli(
      "snapshot",
      "unexpected",
      "--jobs",
      "examples/jobs.ts",
      "--snapshot",
      snapshotPath,
    );

    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, /Usage: taboor/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("saves a historical snapshot through the CLI", () => {
  const directory = mkdtempSync(join(tmpdir(), "taboor-cli-history-"));
  const historyDir = join(directory, "history");

  try {
    const result = runCli(
      "snapshot",
      "--jobs",
      "examples/jobs.ts",
      "--history-dir",
      historyDir,
      "--snapshot-id",
      "v1.0.0",
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /v1\.0\.0/);

    const snapshot = JSON.parse(
      readFileSync(join(historyDir, "v1.0.0.json"), "utf8"),
    );

    assert.equal(snapshot.formatVersion, 1);
    assert.equal(snapshot.id, "v1.0.0");
    assert.ok(snapshot.createdAt);
    assert.deepEqual(Object.keys(snapshot.schemas).sort(), [
      "email.send",
      "invoice.create",
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("rejects duplicate historical snapshot IDs through the CLI", () => {
  const directory = mkdtempSync(join(tmpdir(), "taboor-cli-history-"));
  const historyDir = join(directory, "history");

  try {
    const args = [
      "snapshot",
      "--jobs",
      "examples/jobs.ts",
      "--history-dir",
      historyDir,
      "--snapshot-id",
      "v1.0.0",
    ];

    const first = runCli(...args);
    assert.equal(first.status, 0, first.stderr);

    const second = runCli(...args);
    assert.equal(second.status, 2);
    assert.match(second.stderr, /already exists/i);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("requires snapshot ID when history directory is provided", () => {
  const directory = mkdtempSync(join(tmpdir(), "taboor-cli-history-"));

  try {
    const result = runCli(
      "snapshot",
      "--jobs",
      "examples/jobs.ts",
      "--history-dir",
      join(directory, "history"),
    );

    assert.equal(result.status, 2);
    assert.match(result.stderr, /snapshot-id/i);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("rejects snapshot ID without history directory", () => {
  const result = runCli(
    "snapshot",
    "--jobs",
    "examples/jobs.ts",
    "--snapshot-id",
    "v1.0.0",
  );

  assert.equal(result.status, 2);
  assert.match(result.stderr, /history-dir/i);
});

test("preserves the legacy single-snapshot CLI workflow", () => {
  const directory = mkdtempSync(join(tmpdir(), "taboor-legacy-"));
  const snapshotPath = join(directory, "jobs.snapshot.json");

  try {
    const saved = runCli(
      "snapshot",
      "--jobs",
      "examples/jobs.ts",
      "--snapshot",
      snapshotPath,
    );

    assert.equal(saved.status, 0, saved.stderr);

    const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));

    assert.deepEqual(Object.keys(snapshot).sort(), [
      "email.send",
      "invoice.create",
    ]);

    const checked = runCli(
      "check",
      "--jobs",
      "examples/jobs.ts",
      "--snapshot",
      snapshotPath,
    );

    assert.equal(checked.status, 0, checked.stderr);
    assert.match(checked.stdout, /the line is clear/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
