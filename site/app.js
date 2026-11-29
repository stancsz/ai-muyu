import { createWoodAudio } from "./audio.js?v=0.4.0";
import { createBeatLoop, createRhythm, DEFAULT_INTERVAL, TURBO_INTERVAL } from "./rhythm.js?v=0.4.0";
import { AUTO_BUY_UNLOCK_LEVEL, BURST_HITS, TIERS, UPGRADES, autoBuyUpgrade, buyUpgrade, knock, restoreProgress,
  canPrestige, nextCloudThreshold, prestige, scaleForLevel, scaledPower, settleIdle, spendCharge,
  tierAt, tierThreshold, upgradeOffer, upgradeScaleForLevel } from "./idle.js?v=0.4.0";

const SAVE_KEY = "ai-muyu:progress:v1";
const WAKE_UNAVAILABLE = "系统可能会自动锁屏";
const format = new Intl.NumberFormat("zh-CN");

const machine = document.querySelector(".machine");
const merit = document.querySelector("#merit");
const lifetimeMerit = document.querySelector("#lifetime-merit");
const meritLevel = document.querySelector("#merit-level");
const balance = document.querySelector("#balance");
const wood = document.querySelector("#wood");
const woodImage = wood.querySelector("img");
const effects = document.querySelector("#effects");
const auto = document.querySelector("#auto");
const turbo = document.querySelector("#turbo");
const turboDetail = document.querySelector("#turbo-detail");
const modeStatus = document.querySelector("#mode-status");
const modeNote = document.querySelector("#mode-note");
const wakeStatus = document.querySelector("#wake-status");
const sound = document.querySelector("#sound");
const soundLabel = document.querySelector("#sound-label");
const milestone = document.querySelector("#milestone");
const stageRank = document.querySelector("#stage-rank");
const nextLabel = document.querySelector("#next-label");
const nextGap = document.querySelector("#next-gap");
const nextProgress = document.querySelector("#next-progress");
const firstLamp = document.querySelector("#first-lamp");
const prestigeButton = document.querySelector("#prestige");
const prestigeDialog = document.querySelector("#prestige-dialog");
const prestigeDescription = document.querySelector("#prestige-description");
const cancelPrestige = document.querySelector("#cancel-prestige");
const confirmPrestige = document.querySelector("#confirm-prestige");
const idleRate = document.querySelector("#idle-rate");
const looks = document.querySelector("#looks");
const offlineReport = document.querySelector("#offline-report");
const offlineTitle = document.querySelector("#offline-title");
const upgradeUi = Object.fromEntries(Object.keys(UPGRADES).map((key) => [key, {
  button: document.querySelector(`#buy-${key}`),
  detail: document.querySelector(`#${key}-detail`),
}]));
const autoBuyPanel = document.querySelector("#auto-buy-panel");
const autoBuyEnabled = document.querySelector("#auto-buy-enabled");
const autoBuyTarget = document.querySelector("#auto-buy-target");
const autoBuyReserve = document.querySelector("#auto-buy-reserve");
const autoBuyStatus = document.querySelector("#auto-buy-status");
let editingAutoBuyReserve = false;
const install = document.querySelector("#install");
const installDialog = document.querySelector("#install-dialog");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const standalone = matchMedia("(display-mode: standalone)");

function readProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    return restoreProgress(saved, Date.now());
  } catch {
    // The game can still run if the browser blocks storage.
  }
  return restoreProgress(null, Date.now());
}

let progress = readProgress();
const rhythm = createRhythm();
const soundscape = createWoodAudio(progress.muted);
let mode = "manual";
let lastSavedAt = -Infinity;
let lastVisualAt = -Infinity;
let woodBounce;
let milestoneTimeout;
let ceremonyTimeout;
let burstRemaining = 0;
let renderedRank = tierAt(progress.count, progress.meritLevel);
let screenLock;
let wakeRequestPending = false;
let turboResumeMode = "manual";

function saveProgress(now = performance.now()) {
  lastSavedAt = now;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress, (_, value) =>
      typeof value === "bigint" ? value.toString() : value));
  } catch {
    // Keep counting in memory when storage is unavailable.
  }
}

function announce(text) {
  clearTimeout(milestoneTimeout);
  milestone.textContent = text;
  milestoneTimeout = setTimeout(() => { milestone.textContent = ""; }, 3_600);
}

function celebrate(tier) {
  effects.querySelector(".ceremony")?.remove();
  clearTimeout(ceremonyTimeout);
  const ceremony = document.createElement("span");
  ceremony.className = "ceremony";
  const stamp = document.createElement("strong");
  stamp.textContent = tier.name;
  ceremony.append(stamp);
  if (!reducedMotion.matches) {
    for (let index = 0; index < 10; index++) {
      const spark = document.createElement("i");
      const angle = index * (2 * Math.PI / 10);
      spark.style.setProperty("--x", `${105 * Math.cos(angle)}px`);
      spark.style.setProperty("--y", `${105 * Math.sin(angle)}px`);
      ceremony.append(spark);
    }
  }
  effects.append(ceremony);
  ceremonyTimeout = setTimeout(() => ceremony.remove(), 1_650);
  soundscape.chime();
  announce(`${tier.name} · ${tier.note}`);
}

const lookButtons = TIERS.map((tier, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "look-button";
  button.dataset.look = tier.id;
  const name = document.createElement("strong");
  name.textContent = tier.name;
  const caption = document.createElement("small");
  button.append(name, caption);
  button.addEventListener("click", () => {
    if (index > progress.unlockedLook) return;
    progress.look = index;
    renderGrowth();
    saveProgress();
  });
  looks.append(button);
  return { button, caption };
});

function renderGrowth(playCeremony = false) {
  const rank = tierAt(progress.count, progress.meritLevel);
  const look = TIERS[progress.look];
  const next = TIERS[rank + 1];
  const needsFirstLamp = !progress.lamp && rank >= 2;
  const cloudReady = canPrestige(progress);
  machine.dataset.look = look.id;
  stageRank.textContent = look.name;
  merit.value = format.format(progress.count).padStart(5, "0");
  merit.dataset.length = progress.count.toString().length >= 7 ? "long" : "normal";
  lifetimeMerit.textContent = `总功德 ${format.format(progress.allTime)}`;
  meritLevel.textContent = `功德等级 ${format.format(progress.meritLevel)} · 敲击 ×${format.format(scaleForLevel(progress.meritLevel))}`;
  const cloudTarget = format.format(nextCloudThreshold(progress.meritLevel));
  balance.textContent = format.format(progress.balance);
  idleRate.textContent = `每秒 +${format.format(scaledPower(progress, "lamp"))} 功德`;

  firstLamp.hidden = !needsFirstLamp;
  firstLamp.disabled = progress.balance < upgradeOffer(progress, "lamp").cost;
  firstLamp.textContent = `点亮余音灯 · ${format.format(upgradeOffer(progress, "lamp").cost)} 功德`;
  prestigeButton.hidden = !cloudReady;
  nextProgress.hidden = needsFirstLamp || !next || rank >= TIERS.length - 1;
  if (needsFirstLamp) {
    nextLabel.textContent = "下一步 · 点亮余音灯";
    const lampCost = upgradeOffer(progress, "lamp").cost;
    nextGap.textContent = firstLamp.disabled
      ? `还差 ${format.format(lampCost - progress.balance)} · 云海 ${cloudTarget}` : `可点亮 · 云海 ${cloudTarget}`;
  } else if (rank >= TIERS.length - 1) {
    const threshold = nextCloudThreshold(progress.meritLevel);
    nextLabel.textContent = `下一轮门槛 · ${format.format(threshold)}`;
    nextGap.textContent = cloudReady ? "云海圆满 · 可手动重置" : `还差 ${format.format(threshold - progress.count)}`;
  } else if (next) {
    nextLabel.textContent = `下一阶 · ${next.name}`;
    const scale = scaleForLevel(progress.meritLevel);
    nextGap.textContent = `还差 ${format.format(tierThreshold(next.total, progress.meritLevel) - progress.count)} · 云海 ${cloudTarget}`;
    nextProgress.max = next.total - TIERS[rank].total;
    nextProgress.value = Number(progress.count / scale - BigInt(TIERS[rank].total));
  } else {
    nextLabel.textContent = "功德册已集齐";
    nextGap.textContent = "";
  }

  turbo.disabled = mode !== "turbo" && progress.charge < BURST_HITS;
  if (mode === "turbo") turboDetail.textContent = `还剩 ${Math.ceil(burstRemaining / 20)} 秒`;
  else if (rank < 2) turboDetail.textContent = "开光后蓄能";
  else if (turbo.disabled) turboDetail.textContent = `蓄能 ${progress.charge}/${BURST_HITS}`;
  else turboDetail.textContent = "20 敲/秒 · 3 秒";

  for (const [key, { button, detail }] of Object.entries(upgradeUi)) {
    const level = progress[key];
    const offer = upgradeOffer(progress, key);
    const power = scaledPower(progress, key);
    detail.textContent = key === "lamp"
      ? (level ? `${level} 级 · 每秒 +${format.format(power)}，下级再 +${format.format(4n * upgradeScaleForLevel(progress.meritLevel))}，离线最多 30 分钟` : "点亮后每秒产出，离开时也照算。")
      : (level ? `${level} 级 · 每敲额外 +${format.format(power)}，超速每半秒回响一次` : "手敲或 AI 每次都多得功德，超速每半秒回响一次。");
    button.disabled = !offer || progress.count < offer.total || progress.balance < offer.cost;
    button.textContent = progress.count < offer.total ? `累计 ${format.format(offer.total)} 解锁`
      : `${level ? "升到" : key === "lamp" ? "点亮" : "装上"} ${format.format(offer.rank)} 级 · ${format.format(offer.cost)}`;
  }

  const autoBuyUnlocked = progress.meritLevel >= AUTO_BUY_UNLOCK_LEVEL;
  autoBuyPanel.hidden = !autoBuyUnlocked;
  autoBuyEnabled.checked = progress.autoBuyEnabled;
  autoBuyEnabled.disabled = !autoBuyUnlocked;
  if (document.activeElement !== autoBuyTarget) autoBuyTarget.value = progress.autoBuyTarget;
  if (!editingAutoBuyReserve) autoBuyReserve.value = progress.autoBuyReserve.toString();

  lookButtons.forEach(({ button, caption }, index) => {
    button.disabled = index > progress.unlockedLook;
    button.setAttribute("aria-pressed", String(index === progress.look));
    caption.textContent = button.disabled
      ? `累计 ${format.format(tierThreshold(TIERS[index].total, progress.meritLevel))}` : TIERS[index].note;
  });

  if (playCeremony && rank > renderedRank) celebrate(TIERS[rank]);
  renderedRank = rank;
}

function renderSound() {
  sound.setAttribute("aria-pressed", String(progress.muted));
  soundLabel.textContent = progress.muted ? "已静音" : "声音开";
}

function showHit(earned) {
  const reduce = reducedMotion.matches;
  if (!reduce) {
    woodBounce?.cancel();
    woodBounce = woodImage.animate([
      { transform: "scale(.96) rotate(-1.1deg)" },
      { transform: "scale(1.018) rotate(.5deg)", offset: .44 },
      { transform: "scale(1) rotate(0)" },
    ], { duration: 190, easing: "ease-out" });
  }

  const point = document.createElement("span");
  point.className = "point";
  point.textContent = `功德 +${format.format(earned)}`;
  const offset = reduce ? 0 : (Math.random() - 0.5) * 42;
  const visiblePoints = effects.querySelectorAll(".point");
  if (visiblePoints.length >= 5) visiblePoints[0].remove();
  effects.append(point);
  const animation = point.animate(reduce ? [
    { opacity: 1 }, { opacity: 1 },
  ] : [
    { transform: `translate(${offset}px, 0) scale(.91)`, opacity: 1 },
    { transform: `translate(${offset + 8}px, -18px)`, opacity: 1, offset: .25 },
    { transform: `translate(${offset + 21}px, -64px)`, opacity: 0 },
  ], { duration: reduce ? 550 : 860, easing: "ease-out" });
  animation.onfinish = () => point.remove();
}

function hit(manual = false) {
  const now = performance.now();
  const isTurbo = !manual && mode === "turbo";
  const turboBellPayout = isTurbo && burstRemaining % 10 === 0;
  const { earned } = knock(progress, isTurbo, turboBellPayout);
  const bought = autoBuyUpgrade(progress);
  if (isTurbo) burstRemaining--;
  renderGrowth(true);
  soundscape.play(isTurbo, TIERS[progress.look].pitch);

  if (!isTurbo || now - lastVisualAt >= 90) {
    lastVisualAt = now;
    showHit(earned);
  }
  if (bought) autoBuyStatus.textContent = `自动买入${bought.key === "lamp" ? "余音灯" : "回响铃"} ${bought.rank} 级 · 保留 ${format.format(progress.autoBuyReserve)}`;
  if (manual || bought || now - lastSavedAt >= 500) saveProgress(now);
  if (isTurbo && burstRemaining === 0) {
    const resumeMode = turboResumeMode;
    turboResumeMode = "manual";
    setMode(resumeMode);
  }
}

function tickIdle(returning = false, allowAutoBuy = true) {
  const amount = settleIdle(progress, Date.now());
  const bought = allowAutoBuy ? autoBuyUpgrade(progress) : undefined;
  if (amount === 0n && !bought && !returning && performance.now() - lastSavedAt < 500) return;
  renderGrowth(true);
  saveProgress();
  if (bought) autoBuyStatus.textContent = `自动买入${bought.key === "lamp" ? "余音灯" : "回响铃"} ${bought.rank} 级 · 保留 ${format.format(progress.autoBuyReserve)}`;
  if (returning && amount > 0n) {
    const report = `离线收益 +${format.format(amount)}`;
    offlineTitle.textContent = report;
    offlineReport.hidden = false;
    announce(report);
  }
}

function purchase(key) {
  tickIdle(false, false);
  if (!buyUpgrade(progress, key, Date.now())) return;
  renderGrowth(true);
  saveProgress();
  announce(key === "lamp" ? `余音灯升到 ${progress.lamp} 级 · 每秒 +${format.format(scaledPower(progress, key))}`
    : `回响铃升到 ${progress.bell} 级 · 每敲额外 +${format.format(scaledPower(progress, key))}`);
}

const loop = createBeatLoop(() => {
  if (document.hidden) {
    setMode("manual");
    return;
  }
  hit();
});

function renderManualNote() {
  modeNote.textContent = rhythm.learnedInterval() === null
    ? "先手敲四下，AI 就能跟上你的节奏。"
    : "记住你的节奏了。试试让 AI 接着敲。";
}

function shouldKeepScreenOn() {
  return mode !== "manual" && !document.hidden;
}

function releaseScreenLock(lock) {
  if (lock && !lock.released) lock.release().catch(() => {});
}

async function syncScreenLock() {
  if (typeof globalThis.MuyuAndroid?.postMessage === "function") {
    const awake = shouldKeepScreenOn();
    globalThis.MuyuAndroid.postMessage(awake ? "awake" : "sleep");
    wakeStatus.textContent = awake ? "保持亮屏已开启" : "";
    return;
  }
  if (!shouldKeepScreenOn()) {
    const previousLock = screenLock;
    screenLock = undefined;
    wakeStatus.textContent = "";
    releaseScreenLock(previousLock);
    return;
  }
  if (wakeRequestPending || screenLock) return;

  wakeRequestPending = true;
  try {
    const lock = await navigator.wakeLock?.request("screen");
    if (!shouldKeepScreenOn()) {
      releaseScreenLock(lock);
      return;
    }
    if (!lock || lock.released) {
      wakeStatus.textContent = WAKE_UNAVAILABLE;
      return;
    }
    screenLock = lock;
    lock.addEventListener("release", () => {
      if (screenLock !== lock) return;
      screenLock = undefined;
      wakeStatus.textContent = shouldKeepScreenOn() ? WAKE_UNAVAILABLE : "";
    }, { once: true });
    wakeStatus.textContent = "保持亮屏已开启";
  } catch {
    if (shouldKeepScreenOn()) wakeStatus.textContent = WAKE_UNAVAILABLE;
  } finally {
    wakeRequestPending = false;
  }
}

function setMode(next) {
  if (next === "turbo") {
    if (!spendCharge(progress)) return;
    turboResumeMode = mode === "auto" ? "auto" : "manual";
  } else if (mode === "turbo") {
    turboResumeMode = "manual";
  }
  loop.stop();
  mode = next;
  burstRemaining = next === "turbo" ? BURST_HITS : 0;
  machine.dataset.mode = next;
  auto.setAttribute("aria-pressed", String(next === "auto"));
  turbo.setAttribute("aria-pressed", String(next === "turbo"));

  if (next === "auto") {
    soundscape.unlock();
    const learned = rhythm.learnedInterval();
    const interval = learned ?? DEFAULT_INTERVAL;
    modeStatus.textContent = "AI 自动敲";
    modeNote.textContent = `${learned === null ? "默认节奏" : "你的节奏"} · 每 ${interval} 毫秒一敲`;
    loop.start(interval);
  } else if (next === "turbo") {
    soundscape.unlock();
    modeStatus.textContent = "超速敲击中";
    modeNote.textContent = "爆发 3 秒，再按一次停止。";
    loop.start(TURBO_INTERVAL);
    saveProgress();
  } else {
    modeStatus.textContent = "手动模式";
    renderManualNote();
    saveProgress();
  }
  renderGrowth();
  void syncScreenLock();
}

function selectMode(next) {
  setMode(mode === next ? "manual" : next);
}

function manualHit() {
  soundscape.unlock();
  if (mode === "manual") {
    rhythm.tap(performance.now());
    renderManualNote();
  }
  hit(true);
}

function pause() {
  tickIdle();
  if (mode !== "manual") setMode("manual");
  else saveProgress();
}

function renderInstall() {
  const isIPhone = /\biPhone\b/i.test(navigator.userAgent);
  install.hidden = !isIPhone || standalone.matches || navigator.standalone === true;
}

wood.addEventListener("click", manualHit);
auto.addEventListener("click", () => selectMode("auto"));
turbo.addEventListener("click", () => selectMode("turbo"));
firstLamp.addEventListener("click", () => purchase("lamp"));
prestigeButton.addEventListener("click", () => {
  if (!canPrestige(progress)) return;
  prestigeDescription.textContent = `重置本轮功德、余音灯、回响铃和蓄能，升到功德等级 ${format.format(progress.meritLevel + 1n)}。总功德、已解锁与当前外观会保留。`;
  prestigeDialog.showModal();
});
cancelPrestige.addEventListener("click", () => prestigeDialog.close("cancel"));
confirmPrestige.addEventListener("click", () => {
  if (!prestige(progress, Date.now())) return;
  prestigeDialog.close("prestige");
  renderGrowth();
  saveProgress();
  autoBuyStatus.textContent = `新一轮已开始，自动购买已关闭；保留额调整为 ${format.format(progress.autoBuyReserve)}`;
  announce(`功德等级 ${format.format(progress.meritLevel)} · 新一轮开始`);
});
for (const [key, { button }] of Object.entries(upgradeUi)) {
  button.addEventListener("click", () => purchase(key));
}
autoBuyEnabled.addEventListener("change", () => {
  tickIdle(false, false);
  progress.autoBuyEnabled = autoBuyEnabled.checked && progress.meritLevel >= AUTO_BUY_UNLOCK_LEVEL;
  const bought = progress.autoBuyEnabled ? autoBuyUpgrade(progress) : undefined;
  autoBuyStatus.textContent = bought
    ? `自动买入${bought.key === "lamp" ? "余音灯" : "回响铃"} ${bought.rank} 级 · 保留 ${format.format(progress.autoBuyReserve)}`
    : progress.autoBuyEnabled ? "自动购买已开启，余额达到条件后逐级购买。" : "本轮自动购买已关闭。";
  renderGrowth();
  saveProgress();
});
autoBuyTarget.addEventListener("change", () => {
  progress.autoBuyTarget = autoBuyTarget.value === "bell" ? "bell" : "lamp";
  const bought = progress.autoBuyEnabled ? autoBuyUpgrade(progress) : undefined;
  autoBuyStatus.textContent = bought
    ? `自动买入${bought.key === "lamp" ? "余音灯" : "回响铃"} ${bought.rank} 级 · 保留 ${format.format(progress.autoBuyReserve)}`
    : `自动购买目标：${progress.autoBuyTarget === "lamp" ? "余音灯" : "回响铃"}。`;
  renderGrowth();
  saveProgress();
});
autoBuyReserve.addEventListener("input", () => {
  const digits = autoBuyReserve.value.replace(/\D/g, "");
  if (digits !== autoBuyReserve.value) autoBuyReserve.value = digits;
});
autoBuyReserve.addEventListener("focus", () => { editingAutoBuyReserve = true; });
autoBuyReserve.addEventListener("blur", () => {
  editingAutoBuyReserve = false;
  renderGrowth();
});
autoBuyReserve.addEventListener("change", () => {
  progress.autoBuyReserve = autoBuyReserve.value ? BigInt(autoBuyReserve.value) : 0n;
  const bought = progress.autoBuyEnabled ? autoBuyUpgrade(progress) : undefined;
  autoBuyStatus.textContent = bought
    ? `自动买入${bought.key === "lamp" ? "余音灯" : "回响铃"} ${bought.rank} 级 · 保留 ${format.format(progress.autoBuyReserve)}`
    : `余额扣除价格后至少保留 ${format.format(progress.autoBuyReserve)} 功德。`;
  renderGrowth();
  saveProgress();
});
document.querySelector("#dismiss-offline").addEventListener("click", () => { offlineReport.hidden = true; });
sound.addEventListener("click", () => {
  progress.muted = !progress.muted;
  soundscape.setMuted(progress.muted);
  renderSound();
  saveProgress();
});
install.addEventListener("click", () => {
  pause();
  installDialog.showModal();
});
standalone.addEventListener("change", renderInstall);
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.defaultPrevented || installDialog.open) return;
  const target = event.target;
  if (target instanceof Element && target.closest("button, a, input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  if (!event.repeat) manualHit();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  else tickIdle(true);
});
window.addEventListener("pagehide", pause);
window.addEventListener("pageshow", () => { if (!document.hidden) tickIdle(true); });
window.addEventListener("muyu:native-pause", pause);
window.addEventListener("storage", (event) => {
  if (event.key !== SAVE_KEY || !event.newValue) return;
  const beforeSound = progress.muted;
  progress = readProgress();
  if (progress.muted !== beforeSound) soundscape.setMuted(progress.muted);
  renderSound();
  renderGrowth();
});

renderGrowth();
renderSound();
renderInstall();
tickIdle(true);
saveProgress();
setInterval(() => { if (!document.hidden) tickIdle(); }, 250);
