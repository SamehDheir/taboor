#!/usr/bin/env node

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createJiti } from "jiti";
import { compare, type Snapshot } from "./compare.js";
import { report } from "./report.js";

const USAGE = `Usage: taboor <snapshot|check> [options]

Commands:
  snapshot                 Save the current schemas
  check                    Compare schemas with the saved snapshot

Options:
  --jobs <file>            Jobs schema file (default: jobs.ts)
  --snapshot <file>        Snapshot file (default: jobs.snapshot.json)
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
      return [
        name,
        schema["~standard"].jsonSchema.input({
          target: "draft-2020-12",
        }),
      ];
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
    (command !== "snapshot" && command !== "check") ||
    !["rolling", "drain-old"].includes(values.mode)
  ) {
    console.log(USAGE);
    return 2;
  }

  const current = await load(values.jobs);

  if (command === "snapshot") {
    writeFileSync(
      values.snapshot,
      JSON.stringify(current, null, 2) + "\n",
    );

    console.log(
      `Saved ${Object.keys(current).length} job(s) to ${values.snapshot}`,
    );

    return 0;
  }

  if (!existsSync(values.snapshot)) {
    throw new Error(
      `No snapshot at ${values.snapshot}. Run "taboor snapshot" first.`,
    );
  }

  const before: Snapshot = JSON.parse(
    readFileSync(values.snapshot, "utf8"),
  );

  const issues = compare(before, current).filter(
    (i) => values.mode === "rolling" || i.breaks !== "forward",
  );

  const jobs = [
    ...new Set([...Object.keys(before), ...Object.keys(current)]),
  ];

  console.log(report(jobs, issues));

  return issues.some((i) => !i.warning) ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    console.error(`taboor: ${err.message}`);
    process.exitCode = 2;
  },
);
