"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { checkArgs } = require("../app/core/args.js");
const { TallyError } = require("../app/core/tally.js");

const schema = {
  required: ["company"],
  properties: {
    company: { type: "string" },
    limit: { type: "integer", minimum: 1, maximum: 100 },
    kind: { type: "string", enum: ["a", "b"] },
    lines: { type: "array", minItems: 1, maxItems: 2, items: { properties: { amount: { type: "number" } } } },
  },
};

test("accepts valid arguments", () => {
  checkArgs(schema, { company: "X", limit: 10, kind: "a", lines: [{ amount: 1.5 }] });
});

test("rejects missing, unknown, mistyped and out-of-range fields", () => {
  const bad = [
    {}, { company: "" }, { company: "X", extra: 1 }, { company: "X", limit: 1.5 }, { company: "X", limit: 101 },
    { company: "X", kind: "c" }, { company: "X", lines: [] }, { company: "X", lines: [{}, {}, {}] },
    { company: "X", lines: [{ amount: "1" }] }, { company: "X", lines: [null] },
  ];
  for (const args of bad) assert.throws(() => checkArgs(schema, args), TallyError, JSON.stringify(args));
});

test("the local program may ask for more than a chat", () => {
  checkArgs(schema, { company: "X", limit: 5000 }, "", true);
  checkArgs(schema, { company: "X", lines: [{}, {}, {}] }, "", true);
});
