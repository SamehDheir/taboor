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
