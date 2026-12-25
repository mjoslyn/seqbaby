export function makeFuzzCurve(drive) {
  const n = 2048;
  const curve = new Float32Array(n);
  const gain = 8 + drive * 60;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    let y = Math.tanh(x * gain);
    if (x < 0) y = y * 0.88 + Math.sin(x * 3.1) * 0.08;       // asymmetry
    if (Math.abs(x) > 0.55) y += Math.sin(x * 22) * 0.08 * (Math.abs(x) - 0.55);  // spitting
    y = Math.max(-1, Math.min(1, y));
    curve[i] = y;
  }
  return curve;
}

// Triangle-wave folder (the snarl's metalizer): amount in 0..1. 0 = untouched, 1 = heavy fold.
export function makeMetalizerCurve(amount) {
  const n = 2048;
  const curve = new Float32Array(n);
  const fold = 1 + amount * 6; // fold depth (number of reflections at max)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    // Classic wave-folder: x * fold, then triangle-fold back into [-1, 1]
    let y = x * fold;
    while (y > 1)  y = 2 - y;
    while (y < -1) y = -2 - y;
    curve[i] = y;
  }
  return curve;
}

// The racks' noise beds are one buffer a context, not one a rack: four
// seconds of noise was generated twice per track on every load (5ms and
// 1.5MB a track). Each rack starts its loop at a place of its own
// (fxRack.js), so two tracks' beds are still not the same sound.
const _bedBuffers = new WeakMap();
function sharedBed(ctx, key, make) {
  let m = _bedBuffers.get(ctx);
  if (!m) _bedBuffers.set(ctx, m = new Map());
  let b = m.get(key);
  if (!b) m.set(key, b = make());
  return b;
}
export function vinylCrackleBuffer(ctx, seconds) { return sharedBed(ctx, "vinyl:" + seconds, () => makeVinylCrackleBuffer(ctx, seconds)); }
export function tapeHissBuffer(ctx, seconds) { return sharedBed(ctx, "hiss:" + seconds, () => makeTapeHissBuffer(ctx, seconds)); }

export function makeVinylCrackleBuffer(ctx, seconds) {
  const len = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Surface-noise floor + crackle amplitudes are deliberately low: this bed sits
  // under the source at all times, and anything louder reads as broken rather
  // than worn. Level is set by the amount knob (see FXRack.applyVinyl).
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.012;
  const crackles = Math.floor(seconds * 14);
  for (let c = 0; c < crackles; c++) {
    const pos = Math.floor(Math.random() * (len - 40));
    const amp = 0.18 + Math.random() * 0.3;
    const width = 2 + Math.floor(Math.random() * 10);
    for (let j = 0; j < width; j++) {
      data[pos + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / 4);
    }
  }
  return buf;
}

// Tape hiss bed: pink-ish noise via a 1-pole lowpass on white noise.
export function makeTapeHissBuffer(ctx, seconds) {
  const len = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    prev = prev * 0.85 + w * 0.15;
    data[i] = prev * 0.28;   // quiet bed — see makeVinylCrackleBuffer
  }
  return buf;
}

// Wave-shaper mode kernels. Each takes an already-driven input value x and
// returns the shaped output. `amount` deepens the effect via the pre-gain
// baked into makeShaperCurve.
export function shapeSample(mode, x) {
  switch (mode) {
    case "saturate":
      // gentle tanh saturation — smooth, musical, no hard edge
      return Math.tanh(x);
    case "softclip":
      // cubic soft-clip; ramps to ±1 with rounded shoulder
      if (x >= 1) return 1;
      if (x <= -1) return -1;
      return 1.5 * x - 0.5 * x * x * x;
    case "clip":
      // hard clip at ±1
      return Math.max(-1, Math.min(1, x));
    case "serge": {
      // Serge-style sine-folded triangle: smoother than a plain fold,
      // more harmonics than saturate
      let y = ((x + 1) % 4 + 4) % 4;
      if (y > 2) y = 4 - y;
      return Math.sin((y - 1) * Math.PI / 2);
    }
    case "fold": {
      // Triangle wave-folder: reflects past ±1 instead of clipping
      let y = ((x + 1) % 4 + 4) % 4;
      if (y > 2) y = 4 - y;
      return y - 1;
    }
    case "wrap": {
      // Sawtooth wrap: modulo around [-1, +1] — buzzy, aliased character
      const y = ((x + 1) % 2 + 2) % 2;
      return y - 1;
    }
  }
  return Math.tanh(x);
}

export const SHAPER_MODES = ["saturate", "softclip", "clip", "serge", "fold", "wrap"];

// Map a 0..1 preamp knob to a gain multiplier. 0.5 = unity (1x); below cuts
// the input (down to 0.25x at slider 0); above pushes harder into the curve
// (up to 8x at slider 1). Exponential so the upper half feels like a "drive".
export function shaperPreampGain(v) {
  const x = Math.max(0, Math.min(1, Number(v) || 0));
  return x <= 0.5
    ? 0.25 + (x / 0.5) * 0.75       // 0.25x → 1x
    : Math.pow(8, (x - 0.5) / 0.5); // 1x → 8x
}

// Build a 4096-sample waveshaper curve for the given mode. `amount` (0..1) is
// the pre-curve drive (1..9x) so harder values push the signal further into
// the mode's nonlinearity.
//
// Memoised on (mode, amount to 1/128th): an automation lane asks for this
// every step and a setter LFO every frame, and building 4096 samples plus 16KB
// of garbage sixty times a second per track was a measurable share of the
// main thread. A 1/128 step in drive is well under what can be heard, and a
// full sweep caches ~2MB per mode, once.
const shaperCurveCache = new Map();
export function makeShaperCurve(mode, amount) {
  const m = SHAPER_MODES.includes(mode) ? mode : "fold";
  const q = Math.round(Math.max(0, Math.min(1, Number(amount) || 0)) * 128);
  const key = m + ":" + q;
  let c = shaperCurveCache.get(key);
  if (c) return c;
  const n = 4096;
  c = new Float32Array(n);
  const drive = 1 + (q / 128) * 8;
  for (let i = 0; i < n; i++) {
    const x = ((i * 2) / (n - 1) - 1) * drive;
    c[i] = shapeSample(m, x);
  }
  shaperCurveCache.set(key, c);
  return c;
}

// Soft tape-style saturation curve (tanh with variable drive).
// Memoised as makeShaperCurve is, for the same callers.
const cassetteCurveCache = new Map();
export function makeCassetteSatCurve(drive) {
  const q = Math.round(Math.max(0, Math.min(1, Number(drive) || 0)) * 128);
  let c = cassetteCurveCache.get(q);
  if (c) return c;
  const n = 2048;
  c = new Float32Array(n);
  const k = 1 + (q / 128) * 4;   // gentler than a fuzz — tape compresses, it doesn't clip
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = Math.tanh(x * k) / norm;
  }
  cassetteCurveCache.set(q, c);
  return c;
}

