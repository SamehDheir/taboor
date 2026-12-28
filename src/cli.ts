#!/usr/bin/env node

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createJiti } from "jiti";

import { compare, type Snapshot } from "./compare.js";
import { report } from "./report.js";

import { loadHistoricalSnapshots, saveHistoricalSnapshot } from "./history.js";

import { compareHistorical, type HistoricalMode } from "./history-compare.js";

const USAGE = `Usage: taboor <snapshot|check> [options]

Commands:
  snapshot                 Save the current schemas
  check                    Compare schemas with a saved or historical snapshot

Options:
  --jobs <file>            Jobs schema file (default: jobs.ts)
  --snapshot <file>        Snapshot file (default: jobs.snapshot.json)
  --history-dir <directory> Historical snapshots directory
  --snapshot-id <id>        Historical snapshot ID (requires --history-dir)
  --mode <mode>            rolling or drain-old (default: rolling)
  -h, --help               Show this help message
  -v, --version            Show version number

Modes:
  rolling                  Old and new workers run together
  drain-old                All workers restart at once

Exit codes:
  0                        Compatible (or warnings only)
  1                        Breaking changes detected
  2                        Invalid arguments or runtime error`;

function getVersion(): string {
  const packageJson = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version?: unknown };

  if (typeof packageJson.version !== "string") {
    throw new Error("Could not determine Taboor version.");
  }

  return packageJson.version;
}

async function load(file: string): Promise<Snapshot> {
  const jiti = createJiti(import.meta.url);

  const jobs = await jiti.import<Record<string, any>>(resolve(file), {
    default: true,
  });

  return Object.fromEntries(
    Object.entries(jobs).map(([name, schema]) => {
      if (typeof schema?.["~standard"] !== "object" || !schema._zod) {
        throw new Error(`"${name}" is not a Zod 4 schema`);
      }

      // "input": fields with defaults are optional for the reader
      const jsonSchema = schema["~standard"].jsonSchema.input({
        target: "draft-2020-12",
      });

      const serialized = JSON.stringify(jsonSchema);

      if (serialized === undefined) {
        throw new Error(`Could not serialize schema for job "${name}".`);
      }

      return [name, JSON.parse(serialized)];
    }),
  );
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      jobs: { type: "string", default: "jobs.ts" },
      snapshot: { type: "string", default: "jobs.snapshot.json" },
      mode: { type: "string", default: "rolling" },
      "history-dir": { type: "string" },
      "snapshot-id": { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });

  // Handle informational options before loading project files.
  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  if (values.version) {
    console.log(`taboor ${getVersion()}`);
    return 0;
  }

  const [command] = positionals;

  if (
    positionals.length !== 1 ||
    (command !== "snapshot" && command !== "check") ||
    !["rolling", "drain-old"].includes(values.mode)
  ) {
    console.log(USAGE);
    return 2;
  }

  // Validate historical snapshot options.
  if (
    values["snapshot-id"] !== undefined &&
    values["history-dir"] === undefined
  ) {
    throw new Error("--snapshot-id requires --history-dir.");
  }

  if (
    command === "snapshot" &&
    values["history-dir"] !== undefined &&
    values["snapshot-id"] === undefined
  ) {
    throw new Error(
      "--history-dir requires --snapshot-id when creating a historical snapshot.",
    );
  }

  if (command === "check" && values["snapshot-id"] !== undefined) {
    throw new Error(
      "--snapshot-id can only be used with the snapshot command.",
    );
  }

  const current = await load(values.jobs);

  if (command === "snapshot") {
    // Save a historical snapshot when the history options are provided.
    if (
      values["history-dir"] !== undefined &&
      values["snapshot-id"] !== undefined
    ) {
      const saved = await saveHistoricalSnapshot(
        values["history-dir"],
        values["snapshot-id"],
        current,
      );

      console.log(
        `Saved historical snapshot "${saved.id}" with ${Object.keys(current).length} job(s) to ${values["history-dir"]}`,
      );

      return 0;
    }

    // Preserve the existing single-snapshot behavior.
    writeFileSync(values.snapshot, JSON.stringify(current, null, 2) + "\n");

    console.log(
      `Saved ${Object.keys(current).length} job(s) to ${values.snapshot}`,
    );

    return 0;
  }

  // Check against retained historical snapshots.
  if (values["history-dir"] !== undefined) {
    const snapshots = await loadHistoricalSnapshots(values["history-dir"]);

    if (snapshots.length === 0) {
      throw new Error(
        `No historical snapshots found in "${values["history-dir"]}". Save a historical snapshot first.`,
      );
    }

    const issues = compareHistorical(
      snapshots,
      current,
      values.mode as HistoricalMode,
    );

    const jobs = [
      ...new Set([
        ...snapshots.flatMap((snapshot) => Object.keys(snapshot.schemas)),
        ...Object.keys(current),
      ]),
    ];

    console.log(report(jobs, issues));

    return issues.some((issue) => !issue.warning) ? 1 : 0;
  }

  if (!existsSync(values.snapshot)) {
    throw new Error(
      `No snapshot at ${values.snapshot}. Run "taboor snapshot" first.`,
    );
  }

  const before: Snapshot = JSON.parse(readFileSync(values.snapshot, "utf8"));

  const issues = compare(before, current).filter(
    (i) => values.mode === "rolling" || i.breaks !== "forward",
  );

  const jobs = [...new Set([...Object.keys(before), ...Object.keys(current)])];

  console.log(report(jobs, issues));

  return issues.some((i) => !i.warning) ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(
      `taboor: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exitCode = 2;
  },
);
