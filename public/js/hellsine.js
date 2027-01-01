// ---- hellsine: a sine torn through a pedal chain -----------------------------
// The industrial-metal synth sound, where the source is nothing but a sine
// wave and everything that makes it enormous is what it is run through: a
// folder, a stack of fuzz, a crusher, a loop of feedback around the drive and
// a hard gate that makes every stop dead silent. Named for what it does, like
// the other emulators; not a model of any particular pedalboard.
//
//   SINE ──┐
//   SUB  ──┼─ FOLD ─▶ VCA (ADSR) ─┐   x6 voices (or one, mono, gliding)
//   OCT  ──┤  (per voice)        │   ◀── DIVE: the pitch falls into the note
//   NOISE ─┘                     ▼
//          Σ ─▶ + ◀── CHAOS (bandpassed feedback, gated by the input)
//               │
//               ▼
//            DRIVE (fuzz x2 / clip / rectify, bias, 2x) ─▶ CRUSH ─▶ TONE ─▶ GATE ─▶ WIDTH ─▶ L/R
//
// - **The source is sines and only sines**: the note, an octave under, an
//   octave over (the osc-mix row), plus a little noise. Clean, it is the
//   purest thing in the app. Every harmonic heard comes from the chain.
// - **The fold is per voice, before the VCA**: each voice's sum is wrapped
//   back on itself through a sine, the more the further the knob, so a chord
//   stays a chord into the drive rather than folding into one blur.
// - **The drive is on the summed voices**, as on a pedalboard: a chord
//   intermodulates, a release tail falls out of it. Three stages (`stage`):
//   two asymmetric fuzzes stacked, a hard clipper, or an octave fuzz that
//   folds the wave about zero. `bias` pushes the fuzz off centre, which is
//   the even harmonics at a little and a starved, sputtering fuzz at a lot.
//   A 0.3 sine keeps its peak however far the drive is turned, so the drive
//   is a character knob, not a volume knob (a square has more RMS than a
//   sine of the same peak, so it reads a few dB louder flat out).
// - **Chaos is feedback around the drive**: what came out is bandpassed and
//   put back in front of it. Past about half the knob it screams. The loop is
//   scaled by an envelope of the input, so silence in is silence out and it
//   can never howl on by itself between notes.
// - **The gate is after everything**: a noise gate with hysteresis. With
//   the drive up, a released note's tail is still loud; the gate cuts it, so
//   a riff of short steps is chugs with dead air between them.
// - **The dive** is a pitch envelope: every new note starts up to two
//   octaves above and falls into place, exponentially, over 5ms to 1s.
// - **Mono mode** is one voice, last note wins, a note arriving while
//   another is held slides there (the track's glide; without one it steps)
//   and does not retrigger the envelope or the dive; letting go returns to
//   the note still held.
// - **The width is mono-safe**: a side signal from three short allpasses is
//   added to L and taken from R.
// - **Reasoned, not measured** against any pedal or recording.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const HELLSINE_PROCESSOR_SOURCE = `
const NV = 6;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;

// A rational tanh: within 1% of the real one to |x| 2.5, pinned past 3.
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
// The drive stages. s: 0 fuzz, 1 clip, 2 rectify. g the gain, b the bias,
// e the input's peak envelope (the octave fuzz centres its rectified wave on
// it, so the octave survives being clipped to a square).
function stageFn(s, x, g, b, e) {
  if (s === 1) {
    const y = (x + b) * g;
    return y > 1 ? 1 : (y < -1 ? -1 : y);
  }
  if (s === 2) {
    const r = (x < 0 ? -x : x) - 0.6366 * e;
    return 0.8 * tanhA((r + b) * g * 1.5) + 0.2 * tanhA(x * g);
  }
  const y1 = tanhA((x + b) * g) - tanhA(b * g);
  return tanhA(1.8 * y1) * 1.0527;
}
// What a stage does to the level of a 0.2 sine: its output's RMS about its
// own mean, from 24 points of one period. The drive is divided by it, so the
// knob changes the character and not the loudness.
function stageRms(s, g, b) {
  let m = 0, q = 0;
  for (let i = 0; i < 24; i++) {
    const y = stageFn(s, 0.2 * Math.sin(TAU * (i + 0.5) / 24), g, b, 0.2);
    m += y; q += y * y;
  }
  m /= 24;
  const v = q / 24 - m * m;
  return Math.sqrt(v > 1e-9 ? v : 1e-9);
}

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
    this.ph = 0;                          // the note's phase, 0..1
    this.phSub = 0;                       // the sub's, an octave under
    this.env = 0; this.stage = 0;         // 0 idle 1 attack 2 decay 3 release
    this.logF = Math.log2(130.81); this.logT = this.logF; this.glideC = 1;
    this.dive = 0;                        // semitones above the note, falling
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class HellsineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "k-rate" });
    return [
      // The four track sliders: drive / tone / fold / decay.
      a("drive", 0.5), a("tone", 0.5), a("fold", 0.5), k("decay", 0.4),
      // The mixer: the sine, the sub, the octave, the noise.
      k("osc1", 0.55), k("osc2", 0.45), k("osc3", 0.35), k("osc4", 0.4),
      // The panel.
      k("dive", 0), k("divet", 0.3), k("crush", 0), k("chaos", 0), k("bias", 0.2),
      k("gate", 0), k("width", 0.3), k("atk", 0.05), k("sus", 0.8), k("rel", 0.3),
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
    this.diveSemis = 0;
    this.mono = false;
    this.stageSel = 0;
    // Mono's held notes, oldest first: ids and frequencies.
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.bus = new Float64Array(BLK * 2);
    this.out1 = new Float64Array(BLK);
    this.key1 = new Float64Array(BLK);    // the gate's key: the input's level
    // The decimator: a 2-pole Butterworth at 0.45 sr, from 2x.
    const wc = Math.tan(Math.PI * 0.45 * sr / this.sr2);
    const kk = Math.SQRT2 * wc, w2 = wc * wc, a0 = 1 + kk + w2;
    this.db0 = w2 / a0; this.db1 = 2 * this.db0; this.db2 = this.db0;
    this.da1 = (2 * (w2 - 1)) / a0; this.da2 = (1 - kk + w2) / a0;
    // The feedback loop's bandpass: a TPT SVF at 1.1kHz, Q 3, at 2x.
    const gf = Math.tan(Math.PI * 1100 / this.sr2), kq = 1 / 3;
    this.fa1 = 1 / (1 + gf * (gf + kq)); this.fa2 = gf * this.fa1; this.fa3 = gf * this.fa2;
    // The width's three allpasses (1.3 / 2.1 / 3.1ms, g 0.5).
    this.apLen = [Math.round(0.0013 * sr), Math.round(0.0021 * sr), Math.round(0.0031 * sr)];
    this.apBuf = this.apLen.map(n => new Float64Array(n));
    this.reset();
    this.quiet = 0;
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  reset() {
    this.dx1 = 0; this.dx2 = 0; this.dy1 = 0; this.dy2 = 0;
    this.dcX = 0; this.dcY = 0;
    this.fb = 0; this.ic1 = 0; this.ic2 = 0; this.inEnv = 0;
    this.crPh = 0; this.crHeld = 0;
    this.t1 = 0; this.t2 = 0;
    this.gEnv = 0; this.gGain = 1; this.gOpen = true;
    this.apW = [0, 0, 0];
    for (const b of this.apBuf) b.fill(0);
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
      if (m.mode !== undefined) {
        const mono = m.mode === "mono";
        if (mono !== this.mono) { this.mono = mono; this.stkN = 0; this.releaseAll(); }
      }
      if (m.stage !== undefined) this.stageSel = m.stage === "clip" ? 1 : (m.stage === "rectify" ? 2 : 0);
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
    // An envelope retriggers from where it is; the dive starts over.
    v.id = ev.id; v.held = true; v.vel = ev.vel;
    v.dive = this.diveSemis;
    if (v.stage === 0) { v.ph = 0; v.phSub = 0; }
    v.stage = 1;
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
        // Legato: slide there, no new envelope, no new dive.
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
      if (!wasTop) return;
      if (this.stkN > 0) {
        // Back to the note still held.
        this.glideTo(v, this.stkF[this.stkN - 1], this.glideSec);
        v.id = this.stkId[this.stkN - 1];
      } else v.held = false;
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  releaseAll() {
    this.stkN = 0;
    for (const v of this.voices) v.held = false;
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
      this.diveSemis = 24 * kv(P.dive);
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }

      const drv = P.drive.length > 1 ? P.drive[base] : P.drive[0];
      const tone = P.tone.length > 1 ? P.tone[base] : P.tone[0];
      const fold = P.fold.length > 1 ? P.fold[base] : P.fold[0];
      const decay = kv(P.decay);
      const L1 = kv(P.osc1), L2 = kv(P.osc2), L3 = kv(P.osc3), L4 = kv(P.osc4);
      const divet = kv(P.divet), crush = kv(P.crush), chaos = kv(P.chaos);
      const bias = kv(P.bias), gate = kv(P.gate), width = kv(P.width);
      const atk = kv(P.atk), sus = kv(P.sus), rel = kv(P.rel);

      // ---- the envelope's rates, shared by every voice (at 2x) ----
      const tAtt = 0.001 * Math.pow(10, 3 * atk);         // 1ms..1s
      const tDec = 0.05 + 2 * decay;                      // 50ms..2.05s
      const tRel = 0.005 * Math.pow(400, rel);            // 5ms..2s
      const attC = 1 - Math.exp(-1.6 / (tAtt * sr2));
      const decC = Math.exp(-4 / (tDec * sr2));
      const relC = Math.exp(-4 / (tRel * sr2));
      const diveK = Math.exp(-blk / (0.005 * Math.pow(200, divet) * sr));

      // The noise is squared, as the contagion's is: the slider's 0.4
      // default would hiss through the drive otherwise.
      const Ln = L4 * L4 * 0.25;
      const foldMix = fold * 5 > 1 ? 1 : fold * 5;
      const foldG = 1 + 6 * fold * fold;

      const bus = this.bus;
      for (let i = 0; i < blk * 2; i++) bus[i] = 0;
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        const f = Math.pow(2, v.logF + v.dive / 12);
        v.dive *= diveK; if (v.dive < 1e-3) v.dive = 0;
        const dt = f / sr2, dts = dt * 0.5;
        const lvl = 0.3 * (0.35 + 0.65 * v.vel);
        for (let i = 0; i < blk * 2; i++) {
          // ---- the envelope ----
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) { v.env = sus + (v.env - sus) * decC; }
          if (!v.held && v.stage !== 3 && v.stage !== 0) v.stage = 3;
          if (v.stage === 3) { v.env *= relC; if (v.env < 1e-5) { v.env = 0; v.stage = 0; } }

          // ---- the sines ----
          let p = v.ph + dt; if (p >= 1) p -= 1; v.ph = p;
          let q = v.phSub + dts; if (q >= 1) q -= 1; v.phSub = q;
          let s = L1 * Math.sin(TAU * p) + L2 * Math.sin(TAU * q) + L3 * Math.sin(2 * TAU * p)
                + (Math.random() * 2 - 1) * Ln;
          // ---- the fold ----
          if (fold > 0) s += (Math.sin(s * foldG * 1.5707963267948966) - s) * foldMix;
          bus[i] += s * v.env * lvl;
        }
        if (v.stage === 0) v.held = false;
      }

      // ---- the chain at 2x: chaos into the drive, then decimate ----
      const st = this.stageSel;
      const g = Math.pow(10, 2.2 * drv);                  // up to 44dB
      const b = 0.08 * bias;
      // A square has more RMS than a sine of its peak: a little is let
      // through, so a driven note reads a couple of dB hotter, as it does.
      const norm = 0.1414 / stageRms(st, g, b) * (1 + 0.25 * drv);
      const fbAmt = 1.6 * chaos * chaos;
      const envRel = Math.exp(-1 / (0.05 * sr2));
      const o1 = this.out1;
      for (let i = 0; i < blk; i++) {
        let y = 0;
        for (let os = 0; os < 2; os++) {
          let x = bus[i * 2 + os];
          const ax = x < 0 ? -x : x;
          this.inEnv = ax > this.inEnv ? ax : this.inEnv * envRel;
          if (fbAmt > 0) {
            // The loop: what came out, bandpassed, back in front.
            const v3 = this.fb - this.ic2;
            const v1 = this.fa1 * this.ic1 + this.fa2 * v3;
            const v2 = this.ic2 + this.fa2 * this.ic1 + this.fa3 * v3;
            this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
            const gateIn = this.inEnv * 10 > 1 ? 1 : this.inEnv * 10;
            x += tanhA(v1 * 2) * fbAmt * 0.3 * gateIn;
          }
          const xn = stageFn(st, x, g, b, this.inEnv) * norm;
          this.fb = xn;
          y = this.db0 * xn + this.db1 * this.dx1 + this.db2 * this.dx2 - this.da1 * this.dy1 - this.da2 * this.dy2;
          this.dx2 = this.dx1; this.dx1 = xn;
          this.dy2 = this.dy1; this.dy1 = y;
        }
        const dz = y - this.dcX + 0.9995 * this.dcY;
        this.dcX = y; this.dcY = dz;
        o1[i] = dz;
        this.key1[i] = this.inEnv;
      }

      // Nothing sounding and the tails run out: digital silence, and the
      // states let go rather than left ringing down into denormals.
      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > 0.25 * sr) {
          if (this.quiet - blk <= 0.25 * sr) this.reset();
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else this.quiet = 0;

      // ---- crush, tone, gate, width at 1x ----
      const crMix = crush * 5 > 1 ? 1 : crush * 5;
      const crRate = Math.pow(2, -6 * crush);             // down to sr / 64
      const step = 2 / Math.pow(2, 16 - 12 * crush);      // 16 bits down to 4
      const fc = Math.min(0.45 * sr, 300 * Math.pow(2, 6.5 * tone));
      const ta = 1 - Math.exp(-TAU * fc / sr);
      // Keyed on the input, before the drive, as a gate in front of a
      // high-gain amp is: a driven tail is loud all the way down, the sine
      // feeding it is not. -66dB at the bottom of the knob, -20dB at the top.
      const thr = gate > 0 ? Math.pow(10, (-66 + 46 * gate) / 20) : 0;
      const gOpenC = 1 - Math.exp(-1 / (0.001 * sr)), gShutC = 1 - Math.exp(-1 / (0.012 * sr));
      const side = 0.6 * width;
      for (let i = 0; i < blk; i++) {
        let y = o1[i];
        if (crush > 0) {
          this.crPh += crRate;
          if (this.crPh >= 1) { this.crPh -= 1; this.crHeld = Math.round(y / step) * step; }
          y += (this.crHeld - y) * crMix;
        }
        this.t1 += (y - this.t1) * ta;
        this.t2 += (this.t1 - this.t2) * ta;
        y = this.t2;
        if (thr > 0) {
          this.gEnv = this.key1[i];
          if (this.gOpen) { if (this.gEnv < thr * 0.5) this.gOpen = false; }
          else if (this.gEnv > thr) this.gOpen = true;
          const tgt = this.gOpen ? 1 : 0;
          this.gGain += (tgt - this.gGain) * (tgt > this.gGain ? gOpenC : gShutC);
          y *= this.gGain;
        } else { this.gGain = 1; this.gOpen = true; }
        let l = y, r = y;
        if (side > 0) {
          let s = y;
          for (let k = 0; k < 3; k++) {
            const buf = this.apBuf[k], w = this.apW[k];
            const d = buf[w];
            const u = s + 0.5 * d;
            buf[w] = u;
            s = d - 0.5 * u;
            this.apW[k] = w + 1 >= this.apLen[k] ? 0 : w + 1;
          }
          l = y + s * side; r = y - s * side;
        }
        oL[base + i] = knee(l * 0.9);
        if (oR) oR[base + i] = knee(r * 0.9);
      }
    }
    return true;
  }
}

registerProcessor("hellsine", HellsineProcessor);
`;

/** The processor source, for test/hellsine.test.js, which evaluates it
 *  against the worklet globals a test stubs, as oracle.test.js does. */
export function hellsineProcessorSource() { return HELLSINE_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadHellsineWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([HELLSINE_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function hellsineReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `hsn` + short key -> `hellsine_<short>` / `hellsine.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { HELLSINE_MOD_KEYS } from "./engineData.js";
export {
  HELLSINE_NUM_CTLS, HELLSINE_SEL_CTLS, HELLSINE_MOD_KEYS, HELLSINE_NUM_KEYS, HELLSINE_SEL_KEYS,
  HELLSINE_MOD_RANGE, HELLSINE_MOD_LABELS, HELLSINE_DEFAULTS, hellsineFromUnit,
  HELLSINE_TONE_NAMES, hellsineToneDescription, hellsineTone, HELLSINE_STAGE_TIPS,
} from "./engineData.js";

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the hellsine voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildHellsineVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!hellsineReady(ctx)) { loadHellsineWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "hellsine",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("hellsine worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "drive", timb: "tone", morph: "fold", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of HELLSINE_MOD_KEYS) PARAM_OF[`hsn${k}`] = k;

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
      if (key === "hsnmode")  { post({ type: "set", mode: String(val) }); return; }
      if (key === "hsnstage") { post({ type: "set", stage: String(val) }); return; }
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
