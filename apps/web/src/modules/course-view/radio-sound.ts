/**
 * The sound of a team radio, built with Web Audio: a narrow, slightly
 * overdriven voice over hiss and crackle, with a key click at each end.
 */

const KEY_OPEN_S = 0.32;
const KEY_CLOSE_S = 0.38;
const LINE_GAP_S = 0.22;
const HISS = 0.09;

/** Four seconds of hiss with random crackles, looped under the voice */
function staticNoise(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, rate * 4, rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
  // Crackles come in bursts of short, sharp ticks
  for (let burst = 0; burst < 9; burst++) {
    let at = Math.floor(Math.random() * data.length);
    const ticks = 2 + Math.floor(Math.random() * 9);
    for (let t = 0; t < ticks; t++) {
      const level = 1.5 + Math.random() * 4;
      const length = Math.floor(rate * (0.0005 + Math.random() * 0.002));
      for (let i = 0; i < length && at + i < data.length; i++) {
        data[at + i]! += (Math.random() * 2 - 1) * level * (1 - i / length);
      }
      at += Math.floor(rate * (0.004 + Math.random() * 0.035));
    }
  }
  return buffer;
}

/** Soft clipping, as in a small transmitter driven too hard */
function overdrive(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, Q = 0.7, gain = 0) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = Q;
  node.gain.value = gain;
  return node;
}

function chain(...nodes: AudioNode[]) {
  nodes.reduce((from, to) => (from.connect(to), to));
}

export interface Transmission {
  /** When the last sound ends, in context time */
  endS: number;
  stop: () => void;
}

/** Length of a transmission that plays these clips */
export function transmissionLength(clips: AudioBuffer[]): number {
  return KEY_OPEN_S + clips.reduce((sum, c) => sum + c.duration + LINE_GAP_S, 0) + KEY_CLOSE_S;
}

/**
 * Plays the clips as one radio message. With `speechS` and no clips it plays
 * only the radio around a voice that comes from elsewhere.
 */
export function transmit(ctx: BaseAudioContext, clips: AudioBuffer[], startS: number, speechS = 0): Transmission {
  const out = ctx.createGain();
  out.gain.value = 0.8;
  // Rounds off crackle peaks, so they never clip
  const limit = ctx.createWaveShaper();
  limit.curve = overdrive(1);
  chain(out, limit, ctx.destination);
  const sources: AudioScheduledSourceNode[] = [];

  // Voice: narrow band, squeezed level, overdrive, narrow band again
  const voice = ctx.createGain();
  voice.gain.value = 2.2;
  const squeeze = ctx.createDynamicsCompressor();
  squeeze.threshold.value = -28;
  squeeze.ratio.value = 8;
  squeeze.attack.value = 0.003;
  squeeze.release.value = 0.12;
  const drive = ctx.createWaveShaper();
  drive.curve = overdrive(3.2);
  drive.oversample = "4x";
  const level = ctx.createGain();
  level.gain.value = 0.42;
  chain(
    voice,
    filter(ctx, "highpass", 380),
    filter(ctx, "highpass", 380),
    filter(ctx, "peaking", 1700, 0.9, 6),
    squeeze,
    drive,
    filter(ctx, "highpass", 320),
    filter(ctx, "lowpass", 3100),
    filter(ctx, "lowpass", 3100),
    level,
    out,
  );

  let at = startS + KEY_OPEN_S;
  for (const clip of clips) {
    const source = ctx.createBufferSource();
    source.buffer = clip;
    // Radios lose level for an instant now and then
    const fade = ctx.createGain();
    for (let t = 0.6 + Math.random() * 3; t < clip.duration - 0.3; t += 2.5 + Math.random() * 4) {
      fade.gain.setValueAtTime(1, at + t);
      fade.gain.linearRampToValueAtTime(0.35, at + t + 0.02);
      fade.gain.linearRampToValueAtTime(1, at + t + 0.07);
    }
    chain(source, fade, voice);
    source.start(at);
    sources.push(source);
    at += clip.duration + LINE_GAP_S;
  }
  const closeS = at + speechS;
  const endS = closeS + KEY_CLOSE_S;

  // Hiss and crackle under the voice, with a louder rush when the key opens and closes
  const noise = ctx.createBufferSource();
  noise.buffer = staticNoise(ctx);
  noise.loop = true;
  const hiss = ctx.createGain();
  hiss.gain.setValueAtTime(0, startS);
  hiss.gain.linearRampToValueAtTime(HISS * 2.5, startS + 0.012);
  hiss.gain.setValueAtTime(HISS * 2.5, startS + 0.09);
  hiss.gain.exponentialRampToValueAtTime(HISS, startS + 0.2);
  hiss.gain.setValueAtTime(HISS, closeS);
  hiss.gain.linearRampToValueAtTime(HISS * 3.5, closeS + 0.015);
  hiss.gain.setValueAtTime(HISS * 3.5, closeS + 0.16);
  hiss.gain.exponentialRampToValueAtTime(0.0001, closeS + 0.3);
  chain(noise, filter(ctx, "highpass", 500), filter(ctx, "lowpass", 3600), hiss, out);
  noise.start(startS);
  noise.stop(endS);
  sources.push(noise);

  // The key itself: a short low thump
  for (const t of [startS, closeS]) {
    const key = ctx.createOscillator();
    key.frequency.setValueAtTime(260, t);
    key.frequency.exponentialRampToValueAtTime(90, t + 0.03);
    const thump = ctx.createGain();
    thump.gain.setValueAtTime(0.35, t);
    thump.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    chain(key, thump, out);
    key.start(t);
    key.stop(t + 0.05);
    sources.push(key);
  }

  return {
    endS,
    stop: () => {
      for (const s of sources) s.stop();
      out.disconnect();
    },
  };
}
