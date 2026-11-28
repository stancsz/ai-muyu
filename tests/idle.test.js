import assert from "node:assert/strict";
import { test } from "node:test";
import { BURST_HITS, OFFLINE_CAP_MS, TIERS, buyUpgrade, knock, restoreProgress, settleIdle,
  spendCharge, tierAt, upgradePower } from "../site/idle.js";

const start = 100_000;

test("legacy score and mute survive migration and spending is never credited again", () => {
  const progress = restoreProgress({ count: 36, muted: true }, start);
  assert.equal(progress.balance, 36);
  assert.equal(progress.look, 2);
  assert.equal(progress.muted, true);
  assert.ok(buyUpgrade(progress, "lamp", start));
  assert.equal(progress.count, 36);
  assert.equal(progress.balance, 0);
  assert.equal(restoreProgress(JSON.parse(JSON.stringify(progress)), start + 100).balance, 0);
});

test("new score unlocks permanent light and a first lamp purchase", () => {
  const progress = restoreProgress(null, start);
  for (let index = 0; index < 12; index++) knock(progress);
  assert.equal(TIERS[progress.look].id, "glow");
  assert.equal(buyUpgrade(progress, "lamp", start + 2_000), false);
  for (let index = 12; index < 36; index++) knock(progress);
  assert.equal(TIERS[progress.look].id, "blessing");
  assert.equal(progress.charge, 0);
  assert.ok(buyUpgrade(progress, "lamp", start + 4_000));
  assert.equal(upgradePower(progress, "lamp"), 1);
});

test("first lamp pays a ten-minute absence once, preserves fractions and caps long absences", () => {
  const progress = restoreProgress({ count: 36 }, start);
  assert.ok(buyUpgrade(progress, "lamp", start));
  const resumed = start + 600_000;
  assert.equal(settleIdle(progress, resumed - 500), 599);
  assert.equal(settleIdle(progress, resumed), 1);
  assert.equal(progress.count, 636);
  assert.equal(TIERS[tierAt(progress.count)].id, "jade");
  const loaded = restoreProgress(progress, resumed);
  assert.equal(settleIdle(loaded, resumed), 0);
  assert.equal(settleIdle(loaded, start), 0);
  assert.equal(settleIdle(loaded, resumed + 3 * OFFLINE_CAP_MS), 1_800);
  assert.equal(settleIdle(loaded, resumed + 3 * OFFLINE_CAP_MS), 0);
});

test("ordinary hits charge one burst, and turbo hits and idle production do not refill it", () => {
  const progress = restoreProgress({ count: 36 }, start);
  buyUpgrade(progress, "lamp", start);
  settleIdle(progress, start + 9_000);
  assert.equal(progress.charge, 0);
  for (let index = 0; index < BURST_HITS - 1; index++) knock(progress);
  assert.equal(spendCharge(progress), false);
  knock(progress);
  assert.ok(spendCharge(progress));
  const before = progress.count;
  for (let index = 0; index < BURST_HITS; index++) knock(progress, true);
  assert.equal(progress.count - before, 60);
  assert.equal(progress.charge, 0);
});

test("bell purchases use balance and only ordinary hits count toward bonuses", () => {
  const progress = restoreProgress({ count: 120 }, start);
  assert.ok(buyUpgrade(progress, "bell", start));
  assert.equal(progress.balance, 30);
  for (let index = 0; index < 9; index++) assert.equal(knock(progress), 0);
  assert.equal(knock(progress, true), 0);
  assert.equal(knock(progress), 3);
  assert.equal(progress.count, 134);
  assert.equal(progress.balance, 44);
});
