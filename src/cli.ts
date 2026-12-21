#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createJiti } from "jiti";
import { compare, type Snapshot } from "./compare.js";
import { report } from "./report.js";

const USAGE = `taboor <snapshot|check> [--jobs jobs.ts] [--snapshot jobs.snapshot.json] [--mode rolling|drain-old]

  snapshot   save the current schemas
  check      compare current schemas with the snapshot (exit 1 if breaking)
  --mode     rolling (default): old and new workers run together
             drain-old: all workers restart at once, only queued jobs matter`;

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
        schema["~standard"].jsonSchema.input({ target: "draft-2020-12" }),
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
    },
  });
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
    writeFileSync(values.snapshot, JSON.stringify(current, null, 2) + "\n");
    console.log(
      `Saved ${Object.keys(current).length} job(s) to ${values.snapshot}`,
    );
    return 0;
  }
  if (!existsSync(values.snapshot))
    throw new Error(
      `No snapshot at ${values.snapshot}. Run "taboor snapshot" first.`,
    );
  const before: Snapshot = JSON.parse(readFileSync(values.snapshot, "utf8"));
  const issues = compare(before, current).filter(
    (i) => values.mode === "rolling" || i.breaks !== "forward",
  );
  const jobs = [...new Set([...Object.keys(before), ...Object.keys(current)])];
  console.log(report(jobs, issues));
  return issues.some((i) => !i.warning) ? 1 : 0;
}

main().then(
  (code) => (process.exitCode = code),
  (err) => {
    console.error(`taboor: ${err.message}`);
    process.exitCode = 2;
  },
);
