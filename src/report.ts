import type { Issue } from "./compare.js";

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

// The queue is drawn once per broken direction: who is waiting, and who chokes on it.
const lanes = [
  { dir: "backward", from: "old jobs", to: "new worker" },
  { dir: "forward", from: "new jobs", to: "old worker" },
] as const;

export function report(jobs: string[], issues: Issue[]): string {
  const out: string[] = [""];
  let broken = 0;
  let warned = 0;
  for (const job of jobs) {
    const mine = issues.filter((i) => i.job === job);
    if (!mine.length) {
      out.push(
        `  ${paint("bold", job)}  ${paint("green", "■ ■ ■ ──▶")} ${paint("dim", "flows")}`,
        "",
      );
      continue;
    }
    if (mine.every((i) => i.warning)) {
      warned++;
      out.push(
        `  ${paint("bold", job)}  ${paint("yellow", "■ ■ ■ ──?")} ${paint("dim", "careful")}`,
      );
      for (const i of mine) out.push(paint("dim", `      ${i.message}`));
      out.push("");
      continue;
    }
    broken++;
    out.push(`  ${paint("bold", job)}`);
    for (const lane of lanes) {
      const hits = mine.filter(
        (i) => i.breaks === lane.dir || i.breaks === "both",
      );
      if (!hits.length) continue;
      out.push(`  ${lane.from}  ${paint("red", "■ ■ ■ ──✕")}  ${lane.to}`);
      for (const h of hits)
        out.push(
          paint(
            "dim",
            `      ${h.path.slice(job.length).replace(/^\./, "") || "(job)"}: ${h.message}`,
          ),
        );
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
