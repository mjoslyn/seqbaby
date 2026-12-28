// The serialized-session format: its version, and a check of a blob against it.
//
// Deliberately its own module with NO imports. Everything else in the engine
// reaches for the DOM or Tone at import time, which makes it unloadable outside
// a browser; this is a pure function over a plain object, so keeping it separate
// is what lets test/sessionFormat.test.js exercise it under `node --test`.
// session.js and appApi.js both import from here.

// The format version stamped into every serialized session. Bump it when the
// MEANING of an existing field changes. A new field needs no bump: applySet
// already tolerates absent keys and falls back to a default.
//
//   1 (implied) — everything written before stamping existed. An absent
//     `_version` reads as 1, which is the whole migration for existing rows.
//   2 — the first stamped format, identical in shape to 1. The number exists so
//     the next meaning-change has something to branch on, rather than needing
//     another per-field marker the way granular's gspeed needed `gspeedV`.
//   3 — the eight brand-derived emulators were renamed (dm:dx7 → dm:hexop and
//     the rest, see migrateLegacyNames below), which renames their engine keys,
//     LFO targets and automation lanes. Nothing here branches on the number —
//     the migration is name-driven and idempotent — but an older build reading
//     a 3 would silently drop those engines, so the warning it raises is true.
export const SET_VERSION = 3;

/**
 * Check a serialized session before applySet() commits to it.
 *
 * applySet is destructive up front — it stops the transport and removes every
 * track before it reads a single field — so a blob that throws halfway through
 * leaves you with an empty session and no way back. This runs first so the
 * answer is "load failed" rather than "load failed, and your work is gone".
 *
 * Deliberately lenient: sessions written by any earlier build have to keep
 * loading, so only the conditions that would actually throw inside applySet are
 * errors. Anything merely odd is a warning, because applySet already defaults
 * its way past most of it.
 *
 * @param {any} data
 * @returns {{ok: boolean, version: number, errors: string[], warnings: string[]}}
 */
export function validateSet(data) {
  const errors = [];
  const warnings = [];

  if (data === null || typeof data !== "object" || Array.isArray(data))
    return { ok: false, version: 0, errors: ["not a session object"], warnings };

  let version = 1;   // absent means "written before stamping" — see SET_VERSION
  if (data._version !== undefined) {
    if (!Number.isInteger(data._version) || data._version < 1)
      errors.push(`_version is not a positive integer (${JSON.stringify(data._version)})`);
    else {
      version = data._version;
      if (version > SET_VERSION)
        warnings.push(`saved by a newer version of seqbaby (format ${version}, this build reads ${SET_VERSION}) — some settings may not load`);
    }
  }

  // `for (const td of s.tracks || [])` throws on a truthy non-iterable, and
  // quietly builds junk tracks from a string, which is iterable.
  if (data.tracks && !Array.isArray(data.tracks)) {
    errors.push("tracks is not an array");
  } else if (Array.isArray(data.tracks)) {
    data.tracks.forEach((td, i) => {
      if (td === null || typeof td !== "object") {
        errors.push(`track ${i} is not an object`);
        return;
      }
      // ek.startsWith() runs on whatever engineKey holds once it is truthy; a
      // falsy one is fine, applySet defaults it to plaits:0.
      if (td.engineKey && typeof td.engineKey !== "string")
        errors.push(`track ${i} has a non-string engineKey`);
      if (td.patterns != null && !Array.isArray(td.patterns))
        warnings.push(`track ${i}: patterns is not an array, its patterns will be skipped`);
      if (td.length != null && !Number.isFinite(td.length))
        warnings.push(`track ${i}: length is not a number, defaulting to 16`);
      if (td.arrangement != null && !Array.isArray(td.arrangement))
        warnings.push(`track ${i}: arrangement is not an array, its blocks will be skipped`);
    });
  }

  for (const k of ["bpm", "swing"])
    if (data[k] != null && !Number.isFinite(data[k]))
      warnings.push(`${k} is not a number, keeping the current value`);

  return { ok: errors.length === 0, version, errors, warnings };
}

// ---- the emulator rename ------------------------------------------------
//
// The eight brand-derived emulators were renamed to names of their own:
//
//   dm:303 → dm:silverbox   dm:virus → dm:contagion   dm:dx7 → dm:hexop
//   dm:mini-brute → dm:snarl   dm:moog → dm:ladder    dm:juno → dm:drift
//   dm:rhodes → dm:tines       dm:prophet6 → dm:oracle
//
// A song written before that still spells them the old way, and the name is in
// four places, not one: the engine key, three of the silverbox's `params` keys,
// the LFO target keys (`dx7_3lvl`) and the automation lane keys (`dx7.3lvl`) —
// which the macro pads store too. So the rename is undone on the way in, here,
// rather than left to `applySet` to defend against key by key.
//
// It lives in this module for the same reason validateSet does: it is a pure
// function over a plain object, so `node --test` can exercise it. It is
// idempotent — a current name matches nothing — and mutates in place, which is
// what applySet and applyTrackPatch already do with the granular params.

export const LEGACY_ENGINE_KEYS = {
  "dm:303":        "dm:silverbox",
  "dm:virus":      "dm:contagion",
  "dm:dx7":        "dm:hexop",
  "dm:mini-brute": "dm:snarl",
  "dm:moog":       "dm:ladder",
  "dm:juno":       "dm:drift",
  "dm:rhodes":     "dm:tines",
  "dm:prophet6":   "dm:oracle",
};

// The three silverbox panel params. The other emulators' params were already
// spelled with a neutral prefix (`v…`, `d…`), so only these carry a model name.
const LEGACY_PARAM_KEYS = { wave303: "sbwave", accent303: "sbaccent", tune303: "sbtune" };

// LFO targets and automation lanes differ only in their separator, so one
// pattern covers both: `dx7_3lvl` → `hexop_3lvl`, `dx7.3lvl` → `hexop.3lvl`.
const LEGACY_MOD_PREFIXES = { tb303: "silverbox", virus: "contagion", dx7: "hexop" };
const LEGACY_MOD_KEY = /^(tb303|virus|dx7)([_.])(.+)$/;

/** One LFO-target or automation-lane key, old spelling → new. @param {string} k */
export function migrateModKey(k) {
  const m = typeof k === "string" && LEGACY_MOD_KEY.exec(k);
  return m ? LEGACY_MOD_PREFIXES[m[1]] + m[2] + m[3] : k;
}

/** Rewrite an object's keys in place. A key already at its new spelling wins —
 *  a hand-edited song holding both would otherwise have the stale one clobber
 *  the current one. */
function renameKeys(obj, rename) {
  if (!obj || typeof obj !== "object") return;
  for (const k of Object.keys(obj)) {
    const n = rename(k);
    if (n === k) continue;
    if (!(n in obj)) obj[n] = obj[k];
    delete obj[k];
  }
}

// The bitcrusher's converter clock (crusher.js) arrived after the effect did,
// so a song or patch written before it has a crush config with no `rate` in it.
// Those were quantise-only, which is this knob at the top — and the default has
// to be written HERE rather than where the value is read, because applyCrush
// takes partial configs (the automation lane sends bits alone) and an absent
// rate means "leave it", not "1". Without this a legacy patch loaded on top of
// a crushed track would keep the previous patch's clock.
function migrateCrushRate(o) {
  const c = o?.fxConfig?.crush;
  if (c && typeof c === "object" && c.rate == null) c.rate = 1;
}

// The prism's four modules used to be wired one way: each into the next. They
// run side by side by default now (`route: "split"`, prism.js), so a prism
// config written before the choice existed says `chain`, and plays as it did.
function migratePrismRoute(o) {
  const fc = o?.fxConfig;
  if (!fc || typeof fc !== "object") return;
  for (const k of Object.keys(fc)) {
    if (k !== "prism" && !/^prism#[0-9]+$/.test(k)) continue;
    const c = fc[k];
    if (c && typeof c === "object" && c.route == null) c.route = "chain";
  }
}

// The beat repeat's pitch knob went from 0..12 semitones down (0 at the
// bottom) to -24..+24 (0 in the middle). A repeat config written before has no
// `pitchV`; its pitch p meant 12p down, which is 0.5 - p/4 now. Returns
// whether it rewrote anything, so the lanes on that knob follow.
function migrateRepeatPitch(o) {
  const fc = o?.fxConfig;
  if (!fc || typeof fc !== "object") return false;
  let moved = false;
  for (const k of Object.keys(fc)) {
    if (k !== "repeat" && !/^repeat#[0-9]+$/.test(k)) continue;
    const c = fc[k];
    if (!c || typeof c !== "object" || c.pitchV === 2) continue;
    const p = Number(c.pitch);
    c.pitch = Number.isFinite(p) ? 0.5 - Math.min(1, Math.max(0, p)) / 4 : 0.5;
    c.pitchV = 2;
    if (k === "repeat") moved = true;
  }
  return moved;
}

// The flanger became a model of an analog unit (stageSources.js) with a depth,
// a manual delay, two lines and a polarity. The old one was a sine from 0.5 to
// 5ms, the same on both sides, so a sound that USED it (it was up, or `held`:
// something drives it) says that in the new knobs. One lying at zero gets
// the new defaults (every old song carries one), written out rather than
// dropped: a patch or a locked pattern has to switch a running flanger off.
// Known by having no `mode`.
export const OLD_FLANGER = { depth: 0.65, manual: 0.29, width: 0, follow: 0, mode: "flange", phase: "plus" };
export const NEW_FLANGER = { wet: 0, mode: "flange", phase: "plus", rate: 0.06, depth: 0.8, manual: 0.3, fbk: 0.55, width: 0.5, follow: 0 };
function migrateFlanger(o, held) {
  const fc = o?.fxConfig;
  if (!fc || typeof fc !== "object") return;
  for (const k of Object.keys(fc)) {
    if (k !== "flanger" && !/^flanger#[0-9]+$/.test(k)) continue;
    const c = fc[k];
    if (!c || typeof c !== "object" || c.mode != null) continue;
    fc[k] = Number(c.wet) > 0 || held ? { wet: 0, rate: 0.3, fbk: 0.5, ...OLD_FLANGER, ...c } : { ...NEW_FLANGER };
  }
}
/** Whether an LFO or a lane anywhere on a track works its flanger. */
function flangerHeld(td) {
  const lfo = (o) => Object.entries(o?.lfoConfig || {}).some(([k, c]) => /^flanger/.test(k) && c?.enabled);
  const pats = Array.isArray(td?.patterns) ? td.patterns : [];
  return lfo(td) || lfo(td?.baseSound) || pats.some(p => lfo(p?.sound) || Object.keys(p?.automation || {}).some(k => /^fx\.flanger/.test(k)));
}

// The amp's drive was an input gain in front of every stage. With the chain
// reorderable it became a stage of its own, gain, placeable anywhere: a sound
// that turned the old knob gets a gain stage holding that drive at the TOP of
// its chain (where the drive was), and the amp's drive back at unity. With no
// order the chain starts with gain anyway, so only a written order needs it.
function migrateAmpDrive(o) {
  const fc = o?.fxConfig;
  const amp = fc?.amp;
  if (!amp || typeof amp !== "object") return;
  const p = Number(amp.preamp);
  if (!Number.isFinite(p) || Math.abs(p - 0.5) < 1e-6) return;
  amp.preamp = 0.5;
  if (fc.gain && typeof fc.gain === "object" && Math.abs(Number(fc.gain.drive ?? 0.5) - 0.5) > 1e-6) return;
  fc.gain = { drive: Math.min(1, Math.max(0, p)) };
  if (Array.isArray(fc.order)) fc.order = ["gain", ...fc.order.filter(id => id !== "gain")];
}

// The contagion's osc 2 used to share osc 1's shape and pulse width, filter 2
// filter 1's resonance, and the filter envelope the amp envelope's times. Each
// has its own control now; a sound written before them gets the value it was
// actually playing with, so it sounds as it did. Keyed on the new control being
// ABSENT, which is also what a sparse song from the builder looks like: there,
// a part that never set osc 2's shape gets osc 1's, as it always did.
const CONTAGION_SPLIT = [
  ["vshape2", "morph"], ["vpw2", "vpw"], ["vreso2", "timb"],
  ["vfatk", "vatk"], ["vfdec", "decay"], ["vfsus", "vsus"], ["vfrel", "vrel"],
];
export function migrateContagionSplit(params) {
  if (!params || typeof params !== "object") return;
  for (const [to, from] of CONTAGION_SPLIT) {
    if (!(to in params) && from in params) params[to] = params[from];
  }
}

// The ladder's four sliders changed meaning when the engine became a model
// of the machine (ladder.js): harm was osc 2's detune, 5..30 cents, and decay
// also scaled a waveshaper; now they are the filter's cutoff, emphasis and
// contour amount, and the loudness decay. A sound from before carries no
// `ldrv` (defaultTrackParams stamps 2 on every new one, the builder on every
// track it makes), and is rewritten to play as it did: the detune folded into
// osc 2's own tuning knob, which is continuous now, the filter wide open with
// no emphasis and no contour, no drift. Keyed on the marker rather than on a
// key being absent, as the contagion's is, because a sparse song written
// AFTER the change leaves the same panel keys unset and means the new thing.
export function migrateLadderFilter(params) {
  if (!params || typeof params !== "object") return;
  if (params.ldrv != null) return;
  params.ldrv = 2;
  const h = Math.max(0, Math.min(1, Number(params.harm ?? 0.5) || 0));
  const semis = (5 + 25 * h) / 100;
  params.osc2freq = Math.max(-7, Math.min(7, (Number(params.osc2freq) || 0) + semis));
  params.harm = 1;
  params.timb = 0;
  params.morph = 0;
  params.ldrdrift = 0;
}

// The ladder was then remodelled on a two-oscillator semi-modular with one
// envelope (ladder.js). `ldrv` 2 is a sound from the three-oscillator,
// two-contour version, and there is no exact translation of it; this is the
// nearest one:
//   - osc 3 at an audio range takes osc 2's place when osc 1 and 2 share a
//     footage and it adds another (a suboctave says more than a unison), or
//     when osc 2 is down; otherwise it goes. In LO it was only ever the LFO.
//   - shark becomes a saw, sine a triangle, the wide pulse a square, the
//     narrow one the pulse.
//   - the loudness contour becomes the envelope. The amount and the cutoff are
//     re-solved so the filter peaks and settles where its own contour had it.
//   - the wheel's source becomes the modulation oscillator, at osc 3's rate and
//     nearest wave (noise is sample and hold), and the two switches its amounts.
//   - mono was low-note priority; the tracking thirds become the half.
// A sparse song leaves out whatever was at its default, so the old defaults
// are filled in first. Every track carries every panel, so a sound on another
// engine is only relieved of the old keys and re-marked: left at 2 it would be
// migrated the first time it was saved AS a ladder, long after the change.
const LADDER2_DEFAULTS = {
  harm: 0.5, timb: 0.5, morph: 0.5, decay: 0.4, osc1: 0.55, osc2: 0.45, osc3: 0.35, noise: 0, noisetype: "white",
  osc1wave: "sawtooth", osc2wave: "sawtooth", osc3wave: "triangle", osc1range: 0, osc2range: 0, osc3range: -1,
  osc2freq: 0, osc3freq: 0, ldrfsus: 0.6, ldratk: 0.05, ldrsus: 0.75, ldrmod: 0, ldrmodmix: 0,
  ldrkbd: "1/3", ldrosc3kbd: "on", ldroscmod: "off", ldrfiltmod: "off", ldrdecsw: "on", ldrmode: "poly",
};
const LADDER2_GONE = ["osc3wave", "osc3range", "osc3freq", "noisetype", "ldrfatk", "ldrfdec", "ldrfsus",
  "ldrmodmix", "ldrosc3kbd", "ldroscmod", "ldrfiltmod", "ldrdecsw"];
const LADDER2_WAVES = { shark: "sawtooth", sine: "triangle", pulse: "square", narrow: "pulse" };
export function migrateLadderSemi(o, isLadder = true) {
  const p = o?.params;
  if (!p || typeof p !== "object" || p.ldrv !== 2) return;
  const c = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number(v) || 0));
  if (!isLadder) {
    for (const k of Object.keys(p)) if (k.startsWith("ldr") || LADDER2_GONE.includes(k)) delete p[k];
    for (const k of ["osc1wave", "osc2wave"]) if (LADDER2_WAVES[p[k]]) p[k] = LADDER2_WAVES[p[k]];
    for (const k of ["osc1range", "osc2range"]) if (Number(p[k]) < -2) p[k] = -2;
    p.ldrv = 3;
    return;
  }
  const q = { ...LADDER2_DEFAULTS, ...p };
  const wave = (w) => LADDER2_WAVES[w] || w;
  const range = (r) => Math.round(c(r, -2, 2));
  const lo3 = Number(q.osc3range) < -2;
  let b = { wave: q.osc2wave, range: q.osc2range, freq: q.osc2freq, level: q.osc2 };
  if (!lo3 && Number(q.osc3) > 0.05 && q.ldrosc3kbd !== "off" &&
      (Number(q.osc2) < 0.05 || (range(q.osc1range) === range(q.osc2range) && range(q.osc3range) !== range(q.osc1range)))) {
    b = { wave: q.osc3wave, range: q.osc3range, freq: q.osc3freq, level: q.osc3 };
  }
  p.osc1wave = wave(q.osc1wave); p.osc1range = range(q.osc1range); p.osc1 = c(q.osc1);
  p.osc2wave = wave(b.wave); p.osc2range = range(b.range); p.osc2freq = c(b.freq, -7, 7); p.osc2 = c(b.level);
  p.noise = q.noisetype === "pink" ? c(q.noise) * 0.6 : c(q.noise);
  // cutoff + 5 x amount octaves at the top, cutoff + 5 x amount x sustain held.
  const amt = c(q.morph), sus = c(q.ldrsus), fsus = c(q.ldrfsus);
  const now = sus > 0.95 ? amt : c(amt * (1 - fsus) / (1 - sus));
  p.harm = c(c(q.harm) + (amt * fsus - now * sus) * 5 / 9.4);
  p.timb = c(q.timb); p.morph = now; p.decay = c(q.decay);
  p.ldratk = c(q.ldratk); p.ldrsus = sus; p.ldrrel = q.ldrdecsw === "off" ? 0.04 : c(q.decay);
  // The modulation oscillator, at the rate osc 3 ran (at middle C if it tracked).
  const hz = (q.ldrosc3kbd === "off" ? 440 : 261.63) * Math.pow(2, c(q.osc3range, -7, 2) + c(q.osc3freq, -7, 7) / 12);
  const noisy = Number(q.ldrmodmix) > 0.5;
  p.ldrmod = c(q.ldrmod);
  p.ldrrate = c(Math.log((noisy ? 8 : hz) / 0.07) / Math.log(18571));
  p.ldrmodwave = noisy ? "s/h" : { sawtooth: "ramp", shark: "ramp", square: "square", pulse: "square", narrow: "square" }[q.osc3wave] || "sine";
  p.ldrpitchamt = q.ldroscmod === "on" ? 5 / 12 : 0;
  p.ldrcutamt = q.ldrfiltmod === "on" ? 0.75 : 0;
  p.ldrkbd = q.ldrkbd === "off" || q.ldrkbd === "full" ? q.ldrkbd : "1/2";
  p.ldrmode = q.ldrmode; p.ldrprio = "low"; p.ldrtrig = "single";
  for (const k of LADDER2_GONE) delete p[k];
  delete p.osc3;
  p.ldrv = 3;
  // An LFO on a control that is gone has nothing left to move.
  if (o.lfoConfig && typeof o.lfoConfig === "object") for (const k of LADDER2_DEAD_LFOS) delete o.lfoConfig[k];
}
const LADDER2_DEAD_LFOS = ["osc3", "ladder_osc3freq", "ladder_fatk", "ladder_fdec", "ladder_fsus", "ladder_modmix"];

// The oracle became a model (oracle.js) and three of its four sliders moved
// under it: timb was a saw/pulse crossfade and is VCO 2's triangle/saw/pulse
// shape (the saw now in the middle), morph was a parallel blend of a Tone
// distortion that did nothing audible below about 0.7 and is a drive that
// starts biting at once, and the release used to follow the decay slider
// and is the panel's own knob. The two VCOs were also phase-locked and the
// voices identical, which `orcslop` now undoes by default. A sound from
// before carries no `orcv` (defaultTrackParams stamps 2 on every new one,
// the builder on every track it makes) and is rewritten to play as it did:
// the shape folded onto the saw-to-pulse half of the knob, the drive mapped
// so the old default is none, the release the old decay implied, and no
// slop. Keyed on the marker for migrateLadderFilter's reason.
export function migrateOracleModel(params) {
  if (!params || typeof params !== "object") return;
  if (params.orcv != null) return;
  params.orcv = 2;
  const c = (v, d) => Math.max(0, Math.min(1, Number(v ?? d) || 0));
  params.timb = 0.5 + 0.5 * c(params.timb, 0.5);
  const m = c(params.morph, 0.5);
  params.morph = m <= 0.5 ? 0 : (m - 0.5);
  const d = c(params.decay, 0.4);
  // The old release was 0.1 + 2.5 × decay seconds; the knob is 10ms × 1000^u.
  params.orcrel = Math.max(0, Math.min(1, Math.log((0.1 + 2.5 * d) / 0.01) / Math.log(1000)));
  params.orcslop = 0;
}

/** A sound snapshot, or anything shaped like one (a track, a saved patch). */
function migrateSoundNames(o, engineKey, flanging) {
  if (!o || typeof o !== "object") return false;
  if (engineKey === "dm:contagion") migrateContagionSplit(o.params);
  if (engineKey === "dm:ladder") migrateLadderFilter(o.params);
  migrateLadderSemi(o, engineKey === "dm:ladder");
  if (engineKey === "dm:oracle") migrateOracleModel(o.params);
  renameKeys(o.params, (k) => LEGACY_PARAM_KEYS[k] || k);
  renameKeys(o.lfoConfig, migrateModKey);
  migrateCrushRate(o);
  migratePrismRoute(o);
  migrateFlanger(o, flanging);
  migrateAmpDrive(o);
  return migrateRepeatPitch(o);
}

/**
 * One serialized track — also the shape of a saved patch, which carries the
 * same engineKey / params / lfoConfig fields.
 * @param {any} td @returns {any} the same object
 */
export function migrateTrackNames(td) {
  if (!td || typeof td !== "object") return td;
  if (LEGACY_ENGINE_KEYS[td.engineKey]) td.engineKey = LEGACY_ENGINE_KEYS[td.engineKey];
  const ek = td.engineKey;
  const fl = flangerHeld(td);
  const repeatMoved = migrateSoundNames(td, ek, fl);   // the live sound
  migrateSoundNames(td.baseSound, ek, fl); // the sound every unlocked pattern shares
  for (const p of Array.isArray(td.patterns) ? td.patterns : []) {
    if (!p || typeof p !== "object") continue;
    renameKeys(p.automation, migrateModKey);
    // Lanes on controls the ladder no longer has (see migrateLadderSemi).
    if (ek === "dm:ladder" && p.automation) for (const k of LADDER2_DEAD_LFOS) delete p.automation[k.replace("_", ".")];
    // A lane on the repeat's pitch was written in the old knob's units too.
    const lane = repeatMoved && p.automation?.["fx.repeat.pitch"];
    if (lane && Array.isArray(lane.values)) {
      lane.values = lane.values.map(v => (Number.isFinite(Number(v)) ? 0.5 - Math.min(1, Math.max(0, Number(v))) / 4 : v));
    }
    migrateSoundNames(p.sound, ek, fl);   // a p-locked pattern's own sound
  }
  return td;
}

/**
 * A whole serialized session: every track, plus the macro pads, whose
 * assignments are stored as automation keys.
 * @param {any} data @returns {any} the same object
 */
export function migrateLegacyNames(data) {
  if (!data || typeof data !== "object") return data;
  for (const td of Array.isArray(data.tracks) ? data.tracks : []) migrateTrackNames(td);
  for (const pad of Array.isArray(data.macroPads) ? data.macroPads : []) {
    for (const axis of ["x", "y"]) {
      for (const a of Array.isArray(pad?.[axis]) ? pad[axis] : [])
        if (a && typeof a === "object") a.key = migrateModKey(a.key);
    }
  }
  return data;
}
