import assert from "node:assert/strict";
import { test } from "node:test";
import { isDue } from "../src/schedule.ts";

test("runs only the cron matching Copenhagen time in winter (CET, UTC+1)", () => {
  assert.equal(isDue("7 7 * * *", new Date("2026-12-07T07:07:00Z")), true);
  assert.equal(isDue("7 6 * * *", new Date("2026-12-07T06:07:00Z")), false);
  assert.equal(isDue("7 14 * * *", new Date("2026-12-07T14:07:00Z")), true);
  assert.equal(isDue("7 13 * * *", new Date("2026-12-07T13:07:00Z")), false);
});

test("runs only the cron matching Copenhagen time in summer (CEST, UTC+2)", () => {
  assert.equal(isDue("7 6 * * *", new Date("2026-07-07T06:07:00Z")), true);
  assert.equal(isDue("7 7 * * *", new Date("2026-07-07T07:07:00Z")), false);
  assert.equal(isDue("7 13 * * *", new Date("2026-07-07T13:07:00Z")), true);
  assert.equal(isDue("7 14 * * *", new Date("2026-07-07T14:07:00Z")), false);
});

test("delayed scheduled runs keep the correct decision", () => {
  assert.equal(isDue("7 7 * * *", new Date("2026-12-07T08:40:00Z")), true);
  assert.equal(isDue("7 6 * * *", new Date("2026-07-07T07:55:00Z")), true);
});

test("manual and local runs are always due; unexpected crons fail loudly", () => {
  assert.equal(isDue(undefined, new Date()), true);
  assert.equal(isDue("", new Date()), true);
  assert.throws(() => isDue("7 9 * * *", new Date()), /supported Copenhagen slot/u);
});
