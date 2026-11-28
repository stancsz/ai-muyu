export const BURST_HITS = 60;
export const OFFLINE_CAP_MS = 30 * 60 * 1_000;
export const BELL_INTERVAL = 10;

export const TIERS = [
  { total: 0, id: "wood", name: "素木", note: "木纹本色", pitch: 1 },
  { total: 12, id: "glow", name: "初照", note: "一圈暖光", pitch: 1 },
  { total: 36, id: "blessing", name: "开光", note: "金印与余音灯", pitch: 0.94 },
  { total: 120, id: "jade", name: "青玉", note: "青光与清脆回声", pitch: 1.2 },
  { total: 720, id: "moon", name: "月华", note: "月环与低沉余韵", pitch: 0.76 },
  { total: 2_400, id: "gold", name: "金身", note: "鎏金光芒", pitch: 1.1 },
  { total: 8_800, id: "cloud", name: "云海", note: "流云与虹光", pitch: 0.87 },
];

export const UPGRADES = {
  lamp: [
    { total: 36, cost: 36, power: 1 },
    { total: 120, cost: 240, power: 3 },
    { total: 720, cost: 1_050, power: 6 },
    { total: 2_400, cost: 3_900, power: 12 },
  ],
  bell: [
    { total: 120, cost: 90, power: 3 },
    { total: 720, cost: 360, power: 8 },
    { total: 2_400, cost: 1_400, power: 20 },
  ],
};

export function tierAt(count) {
  return TIERS.findLastIndex((tier) => count >= tier.total);
}

function integer(value, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : 0;
}

export function restoreProgress(value, now) {
  const count = integer(value?.count);
  const maxTier = tierAt(count);
  const updated = value?.version === 2;
  return {
    version: 2,
    count,
    balance: updated ? integer(value.balance, count) : count,
    muted: value?.muted === true,
    lamp: updated ? integer(value.lamp, UPGRADES.lamp.filter(({ total }) => total <= count).length) : 0,
    bell: updated ? integer(value.bell, UPGRADES.bell.filter(({ total }) => total <= count).length) : 0,
    bellHits: updated ? integer(value.bellHits, BELL_INTERVAL - 1) : 0,
    charge: updated && count >= TIERS[2].total ? integer(value.charge, BURST_HITS) : 0,
    look: updated && Number.isInteger(value.look) && value.look >= 0 && value.look <= maxTier
      ? value.look : maxTier,
    at: updated && Number.isSafeInteger(value.at) && value.at > 0 ? value.at : now,
    carry: updated ? integer(value.carry, 999) : 0,
  };
}

function earn(state, amount) {
  const before = tierAt(state.count);
  const earned = Math.min(amount, Number.MAX_SAFE_INTEGER - state.count);
  state.count += earned;
  state.balance += earned;
  const after = tierAt(state.count);
  if (after > before) state.look = after;
  return earned;
}

export function upgradePower(state, key) {
  return UPGRADES[key][state[key] - 1]?.power ?? 0;
}

export function settleIdle(state, now, limit = OFFLINE_CAP_MS) {
  if (!Number.isSafeInteger(now) || now <= state.at) return 0;
  const elapsed = Math.min(limit, now - state.at);
  state.at = now;
  const units = elapsed * upgradePower(state, "lamp") + state.carry;
  state.carry = units % 1_000;
  return earn(state, Math.floor(units / 1_000));
}

export function knock(state, turbo = false) {
  if (!turbo && state.count >= TIERS[2].total) {
    state.charge = Math.min(BURST_HITS, state.charge + 1);
  }
  let bonus = 0;
  if (!turbo && state.bell) {
    state.bellHits = (state.bellHits + 1) % BELL_INTERVAL;
    if (!state.bellHits) bonus = upgradePower(state, "bell");
  }
  earn(state, 1 + bonus);
  return bonus;
}

export function spendCharge(state) {
  if (state.charge !== BURST_HITS) return false;
  state.charge = 0;
  return true;
}

export function buyUpgrade(state, key, now) {
  settleIdle(state, now);
  const offer = UPGRADES[key]?.[state[key]];
  if (!offer || state.count < offer.total || state.balance < offer.cost) return false;
  state.balance -= offer.cost;
  state[key]++;
  return true;
}
