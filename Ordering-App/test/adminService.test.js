const test = require("node:test");
const assert = require("node:assert/strict");
const { getManilaRange, salesSeries } = require("../services/adminService");

test("computes sales boundaries using Asia/Manila calendar days", () => {
  const now = new Date("2026-12-13T10:00:00.000Z");
  assert.equal(getManilaRange("day", now).start.toISOString(), "2026-12-12T16:00:00.000Z");
  assert.equal(getManilaRange("week", now).start.toISOString(), "2026-12-06T16:00:00.000Z");
  assert.equal(getManilaRange("month", now).start.toISOString(), "2026-11-30T16:00:00.000Z");
  assert.throws(() => getManilaRange("year", now), /day, week, or month/);
});

test("fills missing weekly buckets and labels them in Manila time", () => {
  const start = new Date("2026-12-06T16:00:00.000Z");
  const series = salesSeries("week", [{ bucket: "2026-12-07", revenue: 240 }], start);
  assert.equal(series.length, 7);
  assert.deepEqual(series[0], { label: "Mon", revenue: 240 });
  assert.deepEqual(series[6], { label: "Sun", revenue: 0 });
});
