// Strudel code, read into a seqbaby song -- and a song written back out.
//
// Strudel (strudel.cc) describes music as patterns in time;
// seqbaby holds it as steps on tracks. The two meet on the grid: a pattern
// queried cycle by cycle (miniNotation.js) is a list of onsets, and a list of
// onsets is a step sequence. So this module is three things:
//
//   1. a small reader for the JavaScript Strudel is written in that turns code
//      into pattern values -- never `eval`: a pasted snippet (or a jam
//      peer's) is data, and only the functions listed below exist;
//   2. `realize`, which queries those patterns and writes tracks: one per
//      sound (`s("bd sd")` is two drum voices here, because a seqbaby track
//      is one instrument), as many bars as the pattern takes to repeat, a
//      grid fine enough that nothing collides, off-grid onsets as step nudges;
//   3. `sessionToCode`, the way back out, so a song made here opens in
//      strudel.cc (`strudelUrl`).
//
// Pure, for songBuilder.js's reason: the code panel (codePanel.js) imports it
// on demand in the studio, and mcp/server.mjs and test/strudel.test.js run it
// under Node.
//
// What does not translate is said, not dropped silently: every result carries
// `warnings`, one line per thing seqbaby had to approximate or ignore.

import { Pattern, mini, MiniError, silence, stack, fastcat, slowcat, fast, late, rev, ply, degradeBy, euclidPat, signal, segment, sampleSignal, SIGNAL_NAMES } from "./miniNotation.js";
import { addTrack, removeTrack, setTrack, setFilter, setFx, setFxChain, setParams, setEq, setComp, addLfo, setAutomation, applyPreset, resolveEngine,
  patternOf, emptyPatternBlob, newSong, setTempo, setMeter, setBlocks, trackRole, ENGINE_PANELS } from "./songBuilder.js";
import { CURVED_LFO_CURVES, FX_STAGE_LEVEL_KEY, STEPS_PER_BAR, fxInstanceIds, fxStageLevel, fxStageOf, isFxInstanceId, voiceAutoKeysForEngineKey } from "./constants.js";
import { SCALES, CHORD_TYPES } from "./theoryData.js";
import { staticEngineByKey } from "./engineData.js";
import { EQ_KEYS, EQ_SHAPE_KEYS, defaultCompConfig, defaultEq, defaultFilter, defaultFxConfig, defaultTrackParams, eqDefault, eqValue } from "./soundDefaults.js";
import { LEGACY_ENGINE_KEYS } from "./sessionFormat.js";

export class CodeError extends Error {
  constructor(msg, pos) { super(msg); this.name = "CodeError"; this.pos = pos; }
}

const MAX_STEPS = 64;          // a track's longest length (songBuilder's addTrack range)
const PROBE_CYCLES = 32;       // how far ahead a pattern is asked, to find where it repeats
const MAX_PERIOD = 16;

// ---- values ---------------------------------------------------------------------
// A value is one of: a number, a plain string, a Pattern (of raw atoms, or of
// control objects {s, note, lpf ...}), a signal (sine ...), a list, or a
// function (the arrow functions Strudel passes to every / off / superimpose).

const isPat = (v) => v instanceof Pattern;
const isSig = (v) => v && v.kind === "signal";
const isFn = (v) => v && v.kind === "fn";

/** Anything pattern-like, as a Pattern: a number or string is one per cycle. */
function asPattern(v, ctx) {
  if (isPat(v)) return v;
  if (typeof v === "number") return new Pattern((b, e) => {
    const out = [];
    for (let c = Math.ceil(b - 1e-9); c < e - 1e-9; c++) out.push({ begin: c, end: c + 1, value: v, locs: [] });
    return out;
  });
  if (typeof v === "string") return mini(v);
  if (Array.isArray(v)) return stack(v.map(x => asPattern(x, ctx)));
  if (isSig(v)) return segment(v, 16);
  if (v == null) return silence;
  throw new CodeError(`expected a pattern, got ${describe(v)}`);
}
function describe(v) {
  if (isPat(v)) return "a pattern";
  if (isSig(v)) return `a ${v.shape} signal`;
  if (isFn(v)) return `the function ${v.name || "(lambda)"}`;
  return JSON.stringify(v);
}

/** The value a pattern holds at time t (the event sounding then), or undefined. */
function sampleAt(v, t) {
  if (isSig(v)) return sampleSignal(v, t);
  if (!isPat(v)) return v;
  const c = Math.floor(t + 1e-9);
  let best;
  for (const h of v.query(c, c + 1)) if (h.begin <= t + 1e-9 && t < h.end - 1e-9) best = h;
  return best ? best.value : undefined;
}

/** Wrap raw atoms as a control: `s("bd sd")` -> {s: "bd"}, {s: "sd"}. */
function control(name, v, ctx) {
  const pat = asPattern(v, ctx);
  return pat.withValue(x => (x && typeof x === "object") ? x : { [name]: coerce(name, x) });
}
function coerce(name, x) {
  if (typeof x !== "string") return x;
  if (NUMERIC_CONTROLS.has(name)) { const n = Number(x); return Number.isFinite(n) ? n : x; }
  if (name === "note" || name === "n") { const n = Number(x); return Number.isFinite(n) ? n : x; }
  return x;
}

/**
 * `pat.lpf(arg)`: the structure is pat's, and the value comes from arg at each
 * event's onset -- Strudel's `set.in`. A signal is kept whole on
 * the event (`_mods`), because an LFO is what it becomes.
 */
function setControl(pat, name, arg) {
  const p = asPattern(pat);
  if (isSig(arg)) return p.withValue(v => ({ ...obj(v), _mods: { ...(obj(v)._mods || {}), [name]: arg } }));
  if (isPat(arg)) return p.withValue((v, h) => {
    const got = sampleAt(arg, h.begin);
    if (got === undefined) return obj(v);
    const val = got && typeof got === "object" ? got[name] ?? Object.values(got)[0] : coerce(name, got);
    return { ...obj(v), [name]: val };
  });
  return p.withValue(v => ({ ...obj(v), [name]: coerce(name, arg) }));
}
const obj = (v) => (v && typeof v === "object") ? v : (v == null ? {} : { _raw: v });

// ---- seqbaby's own controls -------------------------------------------------------
// Strudel has no silverbox accent, no chorus, no automation lane, so the
// things only seqbaby has are spelled as methods of their own. Each lands on the events as `_native`, one map
// per kind, and writeTracks applies them through the song builder, which
// checks every key and range against the engine's own tables.
//
//   .knob("sbaccent", 0.8)        a track slider or engine panel control (t.params)
//   .preset("clean")              a guitar / bass / subby tone, a hexop voice
//   .fx("chorus.wet", 0.4)        any fx rack control, "stage.control"; a second
//                                 chorus is "chorus#2.wet" (made by naming it)
//   .fxchain("gain fuzz delay#2 reverb")   the order the fx run in
//   .filter("type", "squelch")    any filter field: type, cutoff (0..1), reson, env, attack ...
//   .eq("low", -3)  .comp("threshold", -24)  .comp("source", "kick")
//   .lfo("cutoff", "sine", 0.4, 16)          target, shape, amount, length (beats, or "2hz"), phase, bipolar, retrig
//   .aut("fx.delay", "0 0.2 0.5 1")          an automation lane, one value per step, 0..1
//   .p("my track")                name the track (Strudel's own .p)
export const NATIVE_METHODS = ["knob", "preset", "fx", "fxchain", "filter", "eq", "comp", "lfo", "aut"];
function mergeNative(a, b) {
  if (!a) return b;
  if (!b) return a;
  const out = { ...a };
  for (const [k, m] of Object.entries(b)) out[k] = { ...(a[k] || {}), ...m };
  return out;
}
const addNative = (v, kind, key, val) => { const o = obj(v); return { ...o, _native: mergeNative(o._native, { [kind]: { [key]: val } }) }; };
/** A plain value from an argument: a string's first atom, a number, true / false. */
function plainArg(v) {
  // a string literal is read as written: "surf twang" and "euclid(3,8)" are names, not patterns
  if (isPat(v)) v = v.src != null ? v.src.trim() : v.query(0, 1)[0]?.value;
  if (typeof v === "string") {
    if (v === "true") return true;
    if (v === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  }
  return v;
}
function nativeSetting(kind, args, ctx) {
  ctx.native = true;
  const key = String(plainArg(args[0]) ?? "");
  if (kind === "preset") return ["name", key];
  if (kind === "fxchain") return ["order", key];
  if (!key) throw new CodeError(`.${kind}() needs a name first, e.g. .${kind}(${JSON.stringify(NATIVE_EXAMPLE[kind])})`);
  if (kind === "aut") {
    if (args[1] == null) throw new CodeError(`.aut("${key}", ...) needs values, e.g. "0 0.5 1"`);
    return [key, asPattern(args[1])];
  }
  if (kind === "lfo") {
    return [key, { shape: String(plainArg(args[1]) ?? "sine"), amount: plainArg(args[2]) ?? 0.5, length: plainArg(args[3]) ?? 4,
      phase: plainArg(args[4]), bipolar: plainArg(args[5]), retrig: plainArg(args[6]) }];
  }
  if (args[1] == null) throw new CodeError(`.${kind}("${key}", ...) needs a value`);
  return [key, plainArg(args[1])];
}
const NATIVE_EXAMPLE = { knob: "sbaccent", fx: "chorus.wet", fxchain: "gain delay reverb", filter: "env", eq: "low", comp: "threshold", lfo: "cutoff", aut: "cutoff" };
function withNative(pat, kind, args, ctx) {
  const [key, val] = nativeSetting(kind, args, ctx);
  return asPattern(pat).withValue(v => addNative(v, kind, key, val));
}

/** Strudel's `.set()`: every key of the right side lands on the left's events. */
function mergePatterns(left, right, op = "set") {
  const L = asPattern(left);
  if (isSig(right)) return L;
  const R = asPattern(right);
  return L.withValue((v, h) => {
    const got = sampleAt(R, h.begin);
    if (got === undefined) return obj(v);
    const base = obj(v), add = obj(got);
    if (op === "set") return { ...base, ...add, _mods: { ...(base._mods || {}), ...(add._mods || {}) }, _native: mergeNative(base._native, add._native) };
    const out = { ...base };
    for (const [k, x] of Object.entries(add)) {
      if (k.startsWith("_")) continue;
      out[k] = typeof out[k] === "number" && typeof x === "number" ? arith(op, out[k], x) : (out[k] ?? x);
    }
    return out;
  });
}
function arith(op, a, b) {
  switch (op) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return b ? a / b : a; }
  return b;
}
/** Arithmetic on the note / n / raw value of every event (`.add(12)`, `"0 2" + "<0 7>"`). */
function applyArith(pat, op, arg) {
  const p = asPattern(pat);
  return p.withValue((v, h) => {
    const x = isPat(arg) || isSig(arg) ? sampleAt(arg, h.begin) : arg;
    const n = typeof x === "object" && x ? (x.note ?? x.n ?? x._raw) : Number(x);
    if (!Number.isFinite(Number(n))) return v;
    if (v && typeof v === "object") {
      const key = v.note != null ? "note" : v.n != null ? "n" : null;
      if (!key) return v;
      const cur = typeof v[key] === "number" ? v[key] : noteNumber(v[key]);
      return cur == null ? v : { ...v, [key]: arith(op, cur, Number(n)) };
    }
    const cur = Number(v);
    return Number.isFinite(cur) ? arith(op, cur, Number(n)) : v;
  });
}

// Controls whose values are numbers, and what each one becomes here.
const NUMERIC_CONTROLS = new Set([
  "gain", "velocity", "legato", "lpf", "cutoff", "hpf", "hcutoff", "bpf", "bandf", "lpq", "resonance", "hpq", "bpq",
  "room", "size", "roomsize", "sz", "delay", "delaytime", "delayfeedback", "crush", "coarse", "distort", "shape",
  "phaser", "phaserdepth", "fm", "lpenv", "pan", "speed", "orbit", "attack", "release", "decay", "sustain",
  "cps", "sus", "clip", "vowel_", "postgain",
]);
const ALIASES = {
  sound: "s", ctf: "lpf", cutoff: "lpf", lp: "lpf", hcutoff: "hpf", hp: "hpf", bandf: "bpf", bp: "bpf",
  resonance: "lpq", res: "lpq", sz: "size", roomsize: "size", delayt: "delaytime", delayfb: "delayfeedback", dfb: "delayfeedback", dt: "delaytime",
  ph: "phaser", dist: "distort", lpe: "lpenv", vel: "velocity", att: "attack", rel: "release", dec: "decay",
};
const canon = (k) => ALIASES[k] || k;
// Accepted and translated; everything else in NUMERIC_CONTROLS is accepted and
// then reported as not translated.
const TRANSLATED = new Set(["s", "note", "n", "gain", "velocity", "legato", "clip", "lpf", "hpf", "bpf", "lpq", "room", "size",
  "delay", "delaytime", "delayfeedback", "crush", "coarse", "distort", "shape", "phaser", "fm", "lpenv", "bank", "scale", "chord", "voicing", "postgain", "pan"]);
// Visual / editor methods: nothing to say about them.
const IGNORED_QUIETLY = new Set(["color", "colour", "pianoroll", "_pianoroll", "punchcard", "_punchcard", "scope", "_scope", "spiral", "_spiral",
  "analyze", "log", "fft", "orbit", "draw", "markcss", "spectrum", "_spectrum", "cpm", "p"]);

// ---- notes, scales, chords -------------------------------------------------------

const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** A note as MIDI. Strudel spells middle C `c4` (60), and a bare letter sits in octave 3. */
export function noteNumber(x) {
  if (typeof x === "number") return x;
  const s = String(x ?? "").trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return noteNumber(Number(s));
  const m = /^([a-gA-G])((?:#|b|s|f)*)(-?\d+)?$/.exec(s);
  if (!m) return null;
  let v = PC[m[1].toLowerCase()];
  for (const a of m[2]) v += (a === "#" || a === "s") ? 1 : -1;
  const oct = m[3] != null ? Number(m[3]) : 3;
  return v + (oct + 1) * 12;
}
export function midiName(m) {
  const names = ["c", "c#", "d", "eb", "e", "f", "f#", "g", "ab", "a", "bb", "b"];
  const pc = ((m % 12) + 12) % 12;
  return `${names[pc]}${Math.floor(m / 12) - 1}`;
}

const SCALE_ALIASES = {
  ionian: "major", aeolian: "minor", "natural minor": "minor", "major pentatonic": "pentatonic", majpent: "pentatonic",
  minpent: "minor pentatonic", "pentatonic minor": "minor pentatonic", harmonicminor: "harmonic minor", melodicminor: "melodic minor",
  wholetone: "whole tone", "whole-tone": "whole tone", chromatic: "chromatic", majp: "pentatonic", "minor blues": "blues",
};
/** "C:minor" / "D4:dorian" / "minor pentatonic" -> { root (MIDI, or null), steps } */
export function parseScale(spec) {
  const s = String(spec ?? "").trim();
  const m = /^(?:([A-Ga-g](?:#|b|s|f)?)(-?\d+)?[:\s_]+)?(.+)$/.exec(s);
  if (!m) return null;
  let name = m[3].toLowerCase().replace(/[:_]/g, " ").replace(/\s+/g, " ").trim();
  name = SCALE_ALIASES[name] || SCALE_ALIASES[name.replace(/ /g, "")] || name;
  const steps = name === "chromatic" ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : SCALES[name];
  if (!steps) return null;
  let root = null;
  if (m[1]) root = noteNumber(m[1] + (m[2] ?? "3"));
  return { root, steps, name };
}
function degreeToSemis(deg, steps) {
  const d = Math.round(deg), n = steps.length;
  return steps[((d % n) + n) % n] + 12 * Math.floor(d / n);
}

const CHORD_QUALITY = [
  [/^(|M|maj|major)$/, "maj"], [/^(m|-|min|minor)$/, "min"], [/^(7|dom7|dom)$/, "dom7"],
  [/^(\^7?|maj7|M7|Δ7?|j7)$/, "maj7"], [/^(m7|-7|min7|mi7)$/, "min7"], [/^(o|dim|°)$/, "dim"],
  [/^(o7|dim7|°7)$/, "dim"], [/^(h7?|m7b5|-7b5|ø7?)$/, "m7b5"], [/^(\+|aug)$/, "aug"],
  [/^(sus|sus4|7sus4?)$/, "sus4"], [/^sus2$/, "sus2"], [/^(add9|add2|2)$/, "add9"], [/^(6|69|M6)$/, "maj"],
  [/^(m6|-6|m69)$/, "min"], [/^(\^9|maj9|\^13|maj13)$/, "maj7"], [/^(m9|-9|m11|-11|m13)$/, "min7"],
];
/** A chord symbol ("C^7", "Am7", "F#o") as { root (MIDI, octave 3), type (a CHORD_TYPES key) }. */
export function parseChord(sym) {
  const m = /^([A-Ga-g])(#|b)?(.*)$/.exec(String(sym ?? "").trim());
  if (!m) return null;
  let root = PC[m[1].toLowerCase()] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  let q = m[3];
  const slash = q.indexOf("/"); if (slash >= 0) q = q.slice(0, slash);
  let type = null, exact = true;
  for (const [re, t] of CHORD_QUALITY) if (re.test(q)) { type = t; break; }
  if (!type) { exact = false; type = /^(m|-|mi)/.test(q) ? "min7" : /^\d/.test(q) ? "dom7" : "maj"; }
  if (!(type in CHORD_TYPES)) type = "maj";
  return { root: 48 + ((root % 12) + 12) % 12, type, exact };
}

// ---- sounds -> engines ---------------------------------------------------------

// A drum sound's ROLE, from the names Strudel's default kits use. `808bd` / `909sd` style names carry their machine.
const DRUM_ROLES = [
  [/^(bd|kick|kd|bassdrum|bd\d*)$/, "kick"], [/^(sd|sn|snare|sd\d*)$/, "snare"], [/^(hh|ch|hc|hat|hihat|closedhat)$/, "chat"],
  [/^(oh|ho|openhat|ohh)$/, "ohat"], [/^(cp|clap|claps|realclaps)$/, "clap"], [/^(cb|cowbell)$/, "cowbell"],
  [/^(rim|rs|rimshot)$/, "rim"], [/^(lt|mt|ht|tom|toms|lo|mo|hi)$/, "tom"], [/^(cr|crash|rd|ride|cy|cymbal)$/, "cymbal"],
  [/^(perc|misc|click|tink|glitch|sh|shaker|tb|tambourine)$/, "perc"],
];
function drumRole(name) {
  for (const [re, role] of DRUM_ROLES) if (re.test(name)) return role;
  return null;
}
// Which kit a bank names. Strudel's banks are "RolandTR909" and friends.
function kitOf(bank) {
  const b = String(bank || "").toLowerCase();
  if (/909/.test(b)) return "909";
  if (/cr-?78|compurhythm78/.test(b)) return "CR78";
  if (/rolandr8|\br-?8\b/.test(b)) return "R8";
  if (/techno/.test(b)) return "Techno";
  if (/break|amen/.test(b)) return "breakbeat13";
  if (/salamander/.test(b)) return "salamander";
  if (/virtuosity/.test(b)) return "virtuosity";
  if (/drs|drumgizmo/.test(b)) return "drskit";
  if (/acoustic|live/.test(b)) return "acoustic-kit";
  if (/lancet/.test(b)) return "lancet";
  return "808";
}
const SAMPLER_KITS = new Set(["CR78", "R8", "Techno", "breakbeat13", "acoustic-kit"]);
// The acoustic kits (engineData.js ACOUSTIC_KITS) have a piece for every role
// but the cowbell and perc, so `lt` is the floor tom and `rd` the ride.
const FULL_KITS = new Set(["salamander", "virtuosity", "drskit"]);
function fullKitPart(role, name) {
  if (role === "kick") return "kick";
  if (role === "snare" || role === "clap") return "snare";
  if (role === "rim") return "rim";
  if (role === "ohat") return "openhat";
  if (role === "tom") return /^(lt|lo)$/.test(name) ? "tom2" : "tom1";
  if (role === "cymbal") return /^(rd|ride)$/.test(name) ? "ride" : "crash";
  return "hihat";
}
function drumVoice(role, kit, name) {
  // The lancet is a snare synthesizer and nothing else: `.bank("lancet")` puts the
  // snares (and claps, rims) on it and the rest of the kit on the 808.
  if (kit === "lancet") return role === "snare" || role === "clap" || role === "rim" ? { engine: "dm:lancet" } : drumVoice(role, "808", name);
  if (FULL_KITS.has(kit)) return { engine: "sampler", sample: `${kit}/${fullKitPart(role, name)}` };
  if (SAMPLER_KITS.has(kit)) {
    const part = role === "kick" ? "kick" : role === "snare" || role === "clap" || role === "rim" ? "snare"
      : role === "tom" && kit === "Techno" ? "tom1" : "hihat";
    return { engine: "sampler", sample: `${kit}/${part}` };
  }
  const m = kit === "909" ? "909" : "808";
  const key = {
    kick: `dm:${m}-kick`, snare: `dm:${m}-snare`, chat: `dm:${m}-chat`, ohat: `dm:${m}-ohat`, clap: `dm:${m}-clap`,
    cowbell: "dm:808-cowbell", rim: "dm:808-cowbell", tom: null, cymbal: `dm:${m}-ohat`, perc: "dm:808-cowbell",
  }[role];
  if (role === "tom") return { engine: "sampler", sample: "Techno/tom1" };
  return { engine: key };
}

// Names this module WRITES (sessionToCode) read straight back to their engine,
// so a round trip keeps its instruments; the rules below catch everything else.
const EXPORT_SOUND = {
  "dm:poly-saw": "sawtooth", "dm:contagion": "supersaw", "dm:snarl": "square", "dm:tines": "gm_epiano1",
  "dm:bass": "gm_electric_bass_finger", "dm:silverbox": "gm_synth_bass_1", "dm:ladder": "gm_synth_bass_2",
  "dm:guitar": "gm_electric_guitar_clean", "dm:pad": "gm_pad_warm", "dm:oracle": "gm_pad_poly",
  "dm:trellis": "gm_pad_polysynth", "dm:aurora": "gm_pad_choir",
  "dm:fm-bell": "gm_tubular_bells", "dm:drift": "gm_lead_2_sawtooth", "dm:sub": "gm_synth_bass_sub",
  "dm:hexop": "gm_fx_crystal", "wt:akwf": "gm_lead_8_bass_lead", "dm:granular": "gm_pad_halo",
  "dm:drone": "gm_pad_sweep", "dm:vox": "gm_choir_aahs",
  "inst:guitar-acoustic": "gm_acoustic_guitar_steel", "inst:guitar-nylon": "gm_acoustic_guitar_nylon",
  "inst:guitar-electric": "gm_electric_guitar_jazz", "inst:bass-electric": "gm_electric_bass_pick",
};
// Wind names (General MIDI's and the plain ones) land on the breath with the
// instrument they name loaded. First match wins, so the particular come
// before the general (a muted trumpet before a trumpet, a bassoon before
// anything with "bass" in it, which is why these are tried before the rules
// below).
const WIND_SOUNDS = [
  [/muted_?trumpet|harmon/, "muted trumpet"],
  [/trumpet|cornet/, "trumpet"],
  [/flugel/, "flugelhorn"],
  [/trombone/, "trombone"],
  [/tuba|sousaphone|euphonium/, "tuba"],
  [/bari(tone)?_?sax/, "bari sax"],
  [/tenor_?sax/, "tenor sax"],
  [/soprano_?sax/, "soprano sax"],
  [/sax_?section/, "sax section"],
  [/sax/, "alto sax"],
  [/bass_?clarinet/, "bass clarinet"],
  [/clarinet/, "clarinet"],
  [/oboe|english_?horn|cor_?anglais/, "oboe"],
  [/bassoon/, "bassoon"],
  [/french_?horn|^horn$/, "french horn"],
  [/brass|^horns$/, "brass section"],
  [/piccolo/, "piccolo"],
  [/pan_?flute|panpipe/, "pan flute"],
  [/recorder|whistle|ocarina/, "recorder"],
  [/shakuhachi/, "shakuhachi"],
  [/bottle/, "bottle"],
  [/flute/, "flute"],
];
/** What a breath track is called in portable code: one name per exciter. */
const WIND_EXPORT = { reed: "gm_alto_sax", lips: "gm_trumpet", jet: "gm_flute" };
const SOUND_EXACT = Object.fromEntries(Object.entries(EXPORT_SOUND).map(([k, v]) => [v, k]));
const MELODIC_RULES = [
  [/^(supersaw|superhoover)$/, "dm:contagion"],
  [/^(saw|sawtooth|supersquare_saw)$/, "dm:poly-saw"],
  [/^(square|pulse|superpwm|supersquare)$/, "dm:snarl"],
  [/^(superfm|fm|dx7?|superfork)$/, "dm:hexop"],
  [/^(tb303|303|acid|superacid|superchip)$/, "dm:silverbox"],
  [/^(sub|subbass|super808|808bass)$/, "dm:sub"],
  [/^(drone|grone|bytebeat)$/, "dm:drone"],
  [/^(siege|kickdrum|kicksynth)$/, "dm:siege"],
  [/^(squall|drumsynth)$/, "dm:squall"],
  [/^(aurora|gm_pad_choir)$/, "dm:aurora"],
  [/^(hellsine|distsine|sinefuzz)$/, "dm:hellsine"],
  [/^(creatures?|flock|insects)$/, "dm:creature"],
  [/^(gloss|hyperpop|bubblegum)$/, "dm:gloss"],
  [/^(cartridge|chiptune|chip|8bit|nes|gameboy)$/, "dm:cartridge"],
  [/^(manifold|wavescan)$/, "dm:manifold"],
  [/^(foundry|monosynth)$/, "dm:foundry"],
  [/^(leviathan|wobble|wobblebass)$/, "dm:leviathan"],
  [/^(trellis|chordsynth)$/, "dm:trellis"],
  [/(choir|voice|vox|vocal|aahs|oohs|sing)/, "dm:vox"],
  [/(piano|epiano|rhodes|wurli|clavinet|harpsichord)/, "dm:tines"],
  [/(nylon|classical_guitar|spanish_guitar)/, "inst:guitar-nylon"],
  [/(acoustic_guitar|steel_guitar|guitar_steel|folk_guitar)/, "inst:guitar-acoustic"],
  [/(synth_bass|synthbass|moog)/, "dm:ladder"],
  [/(bass)/, "dm:bass"],
  [/(guitar|gtr|pluck)/, "dm:guitar"],
  [/(organ|hammond|superhammond|string|violin|cello)/, "dm:oracle"],
  [/(bell|glock|celesta|music_box|vibraphone|marimba|xylophone|kalimba|superfork)/, "dm:fm-bell"],
  [/(pad|superpad|warm|halo)/, "dm:pad"],
  [/(lead|supermandolin)/, "dm:drift"],
  [/^wt_/, "wt:akwf"],
  [/^(white|pink|brown|noise|supernoise)$/, "plaits:9"],
  [/^(triangle|tri|superchip|sine|sin|supergong|pure)$/, "plaits:0"],
];

// Engines a sound name can't make: a sampler and a granular track need a
// sample picked in the studio, and midi / bus are not instruments.
const NOT_FROM_CODE = new Set(["sampler", "granular", "midi", "bus"]);
const NATIVE_DRUM = /^(dm:(808|909)-|dm:lancet$|dm:halo$|dm:siege$|dm:squall$|plaits:1[345]$)/;
/**
 * A seqbaby engine named directly: its key (`dm:silverbox`, `plaits:3`), a
 * key from before the emulator rename (`dm:303`), or its name as the engine
 * menu shows it, underscores for spaces (`silverbox`, `subby`,
 * `electric_guitar`, `808_kick`, `plaits:virtual_analog`). Null otherwise.
 */
export function nativeEngine(sound) {
  let s = String(sound ?? "").trim().toLowerCase();
  if (!s) return null;
  if (LEGACY_ENGINE_KEYS[s]) s = LEGACY_ENGINE_KEYS[s];
  for (const cand of new Set([s, s.replace(/_+/g, " ")])) {
    let e = null;
    try { e = resolveEngine(cand); } catch { e = null; }
    if (e && !NOT_FROM_CODE.has(e.type)) return e.key;
  }
  return null;
}
/** The name sessionToCode writes for an engine: its menu name when that
 *  reads back to the same engine, its key otherwise. */
export function nativeName(engineKey) {
  const label = staticEngineByKey(engineKey)?.label;
  if (label) {
    const n = label.replace(/\s+/g, "_");
    if (nativeEngine(n) === engineKey) return n;
  }
  return engineKey;
}

/**
 * What a sound name plays on here: `{engine, sample?, drum}`. `notes` is the
 * list of MIDI notes the voice plays (for the one rule that needs them: a sine
 * under C3 is a sub bass, above it a lead).
 */
export function voiceFor(sound, { bank, notes = [], fm = false } = {}) {
  const raw = String(sound ?? "").trim();
  const native = nativeEngine(raw.toLowerCase());
  if (native) return { engine: native, drum: NATIVE_DRUM.test(native), exact: true, native: true };
  let name = raw.toLowerCase().replace(/:\d+$/, "");
  let kit = bank ? kitOf(bank) : null;
  const machine = /^(808|909)([a-z]+)$/.exec(name);
  if (machine) { kit = kit || machine[1]; name = machine[2]; }
  const bankName = /^(roland)?(tr)?(808|909)_?(\w+)$/.exec(name);
  if (bankName) { kit = kit || bankName[3]; name = bankName[4]; }
  if (SOUND_EXACT[name]) return { engine: SOUND_EXACT[name], drum: false, exact: true };
  const role = drumRole(name);
  if (role) {
    const exact = FULL_KITS.has(kit) ? role !== "cowbell" && role !== "perc" && role !== "clap"
      : role !== "rim" && role !== "cymbal" && role !== "perc" && role !== "tom";
    return { ...drumVoice(role, kit || "808", name), drum: true, exact };
  }
  if (fm && /^(sine|sin|triangle|tri|$)/.test(name)) return { engine: "dm:hexop", drum: false, exact: true };
  if (/^(sine|sin)$/.test(name)) {
    const low = notes.length && notes.reduce((a, b) => a + b, 0) / notes.length < 48;
    return { engine: low ? "dm:sub" : "plaits:0", drum: false, exact: true };
  }
  for (const [re, preset] of WIND_SOUNDS) if (re.test(name)) return { engine: "dm:breath", preset, drum: false, exact: true };
  for (const [re, engine] of MELODIC_RULES) if (re.test(name)) return { engine, drum: false, exact: /^(triangle|tri|sawtooth|saw|square|supersaw)$/.test(name) || engine !== "plaits:0" };
  return { engine: "plaits:0", drum: false, exact: false };
}

// ---- Strudel: a JavaScript subset --------------------------------------------------

function lexJs(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\n") { toks.push({ t: "nl", s: i, e: i + 1 }); i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (src.startsWith("//", i)) { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (src.startsWith("/*", i)) { const j = src.indexOf("*/", i + 2); i = j < 0 ? src.length : j + 2; continue; }
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) { if (src[j] === "\\") j++; j++; }
      if (j >= src.length) throw new CodeError("a string is not closed", i);
      toks.push({ t: ch === "'" ? "str" : "mini", v: src.slice(i + 1, j), s: i, e: j + 1, inner: i + 1 });
      i = j + 1; continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(src.slice(i));
    if (num) { toks.push({ t: "num", v: Number(num[0]), s: i, e: i + num[0].length }); i += num[0].length; continue; }
    const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
    if (id) { toks.push({ t: "id", v: id[0], s: i, e: i + id[0].length }); i += id[0].length; continue; }
    if (src.startsWith("=>", i)) { toks.push({ t: "=>", s: i, e: i + 2 }); i += 2; continue; }
    if ("()[]{},.:;=+-*/%".includes(ch)) { toks.push({ t: ch, s: i, e: i + 1 }); i++; continue; }
    throw new CodeError(`unexpected character ${JSON.stringify(ch)}`, i);
  }
  return toks;
}

function parseJs(src) {
  const toks = lexJs(src);
  let p = 0;
  const peek = (k = 0) => toks[p + k];
  const skipNl = () => { while (peek()?.t === "nl" || peek()?.t === ";") p++; };
  const next = () => { skipNlInside(); return toks[p++]; };
  let depth = 0;
  function skipNlInside() { if (depth > 0) while (peek()?.t === "nl") p++; }
  const expect = (t) => {
    const k = next();
    if (!k || k.t !== t) throw new CodeError(`expected ${t}${k ? ` but found ${k.v ?? k.t}` : " at the end"}`, k ? k.s : src.length);
    return k;
  };

  const stmts = [];
  skipNl();
  while (p < toks.length) {
    const start = peek();
    let label = null;
    if (start.t === "id" && peek(1)?.t === ":") { label = start.v; p += 2; }
    else if ((start.v === "const" || start.v === "let" || start.v === "var") && peek(1)?.t === "id" && peek(2)?.t === "=") {
      const name = peek(1).v; p += 3;
      stmts.push({ kind: "assign", name, expr: parseExpr(), pos: start.s });
      endStmt(); continue;
    }
    stmts.push({ kind: label != null ? "label" : "expr", label, expr: parseExpr(), pos: start.s });
    endStmt();
  }
  return stmts;

  function endStmt() {
    const k = peek();
    if (k && k.t !== "nl" && k.t !== ";") {
      // a method chain continued on the next line starts with `.`, which parseExpr has eaten already
      throw new CodeError(`unexpected ${k.v ?? k.t}`, k.s);
    }
    skipNl();
  }

  function parseExpr() { return parseAdd(); }
  function parseAdd() {
    let l = parseMul();
    while (peek() && (peek().t === "+" || peek().t === "-")) { const op = next().t; l = { k: "bin", op, l, r: parseMul() }; }
    return l;
  }
  function parseMul() {
    let l = parseUnary();
    while (peek() && (peek().t === "*" || peek().t === "/" || peek().t === "%")) { const op = next().t; l = { k: "bin", op, l, r: parseUnary() }; }
    return l;
  }
  function parseUnary() {
    if (peek()?.t === "-") { next(); return { k: "neg", e: parseUnary() }; }
    return parsePostfix();
  }
  function parsePostfix() {
    let e = parsePrimary();
    for (;;) {
      // a chain may continue on the next line: `s("bd")\n  .fast(2)`
      let q = p;
      while (toks[q]?.t === "nl") q++;
      if (toks[q]?.t !== ".") break;
      p = q + 1;
      const name = expect("id");
      let args = null;
      if (peek()?.t === "(") args = parseArgs();
      e = { k: "method", target: e, name: name.v, args: args || [], call: !!args, pos: name.s };
    }
    return e;
  }
  function parseArgs() {
    expect("("); depth++;
    const args = [];
    skipNlInside();
    if (peek()?.t !== ")") {
      for (;;) {
        args.push(parseArrowOrExpr());
        skipNlInside();
        if (peek()?.t === ",") { next(); skipNlInside(); if (peek()?.t === ")") break; continue; }
        break;
      }
    }
    depth--; expect(")");
    return args;
  }
  function parseArrowOrExpr() {
    if (peek()?.t === "id" && peek(1)?.t === "=>") { const param = next().v; next(); return { k: "arrow", param, body: parseExpr() }; }
    if (peek()?.t === "(" && peek(1)?.t === "id" && peek(2)?.t === ")" && peek(3)?.t === "=>") {
      next(); const param = next().v; next(); next(); return { k: "arrow", param, body: parseExpr() };
    }
    return parseExpr();
  }
  function parsePrimary() {
    const k = next();
    if (!k) throw new CodeError("unexpected end of code", src.length);
    if (k.t === "num") return { k: "num", v: k.v };
    if (k.t === "str") return { k: "str", v: k.v };
    if (k.t === "mini") return { k: "mini", v: k.v, offset: k.inner, pos: k.s };
    if (k.t === "(") { depth++; const e = parseArrowOrExpr(); depth--; expect(")"); return e; }
    if (k.t === "[") {
      depth++;
      const items = [];
      skipNlInside();
      while (peek() && peek().t !== "]") { items.push(parseExpr()); skipNlInside(); if (peek()?.t === ",") next(); skipNlInside(); }
      depth--; expect("]");
      return { k: "list", items };
    }
    if (k.t === "id") {
      if (k.v === "await" || k.v === "new") return parsePrimary();
      if (peek()?.t === "(") return { k: "call", name: k.v, args: parseArgs(), pos: k.s };
      return { k: "id", name: k.v, pos: k.s };
    }
    throw new CodeError(`unexpected ${k.v ?? k.t}`, k.s);
  }
}

// ---- the evaluator -----------------------------------------------------------------

/** A function value, applied one argument at a time. */
function fn(name, arity, impl) { return { kind: "fn", name, arity, impl, args: [] }; }
function applyFn(f, arg, ctx) {
  if (!isFn(f)) throw new CodeError(`${describe(f)} is not a function`);
  const g = { ...f, args: [...f.args, arg] };
  if (f.unknown) {
    // An unknown function passes the pattern it is eventually given through.
    if (isPat(arg)) { ctx.warn(`\`${f.name}\` is not supported here and was left out`); return arg; }
    return g;
  }
  return g.args.length >= g.arity ? g.impl(...g.args) : g;
}
/** A value used as a function of a pattern (an arrow, or add(12) with no pattern). */
function callWith(f, pat, ctx) {
  if (isFn(f)) return applyFn(f, pat, ctx);
  return pat;
}

function numberOf(v, what, ctx) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && Number.isFinite(Number(v))) return Number(v);
  if (isPat(v)) {
    const h = v.query(0, 1)[0];
    const n = Number(h?.value);
    if (Number.isFinite(n)) {
      if (v.query(0, 4).some(x => Number(x.value) !== n)) ctx.warn(`${what} changes over time; seqbaby takes its first value, ${n}`);
      return n;
    }
  }
  throw new CodeError(`${what} must be a number`);
}

/** The functions Strudel code can call. */
function library(ctx) {
  const ctl = (name) => (v) => control(name, v, ctx);
  const pat = (v) => asPattern(v, ctx);
  const warnSkip = (name) => (p) => { ctx.warn(`\`${name}\` is not supported here and was left out`); return p; };
  const lib = {
    s: ctl("s"), sound: ctl("s"), note: ctl("note"), n: ctl("n"), chord: ctl("chord"),
    stack: (...xs) => stack(xs.flat().map(pat)),
    cat: (...xs) => slowcat(xs.flat().map(pat)), slowcat: (...xs) => slowcat(xs.flat().map(pat)),
    seq: (...xs) => fastcat(xs.flat().map(pat)), fastcat: (...xs) => fastcat(xs.flat().map(pat)),
    sequence: (...xs) => fastcat(xs.flat().map(pat)),
    fast: (n, p) => fastBy(p, n), slow: (n, p) => fastBy(p, n, true), density: (n, p) => fastBy(p, n),
    hurry: (n, p) => fastBy(p, n), rev: (p) => rev(pat(p)),
    ply: (n, p) => ply(pat(p), numberOf(n, "ply", ctx)),
    degrade: (p) => degradeBy(pat(p), 0.5, 11), degradeBy: (x, p) => degradeBy(pat(p), numberOf(x, "degradeBy", ctx), 13),
    euclid: (k, n, p) => euclidPat(pat(p), numberOf(k, "euclid pulses", ctx), numberOf(n, "euclid steps", ctx)),
    euclidRot: (k, n, r, p) => euclidPat(pat(p), numberOf(k, "euclid pulses", ctx), numberOf(n, "euclid steps", ctx), numberOf(r, "euclid rotate", ctx)),
    early: (t, p) => late(pat(p), -numberOf(t, "early", ctx)), late: (t, p) => late(pat(p), numberOf(t, "late", ctx)),
    segment: (n, v) => isSig(v) ? segment(v, numberOf(n, "segment", ctx)) : fastBy(v, n),
    range: (lo, hi, v) => isSig(v) ? { ...v, lo: numberOf(lo, "range", ctx), hi: numberOf(hi, "range", ctx) } : v,
    scale: (name, p) => scalePattern(pat(p), name, ctx),
    silence,
  };
  for (const s of SIGNAL_NAMES) lib[s] = signal(s);
  function fastBy(p, n, invert = false) {
    const k = numberOf(n, invert ? "slow" : "fast", ctx);
    const f = invert ? 1 / k : k;
    if (isSig(p)) return { ...p, speed: p.speed * f };
    return fast(pat(p), f);
  }
  lib._warnSkip = warnSkip;
  return lib;
}

/** Scale degrees -> notes: `n("0 2").scale("C:minor")`. With no root given, C3. */
function scalePattern(p, name, ctx) {
  // "C:minor pentatonic" as ONE name when it reads as one, before mini-notation splits it
  const namePat = isPat(name) && !isPat(name.query(0, 1)[0]?.value) ? wholeName(name) : name;
  return p.withValue((v, h) => {
    const spec = isPat(namePat) ? sampleAt(namePat, h.begin) : namePat;
    const sc = parseScale(typeof spec === "object" && spec ? spec._raw ?? spec.scale : spec);
    if (!sc) { ctx.warn(`unknown scale ${JSON.stringify(spec)}`); return v; }
    const o = obj(v);
    const deg = o.n ?? o.note ?? o._raw;
    const dn = Number(deg);
    if (!Number.isFinite(dn)) return v;
    const semis = degreeToSemis(dn, sc.steps);
    if (sc.root == null) sc.root = 48;
    const { n: _n, _raw, ...rest } = o;
    return { ...rest, note: sc.root + semis, _abs: true };
  });
}

function wholeName(pat) {
  const atoms = pat.query(0, 1).map(h => h.value);
  const joined = atoms.join(" ");
  return atoms.length > 1 && parseScale(joined) && pat.query(1, 2).map(h => h.value).join(" ") === joined ? joined : pat;
}

function evalJs(node, env, ctx) {
  const lib = ctx.lib;
  switch (node.k) {
    case "num": return node.v;
    case "str": return node.v;
    case "mini": try { return Object.assign(mini(node.v, node.offset), { src: node.v }); } catch (e) { throw wrapMini(e); }
    case "neg": { const v = evalJs(node.e, env, ctx); if (typeof v === "number") return -v; return applyArith(v, "*", -1); }
    case "bin": {
      const l = evalJs(node.l, env, ctx), r = evalJs(node.r, env, ctx);
      if (typeof l === "number" && typeof r === "number") return node.op === "%" ? l % r : arith(node.op, l, r);
      return applyArith(l, node.op, r);
    }
    case "list": return node.items.map(i => evalJs(i, env, ctx));
    case "arrow": return fn("(x => ...)", 1, (arg) => evalJs(node.body, { ...env, [node.param]: arg }, ctx));
    case "id": {
      if (node.name in env) return env[node.name];
      if (node.name === "true" || node.name === "false") return node.name === "true";
      if (node.name === "null" || node.name === "undefined") return undefined;
      if (node.name in lib) {
        const v = lib[node.name];
        return typeof v === "function" ? fn(node.name, Math.max(1, v.length), (...a) => v(...a)) : v;
      }
      if (JS_METHODS[node.name]) return fn(node.name, 1, (p) => callMethod(p, node.name, [], ctx, node.pos));
      throw new CodeError(`\`${node.name}\` is not defined`, node.pos);
    }
    case "call": {
      const args = node.args.map(a => evalJs(a, env, ctx));
      if (node.name in env && isFn(env[node.name])) return args.reduce((f, a) => applyFn(f, a, ctx), env[node.name]);
      return callFunction(node.name, args, ctx, node.pos);
    }
    case "method": {
      const target = evalJs(node.target, env, ctx);
      const args = node.args.map(a => evalJs(a, env, ctx));
      return callMethod(target, node.name, args, ctx, node.pos);
    }
  }
  throw new CodeError(`cannot read ${node.k}`);
}
function wrapMini(e) { return e instanceof MiniError ? new CodeError(`mini-notation: ${e.message}`, e.pos) : e; }

const SIDE_EFFECTS = {
  setcpm: (args, ctx) => { ctx.bpm = numberOf(args[0], "setcpm", ctx) * 4; },
  setcps: (args, ctx) => { ctx.bpm = numberOf(args[0], "setcps", ctx) * 240; },
  setbpm: (args, ctx) => { ctx.bpm = numberOf(args[0], "setbpm", ctx); },
  samples: () => {}, hush: (args, ctx) => { ctx.hush = true; }, await: () => {}, initHydra: () => {}, useRNG: () => {},
  setVoicingRange: () => {}, soundAlias: () => {}, aliasBank: () => {}, loadOrc: () => {},
  // seqbaby: play the patterns in turn, each for its repeat count (the pattern bar's chain mode)
  chain: (args, ctx) => { ctx.mode = args.length && (args[0] === false || args[0] === 0) ? "repeat" : "chain"; },
  // seqbaby: each track plays its own timeline of blocks (`.blocks()` on a part; the pattern bar's arrange mode)
  arrangement: (args, ctx) => { ctx.mode = args.length && (args[0] === false || args[0] === 0) ? "repeat" : "arrange"; },
};

// `.blocks([[pattern, fromBar, bars], ...])`: a track's arrangement, with the
// pattern and the bar numbered from 1 as the pattern bar and the ruler number
// them. Read into arrangement.js's 0-based blocks; a bad entry is a warning
// and is left out, as a bad knob is.
function readBlocks(list, ctx, pos) {
  if (!Array.isArray(list)) throw new CodeError(".blocks() takes a list of [pattern, fromBar, bars]", pos);
  const out = [];
  list.forEach((e, i) => {
    const [p, from, bars] = Array.isArray(e) ? e.map(x => numberOf(x, "blocks", ctx)) : [];
    if (!(p >= 1 && p <= 32) || !(from >= 1) || !(bars >= 1)) { ctx.warn(`.blocks(): entry ${i + 1} is not [pattern 1..32, fromBar from 1, bars from 1]; left out`); return; }
    out.push({ slot: Math.round(p) - 1, start: Math.round(from) - 1, bars: Math.round(bars) });
  });
  return out;
}

// ---- the pattern bank -----------------------------------------------------------
// A seqbaby track has 32 pattern slots, and a song moves between them (the
// pattern bar, chain mode). In code, `pattern(n)` starts a SECTION: the lines
// after it write slot n, `.repeat(4)` is how many bars it plays in chain mode
// and `.meter("7/8")` its time signature. Code with no section writes the one
// slot the drawer is pinned to. Strudel's own `arrange([4, a], [8, b])` reads
// as consecutive slots in chain mode, each playing its cycles as bars.
const isSection = (v) => v && v.kind === "section";
const isArrange = (v) => v && v.kind === "arrange";
function section(n, ctx) {
  const k = Math.round(numberOf(n, "pattern", ctx));
  if (!(k >= 1 && k <= 32)) throw new CodeError(`pattern(${k}): patterns are numbered 1 to 32`);
  return { kind: "section", slot: k - 1, repeat: null, meter: null };
}
function sectionMethod(sec, name, args, ctx, pos) {
  if (name === "repeat" || name === "repeats") return { ...sec, repeat: Math.round(numberOf(args[0], "repeat", ctx)) };
  if (name === "meter") return { ...sec, meter: String(plainArg(args[0]) ?? "4/4") };
  throw new CodeError(`pattern(${sec.slot + 1}).${name}(): a section takes .repeat(bars) and .meter("7/8")`, pos);
}

function callFunction(name, args, ctx, pos) {
  if (SIDE_EFFECTS[name]) { SIDE_EFFECTS[name](args, ctx); return undefined; }
  const lib = ctx.lib;
  if (name === "stack" || name === "cat" || name === "seq" || name === "slowcat" || name === "fastcat" || name === "sequence") return lib[name](...args);
  if (name === "pattern") return section(args[0], ctx);
  if (name === "arrange") {
    return { kind: "arrange", entries: args.map(a => Array.isArray(a)
      ? [Math.max(1, Math.round(numberOf(a[0], "arrange cycles", ctx))), asPattern(a[1], ctx)]
      : [1, asPattern(a, ctx)]) };
  }
  if (["s", "sound", "note", "n", "chord"].includes(name)) return lib[name](args[0]);
  if (name in lib && typeof lib[name] === "function") {
    const f = lib[name];
    // curried-style calls: fast(2, pat) / rev(pat)
    try { return f(...args); } catch (e) { if (e instanceof CodeError) throw Object.assign(e, { pos: e.pos ?? pos }); throw e; }
  }
  // add(12), fast(2) ... with no pattern: a function for every / off / superimpose to apply
  if (JS_METHODS[name] || TRANSLATED.has(canon(name))) {
    if (args.length && isPat(args[args.length - 1]) && args.length > 1) return callMethod(args[args.length - 1], name, args.slice(0, -1), ctx, pos);
    return fn(name, 1, (p) => callMethod(p, name, args, ctx, pos));
  }
  ctx.warn(`\`${name}()\` is not supported here and was left out`);
  return args.find(isPat);
}

// Methods: name -> (self, args, ctx) => value
const JS_METHODS = {
  fast: (p, a, c) => c.lib.fast(a[0], p), slow: (p, a, c) => c.lib.slow(a[0], p), hurry: (p, a, c) => c.lib.fast(a[0], p),
  rev: (p, a, c) => c.lib.rev(p), ply: (p, a, c) => c.lib.ply(a[0], p),
  degrade: (p, a, c) => c.lib.degrade(p), degradeBy: (p, a, c) => c.lib.degradeBy(a[0], p),
  euclid: (p, a, c) => c.lib.euclid(a[0], a[1], p), euclidRot: (p, a, c) => c.lib.euclidRot(a[0], a[1], a[2], p),
  early: (p, a, c) => c.lib.early(a[0], p), late: (p, a, c) => c.lib.late(a[0], p),
  segment: (p, a, c) => c.lib.segment(a[0], p), seg: (p, a, c) => c.lib.segment(a[0], p),
  range: (p, a, c) => c.lib.range(a[0], a[1], p), rangex: (p, a, c) => c.lib.range(a[0], a[1], p),
  scale: (p, a, c) => scalePattern(asPattern(p, c), a[0], c),
  add: (p, a) => applyArith(p, "+", a[0]), sub: (p, a) => applyArith(p, "-", a[0]), mul: (p, a) => applyArith(p, "*", a[0]),
  transpose: (p, a) => applyArith(p, "+", a[0]), trans: (p, a) => applyArith(p, "+", a[0]),
  set: (p, a) => mergePatterns(p, a[0]),
  voicing: (p) => asPattern(p).withValue(v => ({ ...obj(v), voicing: true })),
  voicings: (p) => asPattern(p).withValue(v => ({ ...obj(v), voicing: true })),
  struct: (p, a, c) => {
    const st = asPattern(a[0], c).filter(h => h.value === "x" || h.value === "t" || h.value === "true" || h.value === 1 || h.value === "1");
    const src = asPattern(p, c);
    return st.withValue((_, h) => sampleAt(src, h.begin) ?? {});
  },
  mask: (p, a, c) => {
    const m = asPattern(a[0], c), src = asPattern(p, c);
    return src.filter(h => { const v = sampleAt(m, h.begin); return v != null && v !== "0" && v !== 0 && v !== "f" && v !== "false"; });
  },
  mute: (p) => asPattern(p).withValue(v => ({ ...obj(v), _muted: true })),
  hush: (p) => asPattern(p).withValue(v => ({ ...obj(v), _muted: true })),
  // things that make sense only live, in Strudel's own scheduler
  every: (p, a, c) => { c.warn("`every` is not supported here; the pattern plays unchanged"); return p; },
  firstOf: (p, a, c) => { c.warn("`firstOf` is not supported here; the pattern plays unchanged"); return p; },
  lastOf: (p, a, c) => { c.warn("`lastOf` is not supported here; the pattern plays unchanged"); return p; },
  sometimes: (p, a, c) => { c.warn("`sometimes` is not supported here; the pattern plays unchanged"); return p; },
  often: (p, a, c) => { c.warn("`often` is not supported here; the pattern plays unchanged"); return p; },
  rarely: (p, a, c) => { c.warn("`rarely` is not supported here; the pattern plays unchanged"); return p; },
  jux: (p, a, c) => { c.warn("`jux` needs a stereo field per note, which a seqbaby track does not have; left out"); return p; },
  off: (p, a, c) => {
    const t = numberOf(a[0], "off", c);
    const shifted = late(callWith(a[1], asPattern(p, c), c) ?? asPattern(p, c), t);
    return stack(asPattern(p, c), shifted);
  },
  superimpose: (p, a, c) => stack(asPattern(p, c), callWith(a[0], asPattern(p, c), c) ?? silence),
  layer: (p, a, c) => stack(a.map(f => callWith(f, asPattern(p, c), c) ?? silence)),
};

function callMethod(target, name, args, ctx, pos) {
  if (target === undefined) throw new CodeError(`.${name}() has nothing to act on`, pos);
  const key = canon(name);
  if (isSection(target)) return sectionMethod(target, name, args, ctx, pos);
  // a method on an arrangement acts on every one of its parts
  if (isArrange(target)) return { ...target, entries: target.entries.map(([c, p]) => [c, callMethod(p, name, args, ctx, pos)]) };
  // .lock(): this pattern keeps a sound of its own (p-lock)
  if (name === "lock") return asPattern(target).withValue(v => ({ ...obj(v), _lock: args[0] !== false }));
  // .blocks(): the track's arrangement, played in arrange mode (arrangement())
  if (name === "blocks") { const blocks = readBlocks(args[0], ctx, pos); return asPattern(target).withValue(v => ({ ...obj(v), _blocks: blocks })); }
  if (JS_METHODS[name]) return JS_METHODS[name](target, args, ctx);
  if (NATIVE_METHODS.includes(name)) return withNative(target, name, args, ctx);
  if (name === "p" && args.length === 1) {
    const label = String(plainArg(args[0]) ?? "").trim();
    return label ? asPattern(target).withValue(v => ({ ...obj(v), _label: label })) : target;
  }
  if (IGNORED_QUIETLY.has(name)) return target;
  // s / note / n with no args convert raw atoms: "c e g".note()
  if ((key === "s" || key === "note" || key === "n" || key === "chord") && !args.length) return control(key, target, ctx);
  if (key === "bank") return setControl(target, "bank", args[0]);
  if (isSig(target)) {
    if (name === "slow") return { ...target, speed: target.speed / numberOf(args[0], "slow", ctx) };
    if (name === "fast") return { ...target, speed: target.speed * numberOf(args[0], "fast", ctx) };
  }
  if (TRANSLATED.has(key) || NUMERIC_CONTROLS.has(key) || ["s", "note", "n"].includes(key)) {
    if (!TRANSLATED.has(key)) ctx.warnOnce(`.${name}()`, `\`${name}\` has no equivalent here and was left out`);
    return setControl(target, key, args.length ? args[0] : 1);
  }
  ctx.warnOnce(`.${name}()`, `\`.${name}()\` is not supported here and was left out`);
  return target;
}

// ---- reading a program ---------------------------------------------------------------

/**
 * Read code into its playing patterns. Returns
 * `{ bpm, hush, native, outputs: [{label, muted, pat, pos}], warnings }`.
 * Throws a CodeError (with `pos`, an offset into the code) on a syntax error.
 */
export function readCode(code) {
  const src = String(code ?? "");
  const warnings = [];
  const seen = new Set();
  const ctx = {
    bpm: null, hush: false, mode: null, sections: {},
    warn: (m) => { if (!seen.has(m)) { seen.add(m); warnings.push(m); } },
    warnOnce: (key, m) => { if (!seen.has(key)) { seen.add(key); warnings.push(m); } },
  };
  ctx.lib = library(ctx);
  const outputs = [];
  readStrudel(src, ctx, outputs);
  return { bpm: ctx.bpm, hush: ctx.hush, native: !!ctx.native, mode: ctx.mode, sections: ctx.sections, outputs, warnings };
}

function readStrudel(src, ctx, outputs) {
  const stmts = parseJs(src);
  const env = {};
  let lastBare = null, n = 0;
  let slot = null;                          // the section being written, or null: the pinned slot
  const arrange = (v, pos) => {
    // consecutive slots from the first, each its cycles as bars, in chain mode
    v.entries.forEach(([cycles, pat], k) => {
      if (k >= 32) return;
      if (cycles > 16) ctx.warn(`arrange: a pattern plays at most 16 bars in chain mode, so ${cycles} became 16`);
      ctx.sections[k] = { repeat: Math.min(16, cycles), meter: null };
      outputs.push({ label: null, index: n++, muted: false, pat, pos, slot: k });
    });
    ctx.mode = ctx.mode || "chain";
  };
  // `name: arrange([4, a], [4, silence], [8, b])` is ONE track's timeline: its
  // distinct parts take that track's slots from the first, each entry a block
  // of its cycles as bars, `silence` a gap. The portable export of an
  // arranged song writes this, one line per track.
  // `$: arrange(...)` is the bank form above, unless `.p("name")` names the
  // track (the portable export's spelling for a name that is not an identifier).
  const pLabelOf = (v) => {
    for (const [, pat] of v.entries) for (const h of pat.cycle(0)) { const l = h.value?._label; if (l) return l; }
    return null;
  };
  const arrangeTrack = (v, st) => {
    const bare = st.label.replace(/^_/, "");
    const name = bare === "$" ? pLabelOf(v) : bare;
    if (!name) { arrange(v, st.pos); return; }
    const muted = st.label.startsWith("_");
    const slots = new Map();          // pattern -> this track's slot
    const blocks = [];
    let bar = 0;
    for (const [cycles, pat] of v.entries) {
      const gap = pat === silence || ![...pat.cycle(0), ...pat.cycle(1)].length;
      if (!gap) {
        if (!slots.has(pat)) {
          if (slots.size >= 32) { ctx.warn(`${name}: arrange() has more than 32 different parts; the rest were left out`); bar += cycles; continue; }
          slots.set(pat, slots.size);
          outputs.push({ label: name, index: n++, muted, pat, pos: st.pos, slot: slots.get(pat), blocks });
        }
        blocks.push({ slot: slots.get(pat), start: bar, bars: cycles });
      }
      bar += cycles;
    }
    ctx.mode = ctx.mode || "arrange";
  };
  for (const st of stmts) {
    if (st.kind === "assign") { env[st.name] = evalJs(st.expr, env, ctx); continue; }
    const v = evalJs(st.expr, env, ctx);
    if (isSection(v)) { slot = v.slot; ctx.sections[slot] = { repeat: v.repeat, meter: v.meter }; continue; }
    if (isArrange(v)) { if (st.kind === "label") arrangeTrack(v, st); else arrange(v, st.pos); continue; }
    if (st.kind === "label") {
      const muted = st.label.startsWith("_");
      const name = st.label.replace(/^_/, "");
      if (!isPat(v)) { if (v !== undefined) ctx.warn(`${st.label}: is not a pattern`); continue; }
      outputs.push({ label: name === "$" ? null : name, index: n++, muted, pat: v, pos: st.pos, slot });
    } else if (isPat(v)) lastBare = { label: null, index: n, muted: false, pat: v, pos: st.pos, slot };
  }
  if (!outputs.length && lastBare) outputs.push(lastBare);
}

// ---- patterns -> tracks ---------------------------------------------------------------

/** What an event plays: its voice, its notes, how loud. */
function resolveHap(h) {
  const v = obj(h.value);
  const out = { begin: h.begin, end: h.end, locs: h.locs || [], v };
  let notes = [], chordType = "";
  if (v.chord != null) {
    const c = parseChord(v.chord);
    if (c) { notes = [c.root]; chordType = c.type; out.chordExact = c.exact; out.chordSym = v.chord; }
  }
  const pitch = v.note ?? v.n;
  if (pitch != null && !notes.length) {
    const m = v._abs ? Number(pitch) : noteNumber(pitch);
    if (m != null && Number.isFinite(m)) notes = [Math.round(m)];
  }
  if (v._raw != null && !notes.length && v.s == null) {
    const m = noteNumber(v._raw);
    if (m != null) notes = [m];
  }
  out.notes = notes;
  out.chordType = chordType;
  out.sound = v.s != null ? String(v.s) : (notes.length ? (v.fm != null ? "sine" : "triangle") : (v._raw != null ? String(v._raw) : null));
  return out;
}

const trackNameOf = (s) => String(s).replace(/[^\w#: -]/g, "").slice(0, 32) || "track";

/**
 * Turn read code into track blueprints: one per voice per output. Each has its
 * grid (`stepsPerCycle`, `cycles`), its steps, and the sound settings the code
 * gave it. Pure data; `writeTracks` puts them in a song.
 */
export function realize(read) {
  const warnings = [...read.warnings];
  const warn = (m) => { if (!warnings.includes(m)) warnings.push(m); };
  const parts = [];          // one per track per slot, before the grid is chosen
  const usedNames = new Map();  // slot -> names taken there (a name is a track in every slot)
  for (let out of read.outputs) {
    const slot = out.slot ?? null;
    if (!usedNames.has(slot)) usedNames.set(slot, new Set());
    const used = usedNames.get(slot);
    const haps = [];
    for (let c = 0; c < PROBE_CYCLES; c++) for (const h of out.pat.cycle(c)) haps.push(resolveHap(h));
    const sounding = haps.filter(h => h.sound != null && !h.v._muted);
    const groups = new Map();
    for (const h of sounding) {
      const voice = voiceFor(h.sound, { bank: h.v.bank, notes: h.notes, fm: h.v.fm != null });
      const key = `${voice.engine}|${voice.sample || ""}|${voice.preset || ""}`;
      if (!groups.has(key)) groups.set(key, { voice, sounds: new Set(), haps: [] });
      const g = groups.get(key);
      g.sounds.add(h.sound.replace(/:\d+$/, ""));
      g.haps.push(h);
    }
    for (const g of groups.values()) {
      if (!g.voice.exact) warn(`"${[...g.sounds][0]}" has no match here; it plays on ${staticEngineByKey(g.voice.engine)?.label || g.voice.engine}`);
    }
    const muted = out.muted || (sounding.length && sounding.every(h => h.v._muted));
    // .p("name") names the statement, as Strudel's .p does
    const pLabel = sounding.find(h => h.v._label)?.v._label;
    if (pLabel && !out.label) out = { ...out, label: pLabel };
    if (!groups.size) {
      if (out.label) parts.push({ name: uniqueName(out.label, used), slot, label: out.label, empty: true, muted: true });
      continue;
    }
    const many = groups.size > 1;
    for (const g of groups.values()) {
      const soundName = [...g.sounds].join("+");
      const base = out.label ? (many ? `${out.label} ${soundName}` : out.label) : soundName;
      let nat = g.haps.reduce((acc, h) => mergeNative(acc, h.v._native), null) || {};
      const isNative = !!g.voice.native || Object.keys(nat).length > 0;
      // A sound that names an instrument of an engine's (a trumpet, on the
      // breath) loads it, unless the code names a preset itself.
      if (g.voice.preset && !nat.preset) nat = { ...nat, preset: { name: g.voice.preset } };
      parts.push({ g, name: uniqueName(trackNameOf(base), used), slot, label: out.label, muted, engine: g.voice.engine, sample: g.voice.sample, drum: g.voice.drum,
        native: nat, lock: g.haps.some(h => h.v._lock), isNative,
        blocks: out.blocks ?? g.haps.find(h => h.v._blocks)?.v._blocks ?? null });
    }
  }
  // A track has one speed across all its patterns, so the grid is chosen once
  // per NAME, from every slot the track plays in; each pattern keeps its own
  // length (the cycles it takes to repeat).
  const grids = new Map();
  for (const name of new Set(parts.filter(p => !p.empty).map(p => p.name))) {
    const mine = parts.filter(p => p.name === name && !p.empty);
    const { speed, cycles } = chooseGrid(mine.map(p => p.g), warn);
    mine.forEach((p, k) => grids.set(p, { speed, cycles: cycles[k] }));
  }
  const tracks = parts.map((p) => { const { g, ...rest } = p; return p.empty ? rest : { ...rest, ...blueprint(g, grids.get(p), warn) }; });
  const sectioned = Object.keys(read.sections || {}).length > 0;
  return { bpm: read.bpm, tracks, warnings, hush: read.hush, native: !!read.native || tracks.some(t => t.isNative),
    mode: read.mode || (sectioned ? "repeat" : null), sections: read.sections || {} };
}
function uniqueName(name, used) {
  let n = name, i = 2;
  while (used.has(n)) n = `${name} ${i++}`;
  used.add(n);
  return n;
}

const sig = (list, c) => list.filter(h => h.begin >= c - 1e-9 && h.begin < c + 1 - 1e-9)
  .map(h => `${(h.begin - c).toFixed(5)}|${(h.end - h.begin).toFixed(5)}|${h.notes.join(",")}|${h.chordType}|${JSON.stringify(stripPrivate(h.v))}`)
  .sort().join(";");
function stripPrivate(v) { const o = {}; for (const [k, x] of Object.entries(v)) if (!k.startsWith("_")) o[k] = x; return o; }

/** How many cycles until the group repeats (1..16), or null if it never does in the probe. */
function periodOf(haps) {
  const sigs = Array.from({ length: PROBE_CYCLES }, (_, c) => sig(haps, c));
  for (let n = 1; n <= MAX_PERIOD; n++) {
    let ok = true;
    for (let c = n; c < PROBE_CYCLES && ok; c++) if (sigs[c] !== sigs[c % n]) ok = false;
    if (ok) return n;
  }
  return null;
}

const SPEEDS = [1, 2, 4, 8];
/**
 * The grid for a track: how many steps a cycle (16 x speed), and how many
 * cycles each of its patterns holds. Speed is the track's, so it is one for
 * every pattern: 16 a cycle, doubled until no two onsets share a step in any
 * of them, halved only when a pattern would not fit 64 steps otherwise.
 * Length is the pattern's own: as many cycles as that pattern takes to repeat.
 * @returns {{ speed: number, cycles: number[] }} cycles in the order of `gs`
 */
function chooseGrid(gs, warn) {
  const cycles = gs.map(g => {
    let n = periodOf(g.haps);
    if (n == null) { n = 4; warn(`a pattern on ${[...g.sounds].join("+")} never repeats (randomness?); seqbaby writes its first 4 cycles and loops them`); }
    return n;
  });
  const longest = Math.max(...cycles);
  const onsetsOf = (g, n) => [...new Set(g.haps.filter(h => h.begin < n - 1e-9).map(h => h.begin.toFixed(6)))].map(Number);
  let speed = null;
  for (const r of SPEEDS) {
    const S = STEPS_PER_BAR * r;
    if (S * longest > MAX_STEPS) break;
    if (gs.every((g, k) => { const o = onsetsOf(g, cycles[k]); return new Set(o.map(t => Math.round(t * S))).size === o.length; })) { speed = r; break; }
  }
  if (speed == null) {
    // too dense or too long: take the finest grid the longest pattern fits
    const fits = [8, 4, 2, 1, 0.5, 0.25].filter(r => STEPS_PER_BAR * r * longest <= MAX_STEPS);
    speed = fits.length ? fits[0] : 0.25;
    if (!fits.length) {
      const maxCycles = Math.floor(MAX_STEPS / (STEPS_PER_BAR * 0.25));
      gs.forEach((g, k) => {
        if (cycles[k] <= maxCycles) return;
        warn(`a pattern on ${[...g.sounds].join("+")} repeats every ${cycles[k]} cycles; a track holds ${maxCycles}, so the rest is cut`);
        cycles[k] = maxCycles;
      });
    }
  }
  return { speed, cycles };
}
function blueprint(g, { cycles, speed }, warn) {
  const S = STEPS_PER_BAR * speed;
  const length = Math.round(S * cycles);
  const pat = emptyPatternBlob(length);
  const stepLocs = Array.from({ length }, () => []);
  const haps = g.haps.filter(h => h.begin < cycles - 1e-9).sort((a, b) => a.begin - b.begin);
  let dropped = 0;
  const firstAt = new Map();
  // gain: one value everywhere -> the track fader; varying -> step velocities
  const gains = haps.map(h => Number(h.v.gain ?? 1) * Number(h.v.postgain ?? 1));
  const constantGain = gains.every(x => Math.abs(x - gains[0]) < 1e-6) ? gains[0] : null;
  for (const h of haps) {
    const pos = h.begin * S;
    const i = Math.round(pos) % length;
    const prior = firstAt.get(i);
    if (prior != null && Math.abs(prior.begin - h.begin) > 1e-6) { dropped++; continue; }
    const legato = Number(h.v.legato ?? h.v.clip ?? 1);
    // a drum is a hit: its length on the grid is one step whatever the event's span
    const len = g.voice.drum ? 1 : Math.max(1, Math.min(length, Math.round((h.end - h.begin) * S * (Number.isFinite(legato) ? legato : 1))));
    const vel = clamp(0.8 * Number(h.v.velocity ?? 1) * (constantGain == null ? Number(h.v.gain ?? 1) * Number(h.v.postgain ?? 1) : 1), 0.05, 1);
    stepLocs[i].push(...(h.locs || []));
    if (prior == null) {
      firstAt.set(i, h);
      pat.steps[i] = 1;
      pat.lengths[i] = len;
      pat.velocities[i] = round3(vel);
      pat.offsets[i] = round3(clamp(pos - Math.round(pos), -0.5, 0.5));
      if (h.notes.length) {
        pat.notes[i] = h.notes[0];
        if (h.chordType) pat.chords[i] = h.chordType;
        if (h.notes.length > 1) { pat.extraNotes[i] = h.notes.slice(1); pat.extraLengths[i] = h.notes.slice(1).map(() => len); }
      }
    } else if (h.notes.length) {
      // same onset, another note: a chord
      const extra = pat.extraNotes[i] || [];
      const lens = pat.extraLengths[i] || [];
      for (const n of h.notes) if (n !== pat.notes[i] && !extra.includes(n)) { extra.push(n); lens.push(len); }
      pat.extraNotes[i] = extra.length ? extra : null;
      pat.extraLengths[i] = extra.length ? lens : null;
      if (pat.notes[i] == null) pat.notes[i] = h.notes[0];
    }
  }
  if (dropped) warn(`${dropped} note${dropped > 1 ? "s" : ""} on ${[...g.sounds].join("+")} fell on a step another note already starts on, and ${dropped > 1 ? "were" : "was"} dropped`);
  if (haps.some(h => h.chordType && !h.chordExact)) warn(`some chord symbols were played as the nearest chord seqbaby has (${Object.keys(CHORD_TYPES).filter(Boolean).join(", ")})`);
  if (g.voice.drum) for (let i = 0; i < length; i++) if (pat.steps[i] && pat.notes[i] != null && !g.haps.some(h => h.v.note != null)) pat.notes[i] = null;

  // sound: constants set the knob, per-event changes become a lane, signals an LFO
  const sound = soundSettings(haps, S, length, warn, constantGain);
  return { stepsPerCycle: S, speed, cycles, length, pattern: pat, stepLocs, ...sound };
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : lo));
const round3 = (x) => Math.round(x * 1000) / 1000;

const hzToKnob = (hz) => clamp(CURVED_LFO_CURVES.cutoff.from(Number(hz)), 0, 1);
const knobToHz = (u) => Math.round(CURVED_LFO_CURVES.cutoff.to(u));
const CRUSH_RATE = { from: (hz) => clamp(Math.log(hz / 250) / Math.log(48000 / 250), 0, 1) };

/** Each control, as seqbaby: where it goes and how its units map. */
function controlTargets() {
  return {
    lpf: { lane: "cutoff", lfo: "cutoff", knob: hzToKnob },
    hpf: { lane: "cutoff", lfo: "cutoff", knob: hzToKnob },
    bpf: { lane: "cutoff", lfo: "cutoff", knob: hzToKnob },
    lpq: { lane: "reson", lfo: "reson", knob: (q) => clamp(Number(q) / 20, 0, 1) },
    room: { lane: "fx.reverb", lfo: "verb", knob: (x) => clamp(Number(x), 0, 1) },
    delay: { lane: "fx.delay", lfo: "delay", knob: (x) => clamp(Number(x), 0, 1) },
    shape: { lane: "fx.shaper", lfo: "shaper", knob: (x) => clamp(Number(x), 0, 1) },
    distort: { lane: "fx.fuzz", lfo: "fuzz", knob: (x) => clamp(Number(x) / 2, 0, 1) },
    gain: { lane: "vol", lfo: "vol", knob: (x) => clamp(0.8 * Number(x), 0, 1) },
    pan: { lane: "fx.pan", lfo: "pan", knob: (x) => clamp(Number(x), 0, 1) },
  };
}

function soundSettings(haps, S, length, warn, constantGain) {
  const targets = controlTargets();
  const values = {};
  const mods = {};
  for (const h of haps) {
    for (const [k, x] of Object.entries(h.v)) {
      if (k.startsWith("_")) continue;
      (values[k] ||= []).push({ t: h.begin, x });
    }
    for (const [k, s] of Object.entries(h.v._mods || {})) mods[k] = s;
  }
  const constant = (k) => {
    const list = values[k];
    if (!list?.length) return undefined;
    return list.every(e => e.x === list[0].x) ? list[0].x : undefined;
  };
  const varies = (k) => values[k]?.length && constant(k) === undefined;
  const filter = {}, fx = {}, params = {}, lanes = {}, lfos = [];
  // the filter's shape: the first of lpf / hpf / bpf the code used
  const fType = values.lpf ? "lpf" : values.hpf ? "hpf" : values.bpf ? "bpf" : mods.lpf ? "lpf" : mods.hpf ? "hpf" : mods.bpf ? "bpf" : null;
  if (fType) {
    filter.type = { lpf: "lowpass", hpf: "highpass", bpf: "bandpass" }[fType];
    if ([values.lpf, values.hpf, values.bpf].filter(Boolean).length > 1) warn("a track here has one filter; the first of lpf / hpf / bpf was used");
  }
  const laneOf = (k) => {
    const tgt = targets[k];
    const list = values[k].slice().sort((a, b) => a.t - b.t);
    const out = [];
    let j = 0, cur = list[0].x;
    for (let i = 0; i < length; i++) {
      const t = i / S;
      while (j < list.length && list[j].t <= t + 1e-9) cur = list[j++].x;
      out.push(round3(tgt.knob(cur)));
    }
    return out;
  };
  for (const k of ["lpf", "hpf", "bpf", "lpq", "room", "delay", "shape", "distort", "pan"]) {
    if (k === "lpf" || k === "hpf" || k === "bpf") { if (k !== fType) continue; }
    if (!values[k]) continue;
    const c = constant(k);
    if (c !== undefined) applyConst(k, c);
    else { lanes[targets[k].lane] = laneOf(k); applyConst(k, values[k][0].x); }
  }
  function applyConst(k, x) {
    const n = Number(x);
    if (!Number.isFinite(n)) return;
    switch (k) {
      case "lpf": case "hpf": case "bpf": filter.cutoff = round3(hzToKnob(n)); break;
      case "lpq": filter.reson = round3(targets.lpq.knob(n)); break;
      case "room": fx.reverb = { ...(fx.reverb || {}), wet: round3(clamp(n, 0, 1)) }; break;
      case "delay": fx.delay = { ...(fx.delay || {}), wet: round3(clamp(n, 0, 1)) }; break;
      case "pan": fx.pan = { pos: round3(clamp(n, 0, 1)) }; break;
      case "shape": fx.shaper = { wet: 1, amount: round3(clamp(n, 0, 1)), mode: "saturate" }; break;
      case "distort": fx.fuzz = { amount: round3(clamp(n / 2, 0, 1)), drive: round3(clamp(0.4 + n * 0.1, 0, 1)) }; break;
    }
  }
  const one = (k) => { const c = constant(k); if (varies(k)) warn(`\`${k}\` changes per note; seqbaby takes the first value`); return c !== undefined ? c : values[k]?.[0]?.x; };
  if (values.size) {
    const n = Number(one("size"));
    if (Number.isFinite(n)) fx.reverb = { ...(fx.reverb || {}), decay: round3(clamp(n, 0.2, 8)) };
  }
  if (values.delaytime) { const n = Number(one("delaytime")); if (Number.isFinite(n)) fx.delay = { ...(fx.delay || {}), time: round3(clamp(n, 0.05, 1)) }; }
  if (values.delayfeedback) { const n = Number(one("delayfeedback")); if (Number.isFinite(n)) fx.delay = { ...(fx.delay || {}), fbk: round3(clamp(n, 0, 0.95)) }; }
  if (values.crush) { const n = Number(one("crush")); if (Number.isFinite(n)) fx.crush = { ...(fx.crush || {}), wet: 1, bits: round3(clamp(n, 1, 16)) }; }
  if (values.coarse) { const n = Number(one("coarse")); if (Number.isFinite(n) && n > 1) fx.crush = { ...(fx.crush || {}), wet: 1, rate: round3(CRUSH_RATE.from(48000 / n)) }; }
  if (values.phaser) { const n = Number(one("phaser")); if (Number.isFinite(n)) fx.phaser = { wet: 0.5, rate: round3(clamp(n / 10, 0, 1)) }; }
  if (values.lpenv) { const n = Number(one("lpenv")); if (Number.isFinite(n)) filter.env = round3(clamp(Math.abs(n) / 8, 0, 1)); }
  if (constantGain != null && Math.abs(constantGain - 1) > 1e-6) params.vol = round3(clamp(0.8 * constantGain, 0, 1));
  // signals -> LFOs, the slider parked at the middle of the range
  for (const [k0, s] of Object.entries(mods)) {
    const k = canon(k0);
    const tgt = targets[k];
    if (!tgt) { warn(`a signal on \`${k0}\` has no equivalent here and was left out`); continue; }
    const lo = tgt.knob(s.lo), hi = tgt.knob(s.hi);
    const base = (lo + hi) / 2;
    const shape = { sine: "sine", cosine: "sine", tri: "triangle", triangle: "triangle", saw: "sawtooth", sawtooth: "sawtooth", isaw: "sawtooth", square: "square", rand: "randsq", perlin: "randsq" }[s.shape] || "sine";
    lfos.push({
      target: tgt.lfo, shape, amount: round3(Math.min(1, Math.abs(hi - lo))), length: clamp(4 / s.speed, 0.0625, 64),
      phase: s.shape === "cosine" ? 0.25 : undefined, base: round3(base), knob: k,
    });
    if (k === "lpf" || k === "hpf" || k === "bpf") { filter.cutoff = round3(base); filter.type ||= { lpf: "lowpass", hpf: "highpass", bpf: "bandpass" }[k]; }
    else if (k === "lpq") filter.reson = round3(base);
    else if (k === "room") fx.reverb = { ...(fx.reverb || {}), wet: round3(base) };
    else if (k === "delay") fx.delay = { ...(fx.delay || {}), wet: round3(base) };
    else if (k === "shape") fx.shaper = { wet: 1, amount: round3(base), mode: "saturate" };
    else if (k === "distort") fx.fuzz = { amount: round3(base) };
    else if (k === "gain") params.vol = round3(base);
    else if (k === "pan") fx.pan = { pos: round3(base) };
    if (lanes[tgt.lane]) delete lanes[tgt.lane];
  }
  return { filter, fx, params, lanes, lfos };
}

// ---- writing into a song -----------------------------------------------------------

/**
 * Put the tracks read from code into `song` (a songBuilder song -- a studio
 * session through `fromBlob` works). A track is found by NAME: the one of that
 * name is rewritten, a new name is a new track, and a name the code made LAST
 * time and no longer mentions (`previous`) is removed. Tracks the code never
 * made are left alone.
 *
 * Patterns: a part of the code with no `pattern(n)` above it writes slot
 * `pattern` (the drawer's pin; the song's active pattern by default). With
 * sections, each writes its own slot, and a track the code owns but leaves out
 * of a section -- or out of a slot the last run wrote (`slots`) -- has that
 * slot cleared. Slots the code never mentions are left alone.
 *
 * Sound: the parts without `.lock()` share the track's sound (they are one
 * sound in the studio too), and a part with `.lock()` gives its pattern a
 * sound of its own, built from the defaults up. A setting the code does not
 * mention stays where it is, unless the LAST run set it (`touched`), in which
 * case deleting it from the code puts it back to its default.
 * @returns {{ names: string[], made: string[], changed: string[], removed: string[], warnings: string[], bpm: number|null, touched: Record<string, string[]>, slots: number[] }}
 */
export function writeTracks(song, realized, { previous = [], pattern, touched: prevTouched = {}, slots: prevSlots = [] } = {}) {
  const pin = pattern ?? song.activePattern ?? 0;
  const warnings = [...realized.warnings];
  if (realized.bpm != null) setTempo(song, { bpm: clamp(realized.bpm, 20, 300) });
  // the arrangement, when the code has one
  const sections = realized.sections || {};
  if (realized.mode) song.patternMode = realized.mode;
  for (const [k, meta] of Object.entries(sections)) {
    const slot = Number(k);
    // with no .repeat, a section plays as many bars as its longest part takes
    const longest = Math.max(1, ...realized.tracks.filter(b => !b.empty && b.slot === slot).map(b => Math.ceil(b.cycles - 1e-9)));
    song.patternRepeats[slot] = clamp(Math.round(meta.repeat ?? longest), 1, 16);
    try { setMeter(song, slot, meta.meter || "4/4"); } catch (e) { warnings.push(`pattern(${slot + 1}): ${e.message}`); }
  }
  const slotOf = (bp) => bp.slot ?? pin;
  const slotsNow = [...new Set(realized.tracks.map(slotOf))].sort((x, y) => x - y);
  const made = [], changed = [], names = [];
  const touched = {};
  const sources = [];
  const byName = new Map();
  for (const bp of realized.tracks) { if (!byName.has(bp.name)) byName.set(bp.name, []); byName.get(bp.name).push(bp); }
  for (const [name, bps] of byName) {
    names.push(name);
    let i = song.tracks.findIndex(t => t.name === name);
    const parts = bps.filter(b => !b.empty);
    if (!parts.length) { if (i >= 0) { song.tracks[i].muted = true; changed.push(name); } continue; }
    const first = parts[0];
    const say = (e) => warnings.push(`${name}: ${e.message ?? e}`);
    const tryDo = (f) => { try { f(); } catch (e) { say(e); } };
    if (parts.some(b => b.engine !== first.engine || b.sample !== first.sample)) say(`plays different instruments in different patterns; a track has one, so it is ${staticEngineByKey(first.engine)?.label || first.engine} throughout`);
    const sameVoice = i >= 0 && song.tracks[i].engineKey === first.engine
      && (first.engine !== "sampler" || song.tracks[i].sampleSource?.id === first.sample);
    if (i < 0 || !sameVoice) {
      const added = addTrack(song, { engine: first.engine, name, length: first.length, sample: first.sample, drumKit: first.drum });
      if (i >= 0) {
        // same name, another instrument: replace it in place, keeping its routing and its other patterns
        const fresh = song.tracks.pop();
        const old = song.tracks[i];
        fresh.outIndex = old.outIndex ?? -1;
        fresh.compSourceIndex = old.compSourceIndex ?? -1;
        if (old.vocSourceIndex >= 0) { fresh.vocSourceIndex = old.vocSourceIndex; if (old.vocHide) fresh.vocHide = true; }
        if (old.follow) fresh.follow = old.follow;
        fresh.patterns = old.patterns || [];
        song.tracks[i] = fresh;
        changed.push(name);
      } else { i = added.index; made.push(name); }
    } else changed.push(name);
    const t = song.tracks[i];
    if (t.euclid?.on) t.euclid.on = false;
    if (t.chance?.on) t.chance.on = false;
    if (t.weave?.on) t.weave.on = false;
    // Start from the track's SHARED sound. With the active pattern locked, the
    // track-level fields of a saved session are that pattern's sound instead.
    const act = song.activePattern ?? 0;
    if (t.patterns?.[act]?.soundLocked && t.baseSound) restoreSound(t, t.baseSound);
    setTrack(song, i, { speed: first.speed, mute: parts.every(b => b.muted) });
    // the arrangement: what .blocks() says, or none in arrange mode, where a
    // track with no blocks plays nothing (a run outside arrange mode that names
    // no blocks leaves the track's arrangement alone, as it leaves a knob)
    const blocks = parts.find(b => b.blocks)?.blocks;
    if (blocks || realized.mode === "arrange") tryDo(() => setBlocks(song, i, blocks || []));
    // the patterns: written where the code has a part, cleared where it owns the slot and has none
    for (const slot of new Set([...slotsNow, ...prevSlots])) {
      const bp = parts.find(b => slotOf(b) === slot);
      const old = t.patterns[slot];
      if (!bp && !old) continue;
      const p = bp ? bp.pattern : emptyPatternBlob(t.length);
      p.soundLocked = bp ? !!bp.lock : !!old?.soundLocked;
      p.sound = old?.sound ?? null;
      t.patterns[slot] = p;
    }
    // the shared sound, from every part without .lock()
    const shared = parts.filter(b => !b.lock);
    const set = new Set();
    if (shared.length) {
      const snd = mergeSound(shared, say);
      applySound(song, i, snd, set, sources, say);
      for (const path of prevTouched[name] || []) if (!set.has(path)) resetSetting(song, i, path, set);
      touched[name] = [...set];
    } else touched[name] = prevTouched[name] || [];
    // lanes belong to the pattern
    for (const bp of parts) {
      const slot = slotOf(bp);
      for (const [target, vals] of Object.entries(bp.lanes)) tryDo(() => setAutomation(song, i, { pattern: slot, target, values: vals }));
      for (const [target, vpat] of Object.entries(bp.native?.aut || {})) tryDo(() => setAutomation(song, i, { pattern: slot, target, values: laneValues(vpat, bp.length, bp.stepsPerCycle) }));
    }
    // a locked pattern's own sound, built from the defaults up on a scratch track
    for (const bp of parts.filter(b => b.lock)) {
      const slot = slotOf(bp);
      if (bp.native?.comp?.source != null) say(`pattern ${slot + 1}: a sidechain is the track's, not a pattern's; .comp("source") there was left out`);
      t.patterns[slot].sound = lockedSound(first, soundOf(bp), (e) => say(`pattern ${slot + 1}: ${e.message ?? e}`));
      t.patterns[slot].soundLocked = true;
    }
    t.baseSound = fullSound(t);
    // each pattern is as long as its part; t.length is the active pattern's, as the studio keeps it
    t.length = patternOf(t, act).steps.length;
  }
  const removed = [];
  for (const name of previous) {
    if (names.includes(name)) continue;
    const i = song.tracks.findIndex(t => t.name === name);
    if (i >= 0) { removeTrack(song, i); removed.push(name); }
  }
  // a sidechain names a track, which may have been made a moment ago
  for (const [name, src] of sources) {
    const i = song.tracks.findIndex(t => t.name === name);
    const j = src === "self" ? -1 : song.tracks.findIndex(t => t.name === src);
    if (i < 0) continue;
    if (j < 0 && src !== "self") { warnings.push(`${name}: .comp("source", "${src}") names no track`); continue; }
    try { setComp(song, i, { source: j < 0 ? "self" : j, enabled: true }); } catch (e) { warnings.push(`${name}: ${e.message}`); }
  }
  return { names, made, changed, removed, warnings, bpm: realized.bpm, touched, slots: slotsNow };
}

/** The sound-shaping half of a part: what applySound writes. */
function soundOf(bp) {
  const { aut, ...native } = bp.native || {};
  return { filter: bp.filter || {}, fx: bp.fx || {}, params: bp.params || {}, lfos: bp.lfos || [], native };
}
/** Several parts' sounds as one; a setting two of them disagree on is said. */
function mergeSound(bps, say) {
  const out = { filter: {}, fx: {}, params: {}, lfos: [], native: {} };
  let clash = false;
  const put = (obj, k, v) => { if (k in obj && JSON.stringify(obj[k]) !== JSON.stringify(v)) clash = true; obj[k] = v; };
  for (const bp of bps) {
    const s = soundOf(bp);
    for (const [k, v] of Object.entries(s.filter)) put(out.filter, k, v);
    for (const [st, cfg] of Object.entries(s.fx)) { out.fx[st] ||= {}; for (const [k, v] of Object.entries(cfg)) put(out.fx[st], k, v); }
    for (const [k, v] of Object.entries(s.params)) put(out.params, k, v);
    for (const l of s.lfos) { const j = out.lfos.findIndex(x => x.target === l.target); if (j >= 0) { if (JSON.stringify(out.lfos[j]) !== JSON.stringify(l)) clash = true; out.lfos[j] = l; } else out.lfos.push(l); }
    for (const [kind, m] of Object.entries(s.native)) { out.native[kind] ||= {}; for (const [k, v] of Object.entries(m)) put(out.native[kind], k, v); }
  }
  if (clash) say("its sound differs between patterns, but patterns share one sound unless one has .lock(); the later pattern's settings won");
  return out;
}
/** Write a sound onto track i: preset, filter, fx, eq, comp, knobs, LFOs. `set` collects what was written. */
function applySound(song, i, snd, set, sources, say) {
  const t = song.tracks[i];
  const tryDo = (f) => { try { f(); } catch (e) { say(e); } };
  const N = snd.native || {};
  // a preset first: it is a whole panel, and everything after it adjusts it
  if (N.preset?.name) tryDo(() => { applyPreset(song, i, N.preset.name); for (const k of Object.keys(t.params)) set.add(`params.${k}`); });
  const filter = { ...snd.filter, ...(N.filter || {}) };
  for (const [k, v] of Object.entries(filter)) tryDo(() => { setFilter(song, i, { [k]: v }); set.add(`filter.${k}`); });
  const fx = JSON.parse(JSON.stringify(snd.fx));
  for (const [path, v] of Object.entries(N.fx || {})) {
    const [stage, key] = path.split(".");
    if (!stage || !key) { say(`.fx("${path}") names a stage and a control, like "chorus.wet"`); continue; }
    (fx[stage] ||= {})[key] = v;
  }
  for (const [stage, cfg] of Object.entries(fx)) tryDo(() => { setFx(song, i, stage, cfg); for (const k of Object.keys(cfg)) set.add(`fx.${stage}.${k}`); });
  // the chain after the stages, since it can name a copy only once it exists
  if (N.fxchain?.order != null) tryDo(() => { setFxChain(song, i, String(N.fxchain.order)); set.add("fxchain"); });
  for (const [k, v] of Object.entries(N.eq || {})) tryDo(() => { setEq(song, i, { [k]: v }); set.add(`eq.${k}`); });
  for (const [k, v] of Object.entries(N.comp || {})) {
    if (k === "source") { sources?.push([t.name, String(v)]); set.add("comp.source"); continue; }
    tryDo(() => { setComp(song, i, { [k]: k === "enabled" ? !!v && v !== 0 : v }); set.add(`comp.${k}`); });
  }
  for (const [k, v] of Object.entries({ ...snd.params, ...(N.knob || {}) })) tryDo(() => {
    const r = setParams(song, i, { [k]: v });
    r.warnings.forEach(say);
    set.add(`params.${k}`);
  });
  for (const k of Object.keys(t.lfoConfig || {})) if (t.lfoConfig[k]?.fromCode) delete t.lfoConfig[k];
  const lfos = [...snd.lfos.map(l => ({ ...l, bipolar: true })), ...Object.entries(N.lfo || {}).map(([target, l]) => nativeLfo(target, l))];
  for (const l of lfos) tryDo(() => { addLfo(song, i, l); t.lfoConfig[l.target].fromCode = true; });
}
/** A whole sound, every field present, as patternSound.js stores one. */
function fullSound(t) {
  const DFX = defaultFxConfig();
  const fxConfig = {};
  for (const [st, d] of Object.entries(DFX)) fxConfig[st] = { ...d, ...(t.fxConfig?.[st] || {}) };
  for (const id of fxInstanceIds(t.fxConfig)) fxConfig[id] = { ...DFX[fxStageOf(id)], ...t.fxConfig[id] };
  if (Array.isArray(t.fxConfig?.order)) fxConfig.order = [...t.fxConfig.order];
  const lfoConfig = {};
  for (const [k, c] of Object.entries(t.lfoConfig || {})) if (c?.enabled) lfoConfig[k] = JSON.parse(JSON.stringify(c));
  return {
    params: { ...defaultTrackParams(), ...(t.params || {}) },
    filter: { ...defaultFilter(), ...(t.filter || {}) },
    eq: { ...defaultEq(), ...(t.eq || {}) },
    comp: { ...defaultCompConfig(), ...(t.comp || {}) },
    fxConfig, lfoConfig,
  };
}
/** Put a stored sound back onto a songBuilder track's fields. */
function restoreSound(t, snd) {
  t.params = { ...(snd.params || {}) };
  t.filter = { ...(snd.filter || {}) };
  t.eq = { ...(snd.eq || {}) };
  t.comp = { ...(snd.comp || {}) };
  t.fxConfig = JSON.parse(JSON.stringify(snd.fxConfig || {}));
  t.lfoConfig = JSON.parse(JSON.stringify(snd.lfoConfig || {}));
}
/** A locked pattern's sound: the defaults, then what its part says. */
function lockedSound(first, snd, say) {
  const scratch = newSong();
  addTrack(scratch, { engine: first.engine, name: "scratch", length: first.length, sample: first.sample, drumKit: first.drum });
  applySound(scratch, 0, snd, new Set(), null, say);
  return fullSound(scratch.tracks[0]);
}

/** `.lfo(target, shape, amount, length, phase, bipolar, retrig)` as addLfo's options. */
function nativeLfo(target, l) {
  const out = { target, amount: Number(l.amount), phase: l.phase != null ? Number(l.phase) : undefined, bipolar: l.bipolar == null ? undefined : !!l.bipolar && l.bipolar !== 0, retrig: !!l.retrig };
  const eu = /^euclid\((\d+),\s*(\d+)(?:,\s*(\d+))?(?:,\s*([\d.]+))?\)$/.exec(String(l.shape));
  if (eu) { out.shape = "euclid"; out.euclid = { pulses: +eu[1], steps: +eu[2], rotate: +(eu[3] || 0), decay: eu[4] != null ? +eu[4] : undefined }; }
  else out.shape = { tri: "triangle", saw: "sawtooth", rand: "randsq", "rnd": "randsq" }[l.shape] || l.shape;
  const len = String(l.length).trim();
  if (/hz$/i.test(len)) { out.rate = parseFloat(len); out.sync = false; }
  else out.length = Number.isFinite(Number(len)) ? Number(len) : len;
  return out;
}
/** An `.aut()` pattern read at every step: the value sounding there, held between. */
function laneValues(pat, length, S) {
  const out = [];
  let prev = 0.5;
  for (let i = 0; i < length; i++) {
    const x = sampleAt(pat, i / S + 1e-7);
    const n = Number(x && typeof x === "object" ? x._raw : x);
    if (Number.isFinite(n)) prev = clamp(n, 0, 1);
    out.push(round3(prev));
  }
  return out;
}
/** Put one setting the code no longer mentions back to its default. */
function resetSetting(song, i, path, current = new Set()) {
  const t = song.tracks[i];
  const [kind, a, b] = path.split(".");
  if (kind === "params") { const d = defaultTrackParams(); if (a in d) t.params[a] = d[a]; else delete t.params[a]; }
  else if (kind === "filter") t.filter[a] = defaultFilter()[a];
  else if (kind === "eq") { if (EQ_SHAPE_KEYS.includes(a)) delete t.eq[a]; else t.eq[a] = 0; }
  else if (kind === "comp") { if (a === "source") t.compSourceIndex = -1; else t.comp[a] = defaultCompConfig()[a]; }
  else if (kind === "fx") {
    // A copy the code no longer mentions at all goes, as a deleted line's
    // track does; one it still names has the dropped control put back.
    if (isFxInstanceId(a)) {
      if (!t.fxConfig[a]) return;
      if (![...current].some(p => p.startsWith(`fx.${a}.`))) { setFx(song, i, a, null); return; }
      const d = defaultFxConfig()[fxStageOf(a)];
      if (d) t.fxConfig[a] = { ...d, ...t.fxConfig[a], [b]: d[b] };
      return;
    }
    const d = defaultFxConfig()[a]; if (d) t.fxConfig[a] = { ...d, ...(t.fxConfig[a] || {}), [b]: d[b] };
  }
  else if (kind === "fxchain") delete t.fxConfig.order;
}

/** Code straight to a fresh song (the MCP tool's and the tests' way in). */
export function codeToSong(code, opts = {}) {
  const read = readCode(code, opts);
  const r = realize(read);
  const song = newSong({ bpm: r.bpm ?? 120 });
  const res = writeTracks(song, r);
  return { song, ...res, tracks: r.tracks };
}

// ---- a song written out as code --------------------------------------------------------

const DRUM_EXPORT = {
  "dm:808-kick": ["bd", "RolandTR808"], "dm:808-snare": ["sd", "RolandTR808"], "dm:808-chat": ["hh", "RolandTR808"],
  "dm:808-ohat": ["oh", "RolandTR808"], "dm:808-clap": ["cp", "RolandTR808"], "dm:808-cowbell": ["cb", "RolandTR808"],
  "dm:909-kick": ["bd", "RolandTR909"], "dm:909-snare": ["sd", "RolandTR909"], "dm:909-chat": ["hh", "RolandTR909"],
  "dm:909-ohat": ["oh", "RolandTR909"], "dm:909-clap": ["cp", "RolandTR909"],
  "plaits:13": ["bd", null], "plaits:14": ["sd", null], "plaits:15": ["hh", null],
  "dm:lancet": ["sd", null],
};
const SAMPLE_BANK = { CR78: "RolandCompurhythm78", R8: "RolandR8" };
const NATIVE_KIT_BANK = {
  Techno: "techno", breakbeat13: "breakbeat", "acoustic-kit": "acoustic",
  salamander: "salamander", virtuosity: "virtuosity", drskit: "drskit",
};
// A bundled sample's part, as the drum name that reads back to it.
const PART_SOUND = { kick: "bd", snare: "sd", rim: "rim", hihat: "hh", openhat: "oh", tom2: "lt", ride: "rd", crash: "cr" };
function soundForTrack(t, native = false) {
  if (native && /^plaits:1[345]$/.test(t.engineKey)) return { s: t.engineKey, drum: true };
  if (native && (t.engineKey === "dm:lancet" || t.engineKey === "dm:halo")) return { s: nativeName(t.engineKey), drum: true };
  // A halo has no one stock sound: a long one is a crash, anything shorter a hat.
  if (t.engineKey === "dm:halo") return { s: (t.params?.decay ?? 0.4) > 0.6 ? "cr" : "hh", bank: null, drum: true };
  // A siege is a kick that takes a note (V/oct, which is why the native form
  // writes its notes): a kit's kick is the stock bd, and one playing a
  // bassline (drum kit off) a sine at its notes, which is what its body is.
  if (!native && t.engineKey === "dm:siege") return t.isDrumKit === false ? { s: "sine", drum: false } : { s: "bd", bank: null, drum: true };
  // A squall is any drum, so its role picks the stock sound: a bass or a stab
  // (or a kit switched off) is a saw at its notes.
  if (!native && t.engineKey === "dm:squall") {
    const role = trackRole(t);
    if (t.isDrumKit === false || role === "bass" || role === "keys") return { s: "sawtooth", drum: false };
    const s = { kick: "bd", snare: "sd", hat: "hh", cymbal: "oh" }[role] || "lt";
    return { s, bank: null, drum: true };
  }
  if (DRUM_EXPORT[t.engineKey]) { const [s, bank] = DRUM_EXPORT[t.engineKey]; return { s, bank, drum: true }; }
  if (t.engineKey === "sampler" && t.sampleSource?.kind === "bundled") {
    const [kit, part] = String(t.sampleSource.id).split("/");
    const s = FULL_KITS.has(kit) ? PART_SOUND[part] || "ht"
      : /kick/.test(part) ? "bd" : /snare/.test(part) ? "sd" : /tom/.test(part) ? "lt" : "hh";
    return { s, bank: SAMPLE_BANK[kit] || (native ? NATIVE_KIT_BANK[kit] : null) || null, drum: true };
  }
  if (native && staticEngineByKey(t.engineKey)) return { s: nativeName(t.engineKey), drum: false };
  if (t.engineKey === "dm:breath") return { s: WIND_EXPORT[t.params?.brtkind] || WIND_EXPORT.reed, drum: false };
  // The manifold and the leviathan have no stock equal: a saw is the nearest plain thing.
  if (t.engineKey === "dm:manifold" || t.engineKey === "dm:leviathan") return { s: "sawtooth", drum: false };
  // The foundry's nearest plain wave, by machine.
  if (t.engineKey === "dm:foundry") {
    const s = { pulse: "square", chip: "square", fm: "sine", strike: "sine" }[t.params?.fdymachine] || "sawtooth";
    return { s, drum: false };
  }
  // The hellsine's source is a sine: the chain is seqbaby's own.
  if (t.engineKey === "dm:hellsine") return { s: "sine", drum: false };
  // A creature away from here is the note it gathers on.
  if (t.engineKey === "dm:creature") return { s: "sine", drum: false };
  // The gloss is a supersaw first.
  if (t.engineKey === "dm:gloss") return { s: "supersaw", drum: false };
  // The cartridge's first channel is a pulse; the other three are its own.
  if (t.engineKey === "dm:cartridge") return { s: "square", drum: false };
  if (EXPORT_SOUND[t.engineKey]) return { s: EXPORT_SOUND[t.engineKey], drum: false };
  if (t.engineKey === "plaits:9") return { s: "white", drum: false };
  if (String(t.engineKey).startsWith("plaits:")) return { s: "triangle", drum: false };
  return { s: "triangle", drum: false, approx: true };
}

/**
 * The song as Strudel code.
 *
 * `native` is the code drawer's own form: seqbaby's instruments by name
 * (`s("silverbox")`), and every panel knob, fx stage, eq band, compressor
 * setting, LFO and automation lane that differs from its default, through the
 * seqbaby-only methods (.knob .fx .filter .eq .comp .lfo .aut). A song using
 * one pattern slot is written as that slot, no headers; one using several, or
 * in chain mode, is written as SECTIONS (`pattern(2).repeat(4)`, `chain()`),
 * a track's shared sound on its first unlocked part and a locked pattern's own
 * sound on its part with `.lock()`. Run back in, it rebuilds the same song.
 *
 * Without `native` the code is PORTABLE: only what Strudel has a name for,
 * instruments as their nearest stock sound, a warning for each thing left out,
 * and a chained song as Strudel's own `arrange([bars, pattern], ...)` -- the
 * form strudel.cc can play.
 *
 * A track the code cannot hold (arps, chord inversions, nudged steps, sample
 * regions, a sample or granular track, a live generator) is a comment in native
 * form, and named in `skipped`, so running the code leaves it as it is.
 * Returns `{ code, warnings, names, skipped, slots, sectioned }`: the tracks the
 * code writes, and the slots.
 */
export function sessionToCode(session, { native = false } = {}) {
  const s = session || {};
  const warnings = [], names = [], skipped = [];
  const act = s.activePattern ?? 0;
  const tracks = s.tracks || [];
  const hasSteps = (t, k) => !!t.patterns?.[k]?.steps?.some(Boolean);
  // which tracks code can hold, and why not
  const why = new Map();
  for (const t of tracks) {
    let w = null;
    if (t.engineKey === "bus") w = "an fx bus, which has no notes to write";
    else if (t.engineKey === "midi") w = "a midi out track, left as it is";
    else if (t.euclid?.on || t.chance?.on) w = `its rhythm is a live ${t.euclid?.on ? "euclid ring" : "chance generator"}, left as it is`;
    else if (native && (t.engineKey === "dm:granular" || (t.engineKey === "sampler" && t.sampleSource?.kind !== "bundled")))
      w = `a ${t.engineKey === "sampler" ? "sample" : "granular"} track: its sample is picked in the studio, so it is left as it is`;
    else {
      const lossy = new Set();
      (t.patterns || []).forEach((pat, k) => { if (pat && hasSteps(t, k)) for (const x of lossyOf(t, pat)) lossy.add(x); });
      if (lossy.size) {
        if (native) w = `uses ${[...lossy].join(", ")}, which code can't hold, so it is left as it is (edit it in the studio)`;
        else warnings.push(`${t.name}: ${[...lossy].join(", ")} are not in the code`);
      }
    }
    if (w) why.set(t, w);
  }
  const writable = tracks.filter(t => !why.has(t));
  const used = [];
  for (let k = 0; k < 32; k++) if (writable.some(t => hasSteps(t, k))) used.push(k);
  const chain = s.patternMode === "chain";
  const arranged = s.patternMode === "arrange";
  const sectioned = native ? used.some(k => k !== act) || ((chain || arranged) && used.length > 0) : (chain && used.length > 1) || (arranged && used.length > 0);
  const slots = sectioned ? used : [act];

  const lines = [`setcpm(${round3(Number(s.bpm) || 120)}/4)`, ""];
  for (const t of tracks) if (why.has(t) && (t.engineKey === "bus" || t.engineKey === "midi" || slots.some(k => hasSteps(t, k)) || t.euclid?.on || t.chance?.on)) {
    lines.push(`// ${t.name}: ${why.get(t)}`);
    skipped.push(t.name);
  }
  if (skipped.length) lines.push("");
  const labels = trackLabels(writable);
  const baseOf = (t) => (t.patterns?.[act]?.soundLocked && t.baseSound) ? t.baseSound : trackSound(t);
  const soundAt = (t, k) => (t.patterns?.[k]?.soundLocked && t.patterns[k].sound) ? t.patterns[k].sound : baseOf(t);

  if (!sectioned) {
    for (const t of writable) {
      if (!hasSteps(t, act)) continue;
      const locked = native && !!t.patterns[act].soundLocked;
      lines.push(partCode(t, act, { native, sound: soundAt(t, act), label: labels.get(t), lock: locked, tracks, warnings }), "");
      names.push(t.name);
    }
  } else if (native) {
    if (chain) lines.push("chain()", "");
    if (arranged) lines.push("arrangement()", "");
    const shared = new Set();       // tracks whose shared sound has been written
    const blocksWritten = new Set();   // a track's .blocks() goes on its first part
    for (const k of used) {
      const rep = s.patternRepeats?.[k] ?? 1, m = s.patternMeters?.[k];
      // a section with no .repeat plays its longest part, so say it only when it differs
      const bars = Math.max(1, ...writable.filter(t => hasSteps(t, k)).map(t => Math.ceil(t.patterns[k].steps.length / (STEPS_PER_BAR * (Number(t.speed) || 1)) - 1e-9)));
      lines.push(`pattern(${k + 1})${rep !== bars ? `.repeat(${rep})` : ""}${m && (m.num !== 4 || m.den !== 4) ? `.meter('${m.num}/${m.den}')` : ""}`);
      for (const t of writable) {
        if (!hasSteps(t, k)) continue;
        const locked = !!t.patterns[k].soundLocked;
        const withSound = locked || !shared.has(t);
        if (!locked) shared.add(t);
        const blocks = arranged && !blocksWritten.has(t) && t.arrangement?.length ? t.arrangement : null;
        if (blocks) blocksWritten.add(t);
        lines.push(partCode(t, k, { native, sound: locked ? soundAt(t, k) : baseOf(t), withSound, label: labels.get(t), lock: locked, blocks, tracks, warnings }));
        if (!names.includes(t.name)) names.push(t.name);
      }
      lines.push("");
    }
  } else if (arranged) {
    // strudel.cc: one arrange() per track, its blocks as [bars, part] with
    // silence for the gaps, in bars of the ruler (pattern 1's meter)
    for (const t of writable) {
      const blocks = (t.arrangement || []).filter(b => hasSteps(t, b.slot));
      if (!blocks.length) continue;
      const id = (k) => `${(labels.get(t) || `t${tracks.indexOf(t) + 1}`).replace(/\W/g, "_")}_p${k + 1}`;
      for (const k of [...new Set(blocks.map(b => b.slot))].sort((x, y) => x - y)) {
        lines.push(`const ${id(k)} = ${partCode(t, k, { native: false, sound: soundAt(t, k), bare: true, tracks, warnings })}`, "");
      }
      const entries = [];
      let bar = 0;
      for (const b of blocks) {
        if (b.start > bar) entries.push(`[${b.start - bar}, silence]`);
        entries.push(`[${b.bars}, ${id(b.slot)}]`);
        bar = b.start + b.bars;
      }
      const label = labels.get(t);
      lines.push(`${label ? `${label}: ` : "$: "}arrange(${entries.join(", ")})${label ? "" : `.p(${jsString(t.name)})`}`, "");
      names.push(t.name);
    }
  } else {
    // strudel.cc: each pattern a stack, played in turn by arrange
    const ids = [];
    for (const k of used) {
      const parts = writable.filter(t => hasSteps(t, k)).map(t => partCode(t, k, { native: false, sound: soundAt(t, k), bare: true, tracks, warnings }));
      const id = `p${k + 1}`;
      ids.push([s.patternRepeats?.[k] ?? 1, id]);
      lines.push(`const ${id} = stack(\n${parts.map(x => "  " + x.replace(/\n/g, "\n  ")).join(",\n")}\n)`, "");
      for (const t of writable) if (hasSteps(t, k) && !names.includes(t.name)) names.push(t.name);
    }
    lines.push(`$: arrange(${ids.map(([r, id]) => `[${r}, ${id}]`).join(", ")})`, "");
  }
  return { code: lines.join("\n").replace(/\n+$/, "\n"), warnings: [...new Set(warnings)], names, skipped, slots, sectioned };
}

/** What in a pattern the code can't write without changing how it sounds. */
function lossyOf(t, pat) {
  const hits = pat.steps.map((on, i) => on ? i : -1).filter(i => i >= 0);
  const out = [];
  if (hits.some(i => pat.arps?.[i])) out.push("arps");
  if (hits.some(i => pat.strums?.[i] && (pat.chords?.[i] || pat.extraNotes?.[i]?.length))) out.push("strums");
  if (hits.some(i => pat.chords?.[i] && pat.complexities?.[i])) out.push("chord inversions");
  if (hits.some(i => Math.abs(pat.offsets?.[i] || 0) > 0.01)) out.push("nudged steps");
  if (hits.some(i => (pat.probs?.[i] ?? 1) < 1 || pat.conds?.[i])) out.push("step chances and conditions");
  if (hits.some(i => pat.words?.[i])) out.push("syllables on steps");
  if (t.engineKey === "sampler" && hits.some(i => (pat.sampleStarts?.[i] || 0) > 0 || (pat.sampleEnds?.[i] ?? 1) < 1 || (pat.sampleLoopModes?.[i] || "off") !== "off")) out.push("sample regions");
  return out;
}
/** Each track's label: its name when that is an identifier, else none (it gets `.p('name')`). */
function trackLabels(tracks) {
  const out = new Map(), used = new Set();
  for (const t of tracks) {
    const ok = /^[A-Za-z][\w]*$/.test(t.name) && !RESERVED.has(t.name) && !used.has(t.name);
    if (ok) used.add(t.name);
    out.set(t, ok ? t.name : null);
  }
  return out;
}
/** A track's own sound fields, as a sound object. */
const trackSound = (t) => ({ params: t.params, filter: t.filter, eq: t.eq, comp: t.comp, fxConfig: t.fxConfig, lfoConfig: t.lfoConfig });

/**
 * One track's part in one pattern: the notes, then the sound (`withSound`),
 * then the pattern's lanes. `bare` leaves off the label, for a stack.
 */
function partCode(t, k, { native, sound, withSound = true, label = null, lock = false, blocks = null, bare = false, tracks, warnings }) {
  const pat = t.patterns[k];
  const DP = defaultTrackParams(), DF = defaultFilter(), DFX = defaultFxConfig(), DC = defaultCompConfig();
  const q = (v) => v && typeof v === "object" && "mini" in v ? JSON.stringify(v.mini) : typeof v === "string" ? jsString(v) : typeof v === "boolean" ? (v ? 1 : 0) : round3(v);
  const call = (name, args) => `.${name}(${args.map(q).join(", ")})`;
  const snd = soundForTrack(t, native);
  if (snd.approx) warnings.push(`${t.name} (${t.engineKey}) has no Strudel sound; written as ${snd.s}`);
  const L = pat.steps.length || t.length || 16;
  const speed = Number(t.speed) || 1;
  const S = STEPS_PER_BAR * speed;
  const melodic = !snd.drum;
  const noteAt = (i) => {
    const root = pat.notes?.[i];
    const r = root ?? (melodic ? (staticEngineByKey(t.engineKey)?.defaultNote ?? 60) : null);
    if (r == null) return null;
    let notes = [r];
    const chord = pat.chords?.[i];
    if (chord && CHORD_TYPES[chord]) notes = CHORD_TYPES[chord].map(x => r + x);
    if (pat.extraNotes?.[i]) notes = notes.concat(pat.extraNotes[i].filter(n => !notes.includes(n)));
    return notes;
  };
  const tokens = [], vels = [];
  let anyVel = false;
  for (let i = 0; i < L;) {
    if (!pat.steps[i]) { tokens.push("~"); vels.push("~"); i++; continue; }
    let next = i + 1;
    while (next < L && !pat.steps[next]) next++;
    const len = melodic ? Math.max(1, Math.min(Number(pat.lengths?.[i]) || 1, next - i)) : 1;
    let tok;
    if (melodic) {
      const ns = noteAt(i);
      tok = ns.length > 1 ? `[${ns.map(n => midiName(n)).join(",")}]` : midiName(ns[0]);
    } else tok = snd.s;
    const r = pat.ratchets?.[i] || 1;
    if (r > 1) tok = `${tok}*${r}`;
    tokens.push(len > 1 ? `${tok}@${len}` : tok);
    const v = Number(pat.velocities?.[i] ?? 0.8);
    if (Math.abs(v - 0.8) > 0.02) anyVel = true;
    vels.push(round3(v / 0.8));
    for (let j = 1; j < len; j++) vels.push("~");
    for (let j = i + len; j < next; j++) { tokens.push("~"); vels.push("~"); }
    i = next;
  }
  const cycles = L / S;
  const grouped = groupTokens(tokens, S);
  const slow = Math.abs(cycles - 1) > 1e-6 ? round3(cycles) : null;

  // ---- the sound, as a list of [method, args] -------------------------------
  const ctl = [];
  const dropped = [];
  if (withSound) {
    const f = { ...DF, ...(sound.filter || {}) };
    const fx = sound.fxConfig || {};
    const fxv = (stage, key) => fx[stage]?.[key] ?? DFX[stage]?.[key];
    const params = sound.params || {};
    const generic = { lowpass: "lpf", highpass: "hpf", bandpass: "bpf" }[f.type];
    if (generic && (f.cutoff < 0.999 || f.type !== "lowpass")) ctl.push([generic, [knobToHz(f.cutoff)]]);
    else if (!generic) {
      if (native) { ctl.push(["filter", ["type", f.type]]); if (f.cutoff < 0.999) ctl.push(["filter", ["cutoff", round3(f.cutoff)]]); }
      else { dropped.push(`the ${f.type} filter (written as a lowpass)`); if (f.cutoff < 0.999) ctl.push(["lpf", [knobToHz(f.cutoff)]]); }
    }
    if (f.reson > 0.001) ctl.push(["lpq", [round3(f.reson * 20)]]);
    const envKeys = ["env", "attack", "decay", "sustain", "release"].filter(key => Math.abs((f[key] ?? DF[key]) - DF[key]) > 1e-6);
    if (envKeys.length) { if (native) for (const key of envKeys) ctl.push(["filter", [key, round3(f[key])]]); else dropped.push("the filter envelope"); }
    const vol = params.vol;
    if (vol != null && Math.abs(vol - 0.8) > 0.01) ctl.push(["gain", [round3(vol / 0.8)]]);
    if (fxv("reverb", "wet") > 0) { ctl.push(["room", [round3(fxv("reverb", "wet"))]]); ctl.push(["size", [round3(fxv("reverb", "decay"))]]); }
    if (fxv("delay", "wet") > 0) {
      ctl.push(["delay", [round3(fxv("delay", "wet"))]]);
      ctl.push(["delaytime", [round3(fxv("delay", "time"))]]);
      ctl.push(["delayfeedback", [round3(fxv("delay", "fbk"))]]);
    }
    if (Math.abs(fxv("pan", "pos") - 0.5) > 1e-6) ctl.push(["pan", [round3(fxv("pan", "pos"))]]);
    const namedFx = new Set(["reverb.wet", "reverb.decay", "delay.wet", "delay.time", "delay.fbk", "pan.pos"]);
    if (native) {
      for (const [stage, d] of Object.entries(DFX)) for (const [key, dv] of Object.entries(d)) {
        // a NAM capture is a file, not a setting: a run leaves it where it is
        if (key === "model" || key === "ir") continue;
        const v = fxv(stage, key);
        if (namedFx.has(`${stage}.${key}`) && (stage !== "reverb" || fxv("reverb", "wet") > 0) && (stage !== "delay" || fxv("delay", "wet") > 0)) continue;
        if (typeof dv === "number" ? Math.abs(v - dv) > 1e-6 : v !== dv) ctl.push(["fx", [`${stage}.${key}`, typeof v === "number" ? round3(v) : v]]);
      }
      // a copy of a stage: its level always (naming it is what makes it), then what moved
      for (const id of fxInstanceIds(fx)) {
        const st = fxStageOf(id), d = DFX[st], lk = FX_STAGE_LEVEL_KEY[st];
        for (const [key, dv] of Object.entries(d)) {
          if (key === "model" || key === "ir") continue;
          const v = fx[id][key] ?? dv;
          if (key === lk || (typeof dv === "number" ? Math.abs(v - dv) > 1e-6 : v !== dv)) ctl.push(["fx", [`${id}.${key}`, typeof v === "number" ? round3(v) : v]]);
        }
      }
      if (Array.isArray(fx.order) && fx.order.length) ctl.push(["fxchain", [fx.order.join(" ")]]);
      for (const [key, v] of Object.entries(sound.eq || {})) if (EQ_KEYS.includes(key) && Math.abs(v - eqDefault(key)) > 1e-6) ctl.push(["eq", [key, round3(v)]]);
      const comp = sound.comp || {};
      if (comp.enabled) {
        ctl.push(["comp", ["enabled", true]]);
        for (const key of ["threshold", "ratio", "attack", "release", "knee"]) if (comp[key] != null && Math.abs(comp[key] - DC[key]) > 1e-6) ctl.push(["comp", [key, round3(comp[key])]]);
        const src = !lock && (t.compSourceIndex ?? -1) >= 0 ? tracks[t.compSourceIndex]?.name : null;
        if (src) ctl.push(["comp", ["source", src]]);
      }
      // the instrument's own knobs: the sliders and its panel, where they moved
      for (const key of engineKnobKeys(t.engineKey)) {
        const v = params[key];
        if (v == null || !(key in DP)) continue;
        if (typeof v === "number" ? Math.abs(v - DP[key]) > 1e-6 : String(v) !== String(DP[key])) ctl.push(["knob", [key, typeof v === "number" ? round3(v) : v]]);
      }
    } else {
      if (fxv("crush", "wet") > 0) ctl.push(["crush", [round3(fxv("crush", "bits"))]]);
      if (fxv("shaper", "wet") > 0) ctl.push(["shape", [round3(fxv("shaper", "amount"))]]);
      if (fxv("fuzz", "amount") > 0) ctl.push(["distort", [round3(fxv("fuzz", "amount") * 2)]]);
      const other = Object.keys(DFX).filter(st => !["reverb", "delay", "crush", "shaper", "fuzz", "amp", "pan"].includes(st) && fxStageLevel(fx, st) > 0);
      if (other.length) dropped.push(other.join(" / "));
      const copies = fxInstanceIds(fx);
      if (copies.length) dropped.push(`the extra ${copies.map(id => id.replace("#", " ")).join(" / ")}`);
      if (Array.isArray(fx.order) && fx.order.length) dropped.push("the fx order");
      if (Object.entries(sound.eq || {}).some(([k, v]) => EQ_KEYS.includes(k) && Math.abs(v - eqDefault(k)) > 1e-6)) dropped.push("the eq");
      if (sound.comp?.enabled) dropped.push("the compressor");
      if (engineKnobKeys(t.engineKey).some(key => params[key] != null && key in DP && String(params[key]) !== String(DP[key]))) dropped.push(`the ${staticEngineByKey(t.engineKey)?.label || t.engineKey} settings`);
    }
    // LFOs: a signal where Strudel has the control, .lfo() for the rest
    for (const [key, l] of Object.entries(sound.lfoConfig || {})) {
      if (!l?.enabled) continue;
      const spec = LFO_EXPORT[key];
      const shape = { sine: "sine", triangle: "tri", sawtooth: "saw", square: "square", randsq: "rand" }[l.type];
      const bip = l.bipolar ?? l.type !== "euclid";
      if (native) {
        const sh = l.type === "euclid"
          ? `euclid(${l.epulses ?? 4},${l.esteps ?? 8},${l.erotate ?? 0},${round3(l.edecay ?? 0.4)})`
          : (shape || l.type);
        const len = l.sync ? round3(Number(l.div) || 4) : `${round3(l.rate)}hz`;
        const args = [key, sh, round3(Number(l.depth) || 0), len];
        if (l.phase != null || l.bipolar != null || l.retrig) args.push(round3(l.phase ?? 0));
        if (l.bipolar != null || l.retrig) args.push(!!bip);
        if (l.retrig) args.push(true);
        ctl.push(["lfo", args]);
        continue;
      }
      if (!spec || !l.sync || !shape || !bip) { dropped.push(`the LFO on ${key}`); continue; }
      const knob = spec.knobOf(sound);
      const depth = Number(l.depth) || 0;
      const lo = clamp(knob - depth / 2, 0, 1), hi = clamp(knob + depth / 2, 0, 1);
      const name = spec.name(sound);
      const cyc = round3((Number(l.div) || 4) / 4);
      const expr = `${shape}.range(${round3(spec.units(lo))}, ${round3(spec.units(hi))})${cyc !== 1 ? `.slow(${cyc})` : ""}`;
      for (let j = ctl.length - 1; j >= 0; j--) if (ctl[j][0] === name) ctl.splice(j, 1);
      ctl.push([name, null, expr]);
    }
  }
  // automation lanes belong to the pattern: .aut() for all of them, or the per-step value patterns Strudel reads
  for (const [key, lane] of Object.entries(pat.automation || {})) {
    if (!lane?.enabled || !Array.isArray(lane.values)) continue;
    if (native) { ctl.push(["aut", [key, { mini: laneString(lane.values, cycles) }]]); continue; }
    const port = LANE_EXPORT[key];
    if (!port) { dropped.push(`the ${key} lane`); continue; }
    const name = port.name(sound);
    for (let j = ctl.length - 1; j >= 0; j--) if (ctl[j][0] === name) ctl.splice(j, 1);
    ctl.push([name, [{ mini: laneString(lane.values.map(v => port.units(v)), cycles) }]]);
  }
  if (lock) ctl.push(["lock", []]);
  if (blocks) ctl.push(["blocks", [], `[${blocks.map(b => `[${b.slot + 1}, ${b.start + 1}, ${b.bars}]`).join(", ")}]`]);
  if (dropped.length) warnings.push(`${t.name}: ${dropped.join(", ")} ${dropped.length > 1 ? "have" : "has"} no Strudel equivalent and ${dropped.length > 1 ? "were" : "was"} left out`);

  // ---- the line ----------------------------------------------------------------
  const muted = !!t.muted;
  const body = [];
  const head = bare ? "" : label ? `${muted ? "_" : ""}${label}: ` : `${muted ? "_" : ""}$: `;
  body.push(`${head}${melodic ? `note("${grouped}").s("${snd.s}")` : `s("${grouped}")`}${snd.bank ? `.bank("${snd.bank}")` : ""}${slow ? `.slow(${slow})` : ""}${bare || label ? "" : `.p(${jsString(t.name)})`}`);
  if (anyVel) body.push(`  .velocity("${groupTokens(vels, S)}")`);
  // the sound on lines of its own, a few calls each, so a long chain still reads
  let cur = "";
  for (const [key, args, raw] of ctl) {
    const piece = raw ? `.${key}(${raw})` : call(key, args);
    if (cur && (cur.length + piece.length > 72 || key === "lfo" || key === "aut")) { body.push(`  ${cur}`); cur = ""; }
    cur += piece;
  }
  if (cur) body.push(`  ${cur}`);
  return body.join("\n");
}
/** A plain JavaScript string, which Strudel does not read as mini-notation. */
const jsString = (v) => `'${String(v).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const RESERVED = new Set(["let", "const", "var", "await", "new", "function", "return", "if", "else", "for", "while", "setcpm", "setcps", "setbpm", "hush", "samples"]);
/** The params an engine actually has: its sliders (as the automation gate
 *  knows them) and its panel. */
function engineKnobKeys(engineKey) {
  const keys = new Set(voiceAutoKeysForEngineKey(engineKey).filter(k => k !== "vol"));
  const p = ENGINE_PANELS[engineKey];
  if (p) { for (const c of [...p.num, ...p.sel, ...(p.text ?? [])]) keys.add(p.prefix + c[0]); }
  return [...keys];
}
/** A lane's values as mini-notation, runs folded (`0.5!4`), stretched over its cycles. */
function laneString(values, cycles) {
  const toks = [];
  for (let i = 0; i < values.length;) {
    let j = i + 1;
    while (j < values.length && values[j] === values[i]) j++;
    const v = round3(Number(values[i]) || 0);
    toks.push(j - i > 1 ? `${v}!${j - i}` : `${v}`);
    i = j;
  }
  const body = toks.join(" ");
  return Math.abs(cycles - 1) > 1e-6 ? `[${body}]/${round3(cycles)}` : body;
}
const LANE_EXPORT = {
  cutoff: { units: (u) => knobToHz(u), name: (t) => t.filter?.type === "highpass" ? "hpf" : t.filter?.type === "bandpass" ? "bpf" : "lpf" },
  reson: { units: (u) => round3(u * 20), name: () => "lpq" },
  "fx.reverb": { units: (u) => round3(u), name: () => "room" },
  "fx.delay": { units: (u) => round3(u), name: () => "delay" },
  "fx.pan": { units: (u) => round3(u), name: () => "pan" },
  vol: { units: (u) => round3(u / 0.8), name: () => "gain" },
};
const LFO_EXPORT = {
  cutoff: { knobOf: (t) => t.filter?.cutoff ?? 1, units: (u) => knobToHz(u),
    name: (t) => t.filter?.type === "highpass" ? "hpf" : t.filter?.type === "bandpass" ? "bpf" : "lpf" },
  reson: { knobOf: (t) => t.filter?.reson ?? 0, units: (u) => u * 20, name: () => "lpq" },
  verb: { knobOf: (t) => t.fxConfig?.reverb?.wet ?? 0, units: (u) => u, name: () => "room" },
  delay: { knobOf: (t) => t.fxConfig?.delay?.wet ?? 0, units: (u) => u, name: () => "delay" },
  pan: { knobOf: (t) => t.fxConfig?.pan?.pos ?? 0.5, units: (u) => u, name: () => "pan" },
  vol: { knobOf: (t) => t.params?.vol ?? 0.8, units: (u) => u / 0.8, name: () => "gain" },
};

// ---- one control, as code -------------------------------------------------------

const ENV_CLASS = { "p-envamt": "env", "p-envatk": "attack", "p-envdec": "decay", "p-envsus": "sustain", "p-envrel": "release" };
// fx classes whose last word is not the config key
const FX_CLASS_KEY = { "shaper.amt": "amount", "pitchshift.semi": "semitones" };
// the rack controls Strudel has a name of its own for, as sessionToCode writes them
const STRUDEL_FX = { "reverb.wet": "room", "reverb.decay": "size", "delay.wet": "delay", "delay.time": "delaytime", "delay.fbk": "delayfeedback", "pan.pos": "pan" };
const GENERIC_FILTER = { lowpass: "lpf", highpass: "hpf", bandpass: "bpf" };

/**
 * How the code drawer spells one studio control, with the track's current value
 * in it: the cutoff of a lowpass is `.lpf(1200)`, a hexop level
 * `.knob('d3lvl', 0.9)`, the chorus rate `.fx('chorus.rate', 0.5)`. `cls` is the
 * control's class (paramTargets.js's CONTROL_TARGETS key, or the panel class
 * the markup gives it); `t` anything with a track's sound fields. The
 * parameter menu shows it, so a knob found by ear can be written. Null for a
 * control code cannot set (the generators, the sample editor), and for every
 * control on a track code cannot make (sampler, granular, midi, bus).
 * @param {string} cls
 * @param {{engineKey: string, params?: object, filter?: object, fxConfig?: object, eq?: object, comp?: object}} t
 * @param {{sourceName?: string}} [opts] the sidechain source's track name
 * @returns {string|null}
 */
export function codeForControl(cls, t, { sourceName, fxId } = {}) {
  if (NOT_FROM_CODE.has(staticEngineByKey(t.engineKey)?.type)) return null;
  const q = (v) => typeof v === "string" ? jsString(v) : typeof v === "boolean" ? String(v) : round3(Number(v) || 0);
  const call = (name, ...args) => `.${name}(${args.map(q).join(", ")})`;
  const f = { ...defaultFilter(), ...(t.filter || {}) };
  let m;
  if (cls === "p-vol") return call("gain", (t.params?.vol ?? defaultTrackParams().vol) / 0.8);
  if (cls === "p-cutoff") return GENERIC_FILTER[f.type] ? call(GENERIC_FILTER[f.type], knobToHz(f.cutoff)) : call("filter", "cutoff", f.cutoff);
  if (cls === "p-reson") return call("lpq", f.reson * 20);
  if (cls === "p-filtertype") return call("filter", "type", f.type);
  if (ENV_CLASS[cls]) return call("filter", ENV_CLASS[cls], f[ENV_CLASS[cls]]);
  if ((m = /^p-eq-(\w+)$/.exec(cls))) return EQ_KEYS.includes(m[1]) ? call("eq", m[1], eqValue(t.eq, m[1])) : null;
  if (cls === "sq-comp__source") return sourceName ? call("comp", "source", sourceName) : null;
  if ((m = /^comp-(\w+)$/.exec(cls))) {
    const c = { ...defaultCompConfig(), ...(t.comp || {}) };
    return m[1] in c ? call("comp", m[1], c[m[1]]) : null;
  }
  if ((m = /^fx(i?)-(\w+)-(\w+)$/.exec(cls))) {
    const DFX = defaultFxConfig();
    const stage = m[2], key = FX_CLASS_KEY[`${stage}.${m[3]}`] || m[3];
    if (!DFX[stage] || !(key in DFX[stage])) return null;
    // a copy's control (class fxi-): the copy's own value, under its own name
    const id = m[1] ? fxId : stage;
    if (!id || fxStageOf(id) !== stage) return null;
    const v = t.fxConfig?.[id]?.[key] ?? DFX[stage][key];
    const named = !m[1] && STRUDEL_FX[`${stage}.${key}`];
    return named ? call(named, v) : call("fx", `${id}.${key}`, v);
  }
  if ((m = /^p-(\w+)$/.exec(cls)) && engineKnobKeys(t.engineKey).includes(m[1])) {
    const v = t.params?.[m[1]] ?? defaultTrackParams()[m[1]];
    return v == null ? null : call("knob", m[1], v);
  }
  return null;
}

/** Tokens into bars and beats: `[bd ~ ~ ~] [sd ~ ~ ~]`, bars as `<...>` would change meaning, so
 *  bars are just spaced wider. `@` weights count toward the beat they start in. */
function groupTokens(tokens, perCycle) {
  const beat = perCycle % 4 === 0 ? perCycle / 4 : perCycle;
  const out = [];
  let pos = 0, cur = [];
  const flush = () => { if (cur.length) out.push(cur.join(" ")); cur = []; };
  for (const tok of tokens) {
    cur.push(tok);
    const w = Number(/@(\d+)$/.exec(tok)?.[1] || 1);
    pos += w;
    if (pos % beat === 0) flush();
    if (pos % perCycle === 0) out.push("|BAR|");
  }
  flush();
  return out.join("  ").replace(/\s*\|BAR\|\s*/g, "   ").trim();
}

/** A strudel.cc link that opens with this code in the editor. */
export function strudelUrl(code) {
  const bytes = new TextEncoder().encode(String(code));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64");
  return `https://strudel.cc/#${encodeURIComponent(b64)}`;
}
