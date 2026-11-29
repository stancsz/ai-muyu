import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTO_BUY_UNLOCK_LEVEL, BURST_HITS, OFFLINE_CAP_MS, TIERS, autoBuyUpgrade, buyUpgrade,
  canPrestige, knock, nextCloudThreshold, prestige, restoreProgress, scaleForLevel, scaledPower,
  settleIdle, spendCharge, tierAt, upgradePower, upgradeOffer, upgradeScaleForLevel } from "../site/idle.js";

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

test("mastery curve strengthens lamp and bell on every uncapped prestige with exact integers", () => {
  const expected = [1n, 12n, 130n, 1_350n, 13_750n];
  for (let index = 0; index < expected.length; index++) {
    const level = BigInt(index + 1);
    const scale = 10n ** BigInt(index);
    const state = restoreProgress({
      version: 3, meritLevel: level.toString(), count: String(120n * scale),
      balance: "0", allTime: String(120n * scale), lamp: 1, bell: 1,
    }, start);
    assert.equal(upgradeScaleForLevel(level), expected[index]);
    assert.equal(scaledPower(state, "lamp"), 4n * expected[index]);
    assert.equal(scaledPower(state, "bell"), 2n * expected[index]);
    assert.equal(upgradeOffer(state, "lamp").cost, 32n * scale * 2n);
  }
  const hugeLevel = 101n;
  const scale = 10n ** 100n;
  const expectedHuge = (7n * scale - 2n * (5n ** 100n)) / 5n;
  assert.equal(upgradeScaleForLevel(hugeLevel), expectedHuge);
});

test("v2 and v3 saves migrate to v4 with safe automatic-purchase defaults", () => {
  const v2 = restoreProgress({ version: 2, count: 8_800, balance: 800, lamp: 2, muted: true }, start);
  assert.equal(v2.version, 4);
  assert.equal(v2.meritLevel, 1n);
  assert.equal(v2.autoBuyEnabled, false);
  assert.equal(v2.autoBuyTarget, "lamp");
  assert.equal(v2.autoBuyReserve, 0n);
  assert.equal(v2.count, 8_800n);
  assert.equal(v2.balance, 800n);
  assert.equal(v2.muted, true);

  const v3 = restoreProgress({ version: 3, meritLevel: "3", count: "12000", balance: "9007199254740993", allTime: "12000" }, start);
  assert.equal(v3.meritLevel, 3n);
  assert.equal(v3.balance, 9_007_199_254_740_993n);
  assert.equal(v3.autoBuyEnabled, false);
  assert.equal(v3.autoBuyReserve, 0n);
});

test("auto-buy spends exactly one selected rank and never crosses its BigInt reserve", () => {
  const state = restoreProgress({
    version: 4, meritLevel: "3", count: "12000", balance: "3499", allTime: "12000",
    autoBuyEnabled: true, autoBuyTarget: "bell", autoBuyReserve: "300",
  }, start);
  assert.equal(AUTO_BUY_UNLOCK_LEVEL, 3n);
  assert.equal(autoBuyUpgrade(state), undefined, "one point below cost plus reserve must not buy");
  state.balance++;
  assert.deepEqual(autoBuyUpgrade(state), { key: "bell", cost: 3_200n, rank: 1 });
  assert.equal(state.balance, 300n);
  assert.equal(state.bell, 1);
  assert.equal(state.lamp, 0, "only the selected upgrade may be purchased");
  assert.equal(autoBuyUpgrade(state), undefined, "the next rank costs more and may not cross reserve");

  state.autoBuyEnabled = false;
  state.balance = 100_000n;
  assert.equal(autoBuyUpgrade(state), undefined, "disabled automation never spends");
});

test("auto-buy unlocks at level three, migrates as decimal strings, and is disabled on prestige", () => {
  const preUnlock = restoreProgress({
    version: 4, meritLevel: "2", count: "0", balance: "999999", autoBuyEnabled: true,
  }, start);
  assert.equal(preUnlock.autoBuyEnabled, false);
  assert.equal(autoBuyUpgrade(preUnlock), undefined);

  const reserve = 9_007_199_254_740_993n;
  const state = restoreProgress({
    version: 4, meritLevel: "3", count: "880000", balance: "0", allTime: "880000",
    autoBuyEnabled: true, autoBuyTarget: "bell", autoBuyReserve: reserve.toString(),
  }, start);
  assert.equal(prestige(state, start + 10), true);
  assert.equal(state.meritLevel, 4n);
  assert.equal(state.autoBuyEnabled, false);
  assert.equal(state.autoBuyTarget, "bell");
  assert.equal(state.autoBuyReserve, reserve * 10n);
  const loaded = restoreProgress(JSON.parse(JSON.stringify(state, (_, value) =>
    typeof value === "bigint" ? value.toString() : value)), start + 20);
  assert.equal(loaded.autoBuyEnabled, false);
  assert.equal(loaded.autoBuyTarget, "bell");
  assert.equal(loaded.autoBuyReserve, reserve * 10n);
});

test("offline earnings settle once before one eligible auto-buy", () => {
  const state = restoreProgress({
    version: 4, meritLevel: "3", count: "3600", balance: "5500", allTime: "3600",
    lamp: 1, autoBuyEnabled: true, autoBuyTarget: "lamp", autoBuyReserve: "100", at: start,
  }, start);
  assert.equal(settleIdle(state, start + 2_000), 1_040n);
  assert.deepEqual(autoBuyUpgrade(state), { key: "lamp", cost: 6_400n, rank: 2 });
  assert.equal(state.count, 4_640n);
  assert.equal(state.balance, 140n);
  assert.equal(settleIdle(state, start + 2_000), 0n, "a repeated resume callback cannot credit time twice");
  assert.equal(autoBuyUpgrade(state), undefined);
  assert.equal(state.count, 4_640n);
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
  assert.equal(settleIdle(state, start + 1_000), 48n);
  for (let tap = 0; tap < 80; tap++) knock(state);
  assert.equal(state.count, 1_208n);
  assert.ok(buyUpgrade(state, "bell", start + 1_000));
  assert.equal(upgradeOffer(state, "bell").cost, 640n);
  assert.equal(knock(state).earned, 34n);
});
