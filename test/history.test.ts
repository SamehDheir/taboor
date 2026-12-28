import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  saveHistoricalSnapshot,
  loadHistoricalSnapshots,
} from "../src/history.js";

import type { Snapshot } from "../src/compare.js";

const schemas: Snapshot = {
  "invoice.create": {
    type: "object",
    properties: {
      orderId: { type: "string" },
    },
    required: ["orderId"],
  },
};

async function withTempDir(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "taboor-history-"));

  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("creates and loads multiple historical snapshots", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, ".taboor", "history");

    await saveHistoricalSnapshot(historyDir, "v1.0.0", schemas);
    await saveHistoricalSnapshot(historyDir, "v1.1.0", schemas);

    const snapshots = await loadHistoricalSnapshots(historyDir);

    assert.equal(snapshots.length, 2);

    assert.deepEqual(snapshots.map((snapshot) => snapshot.id).sort(), [
      "v1.0.0",
      "v1.1.0",
    ]);

    assert.ok(snapshots.every((snapshot) => snapshot.formatVersion === 1));
    assert.deepEqual(snapshots[0].schemas, schemas);
  });
});

test("creates the history directory automatically", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    await saveHistoricalSnapshot(historyDir, "v1.0.0", schemas);

    const files = await readdir(historyDir);

    assert.deepEqual(files, ["v1.0.0.json"]);
  });
});

test("rejects duplicate snapshot IDs", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    await saveHistoricalSnapshot(historyDir, "v1.0.0", schemas);

    await assert.rejects(saveHistoricalSnapshot(historyDir, "v1.0.0", schemas));
  });
});

test("returns an empty list when history directory is missing", async () => {
  await withTempDir(async (directory) => {
    const snapshots = await loadHistoricalSnapshots(join(directory, "missing"));

    assert.deepEqual(snapshots, []);
  });
});

test("rejects corrupted JSON snapshots", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    await mkdir(historyDir, { recursive: true });

    await writeFile(join(historyDir, "v1.0.0.json"), "{ invalid json");

    await assert.rejects(loadHistoricalSnapshots(historyDir));
  });
});

test("rejects unsupported snapshot format versions", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    await mkdir(historyDir, { recursive: true });

    await writeFile(
      join(historyDir, "v1.0.0.json"),
      JSON.stringify({
        formatVersion: 99,
        id: "v1.0.0",
        createdAt: new Date().toISOString(),
        schemas,
      }),
    );

    await assert.rejects(loadHistoricalSnapshots(historyDir));
  });
});

test("rejects unsafe snapshot IDs", async () => {
  await withTempDir(async (directory) => {
    await assert.rejects(
      saveHistoricalSnapshot(join(directory, "history"), "../outside", schemas),
    );
  });
});

test("concurrent writes with the same ID never overwrite a snapshot", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    const first: Snapshot = {
      job: { type: "string" },
    };

    const second: Snapshot = {
      job: { type: "number" },
    };

    const results = await Promise.allSettled([
      saveHistoricalSnapshot(historyDir, "v1.0.0", first),
      saveHistoricalSnapshot(historyDir, "v1.0.0", second),
    ]);

    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1,
    );

    assert.equal(
      results.filter((result) => result.status === "rejected").length,
      1,
    );

    const snapshots = await loadHistoricalSnapshots(historyDir);

    assert.equal(snapshots.length, 1);

    assert.ok(
      JSON.stringify(snapshots[0].schemas) === JSON.stringify(first) ||
        JSON.stringify(snapshots[0].schemas) === JSON.stringify(second),
    );
  });
});

test("rejects schemas containing non-JSON values", async () => {
  await withTempDir(async (directory) => {
    const invalidSchemas = {
      job: {
        type: "object",
        properties: {
          value: {
            type: "string",
            unsupported: undefined,
          },
        },
      },
    } as unknown as Snapshot;

    await assert.rejects(
      saveHistoricalSnapshot(
        join(directory, "history"),
        "v1.0.0",
        invalidSchemas,
      ),
      /JSON|serializable/i,
    );
  });
});

test("rejects snapshot ID that does not match its filename", async () => {
  await withTempDir(async (directory) => {
    const historyDir = join(directory, "history");

    await mkdir(historyDir, { recursive: true });

    await writeFile(
      join(historyDir, "v1.0.0.json"),
      JSON.stringify({
        formatVersion: 1,
        id: "v1.1.0",
        createdAt: new Date().toISOString(),
        schemas,
      }),
    );

    await assert.rejects(
      loadHistoricalSnapshots(historyDir),
      /Snapshot ID mismatch/,
    );
  });
});
