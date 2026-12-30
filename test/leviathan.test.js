import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  LEVIATHAN_DEFAULTS, LEVIATHAN_NUM_CTLS, LEVIATHAN_SEL_CTLS, LEVIATHAN_TABLE_TIPS, LEVIATHAN_TONE_NAMES, leviathanTone,
} from "../public/js/engineData.js";
import { leviathanProcessorSource } from "../public/js/leviathan.js";
import { canAutomateKey, canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The leviathan, rendered outside a browser. What is pinned is what
// leviathan.js claims: every table is at the note, its frames differ and it
// does not alias, the wobble is on the beat and only closes, the width folds
// to mono, the filters do what they are called, feedback dies with the note,
// mono slides and returns, a stop is silence, every patch sits at a sane
// level, and the markup, the builder and Strudel know it.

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
  return new Function(`${prelude}${leviathanProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// Oscillator 1's saw alone, held, the filter open, nothing moving.
const BARE = { osc1: 0.6, osc2: 0, osc3: 0, osc4: 0, scan: 0.4, cutoff: 1, wobble: 0, uni: 1, reso: 0, fenv: 0, key: 0, sus: 1, rel: 0, vel: 0, drive: 0 };
const PLAIN = { tab1: "plain" };

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 45, 0.6, 1]], events = [] } = {}) {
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
  return { L, R };
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
function peak(a) { let p = 0; for (const x of a) p = Math.max(p, Math.abs(x)); return p; }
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
function pitchOf(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  let first = -1, last = -1, n = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (a[i - 1] <= 0 && a[i] > 0) { if (first < 0) first = i; last = i; n++; }
  }
  return n > 1 ? (n - 1) * SR / (last - first) : 0;
}
const cents = (f, ref) => 1200 * Math.log2(f / ref);
test("leviathan: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of LEVIATHAN_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.scan, PARAM_DEFAULTS.cutoff, PARAM_DEFAULTS.wobble, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) assert.equal(PARAM_DEFAULTS[k], D[k]);
  for (const k of Object.keys(LEVIATHAN_DEFAULTS)) assert.equal(D[k], LEVIATHAN_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of LEVIATHAN_TONE_NAMES) {
    const t = leviathanTone(name);
    for (const k of Object.keys(LEVIATHAN_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of LEVIATHAN_NUM_CTLS) assert.ok(t[`lvn${k}`] >= lo && t[`lvn${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of LEVIATHAN_SEL_CTLS) assert.ok(values.includes(t[`lvn${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const LEVIATHAN_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of LEVIATHAN_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-lvn${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of LEVIATHAN_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-lvn${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-leviathan__tone"'), "the patch dropdown");
  assert.ok(src.includes("${LEVIATHAN_PANEL}"), "the panel is in the track template");
});


const TABLES = Object.keys(LEVIATHAN_TABLE_TIPS);

test("leviathan: every table is at the note, level, and a scan changes it", () => {
  const f = hz(45);
  for (const tab1 of TABLES) {
    const prints = [];
    for (const scan of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const { L } = render({ params: { ...BARE, scan }, set: { tab1 } });
      let on = 0, off = 0; const v = [];
      for (let k = 1; k <= 30; k++) { const m = tone(L, k * f, 0.1, 0.55); v.push(m); on += m * m; off += tone(L, (k - 0.5) * f, 0.1, 0.55) ** 2; }
      assert.ok(db(Math.sqrt(on / off)) > 40, `${tab1} at ${scan}: harmonics of the note`);
      const lvl = db(rms(L, 0.1, 0.55));
      assert.ok(lvl > -25 && lvl < -14, `${tab1} at ${scan}: ${lvl.toFixed(1)}dB`);
      prints.push(v);
    }
    for (let i = 1; i < prints.length; i++) {
      const d = Math.hypot(...prints[i].map((x, k) => x - prints[i - 1][k])) / Math.hypot(...prints[i]);
      assert.ok(d > 0.08, `${tab1}: frame ${i} is the last one again (${d.toFixed(3)})`);
    }
  }
});

test("leviathan: a high note does not alias", () => {
  const f = hz(91);
  for (const tab1 of TABLES) {
    const { L } = render({ params: { ...BARE, scan: 0.8 }, set: { tab1 }, notes: [[0.01, 91, 0.6, 1]] });
    let top = 0, worst = 0;
    for (let k = 1; k * f < 12000; k++) top = Math.max(top, tone(L, k * f, 0.1, 0.55));
    for (let g = 200; g < 12000; g += 37) {
      const k = g / f;
      if (Math.abs(k - Math.round(k)) * f < 30) continue;
      worst = Math.max(worst, tone(L, g, 0.1, 0.55));
    }
    assert.ok(db(worst / top) < -45, `${tab1}: ${db(worst / top).toFixed(1)}dB`);
  }
});

test("leviathan: each warp, the phase mod and the ring change the tone", () => {
  const print = (params, set) => {
    const { L } = render({ params: { ...BARE, scan: 0.3, ...params }, set: { ...PLAIN, ...set } });
    return Array.from({ length: 80 }, (_, k) => tone(L, (k + 1) * hz(45) / 2, 0.1, 0.55));
  };
  const ref = print({}, {}), size = Math.hypot(...ref);
  const cases = [[{ warp: 0.7 }, { wmode: "bend" }], [{ warp: 0.7 }, { wmode: "sync" }], [{ warp: 0.7 }, { wmode: "squash" }], [{ pm: 0.7 }, {}], [{ ring: 0.8 }, {}]];
  for (const [p, s] of cases) {
    const got = print(p, s);
    assert.ok(Math.hypot(...got.map((x, i) => x - ref[i])) / size > 0.2, JSON.stringify([p, s]));
    assert.ok(db(Math.hypot(...got) / size) > -8 && db(Math.hypot(...got) / size) < 4, `${JSON.stringify([p, s])}: level`);
  }
});

test("leviathan: the wobble is on the beat, starts open and only closes", () => {
  // The level above the wobble's closed cutoff, 10ms at a time.
  const go = (set, params = {}, bpm = 120) => {
    const { L } = render({ secs: 2.1, params: { ...BARE, cutoff: 0.8, wobble: 1, wcut: 1, wpos: 0, ...params }, set: { ...PLAIN, bpm, ...set }, notes: [[0, 45, 2, 1]] });
    return (t) => rms(L, t, t + 0.02);
  };
  const still = go({}, { wobble: 0 });
  // Eighths at 120: a cycle every 250ms, shut half way through each.
  const e = go({ rate: "1/8" });
  for (const c of [1, 2, 5]) {
    assert.ok(db(e(c * 0.25 + 0.115) / still(1)) < -20, `cycle ${c} is shut`);
    assert.ok(db(e(c * 0.25 - 0.01) / still(1)) > -3, `cycle ${c} opens`);
    assert.ok(e(c * 0.25 - 0.01) < still(1) * 1.05, "never past the cutoff");
  }
  const slow = go({ rate: "1/8" }, {}, 60);
  assert.ok(db(slow(0.75 - 0.01) / still(1)) < -20 && db(slow(0.49) / still(1)) > -3, "at half the tempo, half the speed");
  const st = go({ rate: "1/8", wave: "steps" }, { st1: 1, st2: 0, st3: 1, st4: 0, st5: 0, st6: 1, st7: 1, st8: 0 });
  const want = [1, 0, 1, 0, 0, 1, 1, 0];
  want.forEach((w, i) => { const l = db(st(i * 0.25 + 0.15) / still(1)); assert.ok(w ? l > -1 : l < -20, `step ${i + 1}: ${l.toFixed(1)}dB`); });
});

test("leviathan: the width folds to mono, and oscillator 3 stays in the middle", () => {
  const go = (width, params = {}) => { seed = 7; return render({ params: { ...BARE, uni: 5, det: 0.5, width, ...params }, set: PLAIN }); };
  const wide = go(1), mono = go(0);
  let side = 0, err = 0;
  for (let i = 9600; i < 24000; i++) {
    side = Math.max(side, Math.abs(wide.L[i] - wide.R[i]));
    err = Math.max(err, Math.abs((wide.L[i] + wide.R[i]) / 2 - mono.L[i]));
  }
  assert.ok(side > 0.05 && err < 1e-5, `side ${side.toFixed(3)}, folded ${err}`);
  const low = go(1, { osc1: 0, osc3: 0.8 });
  assert.deepEqual(low.L, low.R);
  assert.ok(tone(low.L, hz(33), 0.1, 0.55) > 0.1, "an octave down");
});

test("leviathan: the filters are what they are called, in series and in parallel", () => {
  const at = (set, params) => {
    const { L } = render({ params: { ...BARE, ...params }, set: { ...PLAIN, ...set }, notes: [[0.01, 33, 0.6, 1]] });
    return (h) => { const k = Math.round(h / hz(33)); return db(tone(L, k * hz(33), 0.15, 0.55)); };
  };
  const open = at({}, {}), c = Math.log2(1000 / 20) / 10;
  const cut = (g, h) => g(h) - open(h);
  const low = at({ type1: "low" }, { cutoff: c }), high = at({ type1: "high" }, { cutoff: c });
  const band = at({ type1: "band" }, { cutoff: c, reso: 0.5 }), notch = at({ type1: "notch" }, { cutoff: c });
  assert.ok(cut(low, 110) > -2 && cut(low, 4000) < -35, "low");
  assert.ok(cut(high, 4000) > -3 && cut(high, 110) < -30, "high");
  assert.ok(cut(band, 1000) > cut(band, 110) + 15 && cut(band, 1000) > cut(band, 8000) + 15, "band");
  assert.ok(cut(notch, 990) < -12 && cut(notch, 110) > -2 && cut(notch, 8000) > -2, "notch");
  // A comb tuned to the note rings on its harmonics.
  const tuned = at({ type1: "comb" }, { cutoff: Math.log2(110 / 20) / 10, reso: 0.9 });
  assert.ok(cut(tuned, 220) > cut(tuned, 55 * 5) + 10, "comb");
  const both = { cutoff: Math.log2(200 / 20) / 10, cut2: Math.log2(4000 / 20) / 10 };
  const ser = at({ type1: "low", type2: "high" }, both), par = at({ type1: "low", type2: "high", route: "parallel" }, both);
  assert.ok(cut(ser, 110) < -30 && cut(ser, 8000) < -30, "in series nothing gets through both");
  assert.ok(cut(par, 110) > -6 && cut(par, 8000) > -6 && cut(par, 900) < -15, "in parallel the ends do");
});

test("leviathan: feedback adds, stays bounded, and dies with the note", () => {
  const go = (fb) => render({ secs: 1.2, params: { ...BARE, cutoff: 0.6, reso: 0.9, fb, rel: 0.1 }, set: PLAIN, notes: [[0.01, 33, 0.5, 1]] }).L;
  const dry = go(0), wet = go(1);
  assert.ok(Math.abs(db(rms(wet, 0.2, 0.45) / rms(dry, 0.2, 0.45))) > 1, "it does something");
  assert.ok(peak(wet) <= 1 && wet.every(Number.isFinite));
  assert.ok(wet.subarray(SR).every((x) => x === 0), "gone");
});

test("leviathan: mono slides and returns, poly plays chords, a stop is silence", () => {
  const p = { ...BARE, scan: 0 };
  const notes = [[0.01, 45, 1.0, 1], [0.35, 52, 0.3, 1]];
  const { L: m } = render({ params: p, set: { ...PLAIN, glide: 0.03 }, notes, secs: 1.1 });
  assert.ok(Math.abs(cents(pitchOf(m, 0.15, 0.33), hz(45))) < 5, "the first note");
  assert.ok(Math.abs(cents(pitchOf(m, 0.48, 0.63), hz(52))) < 5, "slid to the second");
  assert.ok(Math.abs(cents(pitchOf(m, 0.8, 0.98), hz(45))) < 5, "and back to the one held");
  const chord = [[0.01, 57, 0.8, 1], [0.01, 64, 0.8, 1]];
  const poly = render({ params: p, set: { ...PLAIN, mode: "poly" }, notes: chord }).L;
  assert.ok(tone(poly, hz(57), 0.1, 0.7) > 0.05 && tone(poly, hz(64), 0.1, 0.7) > 0.05, "both notes");
  const { L } = render({ secs: 1.5, params: { ...p, rel: 0.2 }, set: PLAIN, notes: [[0.01, 45, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(L, 0.3, 0.45) > 0.05, "sounding before the stop");
  assert.ok(L.subarray(Math.round(1.2 * SR)).every((x) => x === 0), "digital silence after");
});

test("leviathan: nothing blows up at the ends of the knobs", () => {
  for (const type1 of ["low", "band", "high", "notch", "comb"]) for (const route of ["series", "parallel"]) for (const v of [0, 1]) for (const note of [12, 108]) {
    const params = {};
    for (const [k, lo, hi] of LEVIATHAN_NUM_CTLS) params[k] = v ? hi : lo;
    Object.assign(params, { osc1: 1, osc2: 1, osc3: 1, osc4: 1, scan: v, cutoff: v, wobble: 1, decay: 1, reso: 1, reso2: 1, fb: 1, atk: 0, sus: 1 });
    const { L, R } = render({ secs: 0.25, params, set: { type1, type2: "comb", route, mode: "poly", tab1: "rip", wmode: "sync" }, notes: [0, 1, 2].map((i) => [0.01, note + i, 0.2, 1]) });
    assert.ok(L.every(Number.isFinite) && R.every(Number.isFinite) && peak(L) <= 1 && peak(R) <= 1, `${type1} ${route} ${v} ${note}`);
  }
});

test("leviathan: every patch plays at a sane level", () => {
  for (const name of LEVIATHAN_TONE_NAMES) {
    const t = leviathanTone(name);
    const params = { scan: t.harm, cutoff: t.timb, wobble: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, osc3: t.osc3, osc4: t.osc4 };
    for (const [k] of LEVIATHAN_NUM_CTLS) params[k] = t[`lvn${k}`];
    const set = Object.fromEntries(LEVIATHAN_SEL_CTLS.map(([k]) => [k, t[`lvn${k}`]]));
    const notes = set.mode === "poly" ? [57, 60, 64].map((n) => [0.01, n, 1.4, 0.8]) : [[0.01, 36, 1.4, 1]];
    const { L } = render({ secs: 1.6, params, set, notes });
    let lvl = -200;
    for (let s = 0; s < 1.4; s += 0.025) lvl = Math.max(lvl, db(rms(L, s, s + 0.05)));
    if (process.env.LEVELS) console.log(name, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(peak(L) < 1 && lvl > -22 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("leviathan: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 140 });
  const { index: i } = B.addTrack(song, { engine: "leviathan", name: "drop" });
  assert.equal(song.tracks[i].engineKey, "dm:leviathan");
  B.applyPreset(song, i, "jaw");
  assert.equal(song.tracks[i].params.lvntab1, "talk");
  assert.equal(B.trackRole(song.tracks[i]), "bass");
  B.applyPreset(song, i, "wide open");
  assert.notEqual(B.trackRole(song.tracks[i]), "bass");
  assert.throws(() => B.setParams(song, i, { lvnfenv: 2 }), /lvnfenv/);
  assert.throws(() => B.setParams(song, i, { lvntab1: "wah" }), /lvntab1/);
  assert.equal(B.describeEngine("dm:leviathan").sliders.morph.label, "wobble");
  B.addLfo(song, i, { target: "leviathan_warp", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "leviathan.st1", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:leviathan", "leviathan_fb") && !canModulateKey("dm:oracle", "leviathan_fb"));
  assert.ok(canModulateKey("dm:leviathan", "osc3") && canAutomateKey("dm:leviathan", "leviathan.fb") && !canAutomateKey("dm:oracle", "leviathan.fb"));

  const out = B.newSong({ bpm: 140 });
  writeTracks(out, realize(readCode(`drop: s("leviathan*2").note("c2").knob('lvntab1', 'rip').knob('lvnrate', '1/8t').knob("morph", 0.9)`)));
  const t = out.tracks.find((x) => x.engineKey === "dm:leviathan");
  assert.equal(t.params.lvnrate, "1/8t");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("leviathan"\)/);
  const back = B.newSong({ bpm: 140 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find((x) => x.engineKey === "dm:leviathan");
  for (const k of ["lvntab1", "lvnrate", "harm", "timb", "morph", "decay", "osc3"]) assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
});
