export const DEFAULT_INTERVAL = 650;
export const TURBO_INTERVAL = 50;

export function createRhythm() {
  let previousTap;
  const gaps = [];

  return {
    tap(now) {
      if (previousTap !== undefined) {
        const gap = now - previousTap;
        if (gap > 2_000) {
          gaps.length = 0;
        } else if (gap >= 180) {
          gaps.push(gap);
          if (gaps.length > 5) gaps.shift();
        }
      }
      previousTap = now;
    },

    learnedInterval() {
      if (gaps.length < 3) return null;
      const sorted = [...gaps].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      if (sorted.length % 2 === 1) return Math.round(sorted[middle]);
      return Math.round((sorted[middle - 1] + sorted[middle]) / 2);
    },
  };
}

export function createBeatLoop(onBeat) {
  let timeout;

  function stop() {
    clearTimeout(timeout);
    timeout = undefined;
  }

  function start(interval) {
    stop();
    function beat() {
      timeout = setTimeout(beat, interval);
      onBeat();
    }
    timeout = setTimeout(beat, interval);
  }

  return { start, stop };
}
