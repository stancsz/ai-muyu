export const BURST_HITS = 60;
export const OFFLINE_CAP_MS = 30 * 60 * 1_000;
export const CLOUD_THRESHOLD = 8_800n;
export const AUTO_BUY_UNLOCK_LEVEL = 3n;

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
  lamp: { unlock: 36 },
  bell: { unlock: 120 },
};

const BIGINT_ZERO = 0n;
const BIGINT_ONE = 1n;

function asBigInt(value, fallback = BIGINT_ZERO) {
  if (typeof value === "bigint") return value >= BIGINT_ZERO ? value : fallback;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : fallback;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  return fallback;
}

export function tierAt(count, level = BIGINT_ONE) {
  const score = asBigInt(count) / scaleForLevel(level);
  return TIERS.findLastIndex((tier) => score >= BigInt(tier.total));
}

export function scaleForLevel(level) {
  return 10n ** (asBigInt(level, BIGINT_ONE) - BIGINT_ONE);
}

export function upgradeScaleForLevel(level) {
  const exponent = asBigInt(level, BIGINT_ONE) - BIGINT_ONE;
  const scale = 10n ** exponent;
  return (7n * scale - 2n * (5n ** exponent)) / 5n;
}

export function nextCloudThreshold(level) {
  return CLOUD_THRESHOLD * scaleForLevel(level);
}

export function tierThreshold(total, level) {
  return BigInt(total) * scaleForLevel(level);
}

export function upgradeOffer(state, key) {
  const config = UPGRADES[key];
  if (!config) return undefined;
  const rank = BigInt(state[key]);
  const scale = scaleForLevel(state.meritLevel);
  return {
    total: BigInt(config.unlock) * scale,
    cost: 32n * scale * (2n ** rank),
    rank: state[key] + 1,
  };
}

function integer(value, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : 0;
}

export function restoreProgress(value, now) {
  const modern = value?.version === 2 || value?.version === 3 || value?.version === 4;
  const count = asBigInt(value?.count);
  const meritLevel = value?.version >= 3 ? (asBigInt(value.meritLevel, BIGINT_ONE) || BIGINT_ONE) : BIGINT_ONE;
  const maxTier = tierAt(count, meritLevel);
  const unlockedLook = modern
    ? Math.max(maxTier, Math.min(TIERS.length - 1, integer(value.unlockedLook, TIERS.length - 1)))
    : maxTier;
  const savedLook = modern && Number.isInteger(value.look) && value.look >= 0 ? integer(value.look, maxTier) : maxTier;
  return {
    version: 4,
    count,
    balance: modern ? asBigInt(value.balance, count) : count,
    allTime: value?.version >= 3 ? asBigInt(value.allTime, count) : count,
    meritLevel,
    muted: value?.muted === true,
    lamp: modern ? integer(value.lamp) : 0,
    bell: modern ? integer(value.bell) : 0,
    charge: modern && count >= tierThreshold(TIERS[2].total, meritLevel) ? integer(value.charge, BURST_HITS) : 0,
    look: savedLook <= unlockedLook ? savedLook : maxTier,
    unlockedLook,
    at: modern && Number.isSafeInteger(value.at) && value.at > 0 ? value.at : now,
    carry: modern ? integer(value.carry, 999) : 0,
    autoBuyEnabled: value?.version === 4 && value.autoBuyEnabled === true && meritLevel >= AUTO_BUY_UNLOCK_LEVEL,
    autoBuyTarget: value?.version === 4 && Object.hasOwn(UPGRADES, value.autoBuyTarget) ? value.autoBuyTarget : "lamp",
    autoBuyReserve: value?.version === 4 ? asBigInt(value.autoBuyReserve) : BIGINT_ZERO,
  };
}

function earn(state, amount) {
  const before = tierAt(state.count, state.meritLevel);
  if (amount <= BIGINT_ZERO) return BIGINT_ZERO;
  state.count += amount;
  state.balance += amount;
  state.allTime += amount;
  const after = tierAt(state.count, state.meritLevel);
  if (after > before) {
    state.unlockedLook = Math.max(state.unlockedLook, after);
    state.look = after;
  }
  return amount;
}

export function upgradePower(state, key) {
  if (key === "lamp") return BigInt(state.lamp) * 4n;
  if (key === "bell") return BigInt(state.bell) * 2n;
  return BIGINT_ZERO;
}

export function scaledPower(state, key) {
  return upgradePower(state, key) * upgradeScaleForLevel(state.meritLevel);
}

export function settleIdle(state, now, limit = OFFLINE_CAP_MS) {
  if (!Number.isSafeInteger(now) || now <= state.at) return BIGINT_ZERO;
  const elapsed = Math.min(limit, now - state.at);
  state.at = now;
  const units = BigInt(elapsed) * scaledPower(state, "lamp") + BigInt(state.carry);
  state.carry = Number(units % 1_000n);
  return earn(state, units / 1_000n);
}

export function knock(state, turbo = false, turboBellPayout = false) {
  const scale = scaleForLevel(state.meritLevel);
  if (!turbo && state.count >= tierThreshold(TIERS[2].total, state.meritLevel)) {
    state.charge = Math.min(BURST_HITS, state.charge + 1);
  }
  const bonus = state.bell && (!turbo || turboBellPayout) ? scaledPower(state, "bell") : BIGINT_ZERO;
  const earned = earn(state, scale + bonus);
  return { bonus, earned };
}

export function spendCharge(state) {
  if (state.charge !== BURST_HITS) return false;
  state.charge = 0;
  return true;
}

export function canPrestige(state) {
  return state.count >= nextCloudThreshold(state.meritLevel);
}

export function prestige(state, now) {
  if (!canPrestige(state)) return false;
  state.meritLevel += BIGINT_ONE;
  state.count = BIGINT_ZERO;
  state.balance = BIGINT_ZERO;
  state.lamp = 0;
  state.bell = 0;
  state.charge = 0;
  state.carry = 0;
  state.autoBuyEnabled = false;
  state.autoBuyReserve *= 10n;
  state.at = now;
  return true;
}

export function autoBuyUpgrade(state) {
  if (!state.autoBuyEnabled || state.meritLevel < AUTO_BUY_UNLOCK_LEVEL) return undefined;
  const key = state.autoBuyTarget;
  const offer = upgradeOffer(state, key);
  if (!offer || state.count < offer.total || state.balance < offer.cost + state.autoBuyReserve) return undefined;
  state.balance -= offer.cost;
  state[key]++;
  return { key, cost: offer.cost, rank: state[key] };
}

export function buyUpgrade(state, key, now) {
  settleIdle(state, now);
  const offer = upgradeOffer(state, key);
  if (!offer || state.count < offer.total || state.balance < offer.cost) return false;
  state.balance -= offer.cost;
  state[key]++;
  return true;
}
