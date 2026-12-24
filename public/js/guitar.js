// ---- electric guitar ----------------------------------------------------
// An electric guitar is not one instrument, it is a chain of four, and every
// famous tone is a set of decisions taken at each link:
//
//   STRING ──▶ PICKUP ──▶ tone pot ──▶ AMP ──▶ CAB ──▶ out
//   (six)      (position   (the knob    (gain   (speaker)
//              + LC peak)   on the       stack)
//                           guitar)
//
// So the model is that chain, not a pluck through a distortion box:
//
// - **The string is a waveguide, in two planes.** A delay line the length of
//   one period, with the losses of a real string in the loop: a damping filter
//   (highs die first, which is why a guitar note gets duller as it rings, not
//   just quieter), a cascade of allpasses for stiffness — a real inharmonicity
//   coefficient, solved per note, so a wound low E's partials run sharp by
//   what a wound string's do and a plain high E's barely at all (see
//   dispCoef) — and a fractional-delay allpass so it is actually in tune. The
//   losses are set from TIMES, per note (a ring time and a shorter dulling
//   time, both from the sustain slider), not from a per-lap gain: a per-lap
//   gain is what made the top of the neck plink while the low E droned. And
//   there are two of these per string, because a string vibrates in two
//   planes that the bridge and the pickup treat differently: the plane the
//   pickup senses is lost into the body fastest, the other rings on, sensed
//   about half as well and a fraction of a hertz away. That is the two-stage
//   decay every plucked note has (quick, then long) and the slow swell under
//   a held one; one line gives one exponential, which is a synth (see
//   makeString). The pluck is the velocity wave a released string actually
//   has — a bipolar pulse with the pick position's comb built in, its corners
//   rounded by how fast the pick lets go (and velocity decides most of that,
//   which is what makes a hard note bright and not only loud), a scrape of
//   noise on its edge, and a few cents of sharpness that settle as the
//   string's tension does. It used to be a noise burst, which is where most
//   of the "synthesised" came from (see pluck()).
// - **The pickup is a comb and a resonance.** It reads the string at one point,
//   which combs the spectrum again, and its own inductance rings: a single coil
//   peaks around 6kHz, a humbucker around 3, and that peak is the single biggest
//   difference between the two. The tone pot loads that coil, so rolling it
//   down slides the peak toward 1-2kHz as well as taking the top off: the
//   rolled-off hump is the pot's doing, not a lowpass's.
// - **The amp is gain stages around a tone stack**, and the order matters: the
//   first stage clips asymmetrically (even harmonics, the "warmth"), the stack
//   sits after it so the tone controls shape what was already distorted, and the
//   power amp clips again into a supply that sags under load.
// - **The cab is the biggest filter in the chain.** Nothing below ~90Hz and
//   nothing above ~5kHz survives a guitar speaker — and the cliff above 5kHz
//   is steep (24dB/oct here), which is the only reason a distorted guitar is
//   listenable at all. Under that, the cone's own resonance and a ripple
//   where it stops moving as a piston.
// - **And the speaker holds the string up.** At volume a note stops decaying
//   and starts blooming. That is a control (the BLOOM slider), modelled as
//   what it does to the string, energy at its own pitch, not as a loop
//   through the amp, which howled.
//
// The amps themselves are neural captures of our own (namAmps.js, made by
// scripts/nam-amps). The gain stages below are what plays until those arrive.
//
// Polyphony lives inside the processor: six strings, one amp. That is what a
// guitar rig is, and it also means the modulation targets are the whole
// instrument's rather than voice 0's (the limitation the pooled emulators have).
//
// The six voices are the six strings of a guitar in standard tuning. A note
// goes on the string a hand would choose (near where the hand already is,
// off a string still ringing a different note), a chord is laid out as a
// hand shape (one note per string, low to high, inside four frets) and
// strummed across the strings in order, down or up. One string plays one
// note: a new fret on a ringing string stops the old note. A note's
// stiffness, pick point and pickup point come from its string and its fret.
//
// The hands are modelled too: a velocity at or under 0.1 is a dead note (a
// chk with no pitch), a note tied into the next on the same string is a
// hammer-on or pull-off, a held fretted note grows a vibrato, a hand moving a
// few frets squeaks on the wound strings, and a finger lifting off thumps. The strings not being played ring
// in sympathy with the ones that are, and each string's two planes trade
// energy through the bridge.
//
// Simplifications, stated plainly: sympathy comes from what the played
// strings put into the bridge, not from the bridge's real impedance; the
// tone stack is three shelving filters rather than the passive
// RC network's interacting one; the cab is seven biquads rather than a
// measured impulse response; the amp runs 2x oversampled (the gain stages,
// not the strings or the cab), which is enough to keep the fold-back 60dB
// under the note on the hi-gain amp but not to make it vanish; and the hand
// shapes are found by cost, not drawn from a chord book, so an unusual
// voicing can land on a shape no player would choose.

/** @typedef {import("./types.js").Track} Track */

import { NAM_KERNEL_B64, namCoreSource } from "./nam.js";

// Processor source. Kept as a string so it travels with the module graph and
// registers from a Blob URL — no extra fetch, no coupling to the versioned
// asset path (same approach as silverbox.js, contagion.js and hexop.js). No backticks or
// dollar-brace in here: this whole thing is one template literal.
const GUITAR_PROCESSOR_SOURCE = `
const MAXV = 6;        // six strings
const BLK  = 16;       // control-block size: envelopes, coefficients, events
const DLEN = 4096;     // string delay line (down to ~11Hz at 48k)
const DMASK = DLEN - 1;
const NAP  = 8;        // dispersion allpasses per polarization (see dispCoef)

// ---- biquads (RBJ cookbook) --------------------------------------------
// Transposed direct form II: one multiply-add chain, and the state stays small
// enough that a whole amp is a handful of objects.
function bq() { return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0 }; }
function bqRun(f, x) {
  const y = f.b0 * x + f.z1;
  f.z1 = f.b1 * x - f.a1 * y + f.z2;
  f.z2 = f.b2 * x - f.a2 * y;
  return y;
}
function bqSet(f, b0, b1, b2, a0, a1, a2) {
  const ia = 1 / a0;
  f.b0 = b0 * ia; f.b1 = b1 * ia; f.b2 = b2 * ia;
  f.a1 = a1 * ia; f.a2 = a2 * ia;
}
function bqLP(f, sr, freq, q) {
  const w = 2 * Math.PI * Math.min(freq, sr * 0.47) / sr;
  const c = Math.cos(w), al = Math.sin(w) / (2 * q);
  bqSet(f, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
}
function bqHP(f, sr, freq, q) {
  const w = 2 * Math.PI * Math.min(freq, sr * 0.47) / sr;
  const c = Math.cos(w), al = Math.sin(w) / (2 * q);
  bqSet(f, (1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
}
function bqPeak(f, sr, freq, q, db) {
  const A = Math.pow(10, db / 40);
  const w = 2 * Math.PI * Math.min(freq, sr * 0.47) / sr;
  const c = Math.cos(w), al = Math.sin(w) / (2 * q);
  bqSet(f, 1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
}
function bqLowShelf(f, sr, freq, db) {
  const A = Math.pow(10, db / 40), sq = Math.sqrt(A);
  const w = 2 * Math.PI * Math.min(freq, sr * 0.47) / sr;
  const c = Math.cos(w), al = Math.sin(w) / 2 * Math.SQRT2;
  bqSet(f,
    A * ((A + 1) - (A - 1) * c + 2 * sq * al),
    2 * A * ((A - 1) - (A + 1) * c),
    A * ((A + 1) - (A - 1) * c - 2 * sq * al),
    (A + 1) + (A - 1) * c + 2 * sq * al,
    -2 * ((A - 1) + (A + 1) * c),
    (A + 1) + (A - 1) * c - 2 * sq * al);
}
function bqHighShelf(f, sr, freq, db) {
  const A = Math.pow(10, db / 40), sq = Math.sqrt(A);
  const w = 2 * Math.PI * Math.min(freq, sr * 0.47) / sr;
  const c = Math.cos(w), al = Math.sin(w) / 2 * Math.SQRT2;
  bqSet(f,
    A * ((A + 1) + (A - 1) * c + 2 * sq * al),
    -2 * A * ((A - 1) + (A + 1) * c),
    A * ((A + 1) + (A - 1) * c - 2 * sq * al),
    (A + 1) - (A - 1) * c + 2 * sq * al,
    2 * ((A - 1) - (A + 1) * c),
    (A + 1) - (A - 1) * c - 2 * sq * al);
}

// ---- the amps -----------------------------------------------------------
// g: how much gain the preamp can be given; bias: how far off centre the first
// stage sits (asymmetry is even harmonics, which is the whole of "warm");
// s2: the second stage's share of it; lo/mid/hi + midQ: where the tone stack
// works; vf/vg/vq: the amp's own voicing, the bump or scoop it has before you
// touch anything; pwr: how hard the power amp is driven; pres: the presence
// shelf's corner.
const AMPS = [
  // clean — a big American combo. Enormous headroom, scooped mids, glassy top.
  { g: 9,   bias: 0.04, s2: 1.1, lo: 100, mid: 500, hi: 3200, midQ: 0.75,
    vf: 500,  vg: -3.5, vq: 0.8, pwr: 1.0,  pres: 4200 },
  // tweed — small, cathode-biased, breaking up from about a third of the way up.
  { g: 30,  bias: 0.2,  s2: 2.2, lo: 120, mid: 700, hi: 2900, midQ: 0.7,
    vf: 800,  vg: 3,    vq: 0.7, pwr: 1.4,  pres: 3600 },
  // brit — the plexi. That famous 800Hz honk, tight bass, and it wants to be
  // loud: most of the distortion is the power amp, not the preamp.
  { g: 70,  bias: 0.12, s2: 3.2, lo: 130, mid: 800, hi: 3300, midQ: 0.9,
    vf: 820,  vg: 4.5,  vq: 1.1, pwr: 2.2,  pres: 5000 },
  // hi-gain — cascaded preamp, a deep scoop and a hard low cut so the palm
  // mutes stay tight instead of turning to mud.
  { g: 300, bias: 0.05, s2: 6.5, lo: 160, mid: 650, hi: 4200, midQ: 1.1,
    vf: 700,  vg: -6,   vq: 1.0, pwr: 1.0,  pres: 6200 },
  // jazz — clean to the point of sterile, dark, and it never breaks up.
  { g: 4,   bias: 0.02, s2: 1,   lo: 80,  mid: 400, hi: 2000, midQ: 0.6,
    vf: 2500, vg: -4,   vq: 0.7, pwr: 0.9,  pres: 2600 },
  // di — no amp at all: the pickup and the tone pot straight out, as a DI box
  // takes them, for an amp somewhere else (the rack's nam stage). The numbers
  // are the clean amp's, only so the stack's coefficients have something to
  // read; the amp is skipped (AMP_DI).
  { g: 9,   bias: 0.04, s2: 1.1, lo: 100, mid: 500, hi: 3200, midQ: 0.75,
    vf: 500,  vg: -3.5, vq: 0.8, pwr: 1.0,  pres: 4200 },
  // chime and lead: only what plays until their captures are here (the plexi
  // backed off, and the hi-gain amp with its mids).
  { g: 45,  bias: 0.1,  s2: 2.2, lo: 110, mid: 600, hi: 2600, midQ: 0.7,
    vf: 2600, vg: 3,    vq: 0.8, pwr: 1.6,  pres: 4200 },
  { g: 180, bias: 0.08, s2: 5,   lo: 140, mid: 750, hi: 3600, midQ: 0.9,
    vf: 800,  vg: 2,    vq: 1.0, pwr: 1.6,  pres: 5200 },
];
const AMP_DI = 5;
// The DI's level: a hard single note peaks near half scale, as every amp
// does through its output trim (measured in test/guitar.test.js).
const DI_GAIN = 0.8;

// ---- the cabs -----------------------------------------------------------
// hp/lp: what the speaker simply cannot reproduce; peak: the presence bump
// every guitar speaker has around 2-4kHz; notch: the dip that stops it honking;
// rf/rg: the cone's own resonance, the thump a closed back puts under a
// chord; bf/bg: a ripple in the breakup region, where a paper cone stops
// moving as a piston and the response goes ragged. The lp is two sections
// (24dB/oct): a guitar speaker falls off a cliff above 5kHz, and the single
// section this had (12dB/oct) let through enough of a driven amp's top that
// every distorted tone carried a fizz no cab ever passed.
const CABS = [
  { hp: 85,  lp: 4200,  pf: 2400, pg: 5,   nf: 1150, ng: -4, rf: 110, rg: 3.5, bf: 1700, bg: -2.5 },   // 4x12
  { hp: 95,  lp: 4700,  pf: 2700, pg: 4.5, nf: 1050, ng: -3, rf: 120, rg: 3,   bf: 1900, bg: -2 },     // 2x12
  { hp: 105, lp: 5100,  pf: 3000, pg: 4,   nf: 950,  ng: -3, rf: 135, rg: 2.5, bf: 2100, bg: -2 },     // 1x12
  { hp: 190, lp: 5800,  pf: 3400, pg: 3.5, nf: 850,  ng: -2, rf: 240, rg: 2,   bf: 2400, bg: -1.5 },   // 1x8 (small)
  { hp: 25,  lp: 15000, pf: 3000, pg: 0,   nf: 1000, ng: 0,  rf: 100, rg: 0,   bf: 2000, bg: 0 },      // di — no cab
];

// Pickups: where the resonance sits and how sharp it is. This peak, and not the
// number of coils, is what you hear when you flick the selector.
const PICKUPS = [
  { f: 6200, q: 2.2, g: 7.5, lp: 11000 },   // single coil — bright, peaky
  { f: 3100, q: 1.5, g: 5,   lp: 6500 },    // humbucker — lower, fatter, darker
  { f: 4400, q: 1.8, g: 6,   lp: 8500 },    // p90 — between the two
];

// ---- the fretboard ------------------------------------------------------
// Standard tuning, low to high, and each open string's own stiffness: the
// three wound strings far stiffer than the three plain ones, and within each
// set the thinner string the less stiff. These are the values the old
// pitch-only guess gave each open string, so an open note sounds as it did.
const OPEN = [40, 45, 50, 55, 59, 64];
const OPEN_F = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63];
const B_OPEN = [2.5e-4, 1.77e-4, 1.25e-4, 3.4e-5, 3.0e-5, 2.5e-5];
const NSTR = 6;
// Where a note sits on a string, in frets (fractional for a note between
// semitones). Negative is below the open string: not playable there.
// A velocity at or under this is a dead note (the fretting hand muting the
// string): a percussive chk at the pick's strength, not a pitch.
const DEAD_VEL = 0.1;
// How much of what the played strings put into the bridge reaches a string
// ringing in sympathy, at the top of the symp control. Measured on a held A3:
// what the open strings carry on with after it is let go sits about 25dB
// under the note at the top of the control and 35dB under at its default.
const SYM_K = 0.016;
// The bridge's coupling between a string's two planes, in radians a second
// (applied per lap as this over the note's frequency, so a high note trades
// between its planes no faster than a low one).
const COUPLE_RATE = 0.35;
function fretOf(s, f) { return 12 * Math.log2(f / OPEN_F[s]); }
// The left hand covers four frets from where the index finger is. A note in
// that window costs nothing to reach, one outside it costs the stretch, an
// open string is nearly free low on the neck and an odd reach high up, and
// past the 12th fret it is a little less likely anyone goes.
function placeCost(fret, hand) {
  if (fret < -0.3 || fret > 24.3) return 1e9;
  if (fret < 0.5) return 0.3 + (hand > 7 ? 0.8 : 0);
  const d = fret < hand ? hand - fret : (fret > hand + 3 ? fret - hand - 3 : 0);
  return d + (fret > 12 ? 0.3 : 0);
}

// The oversampling filters' section Qs: a 6th-order Butterworth as three biquads.
const OS_Q = [0.5176, 0.7071, 1.9319];

function softClip(x) {
  // Cheap tanh-alike: rational, monotonic, and it flattens rather than folds.
  if (x > 3) return 1; if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}
// A wire up to k, then a smooth bend that never passes 1. The preamp stages
// are softClip, whose knee starts almost at zero, which is what a triode does;
// a power amp and an output limiter are not: they are linear until the rails.
// Measured, the output safety used to be softClip behind a 2.6x trim, and on
// a CLEAN amp a hard-picked note had its harmonics above 1kHz squeezed by the
// knee on every peak — a hard pick came out no brighter than a soft one.
function knee(x, k) {
  const ax = x < 0 ? -x : x;
  if (ax <= k) return x;
  const t = (ax - k) / (1 - k);
  const y = k + (1 - k) * t / (1 + t);
  return x < 0 ? -y : y;
}

// One polarization of a string: a delay line, the fractional-delay allpass
// that tunes it, the dispersion cascade, and the loss filter. A string has two.
function makeLine() {
  return {
    buf: new Float32Array(DLEN), w: 0,
    len: 200, eta: 0, apX: 0, apZ: 0,     // fractional-delay allpass
    c: 0, ap: new Float64Array(NAP * 2),   // dispersion cascade (stiffness)
    lp: 0, damp: 0.5, g: 0.96,             // loop damping and loss
    pkTap: 8, dc: 0,
  };
}
function resetLine(ln) {
  ln.buf.fill(0); ln.lp = 0; ln.apX = 0; ln.apZ = 0; ln.dc = 0; ln.ap.fill(0);
}

// A string vibrates in two planes, and the pickup and the bridge do not treat
// them alike. The plane towards the pickup is the one it senses, and it is
// also the plane the bridge gives way in, so it is lost into the body faster;
// the plane across the top is sensed about half as well, rings longer, and
// sits a fraction of a hertz away because the bridge is not equally stiff in
// both directions. Together that is what gives a real note its two-stage
// decay — a quick fall as the plane the pick set moving gives its energy up,
// then the long ring of the other — and the slow swell under a held note as
// the two drift in and out of phase. One line gives one exponential, and a
// single exponential is one of the things the ear reads as a synth: measured
// before this, the envelope fell in a dead straight line from the first
// 50ms to the last.
function makeString() {
  return {
    id: -1, active: false, gate: false, age: 0,
    note: 60, freq: 110, target: 110, glide: 1, vel: 1,
    a: makeLine(), b: makeLine(),
    dcX: 0, dcY: 0,                        // dc blocker on the way out
    damp: 0.5, relG: 1,
    lossKey: -1,                           // (sustain, mute, stiff) the losses were set for
    str: 0, fret: 0, r: 1,                 // which string, where on it, and the vibrating length (1 open)
    struckAt: -1e9,                        // the frame it was last picked
    sym: false,                            // ringing in sympathy, not played
    dead: false,                           // a dead (muted) note: a chk, not a pitch
    vt: 0, vibPh: 0, vibB: 0,
    cc: 1, cs: 0,                          // the planes' coupling rotation, per lap              // time since the pick, vibrato phase and offset
    relAt: -1,                             // a release whose finger noise is still to come
    bend: 0,                               // tension-modulation pitch offset, decaying
    env: 0, quiet: 0,
    top: 0, hold: 1, leak: 0,              // bloom: the level it holds up to, and how
  };
}

// ---- dispersion ---------------------------------------------------------
// A stiff string's partials run sharp: partial n sits at n*f0*sqrt(1 + B*n*n),
// B the inharmonicity coefficient. On a guitar that is about 2e-4 for the
// wound low E (its 10th partial ~15 cents sharp, the 16th ~45: the clank of
// a wound string) and a tenth of that on the plain strings, where it is
// barely a shimmer. In a waveguide that is a loop whose delay FALLS with
// frequency, and a cascade of NAP identical first-order allpasses does that:
// each one's delay is (1-c)/(1+c) at DC and falls towards one sample. The
// coefficient is solved (bisection) to put ONE partial exactly where the law
// says; the partials either side follow it as closely as a first-order
// cascade's shape allows. The two allpasses at a fixed coefficient this
// replaces swung under a sample over the whole band: measured, every partial
// of a low E came out dead harmonic at the default stiffness.
//
// The phase delay of one stage at w, in samples (its group delay at DC is
// (1-c)/(1+c); the phase delay is what the loop's resonances actually follow,
// and solving from the group delay instead lands at a third of the stretch).
function apPhaseDelay(c, w) {
  const cw = Math.cos(w), sw = Math.sin(w);
  const ph = Math.atan2(-sw, c + cw) - Math.atan2(-c * sw, 1 + c * cw);
  return -ph / w;
}
// Solve c so the cascade's phase delay at wRef is drop samples short of its
// delay at DC. Monotonic in c, so bisection. The cap keeps the cascade's own
// DC delay inside a short loop's budget: a note at the top of the neck has
// fewer samples to spend than the stretch would like.
function dispCoef(drop, wRef, maxDelay) {
  if (drop <= 0 || maxDelay < NAP) return 0;
  const tau = maxDelay / NAP;
  let lo = Math.max(-0.95, (1 - tau) / (1 + tau)), hi = 0;
  for (let i = 0; i < 28; i++) {
    const c = 0.5 * (lo + hi);
    const d = NAP * ((1 - c) / (1 + c) - apPhaseDelay(c, wRef));
    if (d > drop) lo = c; else hi = c;
  }
  return 0.5 * (lo + hi);
}

// The loop's filters, in order, on one sample read off the line: the
// fractional-delay allpass (so the string is in tune between samples too),
// the dispersion cascade (stiffness: it stretches the upper partials sharp)
// and the damping one-pole. What comes out is what goes back on the line,
// less the loop's loss.
function lineFilter(ln, xi) {
  let y = ln.eta * (xi - ln.apZ) + ln.apX;
  ln.apX = xi; ln.apZ = y;
  const c = ln.c;
  if (c !== 0) {
    const ap = ln.ap;
    for (let k = 0; k < NAP * 2; k += 2) {
      const yk = c * y + ap[k] - c * ap[k + 1];
      ap[k] = y; ap[k + 1] = yk; y = yk;
    }
  }
  ln.lp += ln.damp * (y - ln.lp);
  return ln.lp;
}

// One sample round one polarization: read the line, run the loop's filters,
// write back with the loss and whatever is being pushed in from outside.
// Returns what the pickup senses of this plane — the wave at the pickup
// combed against the tap under it.
function lineStep(ln, relG, inject, leak) {
  const buf = ln.buf, w = ln.w, len = ln.len;
  const xi = buf[(w - len + DLEN) & DMASK];
  let fed = lineFilter(ln, xi) * ln.g * relG + inject;
  if (fed > 4) fed = 4; else if (fed < -4) fed = -4;
  // A held-up loop (bloom) would hold up a standing offset too, which the
  // damping filter passes better than it does the note: it is leaked away.
  if (leak > 0) { ln.dc += leak * (fed - ln.dc); fed -= ln.dc; }
  buf[w] = fed;
  ln.w = (w + 1) & DMASK;
  // The pickup reads one point of the string, which combs it again: the wave
  // arriving at the pickup against the one that passed it on the way to the
  // bridge, a tap further back in the same line. BOTH are read off the line,
  // not one off the line and one from after the dispersion cascade: the
  // cascade holds the lows back twenty samples longer than the highs, so a
  // tap of the raw line against the cascade's output was no comb at all
  // but a different filter for every partial (measured: the 1-2kHz band
  // 9dB down and the mids 4dB up against the same string with no stiffness,
  // and a hard pick's edge gone with it).
  return xi - buf[(w - len + ln.pkTap + DLEN) & DMASK] * 0.78;
}

// ---------------------------------------------------------------------------
// The event queue: parallel typed arrays, not an array of objects.
//
// It used to be a plain array, and every note cost two object literals, a
// sort() with a fresh comparator closure, and — on a stop — a filter() building
// a whole new array. All of that is garbage generated ON THE AUDIO THREAD, and
// a GC pause there is a dropout, which is the one failure this file cannot
// afford. Nothing below allocates after construction.
//
// It stays ordered by inserting from the back rather than by sorting the whole
// queue: the transport schedules ahead in time order, so the common case moves
// nothing at all and an out-of-order arrival walks past a handful of pending
// note-offs. The walk stops on a tie, so equal timestamps keep their insertion
// order — the same guarantee the stable sort it replaces gave, and what makes
// a note-on and the note-off of the step before it land in the right order.
// ---------------------------------------------------------------------------
// The caller's own cap is soft: it drops ONE event when the queue is over 128
// and then pushes two, so a burst posted faster than it is consumed grows by
// one event per note. That is the behaviour this replaced and it is preserved
// exactly, quirk included, so no song renders differently. QCAP is a hard
// backstop far above it — reaching it needs ~900 notes queued on one track at
// once, which nothing this transport can do — and it exists only so a fixed
// buffer can never be overrun.
const QCAP = 1024;
class EventQueue {
  constructor() {
    // Frames are f64: at 48k an int32 runs out after about twelve hours, and a
    // f32 stops being able to name every frame after about three minutes.
    this.at    = new Float64Array(QCAP);
    this.id    = new Float64Array(QCAP);
    this.note  = new Float64Array(QCAP);
    // freq, vel and glide are f64 as well, and deliberately. An f32 round trip
    // moves a frequency by about a part in ten million, which is inaudible on
    // its own and still enough to decorrelate an oscillator's phase within a
    // few hundred samples — so a song would not render the same as it used to.
    // Six arrays of 1024 f64 is 48KB a track; bit-exactness is worth more.
    this.freq  = new Float64Array(QCAP);
    this.vel   = new Float64Array(QCAP);
    this.glide = new Float64Array(QCAP);
    this.off   = new Uint8Array(QCAP);
    this.head = 0;
    this.len = 0;
    // One scratch event, reused by every shift(). The consumers copy the
    // primitives they want straight out of it and never keep a reference, so
    // a second one could never be observed.
    this.ev = { at: 0, off: false, leg: false, id: 0, note: 0, freq: 0, vel: 0, glide: 0 };
  }

  _move(d, s) {
    this.at[d] = this.at[s]; this.id[d] = this.id[s]; this.note[d] = this.note[s];
    this.freq[d] = this.freq[s]; this.vel[d] = this.vel[s]; this.glide[d] = this.glide[s];
    this.off[d] = this.off[s];
  }

  // Slide the live window back to the front. copyWithin is a memmove on a
  // typed array — no allocation — and it only runs once the window has walked
  // to the end of the buffer: with a couple of events live that is one memmove
  // of a couple of events per thousand pushed, about once a minute of playing.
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
    if (this.len >= QCAP) this.dropOldest();          // the callers cap first
    if (this.head + this.len >= QCAP) this._compact();
    let j = this.head + this.len - 1;
    while (j >= this.head && this.at[j] > at) { this._move(j + 1, j); j--; }
    const i = j + 1;
    // off: 1 a note-off, 0 a note-on, 2 a note-on played legato (a hammer-on
    // or pull-off, when it lands on the string the last note is on).
    this.at[i] = at; this.off[i] = off === true ? 1 : (off | 0); this.id[i] = id;
    this.note[i] = note; this.freq[i] = freq; this.vel[i] = vel; this.glide[i] = glide;
    this.len++;
  }

  headAt() { return this.at[this.head]; }

  shift() {
    const i = this.head, e = this.ev;
    e.at = this.at[i]; e.off = this.off[i] === 1; e.leg = this.off[i] === 2; e.id = this.id[i];
    e.note = this.note[i]; e.freq = this.freq[i]; e.vel = this.vel[i]; e.glide = this.glide[i];
    this.head++; this.len--;
    if (this.len === 0) this.head = 0;
    return e;
  }

  // A stop keeps only the note-offs that land before it: a note that has not
  // started must not start, and a release past the stop has nothing left to
  // release. Compacted in place, in order, so the filter() is gone as well.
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

class GuitarProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const a = (name, defaultValue, minValue, maxValue) =>
      ({ name, defaultValue, minValue, maxValue, automationRate: "a-rate" });
    const k = (name, defaultValue, minValue, maxValue) =>
      ({ name, defaultValue, minValue, maxValue, automationRate: "k-rate" });
    return [
      // The four track sliders
      a("drive", 0.5, 0, 1), a("tone", 0.5, 0, 1), a("bloom", 0.5, 0, 1), k("sustain", 0.4, 0, 1),
      // String + pickup
      k("pick", 0.28, 0.02, 0.5), k("pnoise", 0.5, 0, 1), k("stiff", 0.25, 0, 1),
      k("pkup", 0.12, 0.02, 0.5), a("mute", 0, 0, 1),
      // The hands: vibrato, sympathetic ringing, finger noise
      k("vib", 0.3, 0, 1), k("symp", 0.3, 0, 1), k("fnoise", 0.35, 0, 1),
      // Amp
      a("bass", 0.5, 0, 1), a("mid", 0.5, 0, 1), a("treb", 0.5, 0, 1),
      a("pres", 0.4, 0, 1), a("mast", 0.5, 0, 1), a("sag", 0.3, 0, 1),
      // Cab + amp-side effects
      a("mic", 0.35, 0, 1), a("trem", 0, 0, 1), a("tremr", 0.4, 0, 1), a("sprg", 0, 0, 1),
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate;
    this.alive = true;
    this.queue = new EventQueue();
    this.voices = []; for (let i = 0; i < MAXV; i++) this.voices.push(makeString());
    this.tick = 0;
    this.lastFreq = 110;
    this.glideSec = 0;
    // Discrete settings — messages, not params
    this.ampModel = 2; this.cabModel = 0; this.pkupType = 1; this.tremSquare = 0;
    // k-rate control values the note handlers need, read once per block.
    this.pickPos = 0.28; this.pickHard = 0.5; this.pkupPos = 0.12; this.palm = 0;
    // The fretboard: where the hand is (the index finger's fret), the last
    // string a note went to (a slide stays on it), and the last chord's
    // onset and direction (a strum alternates down and up).
    this.hand = 1; this.lastString = -1;
    this.lastChordAt = -1e9; this.lastDown = true;
    // A chord being placed, and plucks waiting for the pick to reach their
    // string. Fixed arrays: nothing here allocates per note.
    this.gId = new Float64Array(16); this.gNote = new Float64Array(16);
    this.gFreq = new Float64Array(16); this.gVel = new Float64Array(16);
    this.gGlide = new Float64Array(16); this.gStr = new Int8Array(16);
    this.gLeg = new Uint8Array(16);
    this.gOrd = new Int8Array(16); this.gN = 0;
    this.dp = new Float64Array(NSTR * NSTR); this.dpFrom = new Int8Array(NSTR * NSTR);
    this.pAt = new Float64Array(16); this.pStr = new Int8Array(16);
    this.pId = new Float64Array(16); this.pNote = new Float64Array(16);
    this.pFreq = new Float64Array(16); this.pVel = new Float64Array(16);
    this.pGlide = new Float64Array(16); this.pOff = new Uint8Array(16); this.pN = 0;
    this.pDead = new Uint8Array(16);
    // The hands' controls, read once per block.
    this.vib = 0.3; this.symp = 0.3; this.fnoise = 0.35;
    // What the played strings put into the bridge, for the open strings to
    // ring in sympathy with (the last sample's).
    this.bridge = 0;
    // Finger squeak: a resonance swept by the finger sliding over a wound
    // string's windings. And the thump of a finger lifting off a string.
    this.sqEnv = 0; this.sqLen = 1; this.sqT = 0; this.sqF0 = 1500; this.sqF1 = 2500;
    this.sqY1 = 0; this.sqY2 = 0; this.sqLvl = 0;
    this.thEnv = 0; this.thLP = 0; this.thLP2 = 0;
    this.thDecay = Math.exp(-1 / (0.012 * this.sr));   // the thump dies in ~12ms
    this.curFrame = 0; this.curSustain = 0.4; this.curStiff = 0.25;
    // The last fretted note's fret and when it was picked: the hand moving a
    // long way quickly onto a wound string squeaks.
    this.lastPlayAt = -1e9; this.handMoved = 0; this.sqArmed = 0;
    // Scratch for building a pluck. Allocating one on the audio thread per note
    // is exactly the sort of thing that shows up as a click under load.
    this.scratch = new Float32Array(DLEN);

    // The guitar's own tone pot, before the amp.
    this.toneLP = 0;
    // Pickup: resonance then the cable's roll-off.
    this.pkPeak = bq(); this.pkLP = bq();
    // Amp: two gain stages around the stack, then presence into the power amp.
    this.inHP = bq(); this.stackLo = bq(); this.stackMid = bq(); this.stackHi = bq();
    this.ampVoice = bq(); this.presence = bq();
    this.stage1DC = 0; this.stage1DCx = 0;
    this.sagEnv = 0;
    // The amp runs at twice the rate: three biquads up, three down (a 6th-order
    // Butterworth each way at 0.42 of the host rate). Everything from the first
    // gain stage to the power amp sits between them.
    this.up = [bq(), bq(), bq()]; this.dn = [bq(), bq(), bq()];
    // Cab
    this.cabHP = bq(); this.cabPeak = bq(); this.cabLP = bq(); this.cabLP2 = bq(); this.cabNotch = bq();
    this.cabRes = bq(); this.cabRip = bq();
    this.outDC = 0; this.outDCx = 0;
    // Tremolo
    this.tremPh = 0;
    // Spring reverb: four allpasses for the dispersion (the "boing"), two combs
    // for the tail, and a band-pass because a spring pan has no top or bottom.
    this.spAP = [];
    for (const n of [149, 211, 331, 461]) this.spAP.push({ b: new Float32Array(n), i: 0, n });
    this.spC = [];
    for (const n of [1237, 1747]) this.spC.push({ b: new Float32Array(n), i: 0, n });
    this.spHP = bq(); this.spLP = bq(); this.spOut = 0;
    // The strings' output for one render quantum, and the trained amp's.
    this.di = new Float32Array(128); this.ay = new Float32Array(128);
    // The trained amps (nam.js's captures): the weights by index, the models
    // built from them the first time each is picked, and the one playing.
    this.amps = []; this.kern = null; this.nam = null; this.namIdx = -1;
    this.namG = 0; this.namIn = 0; this.namSag = 0; this.namLvl = 1;
    this.nBass = bq(); this.nMid = bq(); this.nTreb = bq(); this.nPres = bq();

    this.coefKey = -1;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  // The model for the amp picked, or none (di, or its weights not here yet,
  // when the circuit below plays instead).
  swapAmp() {
    const a = this.amps[this.ampModel];
    if (!a) { this.nam = null; if (this.ampModel === AMP_DI) this.namIdx = this.ampModel; return; }
    if (!a.model) {
      a.model = NAM.buildModel("WaveNet", a.cfg, a.w, this.kern);
      a.model.lvl = a.lvl;
      NAM.prewarm(a.model, "WaveNet", 48000);
    }
    this.nam = a.model; this.namIdx = this.ampModel; this.namG = 0; this.namSag = 0;
  }

  onMessage(m) {
    if (!m) return;
    if (m.type === "amps") {
      // {idx, cfg, w: Float32Array, lvl: [5 levels]} each, and the SIMD kernel's bytes
      try { this.kern = m.kernel ? new WebAssembly.Module(m.kernel) : null; } catch { this.kern = null; }
      for (const a of m.amps) this.amps[a.idx] = { cfg: a.cfg, w: a.w, lvl: a.lvl, model: null };
      this.namIdx = -1;
      return;
    }
    if (m.type === "note") {
      if (this.queue.len > 128) this.queue.dropOldest();
      // Notes asked for at the same instant are a chord: they are gathered
      // when they come due, put on strings together, and strummed (playGroup).
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.push(at, m.legato ? 2 : 0, m.id, m.note, m.freq, m.vel, m.glide);
      this.queue.push(at + Math.max(1, Math.round(m.dur * this.sr)), true, m.id, 0, 0, 0, 0);
    } else if (m.type === "off") {
      const at = Math.max(0, Math.round(m.when * this.sr));
      this.queue.keepOffsBefore(at);
      this.allOff = at;
      this.pN = 0;
    } else if (m.type === "set") {
      if (m.amp !== undefined) this.ampModel = Math.max(0, Math.min(AMPS.length - 1, m.amp | 0));
      if (m.cab !== undefined) this.cabModel = Math.max(0, Math.min(CABS.length - 1, m.cab | 0));
      if (m.pkupType !== undefined) this.pkupType = Math.max(0, Math.min(PICKUPS.length - 1, m.pkupType | 0));
      if (m.tremSquare !== undefined) this.tremSquare = m.tremSquare ? 1 : 0;
      if (m.glide !== undefined) this.glideSec = Math.max(0, m.glide);
      this.coefKey = -1;       // force a coefficient rebuild on the next block
    } else if (m.type === "dispose") {
      this.alive = false;
    }
  }

  // Pluck: load the string with what a pick actually leaves behind.
  //
  // A plucked string starts as a triangle — pulled aside at the pick and let
  // go — and the delay line here carries the string's VELOCITY wave, because a
  // magnetic pickup reads velocity, not position. The velocity wave of a
  // released triangle is a bipolar rectangle: one level from the nut to the
  // pick, the opposite level from the pick to the bridge, zero-mean. Its
  // spectrum is the 1/n of a real pluck with the pick-position comb already in
  // it (a harmonic with a node under the pick is not excited, which is why
  // picking by the bridge is thin and over the neck is round).
  //
  // It used to be a lowpassed noise burst, the Karplus-Strong original, and
  // that was most of what made the instrument sound synthesised: a noise burst
  // has a FLAT spectrum up to its roll-off, so every attack was a zap that the
  // amp then clipped, and its harmonic balance was a fresh random draw per
  // note (measured: the same note twice differed by 3dB, and E2's second
  // harmonic came out 11dB over its fundamental). The noise survives only as
  // the scrape of the pick, mixed in under the pulse.
  //
  // The rectangle's corners are rounded by how the pick lets go: a plectrum
  // releases in a fraction of a millisecond, a thumb over two, and a harder
  // hit is a faster release — which is what makes velocity brightness rather
  // than only level. The smoothing runs round the loop twice so the wrap is
  // as smooth as the pick edge; a seam there would be a click once a period.
  //
  // A string already ringing keeps some of what it had — that is what
  // re-picking a held note sounds like, and it is free here.
  //
  // The scrape of the pick is a BURST at the pick point, a couple of
  // milliseconds of noise on the pulse's edge, not a hiss laid round the
  // whole loop: spread round the loop it rang with the string as a noise
  // floor under every partial, which is a breathy synth and not a scratch.
  // No two picks land in quite the same place or quite as hard, so each
  // note moves the position and the hardness by a few percent — enough that
  // a run of equal notes is not one sample eight times, and far under what
  // the ear reads as a different note.
  pluck(v, hard, vel, keepAmt) {
    const h = Math.max(0, Math.min(1, hard * (0.15 + 0.85 * vel) * (1 + (Math.random() - 0.5) * 0.08)));
    // The pick knob is a place on the BODY, a fraction of the open string's
    // length from the bridge; a fretted string is shorter, so the same place
    // is further along it (pick / r), and above the 12th fret the pick is
    // near the middle of what is left, which is the hollow, flute-like sound
    // of playing high on the neck over the pickups.
    const pos = Math.max(0.02, Math.min(0.5, this.pickPos / v.r * (1 + (Math.random() - 0.5) * 0.06)));
    // The release's corner: ~300Hz for a thumb (half a millisecond of letting
    // go), 5kHz for a hard plectrum, exponential between like every brightness.
    // Velocity has most of its say here: a light stroke lets the string slide
    // off the pick, a hard one snaps it, so a soft note is round and a hard
    // one has an edge, which is the one thing a sequenced guitar part most
    // needs to read as played.
    const fcEx = Math.min(5000, 300 * Math.pow(2, h * 4.5));
    const aEx = 1 - Math.exp(-2 * Math.PI * fcEx / this.sr);
    const keep = v.env > 1e-4 ? keepAmt : 0;
    // Level follows the hit. The two planes together carry what the one line
    // used to, so the amps' gain structure is unchanged.
    const amp = 1.1 * (0.06 + Math.pow(vel, 1.25) * 0.94);
    const tmp = this.scratch;
    const f = Math.max(20, v.freq * (1 + v.bend));
    for (let side = 0; side < 2; side++) {
      const ln = side ? v.b : v.a;
      const L = ln.len;
      // The pulse spans the whole PERIOD, not the delay line. The loop is the
      // line plus its filters, and the dispersion cascade is a long one: at
      // DC it holds a sixth of a stiff low E's period. Written over the line
      // alone the pulse was short by that much, with a hard step where the
      // missing piece should have been — a step the pick's release never
      // rounded, so every note had the same edge whatever the velocity
      // (measured: a hard pick no brighter than a soft one in the 1-2kHz
      // band, and that band 7dB up on an unstiff string's). So the part of
      // the period the cascade holds is fed THROUGH the cascade first, as if
      // it had already entered, and the line gets the rest: one consistent
      // period, no seam.
      const P = Math.max(L, Math.round(this.sr / f));
      const G = P - L;
      // The plane across the pickup is set moving by the pick's edge rather
      // than its release, so it gets a rounder pulse from a little further up
      // the string: close enough to be the same note, far enough that its
      // partials are not the other plane's in a different proportion. With
      // identical pulses the two planes crossed in level with every partial
      // at once, and every partial's beat went through its null together — a
      // tremolo, measured as a 10dB hole in the mids a tenth of a second in.
      const off = Math.max(1, Math.min(P - 1, Math.round((side ? Math.min(0.5, pos * 1.18) : pos) * P)));
      const p = off / P;
      const ae = side ? aEx * 0.7 : aEx;
      let z = 0;
      for (let lap = 0; lap < 2; lap++) {
        for (let i = 0; i < P; i++) {
          z += ae * ((i < off ? (1 - p) : -p) - z);
          if (lap === 1) tmp[i] = z;
        }
      }
      // The pick lets go at an angle: most of the energy goes into the plane
      // it was moving in, some into the other.
      const g = amp * (side ? 0.8 : 1);
      for (let i = 0; i < G; i++) lineFilter(ln, tmp[i] * g);
      for (let i = G; i < P; i++) {
        const idx = (ln.w - L + (i - G) + DLEN * 2) & DMASK;
        ln.buf[idx] = ln.buf[idx] * keep + tmp[i] * g;
      }
      if (side) break;
      // The scrape, on the pulse's edge, in the plane towards the pickup:
      // shorter and brighter the harder the pick.
      const nb = Math.min(L, Math.max(8, Math.round(this.sr * (0.003 - h * 0.002))));
      const sc = amp * (0.05 + h * h * 0.3);
      const a2 = Math.min(0.95, aEx * 3);
      const o0 = Math.max(0, off - G);
      z = 0;
      for (let i = 0; i < nb; i++) {
        z += a2 * ((Math.random() * 2 - 1) - z);
        const idx = (ln.w - L + o0 + i + DLEN * 2) & DMASK;
        ln.buf[idx] += z * sc;
      }
    }
    v.env = amp * 0.5;
    v.quiet = 0;
    // Tension modulation: a hard pluck stretches the string, so the note starts
    // a little sharp and settles as the amplitude falls — the "boing" of a
    // picked low string. Up to ~15 cents, gone in a tenth of a second.
    v.bend = 0.009 * h * vel;
  }

  // The losses, from times rather than per-period gains.
  //
  // A Karplus-Strong loop loses a fixed fraction per lap, and a lap is one
  // period — so one loop gain gives a low E a four-second ring and the E two
  // octaves up a quarter of that, and the top of the neck plinks. Measured
  // before this: at the default sustain E2 rang 1.6s and E6 0.08s. A real
  // string's decay is a TIME, a little shorter up the neck but not sixteen
  // times shorter, so the loss is set per note from a T60 in seconds: the loop
  // gain for the fundamental, and the damping one-pole solved (closed form)
  // so that the partials around 4kHz die in their own, shorter, time. The
  // one-pole also eats a little of a high note's fundamental on every lap,
  // and the loop gain makes that back.
  //
  // Palm muting is the same two numbers, both pulled hard down.
  //
  // The sustain slider's time is the ring of the plane ACROSS the pickup, the
  // one that lasts; the plane towards it, the one the pickup mostly hears,
  // is lost into the bridge in well under half that. So a note falls quickly for
  // its first few hundred milliseconds and then settles onto the long tail,
  // which is the shape every plucked string has and no single loop gives.
  setLosses(v, sustain, mute, stiff) {
    const f = Math.max(20, v.freq * (1 + v.bend) * (1 + v.vibB));
    const Tp = 1 / f;
    // A dead note is the fretting hand lying across the string without
    // pressing it down: the string is stopped almost at once, and its highs
    // first, which leaves the pick's chk and a thud of a pitch.
    const dm = v.dead ? 1 : mute;
    const T = 1.4 * Math.pow(2, sustain * 3.6) * Math.pow(82.4 / f, 0.2) * (1 - mute * 0.9) * (1 - mute * 0.9) * (v.dead ? 0.03 : 1);
    const Th = T * (0.34 - dm * 0.3);
    const g0 = Math.pow(10, -3 * Tp / T);
    const gh = Math.min(0.9999, Math.pow(10, -3 * Tp / Th) / g0);
    // |H(w)| = gh for the one-pole lp += a (x - lp), at w = 2 pi 3000 / sr: the
    // partials up there die in a third of the ring. At a fifth of a ring half
    // this long (what it was) every note went from bright to dark inside a
    // few hundred milliseconds, and through a driven amp that is heard as a
    // filter closing: a squelch, not a string.
    const c = Math.cos(2 * Math.PI * Math.min(3000, this.sr * 0.4) / this.sr);
    const g2 = gh * gh;
    const b = 1 - g2 * c, A = 1 - g2;
    const disc = b * b - A * A;
    const r = disc > 0 ? (b - Math.sqrt(disc)) / A : 0;
    const a = Math.max(0.03, Math.min(1, 1 - r));
    // The one-pole's own gain at the fundamental, which the loop gain makes back
    // (bounded: the loop must stay lossy at every frequency).
    const w0 = 2 * Math.PI * f / this.sr;
    const rr = 1 - a;
    const h0 = Math.max(a / Math.sqrt(1 - 2 * rr * Math.cos(w0) + rr * rr), 0.6);
    v.damp = a;
    v.a.damp = a; v.b.damp = a;
    v.b.g = Math.min(0.9998, g0 / h0);
    v.a.g = Math.min(0.9998, Math.pow(10, -3 * Tp / (T * 0.38)) / h0);
    v.lossKey = sustain * 4 + mute + stiff * 16;
  }

  // Strings not being played ring in sympathy with the ones that are: what
  // the played strings put into the bridge reaches every string on it, and
  // an open string whose partials line up with the note's (a fifth, an
  // octave, the same note) builds up to a faint ring of its own, which
  // carries on under the next note. The string's own resonance does the
  // choosing: everything else it is fed just dies in it. That shimmer under
  // a guitar is a thing a synth never has. Any string not sounding becomes
  // one, at its open pitch, and lets go on its own if nothing builds up in it.
  wakeSympathy(sustain, stiff, except) {
    if (this.symp < 0.005) return;
    for (let s = 0; s < NSTR; s++) {
      if (s === except) continue;
      const v = this.voices[s];
      if (v.active) continue;
      resetLine(v.a); resetLine(v.b);
      v.id = -1; v.active = true; v.gate = true; v.sym = true; v.dead = false;
      v.str = s; v.fret = 0; v.r = 1;
      v.freq = v.target = OPEN_F[s]; v.glide = 1; v.bend = 0; v.vibB = 0; v.top = 0; v.hold = 1; v.leak = 0;
      v.relG = 1; v.env = 0; v.quiet = 0; v.relAt = -1;
      this.setLosses(v, sustain, this.palm, stiff);
      this.retune(v, stiff);
    }
  }

  // A hammer-on or a pull-off: the next note on the same string with no new
  // pick. Hammered (up), the fretting finger comes down on the string and
  // the note it was ringing carries on at the new length, with the tap of
  // the finger on top; pulled off (down), the finger lifts sideways and
  // plucks the string a little as it goes. Either way most of the string's
  // energy carries over, which is the smooth, connected sound of a legato
  // line. Asked for by tying a note into the next one, as a slide is.
  legatoOn(s, id, note, freq, vel, sustain, stiff, frame) {
    const v = this.voices[s];
    const up = freq > v.target;
    v.id = id; v.note = note; v.vel = vel;
    v.gate = true; v.relG = 1; v.relAt = -1; v.age = ++this.tick;
    v.target = v.freq = freq; v.glide = 1; v.bend = 0; v.vibB = 0; v.vt = 0;
    v.fret = Math.max(0, fretOf(s, freq));
    v.r = Math.max(0.12, Math.min(1, Math.pow(2, -v.fret / 12)));
    v.struckAt = frame;
    this.lastFreq = freq;
    this.moveHand(v.fret);
    this.setLosses(v, sustain, this.palm, stiff);
    this.retune(v, stiff);
    this.pluck(v, up ? 0.15 : 0.3, vel * (up ? 0.3 : 0.45), 0.9);
    v.bend = 0;
  }

  // Play a note on string s. If the string is already sounding, the new note
  // replaces it, as it does on a guitar: one string, one note. Re-picking the
  // same note keeps half of what was ringing; a new fret on a ringing string
  // keeps almost none, since the pick and the fingertip stop it first.
  noteOn(s, id, note, freq, vel, glide, sustain, stiff, frame, dead) {
    const v = this.voices[s];
    const same = v.active && Math.abs(freq / v.target - 1) < 0.003;
    if (!v.active) { resetLine(v.a); resetLine(v.b); }
    v.sym = false; v.dead = !!dead; v.relAt = -1;
    v.vt = 0; v.vibPh = Math.random() * 0.5; v.vibB = 0; v.top = 0; v.hold = 1; v.leak = 0;
    v.id = id; v.note = note; v.vel = vel;
    v.active = true; v.gate = true; v.age = ++this.tick;
    v.target = freq;
    v.str = s;
    v.fret = Math.max(0, fretOf(s, freq));
    v.r = Math.max(0.12, Math.min(1, Math.pow(2, -v.fret / 12)));
    v.struckAt = frame;
    // A slide moves along the string the last note was on, from where it was.
    const gl = glide > 0 ? glide : this.glideSec;
    if (gl > 0) {
      const from = s === this.lastString && v.freq > 0 ? v.freq : this.lastFreq;
      v.freq = from; v.glide = 1 - Math.exp(-3 / (gl * this.sr / BLK));
    } else { v.freq = freq; v.glide = 1; }
    this.lastFreq = freq;
    this.lastString = s;
    v.relG = 1;
    v.bend = 0;
    this.setLosses(v, sustain, this.palm, stiff);
    this.retune(v, stiff);
    // A dead note is all pick: harder, and the scrape at the front of it.
    this.pluck(v, dead ? Math.min(1, this.pickHard + 0.3) : this.pickHard, vel, same ? 0.5 : 0.12);
    if (dead) v.bend = 0;
    // The fretting hand moving to a new fret on a wound string squeaks.
    // The hand having moved a few frets squeaks, on the first wound string
    // it then frets. Decided once per gesture (a note or a strum, more than
    // 80ms after the last), and only for a quick move: a hand that has had a
    // second to get there has lifted off the strings.
    if (!dead) {
      const gap = frame - this.lastPlayAt;
      if (gap > 0.08 * this.sr) {
        this.sqArmed = this.handMoved >= 2 && gap < this.sr ? this.handMoved : 0;
        this.handMoved = 0;
      }
      if (this.sqArmed && s < 3 && v.fret > 0.5) { this.squeak(this.sqArmed, vel); this.sqArmed = 0; }
      this.lastPlayAt = frame;
    }
    if (!dead) this.wakeSympathy(sustain, stiff, s);
  }

  // The squeak of a finger sliding along a wound string: the windings are a
  // washboard, so the sound is a resonance whose pitch is the finger's speed
  // over them, rising as it gets going and falling as it stops. Longer and
  // louder the further the hand went.
  squeak(dist, vel) {
    if (this.fnoise < 0.0025) return;
    const d = Math.min(1, dist / 7);
    this.sqLen = Math.round(this.sr * (0.03 + 0.07 * d));
    this.sqT = 0;
    this.sqF0 = 900 + Math.random() * 500;
    this.sqF1 = this.sqF0 * (1.6 + d + Math.random() * 0.4);
    this.sqLvl = this.fnoise * (0.25 + 0.75 * d) * (0.5 + 0.5 * vel) * 0.6;
    this.sqEnv = 1;
  }

  // Which string a single note goes on: the one the hand reaches most easily
  // (placeCost), avoiding a string that is still being held or was picked a
  // moment ago for another note (part of a strum or a fast arpeggio), keeping
  // a repeated note on its own string, and a slide on the string it left.
  pickString(freq, frame, gliding) {
    let best = -1, bc = 1e18;
    const recent = frame - 0.06 * this.sr;
    for (let s = 0; s < NSTR; s++) {
      const fret = fretOf(s, freq);
      let c = placeCost(fret, this.hand);
      const v = this.voices[s];
      if (v.active && !v.sym) {
        const sameNote = Math.abs(fret - v.fret) < 0.3;
        if (sameNote) c -= 1;
        else {
          if (v.gate) c += 1.5;
          if (v.struckAt > recent) c += 8;
        }
      }
      if (gliding && s === this.lastString) c -= 5;
      if (c < bc) { bc = c; best = s; }
    }
    // Under the low E or past the top of the neck nothing fits: the nearest
    // string takes it, tuned to the note (r clamps, so it is played as if
    // that string were retuned).
    if (bc >= 1e8) best = freq < OPEN_F[0] ? 0 : NSTR - 1;
    this.moveHand(fretOf(best, freq));
    return best;
  }

  moveHand(fret) {
    if (fret < 0.5) return;
    const h0 = this.hand;
    if (fret < this.hand) this.hand = Math.max(1, Math.round(fret));
    else if (fret > this.hand + 3) this.hand = Math.round(fret - 3);
    this.handMoved = Math.max(this.handMoved, Math.abs(this.hand - h0));
  }

  // A chord's notes on strings: lowest note on the lowest string used, each
  // next note on a higher string, the whole shape inside one hand position,
  // as near to where the hand already is as the chord allows. A small
  // search: every hand position, and for each the cheapest way to lay the
  // notes across the strings in order (dynamic programming, 6 x 6). A chord
  // no hand could make (more than six notes, or too wide) falls back to one
  // note at a time.
  placeChord(k) {
    const ord = this.gOrd;
    for (let i = 0; i < k; i++) ord[i] = i;
    for (let i = 1; i < k; i++) {
      const t = ord[i]; let j = i - 1;
      while (j >= 0 && this.gFreq[ord[j]] > this.gFreq[t]) { ord[j + 1] = ord[j]; j--; }
      ord[j + 1] = t;
    }
    let bestCost = 1e18, bestHand = -1;
    if (k <= NSTR) {
      for (let h = 1; h <= 19; h++) {
        const c = this.layChord(k, h, false) + 0.15 * Math.abs(h - this.hand);
        if (c < bestCost) { bestCost = c; bestHand = h; }
      }
    }
    if (bestHand > 0 && bestCost < 1e8) {
      this.layChord(k, bestHand, true);
      this.handMoved = Math.max(this.handMoved, Math.abs(bestHand - this.hand));
      this.hand = bestHand;
      return;
    }
    for (let i = 0; i < k; i++) this.gStr[ord[i]] = this.pickString(this.gFreq[ord[i]], -1e18, false);
  }

  // The cost of laying the sorted chord across the strings at hand h, and
  // with write set, the strings themselves (into gStr).
  layChord(k, h, write) {
    const dp = this.dp, from = this.dpFrom, ord = this.gOrd;
    for (let i = 0; i < k; i++) {
      for (let s = 0; s < NSTR; s++) {
        const c = placeCost(fretOf(s, this.gFreq[ord[i]]), h);
        let prev = 0, ps = -1;
        if (i > 0) {
          prev = 1e18;
          for (let t = 0; t < s; t++) if (dp[(i - 1) * NSTR + t] < prev) { prev = dp[(i - 1) * NSTR + t]; ps = t; }
        }
        dp[i * NSTR + s] = c + prev;
        from[i * NSTR + s] = ps;
      }
    }
    let best = 1e18, bs = -1;
    for (let s = 0; s < NSTR; s++) if (dp[(k - 1) * NSTR + s] < best) { best = dp[(k - 1) * NSTR + s]; bs = s; }
    if (write && bs >= 0) {
      for (let i = k - 1; i >= 0; i--) { this.gStr[ord[i]] = bs; bs = from[i * NSTR + bs]; }
    }
    return best;
  }

  // Everything that sounds at one instant: one note, or a chord. A chord is
  // strummed, and a strum has a direction: chords coming quickly after one
  // another alternate down and up, as a strumming hand does on the off-beats;
  // a chord after a pause is a downstroke. Down runs low string to high, up
  // high to low, a little faster and softer, the lowest strings barely
  // caught. A harder strum is a faster one: about 6ms a string flat out,
  // 10ms gently, so six strings take a few hundredths of a second.
  playGroup(frame) {
    const k = this.gN;
    if (k === 1) {
      const gl = this.gGlide[0] > 0 || this.glideSec > 0;
      if (this.gLeg[0] && !gl && this.gVel[0] > DEAD_VEL && this.tryLegato(frame)) return;
      this.gStr[0] = this.pickString(this.gFreq[0], frame, gl);
      this.queuePluck(0, frame, 1);
      return;
    }
    this.placeChord(k);
    let vmax = 0; for (let i = 0; i < k; i++) vmax = Math.max(vmax, this.gVel[i]);
    const down = !(frame - this.lastChordAt < 0.4 * this.sr && this.lastDown);
    this.lastChordAt = frame; this.lastDown = down;
    const dt = this.sr * (0.0105 - 0.0045 * vmax) * (down ? 1 : 0.85);
    // Order the chord by string, in the stroke's direction.
    const ord = this.gOrd;
    for (let i = 0; i < k; i++) ord[i] = i;
    for (let i = 1; i < k; i++) {
      const t = ord[i]; let j = i - 1;
      while (j >= 0 && (down ? this.gStr[ord[j]] > this.gStr[t] : this.gStr[ord[j]] < this.gStr[t])) { ord[j + 1] = ord[j]; j--; }
      ord[j + 1] = t;
    }
    for (let n = 0; n < k; n++) {
      const i = ord[n];
      // The pick loses a little on each string it crosses; an upstroke is
      // lighter all through, and the low strings only get the end of it.
      let g = 1 - 0.035 * n;
      if (!down) g *= this.gStr[i] < 2 ? 0.6 : 0.82;
      this.queuePluck(i, frame + Math.round(n * dt), g);
    }
  }

  // A tied note onto the string the last one is on, a few frets away:
  // hammered or pulled rather than picked.
  tryLegato(frame) {
    const s = this.lastString;
    if (s < 0) return false;
    const v = this.voices[s];
    if (!v.active || v.sym || v.dead) return false;
    const f = this.gFreq[0], fret = fretOf(s, f);
    const d = Math.abs(fret - v.fret);
    if (fret < -0.3 || fret > 24.3 || d < 0.5 || d > 5.3) return false;
    this.legatoOn(s, this.gId[0], this.gNote[0], f, this.gVel[0], this.curSustain, this.curStiff, frame);
    return true;
  }

  queuePluck(i, at, velScale) {
    if (this.pN >= 16) return;
    const p = this.pN++;
    // A velocity at or under DEAD_VEL is a dead note: the strike is the
    // pick's (as hard as a played note), the pitch is choked.
    const dead = this.gVel[i] <= DEAD_VEL;
    this.pAt[p] = at; this.pStr[p] = this.gStr[i]; this.pId[p] = this.gId[i];
    this.pNote[p] = this.gNote[i]; this.pFreq[p] = this.gFreq[i];
    this.pVel[p] = Math.max(0.05, (dead ? 0.4 + 4 * this.gVel[i] : this.gVel[i]) * velScale);
    this.pGlide[p] = this.gGlide[i];
    this.pOff[p] = 0; this.pDead[p] = dead ? 1 : 0;
  }

  // Plucks whose time has come. One whose note was already let go (a note
  // shorter than the strum reaching it) is picked and released at once.
  runPlucks(frame, sustain, stiff) {
    let w = 0;
    for (let p = 0; p < this.pN; p++) {
      if (this.pAt[p] <= frame) {
        this.noteOn(this.pStr[p], this.pId[p], this.pNote[p], this.pFreq[p], this.pVel[p], this.pGlide[p], sustain, stiff, frame, this.pDead[p] === 1);
        if (this.pOff[p]) this.noteOff(this.pId[p], sustain);
        continue;
      }
      if (w !== p) {
        this.pAt[w] = this.pAt[p]; this.pStr[w] = this.pStr[p]; this.pId[w] = this.pId[p];
        this.pNote[w] = this.pNote[p]; this.pFreq[w] = this.pFreq[p]; this.pVel[w] = this.pVel[p];
        this.pGlide[w] = this.pGlide[p]; this.pOff[w] = this.pOff[p]; this.pDead[w] = this.pDead[p];
      }
      w++;
    }
    this.pN = w;
  }

  // Letting go of a fretted note damps the string — it does not silence it, and
  // it does not sustain either. That in-between is most of what makes a guitar
  // part sound played rather than sequenced, so note-off sets a release damping
  // scaled by the sustain macro instead of cutting the voice.
  noteOff(id, sustain) {
    for (let p = 0; p < this.pN; p++) if (this.pId[p] === id) this.pOff[p] = 1;
    for (const v of this.voices) {
      if (!v.active || v.id !== id || !v.gate) continue;
      v.gate = false;
      // The finger lifting off is heard a moment later, unless the string is
      // played again first (the next note of a line), which is most releases.
      v.relAt = v.dead ? -1 : this.curFrame + Math.round(0.006 * this.sr);
      const T = 0.05 + sustain * 0.55;
      v.relG = Math.exp(-6.9 / Math.max(1, v.freq * T)) / Math.max(1e-6, v.b.g);
      if (v.relG > 1) v.relG = 1;
    }
  }

  // A finger lifting off: a soft thump. (The string used to fall back to its
  // open pitch here for a moment, which is what a careless hand does; under a
  // driven amp every released note ended in a chirp at some other pitch.)
  fingerOff(v) {
    const n = this.fnoise;
    if (n < 0.0025 || v.sym) return;
    this.thEnv += n * (0.2 + 0.8 * v.vel) * 0.35;
  }

  // Tune one polarization: the dispersion cascade for the string's stiffness,
  // then the integer and fractional delay that make up the rest of the period
  // once the cascade's and the loss filter's own delays are paid — without
  // that subtraction the string plays flat, and further flat the darker it is
  // set. Both are the phase delay AT THE NOTE, not at DC: the DC figure is out
  // by most of a sample for a note at the top of the neck.
  tuneLine(ln, f, B, vr) {
    const sr = this.sr;
    const Dtot = sr / f;
    const w = 2 * Math.PI * f / sr;
    // Partial nref must sit at nref*f0*sqrt(1 + B*nref*nref): a loop that is
    // Dtot*(1 - 1/sqrt(1 + B*nref*nref)) samples shorter at that frequency.
    const nref = Math.min(12, Math.max(2, Math.floor(0.9 / w)));
    const drop = Dtot * (1 - 1 / Math.sqrt(1 + B * nref * nref));
    const c = dispCoef(drop, nref * w, Dtot * 0.35);
    const apD = c !== 0 ? NAP * apPhaseDelay(c, w) : 0;
    const a = Math.max(0.03, ln.damp), r = 1 - a;
    const lpD = Math.atan2(r * Math.sin(w), 1 - r * Math.cos(w)) / w;
    let D = Dtot - lpD - apD;
    if (D < 8) D = 8;
    if (D > DLEN - 4) D = DLEN - 4;
    // The fraction is kept between a half and one and a half: a first-order
    // allpass is a clean fractional delay only near one whole sample, and
    // with the fraction allowed down to a tenth (what this had) its delay at
    // 4kHz was several times its delay at DC. That went unheard until the
    // attack's pitch bend started retuning the loop every block, when every
    // crossing of a whole sample threw the upper partials' tuning about and
    // a hard pick came out DULLER than a soft one (measured: -2dB in the
    // 1-2kHz band for the plane across the pickup, +3.5dB once fixed).
    const len = Math.floor(D - 0.5);
    const frac = D - len;
    ln.len = len;
    ln.eta = (1 - frac) / (1 + frac);
    ln.c = c;
    // Where along the string the pickup sits, as a tap into the same line. A
    // point a fraction p of the way along the string is p of a PERIOD back in
    // the line (the line is the round trip, the string is half of it, and the
    // reflection doubles the distance again), so a bridge humbucker's first
    // notch is up around the eighth harmonic, where it belongs. It used to be
    // 2p, which put that notch on the fourth and hollowed every pickup out.
    // The pickup is fixed to the body, so a fretted (shorter) string has it
    // further along: pkup / r of the vibrating length (held under 0.4: at the
    // middle the comb's slope across the note pulled a top-fret E a cent and a
    // half flat in a short read), its first notch moving
    // down the harmonic series as the hand moves up the neck.
    ln.pkTap = Math.max(1, Math.min(len - 1, Math.round(Math.min(0.4, this.pkupPos / vr) * len)));
  }

  retune(v, stiff) {
    const f = Math.max(20, v.freq * (1 + v.bend) * (1 + v.vibB));
    // The inharmonicity coefficient of the string the note is ON. Open, the
    // three wound strings sit around 1e-4 to 2.5e-4 and the three plain ones
    // a tenth of that: a wound D and a plain G are a semitone-and-a-half
    // apart in pitch and a factor of four in stiffness. B goes as one over
    // the vibrating length squared, so a fretted note is stiffer than the same
    // pitch open on a thinner string (the clank of a low string played high
    // up), held to three times the open value. The stiff knob scales it all,
    // its default (0.25) being a standard set.
    const B = (stiff / 0.25) * B_OPEN[v.str] * Math.min(3, 1 / (v.r * v.r));
    // The plane towards the body is the one the bridge gives way in, so it
    // sits a fraction of a hertz FLAT of the other: a slow beat under the
    // note, the same whatever the pitch, as the bridge's asymmetry is. The
    // long-ringing plane is the one at pitch, since it is the one a player
    // tunes to.
    // Partial n beats at n times the split, so it is kept small: a tenth of
    // a hertz is an eight-second swell on the fundamental and under a second
    // on the tenth partial, where the shimmer belongs.
    const th = COUPLE_RATE / f;
    v.cc = Math.cos(th); v.cs = Math.sin(th);
    this.tuneLine(v.a, Math.max(20, f - 0.09), B, v.r);
    this.tuneLine(v.b, f + 0.03, B, v.r);
  }

  process(inputs, outputs, params) {
    if (!this.alive) return false;
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const o = out[0];
    const N = o.length;
    const sr = this.sr, sr2 = sr * 2, n0 = currentFrame;
    const P = params;
    const kv = (p) => p[0];
    const sustain = kv(P.sustain);
    const stiff = kv(P.stiff);
    this.pickPos  = kv(P.pick);
    this.pickHard = kv(P.pnoise);
    this.pkupPos  = kv(P.pkup);
    this.vib      = kv(P.vib);
    this.symp     = kv(P.symp);
    // Squared: at its default it is a detail, not a part of the tune.
    this.fnoise   = kv(P.fnoise) * kv(P.fnoise);
    this.curSustain = sustain; this.curStiff = stiff;

    const A = AMPS[this.ampModel], C = CABS[this.cabModel], PK = PICKUPS[this.pkupType];

    if (this.di.length < N) { this.di = new Float32Array(N); this.ay = new Float32Array(N); }
    const di16 = this.di;
    if (this.namIdx !== this.ampModel && (!this.nam || this.namG <= 0)) this.swapAmp();
    for (let base = 0; base < N; base += BLK) {
      const blk = Math.min(BLK, N - base);
      const frame = n0 + base;
      this.curFrame = frame;

      while (this.queue.len && this.queue.headAt() <= frame) {
        const ev = this.queue.shift();
        if (ev.off) { this.noteOff(ev.id, sustain); continue; }
        // Gather every note-on at this instant: a chord is placed and
        // strummed as one (playGroup). A note-off at the same instant (the
        // step before letting go) is handled as it comes.
        const at = ev.at;
        this.gN = 0;
        let e = ev;
        for (;;) {
          if (e.off) this.noteOff(e.id, sustain);
          else if (this.gN < 16) {
            const g = this.gN++;
            this.gId[g] = e.id; this.gNote[g] = e.note; this.gFreq[g] = e.freq;
            this.gVel[g] = e.vel; this.gGlide[g] = e.glide; this.gLeg[g] = e.leg ? 1 : 0;
          }
          if (!this.queue.len || this.queue.headAt() !== at) break;
          e = this.queue.shift();
        }
        this.playGroup(frame);
      }
      if (this.pN) this.runPlucks(frame, sustain, stiff);
      for (let s = 0; s < NSTR; s++) {
        const v = this.voices[s];
        if (v.relAt >= 0 && frame >= v.relAt) { v.relAt = -1; if (v.active && !v.gate) this.fingerOff(v); }
      }
      if (this.allOff !== undefined && frame >= this.allOff) {
        for (const v of this.voices) if (v.gate) this.noteOff(v.id, sustain);
        this.allOff = undefined;
      }

      const i = base;
      const drive = P.drive.length > 1 ? P.drive[i] : P.drive[0];
      const tone  = P.tone.length  > 1 ? P.tone[i]  : P.tone[0];
      const bloom = P.bloom.length > 1 ? P.bloom[i] : P.bloom[0];
      const mute  = P.mute.length  > 1 ? P.mute[i]  : P.mute[0];
      const bass  = P.bass.length  > 1 ? P.bass[i]  : P.bass[0];
      const mid   = P.mid.length   > 1 ? P.mid[i]   : P.mid[0];
      const treb  = P.treb.length  > 1 ? P.treb[i]  : P.treb[0];
      const pres  = P.pres.length  > 1 ? P.pres[i]  : P.pres[0];
      const mic   = P.mic.length   > 1 ? P.mic[i]   : P.mic[0];

      // Coefficients only move when a control does — a guitar rig is a dozen
      // biquads, and rebuilding them three thousand times a second for nothing
      // is waste. The key packs the rig's discrete choices and every control
      // that feeds a coefficient into one number (each to 1%, which is finer
      // than the sliders' own step).
      let key = (this.ampModel * 5 + this.cabModel) * 3 + this.pkupType;
      for (const q of [tone, bass, mid, treb, pres, mic]) key = key * 100 + (q * 99 | 0);
      if (key !== this.coefKey) {
        this.coefKey = key;
        // The tone pot is a capacitor across the pickup, and turning it down
        // does not only roll the top off: it LOADS the coil, so the resonant
        // peak slides down from where the pickup put it (6kHz on a single
        // coil) towards 1-2kHz and sits there as a hump. That hump is the
        // whole of the rolled-off "woman tone", and a plain lowpass (what the
        // pot was here) has no hump to give.
        const load = 1 - tone;
        bqPeak(this.pkPeak, sr, PK.f / (1 + 2.2 * load * load), PK.q * (0.7 + 0.3 * tone), PK.g);
        bqLP(this.pkLP, sr, PK.lp, 0.7);
        // The amp's own filters are designed at the oversampled rate.
        bqHP(this.inHP, sr2, 60 + A.lo * 0.4, 0.7);
        bqLowShelf(this.stackLo, sr2, A.lo, (bass - 0.5) * 24);
        bqPeak(this.stackMid, sr2, A.mid, A.midQ, (mid - 0.5) * 20);
        bqHighShelf(this.stackHi, sr2, A.hi, (treb - 0.5) * 22);
        bqPeak(this.ampVoice, sr2, A.vf, A.vq, A.vg);
        bqHighShelf(this.presence, sr2, A.pres, pres * 14 - 2);
        for (let k = 0; k < 3; k++) {
          bqLP(this.up[k], sr2, sr * 0.42, OS_Q[k]);
          bqLP(this.dn[k], sr2, sr * 0.42, OS_Q[k]);
        }
        // Mic position: on-axis is a bright, peaky cone; move off it and the top
        // goes first. One control standing in for the whole dance in front of a
        // speaker, because that dance is mostly a lowpass.
        bqHP(this.cabHP, sr, C.hp, 0.72);
        bqPeak(this.cabRes, sr, C.rf, 1.6, C.rg);
        bqPeak(this.cabPeak, sr, C.pf, 1.3, C.pg * (0.4 + mic));
        bqPeak(this.cabRip, sr, C.bf, 2.5, C.bg);
        const cabFc = C.lp * (0.62 + mic * 0.8);
        bqLP(this.cabLP, sr, cabFc, 0.54);
        bqLP(this.cabLP2, sr, cabFc, 1.31);
        bqPeak(this.cabNotch, sr, C.nf, 1.1, C.ng);
        bqHP(this.spHP, sr, 320, 0.7);
        bqLP(this.spLP, sr, 3600, 0.7);
        bqLowShelf(this.nBass, sr, 130, (bass - 0.5) * 14);
        bqPeak(this.nMid, sr, 650, 0.7, (mid - 0.5) * 12);
        bqHighShelf(this.nTreb, sr, 2400, (treb - 0.5) * 9);
        bqHighShelf(this.nPres, sr, 3800, (pres - 0.4) * 8);
      }

      // The guitar's tone pot, the other half of it: the cap's own roll-off
      // above the hump, a one-pole between the pickup and the amp. Rolled
      // right down it is the darkest sound the instrument has; wide open it is
      // barely there at all.
      const toneFc = 1100 * Math.pow(2, tone * 4.2);
      const toneA = 1 - Math.exp(-2 * Math.PI * Math.min(toneFc, sr * 0.45) / sr);

      // String losses (setLosses: a ring time and a dulling time, per note).
      // Recomputed only when something they depend on moved — the sustain or
      // palm controls, a glide, the attack's pitch settling — since each one
      // is a retune, and a retune moves the read head.
      this.palm = mute;
      const lossKey = sustain * 4 + mute + stiff * 16;
      // The attack's sharpness settles with the string's amplitude: ~60ms.
      const bendDecay = Math.exp(-blk / (0.06 * sr));
      const bloomRate = 110 * bloom * bloom * bloom * (0.4 + 0.6 * drive);
      // The open strings ring on under what is being played, and the hand that
      // stops playing stops them: left to their own long decay, a driven amp
      // held them up as a drone under the silence after every phrase.
      let held = false;
      for (const v of this.voices) if (v.active && v.gate && !v.sym) held = true;
      for (const v of this.voices) if (v.active && v.sym) v.relG = held ? 1 : Math.exp(-6.9 / (v.freq * 0.9));
      for (const v of this.voices) {
        if (!v.active) continue;
        let moved = Math.abs(v.lossKey - lossKey) > 2e-3;
        if (v.glide < 1) {
          v.freq += (v.target - v.freq) * v.glide;
          if (Math.abs(v.target - v.freq) < 0.05) { v.freq = v.target; v.glide = 1; }
          moved = true;
        }
        if (v.bend > 0) {
          v.bend *= bendDecay;
          if (v.bend < 1e-4) v.bend = 0;
          moved = true;
        }
        // Vibrato: a held, fretted note starts to move after a moment, as a
        // player's finger does, fading in over half a second, a wobble either
        // side of the written pitch (a finger only bends up, but a player
        // hears the middle of the wobble as the note and frets to suit). An
        // open string has no finger on it, a dead note no pitch to move.
        v.vt += blk / sr;
        if (v.gate && !v.sym && !v.dead && v.fret > 0.5 && this.vib > 0.005 && v.vt > 0.35) {
          const fade = Math.min(1, (v.vt - 0.35) / 0.5);
          v.vibPh += blk * 5.3 / sr;
          if (v.vibPh > 1) v.vibPh -= 1;
          const cents = this.vib * 25 * fade * fade * Math.sin(2 * Math.PI * v.vibPh);
          v.vibB = Math.pow(2, cents / 1200) - 1;
          moved = true;
        } else if (v.vibB !== 0 && !(v.gate && v.vt > 0.35)) { v.vibB = 0; moved = true; }
        if (moved) { this.setLosses(v, sustain, mute, stiff); this.retune(v, stiff); }
        // Bloom: the speaker's air pushing the string back. What that does to
        // a held note is keep it up, so that is what is modelled: energy put
        // back at the string's own pitch, a rate in dB a second, easing off
        // as the note comes back up to half of where it started. It used to
        // be the cab's sound itself, 6ms late, fed into every string: a loop
        // through the whole amp, whose gain is highest where the amp is
        // brightest. Measured, a chord on the brit stack lost its lows by
        // 20dB and became a howl at 1kHz.
        // Only while the note is held: taking the hand off stops it.
        v.hold = 1; v.leak = 0;
        if (v.vt > 0.05) {
          if (v.env > v.top) v.top = v.env;
          if (bloomRate > 0.5 && v.gate && !v.sym && !v.dead) {
            const want = v.top * 0.5, e = Math.max(0, Math.min(1, 4 * (1 - v.env / Math.max(1e-6, want))));
            v.hold = Math.pow(10, bloomRate * e / (20 * v.freq));
            v.leak = 2 * Math.PI * 0.001 * v.freq / sr;
          }
        }
      }

      for (let n = 0; n < blk; n++) {
        // ---- the six strings ----
        let mono = 0, played = 0;
        const symIn = this.bridge * this.symp * SYM_K;
        for (let vi = 0; vi < MAXV; vi++) {
          const v = this.voices[vi];
          if (!v.active) continue;
          const inject = v.sym ? symIn : 0, keep = v.relG * v.hold;
          // The two planes, the second sensed about half as well.
          let s = lineStep(v.a, keep, inject, v.leak) + 0.55 * lineStep(v.b, keep, inject, v.leak);
          // The planes are coupled through the bridge, which moves in both
          // directions at once: each lap a little of one plane's wave turns
          // into the other's. A rotation, so it moves energy and makes none.
          // That is the slow give and take inside a long note, the plane that
          // dies fast drawing a little from the one that lasts and handing it
          // back, which two independent lines never do.
          {
            const ia = (v.a.w - 1) & DMASK, ib = (v.b.w - 1) & DMASK;
            const xa = v.a.buf[ia], xb = v.b.buf[ib];
            v.a.buf[ia] = v.cc * xa + v.cs * xb;
            v.b.buf[ib] = v.cc * xb - v.cs * xa;
          }
          if (!v.sym) played += s;
          // DC blocker: the comb and the pluck both leave an offset behind.
          const dy = s - v.dcX + 0.9995 * v.dcY;
          v.dcX = s; v.dcY = dy;
          s = dy;
          const as = s < 0 ? -s : s;
          v.env += 0.0008 * (as - v.env);
          if (!v.gate || v.relG < 1 || v.sym) {
            if (v.env < 2e-5) { if (++v.quiet > 3000) { v.active = false; resetLine(v.a); resetLine(v.b); v.env = 0; } }
            else v.quiet = 0;
          }
          mono += s;
        }
        this.bridge = played;

        // ---- the hands: a finger squeaking along a wound string, and the
        // soft thump of one lifting off ----
        if (this.sqEnv > 0) {
          const u = this.sqT / this.sqLen;
          if (u >= 1) { this.sqEnv = 0; this.sqY1 = this.sqY2 = 0; }
          else {
            // Speeding up then slowing down: the pitch rises then falls back.
            const sw = Math.sin(Math.PI * u);
            const fq = this.sqF0 + (this.sqF1 - this.sqF0) * sw;
            const w = 2 * Math.PI * fq / sr, rr = 0.95;
            const y = 2 * rr * Math.cos(w) * this.sqY1 - rr * rr * this.sqY2 + (Math.random() * 2 - 1);
            this.sqY2 = this.sqY1; this.sqY1 = y;
            mono += y * this.sqLvl * sw * sw * (1 - rr);
            this.sqT++;
          }
        }
        if (this.thEnv > 1e-5) {
          this.thLP += 0.06 * ((Math.random() * 2 - 1) - this.thLP);
          this.thLP2 += 0.06 * (this.thLP - this.thLP2);
          mono += this.thLP2 * this.thEnv;
          this.thEnv *= this.thDecay;
        }

        // ---- pickup resonance, then the tone pot ----
        let x = bqRun(this.pkLP, bqRun(this.pkPeak, mono)) * 0.55;
        this.toneLP += toneA * (x - this.toneLP);
        x = this.toneLP;

        di16[base + n] = x;
      }

    }

    // ---- the trained amp, when there is one: the whole quantum at once ----
    // (its layers cost much the same to start for 16 samples as for 128)
    const isDi = this.ampModel === AMP_DI, nam = isDi ? null : this.nam;
    const ay = this.ay;
    if (nam) {
      const drive = P.drive[0];
      // DRIVE is how hard the guitar hits it, which is what it is on an amp:
      // the capture was trained from a whisper to well past flat out. And a
      // pickup near the neck puts out more than one at the bridge; most of
      // that is evened out, as pickups are wound and set to do.
      const want = Math.pow(10, (-24 + 40 * drive) / 20) * Math.pow(0.12 / Math.max(0.04, this.pkupPos), 0.45);
      const step = (want - this.namIn) / N;
      for (let n = 0; n < N; n++) { this.namIn += step; di16[n] *= this.namIn; }
      nam.run(di16, ay, N);
      // Every amp at every drive to about the same level (measured by
      // scripts/nam-amps/pack.mjs), so the knob is tone and not volume.
      const u = Math.max(0, Math.min(3.999, drive * 4)), k = u | 0;
      const lv = nam.lvl[k] + (nam.lvl[k + 1] - nam.lvl[k]) * (u - k);
      const to = Math.pow(10, lv / 20), st = (to - this.namLvl) / N;
      for (let n = 0; n < N; n++) { this.namLvl += st; ay[n] *= this.namLvl; }
    }

    for (let base = 0; base < N; base += BLK) {
      const blk = Math.min(BLK, N - base), i = base;
      const drive = P.drive.length > 1 ? P.drive[i] : P.drive[0];
      const mast  = P.mast.length  > 1 ? P.mast[i]  : P.mast[0];
      const sag   = P.sag.length   > 1 ? P.sag[i]   : P.sag[0];
      const trem  = P.trem.length  > 1 ? P.trem[i]  : P.trem[0];
      const tremr = P.tremr.length > 1 ? P.tremr[i] : P.tremr[0];
      const sprg  = P.sprg.length  > 1 ? P.sprg[i]  : P.sprg[0];
      // Gain structure. Exponential in the slider, because that is what a gain
      // pot is: half way up a hundred-times amp is not fifty times, it is ten,
      // and every useful setting would otherwise live in the bottom tenth.
      const dr = drive * drive;
      // The bottom of the slider puts a single hard note about 12dB under
      // the first stage's knee, so drive 0 is clean on every amp and a hard
      // strum is what first makes it give. It was 0.45 (and 2.2 before that),
      // and at 0.45 a hard pick's edges still sat on the triode's curve on
      // the cleanest amp there was — measured, a hard note came out no
      // brighter than a soft one, its edge compressed off on every peak. The
      // top of the slider is unchanged, so the cranked tones are what they
      // were.
      const inG = 0.45 * Math.pow(A.g, dr) * (0.55 + 0.45 * dr);
      const s2G = Math.pow(A.s2, dr);
      // The master has a floor well under the first stage's level, so a
      // plexi with its master at two is a clean plexi (it was 1.3x into the
      // power amp at master ZERO, which clipped a single note on the amp
      // whose whole character is power-amp distortion at ten).
      const pwrG = (0.25 + mast * mast * 2.75) * A.pwr;
      // Distortion compresses, so a cranked amp is louder as well as dirtier.
      // Trim it back on the way out so drive changes the tone more than the
      // level, and a clean setting is still audible next to a saturated one.
      // The trim follows the gain the rig is actually applying (preamp, second
      // stage, power amp) through the same knee the clippers have, so a clean
      // amp and a saturated one land at about the same level and a louder
      // setting reads louder only by what the saturation itself adds. Set so
      // one hard note peaks near half scale on every amp: it used to be 2.6x
      // on a clean amp, which put a hard note's attack into the output limit
      // and took the top off it.
      const est = inG * s2G * pwrG * 0.2;
      const sat = est / Math.sqrt(1 + est * est);
      const di = this.ampModel === AMP_DI;
      const outTrim = di || this.nam ? 1 : Math.max(0.3, Math.min(5, 0.6 / (0.06 + 1.74 * sat)));
      const tremHz = 1.5 + tremr * tremr * 12;
      const tremInc = tremHz / sr;
      const sagC = 1 - Math.exp(-1 / (0.012 * sr2));

      const push = 0.35 * Math.pow(2, (mast - 0.5) * 4);
      const sagUp = 1 - Math.exp(-1 / (0.012 * sr)), sagDn = 1 - Math.exp(-1 / (0.16 * sr));

      for (let n = 0; n < blk; n++) {
        const x = di16[base + n];
        // ---- the amp, at twice the rate ----
        // Three clippers in a row with a hundred times gain in front of them
        // make harmonics well past Nyquist, and at the host rate those fold
        // back as a fizz that is nothing a speaker ever made (measured on the
        // hi-gain amp: energy off the harmonic series 27dB under the note —
        // far louder than the real thing's intermodulation). Zero-stuffed up,
        // clipped, filtered back down: the two filters are the only cost.
        let p = 0;
        if (di) p = x * DI_GAIN;
        else if (nam) {
          p = bqRun(this.nPres, bqRun(this.nTreb, bqRun(this.nMid, bqRun(this.nBass, ay[base + n]))));
          // The master: how far the output pair is pushed past what the
          // capture already has it doing. A wire at half way and below.
          p = knee(p * push * 2, 0.7) * 0.5 / push * Math.min(1, 0.7 + 0.6 * push);
          // The supply giving under a struck note and coming back over a
          // sixth of a second. (It was one 12ms time each way, about a low
          // string's own period, so it buzzed the note instead of leaning.)
          const ap = p < 0 ? -p : p;
          this.namSag += (ap > this.namSag ? sagUp : sagDn) * (ap - this.namSag);
          p *= 1 - sag * Math.min(0.5, this.namSag * 0.9);
          p *= this.namG;
          // An amp change fades this one out, swaps, and fades the next in.
          if (this.namIdx !== this.ampModel) this.namG = Math.max(0, this.namG - 1 / (0.008 * sr));
          else if (this.namG < 1) this.namG = Math.min(1, this.namG + 1 / (0.008 * sr));
        }
        else for (let os = 0; os < 2; os++) {
          let u = os === 0 ? x * 2 : 0;
          u = bqRun(this.up[2], bqRun(this.up[1], bqRun(this.up[0], u)));

          // ---- preamp ----
          u = bqRun(this.inHP, u * inG);
          // Stage one, biased off centre: the asymmetry is the even harmonics
          // everyone means by "tube warmth". Its own DC offset is removed after.
          let s1 = softClip(u + A.bias) - softClip(A.bias);
          const s1dc = s1 - this.stage1DCx + 0.99975 * this.stage1DC;
          this.stage1DCx = s1; this.stage1DC = s1dc;
          s1 = s1dc;
          // The stack sits after the first stage, as it does in the chassis — so
          // the tone controls shape what is already distorted, not what is not.
          s1 = bqRun(this.stackHi, bqRun(this.stackMid, bqRun(this.stackLo, s1)));
          s1 = bqRun(this.ampVoice, s1);
          if (s2G > 1.02) s1 = softClip(s1 * s2G) * 0.85;

          // ---- power amp: presence in the feedback loop, then sag ----
          let pp = bqRun(this.presence, s1) * pwrG;
          const ap = pp < 0 ? -pp : pp;
          this.sagEnv += sagC * (ap - this.sagEnv);
          // A power supply that droops under load: the note ducks as it is struck
          // and swells back as it decays, which is the "give" of a small amp.
          // The clip is a rail, not a triode's curve: linear until it is not.
          pp = knee(pp * (1 - sag * Math.min(0.85, this.sagEnv * 1.4)), 0.55);

          p = bqRun(this.dn[2], bqRun(this.dn[1], bqRun(this.dn[0], pp)));
        }

        // ---- tremolo (amp side, after the power tubes) ----
        if (trem > 0.001) {
          this.tremPh += tremInc; if (this.tremPh >= 1) this.tremPh -= 1;
          const lfo = this.tremSquare
            ? (this.tremPh < 0.5 ? 1 : 0)
            : 0.5 - 0.5 * Math.cos(2 * Math.PI * this.tremPh);
          p *= 1 - trem * 0.92 * (1 - lfo);
        }

        // ---- cab ----
        let y = bqRun(this.cabNotch, bqRun(this.cabLP2, bqRun(this.cabLP, bqRun(this.cabRip, bqRun(this.cabPeak, bqRun(this.cabRes, bqRun(this.cabHP, p)))))));

        // ---- spring reverb, on the amp side of everything ----
        if (sprg > 0.001 || (this.spOut > 1e-6 || this.spOut < -1e-6)) {
          let sp = bqRun(this.spLP, bqRun(this.spHP, y));
          for (let k = 0; k < 4; k++) {
            const ap2 = this.spAP[k];
            const bufd = ap2.b[ap2.i];
            const inp = sp + bufd * 0.62;
            ap2.b[ap2.i] = inp;
            ap2.i = (ap2.i + 1) % ap2.n;
            sp = bufd - inp * 0.62;
          }
          let tail = 0;
          for (let k = 0; k < 2; k++) {
            const cm = this.spC[k];
            const bufd = cm.b[cm.i];
            cm.b[cm.i] = sp + bufd * 0.72;
            cm.i = (cm.i + 1) % cm.n;
            tail += bufd;
          }
          this.spOut = tail * 0.5;
          y += this.spOut * sprg * 1.2;
        }

        // Output trim + a final safety limit. Six strings into a cranked amp is
        // a lot of signal, and drive should change the tone, not the level.
        // The limit is a knee at 0.85: a wire for everything a single note
        // does, there for the chord that would have gone past full scale.
        let z = y * outTrim;
        const dz = z - this.outDCx + 0.9995 * this.outDC;
        this.outDCx = z; this.outDC = dz;
        o[base + n] = knee(dz, 0.85);
      }
    }
    return true;
  }
}

registerProcessor("electric-guitar", GuitarProcessor);
`;

// nam.js's model builders, in a scope of their own, for the trained amps.
const NAM_PRELUDE = "const NAM = (() => {" + namCoreSource() + " return { buildModel, prewarm }; })();\n";

// One registration per AudioContext, single-flight; a failure clears the slot
// so the next attempt retries (same contract as the other worklet models).
const _loads = new WeakMap();
const _ready = new WeakSet();

/**
 * Register the electric-guitar processor on this context. Called at init() so
 * the await on the play path has already resolved by the time a voice is built.
 * @param {BaseAudioContext} ctx @returns {Promise<void>}
 */
export function loadGuitarWorklet(ctx) {
  if (!ctx?.audioWorklet) return Promise.reject(new Error("no AudioWorklet"));
  let p = _loads.get(ctx);
  if (!p) {
    const url = URL.createObjectURL(new Blob([guitarProcessorSource()], { type: "text/javascript" }));
    p = ctx.audioWorklet.addModule(url)
      .then(() => { URL.revokeObjectURL(url); _ready.add(ctx); })
      .catch((e) => { URL.revokeObjectURL(url); _loads.delete(ctx); throw e; });
    _loads.set(ctx, p);
  }
  return p;
}

// The guitar's amps are NAM captures of our own (scripts/nam-amps), the same
// ones the rack's nam stage lists (namAmps.js).
let _amps = null;
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function loadAmps() {
  _amps ??= import("./namAmps.js").then(({ NAM_AMPS }) => ({
    type: "amps", kernel: bytesOf(NAM_KERNEL_B64),
    amps: NAM_AMPS.filter((a) => a.id in AMP_IDX).map((a) => ({ idx: AMP_IDX[a.id], cfg: a.model.cfg, w: new Float32Array(bytesOf(a.model.w).buffer), lvl: a.lvl })),
  })).catch((e) => { _amps = null; throw e; });
  return _amps;
}

/** Has the processor finished registering on this context? */
export function guitarReady(ctx) { return !!ctx && _ready.has(ctx); }

// ---- the panel ----------------------------------------------------------
// One list, three namespaces -- the same trick the hexop panel uses. Every
// control is `gt` + a short key, and that short key spells its LFO target
// (`gtr_<short>`) and its automation lane (`gtr.<short>`). The list, the
// ranges, the defaults and the famous tones are data in engineData.js (no
// imports, readable from Node); re-exported here so nothing importing them
// from guitar.js changes.
import { GUITAR_DEFAULTS, GUITAR_MOD_KEYS } from "./engineData.js";
export {
  GUITAR_NUM_CTLS, GUITAR_SEL_CTLS, GUITAR_MOD_KEYS, GUITAR_NUM_KEYS, GUITAR_SEL_KEYS,
  GUITAR_MOD_RANGE, GUITAR_MOD_LABELS, GUITAR_DEFAULTS, guitarFromUnit,
  GUITAR_TONE_NAMES, guitarToneDescription, guitarTone,
} from "./engineData.js";

const AMP_IDX  = { clean: 0, tweed: 1, brit: 2, hi: 3, jazz: 4, di: 5, ac: 6, lead: 7 };
const CAB_IDX  = { "4x12": 0, "2x12": 1, "1x12": 2, "1x8": 3, di: 4 };
const PKUP_IDX = { single: 0, hum: 1, p90: 2 };

// Tone wrappers don't accept a native connect() — unwrap to the node underneath.
const nativeIn = (node) => node?.input?.input ?? node?.input ?? node;

/**
 * Build the guitar voice. Returns null when the worklet isn't registered yet,
 * so the caller can fall back rather than leave the track silent.
 * @param {*} output Tone node the voice writes into.
 */
export function buildGuitarVoice(output) {
  const ctx = Tone.getContext().rawContext;
  if (!guitarReady(ctx)) { loadGuitarWorklet(ctx).catch(() => {}); return null; }

  let node;
  try {
    node = new AudioWorkletNode(ctx, "electric-guitar",
      { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
  } catch (e) {
    console.warn("electric-guitar worklet node failed", e);
    return null;
  }
  node.connect(nativeIn(output));
  // The trained amps, fetched once a page; the circuit plays until they land.
  loadAmps().then((amps) => { try { node.port.postMessage(amps); } catch {} })
    .catch((e) => console.warn("guitar amps failed to load", e));

  // Track param key → worklet parameter name. The four sliders are named for
  // what they do here; every panel control is its own short key.
  const PARAM_OF = { harm: "drive", timb: "tone", morph: "bloom", decay: "sustain" };
  for (const k of GUITAR_MOD_KEYS) PARAM_OF[`gt${k}`] = k;

  const P = {};
  for (const name of Object.values(PARAM_OF)) P[name] = node.parameters.get(name);
  const post = (m) => { try { node.port.postMessage(m); } catch {} };

  let noteId = 0;
  let glide = 0;
  // A note tied into the next (written longer than a step, the next landing
  // where it ends) asks for that next note legato: a hammer-on or pull-off
  // if it can be played on the same string. The silverbox's slide rule.
  let prevEnd = -1, prevTied = false;

  const paramFor = (key) => P[PARAM_OF[key]] ?? null;

  // The amp and cab picked, and whether a capture on the rack's nam stage is
  // standing in for them (namRig.js): then the rig plays as a DI box, and the
  // picks come back the moment it stops.
  const rig = { amp: null, cab: null, di: false };
  const postRig = () => post({
    type: "set",
    amp: rig.di ? AMP_IDX.di : (AMP_IDX[rig.amp] ?? 2),
    cab: rig.di ? CAB_IDX.di : (CAB_IDX[rig.cab] ?? 0),
  });

  return {
    setRigDi: (on) => { if (rig.di === !!on) return; rig.di = !!on; postRig(); },
    nodes: [{ dispose() { try { node.port.postMessage({ type: "dispose" }); } catch {} try { node.disconnect(); } catch {} } }],
    setGlide: (g) => { glide = Math.max(0, Number(g) || 0); post({ type: "set", glide }); },
    setParam: (key, val) => {
      // The rig's discrete choices — which amp, which cab, which pickup, which
      // tremolo shape. None of them is a value to ramp.
      if (key === "gtamp")   { rig.amp = val; postRig(); return; }
      if (key === "gtcab")   { rig.cab = val; postRig(); return; }
      if (key === "gtpkupt") { post({ type: "set", pkupType: PKUP_IDX[val] ?? 1 }); return; }
      if (key === "gttremw") { post({ type: "set", tremSquare: val === "square" }); return; }
      const p = paramFor(key);
      if (!p) return;
      const v = Number(val);
      if (!Number.isFinite(v)) return;
      p.value = Math.max(p.minValue, Math.min(p.maxValue, v));
    },
    getAudioParam: (key) => paramFor(key),
    trigger: (note, time, dur, vel, opts) => {
      const when = Math.max(Number(time) || 0, ctx.currentTime);
      const span = Math.max(1, Math.round(opts?.span ?? 1));
      const d = Math.max(0.01, Number(dur) || 0.1);
      const legato = prevTied && prevEnd >= 0 && when >= prevEnd - 0.03 && when <= prevEnd + Math.min(0.05, d * 0.35);
      prevEnd = when + d; prevTied = span > 1;
      post({
        type: "note", when, id: ++noteId, note,
        freq: 440 * Math.pow(2, (note - 69) / 12),
        dur: d,
        vel: Math.max(0.05, Math.min(1, vel ?? 1)),
        glide, legato,
      });
    },
    release: (time) => (prevTied = false, prevEnd = -1, post({ type: "off", when: Math.max(Number(time) || 0, ctx.currentTime) })),
  };
}

/** The processor source, for `test/guitar.test.js` to render outside a browser. */
export function guitarProcessorSource() { return NAM_PRELUDE + GUITAR_PROCESSOR_SOURCE; }
