// seqbaby's own amp captures (public/js/namAmps.js, namBassAmps.js): the
// guitar's and bass's amps, and the list on the rack's nam stage.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { NAM_AMPS } from "../public/js/namAmps.js";
import { NAM_KERNEL_B64, namModelSane, unpackNamWeights } from "../public/js/nam.js";
import { guitarProcessorSource } from "../public/js/guitar.js";
import { bassProcessorSource } from "../public/js/bass.js";
import { NAM_BASS_AMPS } from "../public/js/namBassAmps.js";
import { BASS_SEL_CTLS, BASS_TONE_NAMES, GUITAR_SEL_CTLS, GUITAR_TONE_NAMES, bassTone, guitarTone } from "../public/js/engineData.js";
import { NAM_CABS } from "../public/js/soundDefaults.js";

const SR = 48000, Q = 128;
const AMP_IDX = { clean: 0, tweed: 1, brit: 2, hi: 3, jazz: 4, di: 5, ac: 6, lead: 7 };
const CAB = { "4x12": 0, "2x12": 1, "1x12": 2, "1x8": 3, di: 4 }, PK = { single: 0, hum: 1, p90: 2 };
globalThis.sampleRate = SR; globalThis.currentFrame = 0;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } };
let P; globalThis.registerProcessor = (n, c) => { P = c; }; new Function(guitarProcessorSource())(); const GP = P;

function play(p, notes, sec) {
  const g = new GP(), params = {};
  for (const d of GP.parameterDescriptors) params[d.name] = Float32Array.of(p[d.name] ?? d.defaultValue);
  g.port.onmessage({ data: { type: "amps", kernel: Buffer.from(NAM_KERNEL_B64, "base64"), amps: NAM_AMPS.map((a) => ({ idx: AMP_IDX[a.id], cfg: a.model.cfg, w: unpackNamWeights(a.model), lvl: a.lvl })) } });
  g.port.onmessage({ data: { type: "set", amp: AMP_IDX[p.amp], cab: CAB[p.cab ?? "4x12"], pkupType: PK[p.pkupt ?? "hum"] } });
  notes.forEach(([n, when, dur], i) => g.port.onmessage({ data: { type: "note", when, id: i + 1, note: n, freq: 440 * 2 ** ((n - 69) / 12), dur, vel: 0.8, glide: 0 } }));
  const o = new Float32Array(Math.ceil(sec * SR / Q) * Q), b = [[new Float32Array(Q)]];
  for (let i = 0; i < o.length; i += Q) { b[0][0].fill(0); globalThis.currentFrame = i; g.process([], b, params); o.set(b[0][0], i); }
  return { g, o };
}
const toneOf = (name) => {
  const t = guitarTone(name), p = { drive: t.harm, tone: t.timb, bloom: t.morph, sustain: t.decay };
  for (const [k, v] of Object.entries(t)) if (k.startsWith("gt")) p[k.slice(2)] = v;
  return p;
};
const rms = (a, f, t) => { let s = 0; for (let i = f * SR | 0; i < (t * SR | 0); i++) s += a[i] * a[i]; return Math.sqrt(s / ((t - f) * SR)); };
const db = (x) => 20 * Math.log10(Math.max(1e-9, x));
const CHORD = [40, 47, 52, 56, 59, 64].map((n) => [n, 0, 1]);

test("every amp the guitar offers has a capture, and the panel offers every one", () => {
  const sel = GUITAR_SEL_CTLS.find((c) => c[0] === "amp")[2];
  assert.deepEqual(NAM_AMPS.map((a) => a.id).sort(), sel.filter((a) => a !== "di").sort());
  const html = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const opts = html.slice(html.indexOf('class="p-gtamp"')); 
  for (const a of sel) assert.ok(opts.slice(0, opts.indexOf("</select>")).includes(`value="${a}"`), a);
  for (const a of NAM_AMPS) {
    assert.ok(namModelSane(a.model), `${a.id} is a model the rack will take`);
    assert.ok(NAM_CABS.includes(a.cab) && a.name && a.tip && a.lvl.length === 5, a.id);
  }
});

test("the picked amp's capture is what plays, and di is none", () => {
  for (const a of NAM_AMPS) assert.ok(play({ amp: a.id }, CHORD, 0.05).g.nam, a.id);
  assert.equal(play({ amp: "di" }, CHORD, 0.05).g.nam, null);
});

test("drive changes the tone and not the level, on every amp", () => {
  for (const a of NAM_AMPS) {
    const lv = [0.1, 0.5, 0.9].map((drive) => { const { o } = play({ amp: a.id, drive }, CHORD, 0.5); let pk = 0; for (const v of o) pk = Math.max(pk, Math.abs(v)); assert.ok(pk <= 1 && Number.isFinite(pk)); return db(rms(o, 0.03, 0.45)); });
    assert.ok(Math.max(...lv) - Math.min(...lv) < 7, `${a.id}: ${lv.map((v) => v.toFixed(1)).join(" ")}dB`);
  }
});

test("an amp at rest is silent: no hiss or hum of the network's own", () => {
  for (const a of NAM_AMPS) { const { o } = play({ amp: a.id, drive: 1 }, [], 0.5); assert.ok(db(rms(o, 0.3, 0.5)) < -70, `${a.id} ${db(rms(o, 0.3, 0.5)).toFixed(0)}dB`); }
});

test("every famous tone holds together through its amp: level, bounds, and no howl", () => {
  for (const name of GUITAR_TONE_NAMES) {
    const { o } = play(toneOf(name), CHORD, 1);
    for (const v of o) assert.ok(Math.abs(v) <= 1, name);
    const l = db(rms(o, 0, 0.15));
    assert.ok(l > -28 && l < -5, `${name} ${l.toFixed(1)}dB`);
  }
});

// ---- the bass's ------------------------------------------------------------
const B_IDX = { di: 0, flip: 1, svt: 2, gk: 3, pig: 4, grit: 5 }, B_CAB = { "8x10": 0, "4x10": 1, "1x15": 2, "2x12": 3, di: 4 }, B_PK = { j: 0, p: 1, mm: 2 };
new Function(bassProcessorSource())(); const BP = P;
function playBass(p, notes, sec) {
  const g = new BP(), params = {};
  for (const d of BP.parameterDescriptors) params[d.name] = Float32Array.of(p[d.name] ?? d.defaultValue);
  g.port.onmessage({ data: { type: "amps", kernel: Buffer.from(NAM_KERNEL_B64, "base64"), amps: NAM_BASS_AMPS.map((a) => ({ idx: B_IDX[a.id], cfg: a.model.cfg, w: unpackNamWeights(a.model), lvl: a.lvl })) } });
  g.port.onmessage({ data: { type: "set", amp: B_IDX[p.amp], cab: B_CAB[p.cab ?? "8x10"], pkupType: B_PK[p.pkupt ?? "p"], flats: p.strs === "flat" } });
  notes.forEach(([n, when, dur], i) => g.port.onmessage({ data: { type: "note", when, id: i + 1, note: n, freq: 440 * 2 ** ((n - 69) / 12), dur, vel: 0.8, glide: 0 } }));
  const o = new Float32Array(Math.ceil(sec * SR / Q) * Q), b = [[new Float32Array(Q)]];
  for (let i = 0; i < o.length; i += Q) { b[0][0].fill(0); globalThis.currentFrame = i; g.process([], b, params); o.set(b[0][0], i); }
  return { g, o };
}

test("bass: every amp offered has a capture the rack will take, and the picked one plays", () => {
  const sel = BASS_SEL_CTLS.find((c) => c[0] === "amp")[2];
  assert.deepEqual(NAM_BASS_AMPS.map((a) => a.id).sort(), sel.filter((a) => a !== "di").sort());
  const html = fs.readFileSync(new URL("../app/studioMarkup.ts", import.meta.url), "utf8");
  const opts = html.slice(html.indexOf('class="p-bsamp"'));
  for (const a of sel) assert.ok(opts.slice(0, opts.indexOf("</select>")).includes(`value="${a}"`), a);
  const names = [...NAM_AMPS, ...NAM_BASS_AMPS].map((a) => a.name), ids = [...NAM_AMPS, ...NAM_BASS_AMPS].map((a) => a.id);
  assert.equal(new Set(names).size, names.length); assert.equal(new Set(ids).size, ids.length);
  for (const a of NAM_BASS_AMPS) {
    assert.ok(namModelSane(a.model), a.id);
    assert.ok(NAM_CABS.includes(a.cab) && a.tip && a.lvl.length === 5, a.id);
    assert.ok(playBass({ amp: a.id }, [[33, 0, 1]], 0.05).g.nam, a.id);
  }
  assert.equal(playBass({ amp: "di" }, [[33, 0, 1]], 0.05).g.nam, null);
});

test("bass: drive is tone and not level, and an amp at rest is silent", () => {
  for (const a of NAM_BASS_AMPS) {
    const lv = [0.1, 0.5, 0.9].map((drive) => db(rms(playBass({ amp: a.id, drive }, [[33, 0, 1]], 0.5).o, 0.03, 0.45)));
    assert.ok(Math.max(...lv) - Math.min(...lv) < 7, `${a.id}: ${lv.map((v) => v.toFixed(1)).join(" ")}dB`);
    const q = db(rms(playBass({ amp: a.id, drive: 1 }, [], 0.5).o, 0.3, 0.5));
    assert.ok(q < -70, `${a.id} at rest ${q.toFixed(0)}dB`);
  }
});

test("bass: every tone holds together through its amp, and keeps its low end", () => {
  for (const name of BASS_TONE_NAMES) {
    const t = bassTone(name), p = { drive: t.harm, tone: t.timb, comp: t.morph, sustain: t.decay };
    for (const [k, v] of Object.entries(t)) if (k.startsWith("bs")) p[k.slice(2)] = v;
    const { o } = playBass(p, [[33, 0, 1.5]], 1);
    for (const v of o) assert.ok(Math.abs(v) <= 1, name);
    const l = db(rms(o, 0, 0.4));
    assert.ok(l > -24 && l < -5, `${name} ${l.toFixed(1)}dB`);
    // two one-poles at 150Hz: the bottom's share of the note
    let a = 0, b = 0, low = 0, all = 0; const c = 1 - Math.exp(-2 * Math.PI * 150 / SR);
    for (let i = 0; i < SR * 0.4; i++) { a += c * (o[i] - a); b += c * (a - b); low += b * b; all += o[i] * o[i]; }
    assert.ok(10 * Math.log10(low / all) > -16, `${name}: lows ${(10 * Math.log10(low / all)).toFixed(0)}dB`);
  }
});
