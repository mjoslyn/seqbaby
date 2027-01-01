// ---- cartridge: a game console's sound chip, a chip per note ------------------
// The chiptune voice: what an 8-bit console or handheld had to make music
// with, and the tricks people played on it. Not a model of any one chip: the
// four channels are the console's (two pulses, a stepped wave, a shift
// register of noise), the drawn wave is the handheld's.
//
//   PULSE 1 ──┐   duty in sixteenths, walked by PWM
//   PULSE 2 ──┤   an interval and a detune away
//   WAVE ─────┼─ x VOLUME (16 steps) ─▶ Σ ─▶ TONE ─▶ ECHO ─▶ L/R     x8 voices
//   NOISE ────┘   15-bit shift register       (or one: mono, or a chord arp)
//        ▲
//        └── PITCH: note + ARP + SWEEP + VIBRATO, moved on a 60Hz frame
//
// - **The pulses' width comes in sixteenths**, 1/16 to 8/16 (past half is the
//   same sound upside down). `shape` picks pulse 1's, `duty2` pulse 2's, and
//   `pwm` walks both through the eight a step at a time.
// - **The wave is 32 steps of 4 bits**, so its staircase is heard as the buzz
//   on top of a triangle bass.
// - **The noise is a shift register** clocked at 93 times the note: long, it
//   is hiss whose colour follows the note; short, its 93-step loop is a
//   metallic tone at the note itself.
// - **The volume has sixteen steps**, so a decay is a staircase. Each step is
//   rounded over 0.3ms, which keeps it a step and not a click.
// - **The arp and the vibrato move once a frame** (60Hz), as a game's music
//   routine does. `arp` "chord" is the trick itself: every note held is
//   played by ONE voice, a few frames each in turn, low to high. The others
//   are the same trick on a lone note.
// - **The sweep** starts a note up to four octaves above (or below) and runs
//   to it in a straight line, so whatever it does, it ends in tune. On a low
//   note it is a kick, on a high one a laser.
// - **Nothing aliases that the chip did not**: a real one runs at over a
//   megahertz. Each sample here is the exact average of the stepped wave over
//   that sample (the difference of its integral), at 2x, then a 4-pole
//   decimator.
// - **The echo** is the spare-channel echo: quieter repeats, a fixed time.
// - **The width is mono-safe**: pulse 1 leans left as far as pulse 2 leans
//   right, and only as far as the quieter of the two allows.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const CARTRIDGE_PROCESSOR_SOURCE = `
const NV = 8;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;
const FRAME = 60;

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

// ---- the drawn waves --------------------------------------------------------
// 32 steps of 4 bits, kept as the running integral of the wave with its mean
// off, so the average over any stretch of phase is one subtraction.
const WAVE_FNS = {
  triangle: (p) => p < 0.5 ? 1 - 4 * p : 4 * p - 3,
  saw: (p) => 1 - 2 * p,
  sine: (p) => Math.sin(TAU * p),
  organ: (p) => (Math.sin(TAU * p) + 0.7 * Math.sin(2 * TAU * p) + 0.5 * Math.sin(4 * TAU * p)) / 1.8,
  bell: (p) => (Math.sin(TAU * p) + 0.5 * Math.sin(5 * TAU * p) + 0.35 * Math.sin(7 * TAU * p)) / 1.6,
  growl: (p) => Math.sin(TAU * p + 1.8 * Math.sin(2 * TAU * p) + 0.9 * Math.sin(TAU * p)),
};
const WAVES = {};
for (const name in WAVE_FNS) {
  const v = [];
  let m = 0;
  for (let i = 0; i < 32; i++) {
    const q = Math.round((WAVE_FNS[name]((i + 0.5) / 32) + 1) * 7.5);
    v.push(q); m += q / 32;
  }
  const t = new Float64Array(34);
  for (let i = 0; i < 32; i++) t[i + 1] = t[i] + (v[i] - m) / 7.5 / 32;
  t[32] = 0; t[33] = t[1];
  WAVES[name] = t;
}
function waveInt(t, p) {
  const x = p * 32, i = x | 0;
  return t[i] + (t[i + 1] - t[i]) * (x - i);
}
// The integral of a pulse of width d, its mean off: +-1 less (2d - 1).
function pulseInt(d, p) { return p < d ? 2 * (1 - d) * p : 2 * d * (1 - p); }
// The duty in sixteenths: eight of them, up from the thinnest and back down.
function dutyAt(knob, walk) {
  let i = Math.min(7, Math.floor(knob * 7.999)) + walk;
  i %= 14;
  if (i > 7) i = 14 - i;
  return (i + 1) / 16;
}

const ARPS = {
  octave: [0, 12], fifth: [0, 7, 12], major: [0, 4, 7], minor: [0, 3, 7], sus4: [0, 5, 7],
  dim: [0, 3, 6], maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10],
};
const INT2 = { sub: -12, unison: 0, fifth: 7, octave: 12 };
const OCT3 = { sub: 0.5, unison: 1, octave: 2 };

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
    this.p1 = 0; this.p2 = 0; this.p3 = 0;   // the channels' phases, 0..1
    this.pn = 0; this.lfsr = 1;              // the noise's clock and register
    this.env = 0; this.stage = 0;            // 0 idle 1 attack 2 decay 3 release
    this.nenv = 0;                           // the noise's own decay
    this.g = 0; this.gn = 0;                 // the two volumes, rounded
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.t = 0;                              // samples since the note began
    this.frame = 0; this.arpN = 0; this.arpI = 0;
    this.vibP = 0; this.vib = 0;
    this.walkP = 0; this.walk = 0;
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class CartridgeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue) => ({ name, defaultValue, minValue: minValue || 0, maxValue: 1, automationRate: "k-rate" });
    return [
      // The four track sliders: shape / tone / vibrato / decay.
      a("shape", 0.5), a("tone", 0.5), a("vib", 0.5), k("decay", 0.4),
      // The mixer: pulse 1, pulse 2, the wave, the noise.
      k("osc1", 0.55), k("osc2", 0.45), k("osc3", 0.35), k("osc4", 0.4),
      // The panel.
      k("duty2", 1), k("det", 0.12), k("pwm", 0), k("nlen", 0.15),
      k("arpr", 0.8), k("sweep", 0, -1), k("swt", 0.4), k("vibr", 0.4), k("vibw", 0.3),
      k("echo", 0), k("echot", 0.4), k("width", 0.3),
      k("atk", 0), k("sus", 0.7), k("rel", 0.2),
    ];
  }

  constructor() {
    super();
    const sr = this.sr = sampleRate;
    this.sr2 = sr * 2;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Voice());
    this.glideSec = 0;
    this.mono = false;
    this.arp = "off"; this.arpSet = null; this.chord = false;
    this.int2 = 0; this.oct3 = 0.5; this.table = WAVES.triangle; this.shortN = false;
    // The held notes, oldest first, and the chord the arp is cycling.
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.cyc = new Float64Array(STACK);
    this.cycN = 0;
    this.cycDirty = false;
    this.busM = new Float64Array(BLK * 2);
    this.busS = new Float64Array(BLK * 2);
    // The decimator: a 4-pole Butterworth at 0.42 sr, from 2x, as two biquads.
    const w = Math.tan(Math.PI * 0.42 * sr / this.sr2), w2 = w * w;
    this.dec = [0.541196, 1.306563].map((q) => {
      const a0 = 1 + w / q + w2;
      return [w2 / a0, 2 * (w2 - 1) / a0, (1 - w / q + w2) / a0];
    });
    this.zM = new Float64Array(4);
    this.zS = new Float64Array(4);
    this.eLen = Math.ceil(0.55 * sr);
    this.eL = new Float64Array(this.eLen);
    this.eR = new Float64Array(this.eLen);
    this.eW = 0; this.eT = 0;
    this.lpL = 0; this.lpR = 0;
    this.quiet = 0; this.clean = true;
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  reset() {
    this.zM.fill(0); this.zS.fill(0);
    this.eL.fill(0); this.eR.fill(0);
    this.lpL = 0; this.lpR = 0;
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
      const was = this.mono || this.chord;
      if (m.mode !== undefined) this.mono = m.mode === "mono";
      if (m.arp !== undefined) {
        this.chord = m.arp === "chord";
        this.arpSet = ARPS[m.arp] || null;
      }
      if (was !== (this.mono || this.chord)) this.releaseAll();
      if (m.int2 !== undefined) this.int2 = INT2[m.int2] || 0;
      if (m.oct3 !== undefined) this.oct3 = OCT3[m.oct3] || 1;
      if (m.wave !== undefined) this.table = WAVES[m.wave] || WAVES.triangle;
      if (m.noise !== undefined) {
        const s = m.noise === "short";
        // A register left in one of the short loop's side orbits would play
        // the wrong pitch: a change of mode starts it over.
        if (s !== this.shortN) for (const v of this.voices) v.lfsr = 1;
        this.shortN = s;
      }
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  glideTo(v, freq, glide) {
    v.logT = Math.log2(freq);
    if (glide <= 0) { v.logF = v.logT; v.glideC = 1; }
    else v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
  }

  start(v, ev) {
    v.id = ev.id; v.held = true; v.vel = ev.vel;
    if (v.stage === 0) { v.p1 = 0; v.p2 = 0; v.p3 = 0; v.pn = 0; v.lfsr = 1; v.env = 0; v.g = 0; v.gn = 0; }
    v.stage = 1; v.nenv = 1;
    v.t = 0; v.frame = 0; v.arpN = 0; v.arpI = 0;
    v.vibP = 0; v.vib = 0; v.walkP = 0; v.walk = 0;
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    if (this.mono || this.chord) {
      const v = this.voices[0];
      if (this.stkN >= STACK) {
        this.stkId.copyWithin(0, 1); this.stkF.copyWithin(0, 1); this.stkN--;
      }
      this.stkId[this.stkN] = ev.id; this.stkF[this.stkN] = ev.freq; this.stkN++;
      this.cycDirty = true;
      const legato = v.held && v.stage !== 0;
      if (this.chord) {
        // The rest of a chord (strummed or not) joins it; a later note is new.
        if (legato && v.t < 0.04 * this.sr) { v.vel = Math.max(v.vel, ev.vel); return; }
        this.start(v, ev);
        return;
      }
      if (legato) {
        // Legato: slide there, no new envelope, no new sweep.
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
    if (this.mono || this.chord) {
      let j = -1;
      for (let i = 0; i < this.stkN; i++) if (this.stkId[i] === id) { j = i; break; }
      if (j < 0) return;
      const wasTop = j === this.stkN - 1;
      this.stkId.copyWithin(j, j + 1, this.stkN); this.stkF.copyWithin(j, j + 1, this.stkN);
      this.stkN--;
      this.cycDirty = true;
      const v = this.voices[0];
      if (this.stkN === 0) v.held = false;
      else if (wasTop && !this.chord) {
        // Back to the note still held.
        this.glideTo(v, this.stkF[this.stkN - 1], this.glideSec);
        v.id = this.stkId[this.stkN - 1];
      }
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  // The chord the arp cycles, low to high. Read once every event of the block
  // is in, and not when the last note goes: a tail keeps the chord it had.
  gather() {
    this.cycDirty = false;
    if (this.stkN === 0) return;
    this.cycN = this.stkN;
    for (let i = 0; i < this.stkN; i++) {
      const f = Math.log2(this.stkF[i]);
      let j = i - 1;
      while (j >= 0 && this.cyc[j] > f) { this.cyc[j + 1] = this.cyc[j]; j--; }
      this.cyc[j + 1] = f;
    }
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
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }
      if (this.cycDirty) this.gather();

      const shape = P.shape.length > 1 ? P.shape[base] : P.shape[0];
      const tone = P.tone.length > 1 ? P.tone[base] : P.tone[0];
      const vibK = P.vib.length > 1 ? P.vib[base] : P.vib[0];
      const L1 = kv(P.osc1), L2 = kv(P.osc2), L3 = kv(P.osc3);
      // The noise is squared, as the hellsine's is, for the slider's default.
      const L4 = kv(P.osc4) * kv(P.osc4);
      const duty2 = kv(P.duty2), pwm = kv(P.pwm), nlen = kv(P.nlen);
      const sweep = kv(P.sweep), echo = kv(P.echo), sus = kv(P.sus);

      const attC = 1 - Math.exp(-1.6 / (0.0005 * Math.pow(2000, kv(P.atk)) * sr2));   // 0.5ms..1s
      const decC = Math.exp(-4 / (0.02 * Math.pow(100, kv(P.decay)) * sr2));          // 20ms..2s
      const relC = Math.exp(-4 / (0.01 * Math.pow(200, kv(P.rel)) * sr2));            // 10ms..2s
      const nC = nlen >= 0.99 ? 1 : Math.exp(-4 / (0.01 * Math.pow(100, nlen) * sr2)); // 10ms..1s
      const gC = 1 - Math.exp(-1 / (0.0003 * sr2));
      const swSec = 0.01 * Math.pow(100, kv(P.swt));                                  // 10ms..1s
      const arpFrames = Math.round(10 - 9 * kv(P.arpr));                              // 6..60Hz
      const vibInc = (3 + 9 * kv(P.vibr)) / FRAME;                                    // 3..12Hz
      const vibWait = kv(P.vibw);                                                     // 0..1s
      const walkInc = pwm > 0 ? 2 * Math.pow(30, pwm) / FRAME : 0;                    // 2..60 steps/s
      const ratio2 = Math.pow(2, (this.int2 + 0.5 * kv(P.det)) / 12);
      const oct3 = this.oct3, table = this.table, tap = this.shortN ? 6 : 1;
      // Only as wide as the quieter pulse allows, or one alone would sit left.
      const wide = L1 + L2 > 0 ? kv(P.width) * 2 * Math.min(L1, L2) / (L1 + L2) : 0;

      const M = this.busM, S = this.busS;
      for (let i = 0; i < blk * 2; i++) { M[i] = 0; S[i] = 0; }
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        // ---- once a frame: the arp, the vibrato, the duty's walk ----
        const fr = Math.floor(v.t * FRAME / sr);
        if (fr > v.frame) {
          v.frame = fr;
          if (++v.arpN >= arpFrames) { v.arpN = 0; v.arpI++; }
          v.vibP += vibInc; if (v.vibP >= 1) v.vibP -= 1;
          const since = v.t / sr - vibWait;
          const depth = since <= 0 ? 0 : Math.min(1, since / 0.15) * vibK * vibK;
          const tri = v.vibP < 0.25 ? 4 * v.vibP : (v.vibP < 0.75 ? 2 - 4 * v.vibP : 4 * v.vibP - 4);
          v.vib = depth * tri;                              // up to a semitone
          if (walkInc > 0) {
            v.walkP += walkInc;
            while (v.walkP >= 1) { v.walkP -= 1; v.walk = (v.walk + 1) % 14; }
          } else v.walk = 0;
        }
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        let semis = v.vib;
        let logF = v.logF;
        if (this.chord && vi === 0 && this.cycN > 0) logF = this.cyc[v.arpI % this.cycN];
        else if (this.arpSet) semis += this.arpSet[v.arpI % this.arpSet.length];
        const swLeft = 1 - v.t / sr / swSec;
        if (swLeft > 0) semis += 48 * sweep * swLeft;
        const f = Math.min(0.45 * sr, Math.pow(2, logF + semis / 12));
        v.t += blk;

        const d1 = dutyAt(shape, v.walk), d2 = dutyAt(duty2, v.walk);
        const dt1 = f / sr2, dt2 = Math.min(0.45, f * ratio2 / sr2), dt3 = Math.min(0.45, f * oct3 / sr2);
        const dn = Math.min(16, f * 93 / sr2);
        const lvl = 0.245 * (0.3 + 0.7 * v.vel);
        for (let i = 0; i < blk * 2; i++) {
          // ---- the volume, in sixteen steps ----
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) { v.env = sus + (v.env - sus) * decC; }
          if (!v.held && v.stage !== 3 && v.stage !== 0) v.stage = 3;
          if (v.stage === 3) v.env *= relC;
          v.nenv *= nC;
          const e = Math.round(v.env * 15) / 15;
          v.g += (e - v.g) * gC;
          v.gn += (Math.round(v.env * v.nenv * 15) / 15 - v.gn) * gC;
          if (v.stage === 3 && e === 0 && v.g < 1e-5) { v.stage = 0; v.env = 0; v.held = false; break; }

          // ---- the channels, each averaged over the sample ----
          let a = v.p1, b = a + dt1; if (b >= 1) b -= 1; v.p1 = b;
          const s1 = L1 * (pulseInt(d1, b) - pulseInt(d1, a)) / dt1;
          a = v.p2; b = a + dt2; if (b >= 1) b -= 1; v.p2 = b;
          const s2 = L2 * (pulseInt(d2, b) - pulseInt(d2, a)) / dt2;
          a = v.p3; b = a + dt3; if (b >= 1) b -= 1; v.p3 = b;
          const s3 = L3 * 1.7 * (waveInt(table, b) - waveInt(table, a)) / dt3;
          let s4 = 0;
          if (L4 > 0) {
            let left = dn, acc = 0;
            while (v.pn + left >= 1) {
              const part = 1 - v.pn;
              acc += part * (v.lfsr & 1 ? 1 : -1);
              left -= part; v.pn = 0;
              const bit = (v.lfsr ^ (v.lfsr >> tap)) & 1;
              v.lfsr = (v.lfsr >> 1) | (bit << 14);
            }
            acc += left * (v.lfsr & 1 ? 1 : -1);
            v.pn += left;
            s4 = L4 * 1.3 * acc / dn;
          }
          M[i] += ((s1 + s2 + s3) * v.g + s4 * v.gn) * lvl;
          S[i] += (s1 - s2) * v.g * lvl;
        }
      }

      // Nothing sounding and the echoes run out: digital silence.
      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > (echo > 0 ? 6 : 0.3) * sr) {
          if (!this.clean) { this.reset(); this.clean = true; }
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else { this.quiet = 0; this.clean = false; }

      // ---- decimate, spread, tone, echo ----
      const fc = Math.min(0.45 * sr, 1000 * Math.pow(2, 4.5 * tone));                 // 1k..22k
      const ta = 1 - Math.exp(-TAU * fc / sr);
      const eTgt = (0.04 + 0.46 * kv(P.echot)) * sr;                                  // 40..500ms
      if (this.eT === 0) this.eT = eTgt;
      const eC = 1 - Math.exp(-1 / (0.05 * sr));
      const eMix = 0.6 * echo, eFb = 0.5 * echo;
      for (let i = 0; i < blk; i++) {
        const m = this.decimate(this.zM, M[i * 2], M[i * 2 + 1]);
        const s = this.decimate(this.zS, S[i * 2], S[i * 2 + 1]) * wide;
        this.lpL += (m + s - this.lpL) * ta;
        this.lpR += (m - s - this.lpR) * ta;
        let l = this.lpL, r = this.lpR;
        this.eT += (eTgt - this.eT) * eC;
        let rp = this.eW - this.eT; if (rp < 0) rp += this.eLen;
        const i0 = rp | 0, i1 = i0 + 1 >= this.eLen ? 0 : i0 + 1, fx = rp - i0;
        const dl = this.eL[i0] + (this.eL[i1] - this.eL[i0]) * fx;
        const dr = this.eR[i0] + (this.eR[i1] - this.eR[i0]) * fx;
        // The echoes swap sides, so a wide lead's repeat answers it.
        this.eL[this.eW] = l + dr * eFb;
        this.eR[this.eW] = r + dl * eFb;
        this.eW = this.eW + 1 >= this.eLen ? 0 : this.eW + 1;
        l += dr * eMix; r += dl * eMix;
        oL[base + i] = knee(l);
        if (oR) oR[base + i] = knee(r);
      }
    }
    return true;
  }
}

registerProcessor("cartridge", CartridgeProcessor);
`;

/** The processor source, for test/cartridge.test.js, which evaluates it
 *  against the worklet globals a test stubs, as hellsine.test.js does. */
export function cartridgeProcessorSource() { return CARTRIDGE_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadCartridgeWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([CARTRIDGE_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function cartridgeReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `crt` + short key -> `cartridge_<short>` / `cartridge.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { CARTRIDGE_MOD_KEYS, CARTRIDGE_SEL_KEYS } from "./engineData.js";
export {
  CARTRIDGE_NUM_CTLS, CARTRIDGE_SEL_CTLS, CARTRIDGE_MOD_KEYS, CARTRIDGE_NUM_KEYS, CARTRIDGE_SEL_KEYS,
  CARTRIDGE_MOD_RANGE, CARTRIDGE_MOD_LABELS, CARTRIDGE_DEFAULTS, cartridgeFromUnit,
  CARTRIDGE_TONE_NAMES, cartridgeToneDescription, cartridgeTone, CARTRIDGE_ARP_TIPS,
} from "./engineData.js";

const SEL = new Set(CARTRIDGE_SEL_KEYS);

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the cartridge voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildCartridgeVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!cartridgeReady(ctx)) { loadCartridgeWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "cartridge",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("cartridge worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "shape", timb: "tone", morph: "vib", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of CARTRIDGE_MOD_KEYS) PARAM_OF[`crt${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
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
