// The training signal: this engine's own guitar strings, as a DI, over the
// range of playing and level the amps will meet, plus noise and sweeps.
//   node scripts/nam-amps/make-di.mjs out.f32
import fs from "node:fs";
import { guitarProcessorSource } from "../../public/js/guitar.js";
const SR = 48000, Q = 128;
let s = 7; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
Math.random = R;
const pick = (a) => a[Math.floor(R() * a.length)];
globalThis.sampleRate = SR; globalThis.currentFrame = 0;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } };
let P; globalThis.registerProcessor = (n, c) => { P = c; };
new Function(guitarProcessorSource())();
const CH = [[40, 47, 52, 56, 59, 64], [45, 52, 57, 60, 64], [40, 47, 52], [43, 50, 55], [50, 57, 62, 66], [48, 52, 55, 60, 64], [33, 40, 45]];
function strings(sec) {
  const g = new P(), p = {};
  for (const d of P.parameterDescriptors) p[d.name] = Float32Array.of(d.defaultValue);
  const set = (k, v) => { if (p[k]) p[k][0] = v; };
  set("bloom", 0); set("sustain", 0.4 + 0.6 * R()); set("tone", 0.2 + 0.8 * R()); set("pick", 0.05 + 0.4 * R()); set("pkup", 0.05 + 0.3 * R());
  set("pnoise", R()); set("mute", R() < 0.3 ? 0.3 + 0.5 * R() : 0);
  g.port.onmessage({ data: { type: "set", amp: 5, cab: 4, pkupType: Math.floor(R() * 3) } });
  let id = 0; const mode = R(), step = pick([0.12, 0.2, 0.3, 0.6, 1.2]);
  for (let t = 0; t < sec - 0.1; t += step) {
    const v = 0.3 + 0.7 * R(), up = pick([0, 0, 2, 3, 5, 7]);
    const ns = mode < 0.45 ? [28 + Math.floor(R() * 60)] : pick(CH).map((n) => n + up);
    for (const n of ns) g.port.onmessage({ data: { type: "note", when: t, id: ++id, note: n, freq: 440 * 2 ** ((n - 69) / 12), dur: step * (0.5 + 0.6 * R()), vel: v, glide: 0 } });
  }
  const o = new Float32Array(Math.round(sec * SR / Q) * Q), b = [[new Float32Array(Q)]];
  for (let i = 0; i < o.length; i += Q) { b[0][0].fill(0); globalThis.currentFrame = i; g.process([], b, p); o.set(b[0][0], i); }
  return o;
}
const parts = [];
for (let i = 0; i < 44; i++) { const x = strings(3), g = 0.06 * (5 / 0.06) ** R(); parts.push(x.map((v) => v * g)); }
for (let k = 0; k < 4; k++) {                                   // log sweeps and noise at rising levels
  const n = SR * 2, a = 0.05 * 5 ** k, x = new Float32Array(n), y = new Float32Array(SR); let ph = 0;
  for (let i = 0; i < n; i++) { ph += 2 * Math.PI * 40 * 200 ** (i / n) / SR; x[i] = a * 0.6 * Math.sin(ph); }
  for (let i = 0; i < SR; i++) y[i] = a * (R() * 2 - 1) * Math.exp(-((i % 6000) / 2500));
  parts.push(x, y);
}
for (let i = 0; i < 4; i++) { const x = strings(3), g = [0.2, 0.6, 1.2, 3][i]; parts.push(x.map((v) => v * g)); }   // held out
const n = parts.reduce((a, p) => a + p.length, 0), all = new Float32Array(n);
let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
fs.writeFileSync(process.argv[2], Buffer.from(all.buffer));
console.log(`${(n / SR).toFixed(0)}s`);
