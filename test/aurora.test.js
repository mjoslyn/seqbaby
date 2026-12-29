import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  AURORA_DEFAULTS, AURORA_NUM_CTLS, AURORA_SEL_CTLS, AURORA_SHAPE_TIPS, AURORA_TONE_NAMES, auroraTone,
} from "../public/js/engineData.js";
import { auroraProcessorSource } from "../public/js/aurora.js";
import { defaultTrackParams } from "../public/js/soundDefaults.js";
import * as B from "../public/js/songBuilder.js";
import { readCode, realize, sessionToCode } from "../public/js/strudel.js";

// The aurora, rendered outside a browser, as oracle.test.js renders the
// oracle. What is pinned is what aurora.js claims: the pitch, no aliasing, a
// swell fitted to its note in each of its four shapes, the swell slider
// opening the filter, the motion and the swarm, the air on the note, a tail
// that is longer and not louder, a shimmer an octave up, stereo, silence
// after, every patch's level, and the tables against the markup.

// Seeded, for oracle.test.js's reason.
let seed = 0x5eed;
Math.random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

const SR = 48000, Q = 128;
const Cls = new Function(`
  globalThis.sampleRate = ${SR};
  globalThis.currentFrame = 0;
  globalThis.registerProcessor = (n, c) => { globalThis.__P = c; };
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
  ${auroraProcessorSource()}
  return globalThis.__P;`)();

const SLIDERS = { harm: "wave", timb: "bright", morph: "swell", decay: "rel" };
const BASE = { harm: 0.5, timb: 0.5, morph: 0.5, decay: 0.4, osc1: 0.55, osc2: 0.45, osc3: 0.35, osc4: 0.4, ...AURORA_DEFAULTS };
// One oscillator, a saw, the filter open and still, no movement, no effects.
const BARE = {
  osc1: 0.6, osc2: 0, osc3: 0, osc4: 0, harm: 0.5, timb: 1, morph: 0, aurswarm: 0, aurdrift: 0,
  aurmotion: 0, aurens: 0, aurspace: 0, auratk: 0, aursus: 1, aurres: 0, aurwidth: 0,
};

/** Render track params on a fresh processor. Notes are [when, midi, dur, vel]. */
function render(tone, notes, secs, events = []) {
  const inst = new Cls(), P = {}, set = { type: "set" };
  for (const [k, v] of Object.entries({ ...BASE, ...tone })) {
    const name = SLIDERS[k] ?? k.replace(/^aur/, "");
    if (typeof v === "number") P[name] = Float32Array.of(v); else set[name] = v;
  }
  inst.onMessage(set);
  notes.forEach(([when, midi, dur, vel = 0.7], i) => inst.onMessage({
    type: "note", when, id: i + 1, note: midi, freq: 440 * 2 ** ((midi - 69) / 12), dur, vel, glide: 0,
  }));
  const n = Math.floor(secs * SR / Q) * Q, L = new Float32Array(n), R = new Float32Array(n);
  const outs = [[new Float32Array(Q), new Float32Array(Q)]];
  const pending = events.slice();
  for (let b = 0; b < n; b += Q) {
    while (pending.length && pending[0][0] * SR <= b) inst.onMessage(pending.shift()[1]);
    globalThis.currentFrame = b;
    inst.process([], outs, P);
    L.set(outs[0][0], b); R.set(outs[0][1], b);
  }
  return { L, R, inst };
}

const db = (x) => 20 * Math.log10(Math.max(1e-12, x));
function rms(a, t0, t1) {
  const i0 = Math.round(t0 * SR), i1 = Math.min(a.length, Math.round(t1 * SR));
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i] * a[i];
  return Math.sqrt(s / (i1 - i0));
}
const peak = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
/** Hann-windowed Goertzel magnitude at f over [t0, t1). */
function tone(a, f, t0, t1) {
  const i0 = Math.round(t0 * SR), n = Math.round(t1 * SR) - i0;
  const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    const s0 = a[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) + c * s1 - s2; s2 = s1; s1 = s0;
  }
  return Math.hypot(s1 - s2 * Math.cos(w), s2 * Math.sin(w)) * 2 / n;
}
/** The energy within about a semitone of f. */
function band(a, f, t0, t1) {
  let q = 0;
  for (let x = f * 0.94; x < f * 1.06; x += 1 / (t1 - t0)) q += tone(a, x, t0, t1) ** 2;
  return Math.sqrt(q);
}
/** Energy above the lows, a rough brightness: the first difference's rms. */
function bright(a, t0, t1) {
  const d = new Float32Array(a.length);
  for (let i = 1; i < a.length; i++) d[i] = a[i] - a[i - 1];
  return rms(d, t0, t1) / rms(a, t0, t1);
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

test("a note is on pitch, and nothing aliases", () => {
  const { L } = render(BARE, [[0.01, 88, 1.4, 1]], 1.5);
  const f = hz(88);
  const f0 = tone(L, f, 0.3, 1.3);
  assert.ok(db(f0) > -30);
  assert.ok(tone(L, f * 1.01, 0.3, 1.3) < f0 * 0.01, "the energy is at the note");
  assert.ok(db(tone(L, 2 * f, 0.3, 1.3) / f0) > -12, "a saw has its second harmonic");
  // Where harmonics past Nyquist would fold to. The tables put nothing there;
  // what is left is the ladder's saturation, far under the note.
  for (let h = 19; h < 40; h++) {
    const folded = Math.abs(h * f - SR * Math.round(h * f / SR));
    if (folded < 12000) assert.ok(db(tone(L, folded, 0.3, 1.3) / f0) < -60, `alias of harmonic ${h}: ${db(tone(L, folded, 0.3, 1.3) / f0).toFixed(1)}dB`);
  }
});

test("every source has five spectra at about one level", () => {
  for (const src of AURORA_SEL_CTLS.find(c => c[0] === "srca")[2]) {
    const lv = [0, 0.25, 0.5, 0.75, 1].map(harm => db(rms(render({ ...BARE, aursrca: src, harm }, [[0, 60, 0.8]], 0.7).L, 0.3, 0.7)));
    assert.ok(Math.max(...lv) - Math.min(...lv) < 4, `${src}: ${lv.map(x => x.toFixed(1))}`);
    assert.ok(Math.min(...lv) > -35, `${src} sounds`);
  }
});

test("the added sources are what they say", () => {
  const at = (aursrca, harm, midi = 48) => { const { L } = render({ ...BARE, aursrca, harm }, [[0, midi, 1.4]], 1.5); return (x) => db(tone(L, hz(midi) * x, 0.3, 1.3)); };
  // Brass played harder has more top; an even harmonic comes and goes in the reed.
  assert.ok(at("brass", 1)(10) - at("brass", 1)(1) > at("brass", 0)(10) - at("brass", 0)(1) + 25);
  assert.ok(at("reed", 0)(3) - at("reed", 0)(2) > 12, "the clarinet's odd harmonics");
  // A drawbar organ has no seventh; a tine's chime stands clear of what is under it.
  const org = at("organ", 1), tine = at("tine", 0.5);
  assert.ok(org(8) - org(7) > 25);
  assert.ok(tine(14) - tine(10) > 25);
  // The bell: on the note, with partials between the harmonics and a hum below.
  const bell = at("bell", 0.5);
  assert.ok(bell(1) > bell(1.2) && bell(1) > bell(0.5));
  for (const x of [0.5, 1.2, 1.5, 2]) assert.ok(bell(x) - bell(1.35) > 25, `partial ${x}`);
});

test("the second set of sources are what they say", () => {
  const at = (aursrca, harm, midi = 48) => { const { L } = render({ ...BARE, aursrca, harm }, [[0, midi, 1.4]], 1.5); return (x) => db(tone(L, hz(midi) * x, 0.3, 1.3)); };
  // Sync's peak climbs with the slave: the third harmonic, then the fifth.
  const s2 = at("sync", 0.5), s4 = at("sync", 1);
  assert.ok(s2(3) > s2(5) + 4 && s4(5) > s4(3) + 12, "sync");
  // Fm and fold start near a sine and end thick.
  for (const src of ["fm", "fold"]) {
    const lo = at(src, 0), hi = at(src, 1);
    assert.ok(lo(1) - lo(5) > 40 && hi(5) - hi(1) > -6, src);
  }
  // A square has no evens, a quarter pulse no fourth, an eighth no eighth.
  const c = [0.25, 0.5, 0.75].map(h => at("chip", h));
  assert.ok(c[0](3) - c[0](2) > 25 && c[1](2) - c[1](4) > 25 && c[2](4) - c[2](8) > 25, "chip");
  assert.ok(at("flute", 0)(1) - at("flute", 0)(2) > 25 && at("flute", 0.75)(2) > at("flute", 0.75)(1), "blown over to the octave");
  const m = [at("mallet", 0.25), at("mallet", 1)];
  assert.ok(m[0](4) - m[0](3) > 25 && m[1](2.8) - m[1](3) > 25, "tuned bars, and not");
  const t = [at("throat", 0), at("throat", 1)];
  assert.ok(t[0](6) - t[0](8) > 8 && t[1](12) - t[1](10) > 8, "the whistle walks up");
});

test("no source aliases, high up and at its brightest", () => {
  for (const aursrca of AURORA_SEL_CTLS.find(c => c[0] === "srca")[2]) {
    const { L } = render({ ...BARE, aursrca, harm: 1 }, [[0, 95, 1.4]], 1.5);
    // Halfway between a bell's tenths and everyone else's harmonics.
    const f = hz(95);
    let worst = -200;
    for (let x = 0.25; x < 8; x += 0.1) worst = Math.max(worst, db(tone(L, f * x, 0.3, 1.3)));
    const top = Math.max(...[1, 2, 3, 4].map(h => db(tone(L, f * h, 0.3, 1.3))));
    assert.ok(worst - top < -50, `${aursrca}: ${(worst - top).toFixed(1)}dB`);
  }
});

test("hold arrives inside its note however long the attack is", () => {
  // A ten second attack on a half second step.
  const { L } = render({ ...BARE, auratk: 1, aurbloom: 1 }, [[0, 60, 0.5]], 0.6);
  const full = rms(render(BARE, [[0, 60, 0.5]], 0.6).L, 0.42, 0.5);
  assert.ok(db(rms(L, 0.42, 0.5) / full) > -1, "full by the end of the step");
  assert.ok(db(rms(L, 0, 0.1) / full) < -12, "and it did swell");
});

test("hairpin peaks in the middle, reverse at the end, and both follow the note's length", () => {
  for (const dur of [1, 3]) {
    const third = (a, k) => rms(a, k * dur / 5, (k + 1) * dur / 5);
    const h = render({ ...BARE, aurshape: "hairpin" }, [[0, 60, dur]], dur + 0.2).L;
    assert.ok(db(third(h, 2) / third(h, 0)) > 9 && db(third(h, 2) / third(h, 4)) > 9, `hairpin over ${dur}s`);
    const r = render({ ...BARE, aurshape: "reverse", decay: 1 }, [[0, 60, dur]], dur + 0.4).L;
    for (let k = 1; k < 5; k++) assert.ok(third(r, k) > third(r, k - 1) * 1.2, `reverse grows, ${dur}s`);
    // The release slider at sixteen seconds: a reverse swell still stops.
    assert.ok(db(rms(r, dur + 0.1, dur + 0.2) / third(r, 4)) < -50, "and stops dead");
  }
});

test("breathe goes round at twice the bloom time while it is held", () => {
  // bloom 0.5s: 0.1 * 2^(b * 7.3)
  const b = Math.log2(5) / 7.3;
  const { L } = render({ ...BARE, aurshape: "breathe", aurbloom: b, morph: 1 }, [[0, 60, 4]], 4);
  for (const t of [0.5, 1.5, 2.5]) {
    assert.ok(db(rms(L, t - 0.05, t + 0.05) / rms(L, t + 0.45, t + 0.55)) > 10, `out at ${t + 0.5}s`);
  }
});

test("a key held live swells at the bloom time and stays until it is let go", () => {
  // A held key is a thirty second note (DrumSynthVoice.noteOn).
  const b = Math.log2(5) / 7.3;
  const { L } = render({ ...BARE, aurshape: "reverse", aurbloom: b, decay: 0 }, [[0, 60, 30]], 2,
    [[1.5, { type: "off", when: 1.5 }]]);
  assert.ok(rms(L, 0.4, 0.5) > rms(L, 0.1, 0.2) * 1.5);
  assert.ok(Math.abs(db(rms(L, 0.7, 0.8) / rms(L, 1.3, 1.4))) < 1, "arrived, and held");
  assert.ok(rms(L, 1.8, 2) < 1e-4, "let go");
});

test("the swell slider opens the filter as the note blooms", () => {
  const at = (morph) => render({ ...BARE, timb: 0.3, morph, aurbloom: 0.4 }, [[0, 48, 2]], 2).L;
  const shut = at(0), open = at(1);
  assert.ok(bright(open, 1.5, 1.9) > 2 * bright(open, 0, 0.1));
  assert.ok(bright(open, 1.5, 1.9) > 2 * bright(shut, 1.5, 1.9));
});

test("resonance rings and never whistles by itself", () => {
  const { L } = render({ ...BARE, timb: 0.6, aurres: 1, decay: 0 }, [[0, 48, 0.5]], 2);
  assert.ok(peak(L) < 1);
  assert.ok(rms(L, 1, 2) < 1e-5, "nothing left once the note is gone");
});

test("swarm and motion move a held note; without them it stands still", () => {
  const spread = (p) => {
    const { L } = render({ ...BARE, ...p }, [[0, 60, 4]], 4);
    const lv = []; for (let t = 0.5; t < 3.9; t += 0.1) lv.push(db(rms(L, t, t + 0.1)));
    return Math.max(...lv) - Math.min(...lv);
  };
  assert.ok(spread({}) < 0.2, "bare is still");
  assert.ok(spread({ aurswarm: 0.6 }) > 1.5, "a swarm beats");
  assert.ok(spread({ timb: 0.4, aurmotion: 1, aurrate: 0.8 }) > 0.5, "motion moves");
});

test("the air rings on the note, tighter as it is turned up, at about one level", () => {
  const air = (aurairq) => render({ ...BARE, osc1: 0, osc4: 1, aurairq }, [[0, 57, 3]], 3).L;
  const loose = air(0), tight = air(1);
  const on = (a) => band(a, 440, 0.5, 2.5) / band(a, 440 * 1.25, 0.5, 2.5);
  assert.ok(on(tight) > 5 && on(tight) > 3 * on(loose));
  assert.ok(Math.abs(db(rms(tight, 0.5, 2.8) / rms(loose, 0.5, 2.8))) < 6);
});

test("a longer tail is longer and not louder; at zero there is no tail", () => {
  const tail = (p) => render({ ...BARE, decay: 0, ...p }, [[0, 60, 2]], 4).L;
  const short = tail({ aurspace: 1, aurtail: 0.2 }), long = tail({ aurspace: 1, aurtail: 0.9 });
  assert.ok(Math.abs(db(rms(long, 1, 2) / rms(short, 1, 2))) < 6);
  assert.ok(db(rms(long, 3, 4) / rms(short, 3, 4)) > 20);
  assert.equal(peak(tail({}).subarray(3 * SR)), 0, "digital silence");
});

test("shimmer puts octaves above the note in the tail, and always dies", () => {
  const at = (aurshim, secs = 4) => render({ ...BARE, harm: 0, decay: 0, aurspace: 1, aurtail: 0.6, aurshim }, [[0, 60, 2]], secs).L;
  const f = hz(60), dry = at(0), wet = at(1, 14);
  for (const o of [2, 4]) assert.ok(band(wet, f * o, 2.5, 3.5) > 100 * band(dry, f * o, 2.5, 3.5), `x${o}`);
  assert.ok(rms(wet, 13, 14) < rms(wet, 3, 4) * 0.05, "it decays");
  const worst = render({ ...BASE, aurspace: 1, aurtail: 1, aurshim: 1, decay: 1, osc4: 1 }, [48, 52, 55, 60, 64, 67].map(m => [0, m, 6, 1]), 9);
  assert.ok(peak(worst.L) <= 1 && peak(worst.R) <= 1);
  assert.ok(rms(worst.L, 8, 9) < rms(worst.L, 4, 5), "everything up still falls away");
});

test("it is stereo, and summed to mono it holds up", () => {
  const { L, R } = render({}, [48, 55, 64].map(m => [0, m, 3]), 3);
  const M = L.map((x, i) => (x + R[i]) / 2), S = L.map((x, i) => (x - R[i]) / 2);
  const ratio = db(rms(S, 1, 3) / rms(M, 1, 3));
  assert.ok(ratio > -12 && ratio < 0, `side at ${ratio.toFixed(1)}dB`);
  assert.ok(Math.abs(db(rms(L, 1, 3) / rms(R, 1, 3))) < 2, "centred");
});

test("more notes than voices steals without a click, and a stop lets go", () => {
  const notes = Array.from({ length: 20 }, (_, i) => [i * 0.15, 48 + (i * 5) % 24, 1.5]);
  const { L, inst } = render({ ...BARE, harm: 0, decay: 0.3 }, notes, 4, [[2, { type: "off", when: 2 }]]);
  let jump = 0;
  for (let i = 1; i < L.length; i++) jump = Math.max(jump, Math.abs(L[i] - L[i - 1]));
  assert.ok(jump < 0.12, `largest step ${jump.toFixed(3)}`);
  assert.equal(inst.queue.len, 0);
  assert.ok(rms(L, 3.8, 4) < 1e-4);
});

test("every patch is complete, sounds, and sits in one range", () => {
  const keys = Object.keys(AURORA_DEFAULTS).concat("harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4").sort();
  assert.ok(AURORA_TONE_NAMES.length >= 12);
  for (const name of AURORA_TONE_NAMES) {
    const t = auroraTone(name);
    assert.deepEqual(Object.keys(t).sort(), keys, name);
    for (const [k, , vals] of AURORA_SEL_CTLS) assert.ok(vals.includes(t[`aur${k}`]), `${name}: ${k}`);
    for (const k of keys) if (typeof t[k] === "number") assert.ok(t[k] >= 0 && t[k] <= 1, `${name}: ${k}`);
    const { L, R } = render(t, [48, 55, 60, 64].map(m => [0, m, 2]), 2.2);
    const loud = Math.max(...[0.5, 1, 1.5].map(x => db(rms(L, x, x + 0.5))));
    assert.ok(loud > -28 && loud < -12, `${name}: ${loud.toFixed(1)}dB`);
    assert.ok(Math.max(peak(L), peak(R)) < 0.95, `${name} is off the ceiling`);
  }
  assert.equal(auroraTone("nope"), null);
});

test("the tables, the processor and the markup agree", () => {
  const desc = Object.fromEntries(Cls.parameterDescriptors.map(d => [d.name, d]));
  const markup = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  for (const [k, lo, hi, def] of AURORA_NUM_CTLS) {
    assert.deepEqual([desc[k].minValue, desc[k].maxValue, desc[k].defaultValue], [lo, hi, def], k);
    const m = markup.match(new RegExp(`class="p-aur${k}" type="range" min="([^"]+)" max="([^"]+)" step="[^"]+" value="([^"]+)" title="[^"]{20,}"`));
    assert.ok(m, `no input for ${k}`);
    assert.deepEqual(m.slice(1).map(Number), [lo, hi, def], k);
  }
  const inst = new Cls();
  for (const [k, def, vals] of AURORA_SEL_CTLS) {
    const m = markup.match(new RegExp(`<select class="p-aur${k}"[^>]*>(.*?)</select>`));
    assert.deepEqual([...m[1].matchAll(/value="([^"]+)"/g)].map(x => x[1]), vals, k);
    assert.equal(m[1].match(/value="([^"]+)" selected/)[1], def, k);
    const before = inst.sel[k];
    const seen = new Set(vals.map(v => { inst.onMessage({ type: "set", [k]: v }); return inst.sel[k]; }));
    assert.equal(seen.size, vals.length, `${k}: the processor knows every value`);
    inst.onMessage({ type: "set", [k]: def });
    assert.equal(inst.sel[k], before, `${k}: same default`);
  }
  assert.deepEqual(Object.keys(AURORA_SHAPE_TIPS), AURORA_SEL_CTLS.find(c => c[0] === "shape")[2]);
  const d = defaultTrackParams();
  for (const [k, v] of Object.entries(AURORA_DEFAULTS)) assert.equal(d[k], v, k);
});

test("the builder and Strudel know it", () => {
  const song = B.newSong({ bpm: 90 });
  const { index } = B.addTrack(song, { engine: "aurora", name: "pad" });
  B.applyPreset(song, index, "reverse bloom");
  assert.equal(song.tracks[index].params.aurshape, "reverse");
  B.setParams(song, index, { aurbloom: 0.3, aurfilt: "band" });
  assert.throws(() => B.setParams(song, index, { aurfilt: "nope" }));
  B.setSteps(song, index, { steps: "x_______________", notes: ["C3"] });
  assert.match(sessionToCode(song).code ?? sessionToCode(song), /pad/);
  const back = realize(readCode('note("c3 e3").s("aurora")'));
  assert.ok(JSON.stringify(back).includes("dm:aurora"));
});
