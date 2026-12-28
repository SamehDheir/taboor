import { test } from "node:test";
import assert from "node:assert/strict";

import { report } from "../src/report.js";
import type { Issue } from "../src/compare.js";

test("keeps similarly prefixed job names separate", () => {
  const issues: Issue[] = [
    {
      job: "email.send",
      path: "email.send.locale",
      message: "required field added",
      breaks: "backward",
    },
  ];

  const output = report(["email", "email.send"], issues);

  assert.match(output, /email\s+.*flows/);
  assert.match(output, /stuck: 1 of 2/);
});

test("reports warnings separately from a clear line", () => {
  const issues: Issue[] = [
    {
      job: "email.send",
      path: "email.send",
      message: "new job: deploy workers before producers",
      breaks: "forward",
      warning: true,
    },
  ];

  const output = report(["email.send"], issues);

  assert.match(output, /careful/);
  assert.match(output, /warnings: 1 of 1/i);
  assert.doesNotMatch(output, /the line is clear\./);
});

test("reports breaking changes and warnings together", () => {
  const issues: Issue[] = [
    {
      job: "invoice.create",
      path: "invoice.create.orderId",
      message: "type or shape changed",
      breaks: "both",
    },
    {
      job: "report.generate",
      path: "report.generate",
      message: "new job: deploy workers before producers",
      breaks: "forward",
      warning: true,
    },
  ];

  const output = report(["invoice.create", "report.generate"], issues);

  assert.match(output, /stuck: 1 of 2/);
  assert.match(output, /warnings: 1 of 2/);
  assert.doesNotMatch(output, /the line is clear\./);
});

test("includes historical snapshot IDs in issue details", () => {
  const issues = [
    {
      job: "invoice.create",
      path: "invoice.create.orderId",
      message: "type or shape changed",
      breaks: "backward" as const,
      sourceSnapshotId: "v1.0.0",
    },
    {
      job: "invoice.create",
      path: "invoice.create.orderId",
      message: "type or shape changed",
      breaks: "both" as const,
      sourceSnapshotId: "v1.1.0",
    },
  ];

  const output = report(["invoice.create"], issues);

  assert.match(output, /\[v1\.0\.0\]/);
  assert.match(output, /\[v1\.1\.0\]/);
});

test("reports warnings alongside breaking changes for the same job", () => {
  const issues = [
    {
      job: "invoice.create",
      path: "invoice.create.orderId",
      message: "type or shape changed",
      breaks: "backward" as const,
      sourceSnapshotId: "v1.0.0",
    },
    {
      job: "invoice.create",
      path: "invoice.create",
      message: "new job: deploy workers before producers",
      breaks: "forward" as const,
      warning: true,
      sourceSnapshotId: "v2.0.0",
    },
  ];

  const output = report(["invoice.create"], issues);

  assert.match(output, /stuck: 1 of 1/);
  assert.match(output, /warnings: 1 of 1/);
  assert.match(output, /\[v1\.0\.0\]/);
  assert.match(output, /\[v2\.0\.0\]/);
  assert.match(output, /new job:/);
});
