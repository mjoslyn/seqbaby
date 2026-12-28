import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { canModulateKey } from "../public/js/constants.js";
import {
  MANIFOLD_DEFAULTS, MANIFOLD_MUT_TIPS, MANIFOLD_NUM_CTLS, MANIFOLD_SEL_CTLS, MANIFOLD_TONE_NAMES, manifoldTone,
} from "../public/js/engineData.js";
import { manifoldProcessorSource } from "../public/js/manifold.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The manifold, rendered outside a browser as oracle.test.js renders the
// oracle, and seeded for the same reason: its phases are drawn at random.
let seed = 0x5eed;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

const SR = 48000;
const Q = 128;

function processorClass() {
  const prelude = `
    globalThis.sampleRate = ${SR};
    globalThis.currentFrame = 0;
    globalThis.currentTime = 0;
    globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
    class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
    globalThis.AudioWorkletProcessor = AudioWorkletProcessor;
  `;
  return new Function(`${prelude}${manifoldProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// Osc 1 alone, no mutators, the filters open: the bare wave.
const OPEN = { osc1: 0.5, osc2: 0, osc3: 0, osc4: 0, cut: 1, fenv: 0, track: 0, reso: 0, drive: 0, atk: 0, sus: 1, mut1: 0, mut3: 0, width: 0, scan1: 3 / 7 };
const NOMUT = { type1: "off", type2: "off", type3: "off", type4: "off", bank1: "analog", bank2: "analog" };

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** Render on a fresh processor. `events` are [seconds, message] pairs. */
function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 57, 0.5, 1]], events = [] } = {}) {
  const inst = new Cls();
  inst.onMessage({ type: "set", ...set });
  let id = 0;
  for (const [when, midi, dur, vel, glide] of notes) {
    inst.onMessage({ type: "note", when, id: ++id, note: midi, freq: hz(midi), dur, vel: vel ?? 1, glide: glide ?? 0 });
  }
  const pending = events.slice().sort((a, b) => a[0] - b[0]);
  const P = {};
  for (const [k, v] of Object.entries({ ...PARAM_DEFAULTS, ...params })) P[k] = Float32Array.of(v);
  const n = Math.round(secs * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    while (pending.length && pending[0][0] * SR <= b * Q) inst.onMessage(pending.shift()[1]);
    globalThis.currentFrame = b * Q;
    inst.process([], outs, P);
    const m = Math.min(Q, n - b * Q);
    L.set(outs[0][0].subarray(0, m), b * Q);
    R.set(outs[0][1].subarray(0, m), b * Q);
  }
  return { L, R, inst };
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
function peak(a, t0 = 0, t1 = a.length / SR) {
  let p = 0;
  for (let i = Math.round(t0 * SR); i < Math.round(t1 * SR); i++) p = Math.max(p, Math.abs(a[i]));
  return p;
}
/** Hann-windowed Goertzel magnitude at f over [t0, t1). */
function tone(a, f, t0, t1) {
  const i0 = Math.round(t0 * SR), n = Math.round(t1 * SR) - i0;
  const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    const win = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    const s0 = a[i0 + i] * win + c * s1 - s2; s2 = s1; s1 = s0;
  }
  const re = s1 - s2 * Math.cos(w), im = s2 * Math.sin(w);
  return Math.sqrt(re * re + im * im) * 2 / n;
}
/** The pitch over [t0, t1), from the rising zero crossings. */
function pitchOf(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let first = -1, last = -1, n = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (a[i - 1] <= 0 && a[i] > 0) { if (first < 0) first = i; last = i; n++; }
  }
  return n > 1 ? (n - 1) * SR / (last - first) : 0;
}
const cents = (f, ref) => 1200 * Math.log2(f / ref);
/** Hann-windowed magnitude spectrum of 2^k samples from t0, radix-2. */
function spectrum(a, t0, N) {
  const i0 = Math.round(t0 * SR);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = a[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const x = i + j, y = x + len / 2;
        const tr = re[y] * cr - im[y] * ci, ti = re[y] * ci + im[y] * cr;
        re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti;
        const n = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = n;
      }
    }
  }
  const mag = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}
/** The loudest bin under 20kHz off the harmonic series of f0, in dB under the
 *  loudest harmonic. Under 20kHz: the last 4kHz up to Nyquist is the 2x
 *  decimator's own rolloff letting a little of the image through, which is
 *  not aliasing and not audible. */
function aliasFloor(a, f0, t0 = 0.3, N = 32768) {
  const m = spectrum(a, t0, N), binHz = SR / N;
  const harm = new Set();
  let hs = 0;
  for (let k = 1; k * f0 < SR / 2; k++) {
    const b = Math.round(k * f0 / binHz);
    for (let d = -3; d <= 3; d++) harm.add(b + d);
    hs = Math.max(hs, m[b]);
  }
  let worst = 0;
  const top = Math.floor(20000 / binHz);
  for (let b = 20; b < top; b++) if (!harm.has(b) && m[b] > worst) worst = m[b];
  return db(worst / hs);
}

const F = hz(57);
/** Harmonics 2.. against the fundamental, in dB. */
const harms = (a, ks, f = F, t0 = 0.2, t1 = 0.6) => { const h1 = tone(a, f, t0, t1); return ks.map(k => db(tone(a, k * f, t0, t1) / h1)); };
const held = (params, set = {}, midi = 57, secs = 1.2) =>
  render({ secs, params: { ...OPEN, ...params }, set: { ...NOMUT, ...set }, notes: [[0.01, midi, secs - 0.1, 1]] }).L;

test("manifold: the tables agree with the processor and the markup", () => {
  const desc = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d]));
  for (const [k, lo, hi, def] of MANIFOLD_NUM_CTLS) {
    assert.ok(desc[k], `${k} is not a processor parameter`);
    assert.deepEqual([desc[k].minValue, desc[k].maxValue, desc[k].defaultValue], [lo, hi, def], `${k}: the panel and the processor differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual(["scan1", "cut", "mutate", "decay", "osc1", "osc2", "osc3", "osc4"].map(k => PARAM_DEFAULTS[k]),
    [D.harm, D.timb, D.morph, D.decay, D.osc1, D.osc2, D.osc3, D.osc4]);
  for (const k of Object.keys(MANIFOLD_DEFAULTS)) assert.equal(D[k], MANIFOLD_DEFAULTS[k], `${k}: the track default differs`);
  const S = Object.fromEntries(MANIFOLD_SEL_CTLS.map(c => [c[0], c]));
  // The selects' defaults and every option's place in the processor's lists.
  const fresh = new Cls(), told = new Cls();
  told.onMessage({ type: "set", ...Object.fromEntries(MANIFOLD_SEL_CTLS.map(([k, d]) => [k, d])) });
  for (const k of ["bank1", "bank2", "wave3", "ftype", "route", "mono"]) assert.equal(fresh[k], told[k], `${k}: the processor's default differs`);
  assert.deepEqual(fresh.mt, told.mt);
  const field = (k) => (k.startsWith("type") ? (p) => p.mt[+k[4] - 1] : (p) => (k === "mode" ? p.mono : p[k]));
  for (const [k, , values] of MANIFOLD_SEL_CTLS) {
    const seen = values.map(v => { const p = new Cls(); p.onMessage({ type: "set", [k]: v }); return field(k)(p); });
    assert.equal(new Set(seen).size, values.length, `${k}: two options land on one setting: ${seen}`);
  }
  for (const name of MANIFOLD_TONE_NAMES) {
    const t = manifoldTone(name);
    for (const k of Object.keys(t)) assert.ok(k in D, `${name}: ${k} is not a param`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of MANIFOLD_NUM_CTLS) assert.ok(t[`mfd${k}`] >= lo && t[`mfd${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of MANIFOLD_SEL_CTLS) assert.ok(values.includes(t[`mfd${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const MANIFOLD_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of MANIFOLD_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-mfd${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, , values] of Object.values(S)) {
    const m = panel.match(new RegExp(`<select class="p-mfd${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    assert.deepEqual([...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]), values);
    assert.ok(m[1].includes(`value="${S[k][1]}" selected`), `${k}: the markup's default differs`);
  }
  assert.ok(src.includes("${MANIFOLD_PANEL}"), "the panel is in the track template");
});

test("manifold: all three oscillators land on the note, tuned apart as the panel says", () => {
  for (const midi of [33, 45, 57, 69, 84]) {
    const c = cents(pitchOf(held({ scan1: 0 }, {}, midi), 0.2, 1), hz(midi));
    assert.ok(Math.abs(c) < 2, `osc 1 at ${midi}: ${c.toFixed(1)} cents off`);
  }
  const p2 = pitchOf(held({ osc1: 0, osc2: 0.5, scan2: 0, tune2: 7, fine2: 20 }), 0.2, 1);
  assert.ok(Math.abs(cents(p2, F) - 720) < 2, `osc 2: ${cents(p2, F).toFixed(1)}`);
  const p3 = pitchOf(held({ osc1: 0, osc3: 0.5 }), 0.2, 1);
  assert.ok(Math.abs(cents(p3, F) + 1200) < 2, `osc 3: ${cents(p3, F).toFixed(1)}`);
});

test("manifold: the scan runs through real waves, evenly loud and band-limited", () => {
  const sine = harms(held({ scan1: 0 }), [2, 3]);
  assert.ok(sine.every(x => x < -45), `frame 1 is a sine: ${sine.map(x => x.toFixed(1))}`);
  const saw = harms(held({}), [2, 3, 4]);
  [-6, -9.5, -12].forEach((want, i) => assert.ok(Math.abs(saw[i] - want) < 1.2, `frame 4 is a saw: ${saw.map(x => x.toFixed(1))}`));
  const sq = harms(held({ scan1: 5 / 7 }), [2, 3]);
  assert.ok(sq[0] < -40 && Math.abs(sq[1] + 9.5) < 1.2, `frame 6 is a square: ${sq.map(x => x.toFixed(1))}`);
  // Halfway between a sine and a triangle is half of the triangle's 3rd.
  const mid = harms(held({ scan1: 0.5 / 7 }), [3])[0], tri = harms(held({ scan1: 1 / 7 }), [3])[0];
  assert.ok(Math.abs(mid - tri + 6) < 1, `the frames crossfade: ${mid.toFixed(1)} against ${tri.toFixed(1)}`);
  for (const bank of MANIFOLD_SEL_CTLS.find(c => c[0] === "bank1")[2]) {
    const lv = [];
    for (let i = 0; i <= 14; i++) lv.push(db(rms(held({ scan1: i / 14 }, { bank1: bank }, 45, 0.6), 0.2, 0.5)));
    const span = Math.max(...lv) - Math.min(...lv);
    assert.ok(span < 5, `${bank}: the level moves ${span.toFixed(1)}dB across the scan`);
    const floor = aliasFloor(held({ scan1: 1 }, { bank1: bank }, 76), hz(76));
    // What is left is the ladder's own saturation at 2x, not the tables.
    assert.ok(floor < -45, `${bank} at E5: worst alias ${floor.toFixed(1)}dB`);
  }
});

test("manifold: the added banks are what they say", () => {
  const at = (bank1, scan1, ks) => harms(held({ scan1 }, { bank1 }), ks);
  assert.ok(at("brass", 1, [8])[0] > at("brass", 0, [8])[0] + 25, "brass opens up");
  const cl = at("reed", 0, [2, 3]);
  assert.ok(cl[1] > cl[0] + 20, "a low clarinet has no evens");
  const tn = at("tine", 1, [10, 14]);
  assert.ok(tn[1] > tn[0] + 25, "the tine's chime stands clear");
  // Four steps a cycle: the 3rd and 5th at 1/n, and no 4th.
  const ch = at("chip", 6 / 7, [3, 4, 5]);
  assert.ok(Math.abs(ch[0] + 9.5) < 1.2 && ch[1] < -40 && Math.abs(ch[2] + 14) < 1.5, `chip: ${ch.map(x => x.toFixed(1))}`);
  const st = [0, 0.5, 1].map(x => at("strings", x, [2, 3, 4, 5, 6]));
  assert.ok(Math.hypot(...st[0].map((x, i) => x - st[1][i])) > 6 && Math.hypot(...st[1].map((x, i) => x - st[2][i])) > 6, "the strings' notches move");
});

test("manifold: every mutator changes the wave, none at zero, and the pitch holds", () => {
  for (const type of Object.keys(MANIFOLD_MUT_TIPS).filter(t => t !== "off")) {
    // The first six harmonics of a saw, as a shape: what a mutator moves.
    const shape = (d) => { const a = held({ mut1: d }, { type1: type }); const h = [1, 2, 3, 4, 5, 6].map(k => tone(a, k * F, 0.3, 1)); const n = Math.hypot(...h); return h.map(x => x / n); };
    const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
    const dry = shape(0), wet = shape(0.7);
    const plain = [1, 2, 3, 4, 5, 6].map(k => 1 / k), n = Math.hypot(...plain);
    assert.ok(dist(dry, plain.map(x => x / n)) < 0.03, `${type} at zero is not the plain wave`);
    if (type === "stack") {
      // Five copies apart in pitch: the note beats, where one copy is steady.
      const wob = (d) => { const a = held({ mut1: d }, { type1: type }), l = []; for (let x = 0.2; x < 1; x += 0.05) l.push(rms(a, x, x + 0.05)); return db(Math.max(...l) / Math.min(...l)); };
      assert.ok(wob(0.7) > 3, `the stack does not beat: ${wob(0.7).toFixed(1)}dB`);
    } else assert.ok(dist(wet, dry) > 0.1, `${type} at 0.7 does nothing: ${dist(wet, dry).toFixed(3)}`);
    // The mutate slider at zero takes it out again.
    const off = held({ mut1: 0.7, mutate: 0 }, { type1: type });
    assert.ok(Math.abs(harms(off, [2])[0] + 6) < 1, `${type}: mutate at zero leaves it on`);
    for (const d of [0.4, 1]) {
      const a = held({ mut1: d }, { type1: type }, 45), lv = db(rms(a, 0.2, 1));
      assert.ok(lv > -30 && lv < -6 && peak(a) < 1, `${type} at ${d}: ${lv.toFixed(1)}dB`);
    }
  }
  // Mutators on the note's own cycle leave it periodic at the note.
  for (const type of ["fm", "fm2", "sync", "width", "squeeze", "mirror", "phase"]) {
    const floor = aliasFloor(held({ mut1: 0.5 }, { type1: type }, 69), hz(69));
    assert.ok(floor < -38, `${type} at A4: worst off-harmonic ${floor.toFixed(1)}dB`);
  }
});

test("manifold: mutators chain in order, the envelope reaches them, cross follows osc 3", () => {
  const a = harms(held({ mut1: 0.6, mut2: 0.5 }, { type1: "sync", type2: "width" }), [2, 3, 4, 5]);
  const b = harms(held({ mut1: 0.5, mut2: 0.6 }, { type1: "width", type2: "sync" }), [2, 3, 4, 5]);
  assert.ok(Math.hypot(...a.map((x, i) => x - b[i])) > 3, "sync into width is not width into sync");
  // An envelope that has run out by half a second: mutated early, plain late.
  const e = held({ scan1: 0, mut1: 0.8, mutate: 0, emut: 1, fatk: 0, fdec: 0.55, fsus: 0 }, { type1: "fm" });
  const early = harms(e, [2], F, 0.02, 0.08)[0], late = harms(e, [2], F, 0.8, 1.1)[0];
  assert.ok(early > late + 20, `envelope to mutate: 2nd at ${early.toFixed(1)} then ${late.toFixed(1)}dB`);
  const s = held({ scan1: 0, escan: 0.7, fatk: 0, fdec: 0.55, fsus: 0 });
  assert.ok(harms(s, [3], F, 0.02, 0.08)[0] > harms(s, [3], F, 0.8, 1.1)[0] + 20, "envelope to scan");
  // Osc 3 an octave under: sidebands fall between the note's harmonics.
  const x = held({ scan1: 0, mut1: 0.7 }, { type1: "cross" });
  assert.ok(db(tone(x, 1.5 * F, 0.3, 1) / tone(x, F, 0.3, 1)) > -20, "cross reads osc 3");
});

test("manifold: the filters filter", () => {
  const noise = (params, set = {}) => spectrum(render({ secs: 1, params: { ...OPEN, osc1: 0, osc4: 1, ...params }, set: { ...NOMUT, ...set }, notes: [[0.01, 60, 0.95, 1]] }).L, 0.2, 32768);
  const band = (m, lo, hi) => { let e = 0, n = 0; for (let b = Math.round(lo * 32768 / SR); b < hi * 32768 / SR; b++) { e += m[b] * m[b]; n++; } return 10 * Math.log10(e / n); };
  const c = Math.log2(1000 / 20) / 10;
  // The band an octave and three octaves over the cutoff: the slope between.
  const fall = (set, params = {}) => { const m = noise({ cut: c, ...params }, set); return band(m, 1900, 2100) - band(m, 7600, 8400); };
  assert.ok(Math.abs(fall({ ftype: "lp24" }) - 41) < 6, `lp24: ${fall({ ftype: "lp24" }).toFixed(1)}dB over two octaves`);
  assert.ok(Math.abs(fall({ ftype: "lp12" }) - 21) < 5, `lp12: ${fall({ ftype: "lp12" }).toFixed(1)}`);
  const hp = noise({ cut: c }, { ftype: "hp" }), bp = noise({ cut: c }, { ftype: "bp" });
  assert.ok(band(hp, 6000, 9000) - band(hp, 200, 260) > 35, "hp");
  assert.ok(band(bp, 900, 1100) - band(bp, 200, 260) > 12 && band(bp, 900, 1100) - band(bp, 4000, 5000) > 12, "bp");
  // Vowels: an "i" has its second formant where a "u" has nothing.
  const u = noise({ cut: 0, reso: 0.5 }, { ftype: "vowel" }), ee = noise({ cut: 1, reso: 0.5 }, { ftype: "vowel" });
  assert.ok(band(u, 750, 850) > band(u, 1400, 1700) + 8 && band(ee, 2100, 2300) > band(ee, 750, 850) + 8, "vowel");
  // Resonance peaks at the cutoff.
  const r = noise({ cut: c, reso: 0.85 });
  assert.ok(band(r, 960, 1040) - band(r, 200, 400) > 8, "resonance");
  // Filter 2, morphing.
  const f2 = (morph2) => noise({ cut2: c, morph2 });
  assert.ok(band(f2(0), 200, 300) - band(f2(0), 7000, 9000) > 25, "filter 2 low");
  assert.ok(band(f2(1), 7000, 9000) - band(f2(1), 200, 300) > 18, "filter 2 high");
  // Split: osc 1 only hears filter 1, osc 2 only filter 2.
  const both = { osc1: 0.5, osc2: 0.5, scan2: 0, tune2: 12, fine2: 0, cut2: 0.1 };
  const sp = held({ ...both, scan1: 0 }, { route: "split" });
  assert.ok(db(tone(sp, 2 * F, 0.3, 1) / tone(sp, F, 0.3, 1)) < -30, "split keeps osc 2 out of filter 1");
  const pa = held({ ...both, scan1: 0 }, { route: "parallel" });
  assert.ok(db(tone(pa, 2 * F, 0.3, 1) / tone(pa, F, 0.3, 1)) > -6, "parallel lets it through");
});

test("manifold: the ring, the drive, the velocity and the envelopes", () => {
  const rg = held({ osc1: 0, osc2: 0, ring: 1, scan1: 0, scan2: 0, tune2: 7, fine2: 0 });
  const r = Math.pow(2, 7 / 12);
  assert.ok(tone(rg, F * (1 + r), 0.3, 1) > 0.02 && tone(rg, F * (r - 1), 0.3, 1) > 0.02 && tone(rg, F, 0.3, 1) < 0.002, "sum and difference, no carrier");
  const thd = (drive) => harms(held({ scan1: 0, drive }), [3])[0];
  assert.ok(thd(1) > thd(0) + 12, `drive: 3rd ${thd(0).toFixed(1)} to ${thd(1).toFixed(1)}dB`);
  const g = db(rms(held({ drive: 1 }), 0.3, 1) / rms(held({ drive: 0 }), 0.3, 1));
  assert.ok(Math.abs(g) < 6, `drive moves the level ${g.toFixed(1)}dB`);
  const v = (vel) => render({ params: { ...OPEN, cut: 0.3, fenv: 0.7, fsus: 1, fatk: 0 }, set: NOMUT, notes: [[0.01, 45, 0.9, vel]] }).L;
  assert.ok(harms(v(1), [8], hz(45))[0] > harms(v(0.3), [8], hz(45))[0] + 6, "a harder note is brighter");
  const e = render({ secs: 2, params: { ...OPEN, atk: 0.5, sus: 0.3, decay: 0.1, rel: 0.3 }, set: NOMUT, notes: [[0.01, 57, 1.2, 1]] }).L;
  const at = (t) => rms(e, t, t + 0.03);
  assert.ok(at(0.012) < at(0.09) * 0.5, "attack");
  assert.ok(Math.abs(at(1.1) / Math.max(at(0.09), at(0.12)) - 0.3) < 0.12, "sustain");
  assert.equal(peak(e, 1.8, 2), 0, "a finished note is digital silence");
});

test("manifold: chords, stealing, mono, width and a stop", () => {
  const ch = render({ params: { width: 1 }, notes: [48, 52, 55, 59, 62, 64, 67, 71].map(n => [0.01, n, 0.8, 1]) });
  assert.ok(ch.inst.voices.length === 8 && peak(ch.L) < 1 && peak(ch.R) < 1);
  for (const n of [48, 59, 71]) assert.ok(tone(ch.L, hz(n), 0.2, 0.7) + tone(ch.R, hz(n), 0.2, 0.7) > 0.005, `note ${n} is missing`);
  let diff = 0; for (let i = 0; i < SR / 2; i++) diff = Math.max(diff, Math.abs(ch.L[i] - ch.R[i]));
  assert.ok(diff > 0.05, "a chord is wide");
  const one = render({ params: { width: 1 } });
  assert.deepEqual(one.L.slice(0, 9000), one.R.slice(0, 9000), "a line stays in the middle");
  const many = render({ secs: 1, params: { rel: 0.6 }, notes: Array.from({ length: 14 }, (_, i) => [0.01 + i * 0.03, 48 + i * 2, 0.5, 1]) });
  assert.ok(tone(many.L, hz(74), 0.42, 0.5) > 0.005, "the newest note is heard");
  // Mono: overlapped, it slides there and back.
  const m = render({ secs: 1.5, set: { ...NOMUT, mode: "mono", glide: 0.03 }, params: { ...OPEN, scan1: 0 }, notes: [[0.01, 45, 1.3, 1], [0.5, 57, 0.4, 1]] }).L;
  for (const [t0, t1, n] of [[0.2, 0.45, 45], [0.65, 0.88, 57], [1.05, 1.28, 45]]) assert.ok(Math.abs(cents(pitchOf(m, t0, t1), hz(n))) < 12, `mono at ${t0}: ${pitchOf(m, t0, t1).toFixed(1)}Hz`);
  const st = render({ secs: 1.5, params: { ...OPEN, rel: 0.1 }, notes: [[0.01, 57, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] }).L;
  assert.ok(rms(st, 0.3, 0.45) > 0.03 && peak(st, 1.2, 1.5) === 0, "a stop lets go");
});

test("manifold: nothing clicks, blows up or passes full scale", () => {
  const S = Object.fromEntries(MANIFOLD_SEL_CTLS.map(c => [c[0], c[2]]));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (let n = 0; n < 60; n++) {
    const params = Object.fromEntries(MANIFOLD_NUM_CTLS.map(([k, lo, hi]) => [k, lo + Math.random() * (hi - lo)]));
    for (const k of ["scan1", "cut", "mutate", "decay", "osc1", "osc2", "osc3", "osc4"]) params[k] = Math.random();
    params.reso = pick([params.reso, 1]); params.reso2 = pick([params.reso2, 1]);
    const set = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, pick(v)]));
    const { L, R } = render({ secs: 0.4, params, set, notes: [[0.01, 24 + Math.floor(Math.random() * 84), 0.2, 1], [0.05, 60, 0.2, 1]] });
    for (let i = 0; i < L.length; i++) if (!(Math.abs(L[i]) <= 1 && Math.abs(R[i]) <= 1)) assert.fail(`sample ${i} is ${L[i]}: ${JSON.stringify({ params, set })}`);
  }
});

test("manifold: every patch plays, at a level near the others", () => {
  const PN = { harm: "scan1", timb: "cut", morph: "mutate", decay: "decay" };
  for (const name of MANIFOLD_TONE_NAMES) {
    const t = manifoldTone(name), params = {}, set = {};
    for (const [k, v] of Object.entries(t)) {
      const s = PN[k] ?? k.replace(/^mfd/, "");
      if (typeof v === "string") set[s] = v; else params[s] = v;
    }
    const low = set.mode === "mono" ? 40 : 57;
    const { L, R } = render({ secs: 2, params, set, notes: [[0.01, low, 1.4, 0.8]] });
    let best = -99; for (let x = 0; x < 1.4; x += 0.1) best = Math.max(best, db(rms(L, x, x + 0.1)));
    assert.ok(best > -27 && best < -8, `${name}: ${best.toFixed(1)}dBFS`);
    assert.ok(peak(L) < 1 && peak(R) < 1, `${name}: over full scale`);
  }
});

test("manifold: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 100 });
  const { index: i } = B.addTrack(song, { engine: "manifold", name: "pad" });
  assert.equal(song.tracks[i].engineKey, "dm:manifold");
  B.applyPreset(song, i, "slow prism");
  assert.equal(song.tracks[i].params.mfdbank1, "sweep");
  B.setParams(song, i, { mfdtype2: "sync", mfdmut2: 0.4, mfdtune2: -12, harm: 0.7 });
  assert.throws(() => B.setParams(song, i, { mfdtype2: "wah" }), /mfdtype2/);
  assert.throws(() => B.setParams(song, i, { mfdtune2: 40 }), /mfdtune2/);
  const d = B.describeEngine("dm:manifold");
  assert.equal(d.sliders.harm.label, "scan");
  assert.equal(d.presets.length, MANIFOLD_TONE_NAMES.length);
  B.addLfo(song, i, { target: "manifold_mut1", shape: "sine", amount: 0.3 });
  B.addLfo(song, i, { target: "harm", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "manifold.scan2", values: [0, 0.5, 1, 0.5] });
  assert.ok(canModulateKey("dm:manifold", "manifold_reso") && !canModulateKey("dm:oracle", "manifold_reso"));

  const out = B.newSong({ bpm: 100 });
  writeTracks(out, realize(readCode(`pad: s("manifold*4").note("a3").knob("mfdmut1", 0.6).knob("mfdbank1", "shard")`)));
  const code = sessionToCode(out, { native: true }).code;
  const back = B.newSong({ bpm: 100 });
  writeTracks(back, realize(readCode(code)));
  const t = back.tracks.find(x => x.engineKey === "dm:manifold");
  assert.ok(t, "the written code lost the manifold");
  assert.equal(t.params.mfdmut1, 0.6);
  assert.equal(t.params.mfdbank1, "shard");
});
