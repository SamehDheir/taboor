import type { Issue } from "./compare.js";

type ReportIssue = Issue & {
  sourceSnapshotId?: string;
};

type Style = "red" | "green" | "yellow" | "dim" | "bold";

const codes: Record<Style, number> = {
  red: 31,
  green: 32,
  yellow: 33,
  dim: 2,
  bold: 1,
};

const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

const paint = (s: Style, t: string) =>
  color ? `\x1b[${codes[s]}m${t}\x1b[0m` : t;

const lanes = [
  { dir: "backward", from: "old jobs", to: "new worker" },
  { dir: "forward", from: "new jobs", to: "old worker" },
] as const;

export function report(jobs: string[], issues: ReportIssue[]): string {
  const out: string[] = [""];
  let broken = 0;
  let warned = 0;

  for (const job of jobs) {
    const mine = issues.filter((i) => i.job === job);
    const breaking = mine.filter((i) => !i.warning);
    const warnings = mine.filter((i) => i.warning);

    if (breaking.length === 0 && warnings.length === 0) {
      out.push(
        `  ${paint("bold", job)}  ${paint("green", "■ ■ ■ ──▶")} ${paint("dim", "flows")}`,
        "",
      );
      continue;
    }

    if (breaking.length === 0) {
      warned++;

      out.push(
        `  ${paint("bold", job)}  ${paint("yellow", "■ ■ ■ ──?")} ${paint("dim", "careful")}`,
      );

      for (const issue of warnings) {
        const source = issue.sourceSnapshotId
          ? `[${issue.sourceSnapshotId}] `
          : "";

        out.push(paint("dim", `      ${source}${issue.message}`));
      }

      out.push("");
      continue;
    }

    broken++;
    out.push(`  ${paint("bold", job)}`);

    for (const lane of lanes) {
      const hits = breaking.filter(
        (i) => i.breaks === lane.dir || i.breaks === "both",
      );

      if (!hits.length) continue;

      out.push(`  ${lane.from}  ${paint("red", "■ ■ ■ ──✕")}  ${lane.to}`);

      for (const issue of hits) {
        const source = issue.sourceSnapshotId
          ? `[${issue.sourceSnapshotId}] `
          : "";

        const path = issue.path.slice(job.length).replace(/^\./, "") || "(job)";

        out.push(paint("dim", `      ${source}${path}: ${issue.message}`));
      }
    }

    // A job can have both breaking changes and warnings.
    // Display both, but count each category independently.
    if (warnings.length > 0) {
      warned++;

      out.push(
        `  ${paint("yellow", "warning")}  ${paint("dim", "■ ■ ■ ──? careful")}`,
      );

      for (const issue of warnings) {
        const source = issue.sourceSnapshotId
          ? `[${issue.sourceSnapshotId}] `
          : "";

        out.push(paint("dim", `      ${source}${issue.message}`));
      }
    }

    out.push("");
  }

  if (broken) {
    out.push(
      paint("red", `  stuck: ${broken} of ${jobs.length}. Don't deploy yet.`),
    );
  }

  if (warned) {
    out.push(
      paint(
        "yellow",
        `  warnings: ${warned} of ${jobs.length}. Review before deploying.`,
      ),
    );
  }

  if (!broken && !warned) {
    out.push(paint("green", "  the line is clear."));
  }

  out.push("");

  return out.join("\n");
}
