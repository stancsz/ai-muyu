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
const count = async (page) => Number(await page.locator("#merit").textContent());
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
    const epoch = new Date("2026-01-01T00:00:00.000Z");
    await page.clock.install({ time: epoch });
    await page.clock.pauseAt(new Date(epoch.getTime() + 10_000));
    await page.goto(baseURL);
    await press(page, "sound");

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

    const start = await count(page);
    await press(page, "turbo");
    await page.clock.runFor(5_000);
    assert.equal(await count(page), start + 100);
    assert.match(await page.locator("#milestone").textContent(), /功德 100/);
    await press(page, "auto");
    await page.clock.runFor(799);
    assert.equal(await count(page), start + 100);
    await page.clock.runFor(1);
    assert.equal(await count(page), start + 101);
    assert.equal(await page.locator("#turbo").getAttribute("aria-pressed"), "false");

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.runFor(5_000);
    assert.equal(await count(page), start + 101);
    assert.equal(await page.locator(".machine").getAttribute("data-mode"), "manual");
    await page.reload();
    assert.equal(await count(page), start + 101);
    assert.deepEqual(errors, []);
    console.log("650 ms default, 400 and 800 ms learned beats, 100 turbo hits, switch, milestone and background pause passed");
  } finally {
    await page.close();
  }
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

    await press(page, "turbo");
    await page.evaluate(() => window.wakeRequests[3].grant());
    await page.getByText("保持亮屏已开启", { exact: true }).waitFor();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.ok(await page.evaluate(() => window.wakeRequests[3].lock.released));
    assert.equal(await page.locator("#turbo").getAttribute("aria-pressed"), "false");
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

const browsers = [];
try {
  const chrome = await chromium.launch();
  browsers.push(chrome);
  const safariEngine = await webkit.launch();
  browsers.push(safariEngine);
  await desktop(chrome);
  await autoAndTurbo(chrome);
  await wakeLockLifecycle(chrome);
  await iphone(safariEngine);
  console.log(`Verified ${baseURL}`);
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  local?.close();
}
