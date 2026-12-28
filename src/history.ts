import { randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

import type { Snapshot } from "./compare.js";

export interface HistoricalSnapshot {
  formatVersion: 1;
  id: string;
  createdAt: string;
  schemas: Snapshot;
}

const FORMAT_VERSION = 1;
const SNAPSHOT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String(error.code);
  }

  return undefined;
}

function validateSnapshotId(id: string): void {
  if (!SNAPSHOT_ID_PATTERN.test(id)) {
    throw new Error(
      `Invalid snapshot ID "${id}". Use 1-128 letters, numbers, dots, underscores, or hyphens, starting with a letter or number.`,
    );
  }
}

function assertJsonValue(
  value: unknown,
  path: string,
  ancestors = new Set<object>(),
): void {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`${path} contains a non-JSON number.`);
    }
    return;
  }

  if (typeof value !== "object") {
    throw new Error(`${path} contains a non-JSON value.`);
  }

  if (ancestors.has(value)) {
    throw new Error(`${path} contains a circular reference.`);
  }

  ancestors.add(value);

  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        throw new Error(`${path} contains a non-JSON array.`);
      }

      for (const key of Reflect.ownKeys(value)) {
        if (key === "length") continue;

        if (typeof key !== "string") {
          throw new Error(`${path} contains a symbol property.`);
        }

        const index = Number(key);

        if (
          !Number.isInteger(index) ||
          index < 0 ||
          String(index) !== key ||
          index >= value.length
        ) {
          throw new Error(`${path} contains an unsupported array property.`);
        }

        const descriptor = Object.getOwnPropertyDescriptor(value, key);

        if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
          throw new Error(`${path}[${key}] is not a JSON value.`);
        }
      }

      for (let index = 0; index < value.length; index++) {
        if (!Object.hasOwn(value, index)) {
          throw new Error(`${path} contains a sparse array.`);
        }

        const descriptor = Object.getOwnPropertyDescriptor(
          value,
          String(index),
        );

        assertJsonValue(descriptor?.value, `${path}[${index}]`, ancestors);
      }

      return;
    }

    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error(`${path} contains a non-JSON object.`);
    }

    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") {
        throw new Error(`${path} contains a symbol property.`);
      }

      const descriptor = Object.getOwnPropertyDescriptor(value, key);

      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new Error(`${path}.${key} is not a JSON value.`);
      }

      assertJsonValue(descriptor.value, `${path}.${key}`, ancestors);
    }
  } finally {
    ancestors.delete(value);
  }
}

export function validateHistoricalSnapshot(
  value: unknown,
  expectedId?: string,
): HistoricalSnapshot {
  if (!isPlainRecord(value)) {
    throw new Error("Historical snapshot must be a JSON object.");
  }

  if (value.formatVersion !== FORMAT_VERSION) {
    throw new Error(
      `Unsupported historical snapshot format version: ${String(value.formatVersion)}.`,
    );
  }

  if (typeof value.id !== "string") {
    throw new Error("Historical snapshot ID must be a string.");
  }

  validateSnapshotId(value.id);

  if (expectedId !== undefined && value.id !== expectedId) {
    throw new Error(
      `Snapshot ID mismatch: expected "${expectedId}", received "${value.id}".`,
    );
  }

  if (typeof value.createdAt !== "string") {
    throw new Error("Historical snapshot createdAt must be a string.");
  }

  const createdAt = new Date(value.createdAt);

  if (
    !Number.isFinite(createdAt.getTime()) ||
    createdAt.toISOString() !== value.createdAt
  ) {
    throw new Error(
      "Historical snapshot createdAt must be a valid ISO 8601 timestamp.",
    );
  }

  if (!isPlainRecord(value.schemas)) {
    throw new Error("Historical snapshot schemas must be a JSON object.");
  }

  for (const [job, schema] of Object.entries(value.schemas)) {
    if (!job.trim() || !isPlainRecord(schema)) {
      throw new Error(
        `Invalid schema for job "${job}". Each job must have a JSON Schema object.`,
      );
    }
  }

  assertJsonValue(value.schemas, "$.schemas");

  return value as unknown as HistoricalSnapshot;
}

export async function saveHistoricalSnapshot(
  historyDir: string,
  id: string,
  schemas: Snapshot,
): Promise<HistoricalSnapshot> {
  validateSnapshotId(id);

  const snapshot = validateHistoricalSnapshot({
    formatVersion: FORMAT_VERSION,
    id,
    createdAt: new Date().toISOString(),
    schemas,
  });

  const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;

  await mkdir(historyDir, { recursive: true });

  const targetPath = join(historyDir, `${id}.json`);
  const temporaryPath = join(historyDir, `.${id}.${randomUUID()}.tmp`);

  try {
    const file = await open(temporaryPath, "wx", 0o666);

    try {
      await file.writeFile(serialized, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }

    // A hard link atomically creates the destination without overwriting it.
    await link(temporaryPath, targetPath);

    return snapshot;
  } catch (error) {
    if (errorCode(error) === "EEXIST") {
      throw new Error(`Historical snapshot "${id}" already exists.`, {
        cause: error,
      });
    }

    throw error;
  } finally {
    await unlink(temporaryPath).catch((error: unknown) => {
      if (errorCode(error) !== "ENOENT") {
        throw error;
      }
    });
  }
}

export async function loadHistoricalSnapshots(
  historyDir: string,
): Promise<HistoricalSnapshot[]> {
  let entries;

  try {
    entries = await readdir(historyDir, { withFileTypes: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return [];
    }

    throw error;
  }

  const files = entries
    .filter((entry) => entry.name.endsWith(".json"))
    .sort((a, b) => a.name.localeCompare(b.name));

  const snapshots: HistoricalSnapshot[] = [];

  for (const entry of files) {
    if (!entry.isFile()) {
      throw new Error(
        `Historical snapshot "${entry.name}" must be a regular file.`,
      );
    }

    const expectedId = entry.name.slice(0, -".json".length);
    const filePath = join(historyDir, entry.name);

    let parsed: unknown;

    try {
      parsed = JSON.parse(await readFile(filePath, "utf8"));
    } catch (error) {
      throw new Error(
        `Unable to read historical snapshot "${entry.name}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }

    snapshots.push(validateHistoricalSnapshot(parsed, expectedId));
  }

  return snapshots.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}
