
import { compare, type Issue, type Snapshot } from "./compare.js";
import type { HistoricalSnapshot } from "./history.js";

export type HistoricalMode = "rolling" | "drain-old";

export interface HistoricalIssue extends Issue {
  sourceSnapshotId: string;
}

export function compareHistorical(
  snapshots: HistoricalSnapshot[],
  current: Snapshot,
  mode: HistoricalMode,
): HistoricalIssue[] {
  const ordered = [...snapshots].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );

  const latestIndex = ordered.length - 1;
  const out: HistoricalIssue[] = [];

  for (let index = 0; index < ordered.length; index++) {
    const snapshot = ordered[index];
    const isLatest = index === latestIndex;

    const issues = compare(snapshot.schemas, current);

    for (const issue of issues) {
      // New jobs are reported only against the latest snapshot
      // during rolling deployments.
      if (issue.warning) {
        if (mode === "rolling" && isLatest) {
          out.push({
            ...issue,
            sourceSnapshotId: snapshot.id,
          });
        }

        continue;
      }

      if (issue.breaks === "backward") {
        out.push({
          ...issue,
          sourceSnapshotId: snapshot.id,
        });

        continue;
      }

      if (issue.breaks === "forward") {
        // Only the latest worker may still be running
        // during a rolling deployment.
        if (mode === "rolling" && isLatest) {
          out.push({
            ...issue,
            sourceSnapshotId: snapshot.id,
          });
        }

        continue;
      }

      // A historical two-way issue is backward-only for older
      // snapshots because compatibility with their workers
      // is no longer relevant.
      out.push({
        ...issue,
        breaks:
          mode === "rolling" && isLatest
            ? "both"
            : "backward",
        sourceSnapshotId: snapshot.id,
      });
    }
  }

  return out;
}
