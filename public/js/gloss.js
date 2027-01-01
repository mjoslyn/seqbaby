// ---- gloss: the hyperpop synth ------------------------------------------------
// Bubblegum run through a wall: a detuned supersaw, a lump of plastic, a sub
// and some fizz, every one of them bent, stuttered and vowelled per note, then
// the whole thing squashed flat and clipped. Named for the finish on it.
//
//   SAWS (5, a swarm, + a stack) ─┐
//   SUB (a sine an octave down) ──┼─▶ LOWPASS ─▶ VCA x STUTTER ─┐   x8 voices
//   FIZZ (noise) ─────────────────┘                             │   (or one,
//   PLASTIC (2-op FM) ─────────────────────────▶ VCA x STUTTER ─┤    gliding)
//      ▲ pitch = note + BEND + CLIMB                            ▼
//          Σ ─▶ TALK (3 formants) ─▶ SQUASH (3 bands, up and down, a clip)
//            ─▶ CRUSH ─▶ SPARKLE ─▶ L/R
//
// - **The plastic** is a sine bent by a sine. A whole ratio is rubber or a
//   bell, an odd one is metal; `snap` is how fast the bend lets go, so a high
//   snap is a pop with a clean tone behind it. It goes round the lowpass: a
//   closed filter leaves the pop on top of a dark saw.
// - **The bend** starts each note up to two octaves off and runs into it, so a
//   note from below is a bubble and one from above a squeak. Always in tune
//   once it lands.
// - **The stutter** chops a held note into repeats in time with the song,
//   each one a fresh hit: envelope, snap and bend all start again. `climb`
//   moves every repeat on by whole semitones. A step shorter than one repeat
//   is not stuttered at all.
// - **The talk** is three bandpasses on the sum, a vowel swept from "ah"
//   through "eh", "ee" and "oh" to "oo". Every voice shares the mouth, so it
//   is one filter bank rather than eight.
// - **The squash is the sound**: three bands, each pushed toward the same
//   level from above AND below, then a clipper at 2x. Quiet detail comes up,
//   nothing is left standing out. The gain is held steady, so the knob is
//   density and not volume. Its lift is bounded, so a tail still ends.
// - **The width is mono-safe**: a saw leaning left is as much out of the right.
// - **Reasoned, not measured** against any record or plugin.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const GLOSS_PROCESSOR_SOURCE = `
const NV = 8;
const NS = 5;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;

function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// The output stage's knee: a wire to 0.75, a smooth bend to 1.
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.75) return x;
  const y = 0.75 + 0.25 * tanhA((a - 0.75) * 4);
  return x < 0 ? -y : y;
}
function blep(p, dt) {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

const SPREAD = [0, -0.55, 0.62, -1, 0.93];   // uneven, or the beating lines up
const PAN = [0, -0.7, 0.7, 1, -1];
const SAWG = [1, 0.8, 0.8, 0.62, 0.62];
const STACKS = { unison: [0, 0, 0, 0, 0], octave: [0, 0, 0, 12, 12], fifth: [0, 0, 0, 7, 7] };
const RATIOS = [0.5, 1, 1.41, 2, 2.76, 3, 3.5, 5, 5.4, 7, 9];
// Repeats to the beat.
const STUTS = { off: 0, "1/8": 2, "1/16": 4, "1/24": 6, "1/32": 8, "1/48": 12, "1/64": 16 };
// ah eh ee oh oo: three formants each, and their levels.
const VOWELS = [
  [850, 1610, 2850, 1, 0.6, 0.35], [600, 2050, 2900, 1, 0.7, 0.4], [310, 2700, 3400, 1, 0.8, 0.55],
  [450, 860, 2830, 1, 0.5, 0.2], [340, 750, 2500, 1, 0.35, 0.12],
];

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as oracle.js / ladder.js: parallel typed
// arrays, kept in order by inserting from the back, one scratch event reused
// by every shift().
class EventQueue {
  constructor() {
    this.at    = new Float64Array(QCAP);
    this.id    = new Float64Array(QCAP);
    this.note  = new Float64Array(QCAP);
    this.freq  = new Float64Array(QCAP);
    this.vel   = new Float64Array(QCAP);
    this.glide = new Float64Array(QCAP);
    this.off   = new Uint8Array(QCAP);
    this.head = 0;
    this.len = 0;
    this.ev = { at: 0, off: false, id: 0, note: 0, freq: 0, vel: 0, glide: 0 };
  }
  _move(d, s) {
    this.at[d] = this.at[s]; this.id[d] = this.id[s]; this.note[d] = this.note[s];
    this.freq[d] = this.freq[s]; this.vel[d] = this.vel[s]; this.glide[d] = this.glide[s];
    this.off[d] = this.off[s];
  }
  _compact() {
    const h = this.head, e = h + this.len;
    if (h === 0) return;
    this.at.copyWithin(0, h, e); this.id.copyWithin(0, h, e);
    this.note.copyWithin(0, h, e); this.freq.copyWithin(0, h, e);
    this.vel.copyWithin(0, h, e); this.glide.copyWithin(0, h, e);
    this.off.copyWithin(0, h, e);
    this.head = 0;
  }
  push(at, off, id, note, freq, vel, glide) {
    if (this.len >= QCAP) this.dropOldest();
    if (this.head + this.len >= QCAP) this._compact();
    let j = this.head + this.len - 1;
    while (j >= this.head && this.at[j] > at) { this._move(j + 1, j); j--; }
    const i = j + 1;
    this.at[i] = at; this.off[i] = off ? 1 : 0; this.id[i] = id;
    this.note[i] = note; this.freq[i] = freq; this.vel[i] = vel; this.glide[i] = glide;
    this.len++;
  }
  headAt() { return this.at[this.head]; }
  shift() {
    const i = this.head, e = this.ev;
    e.at = this.at[i]; e.off = this.off[i] === 1; e.id = this.id[i];
    e.note = this.note[i]; e.freq = this.freq[i]; e.vel = this.vel[i]; e.glide = this.glide[i];
    this.head++; this.len--;
    if (this.len === 0) this.head = 0;
    return e;
  }
  keepOffsBefore(limit) {
    const h = this.head, end = h + this.len;
    let w = h;
    for (let r = h; r < end; r++) {
      if (this.off[r] === 1 && this.at[r] < limit) { if (w !== r) this._move(w, r); w++; }
    }
    this.len = w - h;
    if (this.len === 0) this.head = 0;
  }
  dropOldest() {
    if (this.len === 0) return;
    this.head++; this.len--;
    if (this.len === 0) this.head = 0;
  }
}

class Voice {
  constructor() {
    this.ph = new Float64Array(NS);          // the saws, 0..1
    this.pc = 0; this.pm = 0;                // the plastic's carrier and modulator
    this.ps = 0;                             // the sub
    this.env = 0; this.stage = 0;            // 0 idle 1 attack 2 decay 3 release
    this.fe = 0; this.ie = 0;                // the filter's and the snap's decays
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.t = 0;                              // samples since the hit began
    this.rep = 0;                            // which repeat this is
    this.gate = 1;                           // the stutter's, rounded
    this.l1 = 0; this.l2 = 0; this.r1 = 0; this.r2 = 0;
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class GlossProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue) => ({ name, defaultValue, minValue: minValue || 0, maxValue: 1, automationRate: "k-rate" });
    return [
      // The four track sliders: swarm / bright / squash / decay.
      a("swarm", 0.5), a("bright", 0.5), a("squash", 0.5), k("decay", 0.4),
      // The mixer: the saws, the plastic, the sub, the fizz.
      k("osc1", 0.55), k("osc2", 0.45), k("osc3", 0.35), k("osc4", 0.4),
      // The panel.
      k("ratio", 0.3), k("index", 0.4), k("snap", 0.6),
      k("bend", 0, -1), k("bendt", 0.4), k("climb", 0, -1),
      k("talk", 0), k("vowel", 0), k("reso", 0.2), k("fenv", 0.3),
      k("crush", 0), k("spark", 0.3), k("width", 0.6),
      k("atk", 0), k("sus", 0.7), k("rel", 0.25),
    ];
  }

  constructor() {
    super();
    const sr = this.sr = sampleRate;
    this.sr2 = sr * 2;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) {
      const v = new Voice();
      for (let s = 0; s < NS; s++) v.ph[s] = Math.random();
      this.voices.push(v);
    }
    this.glideSec = 0;
    this.mono = false;
    this.stack = STACKS.unison;
    this.perBeat = 0; this.bpm = 120;
    this.scatter = 1;
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.busL = new Float64Array(BLK * 2);
    this.busR = new Float64Array(BLK * 2);
    this.inc = new Float64Array(NS);
    // The decimator: a 4-pole Butterworth at 0.42 sr, from 2x, as two biquads.
    const w = Math.tan(Math.PI * 0.42 * sr / this.sr2), w2 = w * w;
    this.dec = [0.541196, 1.306563].map((q) => {
      const a0 = 1 + w / q + w2;
      return [w2 / a0, 2 * (w2 - 1) / a0, (1 - w / q + w2) / a0];
    });
    this.zL = new Float64Array(4);
    this.zR = new Float64Array(4);
    this.fz = new Float64Array(12);          // the formants: 3 x 2 states x 2 sides
    this.fa = new Float64Array(3); this.fg = new Float64Array(3); this.fl = new Float64Array(3);
    this.xo = new Float64Array(4);           // the crossover: low L R, mid L R
    this.be = new Float64Array(3);           // each band's envelope
    this.bg = new Float64Array(3).fill(1);   // and its gain
    this.quiet = 0; this.clean = true;
    this.allOff = undefined;
    this.reset();
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  reset() {
    this.zL.fill(0); this.zR.fill(0); this.fz.fill(0); this.xo.fill(0); this.be.fill(0);
    this.dxL = 0; this.dyL = 0; this.dxR = 0; this.dyR = 0;
    this.crPh = 0; this.crL = 0; this.crR = 0;
    this.spL = 0; this.spR = 0;
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "note") {
      if (this.queue.len > 256) this.queue.dropOldest();
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.push(at, false, m.id, m.note, m.freq, m.vel, m.glide);
      this.queue.push(at + Math.max(1, Math.round(m.dur * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "noteoff") {
      // One live key let go (keyTail.js), at its own time.
      this.queue.push(Math.max(0, Math.round(m.when * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
    } else if (m.type === "set") {
      if (m.glide !== undefined) this.glideSec = Math.max(0, +m.glide || 0);
      if (m.bpm !== undefined) this.bpm = Math.max(20, +m.bpm || 120);
      if (m.mode !== undefined) {
        const mono = m.mode === "mono";
        if (mono !== this.mono) { this.mono = mono; this.releaseAll(); }
      }
      if (m.stack !== undefined) this.stack = STACKS[m.stack] || STACKS.unison;
      if (m.stut !== undefined) this.perBeat = STUTS[m.stut] || 0;
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  glideTo(v, freq, glide) {
    v.logT = Math.log2(freq);
    if (glide <= 0) { v.logF = v.logT; v.glideC = 1; }
    else v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
  }

  // A hit: a note's first, or one repeat of its stutter.
  hit(v) { v.stage = 1; v.t = 0; v.fe = 1; v.ie = 1; }

  start(v, ev) {
    v.id = ev.id; v.held = true; v.vel = ev.vel;
    if (v.stage === 0) {
      // The plastic and the sub start at zero. The saws start scattered, less
      // so as the swarm closes: undetuned, scattered saws would sit in one
      // random comb a note, where lined up they are one saw.
      for (let s = 0; s < NS; s++) v.ph[s] = Math.random() * this.scatter;
      v.pc = 0; v.pm = 0; v.ps = 0; v.env = 0;
      v.l1 = 0; v.l2 = 0; v.r1 = 0; v.r2 = 0;
    }
    v.rep = 0; v.gate = 1;
    this.hit(v);
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    if (this.mono) {
      const v = this.voices[0];
      if (this.stkN >= STACK) {
        this.stkId.copyWithin(0, 1); this.stkF.copyWithin(0, 1); this.stkN--;
      }
      this.stkId[this.stkN] = ev.id; this.stkF[this.stkN] = ev.freq; this.stkN++;
      if (v.held && v.stage !== 0) {
        // Legato: slide there, no new envelope, no new bend.
        this.glideTo(v, ev.freq, glide);
        v.id = ev.id; v.vel = ev.vel;
        return;
      }
      this.glideTo(v, ev.freq, v.stage !== 0 ? glide : 0);
      this.start(v, ev);
      return;
    }
    // A free voice, else the quietest one being stolen.
    let pick = -1;
    for (let i = 0; i < NV; i++) if (!this.voices[i].active()) { pick = i; break; }
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < NV; i++) {
        const v = this.voices[i];
        const score = (v.held ? 10 : 0) + v.env;
        if (score < best) { best = score; pick = i; }
      }
    }
    const v = this.voices[pick];
    this.glideTo(v, ev.freq, v.stage !== 0 ? glide : 0);
    this.start(v, ev);
  }

  noteOff(id) {
    if (this.mono) {
      let j = -1;
      for (let i = 0; i < this.stkN; i++) if (this.stkId[i] === id) { j = i; break; }
      if (j < 0) return;
      const wasTop = j === this.stkN - 1;
      this.stkId.copyWithin(j, j + 1, this.stkN); this.stkF.copyWithin(j, j + 1, this.stkN);
      this.stkN--;
      const v = this.voices[0];
      if (this.stkN === 0) v.held = false;
      else if (wasTop) {
        // Back to the note still held.
        this.glideTo(v, this.stkF[this.stkN - 1], this.glideSec);
        v.id = this.stkId[this.stkN - 1];
      }
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  releaseAll() {
    this.stkN = 0;
    for (const v of this.voices) v.held = false;
  }

  decimate(z, a, b) {
    // Two samples at 2x in, one out.
    let y = 0;
    for (let k = 0; k < 2; k++) {
      y = k === 0 ? a : b;
      for (let s = 0; s < 2; s++) {
        const c = this.dec[s], i = s * 2;
        const x = y;
        y = c[0] * x + z[i];
        z[i] = 2 * c[0] * x - c[1] * y + z[i + 1];
        z[i + 1] = c[0] * x - c[2] * y;
      }
    }
    return y;
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const n128 = oL.length;
    const sr = this.sr, sr2 = this.sr2;
    const P = params;
    const startFrame = currentFrame;
    const kv = (p) => p[0];

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base);
      const at = startFrame + base;
      const swarm = P.swarm.length > 1 ? P.swarm[base] : P.swarm[0];
      this.scatter = Math.min(1, swarm * 5);
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }

      const bright = P.bright.length > 1 ? P.bright[base] : P.bright[0];
      const sq = P.squash.length > 1 ? P.squash[base] : P.squash[0];
      const decay = kv(P.decay), sus = kv(P.sus), width = kv(P.width);
      // Lined up, five saws are twice the height of five scattered ones.
      const L1 = kv(P.osc1) * 0.42 * (0.5 + 0.5 * this.scatter), L2 = kv(P.osc2) * 0.9, L3 = kv(P.osc3) * 1.1;
      // The noise is squared, as the hellsine's is, for the slider's default.
      const L4 = kv(P.osc4) * kv(P.osc4) * 0.35;

      const attC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(1000, kv(P.atk)) * sr2));   // 1ms..1s
      const tDec = 0.03 * Math.pow(100, decay);                                      // 30ms..3s
      const decC = Math.exp(-4 / (tDec * sr2));
      const relC = Math.exp(-4 / (0.01 * Math.pow(300, kv(P.rel)) * sr2));           // 10ms..3s
      const feC = Math.exp(-4 * blk / (tDec * sr));
      const ieC = Math.exp(-4 / (1.5 * Math.pow(0.01, kv(P.snap)) * sr2));           // 1.5s..15ms
      const cents = 0.6 * swarm * swarm;                                             // to 60 cents
      const ratio = RATIOS[Math.min(10, Math.floor(kv(P.ratio) * 10.999))];
      const idx = kv(P.index), depth = 1.4 * idx * idx;                              // in cycles
      const bend = kv(P.bend), bendS = 0.01 * Math.pow(60, kv(P.bendt));             // 10ms..0.6s
      const climb = Math.round(4 * kv(P.climb));
      const fenv = kv(P.fenv), kq = 2 - 1.85 * kv(P.reso);
      const repN = this.perBeat > 0 ? Math.max(BLK * 4, Math.round(sr * 60 / this.bpm / this.perBeat)) : 0;
      const gateC = 1 - Math.exp(-1 / (0.0015 * sr2));

      const BL = this.busL, BR = this.busR;
      for (let i = 0; i < blk * 2; i++) { BL[i] = 0; BR[i] = 0; }
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        if (repN > 0 && v.held && v.t >= repN) {
          const over = v.t - repN;
          v.rep++; this.hit(v); v.t = over;
        }
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        // The bend eases in: fast away from where it starts, slow to land.
        const left = 1 - v.t / sr / bendS;
        // A climb runs two octaves at most, then starts over.
        const run = climb !== 0 ? Math.floor(24 / Math.abs(climb)) + 1 : 1;
        const semis = (left > 0 ? 24 * bend * left * left : 0) + climb * (v.rep % run);
        const logF = v.logF + semis / 12;
        const f = Math.min(0.22 * sr, Math.pow(2, logF));
        // Open for the first two thirds of a repeat, shut for the rest.
        const open = repN > 0 && v.held && v.t > repN * 0.66 ? 0 : 1;
        v.t += blk;

        const inc = this.inc;
        for (let s = 0; s < NS; s++) {
          inc[s] = Math.min(0.24, f * Math.pow(2, (SPREAD[s] * cents + this.stack[s]) / 12) / sr2);
        }
        const dc = f / sr2, dm = Math.min(0.45, dc * ratio), ds = dc * 0.5;
        // A high note's sidebands would fold: the bend is let out up there.
        const dep = Math.min(depth, 0.32 * sr2 / (TAU * f * (ratio + 1)));
        const fc = Math.min(0.42 * sr, 200 * Math.pow(2, 7.5 * bright + 5 * fenv * v.fe * (0.4 + 0.6 * v.vel) + 0.5 * (logF - 8)));
        v.fe *= feC;
        const g = Math.tan(Math.PI * fc / sr2);
        const a1 = 1 / (1 + g * (g + kq)), a2 = g * a1, a3 = g * a2;
        const lvl = 0.16 * (0.3 + 0.7 * v.vel);
        for (let i = 0; i < blk * 2; i++) {
          // ---- the envelope ----
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) { v.env = sus + (v.env - sus) * decC; }
          if (!v.held && v.stage !== 3 && v.stage !== 0) v.stage = 3;
          if (v.stage === 3) { v.env *= relC; if (v.env < 1e-4) { v.env = 0; v.stage = 0; v.held = false; break; } }
          v.gate += (open - v.gate) * gateC;

          // ---- the saws, the sub, the fizz, through the lowpass ----
          let mid = 0, side = 0;
          for (let s = 0; s < NS; s++) {
            let p = v.ph[s] + inc[s]; if (p >= 1) p -= 1;
            v.ph[s] = p;
            const y = (2 * p - 1 - blep(p, inc[s])) * SAWG[s];
            mid += y; side += y * PAN[s];
          }
          mid *= L1; side *= L1 * width;
          v.ps += ds; if (v.ps >= 1) v.ps -= 1;
          mid += Math.sin(TAU * v.ps) * L3 + (Math.random() * 2 - 1) * L4;
          let x = mid + side, v3 = x - v.l2;
          let v1 = a1 * v.l1 + a2 * v3, v2 = v.l2 + a2 * v.l1 + a3 * v3;
          v.l1 = 2 * v1 - v.l1; v.l2 = 2 * v2 - v.l2;
          const yl = v2;
          x = mid - side; v3 = x - v.r2;
          v1 = a1 * v.r1 + a2 * v3; v2 = v.r2 + a2 * v.r1 + a3 * v3;
          v.r1 = 2 * v1 - v.r1; v.r2 = 2 * v2 - v.r2;

          // ---- the plastic, round it ----
          v.ie *= ieC;
          v.pm += dm; if (v.pm >= 1) v.pm -= 1;
          v.pc += dc; if (v.pc >= 1) v.pc -= 1;
          const pl = L2 * Math.sin(TAU * (v.pc + dep * (0.02 + 0.98 * v.ie) * Math.sin(TAU * v.pm)));
          const amp = v.env * v.gate * lvl;
          BL[i] += (yl + pl) * amp;
          BR[i] += (v2 + pl) * amp;
        }
      }

      // Nothing sounding and the tails run out: digital silence.
      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > 0.3 * sr) {
          if (!this.clean) { this.reset(); this.clean = true; }
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else { this.quiet = 0; this.clean = false; }

      // ---- talk: the vowel's three bandpasses, on the sum, at 2x ----
      const talk = kv(P.talk);
      if (talk > 0) {
        const vp = kv(P.vowel) * 3.9999, vi = vp | 0, vf = vp - vi, A = VOWELS[vi], B = VOWELS[vi + 1];
        for (let k = 0; k < 3; k++) {
          const hz = A[k] * Math.pow(B[k] / A[k], vf);
          const gg = Math.tan(Math.PI * hz / sr2), q = 0.12;
          this.fa[k] = 1 / (1 + gg * (gg + q)); this.fg[k] = gg;
          this.fl[k] = (A[k + 3] + (B[k + 3] - A[k + 3]) * vf) * q * 4.5;
        }
      }
      // ---- the squash's constants ----
      const xl = 1 - Math.exp(-TAU * 180 / sr2), xm = 1 - Math.exp(-TAU * 2600 / sr2);
      const eA = 1 - Math.exp(-1 / (0.002 * sr2)), eR = 1 - Math.exp(-1 / (0.06 * sr2));
      const bgC = 1 - Math.exp(-1 / (0.003 * sr2));
      const pw = 0.7 * sq, k = 1 + 7 * sq * sq;
      // Held steady for a wave of this height, however hard it is driven.
      // The last factor is for what the bands' lift adds, measured.
      const norm = 0.22 / tanhA(0.22 * k) * Math.pow(10, -0.2 * sq);
      for (let b = 0; b < 3; b++) {
        // Pushed toward one level from either side: up 14dB, down 14dB at most.
        const gn = Math.pow((b === 0 ? 0.13 : (b === 1 ? 0.12 : 0.075)) / (this.be[b] + 0.006), pw);
        this.bg[b + 0] = gn > 5 ? 5 : (gn < 0.2 ? 0.2 : gn);
      }
      const crush = kv(P.crush), crMix = crush * 5 > 1 ? 1 : crush * 5;
      const crRate = Math.pow(2, -5 * crush), step = 2 / Math.pow(2, 14 - 9 * crush);
      const spark = kv(P.spark), spC = 1 - Math.exp(-TAU * 5000 / sr);
      const g0 = this.bg[0], g1 = this.bg[1], g2 = this.bg[2];
      if (this.g0 === undefined) { this.g0 = g0; this.g1 = g1; this.g2 = g2; }
      const xo = this.xo, be = this.be, fz = this.fz;

      for (let i = 0; i < blk; i++) {
        for (let os = 0; os < 2; os++) {
          const j = i * 2 + os;
          let l = BL[j], r = BR[j];
          if (talk > 0) {
            let sl = 0, sr_ = 0;
            for (let q = 0; q < 3; q++) {
              const z = q * 4, gg = this.fg[q], aa = this.fa[q];
              let v1 = aa * (fz[z] + gg * (l - fz[z + 1])), v2 = fz[z + 1] + gg * v1;
              fz[z] = 2 * v1 - fz[z]; fz[z + 1] = 2 * v2 - fz[z + 1];
              sl += v1 * this.fl[q];
              v1 = aa * (fz[z + 2] + gg * (r - fz[z + 3])); v2 = fz[z + 3] + gg * v1;
              fz[z + 2] = 2 * v1 - fz[z + 2]; fz[z + 3] = 2 * v2 - fz[z + 3];
              sr_ += v1 * this.fl[q];
            }
            l += (sl - l) * talk; r += (sr_ - r) * talk;
          }
          // Three bands that add back up to what went in.
          xo[0] += (l - xo[0]) * xl; xo[1] += (r - xo[1]) * xl;
          xo[2] += (l - xo[2]) * xm; xo[3] += (r - xo[3]) * xm;
          const ll = xo[0], lr = xo[1], ml = xo[2] - ll, mr = xo[3] - lr, hl = l - xo[2], hr = r - xo[3];
          let e = Math.max(Math.abs(ll), Math.abs(lr)); be[0] += (e - be[0]) * (e > be[0] ? eA : eR);
          e = Math.max(Math.abs(ml), Math.abs(mr)); be[1] += (e - be[1]) * (e > be[1] ? eA : eR);
          e = Math.max(Math.abs(hl), Math.abs(hr)); be[2] += (e - be[2]) * (e > be[2] ? eA : eR);
          this.g0 += (g0 - this.g0) * bgC; this.g1 += (g1 - this.g1) * bgC; this.g2 += (g2 - this.g2) * bgC;
          l = ll * this.g0 + ml * this.g1 + hl * this.g2;
          r = lr * this.g0 + mr * this.g1 + hr * this.g2;
          BL[j] = tanhA(l * k) * norm; BR[j] = tanhA(r * k) * norm;
        }
        let l = this.decimate(this.zL, BL[i * 2], BL[i * 2 + 1]);
        let r = this.decimate(this.zR, BR[i * 2], BR[i * 2 + 1]);
        let d = l - this.dxL + 0.9995 * this.dyL; this.dxL = l; this.dyL = d; l = d;
        d = r - this.dxR + 0.9995 * this.dyR; this.dxR = r; this.dyR = d; r = d;
        if (crush > 0) {
          this.crPh += crRate;
          if (this.crPh >= 1) {
            this.crPh -= 1;
            this.crL = Math.round(l / step) * step; this.crR = Math.round(r / step) * step;
          }
          l += (this.crL - l) * crMix; r += (this.crR - r) * crMix;
        }
        // The sparkle: what is over 5kHz, bent into more of itself.
        this.spL += (l - this.spL) * spC; this.spR += (r - this.spR) * spC;
        if (spark > 0) {
          l += 0.12 * spark * tanhA((l - this.spL) * 14); r += 0.12 * spark * tanhA((r - this.spR) * 14);
        }
        oL[base + i] = knee(l * 1.6);
        if (oR) oR[base + i] = knee(r * 1.6);
      }
    }
    return true;
  }
}

registerProcessor("gloss", GlossProcessor);
`;

/** The processor source, for test/gloss.test.js, which evaluates it against
 *  the worklet globals a test stubs, as cartridge.test.js does. */
export function glossProcessorSource() { return GLOSS_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadGlossWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([GLOSS_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function glossReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `gls` + short key -> `gloss_<short>` / `gloss.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { GLOSS_MOD_KEYS, GLOSS_SEL_KEYS } from "./engineData.js";
export {
  GLOSS_NUM_CTLS, GLOSS_SEL_CTLS, GLOSS_MOD_KEYS, GLOSS_NUM_KEYS, GLOSS_SEL_KEYS,
  GLOSS_MOD_RANGE, GLOSS_MOD_LABELS, GLOSS_DEFAULTS, glossFromUnit,
  GLOSS_TONE_NAMES, glossToneDescription, glossTone, GLOSS_STUT_TIPS,
} from "./engineData.js";

const SEL = new Set(GLOSS_SEL_KEYS);

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the gloss voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildGlossVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!glossReady(ctx)) { loadGlossWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "gloss",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("gloss worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "swarm", timb: "bright", morph: "squash", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of GLOSS_MOD_KEYS) PARAM_OF[`gls${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
  let bpm = 0;
  const paramFor = (key) => P[PARAM_OF[key]] ?? null;

  return {
    nodes: [{ dispose() { try { node.port.postMessage({ type: "dispose" }); } catch {} try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); post({ type: "set", glide }); },
    setParam: (key, val) => {
      if (SEL.has(key)) { post({ type: "set", [key.slice(3)]: String(val) }); return; }
      const p = paramFor(key);
      if (!p) return;
      const v = Number(val);
      if (!Number.isFinite(v)) return;
      p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
    },
    getAudioParam: (key) => paramFor(key),
    trigger: (note, time, dur, vel) => {
      const when = Math.max(Number(time) || 0, ctx.currentTime);
      // The stutter is in steps: the processor needs the tempo to time it.
      const now = Number(Tone.getTransport().bpm.value) || 120;
      if (now !== bpm) { bpm = now; post({ type: "set", bpm }); }
      post({
        type: "note", when, id: ++noteId, note,
        freq: 440 * Math.pow(2, (note - 69) / 12),
        dur: Math.max(0.01, Number(dur) || 0.1),
        vel: Math.max(0.05, Math.min(1, vel ?? 1)),
        glide,
      });
    },
    release: (time) => post({ type: "off", when: Math.max(Number(time) || 0, ctx.currentTime) }),
    lastNoteId: () => noteId,
    releaseNote: (id, time) => post({ type: "noteoff", id, when: Math.max(Number(time) || 0, ctx.currentTime) }),
  };
}
