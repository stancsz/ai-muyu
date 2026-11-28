import { createWoodAudio } from "./audio.js";
import { createBeatLoop, createRhythm, DEFAULT_INTERVAL, TURBO_INTERVAL } from "./rhythm.js";
import { BELL_INTERVAL, BURST_HITS, TIERS, UPGRADES, buyUpgrade, knock, restoreProgress,
  settleIdle, spendCharge, tierAt, upgradePower } from "./idle.js";

const SAVE_KEY = "ai-muyu:progress:v1";
const WAKE_UNAVAILABLE = "系统可能会自动锁屏";
const format = new Intl.NumberFormat("zh-CN");

const machine = document.querySelector(".machine");
const merit = document.querySelector("#merit");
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
const idleRate = document.querySelector("#idle-rate");
const looks = document.querySelector("#looks");
const offlineReport = document.querySelector("#offline-report");
const offlineTitle = document.querySelector("#offline-title");
const upgradeUi = Object.fromEntries(Object.keys(UPGRADES).map((key) => [key, {
  button: document.querySelector(`#buy-${key}`),
  detail: document.querySelector(`#${key}-detail`),
}]));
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
let renderedRank = tierAt(progress.count);
let screenLock;
let wakeRequestPending = false;

function saveProgress(now = performance.now()) {
  lastSavedAt = now;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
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
    if (progress.count < tier.total) return;
    progress.look = index;
    renderGrowth();
    saveProgress();
  });
  looks.append(button);
  return { button, caption };
});

function renderGrowth(playCeremony = false) {
  const rank = tierAt(progress.count);
  const look = TIERS[progress.look];
  const next = TIERS[rank + 1];
  const needsFirstLamp = !progress.lamp && rank >= 2;
  machine.dataset.look = look.id;
  stageRank.textContent = look.name;
  merit.value = String(progress.count).padStart(5, "0");
  merit.dataset.length = progress.count >= 1_000_000 ? "long" : "normal";
  balance.textContent = format.format(progress.balance);
  idleRate.textContent = `每秒 +${upgradePower(progress, "lamp")} 功德`;

  firstLamp.hidden = !needsFirstLamp;
  firstLamp.disabled = progress.balance < UPGRADES.lamp[0].cost;
  nextProgress.hidden = needsFirstLamp || !next;
  if (needsFirstLamp) {
    nextLabel.textContent = "下一步 · 点亮余音灯";
    nextGap.textContent = firstLamp.disabled ? `还差 ${36 - progress.balance}` : "可点亮";
  } else if (next) {
    nextLabel.textContent = `下一阶 · ${next.name}`;
    nextGap.textContent = `还差 ${format.format(next.total - progress.count)}`;
    nextProgress.max = next.total - TIERS[rank].total;
    nextProgress.value = progress.count - TIERS[rank].total;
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
    const offer = UPGRADES[key][level];
    const power = upgradePower(progress, key);
    detail.textContent = key === "lamp"
      ? (level ? `${level} 级 · 每秒 +${power}，离线最多 30 分钟` : "点亮后每秒 +1，离开也照算。")
      : (level ? `${level} 级 · 每 ${BELL_INTERVAL} 敲额外 +${power}（${progress.bellHits}/${BELL_INTERVAL}）`
        : `每 ${BELL_INTERVAL} 下手敲或 AI 敲击多得 3 点。`);
    button.disabled = !offer || progress.count < offer.total || progress.balance < offer.cost;
    button.textContent = !offer ? "已满级"
      : progress.count < offer.total ? `累计 ${format.format(offer.total)} 解锁`
      : `${level ? "升级" : key === "lamp" ? "点亮" : "装上"} · ${format.format(offer.cost)}`;
  }

  lookButtons.forEach(({ button, caption }, index) => {
    button.disabled = index > rank;
    button.setAttribute("aria-pressed", String(index === progress.look));
    caption.textContent = button.disabled ? `累计 ${format.format(TIERS[index].total)}` : TIERS[index].note;
  });

  if (playCeremony && rank > renderedRank) celebrate(TIERS[rank]);
  renderedRank = rank;
}

function renderSound() {
  sound.setAttribute("aria-pressed", String(progress.muted));
  soundLabel.textContent = progress.muted ? "已静音" : "声音开";
}

function showHit(bonus) {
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
  point.textContent = bonus ? `功德 +1 · 回响 +${bonus}` : "功德 +1";
  const offset = reduce ? 0 : (Math.random() - 0.5) * 42;
  const visiblePoints = effects.querySelectorAll(".point");
  if (visiblePoints.length >= 3) visiblePoints[0].remove();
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
  const bonus = knock(progress, isTurbo);
  if (isTurbo) burstRemaining--;
  renderGrowth(true);
  soundscape.play(isTurbo, TIERS[progress.look].pitch);

  if (!isTurbo || now - lastVisualAt >= 145) {
    lastVisualAt = now;
    showHit(bonus);
  }
  if (manual || now - lastSavedAt >= 500) saveProgress(now);
  if (isTurbo && burstRemaining === 0) setMode("manual");
}

function tickIdle(returning = false) {
  const amount = settleIdle(progress, Date.now());
  if (!amount) return;
  renderGrowth(true);
  saveProgress();
  if (returning) {
    const report = `离线收益 +${format.format(amount)}`;
    offlineTitle.textContent = report;
    offlineReport.hidden = false;
    announce(report);
  }
}

function purchase(key) {
  tickIdle();
  if (!buyUpgrade(progress, key, Date.now())) return;
  renderGrowth(true);
  saveProgress();
  announce(key === "lamp" ? `余音灯亮了 · 每秒 +${upgradePower(progress, key)}`
    : `回响铃响了 · 每 ${BELL_INTERVAL} 敲额外 +${upgradePower(progress, key)}`);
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
  if (next === "turbo" && !spendCharge(progress)) return;
  loop.stop();
  mode = next;
  burstRemaining = next === "turbo" ? BURST_HITS : 0;
  machine.dataset.mode = next;
  auto.setAttribute("aria-pressed", String(next === "auto"));
  turbo.setAttribute("aria-pressed", String(next === "turbo"));

  if (next === "auto") {
    const learned = rhythm.learnedInterval();
    const interval = learned ?? DEFAULT_INTERVAL;
    modeStatus.textContent = "AI 自动敲";
    modeNote.textContent = `${learned === null ? "默认节奏" : "你的节奏"} · 每 ${interval} 毫秒一敲`;
    loop.start(interval);
  } else if (next === "turbo") {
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
  soundscape.unlock();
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
for (const [key, { button }] of Object.entries(upgradeUi)) {
  button.addEventListener("click", () => purchase(key));
}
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
