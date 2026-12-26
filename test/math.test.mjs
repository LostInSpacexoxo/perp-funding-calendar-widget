import test from "node:test";
import assert from "node:assert/strict";
import {
  HOUR,
  normalize,
  schedule,
  countdown,
  annualize,
} from "../dist/math.js";

const now = Date.parse("2026-01-01T10:30:01Z");
test("simple APR preserves decimals and sign", () => {
  assert.equal(annualize("0.0001", 8 * HOUR), "0.1095");
  assert.equal(
    annualize("-0.00001234567890123456789", HOUR),
    "-0.1081481471748148147164",
  );
  assert.equal(annualize(0, 4 * HOUR), "0");
  for (const bad of [0, -1, Infinity, NaN, 1])
    assert.throws(() => annualize("1", bad));
  for (const bad of ["", null, NaN, "1e999999999", "<img>"])
    assert.throws(() => annualize(bad, HOUR));
});
test("UTC alignment, rolling 24 hours, exact boundary and countdown", () => {
  const row = normalize({ rate: "0.001", intervalMs: 8 * HOUR }, now);
  const next = Date.parse("2026-01-01T16:00:00Z");
  assert.equal(row.nextAt, next);
  assert.equal(row.derived, true);
  assert.equal(countdown(next, now), "05:29:59");
  assert.equal(countdown(next, next + 1), "00:00:00");
  assert.deepEqual(schedule(row, now), [
    next,
    next + 8 * HOUR,
    next + 16 * HOUR,
  ]);
  assert.deepEqual(schedule(row, next), [
    next + 8 * HOUR,
    next + 16 * HOUR,
    next + 24 * HOUR,
  ]);
  const hourly = normalize(
    { rate: 0, intervalMs: HOUR, nextAt: now + 12345 },
    now,
  );
  assert.equal(hourly.derived, false);
  assert.equal(schedule(hourly, now).length, 24);
  assert.equal(schedule(hourly, now)[0], now + 12345);
});
