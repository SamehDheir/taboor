import { test } from "node:test";
import assert from "node:assert/strict";

import { compareHistorical } from "../src/history-compare.js";

import type { Snapshot } from "../src/compare.js";
import type { HistoricalSnapshot } from "../src/history.js";

const previousSchema: Snapshot = {
  "email.send": {
    type: "object",
    properties: {
      to: { type: "string" },
    },
    required: ["to"],
  },
};

const currentSchema: Snapshot = {
  "email.send": {
    type: "object",
    properties: {
      to: { type: "string" },
    },
  },
  "report.generate": {
    type: "object",
    properties: {
      reportId: { type: "string" },
    },
    required: ["reportId"],
  },
};

function historicalSnapshot(
  id: string,
  createdAt: string,
  schemas: Snapshot,
): HistoricalSnapshot {
  return {
    formatVersion: 1,
    id,
    createdAt,
    schemas,
  };
}

const v1 = historicalSnapshot(
  "v1.0.0",
  "2026-01-01T00:00:00.000Z",
  previousSchema,
);

const v2 = historicalSnapshot(
  "v1.1.0",
  "2026-01-02T00:00:00.000Z",
  previousSchema,
);

test("checks backward compatibility against all historical snapshots", () => {
  const current: Snapshot = {
    "email.send": {
      type: "object",
      properties: {
        to: { type: "number" },
      },
      required: ["to"],
    },
  };

  const issues = compareHistorical([v1, v2], current, "rolling");

  assert.ok(issues.some((issue) => issue.sourceSnapshotId === "v1.0.0"));

  assert.ok(issues.some((issue) => issue.sourceSnapshotId === "v1.1.0"));
});

test("rolling checks forward compatibility only against the latest snapshot", () => {
  const issues = compareHistorical([v1, v2], currentSchema, "rolling");

  const forwardIssues = issues.filter(
    (issue) => issue.breaks === "forward" && !issue.warning,
  );

  assert.equal(forwardIssues.length, 1);
  assert.equal(forwardIssues[0].sourceSnapshotId, "v1.1.0");
});

test("new job warnings are reported only once in rolling mode", () => {
  const issues = compareHistorical([v1, v2], currentSchema, "rolling");

  const warnings = issues.filter((issue) => issue.warning);

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].sourceSnapshotId, "v1.1.0");
});

test("drain-old ignores forward compatibility issues and new-job warnings", () => {
  const issues = compareHistorical([v1, v2], currentSchema, "drain-old");

  assert.equal(
    issues.some((issue) => issue.breaks === "forward"),
    false,
  );

  assert.equal(
    issues.some((issue) => issue.warning),
    false,
  );
});

test("historical two-way issues become backward-only when old workers are irrelevant", () => {
  const oldSchema: Snapshot = {
    "invoice.create": {
      type: "object",
      properties: {
        orderId: { type: "string" },
      },
      required: ["orderId"],
    },
  };

  const newSchema: Snapshot = {
    "invoice.create": {
      type: "object",
      properties: {
        orderId: { type: "number" },
      },
      required: ["orderId"],
    },
  };

  const snapshot = historicalSnapshot(
    "v1.0.0",
    "2026-01-01T00:00:00.000Z",
    oldSchema,
  );

  const issues = compareHistorical([snapshot], newSchema, "drain-old");

  const invoiceIssue = issues.find((issue) => issue.job === "invoice.create");

  assert.ok(invoiceIssue);
  assert.equal(invoiceIssue.breaks, "backward");
  assert.equal(invoiceIssue.sourceSnapshotId, "v1.0.0");
});

test("rolling preserves both compatibility directions for the latest snapshot", () => {
  const oldSchema: Snapshot = {
    "invoice.create": {
      type: "object",
      properties: {
        orderId: { type: "string" },
      },
      required: ["orderId"],
    },
  };

  const newSchema: Snapshot = {
    "invoice.create": {
      type: "object",
      properties: {
        orderId: { type: "number" },
      },
      required: ["orderId"],
    },
  };

  const snapshot = historicalSnapshot(
    "v1.1.0",
    "2026-01-02T00:00:00.000Z",
    oldSchema,
  );

  const issues = compareHistorical([snapshot], newSchema, "rolling");

  const invoiceIssue = issues.find((issue) => issue.job === "invoice.create");

  assert.ok(invoiceIssue);
  assert.equal(invoiceIssue.breaks, "both");
  assert.equal(invoiceIssue.sourceSnapshotId, "v1.1.0");
});

test("latest snapshot is determined by creation time, not input order", () => {
  const issues = compareHistorical([v2, v1], currentSchema, "rolling");

  const warnings = issues.filter((issue) => issue.warning);

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].sourceSnapshotId, "v1.1.0");
});

test("returns no issues when there are no historical snapshots", () => {
  const issues = compareHistorical([], currentSchema, "rolling");

  assert.deepEqual(issues, []);
});
