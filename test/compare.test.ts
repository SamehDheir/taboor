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

test("optional field becoming required breaks backward compatibility", () =>
  assert.deepEqual(
    run(
      base.extend({ locale: z.string().optional() }),
      base.extend({ locale: z.string() }),
    ),
    ["j.locale:backward"],
  ));

test("required field becoming optional breaks forward compatibility", () =>
  assert.deepEqual(
    run(
      base.extend({ locale: z.string() }),
      base.extend({ locale: z.string().optional() }),
    ),
    ["j.locale:forward"],
  ));

test("enum expansion breaks forward compatibility", () =>
  assert.deepEqual(run(base, base.extend({ kind: z.enum(["a", "b", "c"]) })), [
    "j.kind:forward",
  ]));

test("enum replacement reports both directions", () =>
  assert.deepEqual(run(base, base.extend({ kind: z.enum(["b", "c"]) })), [
    "j.kind:backward",
    "j.kind:forward",
  ]));

test("nested required field is detected", () =>
  assert.deepEqual(
    run(
      z.object({
        profile: z.object({ id: z.string() }),
      }),
      z.object({
        profile: z.object({
          id: z.string(),
          locale: z.string(),
        }),
      }),
    ),
    ["j.profile.locale:backward"],
  ));

test("adding a required field to a strict object reports both directions", () =>
  assert.deepEqual(
    run(
      z.object({ id: z.string() }).strict(),
      z.object({ id: z.string(), locale: z.string() }).strict(),
    ),
    ["j.locale:backward", "j.locale:forward"],
  ));

test("enum changes do not hide other constraint changes", () => {
  const issues = compare(
    {
      j: {
        type: "string",
        enum: ["a", "b"],
        minLength: 1,
      },
    },
    {
      j: {
        type: "string",
        enum: ["a"],
        minLength: 3,
      },
    },
  );

  assert.deepEqual(
    issues.map((i) => `${i.path}:${i.breaks}`),
    ["j:backward", "j:both"],
  );
});
