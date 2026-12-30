import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  FOUNDRY_DEFAULTS, FOUNDRY_MACHINES, FOUNDRY_NUM_CTLS, FOUNDRY_SEL_CTLS, FOUNDRY_TONE_NAMES, foundryTone,
} from "../public/js/engineData.js";
import { foundryProcessorSource } from "../public/js/foundry.js";
import { canAutomateKey, canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The foundry, rendered outside a browser. What is pinned is what foundry.js
// claims: every machine is at the note and does not alias, its three sliders
// each do something, the filter is a band, the amp holds then decays, the rate
// reducer is a wire at zero, mono slides and returns, a stop is silence, every
// patch sits at a sane level, and the markup, the builder and Strudel know it.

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
  return new Function(`${prelude}${foundryProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// Held, clean, the filter open, no envelope on it.
const BARE = { decay: 1, dist: 0, wid: 1, lpq: 0, wofs: 0, vel: 0, key: 0, rel: 0 };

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
test("foundry: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of FOUNDRY_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.shape, PARAM_DEFAULTS.edge, PARAM_DEFAULTS.body, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  for (const k of Object.keys(FOUNDRY_DEFAULTS)) assert.equal(D[k], FOUNDRY_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of FOUNDRY_TONE_NAMES) {
    const t = foundryTone(name);
    for (const k of Object.keys(FOUNDRY_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of FOUNDRY_NUM_CTLS) assert.ok(t[`fdy${k}`] >= lo && t[`fdy${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of FOUNDRY_SEL_CTLS) assert.ok(values.includes(t[`fdy${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const FOUNDRY_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of FOUNDRY_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-fdy${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of FOUNDRY_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-fdy${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-foundry__tone"'), "the patch dropdown");
  assert.ok(src.includes("${FOUNDRY_PANEL}"), "the panel is in the track template");
});


// Where each machine is plainest: one pitch, nothing added.
const PLAIN = {
  swarm: { shape: 0, edge: 0, body: 0 }, pulse: { shape: 0.5, edge: 0, body: 0 },
  stack: { shape: 0, edge: 0, body: 0 }, chip: { shape: 0.4, edge: 0, body: 0 },
  table: { shape: 0.2, edge: 0, body: 0 }, fm: { shape: 0.15, edge: 0.2, body: 0 },
  strike: { shape: 0, edge: 0, body: 0 }, throat: { shape: 0.5, edge: 0.5, body: 0 },
};

test("foundry: every machine is at the note, and at a like level", () => {
  assert.deepEqual(Object.keys(PLAIN), FOUNDRY_MACHINES);
  const f = hz(57);
  for (const machine of FOUNDRY_MACHINES) {
    const { L, R } = render({ params: { ...BARE, ...PLAIN[machine] }, set: { machine }, notes: [[0.01, 57, 0.8, 1]] });
    let best = 0, at = 0;
    for (let c = -100; c <= 100; c += 2) { const m = tone(L, f * 2 ** (c / 1200), 0.1, 0.75); if (m > best) { best = m; at = c; } }
    assert.ok(Math.abs(at) <= (machine === "stack" ? 10 : 2), `${machine}: ${at} cents out`);
    const lvl = db(rms(L, 0.2, 0.7));
    if (process.env.LEVELS) console.log(machine, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(lvl > -20 && lvl < -9, `${machine}: ${lvl.toFixed(1)}dB`);
    assert.deepEqual(L, R, `${machine}: down the middle`);
  }
});

test("foundry: a high note does not alias, synced or not", () => {
  const f = hz(91);
  const cases = [["pulse", PLAIN.pulse], ["chip", PLAIN.chip], ["chip", { shape: 0.4, edge: 0.45, body: 0 }],
    ["chip", { shape: 0.8, edge: 0.6, body: 0 }], ["fm", { shape: 0.45, edge: 0.6, body: 0 }]];
  for (const [machine, p] of cases) {
    const { L } = render({ params: { ...BARE, ...p }, set: { machine }, notes: [[0.01, 91, 0.8, 1]] });
    let top = 0, worst = 0;
    for (let k = 1; k * f < 12000; k++) top = Math.max(top, tone(L, k * f, 0.1, 0.75));
    for (let g = 200; g < 12000; g += 23) {
      const k = g / f;
      if (Math.abs(k - Math.round(k)) * f < 30) continue;
      worst = Math.max(worst, tone(L, g, 0.1, 0.75));
    }
    assert.ok(db(worst / top) < -36, `${machine} ${JSON.stringify(p)}: ${db(worst / top).toFixed(1)}dB`);
  }
});

test("foundry: shape, edge and body each change every machine", () => {
  const prints = (machine, p) => {
    const { L } = render({ secs: 0.6, params: { ...BARE, ...p }, set: { machine }, notes: [[0.01, 45, 0.5, 1]] });
    const v = [];
    // A short window, so an inharmonic partial lands in some band.
    for (let g = 50; g < 8000; g += 20) v.push(tone(L, g, 0.06, 0.1));
    return v;
  };
  for (const machine of FOUNDRY_MACHINES) {
    const mid = { shape: 0.5, edge: 0.5, body: 0.5 }, ref = prints(machine, mid);
    const size = Math.sqrt(ref.reduce((s, x) => s + x * x, 0));
    for (const k of ["shape", "edge", "body"]) {
      const got = prints(machine, { ...mid, [k]: 0.95 });
      const d = Math.sqrt(got.reduce((s, x, i) => s + (x - ref[i]) ** 2, 0)) / size;
      assert.ok(d > 0.1, `${machine}: ${k} does nothing (${d.toFixed(3)})`);
    }
  }
});

test("foundry: blending a saw into a pulse keeps the fundamental", () => {
  for (const [machine, knob, from, to] of [["stack", "edge", 0, 0.5], ["chip", "shape", 0.4, 0.6]]) {
    const at = (v) => tone(render({ params: { ...BARE, ...PLAIN[machine], [knob]: v }, set: { machine } }).L, hz(45), 0.1, 0.55);
    assert.ok(at((from + to) / 2) > 0.8 * Math.min(at(from), at(to)), machine);
  }
});

test("foundry: the filter is a band, and the base moves both ends", () => {
  const at = (params) => {
    const { L } = render({ params: { ...BARE, ...PLAIN.chip, ...params }, set: { machine: "chip" }, notes: [[0.01, 33, 0.8, 1]] });
    return (hzs) => { const k = Math.round(hzs / hz(33)); return db(tone(L, k * hz(33), 0.2, 0.75) * k); };
  };
  const open = at({}), low = at({ base: 0.3, wid: 0.3 }), high = at({ base: 0.5, wid: 0.3 });
  // 20 * 2^3 = 160Hz to 1280Hz; then 640Hz to 5120Hz.
  assert.ok(open(480) - low(480) < 3, "passes the middle");
  assert.ok(open(55) - low(55) > 25, "cuts under the base");
  assert.ok(open(5000) - low(5000) > 35, "cuts over the width");
  assert.ok(open(2000) - high(2000) < 3 && open(160) - high(160) > 35, "the window slid up");
  const env = at({ wid: 0.3, wofs: 0.6, fdec: 0.05 }), shut = at({ wid: 0.3 });
  assert.ok(Math.abs(env(480) - shut(480)) < 1, "the envelope is over by then");
});

test("foundry: the amp holds, then decays; all the way up it stays", () => {
  const go = (p) => render({ params: { ...BARE, ...PLAIN.pulse, ...p }, set: { machine: "pulse" }, notes: [[0.01, 57, 1.5, 1]], secs: 1.4 }).L;
  const held = go({ hold: 0.8, decay: 0.2 });               // 600ms
  assert.ok(Math.abs(db(rms(held, 0.1, 0.2) / rms(held, 0.45, 0.55))) < 0.5, "level through the hold");
  assert.ok(db(rms(held, 0.9, 1.0) / rms(held, 0.1, 0.2)) < -40, "gone after the decay");
  const on = go({ hold: 0, decay: 1 });
  assert.ok(Math.abs(db(rms(on, 0.1, 0.2) / rms(on, 1.2, 1.3))) < 0.5, "decay at the top holds");
});

test("foundry: rate at zero is off, and past it the output is held samples", () => {
  const go = (rate) => render({ params: { ...BARE, ...PLAIN.fm, rate }, set: { machine: "fm" }, notes: [[0.01, 57, 0.6, 1]] }).L;
  const moves = (a) => { let n = 0; for (let i = 9600; i < 19200; i++) if (a[i] !== a[i - 1]) n++; return n / 9600; };
  assert.ok(moves(go(0)) > 0.99, "every sample is its own");
  assert.ok(Math.abs(moves(go(0.4)) - 0.125) < 0.01, `two octaves down from 24k (${moves(go(0.4))})`);
});

test("foundry: mono slides and returns, poly plays chords, a stop is silence", () => {
  const p = { ...BARE, ...PLAIN.fm, edge: 0 };
  const notes = [[0.01, 45, 1.0, 1], [0.35, 52, 0.3, 1]];
  const { L: m } = render({ params: p, set: { machine: "fm", glide: 0.03 }, notes, secs: 1.1 });
  assert.ok(Math.abs(cents(pitchOf(m, 0.15, 0.33), hz(45))) < 5, "the first note");
  assert.ok(Math.abs(cents(pitchOf(m, 0.48, 0.63), hz(52))) < 5, "slid to the second");
  assert.ok(Math.abs(cents(pitchOf(m, 0.8, 0.98), hz(45))) < 5, "and back to the one held");
  const chord = [[0.01, 57, 0.8, 1], [0.01, 64, 0.8, 1]];
  const poly = render({ params: p, set: { machine: "fm", mode: "poly" }, notes: chord }).L;
  assert.ok(tone(poly, hz(57), 0.1, 0.7) > 0.1 && tone(poly, hz(64), 0.1, 0.7) > 0.1, "both notes");
  const mono = render({ params: p, set: { machine: "fm", mode: "mono" }, notes: chord }).L;
  assert.ok(tone(mono, hz(57), 0.1, 0.7) < 0.01, "mono plays the last");
  const { L } = render({ secs: 1.5, params: { ...p, rel: 0.2 }, set: { machine: "fm" }, notes: [[0.01, 45, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(L, 0.3, 0.45) > 0.05, "sounding before the stop");
  assert.ok(L.subarray(Math.round(1.2 * SR)).every((x) => x === 0), "digital silence after");
});

test("foundry: nothing blows up at the ends of the knobs", () => {
  for (const machine of FOUNDRY_MACHINES) for (const v of [0, 1]) for (const note of [12, 108]) {
    const params = { shape: v, edge: v, body: v, decay: 1, dist: v, base: 0.4 * v, wid: 0.5, hpq: 1, lpq: 1, key: 1, bofs: v, wofs: 1 };
    const { L } = render({ secs: 0.4, params, set: { machine, mode: "poly" }, notes: [0, 1, 2, 3, 4, 5, 6].map((i) => [0.01 + i * 0.02, note + i, 0.3, 1]) });
    const pk = peak(L);
    assert.ok(L.every(Number.isFinite) && pk <= 1, `${machine} at ${v}, note ${note}: ${pk}`);
  }
});

test("foundry: every patch plays at a sane level, and every machine has one", () => {
  assert.deepEqual(new Set(FOUNDRY_TONE_NAMES.map((n) => foundryTone(n).fdymachine)), new Set(FOUNDRY_MACHINES));
  for (const name of FOUNDRY_TONE_NAMES) {
    const t = foundryTone(name);
    const params = { shape: t.harm, edge: t.timb, body: t.morph, decay: t.decay };
    for (const [k] of FOUNDRY_NUM_CTLS) params[k] = t[`fdy${k}`];
    const set = Object.fromEntries(FOUNDRY_SEL_CTLS.map(([k]) => [k, t[`fdy${k}`]]));
    const low = /bass|fm/.test(name) ? 36 : 57;
    const { L } = render({ secs: 1.6, params, set, notes: [[0.01, low, 1.4, 1]] });
    let lvl = -200;
    for (let s = 0; s < 1.4; s += 0.025) lvl = Math.max(lvl, db(rms(L, s, s + 0.05)));
    if (process.env.LEVELS) console.log(name, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(peak(L) < 1 && lvl > -24 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("foundry: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 126 });
  const { index: i } = B.addTrack(song, { engine: "foundry", name: "line" });
  assert.equal(song.tracks[i].engineKey, "dm:foundry");
  B.applyPreset(song, i, "robot vowel");
  assert.equal(song.tracks[i].params.fdymachine, "throat");
  B.applyPreset(song, i, "pulse bass");
  assert.equal(B.trackRole(song.tracks[i]), "bass");
  assert.throws(() => B.setParams(song, i, { fdybofs: 2 }), /fdybofs/);
  assert.throws(() => B.setParams(song, i, { fdymachine: "wah" }), /fdymachine/);
  assert.equal(B.describeEngine("dm:foundry").sliders.harm.label, "shape");
  B.addLfo(song, i, { target: "foundry_base", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "foundry.rate", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:foundry", "foundry_wid") && !canModulateKey("dm:oracle", "foundry_wid"));
  assert.ok(canModulateKey("dm:foundry", "harm") && canAutomateKey("dm:foundry", "foundry.wid") && !canAutomateKey("dm:oracle", "foundry.wid"));

  const out = B.newSong({ bpm: 126 });
  writeTracks(out, realize(readCode(`line: s("foundry*4").note("c3").knob("fdymachine", "chip").knob("fdybase", 0.3).knob("timb", 0.6)`)));
  const t = out.tracks.find((x) => x.engineKey === "dm:foundry");
  assert.equal(t.params.fdymachine, "chip");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("foundry"\)/);
  const back = B.newSong({ bpm: 126 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find((x) => x.engineKey === "dm:foundry");
  for (const k of ["fdymachine", "fdybase", "harm", "timb", "morph", "decay"]) assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  assert.match(sessionToCode(out).code, /s\("square"\)|sound\("square"\)/, "a chip exports as a square");
});
