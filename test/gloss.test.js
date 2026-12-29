import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  GLOSS_DEFAULTS, GLOSS_NUM_CTLS, GLOSS_SEL_CTLS, GLOSS_TONE_NAMES, glossTone,
} from "../public/js/engineData.js";
import { glossProcessorSource } from "../public/js/gloss.js";
import { canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The gloss, rendered outside a browser, as cartridge.test.js renders the
// cartridge. What is pinned is what gloss.js claims: every source is at the
// note; the swarm spreads and the width is mono-safe; the bend lands in tune;
// the stutter is in time, climbs, and leaves a short step alone; the vowels
// differ; the squash evens the bands and the dynamics without getting louder;
// mono slides and returns; a stop is silence; every patch sits at a sane
// level; the markup, the builder and Strudel know it.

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
  return new Function(`${prelude}${glossProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// The plastic alone with nothing bending it: a sine, held, dry, unsquashed.
const BARE = {
  osc1: 0, osc2: 0.6, osc3: 0, osc4: 0, index: 0, squash: 0, swarm: 0, bright: 1, fenv: 0,
  spark: 0, width: 0, sus: 1, rel: 0,
};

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
test("gloss: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of GLOSS_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.swarm, PARAM_DEFAULTS.bright, PARAM_DEFAULTS.squash, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  assert.deepEqual([PARAM_DEFAULTS.osc1, PARAM_DEFAULTS.osc2, PARAM_DEFAULTS.osc3, PARAM_DEFAULTS.osc4], [D.osc1, D.osc2, D.osc3, D.osc4]);
  for (const k of Object.keys(GLOSS_DEFAULTS)) assert.equal(D[k], GLOSS_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of GLOSS_TONE_NAMES) {
    const t = glossTone(name);
    for (const k of Object.keys(GLOSS_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of GLOSS_NUM_CTLS) assert.ok(t[`gls${k}`] >= lo && t[`gls${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of GLOSS_SEL_CTLS) assert.ok(values.includes(t[`gls${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const GLOSS_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of GLOSS_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-gls${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of GLOSS_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-gls${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-gloss__tone"'), "the patch dropdown");
  assert.ok(src.includes("${GLOSS_PANEL}"), "the panel is in the track template");
});

test("gloss: every source is at the note", () => {
  const f = hz(57), at = (p) => render({ params: { ...BARE, osc2: 0, ...p }, notes: [[0.01, 57, 0.6, 1]] }).L;
  const plastic = at({ osc2: 0.6 }), saw = at({ osc1: 0.6 }), low = at({ osc3: 0.6 });
  assert.ok(Math.abs(cents(pitchOf(plastic, 0.1, 0.55), f)) < 3, "the plastic");
  assert.ok(tone(plastic, 2 * f, 0.1, 0.55) < 0.01 * tone(plastic, f, 0.1, 0.55), "a sine until it is bent");
  assert.ok(tone(saw, f, 0.1, 0.55) > 1.5 * tone(saw, 2 * f, 0.1, 0.55) && tone(saw, 3 * f, 0.1, 0.55) > 0.1 * tone(saw, f, 0.1, 0.55), "the saws");
  assert.ok(Math.abs(cents(pitchOf(low, 0.1, 0.55), f / 2)) < 3, "the sub, an octave down");
  const rubber = at({ osc2: 0.6, index: 0.6, snap: 0, ratio: 0.3 });
  assert.ok(tone(rubber, 3 * f, 0.05, 0.4) > 0.05 * tone(rubber, f, 0.05, 0.4), "the bend makes harmonics");
  const pop = at({ osc2: 0.6, index: 0.6, snap: 1, ratio: 0.3 });
  assert.ok(tone(pop, 3 * f, 0.3, 0.55) < 0.05 * tone(pop, f, 0.3, 0.55), "and a high snap lets go of them");
});

test("gloss: the swarm spreads; the width is mono-safe", () => {
  const saws = { ...BARE, osc1: 0.8, osc2: 0 };
  const beat = (swarm) => {
    const { L } = render({ params: { ...saws, swarm }, notes: [[0.01, 57, 1.5, 1]], secs: 1.6 });
    let lo = 1, hi = 0;
    for (let t = 0.2; t < 1.4; t += 0.05) { const r = rms(L, t, t + 0.05); lo = Math.min(lo, r); hi = Math.max(hi, r); }
    return hi / lo;
  };
  assert.ok(beat(0) < 1.05 && beat(0.7) > 1.2, "one solid saw, then a swarm that moves");
  seed = 7; const wide = render({ params: { ...saws, swarm: 0.6, width: 1 } });
  seed = 7; const mono = render({ params: { ...saws, swarm: 0.6 } }).L;
  let side = 0, err = 0;
  for (let i = Math.round(0.2 * SR); i < Math.round(0.5 * SR); i++) {
    side = Math.max(side, Math.abs(wide.L[i] - wide.R[i]));
    err = Math.max(err, Math.abs((wide.L[i] + wide.R[i]) / 2 - mono[i]));
  }
  assert.ok(side > 0.02, "wide");
  assert.ok(err < 0.02, `its sum is the mono signal, but for the clipper (${err})`);
});

test("gloss: the bend lands on the note, from above and from below", () => {
  for (const [bend, dir] of [[0.6, 1], [-0.6, -1]]) {
    const { L } = render({ params: { ...BARE, bend, bendt: 0.7 }, notes: [[0.01, 69, 0.8, 1]] });
    assert.ok(dir * cents(pitchOf(L, 0.012, 0.04), hz(69)) > 600, `bend ${bend} starts away from it`);
    assert.ok(Math.abs(cents(pitchOf(L, 0.4, 0.75), hz(69))) < 3, `bend ${bend} lands`);
  }
});

test("gloss: the stutter is in time, climbs, and leaves a short step alone", () => {
  // 1/16 at 120bpm is 125ms: open for two thirds, shut for the rest.
  const set = { stut: "1/16", bpm: 120 };
  const { L } = render({ params: { ...BARE, climb: 0.5 }, set, notes: [[0.01, 69, 0.5, 1]], secs: 0.8 });
  for (let r = 0; r < 4; r++) {
    const t = 0.01 + r * 0.125;
    assert.ok(rms(L, t + 0.02, t + 0.07) > 20 * rms(L, t + 0.105, t + 0.122), `repeat ${r} is cut off`);
    assert.ok(Math.abs(cents(pitchOf(L, t + 0.015, t + 0.075), hz(69 + 2 * r))) < 25, `repeat ${r} is ${2 * r} semitones up`);
  }
  assert.ok(rms(L, 0.6, 0.8) < 1e-3, "it stops with the note");
  const fast = render({ params: BARE, set: { stut: "1/16", bpm: 240 }, notes: [[0.01, 69, 0.5, 1]] }).L;
  assert.ok(rms(fast, 0.058, 0.07) < rms(fast, 0.02, 0.04) / 5, "twice the tempo, twice as fast");
  const plain = render({ params: BARE, notes: [[0.01, 69, 0.08, 1]] }).L;
  const short = render({ params: BARE, set, notes: [[0.01, 69, 0.08, 1]] }).L;
  assert.ok(plain.every((x, i) => Math.abs(x - short[i]) < 1e-6), "a short step is untouched");
});

test("gloss: the vowels are different mouths", () => {
  const band = (a, lo, hi) => { let s = 0; for (let g = lo; g < hi; g += 55) s += tone(a, g, 0.2, 0.55) ** 2; return s; };
  const say = (vowel) => render({ params: { ...BARE, osc1: 0.8, osc2: 0, talk: 1, vowel } }).L;
  const ah = say(0), ee = say(0.5), oo = say(1);
  assert.ok(band(ah, 700, 1100) > 5 * band(ee, 700, 1100), "ah has a throat that ee has not");
  assert.ok(band(ee, 2300, 3300) > 5 * band(oo, 2300, 3300), "ee is bright where oo is dark");
  for (const a of [ah, ee, oo]) assert.ok(db(rms(a, 0.2, 0.5)) > -34 && peak(a) < 1);
});

test("gloss: the squash evens things out and does not get louder", () => {
  const p = { ...BARE, osc1: 0.8, osc2: 0.3, osc3: 0.3, bright: 0.6 };
  const play = (squash, vel) => render({ params: { ...p, squash }, notes: [[0.01, 57, 0.6, vel]] }).L;
  const range = (sq) => db(rms(play(sq, 1), 0.2, 0.5) / rms(play(sq, 0.1), 0.2, 0.5));
  assert.ok(range(0.9) < range(0) - 3, `a soft note comes up: ${range(0).toFixed(1)}dB apart, then ${range(0.9).toFixed(1)}`);
  const open = db(rms(play(0, 1), 0.2, 0.5));
  for (const sq of [0.3, 0.6, 1]) {
    const d = db(rms(play(sq, 1), 0.2, 0.5)) - open;
    assert.ok(Math.abs(d) < 5, `squash ${sq}: ${d.toFixed(1)}dB against open`);
  }
  const crest = (a) => peak(a.subarray(Math.round(0.2 * SR), Math.round(0.5 * SR))) / rms(a, 0.2, 0.5);
  const [c1, c0] = [crest(play(1, 1)), crest(play(0, 1))];
  assert.ok(c1 < 0.85 * c0, `it is denser: ${c1.toFixed(2)} against ${c0.toFixed(2)}`);
});

test("gloss: mono slides and returns; a stop is silence", () => {
  const notes = [[0.01, 57, 1.0, 1], [0.35, 64, 0.3, 1]];
  const { L: m } = render({ params: BARE, set: { mode: "mono", glide: 0.03 }, notes, secs: 1.1 });
  assert.ok(Math.abs(cents(pitchOf(m, 0.15, 0.33), hz(57))) < 5, "the first note");
  assert.ok(Math.abs(cents(pitchOf(m, 0.48, 0.63), hz(64))) < 5, "slid to the second");
  assert.ok(Math.abs(cents(pitchOf(m, 0.8, 0.98), hz(57))) < 5, "and back to the one held");
  const { L } = render({ secs: 1.5, params: { ...BARE, squash: 1, rel: 0.2 }, notes: [[0.01, 45, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(L, 0.3, 0.45) > 0.03, "sounding before the stop");
  assert.ok(L.subarray(Math.round(1.2 * SR)).every((x) => x === 0), "digital silence after");
});

test("gloss: every patch plays at a sane level", () => {
  for (const name of GLOSS_TONE_NAMES) {
    const t = glossTone(name);
    const params = { swarm: t.harm, bright: t.timb, squash: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, osc3: t.osc3, osc4: t.osc4 };
    for (const [k] of GLOSS_NUM_CTLS) params[k] = t[`gls${k}`];
    const set = Object.fromEntries(GLOSS_SEL_CTLS.map(([k]) => [k, t[`gls${k}`]]));
    const low = /808|bass/.test(name) ? 36 : 60;
    const { L, R } = render({ secs: 1.2, params, set, notes: [[0.01, low, 0.8, 1], [0.01, low + 7, 0.8, 1]] });
    assert.ok(peak(L) < 1 && peak(R) < 1, `${name}: over full scale`);
    assert.ok(Number.isFinite(rms(L, 0, 1.2)), `${name}: not finite`);
    // The loudest 50ms: a pop is over long before a pad arrives.
    let lvl = -200;
    for (let s = 0; s < 1; s += 0.025) lvl = Math.max(lvl, db(rms(L, s, s + 0.05)));
    if (process.env.LEVELS) console.log(name, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(lvl > -24 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("gloss: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 140 });
  const { index: i } = B.addTrack(song, { engine: "gloss", name: "lead" });
  assert.equal(song.tracks[i].engineKey, "dm:gloss");
  B.applyPreset(song, i, "chop shop");
  assert.equal(song.tracks[i].params.glsstut, "1/32");
  B.setParams(song, i, { glsbend: -0.5, glsstack: "fifth", osc3: 0.5 });
  assert.throws(() => B.setParams(song, i, { glsbend: 2 }), /glsbend/);
  assert.throws(() => B.setParams(song, i, { glsstack: "wah" }), /glsstack/);
  const d = B.describeEngine("dm:gloss");
  assert.equal(d.sliders.harm.label, "swarm");
  assert.ok(d.presets.some((p) => p.name === "blown 808"));
  B.addLfo(song, i, { target: "gloss_vowel", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "gloss.crush", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:gloss", "gloss_bend") && !canModulateKey("dm:oracle", "gloss_bend"));

  const read = readCode(`lead: s("gloss*4").note("c5").knob("glsbend", -0.3).knob("glsstut", "1/32").knob("osc3", 0.6)`);
  const out = B.newSong({ bpm: 140 });
  writeTracks(out, realize(read));
  const t = out.tracks.find((x) => x.engineKey === "dm:gloss");
  assert.ok(t, "no gloss track from code");
  assert.equal(t.params.glsbend, -0.3);
  assert.equal(t.params.glsstut, "1/32");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("gloss"\)/);
  const back = B.newSong({ bpm: 140 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find((x) => x.engineKey === "dm:gloss");
  assert.ok(again, "the written code lost the gloss");
  for (const k of ["glsbend", "glsstut", "osc3", "harm", "timb", "morph", "decay"]) {
    assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  }
  assert.match(sessionToCode(out).code, /s\("supersaw"\)|sound\("supersaw"\)/, "the portable form is a supersaw");
});
