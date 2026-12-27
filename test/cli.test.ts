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
