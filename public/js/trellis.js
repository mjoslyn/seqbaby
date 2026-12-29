// ---- trellis: the chord synth -------------------------------------------------
// One note in, a chord out. After the idea of the Orchid ORC-1 (chord buttons,
// a voicing dial, performance modes, a bass that follows the root), written
// from that idea and not from the machine: the sounds, the patches and every
// figure here are seqbaby's own.
//
//   NOTE ─▶ CHORD (key / major / minor / sus / dim, + 6 7 9)
//        ─▶ VOICING (the dial: inversions down or up)
//        ─▶ PLAY (block / strum / slop / harp / arp / stabs)
//        ─▶ x16 voices (nine engines) ─ VCA ─ PAN ─ Σ ─▶ ENSEMBLE ─┐
//        ─▶ BASS (the root, E1 to D#2: held / pulsed / alone) ───────────┴▶ knee ─ L/R
//
// - **A lone note becomes a chord; a written chord is left alone.** Notes
//   that land on the same frame are one chord, and get the voicing, the
//   playing and the bass, but not the chord selects. A step that spreads its
//   own chord out in time (an arp, a strum) says so with `opts.stack`, and
//   those notes play one by one as written, or each would grow a chord.
// - **In key** the chord is built from the song's scale, sent with each note
//   as a 12-bit mask. No scale on means C major, the white keys. Built by
//   looking for a third, a fifth and a seventh the scale holds rather than by
//   counting degrees, so a five-note scale still gives a chord.
// - **The voicing is read when a note starts**, from an AudioParam, so a lane
//   or an LFO on it moves the inversion chord by chord, and note by note in
//   an arp. The middle of the dial is root position; each step up lifts the
//   lowest note an octave, each step down drops the highest.
// - **The arp and the stabs are run in here**, one performer, last note wins,
//   and generated as they come due: a held key is 30 seconds long and would
//   fill the queue otherwise.
// - **Simplifications**: the selects are not lane targets; a chord already
//   ringing does not re-voice when the dial moves; the vocoder and the
//   harmonizer hear the step's own note, not the chord made from it.
//
// The processor source is a string registered from a Blob URL, like every
// other worklet here. Keep backticks and `${` out of it.

const TRELLIS_PROCESSOR_SOURCE = `
const NV = 16;
const BLK = 16;
const QCAP = 1024;
const TAU = 6.283185307179586;
const C_MAJOR = 2741;                     // C D E F G A B as a pitch-class mask
const STAB = [1, 0, 0, 1, 0, 0, 1, 0];    // 3-3-2

function tanhA(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
function blep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
function knee(x) {
  const a = x < 0 ? -x : x;
  if (a <= 0.75) return x;
  const y = 0.75 + 0.25 * tanhA((a - 0.75) * 4);
  return x < 0 ? -y : y;
}
const ENGINES = ["analog", "fm", "reed", "pulse", "super", "organ", "sync", "pluck", "choir"];
const FREE = [0, 3, 4, 8];                 // oscillators that never stop: a random phase each note
const SPREAD = [1, 0.9945, 1.0052, 0.9898, 1.0107];
// Drawbars, in halves of the note's frequency, and [where tone starts one, its level].
const BARS = [1, 2, 3, 4, 6, 8, 16];
const BAR_AT = [[-1, 0.7], [-1, 1], [0.1, 0.45], [0.2, 0.7], [0.35, 0.6], [0.5, 0.55], [0.65, 0.5]];
const VOWELS = [[330, 800, 2300], [480, 900, 2500], [740, 1180, 2700], [620, 1850, 2900]];
const VOWEL_R = [0.22, 0.14, 0.12];
const VOWEL_A = [1, 0.75, 0.45];
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);

// ---- the chord ----------------------------------------------------------------
/** Semitones above the note, for a chord select, an extension and a scale mask. */
function chordOf(note, type, ext, mask) {
  if (type === "off") return [0];
  const keyed = type === "key";
  const m = mask > 0 ? mask : C_MAJOR;
  const pc = ((Math.round(note) % 12) + 12) % 12;
  const has = (iv) => ((m >> ((pc + iv) % 12)) & 1) === 1;
  const first = (list, dflt) => { for (const iv of list) if (has(iv)) return iv; return dflt; };
  let third = 4, fifth = 7;
  if (type === "minor") third = 3;
  else if (type === "sus") third = 5;
  else if (type === "dim") { third = 3; fifth = 6; }
  else if (keyed) {
    // Both thirds in the scale: major where there is a fifth to go with it.
    if (has(3) && has(4)) third = has(7) ? 4 : 3;
    else third = first([3, 4, 5, 2], 4);
    fifth = first(third === 3 ? [7, 6, 8] : [7, 8, 6], 7);
  }
  const out = [0, third, fifth];
  if (ext.indexOf("6") >= 0) out.push(keyed ? first([9, 8], 9) : 9);
  if (ext.indexOf("maj7") >= 0) out.push(keyed ? first([11, 10], 11) : 11);
  else if (ext.indexOf("7") >= 0) out.push(keyed ? first(third === 3 ? [10, 11, 9] : [11, 10], 10) : 10);
  if (ext.indexOf("9") >= 0) out.push(keyed ? first([14, 13, 15], 14) : 14);
  return out;
}
/** The dial: notes ({n, id}) sorted, inverted up to eight steps either way. */
function voiceChord(notes, dial) {
  const v = notes.map((x) => ({ n: x.n, id: x.id })).sort((a, b) => a.n - b.n);
  const steps = v.length > 1 ? Math.round((dial - 0.5) * 16) : 0;
  for (let s = 0; s < Math.abs(steps); s++) {
    const up = steps > 0;
    const x = up ? v.shift() : v.pop();
    const by = up ? 12 : -12;
    do { x.n += by; } while (v.some((y) => y.n === x.n));
    if (x.n > 108 || x.n < 24) { x.n -= by; v.push(x); v.sort((a, b) => a.n - b.n); break; }
    v.push(x); v.sort((a, b) => a.n - b.n);
  }
  return v;
}
/** The chord repeated up through octaves and put in the order it is played. */
function orderNotes(v, octaves, dir, flip) {
  const o = [];
  for (let k = 0; k < octaves; k++) for (const x of v) {
    const n = x.n + 12 * k;
    if (n <= 108 && !o.some((y) => y.n === n)) o.push({ n, id: x.id });
  }
  o.sort((a, b) => a.n - b.n);
  if (dir === "down" || (dir === "updown" && flip)) o.reverse();
  else if (dir === "random") {
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = o[i]; o[i] = o[j]; o[j] = t;
    }
  }
  return o;
}
/** The root's pitch class between E1 (28) and D#2 (39). */
function bassNote(n) {
  let b = n;
  while (b >= 40) b -= 12;
  while (b < 28) b += 12;
  return b;
}

// ---- the event queue ------------------------------------------------------
// oracle.js's allocation-free queue with five more fields: whether a note is
// already performed (raw) and with what level and pan, how many notes its
// step wrote, its length, the rate's gap and the scale.
class EventQueue {
  constructor() {
    this.f = ["at", "id", "note", "freq", "vel", "glide", "raw", "pan", "stack", "dur", "gap", "mask"];
    for (const k of this.f) this[k] = new Float64Array(QCAP);
    this.off = new Uint8Array(QCAP);
    this.head = 0;
    this.len = 0;
    this.ev = { at: 0, off: false, id: 0, note: 0, freq: 0, vel: 0, glide: 0, raw: 0, pan: 0, stack: 1, dur: 0, gap: 0, mask: -1 };
  }
  _move(d, s) {
    this.at[d] = this.at[s]; this.id[d] = this.id[s]; this.note[d] = this.note[s];
    this.freq[d] = this.freq[s]; this.vel[d] = this.vel[s]; this.glide[d] = this.glide[s];
    this.raw[d] = this.raw[s]; this.pan[d] = this.pan[s]; this.stack[d] = this.stack[s];
    this.dur[d] = this.dur[s]; this.gap[d] = this.gap[s]; this.mask[d] = this.mask[s];
    this.off[d] = this.off[s];
  }
  _compact() {
    const h = this.head, e = h + this.len;
    if (h === 0) return;
    for (const k of this.f) this[k].copyWithin(0, h, e);
    this.off.copyWithin(0, h, e);
    this.head = 0;
  }
  push(at, off, id, note, freq, vel, glide, raw, pan, stack, dur, gap, mask) {
    if (this.len >= QCAP) this.dropOldest();
    if (this.head + this.len >= QCAP) this._compact();
    let j = this.head + this.len - 1;
    while (j >= this.head && this.at[j] > at) { this._move(j + 1, j); j--; }
    const i = j + 1;
    this.at[i] = at; this.off[i] = off ? 1 : 0; this.id[i] = id;
    this.note[i] = note; this.freq[i] = freq; this.vel[i] = vel; this.glide[i] = glide;
    this.raw[i] = raw || 0; this.pan[i] = pan || 0; this.stack[i] = stack || 1;
    this.dur[i] = dur || 0; this.gap[i] = gap || 0; this.mask[i] = mask === undefined ? -1 : mask;
    this.len++;
  }
  headAt() { return this.at[this.head]; }
  shift() {
    const i = this.head, e = this.ev;
    e.at = this.at[i]; e.off = this.off[i] === 1; e.id = this.id[i];
    e.note = this.note[i]; e.freq = this.freq[i]; e.vel = this.vel[i]; e.glide = this.glide[i];
    e.raw = this.raw[i]; e.pan = this.pan[i]; e.stack = this.stack[i];
    e.dur = this.dur[i]; e.gap = this.gap[i]; e.mask = this.mask[i];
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
    this.p0 = 0; this.p1 = 0; this.p2 = 0;
    this.env = 0; this.stage = 0;         // 0 idle 1 attack 2 decay 3 release
    this.strike = 0; this.ring = 0;       // the transient and the reed's own decay
    this.s1 = 0; this.s2 = 0;             // the analog's filter
    this.f = 261.63; this.vel = 1; this.id = 0; this.held = false;
    this.gL = 0.7; this.gR = 0.7; this.lvl = 0;
    this.kind = 0;                        // the engine it was struck on
    this.sp = new Float64Array(5);        // super's five saws
    this.fs = new Float64Array(6);        // choir's formants
    this.z = 0;                           // one sample back: sync, pluck
    this.str = null; this.sw = 0; this.sn = 1; this.sc = 0; this.sg = 1; this.apX = 0; this.apY = 0;
  }
}

class TrellisProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const k = (name, defaultValue) => ({ name, defaultValue, minValue: 0, maxValue: 1, automationRate: "k-rate" });
    return [
      // The four track sliders: voicing / tone / ensemble / decay.
      k("voicing", 0.5), k("tone", 0.5), k("ensemble", 0.5), k("decay", 0.4),
      // The panel.
      k("time", 0.3), k("bass", 0.5), k("width", 0.5), k("atk", 0.1), k("sus", 0.6), k("rel", 0.5),
    ];
  }

  constructor() {
    super();
    const sr = this.sr = sampleRate;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = [];
    for (let i = 0; i < NV; i++) this.voices.push(new Voice());
    this.sel = { engine: "analog", chord: "key", ext: "none", play: "block", dir: "up", range: "1", rate: "1/16", bmode: "hold" };
    this.group = [];                      // notes of one frame, waiting to be a chord
    this.flip = false;
    this.tone = 0.5; this.decay = 0.4;    // the knobs, for a string struck between blocks
    this.seq = 0;                         // ids of the performer's own notes count down
    this.perf = null;
    // the bass: one voice
    this.b = { p: 0, env: 0, held: false, id: 0, vel: 0, logF: 5, logT: 5, gc: 1, lp: 0, on: false };
    this.bl = new Float64Array(BLK); this.br = new Float64Array(BLK); this.bb = new Float64Array(BLK);
    this.cLen = Math.ceil(0.03 * sr);
    this.cBuf = new Float64Array(this.cLen);
    this.cW = 0; this.cPh = 0; this.cRate = 0.55 / sr;
    this.cBase = 0.0065 * sr; this.cDepth = 0.0016 * sr;
    this.fk = new Float64Array(9); this.dw = new Float64Array(5); this.bars = new Float64Array(7);
    this.quiet = 0;
    this.allOff = undefined;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "note") {
      if (this.queue.len > 512) this.queue.dropOldest();
      const at = Math.max(0, Math.round(m.when * this.sr));
      const dur = Math.max(1, Math.round(m.dur * this.sr));
      this.queue.push(at, false, m.id, m.note, 0, m.vel, m.glide || 0, 0, 0, m.stack || 1, dur, Math.max(1, Math.round((m.gap || 0.125) * this.sr)), m.mask);
      this.queue.push(at + dur, true, m.id, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
    } else if (m.type === "set") {
      for (const k in m) if (k in this.sel) this.sel[k] = String(m[k]);
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  /** Pluck a voice's string: one period of noise, softer hands and a lower
   *  tone darker, picked near the end; and the loop's tuning and its loss. */
  pluck(v, tone, decay) {
    const sr = this.sr, f = v.f;
    if (!v.str) v.str = new Float64Array(Math.ceil(sr / 28));
    const b = v.str, L = b.length, s = 0.5 - 0.42 * tone;
    // The loop is the string, the averager's s samples and the allpass's part.
    const len = Math.min(L - 2, sr / f - s);
    let n = Math.floor(len - 0.1); const fr = len - n;
    n = Math.max(1, n);
    v.sn = n; v.sc = (1 - fr) / (1 + fr); v.sw = 0; v.apX = 0; v.apY = 0; v.z = 0;
    const t60 = 0.5 * Math.pow(16, decay) * Math.pow(261.63 / f, 0.35);
    v.sg = Math.pow(10, -3 / (f * t60));
    const c = Math.min(1, (0.12 + 0.75 * tone) * (0.4 + 0.6 * v.vel) + f / 6000), at = Math.max(1, Math.round(n * 0.17));
    const start = L - n;
    let lp = 0, mean = 0, e = 0;
    // Twice round, so the filter has no edge at the join.
    for (let i = 0; i < n; i++) b[start + i] = Math.random() * 2 - 1;
    for (let k = 0; k < 2 * n; k++) { const i = start + (k % n); lp += (b[i] - lp) * c; if (k >= n) b[i] = lp; }
    // The pick's place: the string less itself further along.
    for (let i = 0; i < at; i++) b[i] = b[start + i];
    for (let i = 0; i < n; i++) { const j = i + at; b[start + i] -= 0.8 * (j < n ? b[start + j] : b[j - n]); mean += b[start + i]; }
    mean /= n;
    for (let i = 0; i < n; i++) { b[start + i] -= mean; e += b[start + i] * b[start + i]; }
    const m = 0.85 / Math.sqrt(e / n + 1e-9);
    for (let i = 0; i < n; i++) b[start + i] = Math.max(-2.2, Math.min(2.2, b[start + i] * m));
  }

  strike(note, id, vel, lvl, pan) {
    let pick = -1, best = Infinity;
    for (let i = 0; i < NV; i++) {
      const v = this.voices[i];
      if (v.stage === 0) { pick = i; break; }
      const score = (v.held ? 10 : 0) + v.env;
      if (score < best) { best = score; pick = i; }
    }
    const v = this.voices[pick];
    const kind = Math.max(0, ENGINES.indexOf(this.sel.engine));
    if (v.stage === 0) {
      v.env = 0; v.s1 = 0; v.s2 = 0;
      // The analog's oscillators run free; a struck one starts from rest.
      const free = FREE.indexOf(kind) >= 0;
      v.p0 = free ? Math.random() : 0; v.p1 = free ? Math.random() : 0; v.p2 = 0;
      v.z = 0;
      if (kind === 3 || kind === 8) v.p2 = Math.random();
      if (kind === 4) for (let i = 0; i < 5; i++) v.sp[i] = Math.random();
      v.fs.fill(0);
    }
    v.kind = kind;
    v.f = hz(note); v.id = id; v.held = true; v.vel = vel; v.lvl = lvl * vel;
    v.stage = 1; v.strike = 1; v.ring = 1;
    if (kind === 7) this.pluck(v, this.tone, this.decay);
    const a = (pan + 1) * 0.7853981633974483;
    v.gL = Math.cos(a) * 1.4142; v.gR = Math.sin(a) * 1.4142;
  }
  strikeBass(note, id, vel, glide) {
    const b = this.b;
    b.logT = Math.log2(hz(bassNote(note)));
    if (!b.on || glide <= 0) { b.logF = b.logT; b.gc = 1; }
    else b.gc = 1 - Math.exp(-3 / Math.max(1, glide * this.sr / BLK));
    if (!b.on) { b.p = 0; b.lp = 0; b.env = 0; }
    b.on = true; b.held = true; b.id = id; b.vel = vel;
  }

  /** The notes that landed on one frame, made into a chord and played. */
  playGroup(P) {
    const g = this.group;
    if (!g.length) return;
    this.group = [];
    const S = this.sel, e = g[0];
    let vel = 0, dur = 0, root = g[0].note;
    for (const x of g) { vel = Math.max(vel, x.vel); dur = Math.max(dur, x.dur); root = Math.min(root, x.note); }
    // One of a chord the step spread out itself: as written.
    if (g.length === 1 && e.stack > 1) {
      if (S.bmode !== "only") this.strike(e.note, e.id, e.vel, 0.2, 0);
      return;
    }
    const base = g.length > 1
      ? g.map((x) => ({ n: x.note, id: x.id }))
      : chordOf(e.note, S.chord, S.ext, e.mask).map((iv) => ({ n: e.note + iv, id: e.id }));
    const owner = g.reduce((a, x) => (x.dur > a.dur ? x : a), e).id;
    const at = e.at;
    const pulse = S.bmode === "pulse", perform = S.bmode !== "only" && (S.play === "arp" || S.play === "stabs");
    this.perf = perform || pulse
      ? { base, end: at + dur, next: at, gap: e.gap, k: 0, vel, root, glide: e.glide, arp: perform && S.play === "arp", stabs: perform && S.play === "stabs", pulse, i: 0 }
      : null;
    if (S.bmode === "hold" || S.bmode === "only") this.strikeBass(root, owner, vel, e.glide);
    if (S.bmode === "only" || perform) return;

    const v = voiceChord(base, P.voicing[0]);
    const width = P.width[0], t = P.time[0];
    const octs = Number(S.range) || 1;
    let list = v, spread = 0;
    if (S.play === "strum") {
      list = orderNotes(v, octs, S.dir, this.flip);
      this.flip = !this.flip;
      spread = 0.6 * t * t * this.sr;
    } else if (S.play === "harp") {
      list = orderNotes(v, octs + 1, S.dir, this.flip);
      this.flip = !this.flip;
      spread = 2.4 * t * this.sr;
    }
    // The whole spread fits inside the note, or its end would come before
    // the last string did and leave that one sounding for good.
    spread = Math.min(spread, dur * 0.75);
    const n = list.length;
    const lvl = 0.3 / Math.sqrt(Math.min(n, 6));
    for (let i = 0; i < n; i++) {
      const x = list[i];
      let late = n > 1 ? (spread * i) / (n - 1) : 0, vv = vel;
      if (S.play === "slop" && n > 1) {
        late = Math.min(Math.random() * 0.15 * t * this.sr, dur * 0.75);
        vv = vel * (1 - 0.3 * Math.random());
      }
      const pan = n > 1 ? ((x.n - v[0].n) / Math.max(1, list.reduce((a, y) => Math.max(a, y.n), 0) - v[0].n) * 2 - 1) * width * 0.7 : 0;
      if (late < 1) this.strike(x.n, x.id, vv, lvl, pan);
      else this.queue.push(at + Math.round(late), false, x.id, x.n, 0, vv, lvl, 1, pan);
    }
  }

  /** The arp, the stabs and the pulsing bass: whatever has come due. */
  perform(at, P) {
    const p = this.perf;
    if (!p) return;
    while (p.next <= at && p.next < p.end) {
      const width = P.width[0];
      const cut = (len) => Math.min(p.end, p.next + Math.max(1, Math.round(len)));
      if (p.arp) {
        const S = this.sel;
        const v = voiceChord(p.base, P.voicing[0]);
        let seq = orderNotes(v, Number(S.range) || 1, S.dir === "random" ? "up" : S.dir, false);
        if (S.dir === "updown" && seq.length > 2) seq = seq.concat(seq.slice(1, -1).reverse());
        const i = S.dir === "random" ? Math.floor(Math.random() * seq.length) : p.i % seq.length;
        p.i++;
        const id = --this.seq;
        this.strike(seq[i].n, id, p.vel, 0.2, (p.i % 2 ? -1 : 1) * width * 0.5);
        this.queue.push(cut(p.gap * 0.9), true, id, 0, 0, 0, 0);
      } else if (p.stabs && STAB[p.k % 8]) {
        const v = voiceChord(p.base, P.voicing[0]);
        const id = --this.seq, lvl = 0.3 / Math.sqrt(v.length);
        for (let i = 0; i < v.length; i++) {
          this.strike(v[i].n, id, p.vel, lvl, v.length > 1 ? (i / (v.length - 1) * 2 - 1) * width * 0.7 : 0);
        }
        this.queue.push(cut(p.gap * 0.9), true, id, 0, 0, 0, 0);
      }
      if (p.pulse && p.k % 2 === 0) {
        const id = --this.seq;
        this.strikeBass(p.root, id, p.vel, p.glide);
        this.queue.push(cut(p.gap * 1.6), true, id, 0, 0, 0, 0);
      }
      p.k++;
      p.next += p.gap;
    }
    if (p.next >= p.end) this.perf = null;
  }

  noteOff(id) {
    for (const v of this.voices) if (v.held && v.id === id) v.held = false;
    if (this.b.held && this.b.id === id) this.b.held = false;
  }

  /** The engines past the first three: one voice, one block, into bl and br. */
  renderMore(v, blk, tone, sus, attC, decC, relC, fltC, tickC) {
    const sr = this.sr, f = v.f, d0 = f / sr, kind = v.kind, bl = this.bl, br = this.br;
    const stC = kind === 5 ? tickC : fltC, gL = v.lvl * v.gL, gR = v.lvl * v.gR;
    let k1 = 0, k2 = 0, k3 = 0, d1 = d0, w = 0.5, dc = 0, vib = 1;
    const F = this.fk, D = this.dw, W = this.bars;
    if (kind === 3 || kind === 4 || kind === 6) {
      const oct = kind === 6 ? 2.6 + tone * 3.4 : tone * 6;
      const cut = Math.min(0.42 * sr, 180 * Math.pow(2, oct) * Math.pow(f / 261.63, 0.4) * (1 + 2 * v.strike * v.vel));
      const g = Math.tan(Math.PI * cut / sr);
      k1 = 1 / (1 + g * (g + 1.25)); k2 = g * k1; k3 = g * k2;
    }
    if (kind === 3) {
      // The width wanders, each note on its own turn.
      v.p2 += 0.45 * blk / sr; if (v.p2 >= 1) v.p2 -= 1;
      w = 0.5 + 0.36 * Math.sin(TAU * v.p2);
      d1 = d0 * 1.0035;
    } else if (kind === 4) {
      for (let k = 0; k < 5; k++) D[k] = d0 * SPREAD[k];
    } else if (kind === 5) {
      // Seven drawbars. The tone pulls them out one after another.
      let e = 0;
      for (let k = 0; k < 7; k++) {
        const room = f * BARS[k] * 0.5 < 0.45 * sr ? 1 : 0;
        W[k] = room * BAR_AT[k][1] * Math.max(0, Math.min(1, (tone - BAR_AT[k][0]) * 4));
        e += W[k] * W[k];
      }
      const m = 0.95 / Math.sqrt(e + 1e-9);
      for (let k = 0; k < 7; k++) W[k] *= m;
    } else if (kind === 6) {
      // The slave's pitch falls with the strike, and settles where tone puts it.
      const r = Math.min(0.4 / d0, 1 + tone * (1.2 + 3.6 * v.strike * (0.4 + 0.6 * v.vel)));
      d1 = d0 * r;
      const fl = Math.floor(r), fr = r - fl;
      dc = (fl + fr * fr) / r - 1;                 // the mean of a saw cut short
    } else if (kind === 8) {
      // Three formants, from oo through oh and ah to a bright eh.
      v.p2 += 5.1 * blk / sr; if (v.p2 >= 1) v.p2 -= 1;
      vib = 0.997 + 0.006 * (1 - v.strike) * Math.sin(TAU * v.p2);
      const x = tone * 3, i = Math.min(2, x | 0), t = x - i;
      for (let k = 0; k < 3; k++) {
        let hzF = VOWELS[i][k] * Math.pow(VOWELS[i + 1][k] / VOWELS[i][k], t);
        if (k === 0 && hzF < f) hzF = f;           // a high note carries its own first formant
        const g = Math.tan(Math.PI * Math.min(0.4 * sr, hzF) / sr), R = VOWEL_R[k];
        F[k * 3] = 1 / (1 + g * (g + R)); F[k * 3 + 1] = g * F[k * 3]; F[k * 3 + 2] = R * VOWEL_A[k];
      }
      d1 = d0 * 1.006;
    }
    const s = 0.5 - 0.42 * tone;
    for (let i = 0; i < blk; i++) {
      if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
      else if (v.stage === 2) v.env = sus + (v.env - sus) * decC;
      else { v.env *= relC; if (v.env < 1e-5) { v.env = 0; v.stage = 0; break; } }
      v.strike *= stC;
      let x = 0, y = 0;
      if (kind === 3) {
        // A pulse is a saw less the same saw moved along: no DC at any width.
        v.p0 += d0; if (v.p0 >= 1) v.p0 -= 1;
        v.p1 += d1; if (v.p1 >= 1) v.p1 -= 1;
        let a = v.p0 + w, b = v.p1 + 1 - w; if (a >= 1) a -= 1; if (b >= 1) b -= 1;
        x = ((v.p0 - a) * 2 - blep(v.p0, d0) + blep(a, d0) + (v.p1 - b) * 2 - blep(v.p1, d1) + blep(b, d1)) * 0.4;
      } else if (kind === 4) {
        const p = v.sp;
        for (let k = 0; k < 5; k++) {
          p[k] += D[k]; if (p[k] >= 1) p[k] -= 1;
          x += (2 * p[k] - 1 - blep(p[k], D[k])) * (k === 0 ? 0.42 : 0.33);
        }
      } else if (kind === 5) {
        // Every bar is a power of one rotation, an octave under the note.
        v.p0 += d0 * 0.5; if (v.p0 >= 1) v.p0 -= 1;
        const c1 = Math.cos(TAU * v.p0), s1 = Math.sin(TAU * v.p0);
        const c2 = c1 * c1 - s1 * s1, s2 = 2 * c1 * s1;
        const c3 = c2 * c1 - s2 * s1, s3 = s2 * c1 + c2 * s1;
        const c4 = c2 * c2 - s2 * s2, s4 = 2 * c2 * s2;
        const c6 = c3 * c3 - s3 * s3, s6 = 2 * c3 * s3;
        const c8 = c4 * c4 - s4 * s4, s8 = 2 * c4 * s4;
        const s12 = 2 * c6 * s6, s16 = 2 * c8 * s8;
        y = s1 * W[0] + s2 * W[1] + s3 * W[2] + s4 * W[3] + s6 * W[4] + s8 * W[5] + (s12 * 0.5 + s16 * 0.5) * W[6]
          + s6 * 0.5 * v.strike * v.vel;           // the percussion, on the third harmonic
      } else if (kind === 6) {
        // Hard sync. One sample late, so a jump can be rounded on both sides.
        v.p0 += d0; v.p1 += d1;
        let h = 0, a = 0;
        if (v.p0 >= 1) {
          v.p0 -= 1; a = v.p0 / d0;
          let was = v.p1 - a * d1; if (was >= 1) was -= 1;
          h = -2 * was; v.p1 = a * d1;
        } else if (v.p1 >= 1) { v.p1 -= 1; a = v.p1 / d1; h = -2; }
        const late = v.z + h * 0.5 * a * a;
        v.z = 2 * v.p1 - 1 - dc - h * 0.5 * (1 - a) * (1 - a);
        x = late * 0.75 + Math.sin(TAU * v.p0) * 0.5;
      } else if (kind === 7) {
        // A plucked string: a burst of noise going round a loop one period long.
        const L = v.str.length;
        let rd = v.sw - v.sn; if (rd < 0) rd += L;
        const r = v.str[rd];
        v.apY = v.sc * (r - v.apY) + v.apX; v.apX = r;
        y = ((1 - s) * v.apY + s * v.z) * v.sg; v.z = v.apY;
        v.str[v.sw] = y;
        v.sw = v.sw + 1 === L ? 0 : v.sw + 1;
      } else {
        v.p0 += d0 * vib; if (v.p0 >= 1) v.p0 -= 1;
        v.p1 += d1 * vib; if (v.p1 >= 1) v.p1 -= 1;
        const src = 2 * v.p0 - 1 - blep(v.p0, d0) + 2 * v.p1 - 1 - blep(v.p1, d1) + (Math.random() - 0.5) * 0.25;
        const q = v.fs;
        for (let k = 0; k < 3; k++) {
          const g1 = F[k * 3], g2 = F[k * 3 + 1], b = k * 2;
          const v1 = g1 * q[b] + g2 * (src - q[b + 1]), v2 = q[b + 1] + g2 / g1 * v1;
          q[b] = 2 * v1 - q[b]; q[b + 1] = 2 * v2 - q[b + 1];
          y += v1 * F[k * 3 + 2];
        }
      }
      if (kind === 3 || kind === 4 || kind === 6) {
        const v3 = x - v.s2, v1 = k1 * v.s1 + k2 * v3, v2 = v.s2 + k2 * v.s1 + k3 * v3;
        v.s1 = 2 * v1 - v.s1; v.s2 = 2 * v2 - v.s2;
        y = v2;
      }
      y *= v.env;
      bl[i] += y * gL; br[i] += y * gR;
    }
  }

  process(inputs, outputs, P) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out.length) return true;
    const oL = out[0], oR = out.length > 1 ? out[1] : null;
    const sr = this.sr;
    this.tone = P.tone[0]; this.decay = P.decay[0];

    for (let base = 0; base < oL.length; base += BLK) {
      const blk = Math.min(BLK, oL.length - base);
      const at = currentFrame + base;
      if (this.allOff !== undefined && at >= this.allOff) {
        for (const v of this.voices) v.held = false;
        this.b.held = false; this.perf = null; this.group = [];
        this.allOff = undefined;
      }
      while (this.queue.len && this.queue.headAt() <= at) {
        const ev = this.queue.shift();
        if (ev.off) { this.noteOff(ev.id); continue; }
        if (ev.raw) { this.strike(ev.note, ev.id, ev.vel, ev.glide, ev.pan); continue; }
        if (this.group.length && this.group[0].at !== ev.at) this.playGroup(P);
        this.group.push({ at: ev.at, id: ev.id, note: ev.note, vel: ev.vel, glide: ev.glide, stack: ev.stack, dur: ev.dur, gap: ev.gap, mask: ev.mask });
      }
      this.playGroup(P);
      this.perform(at, P);

      const tone = P.tone[0], ens = P.ensemble[0];
      const decay = P.decay[0], atk = P.atk[0], sus = P.sus[0], rel = P.rel[0];
      // Attack 1ms..4s, decay 50ms..4s, release 10ms..8s, exponential.
      const attC = 1 - Math.exp(-1.6 / (0.001 * Math.pow(4000, atk) * sr));
      const tDec = 0.05 * Math.pow(80, decay);
      const decC = Math.exp(-4 / (tDec * sr));
      const relC = Math.exp(-4 / (0.01 * Math.pow(800, rel) * sr));
      const fltC = Math.exp(-3 / (tDec * sr));
      const tickC = Math.exp(-4 / (0.09 * sr));

      const bl = this.bl, br = this.br, bb = this.bb;
      bl.fill(0); br.fill(0); bb.fill(0);
      let any = false;

      for (let vi = 0; vi < NV; vi++) {
        const v = this.voices[vi];
        if (v.stage === 0) continue;
        any = true;
        if (!v.held) v.stage = 3;
        if (v.kind > 2) { this.renderMore(v, blk, tone, sus, attC, decC, relC, fltC, tickC); continue; }
        const f = v.f, d0 = f / sr;
        const stC = v.kind === 0 ? fltC : v.kind === 1 ? fltC : tickC;
        const ringC = v.kind === 2 ? Math.exp(-1 / (2.5 * Math.pow(261.63 / f, 0.5) * sr)) : 1;
        let g = 0, k1 = 0, k2 = 0, k3 = 0, idx = 0, tine = 0, bite = 0, norm = 1;
        if (v.kind === 0) {
          const cut = Math.min(0.42 * sr, 180 * Math.pow(2, tone * 6) * Math.pow(f / 261.63, 0.4) * (1 + 2 * v.strike * v.vel));
          g = Math.tan(Math.PI * cut / sr);
          const R = 1.25;                              // Q 0.8: a little lift, no whistle
          k1 = 1 / (1 + g * (g + R)); k2 = g * k1; k3 = g * k2;
        } else if (v.kind === 1) {
          const room = Math.min(1, 1500 / f);
          idx = 3.2 * tone * tone * (0.3 + 0.7 * v.vel) * room;
          tine = f * 7 < 0.45 * sr ? 0.22 * tone * v.vel : 0;
        } else {
          bite = (0.15 + 0.68 * tone) * Math.min(1, 900 / f);
          norm = 1.35 * (1 - 0.6 * bite);
          tine = f * 6.3 < 0.45 * sr ? 0.05 + 0.12 * tone : 0;
        }
        const d1 = v.kind === 0 ? d0 * 1.0045 : d0 * (v.kind === 1 ? 7 : 6.3);
        for (let i = 0; i < blk; i++) {
          if (v.stage === 1) { v.env += (1.25 - v.env) * attC; if (v.env >= 1) { v.env = 1; v.stage = 2; } }
          else if (v.stage === 2) v.env = sus + (v.env - sus) * decC;
          else { v.env *= relC; if (v.env < 1e-5) { v.env = 0; v.stage = 0; break; } }
          v.strike *= stC; v.ring *= ringC;
          v.p0 += d0; if (v.p0 >= 1) v.p0 -= 1;
          v.p1 += d1; if (v.p1 >= 1) v.p1 -= 1;
          let y;
          if (v.kind === 0) {
            const x = (2 * v.p0 - 1 - blep(v.p0, d0)) * 0.55 + (2 * v.p1 - 1 - blep(v.p1, d1)) * 0.5;
            const v3 = x - v.s2, v1 = k1 * v.s1 + k2 * v3, v2 = v.s2 + k2 * v.s1 + k3 * v3;
            v.s1 = 2 * v1 - v.s1; v.s2 = 2 * v2 - v.s2;
            y = v2 * v.env;
          } else if (v.kind === 1) {
            const m = Math.sin(TAU * v.p0) * idx * (0.25 + 0.75 * v.strike);
            y = (Math.sin(TAU * v.p0 + m) * 0.8 + Math.sin(TAU * v.p0 + Math.sin(TAU * v.p1) * 0.9) * tine * v.strike) * v.env;
          } else {
            // A reed over a charged plate: the output goes as 1 / distance,
            // so a hard note is lopsided and bright and cleans up as it
            // rings. The offset that leaves is known, and taken off exactly.
            const A = v.env * v.ring * (0.45 + 0.55 * v.vel);
            const x = A * Math.sin(TAU * v.p0), ba = bite * A;
            y = (x / (1 - bite * x) - (1 / Math.sqrt(1 - ba * ba) - 1) / bite) * norm
              + Math.sin(TAU * v.p1) * tine * v.strike * v.env;
          }
          y *= v.lvl;
          bl[i] += y * v.gL; br[i] += y * v.gR;
        }
      }

      // ---- the bass: a sine with a soft saw over it, off the ensemble ----
      const b = this.b;
      if (b.on) {
        any = true;
        if (b.gc < 1) { b.logF += (b.logT - b.logF) * b.gc; if (Math.abs(b.logT - b.logF) < 1e-5) { b.logF = b.logT; b.gc = 1; } }
        const f = Math.pow(2, b.logF), d = f / sr;
        const up = 1 - Math.exp(-3 / (0.005 * sr)), dn = Math.exp(-4 / (0.01 * Math.pow(60, rel) * sr));
        const lc = 1 - Math.exp(-TAU * Math.min(0.4 * sr, f * (2 + 10 * tone)) / sr);
        const lvl = P.bass[0] * 0.5 * b.vel;
        for (let i = 0; i < blk; i++) {
          if (b.held) b.env += (1 - b.env) * up; else b.env *= dn;
          b.p += d; if (b.p >= 1) b.p -= 1;
          b.lp += ((2 * b.p - 1 - blep(b.p, d)) - b.lp) * lc;
          bb[i] = (Math.sin(TAU * b.p) * 0.8 - b.lp * 0.4) * b.env * lvl;
        }
        if (!b.held && b.env < 1e-5) { b.on = false; b.env = 0; }
      }

      if (!any) {
        this.quiet += blk;
        if (this.quiet > this.cLen + 64) {
          if (this.quiet < this.cLen + 256) this.cBuf.fill(0);
          for (let i = 0; i < blk; i++) { oL[base + i] = 0; if (oR) oR[base + i] = 0; }
          continue;
        }
      } else this.quiet = 0;

      const cb = this.cBuf, cl = this.cLen;
      const wet = Math.sin(ens * 0.9), dry = Math.cos(ens * 0.9);
      for (let i = 0; i < blk; i++) {
        cb[this.cW] = (bl[i] + br[i]) * 0.5;
        const m = Math.sin(TAU * this.cPh) * this.cDepth;
        let rp = this.cW - this.cBase - m; if (rp < 0) rp += cl;
        let i0 = rp | 0, fr = rp - i0, i1 = i0 + 1; if (i1 >= cl) i1 -= cl;
        const tL = cb[i0] + (cb[i1] - cb[i0]) * fr;
        rp = this.cW - this.cBase + m; if (rp < 0) rp += cl;
        i0 = rp | 0; fr = rp - i0; i1 = i0 + 1; if (i1 >= cl) i1 -= cl;
        const tR = cb[i0] + (cb[i1] - cb[i0]) * fr;
        this.cPh += this.cRate; if (this.cPh >= 1) this.cPh -= 1;
        this.cW++; if (this.cW >= cl) this.cW = 0;
        const l = knee(bl[i] * dry + tL * wet + bb[i]), r = knee(br[i] * dry + tR * wet + bb[i]);
        if (oR) { oL[base + i] = l; oR[base + i] = r; } else oL[base + i] = (l + r) * 0.5;
      }
    }
    return true;
  }
}

registerProcessor("trellis", TrellisProcessor);
`;

/** The processor source, for test/trellis.test.js, which evaluates it against
 *  the worklet globals a test stubs, as oracle.test.js does. */
export function trellisProcessorSource() { return TRELLIS_PROCESSOR_SOURCE; }

const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the trellis processor on this context. Called at init() so the
 * await on the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadTrellisWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([TRELLIS_PROCESSOR_SOURCE], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

/** Has the processor finished registering on this context? */
export function trellisReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// Keys are `trl` + short key -> `trellis_<short>` / `trellis.<short>`. The
// lists, the ranges, the defaults and the patches are data in engineData.js;
// re-exported here.
import { TRELLIS_MOD_KEYS, TRELLIS_RATE_BEATS, TRELLIS_SEL_KEYS } from "./engineData.js";
export {
  TRELLIS_NUM_CTLS, TRELLIS_SEL_CTLS, TRELLIS_MOD_KEYS, TRELLIS_NUM_KEYS, TRELLIS_SEL_KEYS,
  TRELLIS_MOD_RANGE, TRELLIS_MOD_LABELS, TRELLIS_DEFAULTS, trellisFromUnit, TRELLIS_ENGINE_TIPS, TRELLIS_PLAY_TIPS,
  TRELLIS_TONE_NAMES, trellisToneDescription, trellisTone,
} from "./engineData.js";

// The song's scale as a 12-bit pitch-class mask, -1 off. Handed in by
// transport.js, as the harmonizer's is, so this module needs no state.js.
let _scaleMask = () => -1;
export function setTrellisScaleSource(fn) { _scaleMask = typeof fn === "function" ? fn : () => -1; }

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the trellis voice. Returns null when the worklet isn't registered yet,
 * so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildTrellisVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!trellisReady(ctx)) { loadTrellisWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "trellis",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  } catch (e) {
    console.warn("trellis worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));

  const PARAM_OF = { harm: "voicing", timb: "tone", morph: "ensemble", decay: "decay" };
  for (const k of TRELLIS_MOD_KEYS) PARAM_OF[`trl${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
  let rate = "1/16";
  const paramFor = (key) => P[PARAM_OF[key]] ?? null;

  return {
    nodes: [{ dispose() { post({ type: "dispose" }); try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); },
    setParam: (key, val) => {
      if (TRELLIS_SEL_KEYS.includes(key)) {
        if (key === "trlrate") rate = String(val);
        post({ type: "set", [key.slice(3)]: String(val) });
        return;
      }
      const p = paramFor(key);
      if (!p) return;
      const v = Number(val);
      if (!Number.isFinite(v)) return;
      p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
    },
    getAudioParam: (key) => paramFor(key),
    // `opts.stack`: how many notes the step wrote. A chord spread out by the
    // step itself arrives a note at a time and must not grow one per note.
    trigger: (note, time, dur, vel, opts) => {
      const when = Math.max(Number(time) || 0, ctx.currentTime);
      const bpm = Number(Tone.getTransport().bpm.value) || 120;
      post({
        type: "note", when, id: ++noteId, note,
        dur: Math.max(0.01, Number(dur) || 0.1),
        vel: Math.max(0.05, Math.min(1, vel ?? 1)),
        glide, stack: Math.max(1, Math.round(opts?.stack ?? 1)),
        gap: (TRELLIS_RATE_BEATS[rate] ?? 0.25) * 60 / bpm,
        mask: _scaleMask(),
      });
    },
    release: (time) => post({ type: "off", when: Math.max(Number(time) || 0, ctx.currentTime) }),
  };
}
