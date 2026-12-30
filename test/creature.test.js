import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  CREATURE_DEFAULTS, CREATURE_NUM_CTLS, CREATURE_SEL_CTLS, CREATURE_TONE_NAMES, creatureTone,
} from "../public/js/engineData.js";
import { creatureProcessorSource } from "../public/js/creature.js";
import { canModulateKey } from "../public/js/constants.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode, writeTracks } from "../public/js/strudel.js";

// The creature, rendered outside a browser, as gloss.test.js renders the gloss.
// What is pinned is what creature.js claims: one creature is at the note; the
// flock slider gathers and scatters; a gather comes in over time; the clocks
// fall into step, and into the song's; count is density and not volume; one
// flock flies between notes; the width is mono-safe; a stop is silence; every
// patch sits at a sane level; the markup, the builder and Strudel know it.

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
  return new Function(`${prelude}${creatureProcessorSource()}\n return globalThis.__P;`)();
}
const Cls = processorClass();
const PARAM_DEFAULTS = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d.defaultValue]));
// Long pings, dead on the note, nothing moving.
const BARE = {
  osc1: 0.6, osc2: 0, osc3: 0, osc4: 0, count: 0, flock: 1, chatter: 0.5, decay: 0.9,
  wander: 0, gather: 0, arrive: 0, soft: 0, depth: 0, tone: 1, width: 0, rel: 0.2,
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
test("creature: the tables agree with the processor and the markup", () => {
  const names = Cls.parameterDescriptors.map(d => d.name);
  for (const [k, , , def] of CREATURE_NUM_CTLS) {
    assert.ok(names.includes(k), `${k} is not a processor parameter`);
    assert.equal(PARAM_DEFAULTS[k], def, `${k}: the panel default and the processor default differ`);
  }
  const D = defaultTrackParams();
  assert.deepEqual([PARAM_DEFAULTS.count, PARAM_DEFAULTS.flock, PARAM_DEFAULTS.chatter, PARAM_DEFAULTS.decay], [D.harm, D.timb, D.morph, D.decay]);
  assert.deepEqual([PARAM_DEFAULTS.osc1, PARAM_DEFAULTS.osc2, PARAM_DEFAULTS.osc3, PARAM_DEFAULTS.osc4], [D.osc1, D.osc2, D.osc3, D.osc4]);
  for (const k of Object.keys(CREATURE_DEFAULTS)) assert.equal(D[k], CREATURE_DEFAULTS[k], `${k}: the track default differs`);
  for (const name of CREATURE_TONE_NAMES) {
    const t = creatureTone(name);
    for (const k of Object.keys(CREATURE_DEFAULTS)) assert.ok(k in t, `${name}: ${k} missing`);
    for (const k of ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"]) assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    for (const [k, lo, hi] of CREATURE_NUM_CTLS) assert.ok(t[`cre${k}`] >= lo && t[`cre${k}`] <= hi, `${name}: ${k}`);
    for (const [k, , values] of CREATURE_SEL_CTLS) assert.ok(values.includes(t[`cre${k}`]), `${name}: ${k}`);
  }
  const src = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const panel = src.match(/const CREATURE_PANEL = `([\s\S]*?)`;/)[1];
  for (const [k, lo, hi, def] of CREATURE_NUM_CTLS) {
    const m = panel.match(new RegExp(`class="p-cre${k}" type="range" min="(-?[\\d.]+)" max="(-?[\\d.]+)" step="[\\d.]+" value="(-?[\\d.]+)"`));
    assert.ok(m, `no knob for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], `${k}: markup range or default differs`);
  }
  for (const [k, def, values] of CREATURE_SEL_CTLS) {
    const m = panel.match(new RegExp(`<select class="p-cre${k}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(m, `no select for ${k}`);
    const opts = [...m[1].matchAll(/value="([^"]*)"/g)].map(x => x[1]);
    assert.deepEqual(opts, values, `${k}: the options differ from the table`);
    assert.ok(opts.includes(def));
  }
  assert.ok(panel.includes('class="sq-creature__tone"'), "the patch dropdown");
  assert.ok(src.includes("${CREATURE_PANEL}"), "the panel is in the track template");
});

/** How much of a's power between 80Hz and 6kHz is within st semitones of f. */
function near(a, f, st, t0, t1) {
  let on = 0, all = 0;
  for (let m = 28; m < 108; m += 0.25) {
    const g = hz(m), p = tone(a, g, t0, t1) ** 2;
    all += p;
    if (Math.abs(12 * Math.log2(g / f)) <= st) on += p;
  }
  return on / all;
}

test("creature: one creature is at the note, whatever it is", () => {
  const f = hz(69), at = (p) => render({ params: { ...BARE, osc1: 0, ...p }, notes: [[0.01, 69, 0.6, 1]] }).L;
  assert.ok(Math.abs(cents(pitchOf(at({ osc1: 0.6 }), 0.2, 0.55), f)) < 12, "a ping");
  const chirp = at({ osc2: 0.6, chirp: 0.5, chatter: 0, decay: 0.8 });
  assert.ok(cents(pitchOf(chirp, 0.011, 0.03), f) > 500, "a chirp starts above it");
  assert.ok(Math.abs(cents(pitchOf(chirp, 0.45, 0.6), f)) < 8, "and lands");
  const wing = at({ osc3: 0.6 });
  assert.ok(tone(wing, f, 0.1, 0.55) > tone(wing, 2 * f, 0.1, 0.55) && tone(wing, 2 * f, 0.1, 0.55) > 0.05 * tone(wing, f, 0.1, 0.55), "a wing buzzes on it");
  const drop = near(at({ osc4: 0.6, chatter: 0.8 }), f, 4, 0.05, 0.6);
  assert.ok(drop > 0.5, `a drop is noise round it (${drop.toFixed(2)})`);
});

test("creature: the flock slider scatters and gathers", () => {
  const p = { ...BARE, count: 0.9, chatter: 0.6 };
  const on = (flock) => { seed = 11; return near(render({ params: { ...p, flock } }).L, hz(45 + 24), 1, 0.05, 0.6); };
  const at = (flock) => { seed = 11; return near(render({ params: { ...p, flock }, notes: [[0.01, 69, 0.6, 1]] }).L, hz(69), 1, 0.05, 0.6); };
  assert.ok(on(1) < 0.1, "the measure tells one note from another");
  assert.ok(at(1) > 0.8, `gathered: ${at(1).toFixed(2)}`);
  assert.ok(at(0) < 0.35, `scattered: ${at(0).toFixed(2)}`);
});

test("creature: a gather starts as a cloud and ends as the note", () => {
  const { L } = render({ params: { ...BARE, count: 0.9, chatter: 0.8, decay: 0.45, gather: 0.7 }, notes: [[0.01, 69, 1.8, 1]], secs: 2 });
  const early = near(L, hz(69), 1, 0.02, 0.15), late = near(L, hz(69), 1, 1.4, 1.75);
  assert.ok(early < 0.3 && late > 0.55, `${early.toFixed(2)} then ${late.toFixed(2)}`);
});

test("creature: the clocks fall into step, and into the song's", () => {
  // Short ticks spread over a second at first; how peaky is each stretch?
  const p = { ...BARE, count: 0.8, decay: 0.15, chatter: 0.5, arrive: 0.5 };
  const lumpy = (sync) => {
    seed = 5;
    const { L } = render({ params: { ...p, sync }, notes: [[0.01, 81, 3.9, 1]], secs: 4 });
    const e = [];
    for (let t = 2.5; t < 3.8; t += 0.01) e.push(rms(L, t, t + 0.01) ** 2);
    const m = e.reduce((a, b) => a + b, 0) / e.length;
    return Math.max(...e) / m;
  };
  const apart = lumpy(0), together = lumpy(1);
  assert.ok(together > 2 * apart, `${apart.toFixed(1)} apart, ${together.toFixed(1)} together`);
  // On the song's clock: 1/8 at 120bpm is 250ms.
  const { L } = render({ params: { ...p, sync: 1, arrive: 0 }, set: { time: "1/8", bpm: 120 }, notes: [[0.01, 81, 1.9, 1]], secs: 2 });
  for (let k = 0; k < 7; k++) {
    const t = 0.01 + k * 0.25;
    assert.ok(rms(L, t, t + 0.015) > 10 * rms(L, t + 0.1, t + 0.24), `call ${k} is on the grid`);
  }
});

test("creature: the count is density, not volume; panic breaks the flock up", () => {
  const lvl = (count) => { seed = 3; return db(rms(render({ params: { ...BARE, count, flock: 0.6 }, notes: [[0.01, 69, 0.9, 1]] }).L, 0.1, 0.9)); };
  const one = lvl(0), all = lvl(1);
  assert.ok(Math.abs(all - one) < 6, `one ${one.toFixed(1)}dB, all ${all.toFixed(1)}dB`);
  const p = { ...BARE, count: 0.8, chatter: 0.7, decay: 0.5, gather: 0.6 };
  const calm = (panic) => { seed = 9; return near(render({ params: { ...p, panic }, notes: [[0.01, 69, 1.9, 1]], secs: 2 }).L, hz(69), 1, 1, 1.9); };
  assert.ok(calm(1) < calm(0) - 0.2, `${calm(0).toFixed(2)} calm, ${calm(1).toFixed(2)} startled`);
});

test("creature: one flock flies between notes and back; a chord is a flock each", () => {
  const notes = [[0.01, 57, 2.4, 1], [0.8, 69, 0.8, 1]];
  const p = { ...BARE, count: 0.6, chatter: 0.8, decay: 0.5, gather: 0.35 };
  const m = render({ params: p, set: { mode: "mono" }, notes, secs: 2.5 }).L;
  for (const [here, gone, t0, t1, what] of [[57, 69, 0.3, 0.75, "on the first"], [69, 57, 1.2, 1.55, "flown to the second"], [57, 69, 2.0, 2.35, "and home to the one held"]]) {
    const a = near(m, hz(here), 2, t0, t1), b = near(m, hz(gone), 2, t0, t1);
    assert.ok(a > 0.5 && b < 0.1, `${what}: ${a.toFixed(2)} there, ${b.toFixed(2)} on the other`);
  }
  const c = render({ params: p, notes, secs: 2.5 }).L;
  const [lo, hi] = [near(c, hz(57), 2, 1.2, 1.55), near(c, hz(69), 2, 1.2, 1.55)];
  assert.ok(lo > 0.15 && hi > 0.15, `poly holds both: ${lo.toFixed(2)} and ${hi.toFixed(2)}`);
});

test("creature: the width is mono-safe; a stop is silence", () => {
  const p = { ...BARE, count: 0.7, flock: 0.5 };
  seed = 7; const wide = render({ params: { ...p, width: 1 } });
  seed = 7; const mono = render({ params: p }).L;
  let side = 0, err = 0;
  for (let i = Math.round(0.05 * SR); i < Math.round(0.5 * SR); i++) {
    side = Math.max(side, Math.abs(wide.L[i] - wide.R[i]));
    err = Math.max(err, Math.abs((wide.L[i] + wide.R[i]) / 2 - mono[i]));
  }
  assert.ok(side > 0.02, "wide");
  assert.ok(err < 0.01, `its sum is the mono signal (${err})`);
  const { L } = render({ secs: 1.5, params: { ...p, rel: 0.2 }, notes: [[0.01, 69, 5, 1]], events: [[0.5, { type: "off", when: 0.5 }]] });
  assert.ok(rms(L, 0.3, 0.45) > 0.005, "sounding before the stop");
  assert.ok(L.subarray(Math.round(1.2 * SR)).every((x) => x === 0), "digital silence after");
});

test("creature: every patch plays at a sane level", () => {
  for (const name of CREATURE_TONE_NAMES) {
    const t = creatureTone(name);
    const params = { count: t.harm, flock: t.timb, chatter: t.morph, decay: t.decay, osc1: t.osc1, osc2: t.osc2, osc3: t.osc3, osc4: t.osc4 };
    for (const [k] of CREATURE_NUM_CTLS) params[k] = t[`cre${k}`];
    const set = Object.fromEntries(CREATURE_SEL_CTLS.map(([k]) => [k, t[`cre${k}`]]));
    const low = /hum/.test(name) ? 40 : 72;
    const { L, R } = render({ secs: 1.2, params, set, notes: [[0.01, low, 0.8, 1], [0.01, low + 7, 0.8, 1]] });
    assert.ok(peak(L) < 1 && peak(R) < 1, `${name}: over full scale`);
    assert.ok(Number.isFinite(rms(L, 0, 1.2)), `${name}: not finite`);
    // The loudest 50ms: a tick is over long before a cloud arrives.
    let lvl = -200;
    for (let s = 0; s < 1; s += 0.025) lvl = Math.max(lvl, db(rms(L, s, s + 0.05)));
    if (process.env.LEVELS) console.log(name, lvl.toFixed(1), db(peak(L)).toFixed(1));
    assert.ok(lvl > -24 && lvl < -6, `${name}: ${lvl.toFixed(1)}dBFS`);
  }
});

test("creature: the song builder, the mod gates and Strudel know it", () => {
  const song = B.newSong({ bpm: 140 });
  const { index: i } = B.addTrack(song, { engine: "creature", name: "lead" });
  assert.equal(song.tracks[i].engineKey, "dm:creature");
  B.applyPreset(song, i, "fireflies");
  assert.equal(song.tracks[i].params.cretime, "1/8");
  B.setParams(song, i, { crechirp: -0.5, creperch: "fifths", osc3: 0.5 });
  assert.throws(() => B.setParams(song, i, { crechirp: 2 }), /crechirp/);
  assert.throws(() => B.setParams(song, i, { creperch: "wah" }), /creperch/);
  const d = B.describeEngine("dm:creature");
  assert.equal(d.sliders.harm.label, "count");
  assert.ok(d.presets.some((p) => p.name === "first rain"));
  B.addLfo(song, i, { target: "creature_wander", shape: "sine", amount: 0.3 });
  B.setAutomation(song, i, { target: "creature.panic", values: [0, 0.5, 1, 0.5] });
  B.setAutomation(song, i, { target: "harm", values: [0.2, 0.9] });
  assert.ok(canModulateKey("dm:creature", "creature_sync") && !canModulateKey("dm:oracle", "creature_sync"));

  const read = readCode(`lead: s("creature*4").note("c5").knob("crechirp", -0.3).knob("cretime", "1/16").knob("osc3", 0.6)`);
  const out = B.newSong({ bpm: 140 });
  writeTracks(out, realize(read));
  const t = out.tracks.find((x) => x.engineKey === "dm:creature");
  assert.ok(t, "no creature track from code");
  assert.equal(t.params.crechirp, -0.3);
  assert.equal(t.params.cretime, "1/16");
  const code = sessionToCode(out, { native: true }).code;
  assert.match(code, /\.s\("creature"\)/);
  const back = B.newSong({ bpm: 140 });
  writeTracks(back, realize(readCode(code)));
  const again = back.tracks.find((x) => x.engineKey === "dm:creature");
  assert.ok(again, "the written code lost the creature");
  for (const k of ["crechirp", "cretime", "osc3", "harm", "timb", "morph", "decay"]) {
    assert.equal(again.params[k], t.params[k], `${k} did not round-trip`);
  }
  assert.match(sessionToCode(out).code, /s\("sine"\)|sound\("sine"\)/, "the portable form is a sine");
});
