const SOUND_LENGTH = 0.135;
const WOOD_RESONANCES = [
  { frequency: 584, amplitude: 0.52, decay: 37 },
  { frequency: 1_107, amplitude: 0.28, decay: 82 },
  { frequency: 1_856, amplitude: 0.12, decay: 125 },
  { frequency: 2_927, amplitude: 0.06, decay: 205 },
];

function woodImpulse(context) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * SOUND_LENGTH), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let lowNoise = 0;

  for (let index = 0; index < samples.length; index++) {
    const time = index / context.sampleRate;
    const noise = 2 * Math.random() - 1;
    lowNoise += 0.23 * (noise - lowNoise);
    let sample = (noise - lowNoise) * 0.26 * Math.exp(-time * 260);
    for (const { frequency, amplitude, decay } of WOOD_RESONANCES) {
      sample += amplitude * Math.sin(2 * Math.PI * frequency * time) * Math.exp(-time * decay);
    }
    const edge = Math.min(1, index / 12, (samples.length - 1 - index) / 150);
    samples[index] = sample * edge;
  }
  return buffer;
}

export function createWoodAudio(initiallyMuted) {
  let muted = initiallyMuted;
  let context;
  let master;
  let impulse;
  let resumePending = false;

  function unlock() {
    if (muted) return;
    if (!context) {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Audio) return;
      try {
        const nextContext = new Audio();
        const nextMaster = nextContext.createGain();
        nextMaster.gain.value = 0.48;
        nextMaster.connect(nextContext.destination);
        impulse = woodImpulse(nextContext);
        master = nextMaster;
        context = nextContext;
      } catch {
        return;
      }
    }
    if (context.state === "running" || resumePending) return;
    resumePending = true;
    context.resume().catch(() => {}).finally(() => { resumePending = false; });
  }

  function play(turbo, pitch = 1) {
    if (muted || !context) return;
    if (context.state !== "running") {
      const suspendedContext = context;
      unlock();
      suspendedContext.resume().then(() => {
        if (context === suspendedContext && !muted && suspendedContext.state === "running") play(turbo, pitch);
      }).catch(() => {});
      return;
    }
    const voice = context.createBufferSource();
    const volume = context.createGain();
    voice.buffer = impulse;
    voice.playbackRate.value = pitch * (0.96 + Math.random() * 0.08);
    volume.gain.value = turbo ? 0.4 : 0.85;
    voice.connect(volume).connect(master);
    voice.onended = () => {
      voice.disconnect();
      volume.disconnect();
    };
    voice.start();
  }

  function chime() {
    if (muted || context?.state !== "running") return;
    for (const [index, frequency] of [660, 880, 1_110].entries()) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime + index * 0.08;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.09, start + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.31);
      tone.connect(volume).connect(master);
      tone.onended = () => { tone.disconnect(); volume.disconnect(); };
      tone.start(start);
      tone.stop(start + 0.32);
    }
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(value ? 0 : 0.48, context.currentTime, 0.008);
    if (!value) unlock();
  }

  return { unlock, play, chime, setMuted };
}
