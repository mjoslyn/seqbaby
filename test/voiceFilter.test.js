// The filter inside each voice (public/js/voiceFilter.js), rendered outside a
// browser, and the wiring its table drives.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { voiceFilterProcessorSource } from "../public/js/voiceFilter.js";
import { VOICE_FILTERS, VOICE_FILTER_DEFAULTS, VOICE_FILTER_MODS } from "../public/js/engineData.js";
import { canAutomateKey, canModulateKey, LFO_AMP_SCALE, LFO_KEYS } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as sb from "../public/js/songBuilder.js";

const SR = 48000, Q = 128;
const Cls = new Function(`
  const sampleRate = ${SR}; let P;
  const registerProcessor = (n, c) => { P = c; };
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null }; } }
  ${voiceFilterProcessorSource()}
  return P;`)();
const DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));

/** Notes: [{ at, dur, note, vel }] in seconds; `knobs` fixed, or fn(sample). */
function render(secs, feed, knobs = {}, notes = [{ at: 0, dur: secs }], options = {}) {
  const inst = new Cls({ processorOptions: options });
  const n = Math.round(secs * SR), out = new Float32Array(n), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = feed(i / SR);
  const params = {};
  for (const [k, v] of Object.entries(DEFAULTS)) params[k] = Float32Array.of(v);
  for (const [k, v] of Object.entries(knobs)) if (typeof v !== "function") params[k] = Float32Array.of(v);
  for (const k of ["trig", "gate", "note", "vel"]) params[k] = new Float32Array(Q);
  for (let b = 0; b + Q <= n; b += Q) {
    for (let i = 0; i < Q; i++) {
      const t = (b + i) / SR;
      const past = notes.filter(o => o.at <= t), last = past[past.length - 1];
      params.trig[i] = past.length;
      params.gate[i] = last && t < last.at + last.dur ? 1 : 0;
      params.note[i] = last?.note ?? 60;
      params.vel[i] = last?.vel ?? 1;
    }
    for (const [k, v] of Object.entries(knobs)) if (typeof v === "function") params[k] = Float32Array.of(v(b / SR));
    const block = new Float32Array(Q);
    inst.process([[x.subarray(b, b + Q)]], [[block]], params);
    out.set(block, b);
  }
  return { x, out };
}
const sine = (hz, a = 0.3) => (t) => a * Math.sin(2 * Math.PI * hz * t);
const rms = (a, from, to) => { let s = 0; const i0 = Math.round(from * SR), i1 = Math.round(to * SR); for (let i = i0; i < i1; i++) s += a[i] * a[i]; return Math.sqrt(s / (i1 - i0)); };
const db = (hz, knobs, notes, options) => { const { x, out } = render(0.4, sine(hz, 0.05), knobs, notes, options); return 20 * Math.log10(rms(out, 0.2, 0.39) / rms(x, 0.2, 0.39)); };
const cutFor = (hz) => Math.log(hz / 30) / Math.log(20000 / 30);

test("wide open it is a wire, sample for sample, whatever the notes do", () => {
  const { x, out } = render(0.2, sine(3000, 0.9), {}, [{ at: 0.01, dur: 0.05, note: 40 }, { at: 0.1, dur: 0.02, note: 90 }]);
  assert.deepEqual(out.subarray(0, 9000), x.subarray(0, 9000));
  // an envelope pushing up from the top has nowhere to go
  const up = render(0.1, sine(500), { env: 1 });
  assert.deepEqual(up.out.subarray(0, 4000), up.x.subarray(0, 4000));
});

test("the ladder falls at 24dB an octave, and is level below its cutoff", () => {
  const k = { cut: cutFor(1000) };
  assert.ok(Math.abs(db(80, k)) < 1, `${db(80, k)}`);
  const slope = db(4000, k) - db(8000, k);
  assert.ok(slope > 21 && slope < 28, `slope ${slope}`);
});

test("resonance peaks at the cutoff and keeps the lows", () => {
  const k = { cut: cutFor(1000), reso: 0.8 };
  assert.ok(db(1000, k) > db(1000, { cut: k.cut }) + 15);
  assert.ok(db(100, k) > -8, `${db(100, k)}`);
});

test("the envelope opens each note and closes it again", () => {
  const { out } = render(1, sine(2000), { cut: 0.4, env: 0.6, atk: 0, dec: 0.4, sus: 0 }, [{ at: 0.1, dur: 0.8 }]);
  assert.ok(rms(out, 0.105, 0.13) > 10 * rms(out, 0.6, 0.8));
});

test("a harder note opens further, and a higher note sits higher", () => {
  const k = { cut: 0.4, env: 0.4, sus: 1 };
  assert.ok(db(2000, k, [{ at: 0, dur: 1, vel: 1 }]) > db(2000, k, [{ at: 0, dur: 1, vel: 0.2 }]) + 6);
  assert.ok(db(2000, { cut: 0.5 }, [{ at: 0, dur: 1, note: 84 }]) > db(2000, { cut: 0.5 }, [{ at: 0, dur: 1, note: 36 }]) + 12);
});

test("moving off the top, and back, does not click", () => {
  const { out } = render(0.6, sine(200), { cut: (t) => (t > 0.2 && t < 0.4 ? 0.9 : 1) });
  let step = 0;
  for (let i = 1; i < 0.59 * SR; i++) step = Math.max(step, Math.abs(out[i] - out[i - 1]));
  assert.ok(step < 0.3 * 2 * Math.PI * 200 / SR * 1.6, `${step}`);
});

test("finite and bounded everywhere, and asleep once a note is long gone", () => {
  for (const cut of [0, 0.3, 0.7, 1]) for (const reso of [0, 0.5, 1]) for (const env of [-1, 0, 1]) {
    const { out } = render(0.3, (t) => (t * 110 % 1) * 2 - 1, { cut, reso, env }, [{ at: 0, dur: 0.15, note: 100 }]);
    for (const v of out) assert.ok(Number.isFinite(v) && Math.abs(v) < 4, `${cut} ${reso} ${env}: ${v}`);
  }
  const { out } = render(3.2, sine(200), { cut: 0.5 }, [{ at: 0, dur: 0.1 }]);
  assert.equal(rms(out, 2.8, 3.1), 0);
});

const SVF = { svf: true };
test("snarl's filter: 12dB an octave, and a band and a highpass of it", () => {
  const note = [{ at: 0, dur: 1 }], k = { cut: cutFor(1000) };
  const slope = db(4000, k, note, SVF) - db(8000, k, note, SVF);
  assert.ok(slope > 10 && slope < 16, `slope ${slope}`);
  const at = (mode) => [100, 1000, 9000].map(hz => db(hz, { ...k, reso: 0.4, mode }, note, SVF));
  const [lp, bp, hp] = [at(0), at(1), at(2)];
  assert.ok(lp[0] > -1.5 && lp[2] < -30, `lp ${lp}`);
  assert.ok(bp[1] > bp[0] + 12 && bp[1] > bp[2] + 12, `bp ${bp}`);
  assert.ok(hp[0] < -30 && hp[2] > -4, `hp ${hp}`);
});

test("snarl's drive is a wire at 0 and rougher the more resonance there is", () => {
  const { x, out } = render(0.1, sine(500, 0.9), {}, [{ at: 0, dur: 1 }], SVF);
  assert.deepEqual(out.subarray(0, 4000), x.subarray(0, 4000));
  // what is not the sine: a projection onto 400Hz taken away
  const dirt = (knobs) => {
    const { out: y } = render(0.4, sine(400, 0.3), { cut: cutFor(4000), ...knobs }, [{ at: 0, dur: 1 }], SVF);
    let c = 0, s = 0, e = 0, n = 0;
    for (let i = Math.round(0.2 * SR); i < Math.round(0.35 * SR); i++) { const w = 2 * Math.PI * 400 * i / SR; c += y[i] * Math.cos(w); s += y[i] * Math.sin(w); e += y[i] * y[i]; n++; }
    const fund = 2 * (c * c + s * s) / n;
    return Math.sqrt(Math.max(0, e - fund) / fund);
  };
  const clean = dirt({ drive: 0, reso: 0.1 }), some = dirt({ drive: 0.6, reso: 0.1 }), more = dirt({ drive: 0.6, reso: 0.7 });
  assert.ok(clean < 0.03 && some > 3 * clean && more > 1.3 * some, `${clean} ${some} ${more}`);
});

test("snarl's filter stays finite and bounded, and changes mode without a click", () => {
  for (const mode of [0, 1, 2]) for (const cut of [0, 0.5, 1]) for (const reso of [0, 1]) for (const drive of [0, 1]) for (const env of [-1, 1]) {
    const { out } = render(0.2, (t) => (t * 110 % 1) * 2 - 1, { mode, cut, reso, drive, env }, [{ at: 0, dur: 0.1, note: 96 }], SVF);
    for (const v of out) assert.ok(Number.isFinite(v) && Math.abs(v) < 5, `${mode} ${cut} ${reso} ${drive} ${env}: ${v}`);
  }
  const { out } = render(0.4, sine(200), { cut: 0.5, mode: (t) => (t > 0.2 ? 2 : 0) }, [{ at: 0, dur: 1 }], SVF);
  let step = 0;
  for (let i = 1; i < 0.39 * SR; i++) step = Math.max(step, Math.abs(out[i] - out[i - 1]));
  assert.ok(step < 0.02, `${step}`);
});

test("the panel, the defaults and the processor agree", () => {
  const markup = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const d = defaultTrackParams();
  for (const [engine, f] of Object.entries(VOICE_FILTERS)) {
    assert.ok(markup.includes(`VOICE_FILTER_FIELDS("${f.prefix}"`), engine);
    for (const [k, def, values] of f.sel) {
      const opts = markup.match(new RegExp(`class="p-${f.prefix}${k}"[^>]*>(.*?)</select>`))[1];
      assert.deepEqual([...opts.matchAll(/value="([^"]+)"( selected)?/g)].map(m => m[1]), values);
      assert.equal(opts.match(/value="([^"]+)" selected/)[1], def);
    }
    for (const [k, lo, hi, def] of f.num) {
      const p = Cls.parameterDescriptors.find(x => x.name === k);
      assert.deepEqual([p.minValue, p.maxValue, p.defaultValue], [lo, hi, def], `${engine} ${k}`);
      assert.equal(d[f.prefix + k], def);
    }
  }
  const at = markup.indexOf("const VOICE_FILTER_FIELDS"), src = markup.slice(at, markup.indexOf("].map(", at));
  for (const [k, lo, , def] of VOICE_FILTERS["dm:drift"].num) assert.match(src, new RegExp(`\\["${k}", "[^"]+", ${lo}, ${def}, `), k);
});

test("every control takes an LFO, a lane and compose, on its own engine only", () => {
  for (const m of VOICE_FILTER_MODS) {
    const lfo = `${m.ns}_${m.k}`, lane = `${m.ns}.${m.k}`;
    assert.ok(LFO_KEYS.includes(lfo));
    assert.equal(LFO_AMP_SCALE[lfo], m.hi - m.lo);
    assert.ok(canModulateKey(m.engine, lfo) && !canModulateKey("dm:oracle", lfo));
    assert.ok(canAutomateKey(m.engine, lane) && !canAutomateKey("dm:oracle", lane));
    const s = sb.newSong();
    sb.addTrack(s, { engine: m.engine });
    assert.deepEqual(sb.setParams(s, 0, { [m.param]: 0.5 }).warnings, []);
    assert.throws(() => sb.setParams(s, 0, { [m.param]: 1.5 }));
    sb.addLfo(s, 0, { target: lfo, shape: "sine", amount: 0.2 });
  }
});

test("a song from before the filter loads with it wide open", () => {
  for (const f of Object.values(VOICE_FILTERS)) {
    assert.equal(VOICE_FILTER_DEFAULTS[f.prefix + "cut"], 1);
    assert.equal(VOICE_FILTER_DEFAULTS[f.prefix + "reso"], 0);
    assert.equal(VOICE_FILTER_DEFAULTS[f.prefix + "env"], 0);
  }
});
