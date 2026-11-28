import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createBeatLoop, createRhythm, DEFAULT_INTERVAL, TURBO_INTERVAL } from "../site/rhythm.js";

test("four manual taps establish a learned interval", () => {
  const rhythm = createRhythm();
  for (const moment of [0, 390, 800]) rhythm.tap(moment);
  assert.equal(rhythm.learnedInterval() ?? DEFAULT_INTERVAL, 650);
  rhythm.tap(1_200);
  assert.equal(rhythm.learnedInterval(), 400);
  rhythm.tap(2_100);
  assert.equal(rhythm.learnedInterval(), 405);
});

test("keeps the latest five valid gaps and learns again after a long pause", () => {
  const rhythm = createRhythm();
  for (const moment of [0, 500, 1_000, 1_500, 1_800, 2_100, 2_400]) rhythm.tap(moment);
  assert.equal(rhythm.learnedInterval(), 300);
  rhythm.tap(2_450);
  assert.equal(rhythm.learnedInterval(), 300);
  rhythm.tap(4_451);
  assert.equal(rhythm.learnedInterval(), null);
  for (const moment of [5_251, 6_051, 6_851]) rhythm.tap(moment);
  assert.equal(rhythm.learnedInterval(), 800);
});

test("turbo counts 100 beats in five seconds, then switches and stops cleanly", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let beats = 0;
  const loop = createBeatLoop(() => { beats++; });
  loop.start(TURBO_INTERVAL);
  for (let time = 0; time < 5_000; time += TURBO_INTERVAL) {
    context.mock.timers.tick(TURBO_INTERVAL);
  }
  assert.equal(beats, 100);
  loop.start(DEFAULT_INTERVAL);
  context.mock.timers.tick(649);
  assert.equal(beats, 100);
  context.mock.timers.tick(1);
  assert.equal(beats, 101);
  loop.stop();
  context.mock.timers.tick(2_000);
  assert.equal(beats, 101);
});
