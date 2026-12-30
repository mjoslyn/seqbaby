import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { SQUALL_DEFAULTS, SQUALL_HITS, SQUALL_NUM_CTLS, SQUALL_SEL_CTLS, SQUALL_SEL_KEYS, SQUALL_TONE_NAMES, squallTone } from "../public/js/engineData.js";
import { squallProcessorSource, squallSetting } from "../public/js/squall.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The squall, rendered outside a browser, as siege.test.js renders the siege:
// what squall.js claims about its pitch, bend, layers, voices and output.

const SR = 48000;
const Q = 128;
const { Cls, HIT_NAMES } = new Function(`
  globalThis.sampleRate = ${SR};
  globalThis.currentFrame = 0;
  globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
  ${squallProcessorSource()}
  return { Cls: globalThis.__P, HIT_NAMES };`)();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// One bare triangle, wide open, and the same with no oscillator at all.
const PLAIN = { cutoff: 1, env: 0, bend: 0.5, decay: 0.8, lev1: 0.8, hlev1: 0, reso: 0, drive: 0, slop: 0, vel: 1 };
const HIT = { ...PLAIN, lev1: 0, hlev1: 1 };

function render({ secs = 1, set = {}, params = {}, notes = [[0.01, 36, 0.25, 1]], events = [] } = {}) {
  const inst = new Cls();
  for (const [k, v] of Object.entries(set)) inst.onMessage({ type: "set", ...squallSetting(`squ${k}`, v) });
  notes.forEach(([when, midi, dur, vel, glide], i) =>
    inst.onMessage({ type: "note", when, id: i + 1, note: midi, freq: hz(midi), dur, vel: vel ?? 1, glide: glide ?? 0 }));
  const pending = events.slice().sort((a, b) => a[0] - b[0]);
  const P = {};
  for (const [k, v] of Object.entries({ ...PARAM_DEFAULTS, ...params })) P[k] = Float32Array.of(v);
  const n = Math.round(secs * SR);
  const L = new Float32Array(n);
  const outs = [[new Float32Array(Q)]];
  for (let b = 0; b * Q < n; b++) {
    while (pending.length && pending[0][0] * SR <= b * Q) inst.onMessage(pending.shift()[1]);
    globalThis.currentFrame = b * Q;
    inst.process([], outs, P);
    L.set(outs[0][0].subarray(0, Math.min(Q, n - b * Q)), b * Q);
  }
  return L;
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  let s = 0;
  const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
const peak = (a) => a.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
function tone(a, f, t0, t1) {
  const i0 = Math.round(t0 * SR), n = Math.round(t1 * SR) - i0;
  let c = 0, s = 0;
  for (let i = 0; i < n; i++) {
    const w = (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) * a[i0 + i], ph = 2 * Math.PI * f * i / SR;
    c += w * Math.cos(ph); s += w * Math.sin(ph);
  }
  return Math.sqrt(c * c + s * s) * 4 / n;
}
function pitchOf(a, t0, t1) {
  let first = -1, last = -1, n = 0;
  for (let i = Math.round(t0 * SR) + 1; i < Math.round(t1 * SR); i++) {
    if (a[i - 1] <= 0 && a[i] > 0) { if (first < 0) first = i; last = i; n++; }
  }
  return n > 1 ? (n - 1) * SR / (last - first) : 0;
}
const patchOf = (name) => {
  const t = squallTone(name);
  const params = { cutoff: t.harm, env: t.timb, bend: t.morph, decay: t.decay };
  for (const [k] of SQUALL_NUM_CTLS) params[k] = t[`squ${k}`];
  return { params, set: Object.fromEntries(SQUALL_SEL_KEYS.map(k => [k.slice(3), t[k]])) };
};

test("squall: the tables agree with the processor and the markup", () => {
  assert.deepEqual(HIT_NAMES, SQUALL_HITS);
  const desc = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d]));
  for (const [k, lo, hi, def] of SQUALL_NUM_CTLS) {
    assert.deepEqual([desc[k]?.minValue, desc[k]?.maxValue, desc[k]?.defaultValue], [lo, hi, def], k);
  }
  assert.deepEqual(["cutoff", "env", "bend", "decay"].map(k => PARAM_DEFAULTS[k]), [0.5, 0.5, 0.5, 0.4]);
  for (const name of SQUALL_TONE_NAMES) {
    const t = squallTone(name);
    assert.deepEqual(Object.keys(t).sort(), [...Object.keys(SQUALL_DEFAULTS), "harm", "timb", "morph", "decay"].sort(), name);
    for (const [k, lo, hi] of SQUALL_NUM_CTLS) assert.ok(t[`squ${k}`] >= lo && t[`squ${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of SQUALL_SEL_CTLS) assert.ok(values.includes(t[`squ${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const SQUALL_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of SQUALL_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-squ${k}" type="range" min="([-\\d.]+)" max="([-\\d.]+)" step="[\\d.]+" value="([-\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], k);
  }
  for (const [k, def, values] of SQUALL_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-squ${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.deepEqual([...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]), values, k);
    assert.equal(m[1].match(/value="([^"]*)" selected/)?.[1], def, k);
  }
});

test("squall: every wave lands on the note, and tune moves it", () => {
  for (const wave1 of ["tri", "saw", "sawtri", "pulse"]) {
    const L = render({ set: { wave1 }, params: { ...PLAIN, decay: 1 }, notes: [[0, 48, 0.2, 1]] });
    assert.ok(Math.abs(pitchOf(L, 0.1, 0.6) / hz(48) - 1) < 0.01, `${wave1}: ${pitchOf(L, 0.1, 0.6)}`);
  }
  const up = render({ params: { ...PLAIN, tune: 12 } });
  assert.ok(Math.abs(pitchOf(up, 0.1, 0.4) / hz(48) - 1) < 0.01);
});

test("squall: the bend falls above the middle, rises below it, and lands", () => {
  const at = (bend, t0, t1) => pitchOf(render({ params: { ...PLAIN, bend, bdec: 0.6 }, notes: [[0.01, 48, 0.2, 1]] }), t0, t1);
  const f = hz(48);
  assert.ok(Math.abs(at(0.5, 0.012, 0.06) / f - 1) < 0.03, "the middle bends");
  assert.ok(at(0.85, 0.012, 0.05) > 1.4 * f, "right of the middle does not start above");
  assert.ok(at(0.15, 0.012, 0.06) < 0.8 * f, "left of the middle does not start below");
  assert.ok(Math.abs(at(0.85, 0.4, 0.8) / f - 1) < 0.02);
  assert.ok(Math.abs(at(0.15, 0.4, 0.8) / f - 1) < 0.02);
});

test("squall: each layer can be shorter than the hit", () => {
  const long = db(rms(render({ params: PLAIN }), 0.3, 0.4));
  const short = db(rms(render({ params: { ...PLAIN, tdec: 0.3 } }), 0.3, 0.4));
  assert.ok(long - short > 30, `oscillators only ${long - short}dB down`);
  const hl = db(rms(render({ set: { hit1: "noise" }, params: HIT }), 0.3, 0.4));
  const hs = db(rms(render({ set: { hit1: "noise" }, params: { ...HIT, hdec: 0.3 } }), 0.3, 0.4));
  assert.ok(hl - hs > 30, `hits only ${hl - hs}dB down`);
});

test("squall: every digital hit sounds, and off is silent", () => {
  for (const hit1 of SQUALL_HITS) {
    const lvl = db(rms(render({ set: { hit1 }, params: HIT }), 0.01, 0.06));
    if (hit1 === "off") assert.ok(lvl < -100); else assert.ok(lvl > -35, `${hit1}: ${lvl.toFixed(1)}dB`);
  }
});

test("squall: the filters take the ends off", () => {
  const n = { set: { hit1: "noise" } };
  const open = render({ ...n, params: HIT }), dark = render({ ...n, params: { ...HIT, cutoff: 0.4 } }), thin = render({ ...n, params: { ...HIT, hp: 0.8 } });
  const band = (a, f) => { let s = 0; for (let i = 0; i < 12; i++) s += tone(a, f * (1 + i * 0.03), 0.02, 0.3) ** 2; return db(Math.sqrt(s)); };
  assert.ok(band(open, 6000) - band(dark, 6000) > 40, "the lowpass");
  assert.ok(band(open, 150) - band(thin, 150) > 30, "the highpass");
});

test("squall: a trigger ignores the step's length and a gate holds it", () => {
  const p = { ...PLAIN, decay: 0.3 };
  const a = render({ params: p, notes: [[0.01, 36, 0.02, 1]] }), b = render({ params: p, notes: [[0.01, 36, 0.8, 1]] });
  assert.deepEqual(a, b);
  const held = render({ set: { gate: "gate" }, params: p, notes: [[0.01, 36, 0.6, 1]] });
  assert.ok(Math.abs(db(rms(held, 0.4, 0.55) / rms(held, 0.1, 0.25))) < 1, "the gate did not hold");
  assert.ok(db(rms(held, 0.9, 1)) < -50, "the gate did not let go");
});

test("squall: mono cuts the last hit, poly lets it ring and plays chords", () => {
  const notes = [[0.01, 48, 0.2, 1], [0.2, 55, 0.2, 1]];
  const low = (voice) => db(tone(render({ set: { voice }, params: PLAIN, notes }), hz(48), 0.25, 0.6));
  assert.ok(low("poly") - low("mono") > 25, `${low("poly")} / ${low("mono")}`);
  const chord = render({ set: { voice: "poly" }, params: { ...PLAIN, lev1: 0.3 }, notes: [48, 52, 55].map(n => [0.01, n, 0.2, 1]) });
  for (const n of [48, 52, 55]) assert.ok(db(tone(chord, hz(n), 0.1, 0.6)) > -35, `no ${n} in the chord`);
});

test("squall: a retrigger does not click", () => {
  const L = render({ params: PLAIN, notes: [[0.01, 36, 0.2, 1], [0.213, 36, 0.2, 1]] });
  const step = (t0, t1) => { let m = 0; for (let i = Math.round(t0 * SR); i < t1 * SR; i++) m = Math.max(m, Math.abs(L[i] - L[i - 1])); return m; };
  assert.ok(step(0.205, 0.23) < 0.05, `a step of ${step(0.205, 0.23)}`);
});

test("squall: velocity is level and tone, and vel 0 ignores it", () => {
  const at = (vel, amount) => db(rms(render({ params: { ...PLAIN, vel: amount }, notes: [[0.01, 48, 0.2, vel]] }), 0.05, 0.2));
  assert.ok(at(1, 1) - at(0.3, 1) > 8);
  assert.ok(Math.abs(at(1, 0) - at(0.3, 0)) < 0.1);
});

test("squall: a stop lets go, and a finished hit is digital silence", () => {
  const stopped = render({ params: { ...PLAIN, decay: 1 }, events: [[0.3, { type: "off", when: 0.3 }]] });
  assert.ok(db(rms(stopped, 0.2, 0.3)) > -25);
  for (let i = Math.round(0.9 * SR); i < stopped.length; i++) assert.equal(stopped[i], 0);
});

test("squall: every knob at its ends stays finite and under full scale", () => {
  const loud = { ...PLAIN, lev2: 1, sub: 1, hlev1: 1, hlev2: 1, reso: 1, feed: 1 };
  const set = { wave1: "saw", wave2: "pulse", sync: "on", hit1: "noise", hit2: "zap", voice: "poly", gate: "gate" };
  const notes = [24, 48, 60, 72, 84, 96, 108].map((n, i) => [0.01 + i * 0.01, n, 0.2, 1]);
  const ends = [...["cutoff", "env", "bend", "decay"].map(k => [k, 0, 1]), ...SQUALL_NUM_CTLS];
  for (const [k, lo, hi] of ends) for (const v of [lo, hi]) {
    const L = render({ secs: 0.25, set, params: { ...loud, [k]: v }, notes });
    assert.ok(L.every(Number.isFinite), `${k} ${v}: not finite`);
    assert.ok(peak(L) < 1, `${k} ${v}: peak ${peak(L)}`);
  }
});

test("squall: every patch plays at a sane level and under full scale", () => {
  for (const name of SQUALL_TONE_NAMES) {
    const L = render({ ...patchOf(name) });
    assert.ok(L.every(Number.isFinite), name);
    assert.ok(peak(L) < 1 && db(peak(L)) > -14, `${name}: peak ${db(peak(L)).toFixed(1)}dB`);
  }
});

test("squall: the song builder and Strudel know it, and its preset gives its role", () => {
  const song = B.newSong({ bpm: 110 });
  const roles = { "round kick": "kick", "crack snare": "snare", "shut hat": "hat", "open hat": "cymbal", "synth tom": "perc", "rubber bass": "bass", "thunder stab": "keys" };
  for (const [preset, role] of Object.entries(roles)) {
    const { index } = B.addTrack(song, { engine: "squall", name: "x" });
    B.applyPreset(song, index, preset);
    assert.equal(B.trackRole(song.tracks[index]), role, preset);
  }
  assert.equal(song.tracks[0].engineKey, "dm:squall");
  assert.throws(() => B.setParams(song, 0, { squhit1: "cannon" }), /squhit1/);
  assert.throws(() => B.setParams(song, 0, { squtune2: 40 }), /squtune2/);
  B.addLfo(song, 0, { target: "squall_feed", shape: "sine", amount: 0.2 });
  B.setAutomation(song, 0, { target: "squall.tune2", values: [0, 0.5, 1, 0.5] });

  const out = B.newSong({ bpm: 110 });
  writeTracks(out, realize(readCode(`hat: s("squall*4").knob("squhit1", "metal").knob("squhp", 0.8)`)));
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("squall"\)/);
  const back = B.newSong({ bpm: 110 });
  writeTracks(back, realize(readCode(code)));
  const t = back.tracks.find(x => x.engineKey === "dm:squall");
  assert.equal(t?.params.squhit1, "metal");
  assert.equal(t?.params.squhp, 0.8);
  assert.doesNotThrow(() => sessionToCode(song, { native: false }));
});
