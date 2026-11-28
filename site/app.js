import { createWoodAudio } from "./audio.js";
import { createBeatLoop, createRhythm, DEFAULT_INTERVAL, TURBO_INTERVAL } from "./rhythm.js";

const SAVE_KEY = "ai-muyu:progress:v1";
const MILESTONES = new Map([
  [10, "功德 10 · 今日份心平气和已到账。"],
  [100, "功德 100 · 烦恼排队取号，您继续敲。"],
  [1_000, "功德 1,000 · 木鱼申请喝口水。"],
]);

const machine = document.querySelector(".machine");
const merit = document.querySelector("#merit");
const wood = document.querySelector("#wood");
const woodImage = wood.querySelector("img");
const effects = document.querySelector("#effects");
const auto = document.querySelector("#auto");
const turbo = document.querySelector("#turbo");
const modeStatus = document.querySelector("#mode-status");
const modeNote = document.querySelector("#mode-note");
const sound = document.querySelector("#sound");
const soundLabel = document.querySelector("#sound-label");
const milestone = document.querySelector("#milestone");
const install = document.querySelector("#install");
const installDialog = document.querySelector("#install-dialog");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const standalone = matchMedia("(display-mode: standalone)");

function readProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved && Number.isSafeInteger(saved.count) && saved.count >= 0) {
      return { count: saved.count, muted: saved.muted === true };
    }
  } catch {
    // The game can still run if the browser blocks storage.
  }
  return { count: 0, muted: false };
}

const progress = readProgress();
const rhythm = createRhythm();
const soundscape = createWoodAudio(progress.muted);
let mode = "manual";
let lastSavedAt = -Infinity;
let lastVisualAt = -Infinity;
let woodBounce;
let milestoneTimeout;

function saveProgress(now = performance.now()) {
  lastSavedAt = now;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    // Keep counting in memory when storage is unavailable.
  }
}

function renderMerit() {
  merit.value = String(progress.count).padStart(5, "0");
  merit.dataset.length = progress.count >= 1_000_000 ? "long" : "normal";
}

function renderSound() {
  sound.setAttribute("aria-pressed", String(progress.muted));
  soundLabel.textContent = progress.muted ? "已静音" : "声音开";
}

function showHit() {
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
  point.textContent = "功德 +1";
  const offset = reduce ? 0 : (Math.random() - 0.5) * 42;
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
  progress.count = Math.min(progress.count + 1, Number.MAX_SAFE_INTEGER);
  renderMerit();
  soundscape.play(isTurbo);

  if (!isTurbo || now - lastVisualAt >= 145) {
    lastVisualAt = now;
    showHit();
  }
  if (MILESTONES.has(progress.count)) {
    clearTimeout(milestoneTimeout);
    milestone.textContent = MILESTONES.get(progress.count);
    milestoneTimeout = setTimeout(() => { milestone.textContent = ""; }, 3_600);
  }
  if (manual || now - lastSavedAt >= 500) saveProgress(now);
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

function setMode(next) {
  loop.stop();
  mode = next;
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
    modeNote.textContent = "每秒 20 敲，再按一次停止。";
    loop.start(TURBO_INTERVAL);
  } else {
    modeStatus.textContent = "手动模式";
    renderManualNote();
    saveProgress();
  }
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
});
window.addEventListener("pagehide", pause);

renderMerit();
renderSound();
renderInstall();
