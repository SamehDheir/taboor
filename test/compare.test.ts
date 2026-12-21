import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { compare } from "../src/compare.js";

const run = (a: z.ZodType, b: z.ZodType) =>
  compare(
    { j: z.toJSONSchema(a, { io: "input" }) },
    { j: z.toJSONSchema(b, { io: "input" }) },
  ).map((i) => `${i.path}:${i.breaks}`);
const base = z.object({ id: z.string(), kind: z.enum(["a", "b"]) });

test("identical schemas pass", () => assert.deepEqual(run(base, base), []));
test("new required field", () =>
  assert.deepEqual(run(base, base.extend({ n: z.number() })), [
    "j.n:backward",
  ]));
test("new optional or default field is safe", () =>
  assert.deepEqual(
    run(
      base,
      base.extend({ n: z.number().optional(), m: z.string().default("x") }),
    ),
    [],
  ));
test("removed required field", () =>
  assert.deepEqual(run(base, base.omit({ id: true })), ["j.id:forward"]));
test("type change", () =>
  assert.deepEqual(run(base, base.extend({ id: z.number() })), ["j.id:both"]));
test("enum narrowed", () =>
  assert.deepEqual(run(base, base.extend({ kind: z.enum(["a"]) })), [
    "j.kind:backward",
  ]));
test("nested array item", () =>
  assert.deepEqual(
    run(
      z.object({ x: z.array(base) }),
      z.object({ x: z.array(base.extend({ n: z.number() })) }),
    ),
    ["j.x[].n:backward"],
  ));
test("tighter constraint is reported", () =>
  assert.deepEqual(run(base, base.extend({ id: z.string().min(3) })), [
    "j.id:both",
  ]));
test("new job is only a warning", () => {
  const [issue] = compare({}, { j: z.toJSONSchema(base) });
  assert.equal(issue.warning, true);
});
