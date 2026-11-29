import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices, webkit } from "playwright";

const site = fileURLToPath(new URL("../site/", import.meta.url));
const prefix = "/ai-muyu/";
const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css"],
  [".js", "text/javascript"],
  [".webmanifest", "application/manifest+json"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

async function localSite() {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const file = resolve(site, pathname.slice(prefix.length) || "index.html");
    try {
      if (!pathname.startsWith(prefix) || !file.startsWith(site)) throw new Error("Outside site");
      const body = await readFile(file);
      response.writeHead(200, { "Content-Type": types.get(extname(file)) ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    url: `http://127.0.0.1:${server.address().port}${prefix}`,
    close: () => server.close(),
  };
}

const local = process.env.MUYU_BASE_URL ? null : await localSite();
const baseURL = process.env.MUYU_BASE_URL ?? local.url;
const resultsDirectory = process.env.MUYU_SCREENSHOTS;
const count = async (page) => Number((await page.locator("#merit").textContent()).replaceAll(",", ""));
const press = (page, id) => page.locator(`#${id}`).evaluate((button) => { button.click(); });

async function screenshot(page, name) {
  if (!resultsDirectory) return;
  await mkdir(resultsDirectory, { recursive: true });
  await page.screenshot({ path: resolve(resultsDirectory, `${name}.png`), fullPage: true });
}

async function checkAssets(page, errors) {
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  assert.ok(await page.locator("#wood img").evaluate((img) => img.complete && img.naturalWidth > 0));
  for (const path of ["assets/mountain-print.webp", "assets/apple-touch-icon.png", "assets/fish-192.png", "assets/fish-512.png"]) {
    assert.ok((await page.request.get(new URL(path, baseURL).href)).ok(), path);
  }
  const response = await page.request.get(new URL("app.webmanifest", baseURL).href);
  assert.ok(response.ok());
  const manifest = await response.json();
  assert.equal(manifest.display, "standalone");
  assert.equal(new URL(manifest.start_url, response.url()).href, baseURL);
  assert.equal(new URL(manifest.scope, response.url()).href, baseURL);
  assert.deepEqual(errors, []);
}

function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return errors;
}

async function desktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      let analyser;
      let peak = 0;
      let starts = 0;
      let context;
      const createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () {
        const gain = createGain.call(this);
        if (!analyser) {
          context = this;
          analyser = this.createAnalyser();
          analyser.fftSize = 512;
          gain.connect(analyser);
          const samples = new Float32Array(analyser.fftSize);
          const sampleOutput = () => {
            analyser.getFloatTimeDomainData(samples);
            peak = Math.max(peak, ...samples.map(Math.abs));
            requestAnimationFrame(sampleOutput);
          };
          sampleOutput();
        }
        return gain;
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts++;
        return start.apply(this, args);
      };
      window.readAudio = () => ({ starts, peak, state: context?.state });
    });
    await page.goto(baseURL);
    await checkAssets(page, errors);
    assert.equal(await page.locator("#install").isVisible(), false);
    await screenshot(page, "desktop");

    await page.keyboard.press("Space");
    assert.equal(await count(page), 1);
    await page.waitForFunction(() => window.readAudio().peak > 0.025);
    const audio = await page.evaluate(() => window.readAudio());
    assert.equal(audio.starts, 1);
    assert.equal(audio.state, "running");
    await page.getByRole("button", { name: "敲木鱼" }).click();
    assert.equal(await count(page), 2);
    await page.getByRole("button", { name: "静音" }).click();
    const startsBeforeMute = await page.evaluate(() => window.readAudio().starts);
    await page.getByRole("button", { name: "敲木鱼" }).click();
    assert.equal(await count(page), 3);
    assert.equal(await page.evaluate(() => window.readAudio().starts), startsBeforeMute);
    await page.reload();
    assert.equal(await count(page), 3);
    assert.equal(await page.locator("#sound").getAttribute("aria-pressed"), "true");
    assert.deepEqual(errors, []);
    console.log(`Desktop manual, sound (peak ${audio.peak.toFixed(3)}), mute, and persistence passed`);
  } finally {
    await page.close();
  }
}

async function autoAndTurbo(browser) {
  const page = await browser.newPage();
  try {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      let starts = 0;
      const gains = [];
      const start = AudioBufferSourceNode.prototype.start;
      const connect = AudioBufferSourceNode.prototype.connect;
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts++;
        return start.apply(this, args);
      };
      AudioBufferSourceNode.prototype.connect = function (destination, ...args) {
        if (destination?.gain) gains.push(destination.gain.value);
        return connect.call(this, destination, ...args);
      };
      window.audioStarts = () => starts;
      window.audioGains = () => gains;
      window.audioContext = () => globalThis.__muyuAudioContext;
      const Audio = AudioContext;
      globalThis.AudioContext = class extends Audio {
        constructor(...args) {
          super(...args);
          globalThis.__muyuAudioContext = this;
        }
      };
    });
    const epoch = new Date("2026-01-01T00:00:00.000Z");
    await page.clock.install({ time: epoch });
    await page.clock.pauseAt(new Date(epoch.getTime() + 10_000));
    await page.goto(baseURL);

    await press(page, "auto");
    assert.match(await page.locator("#mode-note").textContent(), /默认节奏.*650/);
    await page.clock.runFor(649);
    assert.equal(await count(page), 0);
    await page.clock.runFor(1);
    assert.equal(await count(page), 1);
    await press(page, "auto");

    for (const interval of [400, 800]) {
      await page.clock.runFor(2_001);
      await press(page, "wood");
      for (let tap = 0; tap < 3; tap++) {
        await page.clock.runFor(interval);
        await press(page, "wood");
      }
      const before = await count(page);
      await press(page, "auto");
      assert.match(await page.locator("#mode-note").textContent(), new RegExp(`你的节奏.*${interval}`));
      await page.clock.runFor(interval - 1);
      assert.equal(await count(page), before);
      await page.clock.runFor(1 + 2 * interval);
      assert.equal(await count(page), before + 3);
      await press(page, "auto");
    }

    assert.ok(await page.locator("#turbo").isDisabled());
    await page.locator("#wood").evaluate((button) => {
      const needed = 96 - Number(document.querySelector("#merit").textContent);
      for (let index = 0; index < needed; index++) button.click();
    });
    assert.ok(await page.locator("#turbo").isEnabled());
    for (let tap = 0; tap < 4; tap++) {
      await page.clock.runFor(800);
      await press(page, "wood");
    }
    const start = await count(page);
    const soundsBeforeTurbo = await page.evaluate(() => window.audioStarts());
    const gainsBeforeTurbo = await page.evaluate(() => window.audioGains().length);
    await press(page, "auto");
    assert.equal(await page.locator("#auto").getAttribute("aria-pressed"), "true");
    await press(page, "turbo");
    await page.clock.runFor(2_999);
    assert.equal(await count(page), start + 59);
    assert.ok(await page.locator(".point").count() > 0, "turbo should keep hit effects visible");
    await page.clock.runFor(1);
    assert.equal(await count(page), start + 60);
    assert.equal(await page.evaluate(() => window.audioStarts()) - soundsBeforeTurbo, 60,
      "turbo should sound every hit");
    const turboGains = await page.evaluate((index) => window.audioGains().slice(index), gainsBeforeTurbo);
    assert.equal(turboGains.length, 60);
    assert.ok(turboGains.every((gain) => Math.abs(gain - 0.4) < 1e-6), "turbo sound should use the stronger gain");
    assert.equal(await page.locator("#turbo").getAttribute("aria-pressed"), "false");
    assert.ok(await page.locator("#turbo").isDisabled());
    assert.equal(await page.locator("#auto").getAttribute("aria-pressed"), "true", "AI should resume automatically after turbo");
    assert.equal(await page.locator(".machine").getAttribute("data-mode"), "auto");
    assert.equal(await page.locator("#mode-status").textContent(), "AI 自动敲");
    assert.match(await page.locator("#mode-note").textContent(), /你的节奏.*800/, "AI should restore the learned tempo");
    assert.equal(await page.locator(".machine").getAttribute("data-look"), "jade");
    const soundsBeforeAuto = await page.evaluate(() => window.audioStarts());
    await page.evaluate(() => window.audioContext().suspend());
    await page.waitForFunction(() => window.audioContext()?.state === "suspended");
    await page.clock.runFor(800);
    assert.equal(await count(page), start + 61, "AI should continue awarding hits after turbo");
    await page.waitForFunction(() => window.audioContext()?.state === "running");
    assert.equal(await page.evaluate(() => window.audioStarts()), soundsBeforeAuto + 1,
      "the first resumed AI knock should play once after waking suspended audio");
    assert.ok(Math.abs((await page.evaluate(() => window.audioGains())).at(-1) - 0.85) < 1e-6,
      "AI should restore the regular knock gain after turbo");
    assert.ok(await page.locator(".point").count() > 0, "AI should keep showing hit effects after turbo");
    await page.clock.runFor(800);
    assert.equal(await count(page), start + 62, "AI should keep ticking after audio context suspension");
    assert.equal(await page.evaluate(() => window.audioStarts()), soundsBeforeAuto + 2,
      "AI should keep sounding on following beats after audio recovery");
    assert.equal(await page.locator("#auto").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".machine").getAttribute("data-mode"), "auto");
    await press(page, "auto");

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.runFor(5_000);
    assert.equal(await count(page), start + 62);
    assert.equal(await page.locator(".machine").getAttribute("data-mode"), "manual");
    await page.reload();
    assert.equal(await count(page), start + 62);
    assert.deepEqual(errors, []);
    console.log("650 ms default, 400 and 800 ms learned beats, charged 60-hit burst, jade unlock and background pause passed");
  } finally {
    await page.close();
  }
}

async function prestigeFlow(browser) {
  const page = await browser.newPage();
  try {
    const errors = watchErrors(page);
    await page.clock.install({ time: new Date("2026-01-01T00:00:00.000Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:10.000Z"));
    await page.addInitScript(() => {
      localStorage.setItem("ai-muyu:progress:v1", JSON.stringify({
        version: 2, count: 8_800, balance: 8_500, lamp: 4, bell: 3, bellHits: 6,
        charge: 40, look: 6, muted: false, at: Date.now(), carry: 500,
      }));
    });
    await page.goto(baseURL);
    assert.ok(await page.locator("#prestige").isVisible());
    assert.equal(await page.locator("#next-label").textContent(), "下一轮门槛 · 8,800");
    await page.locator("#prestige").click();
    await page.getByRole("button", { name: "再等等" }).click();
    assert.equal(await page.locator("#merit-level").textContent(), "功德等级 1 · 敲击 ×1");
    const cancelled = await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")));
    assert.equal(cancelled.count, "8800");
    assert.equal(cancelled.meritLevel, "1");

    await page.locator("#prestige").click();
    await page.getByRole("button", { name: "确认重置" }).click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")));
    assert.equal(saved.version, 4);
    assert.equal(saved.meritLevel, "2");
    assert.equal(saved.count, "0");
    assert.equal(saved.balance, "0");
    assert.equal(saved.allTime, "8800");
    assert.equal(saved.lamp, 0);
    assert.equal(saved.bell, 0);
    assert.equal(saved.charge, 0);
    assert.equal(saved.carry, 0);
    assert.equal(saved.unlockedLook, 6);
    assert.equal(saved.look, 6);
    assert.equal(await page.locator("#merit-level").textContent(), "功德等级 2 · 敲击 ×10");
    assert.equal(await page.locator("#auto-buy-panel").isVisible(), false, "automation unlocks only at merit level 3");
    assert.match(await page.locator("#next-gap").textContent(), /云海 88,000/);
    assert.equal(await page.locator(".machine").getAttribute("data-look"), "cloud");
    await page.locator('[data-look="jade"]').click();
    assert.equal(await page.locator(".machine").getAttribute("data-look"), "jade",
      "previously unlocked looks should remain selectable after resetting the round");
    await page.locator('[data-look="cloud"]').click();

    await page.locator("#wood").evaluate((button) => {
      for (let tap = 0; tap < 36; tap++) button.click();
    });
    assert.equal(await count(page), 360);
    assert.ok(await page.locator("#first-lamp").isVisible());
    await page.locator("#first-lamp").click();
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")).lamp)), 1);
    await page.clock.runFor(1_000);
    assert.equal(await count(page), 408, "level 2 lamp should produce forty-eight points per second");
    assert.equal(await page.locator("#idle-rate").textContent(), "每秒 +48 功德");
    await page.locator("#wood").evaluate((button) => {
      for (let tap = 0; tap < 80; tap++) button.click();
    });
    assert.equal(await count(page), 1_208);
    await page.locator("#buy-bell").click();
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")).bell)), 1);
    await page.locator("#wood").click();
    assert.equal(await count(page), 1_242, "level 2 bell should add twenty-four points to a tap");
    assert.equal(await page.locator(".point").last().textContent(), "功德 +34");
    assert.deepEqual(errors, []);
  console.log("Manual prestige cancel/confirm, v2 migration, retained cloud look, reset upgrades, level 2 mastery and 88,000 target passed");
  } finally {
    await page.close();
  }
}

async function autoBuyFlow(browser) {
  const page = await browser.newPage({
    ...devices["iPhone 13"],
    viewport: { width: 320, height: 568 },
    reducedMotion: "reduce",
  });
  try {
    const errors = watchErrors(page);
    await page.clock.install({ time: new Date("2026-01-01T00:00:00.000Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:10.000Z"));
    await page.addInitScript(() => {
      if (!localStorage.getItem("ai-muyu:progress:v1")) {
        localStorage.setItem("ai-muyu:progress:v1", JSON.stringify({
          version: 4, meritLevel: "3", count: "12000", balance: "3499", allTime: "12000",
          autoBuyEnabled: true, autoBuyTarget: "bell", autoBuyReserve: "300", at: Date.now(),
        }));
      }
    });
    await page.goto(baseURL);
    assert.ok(await page.locator("#auto-buy-panel").isVisible());
    assert.equal(await page.locator("#auto-buy-enabled").isChecked(), true);
    assert.equal(await page.locator("#auto-buy-target").inputValue(), "bell");
    let saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")));
    assert.equal(saved.bell, 0, "one point below price plus reserve cannot buy");
    await page.locator("#auto-buy-reserve").fill("299");
    await page.locator("#auto-buy-reserve").press("Tab");
    saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")));
    assert.equal(saved.bell, 1, "meeting price plus reserve buys exactly one selected rank");
    assert.equal(saved.balance, "299");
    assert.equal(saved.lamp, 0);
    assert.equal(saved.autoBuyReserve, "299");
    assert.match(await page.locator("#auto-buy-status").textContent(), /自动买入回响铃 1 级/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screenshot(page, "auto-buy-compact-phone");

    await page.reload();
    assert.equal(await page.locator("#auto-buy-enabled").isChecked(), true);
    assert.equal(await page.locator("#auto-buy-target").inputValue(), "bell");
    assert.equal(await page.locator("#auto-buy-reserve").inputValue(), "299");

    await page.evaluate(() => {
      const savedState = JSON.parse(localStorage.getItem("ai-muyu:progress:v1"));
      Object.assign(savedState, { count: "880000", balance: "0", allTime: "880000", at: Date.now() });
      const newValue = JSON.stringify(savedState);
      localStorage.setItem("ai-muyu:progress:v1", newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: "ai-muyu:progress:v1", newValue }));
    });
    assert.ok(await page.locator("#prestige").isVisible());
    await page.locator("#prestige").click();
    await page.getByRole("button", { name: "确认重置" }).click();
    saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ai-muyu:progress:v1")));
    assert.equal(saved.meritLevel, "4");
    assert.equal(saved.autoBuyEnabled, false);
    assert.equal(saved.autoBuyTarget, "bell");
    assert.equal(saved.autoBuyReserve, "2990");
    assert.equal(saved.count, "0");
    assert.deepEqual(errors, []);
    console.log("Merit level 3 auto-buy, exact reserve, reload persistence, compact phone and prestige reset passed");
  } finally {
    await page.close();
  }
}

async function idlePacing(browser) {
  const epoch = Date.parse("2026-01-01T00:00:00.000Z");
  for (const absence of [false, true]) {
    const page = await browser.newPage({ ...devices["iPhone 13"], defaultBrowserType: "chromium" });
    try {
      const errors = watchErrors(page);
      await page.clock.install({ time: new Date(epoch) });
      await page.clock.pauseAt(new Date(epoch + 10_000));
      await page.goto(baseURL);
      assert.equal(await page.locator("#offline-report").isVisible(), false);
      for (const id of ["balance", "next-label", "next-gap", "auto", "turbo"]) {
        const box = await page.locator(`#${id}`).boundingBox();
        assert.ok(box && box.y + box.height <= page.viewportSize().height, `${id} is in the first viewport`);
      }
      await press(page, "auto");
      await page.clock.runFor(7_800);
      assert.equal(await count(page), 12);
      assert.equal(await page.locator(".machine").getAttribute("data-look"), "glow");
      await page.clock.runFor(15_600);
      assert.equal(await count(page), 36);
      assert.equal(await page.locator(".ceremony strong").textContent(), "开光");
      await page.clock.runFor(250);
      await screenshot(page, "idle-blessing");
      await press(page, "first-lamp");
      assert.equal(await count(page), 36);
      assert.equal(await page.locator("#balance").textContent(), "4");
      assert.match(await page.locator("#idle-rate").textContent(), /每秒 \+4/);
      if (absence) {
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", { configurable: true, value: true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await page.clock.fastForward(600_000);
        await page.evaluate(() => {
          delete document.hidden;
          document.dispatchEvent(new Event("visibilitychange"));
        });
        assert.equal(await count(page), 2_436);
        assert.match(await page.locator("#offline-title").textContent(), /\+2,400/);
        assert.ok(await page.locator("#offline-report").isVisible());
        await screenshot(page, "idle-return");
        await page.reload();
        assert.equal(await count(page), 2_436);
        assert.equal(await page.locator("#offline-report").isVisible(), false);
      } else {
        await page.clock.runFor(33_150);
        assert.equal(await count(page), 219);
      }
      assert.equal(await page.locator(".machine").getAttribute("data-look"), absence ? "gold" : "jade");
      if (!absence) await screenshot(page, "idle-jade");
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
  console.log("Fresh mobile saves: early stages, level 1 lamp 36/4, scaled lamp earnings, and 600 offline seconds once passed");
}

async function wakeLockLifecycle(browser) {
  const page = await browser.newPage();
  try {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      const requests = [];
      Object.defineProperty(navigator, "wakeLock", {
        value: {
          request(type) {
            return new Promise((resolve, reject) => {
              const lock = new EventTarget();
              lock.released = false;
              lock.release = async () => {
                lock.released = true;
                lock.dispatchEvent(new Event("release"));
              };
              requests.push({ type, lock, grant: () => resolve(lock), reject });
            });
          },
        },
      });
      window.wakeRequests = requests;
      localStorage.setItem("ai-muyu:progress:v1", JSON.stringify({
        version: 2, count: 96, balance: 96, charge: 60, at: Date.now(),
      }));
    });
    await page.goto(baseURL);
    assert.equal(await page.evaluate(() => window.wakeRequests.length), 0);
    await press(page, "auto");
    await press(page, "turbo");
    assert.deepEqual(await page.evaluate(() => window.wakeRequests.map(({ type }) => type)), ["screen"]);
    await page.evaluate(() => window.wakeRequests[0].grant());
    await page.getByText("保持亮屏已开启", { exact: true }).waitFor();
    await press(page, "turbo");
    assert.ok(await page.evaluate(() => window.wakeRequests[0].lock.released));
    assert.equal(await page.locator("#wake-status").textContent(), "");

    await press(page, "auto");
    await press(page, "auto");
    await page.evaluate(() => window.wakeRequests[1].grant());
    await page.waitForFunction(() => window.wakeRequests[1].lock.released);
    assert.equal(await page.locator("#wake-status").textContent(), "");

    await press(page, "auto");
    await page.evaluate(() => window.wakeRequests[2].reject(new DOMException("Denied", "NotAllowedError")));
    await page.getByText("系统可能会自动锁屏", { exact: true }).waitFor();
    assert.equal(await page.locator("#auto").getAttribute("aria-pressed"), "true");

    await press(page, "auto");
    await press(page, "auto");
    await page.evaluate(() => window.wakeRequests[3].grant());
    await page.getByText("保持亮屏已开启", { exact: true }).waitFor();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.ok(await page.evaluate(() => window.wakeRequests[3].lock.released));
    assert.equal(await page.locator("#auto").getAttribute("aria-pressed"), "false");
    assert.equal(await page.locator("#wake-status").textContent(), "");
    assert.deepEqual(errors, []);
    console.log("Wake lock reuse, fast stop, denial fallback and background release passed");
  } finally {
    await page.close();
  }
}

async function iphone(browser) {
  const page = await browser.newPage({ ...devices["iPhone 13"] });
  try {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      const api = navigator.wakeLock;
      if (!api) return;
      const request = api.request.bind(api);
      api.request = async (type) => {
        const lock = await request(type);
        window.wakeSentinel = lock;
        return lock;
      };
    });
    await page.goto(baseURL);
    const install = page.getByRole("button", { name: "安装到主屏幕" });
    assert.ok(await install.isVisible());
    for (const id of ["wood", "auto", "turbo", "install"]) {
      const box = await page.locator(`#${id}`).boundingBox();
      assert.ok(box && box.y + box.height <= page.viewportSize().height, `${id} is in the iPhone viewport`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screenshot(page, "iphone");
    await page.getByRole("button", { name: "敲木鱼" }).tap();
    assert.equal(await count(page), 1);
    await install.tap();
    const dialog = page.getByRole("dialog", { name: "安装到主屏幕" });
    assert.ok(await dialog.isVisible());
    assert.match(await dialog.textContent(), /分享.*添加到主屏幕.*作为网页 App 打开/s);
    await screenshot(page, "iphone-install");
    await page.getByRole("button", { name: "知道了" }).tap();
    assert.equal(await dialog.isVisible(), false);

    await page.locator("#auto").tap();
    await page.getByText("保持亮屏已开启", { exact: true }).waitFor({ timeout: 5_000 });
    assert.ok(await page.evaluate(() => window.wakeSentinel?.type === "screen" && !window.wakeSentinel.released));
    await page.locator("#auto").tap();
    await page.waitForFunction(() => window.wakeSentinel.released);
    assert.equal(await page.locator("#wake-status").textContent(), "");
    const savedCount = await count(page);

    await page.addInitScript(() => { Object.defineProperty(navigator, "standalone", { value: true }); });
    await page.reload();
    assert.equal(await install.isVisible(), false);
    assert.equal(await count(page), savedCount);
    await checkAssets(page, errors);
    console.log("iPhone WebKit touch, installation instructions, standalone detection and native screen wake lock passed");
  } finally {
    await page.close();
  }
}

async function compactIphone(browser) {
  const page = await browser.newPage({
    ...devices["iPhone 13"],
    viewport: { width: 320, height: 568 },
    reducedMotion: "reduce",
  });
  try {
    const errors = watchErrors(page);
    const withinViewport = (selector) => page.locator(selector).evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight;
    });
    await page.goto(baseURL);
    for (const selector of ["#balance", "#next-label", "#next-gap", "#auto", "#turbo"]) {
      assert.ok(await withinViewport(selector), `${selector} fits the compact viewport on arrival`);
    }
    await page.locator("#wood").evaluate((button) => {
      for (let tap = 0; tap < 36; tap++) button.click();
    });
    assert.equal(await count(page), 36);
    assert.ok(await withinViewport("#first-lamp"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const seal = page.locator(".ceremony strong");
    assert.equal(await seal.textContent(), "开光");
    assert.equal(await seal.evaluate((stamp) => getComputedStyle(stamp).animationName), "none");
    assert.equal(await page.locator(".ceremony i").count(), 0);
    await page.locator("#first-lamp").tap();
    assert.equal(await page.locator("#balance").textContent(), "4");
    assert.deepEqual(errors, []);
    console.log("320×568 WebKit fits the controls and first lamp, and honors reduced motion");
  } finally {
    await page.close();
  }
}

const browsers = [];
try {
  const chrome = await chromium.launch();
  browsers.push(chrome);
  const safariEngine = await webkit.launch();
  browsers.push(safariEngine);
  await desktop(chrome);
  await autoAndTurbo(chrome);
  await prestigeFlow(chrome);
  await autoBuyFlow(chrome);
  await idlePacing(chrome);
  await wakeLockLifecycle(chrome);
  await iphone(safariEngine);
  await compactIphone(safariEngine);
  console.log(`Verified ${baseURL}`);
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  local?.close();
}
