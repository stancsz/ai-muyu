import assert from "node:assert/strict";
import { test } from "node:test";
import { BURST_HITS, OFFLINE_CAP_MS, TIERS, buyUpgrade, canPrestige, knock, nextCloudThreshold,
  prestige, restoreProgress, scaleForLevel, settleIdle, spendCharge, tierAt, upgradePower,
  upgradeOffer } from "../site/idle.js";

const start = 100_000;

test("legacy score and mute survive migration and spending is never credited again", () => {
  const progress = restoreProgress({ count: 36, muted: true }, start);
  assert.equal(progress.balance, 36n);
  assert.equal(progress.look, 2);
  assert.equal(progress.muted, true);
  assert.ok(buyUpgrade(progress, "lamp", start));
  assert.equal(progress.count, 36n);
  assert.equal(progress.balance, 4n);
  const saved = JSON.parse(JSON.stringify(progress, (_, value) => typeof value === "bigint" ? value.toString() : value));
  assert.equal(restoreProgress(saved, start + 100).balance, 4n);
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
  assert.equal(upgradePower(progress, "lamp"), 4n);
});

test("first lamp pays a ten-minute absence once, preserves fractions and caps long absences", () => {
  const progress = restoreProgress({ count: 36 }, start);
  assert.ok(buyUpgrade(progress, "lamp", start));
  const resumed = start + 600_000;
  assert.equal(settleIdle(progress, resumed - 500), 2_398n);
  assert.equal(settleIdle(progress, resumed), 2n);
  assert.equal(progress.count, 2_436n);
  assert.equal(TIERS[tierAt(progress.count)].id, "gold");
  const loaded = restoreProgress(progress, resumed);
  assert.equal(settleIdle(loaded, resumed), 0n);
  assert.equal(settleIdle(loaded, start), 0n);
  assert.equal(settleIdle(loaded, resumed + 3 * OFFLINE_CAP_MS), 7_200n);
  assert.equal(settleIdle(loaded, resumed + 3 * OFFLINE_CAP_MS), 0n);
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
  assert.equal(progress.count - before, 60n);
  assert.equal(progress.charge, 0);
});

test("bell purchases use balance and only ordinary hits count toward bonuses", () => {
  const progress = restoreProgress({ count: 120 }, start);
  assert.ok(buyUpgrade(progress, "bell", start));
  assert.equal(progress.balance, 88n);
  for (let index = 0; index < 9; index++) assert.equal(knock(progress).bonus, 2n);
  assert.equal(knock(progress, true).bonus, 0n);
  assert.equal(knock(progress, true, true).bonus, 2n);
  assert.equal(progress.count, 151n);
  assert.equal(progress.balance, 119n);
});

test("manual prestige preserves lifetime looks and mute, resets the round, and raises uncapped digits", () => {
  const state = restoreProgress({
    version: 2, count: 8_799, balance: 8_500, lamp: 4, bell: 3, charge: 40,
    look: 5, muted: true, at: start, carry: 500,
  }, start);
  assert.equal(canPrestige(state), false);
  assert.equal(nextCloudThreshold(state.meritLevel), 8_800n);
  knock(state);
  assert.equal(state.count, 8_806n);
  assert.equal(canPrestige(state), true);
  assert.equal(prestige(state, start + 10), true);
  assert.equal(state.meritLevel, 2n);
  assert.equal(nextCloudThreshold(state.meritLevel), 88_000n);
  assert.equal(state.count, 0n);
  assert.equal(state.balance, 0n);
  assert.equal(state.lamp, 0);
  assert.equal(state.bell, 0);
  assert.equal(state.charge, 0);
  assert.equal(state.carry, 0);
  assert.equal(state.at, start + 10);
  assert.equal(state.allTime, 8_806n);
  assert.equal(state.unlockedLook, 6);
  assert.equal(state.look, 6);
  assert.equal(state.muted, true);
  assert.equal(knock(state).earned, 10n);
  assert.equal(state.balance, 10n);

  state.count = nextCloudThreshold(state.meritLevel);
  assert.equal(canPrestige(state), true);
  assert.equal(prestige(state, start + 20), true);
  assert.equal(state.meritLevel, 3n);
  assert.equal(nextCloudThreshold(state.meritLevel), 880_000n);
});

test("arbitrary precision level and score survive decimal-string saves", () => {
  const level = "101";
  const state = restoreProgress({
    version: 3, count: "123456789012345678901234567890", balance: "123456789012345678901234567890",
    allTime: "123456789012345678901234567890", meritLevel: level,
  }, start);
  assert.equal(state.meritLevel, 101n);
  assert.equal(knock(state).earned, 10n ** 100n);
  const saved = JSON.parse(JSON.stringify(state, (_, value) => typeof value === "bigint" ? value.toString() : value));
  const loaded = restoreProgress(saved, start + 1);
  assert.equal(loaded.meritLevel, state.meritLevel);
  assert.equal(loaded.count, state.count);
  assert.equal(loaded.balance, state.balance);
  assert.equal(loaded.allTime, state.allTime);
});

test("each prestige strengthens fresh lamp and bell ranks while prices and milestones grow by a digit", () => {
  const state = restoreProgress({ version: 3, meritLevel: "2", count: "0", balance: "0", allTime: "0" }, start);
  assert.equal(scaleForLevel(state.meritLevel), 10n);
  assert.equal(upgradeOffer(state, "lamp").cost, 320n);
  assert.equal(upgradeOffer(state, "lamp").total, 360n);
  assert.equal(upgradeOffer(state, "bell").cost, 320n);
  for (let tap = 0; tap < 36; tap++) knock(state);
  assert.equal(state.count, 360n);
  assert.equal(state.balance, 360n);
  assert.ok(buyUpgrade(state, "lamp", start));
  assert.equal(upgradeOffer(state, "lamp").cost, 640n);
  assert.equal(upgradePower(state, "lamp"), 4n);
  assert.equal(settleIdle(state, start + 1_000), 40n);
  for (let tap = 0; tap < 80; tap++) knock(state);
  assert.equal(state.count, 1_200n);
  assert.ok(buyUpgrade(state, "bell", start + 1_000));
  assert.equal(upgradeOffer(state, "bell").cost, 640n);
  assert.equal(knock(state).earned, 30n);
});
