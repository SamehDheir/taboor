export type Schema = Record<string, any>;
export type Snapshot = Record<string, Schema>;

/** backward: new worker reads old jobs. forward: old worker reads new jobs. */
export interface Issue {
  job: string;
  path: string;
  message: string;
  breaks: "backward" | "forward" | "both";
  /** Warnings are shown but do not fail the check. */
  warning?: boolean;
}

const same = (a: unknown, b: unknown): boolean => stable(a) === stable(b);
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x).sort(([a], [b]) => a.localeCompare(b)),
        )
      : x,
  );

function diff(
  a: Schema,
  b: Schema,
  path: string,
  out: Issue[],
  job: string,
): void {
  if (same(a, b)) return;
  const add = (p: string, message: string, breaks: Issue["breaks"]) => {
    out.push({ job, path: p, message, breaks });
  };

  if (a.type !== b.type) return add(path, "type or shape changed", "both");

  if (a.enum && b.enum) {
    const removed = a.enum.filter((v: unknown) => !b.enum.includes(v));
    const added = b.enum.filter((v: unknown) => !a.enum.includes(v));

    if (removed.length)
      add(path, `enum values removed: ${removed.join(", ")}`, "backward");

    if (added.length)
      add(path, `enum values added: ${added.join(", ")}`, "forward");

    const withoutEnum = (schema: Schema) =>
      Object.fromEntries(
        Object.entries(schema).filter(([key]) => key !== "enum"),
      );

    if (!same(withoutEnum(a), withoutEnum(b)))
      add(path, "constraints changed, review manually", "both");

    return;
  }

  if (a.type === "object" && a.properties && b.properties) {
    const oldReq = new Set<string>(a.required ?? []);
    const newReq = new Set<string>(b.required ?? []);
    const keys = new Set([
      ...Object.keys(a.properties),
      ...Object.keys(b.properties),
    ]);
    for (const key of keys) {
      const p = `${path}.${key}`;
      const before = Object.hasOwn(a.properties, key)
        ? a.properties[key]
        : undefined;
      const after = Object.hasOwn(b.properties, key)
        ? b.properties[key]
        : undefined;
      if (!before) {
        if (newReq.has(key)) add(p, "required field added", "backward");
        if (a.additionalProperties === false)
          add(p, "field added to a strict object", "forward");
      } else if (!after) {
        if (oldReq.has(key)) add(p, "required field removed", "forward");
        if (b.additionalProperties === false)
          add(p, "field removed from a strict object", "backward");
      } else {
        if (!oldReq.has(key) && newReq.has(key))
          add(p, "field became required", "backward");
        if (oldReq.has(key) && !newReq.has(key))
          add(p, "field became optional", "forward");
        diff(before, after, p, out, job);
      }
    }
    const rest = ({ properties, required, ...r }: Schema) => r;
    if (!same(rest(a), rest(b)))
      add(path, "object rules changed, review manually", "both");
    return;
  }

  if (a.type === "array" && a.items && b.items) {
    diff(a.items, b.items, `${path}[]`, out, job);
    const rest = ({ items, ...r }: Schema) => r;
    if (!same(rest(a), rest(b)))
      add(path, "array rules changed, review manually", "both");
    return;
  }

  // Anything we cannot reason about (unions, min/max, formats) is reported, never ignored.
  add(path, "constraints changed, review manually", "both");
}

export function compare(before: Snapshot, after: Snapshot): Issue[] {
  const out: Issue[] = [];
  for (const job of Object.keys(before)) {
    if (!Object.hasOwn(after, job))
      out.push({
        job,
        path: job,
        message: "job removed",
        breaks: "backward",
      });
    else diff(before[job], after[job], job, out, job);
  }
  for (const job of Object.keys(after)) {
    if (!Object.hasOwn(before, job))
      out.push({
        job,
        path: job,
        message: "new job: deploy workers before producers",
        breaks: "forward",
        warning: true,
      });
  }
  return out;
}
