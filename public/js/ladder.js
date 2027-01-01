// ---- ladder: the two-oscillator semi-modular --------------------------------
// A model of the Moog Grandmother's signal path. It was a model of the
// Minimoog (three oscillators, two contours) and before that three Tone
// oscillators into a waveshaper; songs from both are migrated on the way in
// (sessionFormat.js).
//
//   OSC 1 ──┬────────┐
//     │sync │lin fm  ├─ MIXER ─▶ LADDER VCF ─▶ VCA ─▶ HIGHPASS ─▶ SPRING ─▶ out
//     ▼     ▼        │ (overloads) ▲ 24dB/oct  ▲      1-pole      REVERB
//   OSC 2 ───────────┤             │           │
//   NOISE ───────────┘             └── ADSR ───┘  (one envelope, both jobs)
//
//   MODULATION (sine saw ramp square s/h, 0.07Hz..1.3kHz) × MOD WHEEL
//      ├─ pitch amt ─▶ osc 1 + 2, or osc 2 alone
//      ├─ cutoff amt ─▶ filter
//      └─ pulse width amt ─▶ the square and the narrow pulse
//
// - **Two oscillators, four waves**: triangle, saw, square and a narrow pulse
//   (17%, which is what the machine measures, not the 25% its manual says),
//   polyBLEP on every edge. Osc 2 tunes ±7 semitones, continuous.
// - **Hard sync** restarts osc 2 at every cycle of osc 1, with the step it
//   makes band-limited at the instant it happens, and widens osc 2's tuning
//   knob to ±21 semitones (the manual: "greatly increased", no figure). Osc 2's output runs one
//   2x sample late so the sample before the step can be corrected too.
// - **One envelope.** The ADSR moves the filter (envelope amount, up to five
//   octaves, either way) and opens the VCA. The VCA switch on "gate" (KB RLS
//   on the panel) has the VCA follow the key instead, letting go at the
//   release time, which leaves the envelope to the filter alone. On "drone" a
//   note opens the VCA and it stays open: the next note only moves the pitch
//   and fires the envelope at the filter. Always mono, whatever the mode says
//   (six latched voices would never come back), and let go by a stop, a mute,
//   a section with no notes in it, or leaving drone.
// - **The modulation section is one free-running oscillator** for the whole
//   machine, up to audio rates, and nothing of it is heard until the wheel is
//   up: each amount knob is the most the wheel can reach. The pitch, the
//   cutoff and the width all follow it sample by sample, so 200Hz on the
//   cutoff is filter FM.
// - **The patch cables** that players leave in are knobs: envelope to osc 2's
//   pitch (with sync on, the sync sweep) and osc 1 to osc 2's linear FM.
// - **The mixer overloads**, softly and unevenly (it is a CP3, which clips one
//   side before the other), and then so does the filter's input pair.
// - **The filter is a feedback ladder with the saturator inside the loop**:
//   four one-pole stages, the resonance fed back through a tanh, 2x
//   oversampled. It loses passband as the emphasis climbs (1/(1+k) at DC); a
//   quarter of the loss is clawed back, filterModels.js's `fat` figure. The
//   whistle past about three quarters of the knob is the loop's own.
// - **The spring** is two dispersive delay loops: a chain of stretched
//   allpasses makes the lows arrive before the highs, which is the chirp.
//   After the VCA, so a note's tail rings on.
// - **Mono is the machine**: last-note priority by default (low and high are
//   its other two), single trigger unless told otherwise, the track's glide.
//   Poly is six of them, for the chords a step can already carry, into one
//   spring.
// - **Velocity is a level.**
//
// The panel is `ldr` + a short key, which spells its LFO target
// (`ladder_<short>`) and its automation lane (`ladder.<short>`). The bank's
// keys predate the prefix (`osc1wave`, `osc2freq`, `noise`...) and keep their
// spelling. The four track sliders are CUTOFF / RESONANCE / ENV AMOUNT / DECAY.

const LADDER_PROCESSOR_SOURCE = `
const BLK = 16;       // control-block size, at the host rate
const NV = 6;         // voices in poly mode
const QCAP = 1024;

// A rational tanh: within 1% of the real one to |x| 2.5 and pinned at the
// rails past 3. Five of these run per sub-sample per voice.
function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// 2^x for the pitch modulation: within 0.4 cents to |x| 1 octave.
function exp2s(x) {
  const u = x * 0.6931471805599453;
  return 1 + u * (1 + u * (0.5 + u * (0.16666667 + u * (0.04166667 + u * 0.00833333))));
}
// polyBLEP corrector for a discontinuity at phase 0.
function blep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

// ---- the event queue ------------------------------------------------------
// The same allocation-free queue as siege.js / subbass.js: parallel typed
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
  // Everything but the notes due from limit on: what is already on its way
  // before then still sounds.
  dropNotesFrom(limit) {
    const h = this.head, end = h + this.len;
    let w = h;
    for (let r = h; r < end; r++) {
      if (this.off[r] === 1 || this.at[r] < limit) { if (w !== r) this._move(w, r); w++; }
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

// ---- the waves --------------------------------------------------------------
const W_TRI = 0, W_SAW = 1, W_SQR = 2, W_PULSE = 3;
const PW = [0, 0, 0.5, 0.17];
function naive(kind, p, pw) {
  if (kind === W_SAW) return 2 * p - 1;
  if (kind === W_TRI) return 1 - 4 * Math.abs(p - 0.5);
  return (p < pw ? 1 : -1) - (2 * pw - 1);        // the pulse's own DC, taken off
}
function wave(kind, p, dt, pw) {
  const s = naive(kind, p, pw);
  if (kind === W_TRI) return s;
  if (kind === W_SAW) return s - blep(p, dt);
  let p2 = p - pw; if (p2 < 0) p2 += 1;
  return s + blep(p, dt) - blep(p2, dt);
}

const KBD = { off: 0, "1/2": 0.5, full: 1 };
const PRIO = { last: 0, low: 1, high: 2 };
const M_SINE = 0, M_SAW = 1, M_RAMP = 2, M_SQR = 3, M_SH = 4;

// The CP3 mixer's curve: a tanh held off centre, so one side clips first, with
// the offset taken back off and unity gain for a small signal.
const CPG = 0.7, CPO = 0.12, CP0 = tanhA(CPO), CPN = 1 / (CPG * (1 - CP0 * CP0));
function cp3(x) { return (tanhA(x * CPG + CPO) - CP0) * CPN; }

// ---- the spring ---------------------------------------------------------------
// One spring: a delay loop with a chain of stretched first-order allpasses in
// it. Each pass smears the spectrum a little further, lows first, up to the
// chain's transition near 4.3kHz; the loop's lowpass takes off what is above.
const AP_N = 28;
class Spring {
  constructor(sr, sec, a, fb) {
    this.K = Math.max(1, Math.round(sr / 8600));
    this.st = new Float64Array(AP_N * this.K); this.ix = 0;
    this.buf = new Float64Array(Math.round(sec * sr)); this.w = 0;
    this.a = a; this.fb = fb;
    this.lc = 1 - Math.exp(-2 * Math.PI * 4600 / sr);
    this.l1 = 0; this.l2 = 0;
  }
  clear() { this.st.fill(0); this.buf.fill(0); this.l1 = 0; this.l2 = 0; }
  run(x) {
    const st = this.st, K = this.K, a = this.a, ix = this.ix;
    const d = this.buf[this.w];
    this.l1 += (d - this.l1) * this.lc; this.l2 += (this.l1 - this.l2) * this.lc;
    let y = x - this.fb * this.l2;
    for (let i = ix, e = AP_N * K; i < e; i += K) {
      const s = st[i], v = y - a * s;
      y = a * v + s; st[i] = v;
    }
    this.ix = ix + 1 === K ? 0 : ix + 1;
    this.buf[this.w] = y;
    this.w = this.w + 1 === this.buf.length ? 0 : this.w + 1;
    return this.l2;
  }
}

class Voice {
  constructor() {
    this.ph1 = 0; this.ph2 = 0; this.o2 = 0;
    this.drift = new Float64Array(2);     // the walk, in units of the drift span
    this.driftT = new Float64Array(2);
    this.s = new Float64Array(4);         // the four ladder stages
    this.fb = 0;
    this.env = 0; this.stage = 0;         // the ADSR: 0 idle 1 atk 2 dec 3 rel
    this.vca = 0; this.on = false;        // the amplifier's own gain
    this.latched = false;                 // drone: the VCA is open, key or no key
    this.tail = false;                    // a drone let go, fading on its own VCA
    this.note = 60; this.logF = Math.log2(261.63); this.logT = this.logF; this.glideC = 1;
    this.id = 0; this.held = false; this.vel = 1; this.lvl = 1;
  }
  active() { return this.on; }
  reset() {
    this.s.fill(0); this.fb = 0; this.ph1 = 0; this.ph2 = 0; this.o2 = 0;
    this.env = 0; this.vca = 0;
  }
}

class LadderProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue = 0, maxValue = 1) => ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [
      // The four track sliders (cutoff / emphasis / envelope amount / decay).
      a("cutoff", 0.5), a("emphasis", 0.5), a("contour", 0.5), k("decay", 0.4),
      // The mixer.
      k("osc1", 0.55), k("osc2", 0.45), k("noise", 0), k("osc2freq", 0, -7, 7),
      // The panel.
      k("atk", 0.05), k("sus", 0.6), k("rel", 0.35),
      k("mod", 0), k("rate", 0.44), k("pitchamt", 0.05), k("cutamt", 0), k("pwamt", 0),
      k("env2", 0), k("fm", 0), k("hpf", 0), k("spring", 0),
      k("drift", 0.25), k("tune", 0, -1, 1),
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
    this.waves = [W_SAW, W_SAW];
    this.ranges = [0, 0];
    this.kbd = 0.5; this.sync = 0; this.envneg = 0; this.gate = 0; this.drone = 0; this.osc2only = 0;
    this.repick = false;
    this.mono = 0; this.prio = 0; this.multi = 0;
    this.modwave = M_SINE;
    this.glideSec = 0;
    // Mono mode's held notes, oldest first. A small fixed table: a sequencer
    // never holds more than a chord.
    this.heldN = new Float64Array(16); this.heldId = new Float64Array(16); this.heldF = new Float64Array(16);
    this.nHeld = 0;
    this.nz = new Float64Array(BLK * 2);   // the noise, one source, at 2x
    this.md = new Float64Array(BLK * 2);   // the modulation oscillator, at 2x
    this.mph = 0; this.sh = Math.random() * 2 - 1;
    // The 2x mix bus and its decimator (2-pole Butterworth at 0.45 sr).
    this.bus = new Float64Array(BLK * 2);
    const wc = Math.tan(Math.PI * 0.45 * sr / this.sr2);
    const kk = Math.SQRT2 * wc, w2 = wc * wc, a0 = 1 + kk + w2;
    this.db0 = w2 / a0; this.db1 = 2 * this.db0; this.db2 = this.db0;
    this.da1 = (2 * (w2 - 1)) / a0; this.da2 = (1 - kk + w2) / a0;
    this.dx1 = 0; this.dx2 = 0; this.dy1 = 0; this.dy2 = 0;
    this.dcX = 0; this.dcY = 0; this.hp = 0;
    this.springs = [new Spring(sr, 0.0331, 0.62, 0.88), new Spring(sr, 0.0413, 0.58, 0.86)];
    this.sphp = 0; this.sphpc = 1 - Math.exp(-2 * Math.PI * 200 / sr);
    this.springOn = false;
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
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
    } else if (m.type === "letgo") {
      // The drone ends here (a mute, a section it is not in).
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.dropNotesFrom(at);
      this.allOff = at;
    } else if (m.type === "set") {
      if (m.waves) for (let i = 0; i < 2; i++) if (m.waves[i] != null) this.waves[i] = m.waves[i] | 0;
      if (m.ranges) for (let i = 0; i < 2; i++) if (m.ranges[i] != null) this.ranges[i] = +m.ranges[i];
      if (m.kbd !== undefined) this.kbd = KBD[m.kbd] ?? 0.5;
      if (m.sync !== undefined) this.sync = m.sync ? 1 : 0;
      if (m.envneg !== undefined) this.envneg = m.envneg ? 1 : 0;
      if (m.gate !== undefined) this.gate = m.gate ? 1 : 0;
      if (m.drone !== undefined) {
        // Out of drone a latched note has no end coming, and into it a chord
        // has five voices too many: either way what is held is let go.
        const drone = m.drone ? 1 : 0;
        if (drone !== this.drone) this.releaseAll();
        this.drone = drone;
      }
      if (m.osc2only !== undefined) this.osc2only = m.osc2only ? 1 : 0;
      if (m.modwave !== undefined) this.modwave = m.modwave | 0;
      if (m.prio !== undefined) this.prio = PRIO[m.prio] ?? 0;
      if (m.multi !== undefined) this.multi = m.multi ? 1 : 0;
      if (m.glide !== undefined) this.glideSec = Math.max(0, +m.glide || 0);
      if (m.mono !== undefined) {
        const mono = m.mono ? 1 : 0;
        // Changing the keyboard lets everything go: a held note is the other
        // mode's.
        if (mono !== this.mono && !this.drone) this.releaseAll();
        this.mono = mono;
      }
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  // ---- the keyboard ---------------------------------------------------------
  glideTo(v, freq, glide) {
    v.logT = Math.log2(freq);
    if (glide > 0) v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
    else { v.logF = v.logT; v.glideC = 1; }
  }

  startVoice(v, ev, glide) {
    const was = v.on;
    this.glideTo(v, ev.freq, was ? glide : 0);
    v.note = ev.note; v.id = ev.id; v.held = true; v.vel = ev.vel;
    if (!was) { v.reset(); v.lvl = 0.45 + 0.55 * v.vel; }
    // Taking over a drone that is still fading, with the envelope on the VCA:
    // it starts from the level that is sounding, or there is a step in it.
    if (v.tail && !this.gate && !this.drone) v.env = v.vca;
    v.tail = false; v.latched = !!this.drone;
    // An analog envelope retriggers from where it is: no reset to zero, so a
    // note landing on a ringing one has no step in it.
    v.on = true; v.stage = 1;
  }

  // Which held key has the oscillators.
  pickHeld() {
    let b = this.nHeld - 1;
    if (this.prio) for (let i = 0; i < this.nHeld; i++) {
      if (this.prio === 1 ? this.heldN[i] < this.heldN[b] : this.heldN[i] > this.heldN[b]) b = i;
    }
    return b;
  }

  noteOn(ev) {
    const glide = ev.glide > 0 ? ev.glide : this.glideSec;
    if (this.mono || this.drone) {
      const v = this.voices[0];
      if (this.nHeld < 16) { this.heldN[this.nHeld] = ev.note; this.heldId[this.nHeld] = ev.id; this.heldF[this.nHeld] = ev.freq; this.nHeld++; }
      const b = this.pickHeld();
      if (!v.held || !v.on) this.startVoice(v, ev, glide);
      else if (this.heldId[b] === ev.id) {
        // Legato: the pitch moves, and the envelope only when multi says so.
        this.glideTo(v, ev.freq, glide);
        v.note = ev.note; v.id = ev.id;
        if (this.multi) { v.stage = 1; v.vel = ev.vel; }
      }
      return;
    }
    // Poly: a free voice, else the quietest one being stolen. Glide is from
    // whatever that voice last played.
    let pick = -1;
    for (let i = 0; i < NV; i++) if (!this.voices[i].on) { pick = i; break; }
    if (pick < 0) {
      let best = Infinity;
      for (let i = 0; i < NV; i++) {
        const v = this.voices[i];
        const score = (v.held ? 10 : 0) + v.vca;
        if (score < best) { best = score; pick = i; }
      }
    }
    this.startVoice(this.voices[pick], ev, glide);
  }

  noteOff(id) {
    if (this.mono || this.drone) {
      let i = 0;
      while (i < this.nHeld && this.heldId[i] !== id) i++;
      if (i === this.nHeld) return;
      this.nHeld--;
      for (; i < this.nHeld; i++) { this.heldN[i] = this.heldN[i + 1]; this.heldId[i] = this.heldId[i + 1]; this.heldF[i] = this.heldF[i + 1]; }
      if (this.nHeld === 0) this.voices[0].held = false;
      else this.repick = true;
      return;
    }
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
  }

  // Another key is still down: the pitch goes to the one with priority. Run
  // once every event of the block is in, so a chord let go together does not
  // walk down its own notes on the way out, which a drone would be left on.
  toHeld() {
    this.repick = false;
    if (!this.nHeld) return;
    const v = this.voices[0], b = this.pickHeld();
    if (this.heldId[b] === v.id) return;
    this.glideTo(v, this.heldF[b], this.glideSec);
    v.note = this.heldN[b]; v.id = this.heldId[b];
  }

  releaseAll() {
    for (const v of this.voices) {
      v.held = false;
      if (v.latched) { v.latched = false; v.tail = true; }
    }
    this.nHeld = 0;
  }

  // ---- the block ------------------------------------------------------------
  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const o = out[0];
    const n128 = o.length;
    const sr = this.sr, sr2 = this.sr2;
    const P = params;
    const startFrame = currentFrame;
    const kv = (p) => p[0];

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base);
      const n2 = blk * 2;
      const at = startFrame + base;
      while (this.queue.len && this.queue.headAt() <= at) {
        if (this.queue.headAt() >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }
      if (at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }   // undefined: never
      if (this.repick) this.toHeld();

      const cut = P.cutoff.length > 1 ? P.cutoff[base] : P.cutoff[0];
      const res = P.emphasis.length > 1 ? P.emphasis[base] : P.emphasis[0];
      const amt = (P.contour.length > 1 ? P.contour[base] : P.contour[0]) * (this.envneg ? -5 : 5);
      const L1 = kv(P.osc1), L2 = kv(P.osc2), Ln = kv(P.noise) * 0.5 + 1e-4;
      const f2 = kv(P.osc2freq), sus = kv(P.sus);
      const f2w = this.sync ? f2 * 3 : f2;             // sync widens the knob, as on the panel
      const wheel = kv(P.mod), drift = kv(P.drift), tune = kv(P.tune);
      const env2 = kv(P.env2) * 3, fm = kv(P.fm) * 2, spring = kv(P.spring), hpf = kv(P.hpf);
      const pitchMod = wheel * kv(P.pitchamt);          // up to an octave either way
      const cutMod = wheel * kv(P.cutamt) * 4;          // up to four
      const pwMod = wheel * kv(P.pwamt) * 0.45;

      let any = false;
      for (let vi = 0; vi < NV; vi++) if (this.voices[vi].on) { any = true; break; }

      // ---- the modulation oscillator: one, free-running, notes or not ----
      const mdt = Math.min(0.45, 0.07 * Math.pow(18571, kv(P.rate)) / sr2);
      if (!any || wheel <= 0) {
        const p = this.mph + mdt * n2;
        if (p >= 1) this.sh = Math.random() * 2 - 1;
        this.mph = p - Math.floor(p);
        if (any) for (let i = 0; i < n2; i++) this.md[i] = 0;
      } else {
        const md = this.md, w = this.modwave;
        let p = this.mph;
        for (let i = 0; i < n2; i++) {
          p += mdt;
          if (p >= 1) { p -= 1; this.sh = Math.random() * 2 - 1; }
          md[i] = w === M_SINE ? Math.sin(6.283185307179586 * p)
            : w === M_SAW ? -wave(W_SAW, p, mdt, 0)
            : w === M_RAMP ? wave(W_SAW, p, mdt, 0)
            : w === M_SQR ? wave(W_SQR, p, mdt, 0.5)
            : this.sh;
        }
        this.mph = p;
      }

      const bus = this.bus;
      if (any) {
        for (let i = 0; i < n2; i++) { bus[i] = 0; this.nz[i] = Math.random() * 2 - 1; }

        // Attack 1ms..10s, decay and release 6ms..12s, exponential in the
        // knob. The attack aims past full scale and clamps, as a charging cap
        // does.
        const attC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(10, 4 * kv(P.atk)) * sr2));
        const decC = Math.exp(-4 / (0.006 * Math.pow(10, 3.3 * kv(P.decay)) * sr2));
        const relC = Math.exp(-4 / (0.006 * Math.pow(10, 3.3 * kv(P.rel)) * sr2));
        const gateC = 1 - Math.exp(-1 / (0.001 * sr2));   // "gate": there at once, less the click

        const kRes = 5.3 * res;                   // the loop gain; 4 is the edge
        const mk = Math.pow(1 + kRes, 0.2);
        const driftSpan = drift * 6 / 1200;       // ±6 cents at the top, in octaves
        const driftStatic = drift * 1.5 / 1200;   // the two never sit exactly together
        const w1 = this.waves[0], w2 = this.waves[1];
        const pw10 = PW[w1], pw20 = PW[w2];
        const md = this.md, nz = this.nz;
        // The cutoff is worked out every fourth 2x sample, or every other one
        // while the modulation is on it, which may be at audio rate.
        const mask = cutMod > 0 ? 1 : 3;
        const sync = this.sync, only2 = this.osc2only;
        const lvlC = 1 - Math.exp(-1 / (0.003 * sr2));    // a new velocity on a ringing note

        for (let vi = 0; vi < NV; vi++) {
          const v = this.voices[vi];
          if (!v.on) continue;

          // ---- pitch: the glide, then each oscillator's own offset ----
          if (v.glideC < 1) {
            v.logF += (v.logT - v.logF) * v.glideC;
            if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
          }
          for (let i = 0; i < 2; i++) {
            v.driftT[i] = Math.max(-1, Math.min(1, v.driftT[i] + (Math.random() * 2 - 1) * 0.03));
            v.drift[i] += (v.driftT[i] - v.drift[i]) * 0.003;
          }
          const baseLog = v.logF + tune / 12;
          const dt1 = Math.pow(2, baseLog + this.ranges[0] + v.drift[0] * driftSpan) / sr2;
          const dt2 = Math.pow(2, baseLog + this.ranges[1] + f2w / 12 + v.drift[1] * driftSpan + driftStatic) / sr2;
          // Keyboard tracking around middle C.
          const oct0 = Math.log2(30) + cut * 9.4 + this.kbd * (v.note - 60) / 12;
          const velLvl = 0.45 + 0.55 * v.vel;
          const open = v.latched, gate = this.gate || open || v.tail;
          const s = v.s;
          if (!v.held) v.stage = 3;
          let env = v.env, vca = v.vca, stage = v.stage, lvl = v.lvl, g = 0, e2 = 1;

          for (let i = 0; i < n2; i++) {
            // ---- the envelope, and the VCA it does or does not drive ----
            if (stage === 1) { env += (1.25 - env) * attC; if (env >= 1) { env = 1; stage = 2; } }
            else if (stage === 2) env = sus + (env - sus) * decC;
            else env *= relC;
            if (gate) { if (stage === 3 && !open) vca *= relC; else vca += (1 - vca) * gateC; }
            else vca = env;

            const m = md[i];
            if ((i & mask) === 0) {
              let fc = Math.pow(2, oct0 + amt * env + cutMod * m);
              if (fc > 18000) fc = 18000; else if (fc < 20) fc = 20;
              const G = Math.tan(Math.PI * fc / sr2);
              g = G / (1 + G);
              if (env2 > 0) e2 = Math.pow(2, env2 * env);
            }

            // ---- the oscillators ----
            const pm = pitchMod > 0 ? exp2s(pitchMod * m) : 1;
            let pw1 = pw10, pw2 = pw20;
            if (pwMod > 0) {
              pw1 = Math.max(0.03, Math.min(0.97, pw1 + pwMod * m));
              pw2 = Math.max(0.03, Math.min(0.97, pw2 + pwMod * m));
            }
            const d1 = only2 ? dt1 : dt1 * pm;
            let p = v.ph1 + d1, wrap = false;
            if (p >= 1) { p -= 1; wrap = true; }
            v.ph1 = p;
            const o1 = wave(w1, p, d1, pw1);

            let d2 = dt2 * pm * e2;
            if (fm > 0) d2 *= Math.max(0, 1 + fm * o1);   // linear, and it stops at zero
            if (d2 > 0.45) d2 = 0.45;
            let o2 = v.o2, cur;
            if (sync && wrap) {
              // Osc 1 came round d of a sample ago: osc 2 starts again there,
              // and the step that makes is rounded off on both sides of it.
              const d = p / d1;
              let was = v.ph2 + d2 * (1 - d); if (was >= 1) was -= 1;
              const J = naive(w2, 0, pw2) - naive(w2, was, pw2);
              v.ph2 = d * d2;
              o2 += J * d * d * 0.5;
              cur = naive(w2, v.ph2, pw2) - J * (1 - d) * (1 - d) * 0.5;
            } else {
              p = v.ph2 + d2; if (p >= 1) p -= 1; v.ph2 = p;
              cur = wave(w2, p, d2, pw2);
            }
            v.o2 = cur;

            // ---- the mixer, into the ladder's input pair ----
            // A -80dB noise floor rides under the mix: it is what lets the
            // loop start whistling with every oscillator off.
            const x = cp3(o1 * L1 + o2 * L2 + nz[i] * Ln) * 0.85;
            let y = tanhA(x - kRes * tanhA(v.fb));
            let t = (y - s[0]) * g; let yo = t + s[0]; s[0] = yo + t; y = yo;
            t = (y - s[1]) * g; yo = t + s[1]; s[1] = yo + t; y = yo;
            t = (y - s[2]) * g; yo = t + s[2]; s[2] = yo + t; y = yo;
            t = (y - s[3]) * g; yo = t + s[3]; s[3] = yo + t; y = yo;
            v.fb = y;

            lvl += (velLvl - lvl) * lvlC;
            bus[i] += y * mk * vca * lvl;
          }
          // Under a drone the envelope can be let go for minutes: not into denormals.
          v.env = env < 1e-9 ? 0 : env; v.vca = vca; v.stage = stage; v.lvl = lvl;
          if (stage === 3 && vca < 1e-5) { v.on = false; v.stage = 0; v.env = 0; v.vca = 0; v.tail = false; }
        }
      }

      // ---- decimate, block the DC, the highpass, the spring, the knee ----
      // Nothing sounding is digital silence: the filters are let go rather
      // than left ringing down into denormals. The spring rings on by itself
      // until it is under hearing.
      if (!any && !this.springOn) {
        this.dx1 = this.dx2 = this.dy1 = this.dy2 = this.dcX = this.dcY = this.hp = this.sphp = 0;
        for (let i = 0; i < blk; i++) o[base + i] = 0;
        continue;
      }
      if (spring > 0) { if (any) this.springOn = true; }
      else if (this.springOn) { this.springOn = false; for (const sp of this.springs) sp.clear(); }
      const wetOn = this.springOn;
      const dry = wetOn ? Math.cos(spring * Math.PI / 2) : 1, wet = Math.sin(spring * Math.PI / 2) * 0.55;
      const hc = hpf > 0 ? 1 - Math.exp(-2 * Math.PI * 20 * Math.pow(2, 8 * hpf) / sr) : 0;
      const S0 = this.springs[0], S1 = this.springs[1];
      let ring = 0;
      for (let i = 0; i < blk; i++) {
        let y = 0;
        if (any) {
          for (let os = 0; os < 2; os++) {
            const xn = bus[i * 2 + os];
            y = this.db0 * xn + this.db1 * this.dx1 + this.db2 * this.dx2 - this.da1 * this.dy1 - this.da2 * this.dy2;
            this.dx2 = this.dx1; this.dx1 = xn;
            this.dy2 = this.dy1; this.dy1 = y;
          }
          const dz = y - this.dcX + 0.9995 * this.dcY;
          this.dcX = y; this.dcY = dz;
          y = dz;
          if (hc > 0) { this.hp += (y - this.hp) * hc; y -= this.hp; }
        }
        if (wetOn) {
          this.sphp += (y - this.sphp) * this.sphpc;
          const x = y - this.sphp;
          const r = S0.run(x) + S1.run(x);
          const ar = r < 0 ? -r : r; if (ar > ring) ring = ar;
          y = y * dry + r * wet;
        }
        o[base + i] = tanhA(y * 1.1);
      }
      if (!any && wetOn) {
        // Quiet for a quarter of a second, which is several trips round the loop.
        this.quiet = ring < 1e-5 ? (this.quiet || 0) + blk : 0;
        if (this.quiet > sr / 4) { this.quiet = 0; this.springOn = false; S0.clear(); S1.clear(); }
      } else this.quiet = 0;
    }
    return true;
  }
}

registerProcessor("ladder", LadderProcessor);
`;

/** The processor source, for test/ladder.test.js, which evaluates it against
 *  the worklet globals a test stubs, as siege.test.js does. */
export function ladderProcessorSource() { return LADDER_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the ladder processor on this context. Called at init() so the
 * await on the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadLadderWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([LADDER_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function ladderReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `ldr` + short key -> `ladder_<short>` / `ladder.<short>`; the
// oscillator bank's are its old unprefixed ones. The lists, the ranges, the
// defaults and the patches are data in engineData.js; re-exported here.
import { LADDER_MODWAVES, LADDER_RANGES, LADDER_TARGET_KEYS, LADDER_WAVES } from "./engineData.js";
export {
  LADDER_NUM_CTLS, LADDER_SEL_CTLS, LADDER_MOD_KEYS, LADDER_TARGET_KEYS, LADDER_DETUNE_CTLS, LADDER_NUM_KEYS, LADDER_SEL_KEYS,
  LADDER_MOD_RANGE, LADDER_MOD_LABELS, LADDER_DEFAULTS, ladderFromUnit,
  LADDER_WAVES, LADDER_MODWAVES, LADDER_RANGES, LADDER_OSC_NUM_CTLS, LADDER_OSC_SEL_CTLS,
  LADDER_TONE_NAMES, ladderToneDescription, ladderTone,
} from "./engineData.js";

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the ladder voice. Returns null when the worklet isn't registered yet,
 * so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildLadderWorkletVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!ladderReady(ctx)) { loadLadderWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "ladder",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
  } catch (e) {
    console.warn("ladder worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "cutoff", timb: "emphasis", morph: "contour", decay: "decay",
    osc1: "osc1", osc2: "osc2", noise: "noise", osc2freq: "osc2freq",
  };
  // `ladder_<k>` reaches `ldr<k>`; for the detune that is an alias of the
  // bank's own key (ldrosc2freq -> osc2freq).
  for (const k of LADDER_TARGET_KEYS) PARAM_OF[`ldr${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };
  const waveIdx = (w) => { const i = LADDER_WAVES.indexOf(String(w)); return i < 0 ? 1 : i; };

  const waves = [1, 1];
  const ranges = [0, 0];
  let noteId = 0;
  let glide = 0;
  let drone = false;
  const paramFor = (key) => P[PARAM_OF[key]] ?? null;

  return {
    nodes: [{ dispose() { try { node.port.postMessage({ type: "dispose" }); } catch {} try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); post({ type: "set", glide }); },
    setParam: (key, val) => {
      const osc = /^osc([12])(wave|range)$/.exec(key);
      if (osc) {
        const i = Number(osc[1]) - 1;
        if (osc[2] === "wave") { waves[i] = waveIdx(val); post({ type: "set", waves }); }
        else {
          // A range is a footage: a value between two (a hand-edited song) is
          // snapped to the nearest, never played a fraction of an octave off.
          const r = Number(val);
          if (!Number.isFinite(r)) return;
          ranges[i] = LADDER_RANGES.reduce((a, b) => Math.abs(b - r) < Math.abs(a - r) ? b : a);
          post({ type: "set", ranges });
        }
        return;
      }
      switch (key) {
        case "ldrkbd":     post({ type: "set", kbd: String(val) }); return;
        case "ldrsync":    post({ type: "set", sync: val === "on" }); return;
        case "ldrenvpol":  post({ type: "set", envneg: val === "-" }); return;
        case "ldrvca":     drone = val === "drone"; post({ type: "set", gate: val === "gate", drone }); return;
        case "ldrmodwave": post({ type: "set", modwave: Math.max(0, LADDER_MODWAVES.indexOf(String(val))) }); return;
        case "ldrmoddest": post({ type: "set", osc2only: val === "osc2" }); return;
        case "ldrprio":    post({ type: "set", prio: String(val) }); return;
        case "ldrtrig":    post({ type: "set", multi: val === "multi" }); return;
        case "ldrmode":    post({ type: "set", mono: val === "mono" }); return;
      }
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
    latches: () => drone,
    // A drone waits for a note that a muted track never gets
    // (releaseSilencedTracks, signal.js). Off drone, notes end by themselves.
    releaseHeld: (time) => { if (drone) post({ type: "letgo", when: Math.max(Number(time) || 0, ctx.currentTime) }); },
  };
}
