#!/usr/bin/env node
// Is the voice in the firmware (app/dsp/hexop.c) the studio's hexop
// (public/js/hexop.js)? One held note of every preset is played in the host
// simulator and by the studio's own processor in Node, and the two waveforms
// must agree. Run by test.sh, after the host build.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hexopPreset, HEXOP_PRESET_NAMES } from "../../public/js/engineData.js";
import { patchFrame } from "../../public/js/fm1Proto.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SR = 44100, NOTE = 60, VEL = 100, MIN_CORR = 0.999;
const src = readFileSync(here("../../public/js/hexop.js"), "utf8").match(/HEXOP_PROCESSOR_SOURCE = `([\s\S]*?)\n`;/)[1];

function studio(name, total) {
  let Proc;
  const g = { sampleRate: SR, currentFrame: 0 };
  class Base { constructor() { this.port = { postMessage() {}, onmessage: null }; } }
  new Function("AudioWorkletProcessor", "registerProcessor", "g", `with (g) {${src}}`)(Base, (n, c) => { Proc = c; }, g);
  const pr = new Proc(), p = hexopPreset(name), P = {};
  for (const d of Proc.parameterDescriptors) P[d.name] = [d.defaultValue];
  const map = { harm: "bright", timb: "feedback", morph: "modDecay", decay: "decay" };
  for (const k of ["ks", "vs", "peg", "pegr", "lfor", "lfod", "pmd", "amd"]) map["d" + k] = k;
  const OP = { lvl: "lv", rat: "rt", fin: "fn", det: "dt", atk: "ea", dec: "ed", sus: "es", rel: "er" };
  for (let i = 1; i <= 6; i++) for (const c in OP) map[`d${i}${c}`] = OP[c] + i;
  for (const k in map) if (p[k] != null) P[map[k]] = [Number(p[k])];
  pr.onMessage({ type: "set", algo: Number(p.dalg) - 1 });
  pr.onMessage({ type: "note", when: 0, id: 1, note: NOTE, freq: 440 * 2 ** ((NOTE - 69) / 12), dur: 10, vel: VEL / 127, glide: 0 });
  const out = new Float32Array(total);
  for (let n = 0; n < total; n += 128) {
    const buf = new Float32Array(128);
    g.currentFrame = n;
    pr.process([], [[buf]], P);
    out.set(buf.subarray(0, Math.min(128, total - n)), n);
  }
  return out;
}

function wav(path) {
  const b = readFileSync(path);
  let o = 12, ch = 2, bits = 16, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString("ascii", o, o + 4), len = b.readUInt32LE(o + 4);
    if (id === "fmt ") { ch = b.readUInt16LE(o + 10); bits = b.readUInt16LE(o + 22); }
    if (id === "data") data = b.subarray(o + 8, o + 8 + len);
    o += 8 + len + (len & 1);
  }
  const step = bits / 8 * ch, out = new Float32Array(Math.floor(data.length / step));
  for (let i = 0; i < out.length; i++) out[i] = data.readIntLE(i * step, bits / 8) / 2 ** (bits - 1);
  return out;
}

const hex = (a) => a.map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
const dir = mkdtempSync(join(tmpdir(), "fm1voice-"));
const host = here("./app/build/host/seqbaby_host");
let bad = 0;
for (const name of HEXOP_PRESET_NAMES) {
  const file = `${name.replace(/\W/g, "_")}.wav`;
  writeFileSync(join(dir, "run.txt"), [
    "wait 300", "sysex F0 7D 53 51 00 F7", "wait 30", `sysex ${hex(patchFrame(hexopPreset(name)))}`, "wait 50",
    "master 4096", "wait 300", `wav ${file}`, `midi 90 ${NOTE.toString(16)} ${VEL.toString(16)}`, "wait 500", "wavstop", "",
  ].join("\n"));
  execFileSync(host, [join(dir, "run.txt"), dir], { stdio: "pipe" });
  const c = wav(join(dir, file)), M = Math.round(0.3 * SR), j = studio(name, M + 64);
  const c0 = c.findIndex(v => Math.abs(v) > 2e-4), j0 = j.findIndex(v => Math.abs(v) > 2e-4);
  let best = -2;
  for (let lag = -8; lag <= 8; lag++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < M - 64; i++) { const a = c[c0 + lag + i] || 0, b = j[j0 + i]; xy += a * b; xx += a * a; yy += b * b; }
    best = Math.max(best, xy / Math.sqrt(xx * yy));
  }
  const ok = c0 >= 0 && best >= MIN_CORR;
  if (!ok) bad++;
  console.log(`${ok ? "  ok" : "FAIL"} voice ${name}: the firmware against the studio, correlation ${best.toFixed(5)}`);
}
if (bad) { console.log("FAIL voice-check"); process.exit(1); }
