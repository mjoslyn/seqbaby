// ---- creature: a flock of tiny sounds --------------------------------------------
// A note is not a tone here, it is a crowd: up to 48 creatures, each making a
// short call over and over, each with a pitch of its own that it keeps flying
// toward the note, or away from it.
//
//   CREATURE x48 a note, x6 notes (or one flock, flying from note to note)
//     WHERE  note + perch + home x scatter + wander   ─▶ pitch
//     WHEN   its own clock, pulled toward the flock's ─▶ call
//     WHAT   PING | CHIRP | WING | DROP, drawn per call from the mixer row
//          Σ ─▶ LEVELLED ─▶ x flock envelope ─▶ Σ ─▶ LOWPASS ─▶ knee ─▶ L/R
//
// - **The flock** slider is how near the note they sit: two octaves either way
//   at 0, on it at 1. Creature 0 always sits on the note, so there is a pitch
//   to hear in the loosest cloud.
// - **They fly.** A pitch is a position, eased toward where it should be at
//   the creature's own speed. `gather` starts them scattered and brings them
//   in; in mono a new note moves the whole flock, the quick ones first.
// - **The sync is coupled clocks**, as fireflies do it: each clock is pulled
//   toward the flock's by how far off it is, so they fall into step over a few
//   calls. `time` ties the flock's clock to the song's.
// - **Panic** startles them at random: thrown up to an octave and a half, half of
//   them calling at once, then back together.
// - **The count is density, not volume**: each flock is levelled by how much of
//   it is sounding, measured, so one drop and forty are near the same height.
// - **The width is mono-safe**: what a creature adds left it takes off right.
// - **Reasoned, not measured** against any recording of anything alive.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and dollar-brace out of it.

const CREATURE_PROCESSOR_SOURCE = `
const NV = 6;
const NC = 48;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const STACK = 16;
const GOLD = 0.6180339887498949;

function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// The output stage's knee: a wire to 0.6, a smooth bend to 0.98.
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.6) return x;
  const y = 0.6 + 0.38 * tanhA((a - 0.6) / 0.38);
  return x < 0 ? -y : y;
}
function blep(p, dt) {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
// A sine by table: there can be hundreds of them.
const TN = 2048;
const TAB = new Float64Array(TN + 1);
for (let i = 0; i <= TN; i++) TAB[i] = Math.sin(TAU * i / TN);
function sin1(p) {
  const x = p * TN, i = x | 0;
  return TAB[i] + (TAB[i + 1] - TAB[i]) * (x - i);
}

// Where a creature may settle, in semitones over the note.
const PERCHES = {
  unison: [0], octaves: [0, 12, 0, -12, 0, 24], fifths: [0, 7, 0, 12, 19, 0], harmonics: [0, 12, 19, 24, 28, 31, 0, 36],
};
// Calls to the beat, when the flock keeps the song's time.
const TIMES = { free: 0, "1/4": 1, "1/8": 2, "1/16": 4, "1/24": 6, "1/32": 8 };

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

// One flock: every creature's state, in parallel arrays.
class Flock {
  constructor() {
    const f = () => new Float64Array(NC);
    this.home = f(); this.pan = f(); this.far = f(); this.spd = f();   // who it is
    this.x = f(); this.w = f(); this.wt = f();                         // where: offset, wander, wander's target
    this.p = f(); this.jit = f(); this.wait = f();                     // when: its clock, its pace, its first call
    this.ph = f(); this.ph2 = f(); this.nz = f(); this.lp = f();       // the call's oscillators
    this.env = f(); this.sw = f(); this.gain = f();                    // its envelope, its sweep, its level
    this.up = new Uint8Array(NC);                                      // still rising
    this.kind = new Uint8Array(NC);
    this.lead = 0;                          // the flock's own clock
    this.amp = 0; this.stage = 0;           // 0 idle 1 on 3 released
    this.norm = 1; this.fright = 0; this.loose = 0;
    this.logF = 8; this.logT = 8; this.glideC = 1;
    this.id = 0; this.held = false; this.vel = 1;
  }
  active() { return this.stage !== 0; }
}

class CreatureProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue) => ({ name, defaultValue, minValue: minValue || 0, maxValue: 1, automationRate: "k-rate" });
    return [
      // The four track sliders: count / flock / chatter / length.
      a("count", 0.5), a("flock", 0.5), a("chatter", 0.5), k("decay", 0.4),
      // The mixer: pings, chirps, wings, drops.
      k("osc1", 0.55), k("osc2", 0.45), k("osc3", 0.35), k("osc4", 0.4),
      // The panel.
      k("wander", 0.3), k("gather", 0.2), k("arrive", 0.2),
      k("sync", 0), k("panic", 0), k("chirp", 0.35, -1), k("soft", 0.1),
      k("depth", 0.5), k("tone", 0.8), k("width", 0.8), k("rel", 0.35),
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Flock());
    this.glideSec = 0;
    this.mono = false;
    this.perch = PERCHES.unison;
    this.perBeat = 0; this.bpm = 120;
    this.scatterOut = false;
    this.stkId = new Float64Array(STACK);
    this.stkF = new Float64Array(STACK);
    this.stkN = 0;
    this.gather = 0.2; this.arrive = 0.2;
    this.busL = new Float64Array(BLK);
    this.busR = new Float64Array(BLK);
    this.vL = new Float64Array(BLK);
    this.vR = new Float64Array(BLK);
    this.z = new Float64Array(4);
    this.quiet = 0; this.clean = true;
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
      if (m.perch !== undefined) this.perch = PERCHES[m.perch] || PERCHES.unison;
      if (m.time !== undefined) this.perBeat = TIMES[m.time] || 0;
      if (m.exit !== undefined) this.scatterOut = m.exit === "scatter";
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  glideTo(v, freq, glide) {
    v.logT = Math.log2(freq);
    if (glide <= 0) { v.logF = v.logT; v.glideC = 1; }
    else v.glideC = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
  }

  // The flock takes off for another note: each creature stays where it is in
  // pitch and flies the rest, unless the track's own glide carries them all.
  flyTo(v, freq, glide) {
    if (glide > 0) { this.glideTo(v, freq, glide); return; }
    const from = v.logF;
    this.glideTo(v, freq, 0);
    const d = 12 * (from - v.logF);
    for (let c = 0; c < NC; c++) v.x[c] += d;
  }

  start(v, ev) {
    v.id = ev.id; v.held = true; v.vel = ev.vel;
    const fresh = v.stage === 0;
    v.stage = 1; v.lead = 0; v.fright = 0;
    if (fresh) { v.amp = 1; v.norm = 1; v.env.fill(0); }
    const seat = Math.random(), side = Math.random();
    const loose = Math.min(1, this.gather * 4) * 14;
    const over = 2 * this.arrive * this.arrive * this.sr;
    for (let c = 0; c < NC; c++) {
      // Spread evenly and shuffled a little, so no flock is all on one side.
      v.home[c] = c === 0 ? 0 : 2 * ((c * GOLD + seat) % 1) - 1;
      v.pan[c] = c === 0 ? 0 : 2 * ((c * GOLD * GOLD * 1.7 + side) % 1) - 1;
      v.far[c] = c === 0 ? 0 : Math.random();
      v.spd[c] = 0.5 + 1.2 * Math.random();
      v.x[c] = NaN;                         // placed at the block, off the slider
      v.w[c] = 0; v.wt[c] = 2 * Math.random() - 1;
      v.p[c] = 0; v.jit[c] = 2 * Math.random() - 1;
      v.wait[c] = c === 0 ? 0 : Math.random() * over;
    }
    v.loose = loose;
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
        // The same flock, still calling, off to the next note.
        this.flyTo(v, ev.freq, glide);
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
        const score = (v.held ? 10 : 0) + v.amp;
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
        this.flyTo(v, this.stkF[this.stkN - 1], this.glideSec);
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

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const n128 = oL.length;
    const sr = this.sr;
    const P = params;
    const startFrame = currentFrame;
    const kv = (p) => p[0];
    this.gather = kv(P.gather); this.arrive = kv(P.arrive);

    for (let base = 0; base < n128; base += BLK) {
      const blk = Math.min(BLK, n128 - base);
      const at = startFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) { this.releaseAll(); this.allOff = undefined; }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) this.noteOff(ev.id); else this.noteOn(ev);
      }

      const ar = (p) => p.length > 1 ? p[base] : p[0];
      const cnt = ar(P.count), flock = ar(P.flock), chatter = ar(P.chatter);
      const people = 1 + (NC - 1) * cnt * cnt;
      const scatter = 24 * Math.pow(1 - flock, 5);                       // semitones either way
      const wander = kv(P.wander), wDepth = 1.5 * wander * wander;
      const wC = 1 - Math.exp(-blk / (0.25 * sr)), wTurn = blk * 3 / sr;
      const gatherT = 0.002 * Math.pow(500, this.gather);                // 2ms..1s, as a time constant
      const sync = kv(P.sync), pull = 3 * sync * sync, loosen = 1 - sync;
      const rate = this.perBeat > 0 ? this.perBeat * this.bpm / 60 : 0.5 * Math.pow(80, chatter);  // calls a second
      const dp = rate * blk / sr;
      const panic = kv(P.panic), startle = 4 * panic * panic * blk / sr;
      const len = 0.004 * Math.pow(500, kv(P.decay));                    // 4ms..2s
      const soft = kv(P.soft);
      const upI = 1 / (sr * (0.0012 + 0.7 * soft * soft * len));
      const dnC = Math.exp(-5 / (len * sr)), dropC = Math.exp(-5 / (Math.max(0.004, len * 0.3) * sr));
      const swC = Math.exp(-5 * blk / (Math.max(0.01, len * 0.7) * sr));
      const chirp = 24 * kv(P.chirp);
      const w1 = kv(P.osc1), w2 = kv(P.osc2), w3 = kv(P.osc3), w4 = kv(P.osc4), ws = w1 + w2 + w3 + w4;
      const top = Math.max(w1, w2, w3, w4);
      const depth = kv(P.depth), width = kv(P.width);
      const relC = Math.exp(-5 / (0.01 * Math.pow(400, kv(P.rel)) * sr));  // 10ms..4s

      const BL = this.busL, BR = this.busR, VL = this.vL, VR = this.vR;
      BL.fill(0); BR.fill(0);
      let anyActive = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (!v.active()) continue;
        anyActive = true;
        if (!v.held && v.stage === 1) {
          v.stage = 3;
          if (this.scatterOut) v.fright = 1;
        }
        const leaving = v.stage === 3 && this.scatterOut;
        if (v.glideC < 1) {
          v.logF += (v.logT - v.logF) * v.glideC;
          if (Math.abs(v.logT - v.logF) < 1e-5) { v.logF = v.logT; v.glideC = 1; }
        }
        v.lead += dp; if (v.lead >= 1) v.lead -= Math.floor(v.lead);
        // Something moved in the grass.
        const spook = startle > 0 && v.held && Math.random() < startle;
        if (spook) v.fright = 1;
        v.fright *= Math.exp(-blk / (0.2 * sr));
        const tau = Math.max(gatherT, 0.12 * Math.min(1, v.fright * 3)) * sr;
        const here = people * (0.5 + 0.5 * v.vel);
        VL.fill(0); VR.fill(0);
        let loud = 0;

        for (let c = 0; c < NC; c++) {
          const goal = this.perch[c % this.perch.length] + v.home[c] * scatter;
          if (v.x[c] !== v.x[c]) v.x[c] = goal + v.home[c] * v.loose;
          if (spook) {
            v.x[c] += 18 * (2 * Math.random() - 1);
            if (Math.random() < 0.5) v.p[c] = 1;
          }
          if (leaving) v.x[c] += v.home[c] * 40 * blk / sr;
          else v.x[c] += (goal - v.x[c]) * (1 - Math.exp(-blk * v.spd[c] / tau));
          if (Math.random() < wTurn) v.wt[c] = 2 * Math.random() - 1;
          v.w[c] += (v.wt[c] - v.w[c]) * wC;

          // ---- when it calls ----
          let call = false;
          if (v.wait[c] >= 0) {
            v.wait[c] -= blk;
            call = v.wait[c] < 0;
          } else {
            let d = v.lead - v.p[c]; d -= Math.round(d);
            v.p[c] += dp * Math.max(0.05, 1 + 0.6 * loosen * v.jit[c] + pull * d);
            if (v.p[c] >= 1) { v.p[c] -= Math.floor(v.p[c]); v.jit[c] = 2 * Math.random() - 1; call = true; }
          }
          if (call && c < here && ws > 0) {
            // A creature still sounding keeps its voice, or the change clicks.
            if (v.env[c] < 0.02) {
              let r = Math.random() * ws;
              v.kind[c] = (r -= w1) < 0 ? 0 : (r -= w2) < 0 ? 1 : (r -= w3) < 0 ? 2 : 3;
              v.ph[c] = Math.random(); v.ph2[c] = Math.random(); v.lp[c] = 0; v.nz[c] = 0;
              v.gain[c] = Math.min(1, here - c) * (1 - 0.92 * depth * v.far[c]);
            }
            v.up[c] = 1; v.sw[c] = 1;
          }
          let e = v.env[c];
          if (e === 0 && v.up[c] === 0) continue;

          // ---- the call ----
          const kind = v.kind[c];
          const sweep = kind === 1 ? chirp * v.sw[c] * v.sw[c] : 0;
          v.sw[c] *= swC;
          let f = Math.pow(2, v.logF + (v.x[c] + v.w[c] * wDepth + sweep) / 12);
          while (f > 0.36 * sr) f *= 0.5;
          const df = f / sr, d2 = Math.min(0.45, df * 2.756), g = v.gain[c];
          const gl = g * (1 + width * v.pan[c]), gr = g * (1 - width * v.pan[c]);
          const dn = kind === 3 ? dropC : dnC;
          // An overtone past hearing would only fold.
          const ov = df * 2.756 < 0.4 ? 0.35 : 0;
          const lpC = Math.min(0.9, TAU * df * 5), nzC = Math.min(0.6, TAU * df * 0.12);
          const nzG = 1.4 / Math.sqrt(nzC / (2 - nzC) / 3);
          let ph = v.ph[c], ph2 = v.ph2[c], lp = v.lp[c], nz = v.nz[c], up = v.up[c];
          for (let i = 0; i < blk; i++) {
            if (up) { e += upI; if (e >= 1) { e = 1; up = 0; } }
            else e *= dn;
            ph += df; if (ph >= 1) ph -= 1;
            let y;
            if (kind === 0) {
              ph2 += d2; if (ph2 >= 1) ph2 -= 1;
              y = sin1(ph) + ov * e * e * sin1(ph2);
            } else if (kind === 1) y = 1.1 * sin1(ph);
            else if (kind === 2) { lp += (2 * ph - 1 - blep(ph, df) - lp) * lpC; y = 0.8 * lp; }
            else { nz += (2 * Math.random() - 1 - nz) * nzC; y = nz * nzG * sin1(ph); }
            y *= e;
            VL[i] += y * gl; VR[i] += y * gr;
          }
          if (!up && e < 1e-4) e = 0;
          v.env[c] = e; v.up[c] = up;
          v.ph[c] = ph; v.ph2[c] = ph2; v.lp[c] = lp; v.nz[c] = nz;
          loud += e * e * g * g;
        }

        // Levelled by how much of the flock is sounding, quick to duck and slow
        // to come back, so a lone drop after a burst is not pumped up.
        const want = 1 / Math.sqrt(1 + 0.8 * loud);
        const from = v.norm;
        v.norm += (want - v.norm) * (want < v.norm ? 0.5 : 1 - Math.exp(-blk / (0.08 * sr)));
        const lvl = top * (0.3 + 0.7 * v.vel);
        for (let i = 0; i < blk; i++) {
          if (v.stage === 3) v.amp *= relC; else if (v.amp < 1) v.amp = Math.min(1, v.amp + 1 / (0.003 * sr));
          const m = lvl * v.amp * (from + (v.norm - from) * (i + 1) / blk);
          BL[i] += VL[i] * m; BR[i] += VR[i] * m;
        }
        if (v.stage === 3 && v.amp < 1e-4) { v.stage = 0; v.amp = 0; v.env.fill(0); v.up.fill(0); }
      }

      // Nothing sounding and the filter run out: digital silence.
      if (!anyActive) {
        this.quiet += blk;
        if (this.quiet > 0.1 * sr) {
          if (!this.clean) { this.z.fill(0); this.clean = true; }
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else { this.quiet = 0; this.clean = false; }

      const g = Math.tan(Math.PI * Math.min(0.45 * sr, 250 * Math.pow(2, 6.5 * kv(P.tone))) / sr);
      const a1 = 1 / (1 + g * (g + 1.414)), a2 = g * a1, a3 = g * a2, z = this.z;
      for (let i = 0; i < blk; i++) {
        let v3 = BL[i] - z[1], v1 = a1 * z[0] + a2 * v3, v2 = z[1] + a2 * z[0] + a3 * v3;
        z[0] = 2 * v1 - z[0]; z[1] = 2 * v2 - z[1];
        oL[base + i] = knee(v2 * 0.34);
        v3 = BR[i] - z[3]; v1 = a1 * z[2] + a2 * v3; v2 = z[3] + a2 * z[2] + a3 * v3;
        z[2] = 2 * v1 - z[2]; z[3] = 2 * v2 - z[3];
        if (oR) oR[base + i] = knee(v2 * 0.34);
      }
    }
    return true;
  }
}

registerProcessor("creature", CreatureProcessor);
`;

/** The processor source, for test/creature.test.js, which evaluates it against
 *  the worklet globals a test stubs, as cartridge.test.js does. */
export function creatureProcessorSource() { return CREATURE_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the processor on this context. Called at init() so the await on
 * the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadCreatureWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([CREATURE_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function creatureReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `cre` + short key -> `creature_<short>` / `creature.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { CREATURE_MOD_KEYS, CREATURE_SEL_KEYS } from "./engineData.js";
export {
  CREATURE_NUM_CTLS, CREATURE_SEL_CTLS, CREATURE_MOD_KEYS, CREATURE_NUM_KEYS, CREATURE_SEL_KEYS,
  CREATURE_MOD_RANGE, CREATURE_MOD_LABELS, CREATURE_DEFAULTS, creatureFromUnit,
  CREATURE_TONE_NAMES, creatureToneDescription, creatureTone, CREATURE_TIME_TIPS,
} from "./engineData.js";

const SEL = new Set(CREATURE_SEL_KEYS);

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the creature voice. Returns null when the worklet isn't registered
 * yet, so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildCreatureVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!creatureReady(ctx)) { loadCreatureWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "creature",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("creature worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = {
    harm: "count", timb: "flock", morph: "chatter", decay: "decay",
    osc1: "osc1", osc2: "osc2", osc3: "osc3", osc4: "osc4",
  };
  for (const k of CREATURE_MOD_KEYS) PARAM_OF[`cre${k}`] = k;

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
      // The song clock is in steps: the processor needs the tempo to time it.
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
  };
}
