import { deferred } from "./batch.js";
import { LFO_KEYS, LFO_LABELS, autoLabel, fxChainOrder, fxIdLabel, fxStageLevel, fxStageOfModKey, isFxInstanceId, lfoLabel, splitFxInstanceKey } from "./constants.js";
import { EQ_KEYS, splitEqKey } from "./soundDefaults.js";
import { EQ_BANDS } from "./signal.js";
import { BASS_MOD_KEYS, BASS_MOD_LABELS } from "./bass.js";
import { HEXOP_MOD_KEYS, HEXOP_MOD_LABELS } from "./hexop.js";
import { SUB_MOD_KEYS, SUB_MOD_LABELS } from "./subbass.js";
import { DRONE_MOD_KEYS, DRONE_MOD_LABELS } from "./drone.js";
import { VOX_MOD_KEYS, VOX_MOD_LABELS } from "./vox.js";
import { LANCET_MOD_KEYS, LANCET_MOD_LABELS } from "./lancet.js";
import { HALO_MOD_KEYS, HALO_MOD_LABELS } from "./halo.js";
import { SIEGE_MOD_KEYS, SIEGE_MOD_LABELS } from "./siege.js";
import { SQUALL_MOD_KEYS, SQUALL_MOD_LABELS } from "./squall.js";
import { FOUNDRY_MOD_KEYS, FOUNDRY_MOD_LABELS } from "./foundry.js";
import { LADDER_MOD_KEYS, LADDER_MOD_LABELS } from "./ladder.js";
import { ORACLE_MOD_KEYS, ORACLE_MOD_LABELS } from "./oracle.js";
import { AURORA_MOD_KEYS, AURORA_MOD_LABELS } from "./engineData.js";
import { HELLSINE_MOD_KEYS, HELLSINE_MOD_LABELS } from "./engineData.js";
import { CARTRIDGE_MOD_KEYS, CARTRIDGE_MOD_LABELS } from "./engineData.js";
import { GLOSS_MOD_KEYS, GLOSS_MOD_LABELS } from "./engineData.js";
import { CREATURE_MOD_KEYS, CREATURE_MOD_LABELS } from "./engineData.js";
import { MANIFOLD_MOD_KEYS, MANIFOLD_MOD_LABELS } from "./engineData.js";
import { LEVIATHAN_MOD_KEYS, LEVIATHAN_MOD_LABELS } from "./engineData.js";
import { TRELLIS_MOD_KEYS, TRELLIS_MOD_LABELS } from "./engineData.js";
import { VOICE_FILTER_MODS, BREATH_MOD_KEYS, BREATH_MOD_LABELS } from "./engineData.js";
import { GUITAR_MOD_KEYS, GUITAR_MOD_LABELS } from "./guitar.js";
import { CHANCE_MOD_KEYS, CHANCE_MOD_LABELS } from "./chanceGen.js";
import { WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, workletKnobLabel, workletStageKnobs } from "./fxStageSpecs.js";
import { NAM_KNOBS, NAM_KNOB_LABELS, PRISM_KNOBS, PRISM_KNOB_LABELS, REPEAT_KNOBS, REPEAT_KNOB_LABELS, FUZZGUN_KNOBS, FUZZGUN_KNOB_LABELS, VOCODER_KNOBS, VOCODER_KNOB_LABELS } from "./soundDefaults.js";
import { state } from "./state.js";
import { syncNamRig } from "./namRig.js";


/** @typedef {import("./types.js").Track} Track */

// The join between a control in the DOM and the two key namespaces behind it —
// LFO keys (constants.js LFO_KEYS) and automation keys (automation.js
// AUTOMATION_TARGETS). They don't share a spelling: the fx delay wet slider is
// "delay" to the LFO and "fx.delay" to automation, and the silverbox's accent is
// "silverbox_accent" / "silverbox.accent".
//
// Two things read this: the right-click parameter menu (paramMenu.js), and the
// mod/aut exclusivity below — a parameter takes an LFO or an automation lane,
// never both, and knowing that they're the same parameter needs this table.
//
// Adding a control: one entry, keyed by the class the markup already uses.
// `null` on a side means that side has no target for it (e.g. the silverbox waveform
// is a switch — automatable, not modulatable).
/** @type {Record<string, {lfo: string|null, auto: string|null}>} */
export const CONTROL_TARGETS = {};
const def = (cls, lfo, auto) => { CONTROL_TARGETS[cls] = { lfo, auto }; };

// Voice / instrument sliders — same key in both namespaces (metal has no LFO).
for (const k of ["vol", "harm", "timb", "morph", "decay",
                 "osc1", "osc2", "osc3", "osc4", "ultra", "fm", "metal", "noise"]) {
  def(`p-${k}`, LFO_KEYS.includes(k) ? k : null, k);
}
// A deck's wet / dry into the master fx bus (signal.js).
def("p-mfx", "mfx", "mfx");
// A send into one of the deck's first four buses (signal.js): the knob carries
// `p-send<n>` beside `p-send`, n the bus's place among the buses.
for (const n of [1, 2, 3, 4]) def(`p-send${n}`, `send${n}`, `send${n}`);
// Track filter.
def("p-cutoff", "cutoff", "cutoff");
def("p-reson",  "reson",  "reson");
// The eq: every band's gain, frequency and (bells) Q, one key in three
// spellings — `.p-eq-lomidQ` / `eq_lomidQ` / `eq.lomidQ`. The inputs are the
// drawn eq's hidden values; the graph's right-click and its readouts reach them.
for (const k of EQ_KEYS) def(`p-eq-${k}`, `eq_${k}`, `eq.${k}`);
// Silverbox panel.
def("p-sbaccent", "silverbox_accent", "silverbox.accent");
def("p-sbtune",   "silverbox_tune",   "silverbox.tune");
def("p-sbwave",   null,               "silverbox.wave");
// Contagion panel. The slider classes carry the "v" prefix the worklet uses;
// the LFO / automation keys spell the same control out differently.
for (const [cls, name] of [["vpw", "pw"], ["vfm", "fm"], ["vring", "ring"],
                           ["vunidet", "unidet"], ["vcut2", "cut2"], ["vbal", "bal"],
                           ["vsatamt", "sat"], ["venvamt", "envamt"],
                           ["vosc2semi", "osc2semi"], ["vosc2det", "osc2det"],
                           ["vunispread", "unispread"],
                           ["vatk", "atk"], ["vsus", "sus"], ["vrel", "rel"],
                           ["vshape2", "shape2"], ["vpw2", "pw2"], ["vreso2", "reso2"],
                           ["vslope", "slope"], ["vfatk", "fatk"], ["vfdec", "fdec"],
                           ["vfsus", "fsus"], ["vfrel", "frel"], ["vfslope", "fslope"]]) {
  def(`p-${cls}`, `contagion_${name}`, `contagion.${name}`);
}
// Hexop panel. Every control is `d` + a short key, and that short key spells both
// namespaces — so all 56 of them are one loop rather than 56 lines.
for (const k of HEXOP_MOD_KEYS) def(`p-d${k}`, `hexop_${k}`, `hexop.${k}`);
// Electric guitar panel — the same one-list-three-namespaces arrangement.
for (const k of GUITAR_MOD_KEYS) def(`p-gt${k}`, `gtr_${k}`, `gtr.${k}`);
// Electric bass panel — likewise.
for (const k of BASS_MOD_KEYS) def(`p-bs${k}`, `bas_${k}`, `bas.${k}`);
// Subby — likewise. `p-sub*`, not `p-sb*`: that is the silverbox's.
for (const k of SUB_MOD_KEYS) def(`p-sub${k}`, `sub_${k}`, `sub.${k}`);
// The drone — likewise, `p-drn*`.
for (const k of DRONE_MOD_KEYS) def(`p-drn${k}`, `drone_${k}`, `drone.${k}`);
// The vox — likewise, `p-sng*`.
for (const k of VOX_MOD_KEYS) def(`p-sng${k}`, `vox_${k}`, `vox.${k}`);
// The lancet — likewise, `p-lnc*`.
for (const k of LANCET_MOD_KEYS) def(`p-lnc${k}`, `lancet_${k}`, `lancet.${k}`);
// The halo — likewise, `p-hlo*`.
for (const k of HALO_MOD_KEYS) def(`p-hlo${k}`, `halo_${k}`, `halo.${k}`);
// The siege — likewise, `p-sge*`.
for (const k of SIEGE_MOD_KEYS) def(`p-sge${k}`, `siege_${k}`, `siege.${k}`);
// The squall, likewise, `p-squ*`.
for (const k of SQUALL_MOD_KEYS) def(`p-squ${k}`, `squall_${k}`, `squall.${k}`);
for (const k of FOUNDRY_MOD_KEYS) def(`p-fdy${k}`, `foundry_${k}`, `foundry.${k}`);
// The ladder — likewise, `p-ldr*`.
for (const k of LADDER_MOD_KEYS) def(`p-ldr${k}`, `ladder_${k}`, `ladder.${k}`);
// ...and osc 2's detune, whose control keeps the bank's unprefixed class.
def("p-osc2freq", "ladder_osc2freq", "ladder.osc2freq");
// The filters inside a voice: `p-drfcut` is `drift_cut` and `drift.cut`.
for (const m of VOICE_FILTER_MODS) def(`p-${m.param}`, `${m.ns}_${m.k}`, `${m.ns}.${m.k}`);
// The breath — likewise, `p-brt*`.
for (const k of BREATH_MOD_KEYS) def(`p-brt${k}`, `breath_${k}`, `breath.${k}`);
// The oracle — likewise, `p-orc*`.
for (const k of ORACLE_MOD_KEYS) def(`p-orc${k}`, `oracle_${k}`, `oracle.${k}`);
// The aurora — likewise, `p-aur*`.
for (const k of AURORA_MOD_KEYS) def(`p-aur${k}`, `aurora_${k}`, `aurora.${k}`);
// The hellsine — likewise, `p-hsn*`.
for (const k of HELLSINE_MOD_KEYS) def(`p-hsn${k}`, `hellsine_${k}`, `hellsine.${k}`);
// The cartridge — likewise, `p-crt*`.
for (const k of CARTRIDGE_MOD_KEYS) def(`p-crt${k}`, `cartridge_${k}`, `cartridge.${k}`);
// The gloss, likewise, `p-gls*`.
for (const k of GLOSS_MOD_KEYS) def(`p-gls${k}`, `gloss_${k}`, `gloss.${k}`);
for (const k of CREATURE_MOD_KEYS) def(`p-cre${k}`, `creature_${k}`, `creature.${k}`);
for (const k of MANIFOLD_MOD_KEYS) def(`p-mfd${k}`, `manifold_${k}`, `manifold.${k}`);
for (const k of LEVIATHAN_MOD_KEYS) def(`p-lvn${k}`, `leviathan_${k}`, `leviathan.${k}`);
// The trellis — likewise, `p-trl*`.
for (const k of TRELLIS_MOD_KEYS) def(`p-trl${k}`, `trellis_${k}`, `trellis.${k}`);
// Euclid's three counts — one list, three namespaces, as in hexop.js.
for (const k of ["pulses", "steps", "rotate"]) def(`p-euc${k}`, `euclid_${k}`, `euclid.${k}`);
// The chance generator's six, likewise. Its other controls (the twelve semitone
// probabilities, the window, the dice) reach neither namespace on purpose — see
// CHANCE_MOD_KEYS — so they get the menu from PARAM_SCOPE_SELECTOR as settings,
// which is exactly what they are.
for (const k of CHANCE_MOD_KEYS) def(`p-chn${k}`, `chance_${k}`, `chance.${k}`);
// Granular grain controls. Also reachable from the wav modal's own copies.
for (const k of ["speed", "pitch", "window", "jitter", "detune", "pan"]) {
  def(`p-g${k}`,  `gran_${k}`, `gran.${k}`);
  def(`gw-g${k}`, `gran_${k}`, `gran.${k}`);
}
for (const k of ["harm", "timb", "morph", "decay"]) def(`gw-${k}`, k, k);
// Wavetable wave-scan window (wavetable editor modal).
def("sq-wt__scan-start", "wt_scan_start", "wt.scan.start");
def("sq-wt__scan-range", "wt_scan_range", "wt.scan.range");
// FX rack. LFO keys are the historic short names; automation keys are dotted.
for (const [cls, lfo, auto] of [
  ["fx-gain-drive",       null,               "fx.gain"],
  ["fx-pan-pos",          "pan",              "fx.pan"],
  ["fx-vinyl-amount",     "vinyl",            "fx.vinyl"],
  ["fx-vinyl-warmth",     "vinyl_warmth",     "fx.vinyl.warmth"],
  ["fx-vinyl-wow",        "vinyl_wow",        "fx.vinyl.wow"],
  ["fx-cassette-amount",  "cassette",         "fx.cassette"],
  ["fx-cassette-flutter", "cassette_flutter", "fx.cassette.flutter"],
  ["fx-cassette-sat",     "cassette_sat",     "fx.cassette.sat"],
  ["fx-fuzz-amount",      "fuzz",             "fx.fuzz"],
  ["fx-fuzz-drive",       "fuzz_drive",       "fx.fuzz.drive"],
  ["fx-fuzz-tone",        "fuzz_tone",        "fx.fuzz.tone"],
  ["fx-fuzz-level",       "fuzz_level",       "fx.fuzz.level"],
  ["fx-ringmod-wet",      "ringmod",          "fx.ringmod"],
  ["fx-ringmod-freq",     "ring_freq",        "fx.ringmod.freq"],
  ["fx-shaper-wet",       "shaper",           "fx.shaper"],
  ["fx-shaper-preamp",    "shaper_preamp",    "fx.shaper.preamp"],
  ["fx-shaper-amt",       "shaper_amt",       "fx.shaper.amt"],
  ["fx-crush-wet",        "crush",            "fx.crush"],
  ["fx-crush-bits",       "crush_bits",       "fx.crush.bits"],
  ["fx-crush-rate",       "crush_rate",       "fx.crush.rate"],
  ["fx-autowah-wet",      "autowah",          "fx.autowah"],
  ["fx-autowah-sens",     "autowah_sens",     "fx.autowah.sens"],
  ["fx-autowah-range",    "autowah_range",    "fx.autowah.range"],
  ["fx-chorus-wet",       "chorus",           "fx.chorus"],
  ["fx-chorus-rate",      "chorus_rate",      "fx.chorus.rate"],
  ["fx-chorus-depth",     "chorus_depth",     "fx.chorus.depth"],
  ["fx-phaser-wet",       "phaser",           "fx.phaser"],
  ["fx-phaser-rate",      "phaser_rate",      "fx.phaser.rate"],
  ["fx-phaser-depth",     "phaser_depth",     "fx.phaser.depth"],
  ["fx-pitchshift-wet",   "pitch",            "fx.pitchshift"],
  ["fx-pitchshift-semi",  "pitch_semi",       "fx.pitchshift.semi"],
  ["fx-delay-wet",        "delay",            "fx.delay"],
  ["fx-delay-time",       "delay_time",       "fx.delay.time"],
  ["fx-delay-fbk",        "delay_fbk",        "fx.delay.fbk"],
  ["fx-reverb-wet",       "verb",             "fx.reverb"],
  ["fx-reverb-decay",     "reverb_decay",     "fx.reverb.decay"],
  ["fx-vocoder-wet",      "vocoder",          "fx.vocoder"],
  ...VOCODER_KNOBS.map(k => [`fx-vocoder-${k}`, `vocoder_${k}`, `fx.vocoder.${k}`]),
  ["fx-repeat-wet",       "repeat",           "fx.repeat"],
  ...REPEAT_KNOBS.map(k => [`fx-repeat-${k}`, `repeat_${k}`, `fx.repeat.${k}`]),
  ["fx-fuzzgun-wet",      "fuzzgun",          "fx.fuzzgun"],
  ...FUZZGUN_KNOBS.map(k => [`fx-fuzzgun-${k}`, `fuzzgun_${k}`, `fx.fuzzgun.${k}`]),
  ...WORKLET_STAGE_KEYS.flatMap(s => [[`fx-${s}-wet`, s, `fx.${s}`], ...workletStageKnobs(s).map(k => [`fx-${s}-${k}`, `${s}_${k}`, `fx.${s}.${k}`])]),
  ["fx-prism-wet",        "prism",            "fx.prism"],
  ...PRISM_KNOBS.map(k => [`fx-prism-${k}`, `prism_${k}`, `fx.prism.${k}`]),
  ["fx-nam-wet",          "nam",              "fx.nam"],
  ...NAM_KNOBS.map(k => [`fx-nam-${k}`, `nam_${k}`, `fx.nam.${k}`]),
]) def(cls, lfo, auto);

// Where the right-click menu is offered at all. Controls listed above open it
// wherever they are; anything else opens it only inside one of these — the
// per-track sound controls, in the track row or in whichever modal is currently
// hosting them. That keeps it off the sequencer's own widgets (step editor,
// piano roll, the mod/aut rows themselves), which aren't instrument parameters
// and would only ever say "no". A control with no target still gets the menu
// here so the description is one right-click away.
export const PARAM_SCOPE_SELECTOR = [
  ".sq-param-group",           // every engine's synth controls
  ".sq-vol__field",            // the track's volume slider
  ".sq-track__filter-panel",
  ".sq-track__env-panel",
  ".sq-track__fx-panel",
  ".sq-track__eq-panel",
  ".sq-track__comp-panel",
  ".sq-track__euclid-panel",   // the euclid generator's counts
  ".sq-track__chance-panel",   // the chance generator's odds
  ".sq-gwav__ctl",             // granular wav modal's copies of the grain controls
  ".sq-wt__scan", ".sq-wt__uni",   // wavetable editor
  ".sq-samp__row",             // sample editor
].join(", ");

// ---- mod / automation exclusivity --------------------------------------
// A parameter is driven by an LFO or by an automation lane, never both: they
// write the same AudioParam from two schedules, and whichever ran last wins for
// as long as it holds — so the pair reads as one of them randomly dropping out.
// Every picker filters on this, and the parameter menu says which side owns the
// control, so the way to switch is to remove what's there.
/** @type {Record<string,string>} lfo key → automation key */
export const AUTO_FOR_LFO = {};
/** @type {Record<string,string>} automation key → lfo key */
export const LFO_FOR_AUTO = {};
for (const { lfo, auto } of Object.values(CONTROL_TARGETS)) {
  if (!lfo || !auto) continue;
  AUTO_FOR_LFO[lfo] = auto;
  LFO_FOR_AUTO[auto] = lfo;
}

// The table read backwards: an automation key → the class of the control that
// drives it. A macro pad needs this to find the slider behind a parameter, both
// to read the base value it should return to and to move the knob while the pad
// is played. First class wins — the granular controls appear twice (the inline
// row and the wav modal's copy), and the track's own row is the canonical one.
/** @type {Record<string,string>} automation key → control class */
export const CLASS_FOR_AUTO = {};
for (const [cls, { auto }] of Object.entries(CONTROL_TARGETS)) {
  if (auto && !CLASS_FOR_AUTO[auto]) CLASS_FOR_AUTO[auto] = cls;
}

// A copy's keys ("delay_time#2", "fx.delay.time#2") pair and find their
// control exactly as the stage's own do, with the copy's number carried along.
const carry = (key, map) => {
  const inst = splitFxInstanceKey(key);
  if (!inst) return map[key];
  const v = map[inst.base];
  return v ? `${v}#${inst.n}` : undefined;
};
/** The automation key that pairs with an LFO key. */
export const autoForLfo = (lfoKey) => carry(lfoKey, AUTO_FOR_LFO);
/** The LFO key that pairs with an automation key. */
export const lfoForAuto = (autoKey) => carry(autoKey, LFO_FOR_AUTO);

/**
 * The control behind an automation key on a track: by its class, or for a
 * copy of a stage, by the copy's renamed class inside the copy's row. Looks
 * in the track, then in anything reparented out of it (a panel open as a
 * modal is stamped with its track id on the way out).
 * @param {Track} t @param {string} autoKey @returns {HTMLElement|null}
 */
export function controlForKey(t, autoKey) {
  if (!t?.el || !autoKey) return null;
  const inst = splitFxInstanceKey(autoKey);
  const cls = CLASS_FOR_AUTO[inst ? inst.base : autoKey];
  if (!cls) return null;
  const sel = inst
    ? `.sq-fx__row[data-fx-id="${fxStageOfModKey(autoKey)}"] .fxi${cls.slice(2)}`
    : `.${cls}`;
  return t.el.querySelector(sel)
    || document.querySelector(`[data-track-id="${CSS.escape(String(t.id))}"] ${sel}`);
}

/**
 * A range control's value as the 0..1 a lane or a macro pad speaks: its own
 * travel, end to end. Linear, unless the input says `data-scale="log"` (the
 * eq's frequencies and Qs), where the travel is in octaves — the same 0..1 the
 * lane is played in (eqToUnit), so a lane recorded off it plays back where
 * the band was. @param {HTMLInputElement} el @returns {number|null}
 */
export function controlUnit(el) {
  const min = Number(el.min === "" ? 0 : el.min);
  const max = Number(el.max === "" ? 1 : el.max);
  if (!(max > min)) return null;
  const v = Math.max(min, Math.min(max, Number(el.value)));
  const u = el.dataset?.scale === "log" && min > 0
    ? Math.log(v / min) / Math.log(max / min)
    : (v - min) / (max - min);
  return Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : null;
}
/** controlUnit's inverse, snapped to the input's step. @param {HTMLInputElement} el @param {number} u */
export function unitToControl(el, u) {
  const min = Number(el.min === "" ? 0 : el.min);
  const max = Number(el.max === "" ? 1 : el.max);
  const step = Number(el.step === "" || el.step === "any" ? 0 : el.step);
  const c = Math.max(0, Math.min(1, u));
  let phys = el.dataset?.scale === "log" && min > 0 ? min * Math.pow(max / min, c) : min + c * (max - min);
  if (step > 0) phys = min + Math.round((phys - min) / step) * step;
  return Math.max(min, Math.min(max, phys));
}

/**
 * A control of the track by selector, wherever it is: in the track, or in a
 * panel or the synth row reparented into a modal (each is stamped with its
 * track id on the way out, renderTrack). For every write that reaches a
 * control by class rather than through a stashed element — a session load
 * writing the sliders, the granular modal mirroring a knob, the dice — so
 * the instrument modal on a phone is not a place those writes miss.
 * @param {Track} t @param {string} sel @returns {HTMLElement|null}
 */
export function trackControl(t, sel) {
  if (!t?.el || !sel) return null;
  return t.el.querySelector(sel)
    || document.querySelector(`[data-track-id="${CSS.escape(String(t.id))}"] ${sel}`);
}

/** Does this track have an LFO running on `lfoKey`? @param {Track} t */
export function hasMod(t, lfoKey) { return !!(lfoKey && t.lfoConfig?.[lfoKey]?.enabled); }
/** Does this track have an automation lane on `autoKey`? @param {Track} t */
export function hasAutomation(t, autoKey) { return !!(autoKey && t.automation?.[autoKey]); }
/** Is this track's parameter attached to a macro pad? Kept here rather than in
 *  macro.js so the exclusivity checks stay in one place and macro.js doesn't
 *  have to be imported by every picker. @param {Track} t */
export function hasMacroOn(t, autoKey) {
  if (!t || !autoKey) return false;
  for (const pad of state.macroPads || []) {
    for (const axis of ["x", "y"]) {
      for (const a of pad[axis] || []) if (a.trackId === t.id && a.key === autoKey) return true;
    }
  }
  return false;
}
/** An automation lane or a macro pad already owns the parameter this LFO key
 *  targets. @param {Track} t */
export function autoOwns(t, lfoKey) {
  const auto = autoForLfo(lfoKey);
  return hasAutomation(t, auto) || hasMacroOn(t, auto);
}
/** An LFO or a macro pad already owns the parameter this automation key
 *  targets. @param {Track} t */
export function modOwns(t, autoKey) {
  return hasMod(t, lfoForAuto(autoKey)) || hasMacroOn(t, autoKey);
}

// Names for the controls the markup labels only in passing — a bare <select>
// sitting after a row heading ("filter 1", "unison") has no label of its own to
// read, so the menu would otherwise have nothing to call it.
/** @type {Record<string, string>} */
export const CONTROL_LABELS = {
  "p-vmode1": "filter 1 mode", "p-vpoles": "filter 1 slope", "p-vmode2": "filter 2 mode",
  "p-vroute": "filter routing", "p-vsat": "saturation curve", "p-vsubwave": "sub waveform",
  "p-vsync": "hard sync", "p-vuni": "unison voices",
  "p-osc1range": "osc 1 range", "p-osc2range": "osc 2 range",
  "p-osc1wave": "osc 1 wave", "p-osc2wave": "osc 2 wave",
  // The prism's four amount knobs are all drawn "amt" beside their module's
  // select, so the menu and the undo label need the module named.
  ...Object.fromEntries(PRISM_KNOBS.map(k => [`fx-prism-${k}`, PRISM_KNOB_LABELS[k]])),
  "fx-prism-wet": "prism wet",
  ...Object.fromEntries(REPEAT_KNOBS.map(k => [`fx-repeat-${k}`, REPEAT_KNOB_LABELS[k]])),
  "fx-repeat-wet": "repeat wet", "fx-repeat-mode": "repeat mode",
  ...Object.fromEntries(FUZZGUN_KNOBS.map(k => [`fx-fuzzgun-${k}`, FUZZGUN_KNOB_LABELS[k]])),
  "fx-fuzzgun-wet": "fuzz gun wet", "fx-fuzzgun-pattern": "fuzz gun pattern",
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [
    [`fx-${s}-wet`, `${WORKLET_STAGE_SPECS[s].label} wet`],
    ...workletStageKnobs(s).map(k => [`fx-${s}-${k}`, workletKnobLabel(s, k)]),
    ...Object.keys(WORKLET_STAGE_SPECS[s].selects).map(k => [`fx-${s}-${k}`, `${WORKLET_STAGE_SPECS[s].label} ${k}`]),
  ])),
  ...Object.fromEntries(VOCODER_KNOBS.map(k => [`fx-vocoder-${k}`, VOCODER_KNOB_LABELS[k]])),
  "fx-vocoder-wet": "vocoder wet", "fx-vocoder-carrier": "vocoder carrier", "fx-vocoder-notes": "vocoder notes",
  ...Object.fromEntries(NAM_KNOBS.map(k => [`fx-nam-${k}`, NAM_KNOB_LABELS[k]])),
  "fx-nam-wet": "nam wet", "fx-nam-norm": "nam normalize",
  "fx-prism-charmode": "prism character", "fx-prism-movemode": "prism movement",
  "fx-prism-diffmode": "prism diffusion", "fx-prism-texmode": "prism texture",
  "p-gplay": "grain play mode", "p-gloop": "grain loop mode",
  "p-gpattern": "grain pattern", "p-grate": "grain rate", "p-gsync": "grain sync",
  "gw-gplay": "grain play mode", "gw-gloop": "grain loop mode",
  "gw-gpattern": "grain pattern", "gw-grate": "grain rate", "gw-gsync": "grain sync",
  // Hexop: the operator cells are named by their column heading, not by a label
  // of their own, so the right-click menu has nothing in the DOM to read.
  ...Object.fromEntries(HEXOP_MOD_KEYS.map(k => [`p-d${k}`, HEXOP_MOD_LABELS[k]])),
  "p-dalg": "hexop algorithm", "p-dlfow": "hexop lfo waveform", "p-dlfok": "hexop lfo key sync",
  "sq-hexop__preset": "hexop voice",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => [`p-d${i}fix`, `hexop op${i} ratio / fixed`])),
  ...Object.fromEntries(GUITAR_MOD_KEYS.map(k => [`p-gt${k}`, GUITAR_MOD_LABELS[k]])),
  "p-gtamp": "amp model", "p-gtcab": "speaker cabinet",
  "p-gtpkupt": "pickup type", "p-gttremw": "tremolo shape",
  "sq-guitar__tone": "guitar tone",
  ...Object.fromEntries(BASS_MOD_KEYS.map(k => [`p-bs${k}`, BASS_MOD_LABELS[k]])),
  ...Object.fromEntries(SUB_MOD_KEYS.map(k => [`p-sub${k}`, SUB_MOD_LABELS[k]])),
  "p-substack": "oscillator stack", "p-subsat": "shaper",
  "p-subglidem": "glide mode", "sq-sub__tone": "subby tone",
  ...Object.fromEntries(DRONE_MOD_KEYS.map(k => [`p-drn${k}`, DRONE_MOD_LABELS[k]])),
  "p-drneq": "drone equation", "p-drnhold": "hold mode", "p-drnlshape": "drone lfo shape",
  "p-drndir": "delay direction", "p-drnfreeze": "cloud freeze", "sq-drone__tone": "drone patch",
  ...Object.fromEntries(VOX_MOD_KEYS.map(k => [`p-sng${k}`, VOX_MOD_LABELS[k]])),
  "p-sngcons": "consonant", "p-sngwords": "words", "p-sngmode": "poly or mono", "p-sngtext": "lyric", "p-snglyric": "saved lyric", "sq-vox__tone": "vox voice",
  ...Object.fromEntries(LANCET_MOD_KEYS.map(k => [`p-lnc${k}`, LANCET_MOD_LABELS[k]])),
  "p-lncmodel": "lancet model", "sq-lancet__tone": "lancet strike",
  ...Object.fromEntries(HALO_MOD_KEYS.map(k => [`p-hlo${k}`, HALO_MOD_LABELS[k]])),
  "p-hlomodel": "halo model", "p-hlochoke": "trig or choke", "sq-halo__tone": "halo cymbal",
  ...Object.fromEntries(SIEGE_MOD_KEYS.map(k => [`p-sge${k}`, SIEGE_MOD_LABELS[k]])),
  ...Object.fromEntries(SQUALL_MOD_KEYS.map(k => [`p-squ${k}`, SQUALL_MOD_LABELS[k]])),
  ...Object.fromEntries(FOUNDRY_MOD_KEYS.map(k => [`p-fdy${k}`, FOUNDRY_MOD_LABELS[k]])),
  "p-sgemode": "drive type", "p-sgegate": "trig or gate", "p-sgehpf": "low cut", "p-sgelock": "pitch lock", "sq-siege__tone": "siege kick",
  "p-squwave1": "osc 1 wave", "p-squwave2": "osc 2 wave", "p-squsync": "osc sync", "p-squhit1": "digital hit 1", "p-squhit2": "digital hit 2", "p-squgate": "trig or gate", "p-squvoice": "mono or poly", "sq-squall__tone": "squall patch",
  "p-fdymachine": "machine", "p-fdymode": "mono or poly", "sq-foundry__tone": "foundry patch",
  "p-lvntab1": "osc 1 table", "p-lvntab2": "osc 2 table", "p-lvntab3": "osc 3 table", "p-lvnwmode": "warp type", "p-lvntype1": "filter 1 type", "p-lvntype2": "filter 2 type",
  "p-lvnroute": "filter routing", "p-lvnwave": "wobble shape", "p-lvnrate": "wobble rate", "p-lvnmode": "mono or poly", "sq-leviathan__tone": "leviathan patch",
  ...Object.fromEntries(LADDER_MOD_KEYS.map(k => [`p-ldr${k}`, LADDER_MOD_LABELS[k]])),
  "p-osc2freq": LADDER_MOD_LABELS.osc2freq,
  ...Object.fromEntries(ORACLE_MOD_KEYS.map(k => [`p-orc${k}`, ORACLE_MOD_LABELS[k]])),
  "sq-oracle__tone": "oracle patch",
  ...Object.fromEntries(AURORA_MOD_KEYS.map(k => [`p-aur${k}`, AURORA_MOD_LABELS[k]])),
  "p-aursrca": "layer A's wave", "p-aursrcb": "layer B's wave", "p-aurbint": "layer B's interval",
  "p-aurshape": "swell shape", "p-aurfilt": "aurora filter", "sq-aurora__tone": "aurora patch",
  ...Object.fromEntries(HELLSINE_MOD_KEYS.map(k => [`p-hsn${k}`, HELLSINE_MOD_LABELS[k]])),
  ...Object.fromEntries(CARTRIDGE_MOD_KEYS.map(k => [`p-crt${k}`, CARTRIDGE_MOD_LABELS[k]])),
  ...Object.fromEntries(GLOSS_MOD_KEYS.map(k => [`p-gls${k}`, GLOSS_MOD_LABELS[k]])),
  ...Object.fromEntries(CREATURE_MOD_KEYS.map(k => [`p-cre${k}`, CREATURE_MOD_LABELS[k]])),
  ...Object.fromEntries(MANIFOLD_MOD_KEYS.map(k => [`p-mfd${k}`, MANIFOLD_MOD_LABELS[k]])),
  ...Object.fromEntries(LEVIATHAN_MOD_KEYS.map(k => [`p-lvn${k}`, LEVIATHAN_MOD_LABELS[k]])),
  "p-hsnmode": "poly or mono", "p-hsnstage": "drive stage", "sq-hellsine__tone": "hellsine patch",
  "p-crtmode": "poly or mono", "p-crtarp": "arp", "p-crtint2": "pulse 2's interval", "p-crtwave": "the wave channel's wave",
  "p-crtoct3": "the wave channel's octave", "p-crtnoise": "noise loop", "sq-cartridge__tone": "cartridge patch",
  "p-glsmode": "poly or mono", "p-glsstack": "the top saws' interval", "p-glsstut": "stutter", "sq-gloss__tone": "gloss patch",
  "p-cremode": "a flock a note, or one that flies", "p-creperch": "where they settle", "p-cretime": "whose time they call in", "p-creexit": "how they leave", "sq-creature__tone": "creature patch",
  "p-mfdmode": "poly or mono", "p-mfdbank1": "oscillator 1's wave bank", "p-mfdbank2": "oscillator 2's wave bank", "p-mfdwave3": "oscillator 3's wave",
  "p-mfdtype1": "mutator 1", "p-mfdtype2": "mutator 2", "p-mfdtype3": "mutator 3", "p-mfdtype4": "mutator 4",
  "p-mfdftype": "filter 1 type", "p-mfdroute": "filter routing", "sq-manifold__tone": "manifold patch",
  ...Object.fromEntries(TRELLIS_MOD_KEYS.map(k => [`p-trl${k}`, TRELLIS_MOD_LABELS[k]])),
  "p-trlengine": "sound engine", "p-trlchord": "chord", "p-trlext": "chord extension", "p-trlplay": "how the chord is played",
  "p-trldir": "play direction", "p-trlrange": "octave range", "p-trlrate": "play rate", "p-trlbmode": "bass mode",
  "sq-trellis__tone": "trellis patch",
  ...Object.fromEntries(VOICE_FILTER_MODS.map(m => [`p-${m.param}`, m.label])),
  ...Object.fromEntries(BREATH_MOD_KEYS.map(k => [`p-brt${k}`, BREATH_MOD_LABELS[k]])),
  "p-brtkind": "breath exciter", "p-brtmode": "poly or mono", "sq-breath__tone": "breath instrument",
  "p-ldrkbd": "keyboard tracking", "p-ldrsync": "hard sync", "p-ldrenvpol": "envelope direction", "p-ldrvca": "vca mode",
  "p-ldrmodwave": "modulation wave", "p-ldrmoddest": "pitch modulation goes to", "p-ldrprio": "note priority",
  "p-ldrtrig": "envelope trigger", "p-ldrmode": "poly or mono", "sq-ladder__tone": "ladder patch",
  "sq-silverbox__tone": "silverbox patch", "sq-contagion__tone": "contagion patch", "sq-snarl__tone": "snarl patch",
  "sq-drift__tone": "drift patch", "sq-tines__tone": "tines patch",
  "p-bsamp": "bass amp", "p-bscab": "bass cabinet",
  "p-bspkupt": "bass pickup", "p-bsstrs": "string type",
  "sq-bass__tone": "bass tone",
  "fx-delay-div": "delay division", "fx-shaper-mode": "shaper mode",
  "sq-wt__scan-en": "wave scan", "sq-wt__scan-dir": "scan direction",
  "sq-wt__scan-sync": "scan sync", "sq-wt__scan-retrig": "scan retrigger",
  "sq-wt__scan-rate": "scan speed", "sq-wt__scan-div": "scan division",
  "sq-wt__scan-start": "scan start", "sq-wt__scan-range": "scan range",
  "sq-wt__uni-count": "unison voices",
  "sq-comp__source": "sidechain source",
};

// ---- what each parameter actually does ---------------------------------
// Shown in the parameter menu. Looked up by the control's own class first, then
// the markup's tooltip, then by automation key (falling back to the LFO key) —
// see `describe` in paramMenu.js. A class entry wins over a tooltip because the
// tooltips that exist were written for hover: some are a couple of words, and a
// few (the silverbox's, the contagion's, the 808's) are rewritten per engine and say it
// better than anything generic could, so those controls have no entry here.
/** @type {Record<string, string>} */
export const PARAM_DESCRIPTIONS = {
  vol:   "the track's output level",
  send1: "how much of this track also goes into this bus, beside where its output goes",
  send2: "how much of this track also goes into this bus, beside where its output goes",
  send3: "how much of this track also goes into this bus, beside where its output goes",
  send4: "how much of this track also goes into this bus, beside where its output goes",
  mfx:   "how much of this goes through the master fx bus: right, all of it; left, it goes round the bus, straight to the master",
  // Fallbacks only: every engine that shows these four sliders describes them
  // itself (PLAITS_MACRO_TIPS / ENGINE_MACRO_TIPS in catalog.js, and the tips
  // written inline in updatePlaitsControlsVisibility), and those win.
  harm:  "the first timbre slider — what it does depends on the engine",
  timb:  "the second timbre slider — what it does depends on the engine",
  morph: "the third timbre slider — what it does depends on the engine",
  decay: "how long a note takes to fall away once struck",
  osc1:  "level of the first oscillator in the mix",
  osc2:  "level of the second oscillator in the mix",
  osc3:  "level of the third oscillator, the sub on most engines",
  osc4:  "level of the fourth source: sub or noise, depending on the engine",
  ultra: "ultrasaw: detuned copies of the saw, stacked around it",
  fm:    "oscillator FM depth",
  metal: "metalizer: folds the triangle back into harsh upper harmonics",
  noise: "level of the noise source in the oscillator mix",
  "p-filtertype": "the filter's shape or analog-modeled character",
  cutoff: "the track's filter cutoff, after the voice and before the eq",
  reson:  "resonance of that filter: a peak at the cutoff",
  "fx.vinyl":            "how much of the vinyl stage is in the signal",
  "fx.vinyl.warmth":     "how far the vinyl stage rolls the top end off",
  "fx.vinyl.wow":        "depth of the vinyl warble",
  "fx.cassette":         "how much of the cassette stage is in the signal",
  "fx.cassette.flutter": "speed instability of the tape",
  "fx.cassette.sat":     "how hard the tape is driven",
  "fx.fuzz":             "dry/wet for the fuzz stage",
  "fx.fuzz.drive":       "how hard the fuzz is hit",
  "fx.fuzz.tone":        "brightness of the fuzz's output filter",
  "fx.fuzz.level":       "fuzz output level",
  "fx.ringmod":          "dry/wet for the ring modulator",
  "fx.ringmod.freq":     "carrier frequency the signal is multiplied by",
  "fx.shaper":           "dry/wet for the wave shaper",
  "fx.shaper.preamp":    "gain into the shaper",
  "fx.shaper.amt":       "how extreme the shaping curve is",
  "fx.crush":            "dry/wet for the bit crusher",
  "fx.crush.bits":       "bit depth, 16 down to 1",
  "fx.crush.rate":       "the sample rate the crusher runs at",
  "fx.autowah":          "dry/wet for the auto-wah",
  "fx.autowah.sens":     "how readily the envelope follower opens the wah",
  "fx.autowah.range":    "how far the wah sweeps once it opens",
  "fx.chorus":           "dry/wet for the chorus",
  "fx.chorus.rate":      "chorus modulation speed",
  "fx.chorus.depth":     "how far the chorus detunes the delayed copy",
  "fx.phaser":           "dry/wet for the phaser",
  "fx.phaser.rate":      "speed the phaser's notches sweep",
  "fx.phaser.depth":     "how far those notches travel",
  "fx.pitchshift":       "dry/wet for the pitch shifter",
  "fx.pitchshift.semi":  "how far the shifted copy is transposed, in semitones",
  "fx.delay":            "how much delay is mixed in",
  "fx.delay.time":       "delay time",
  "fx.delay.fbk":        "how much of the delay feeds back",
  "fx.reverb":           "how much reverb is mixed in",
  "fx.reverb.decay":     "reverb tail length",
  "fx.gain":             "a clean gain at this point in the chain: centre is unity",
  "fx.pan":              "where in the stereo field, at this point in the chain: centre is the middle",
  "fx.vocoder":          "how much of the vocoder is in the signal: the track's sound is the voice, the stage makes the carrier it speaks through",
  "fx.vocoder.pitch":    "the carrier moved up or down, two octaves either way; the middle is the track's own notes (or C3 when fixed)",
  "fx.vocoder.formant":  "the carrier's bands against the voice's, an octave either way: a bigger or a smaller mouth",
  "fx.vocoder.sharp":    "how narrow the sixteen bands are: low is smooth, high rings on single harmonics",
  "fx.vocoder.release":  "how long each band holds after the voice lets go: short is crisp speech, long smears into a pad",
  "fx.vocoder.hiss":     "how much of the voice's own top passes straight through, for the consonants a pitched carrier cannot say",
  "fx.vocoder.detune":   "a second oscillator a note, this far out of tune; zero is one",
  "fx.repeat":           "dry/wet around the repeat: all the way is an insert (a repeat replaces the beat), less mixes it over",
  "fx.repeat.chance":    "how often a repeat fires on its step, or (slice) how often a slice is swapped",
  "fx.repeat.interval":  "how often a repeat may fire, or (slice) how far back the swapped slices come from",
  "fx.repeat.offset":    "where in the interval a repeat fires",
  "fx.repeat.gate":      "how long a repeat, or a swapped run of slices, holds",
  "fx.repeat.grid":      "the slice: how much is captured and repeated, or what the track is cut into",
  "fx.repeat.vary":      "repeat: how far each trigger's grid wanders from the knob. slice: how many swapped slices play backwards",
  "fx.repeat.pitch":     "repeat: how far each repeat drops in pitch. slice: how far swapped slices are transposed down",
  "fx.repeat.decay":     "repeat: how much quieter each repeat gets. slice: how short each swapped slice is chopped",
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [
    [`fx.${s}`, `dry/wet around the ${WORKLET_STAGE_SPECS[s].label}: ${WORKLET_STAGE_SPECS[s].tip}`],
    ...Object.entries(WORKLET_STAGE_SPECS[s].knobs).map(([k, v]) => [`fx.${s}.${k}`, v[2]]),
  ])),
  "fx.fuzzgun":          "dry/wet around the fuzz gun: all the way is the shots alone, silence between them",
  "fx.fuzzgun.rate":     "how long a shot is, 1/64 to a quarter, on the sequencer's grid",
  "fx.fuzzgun.gate":     "how much of each shot is open: short is a stutter, all the way is a wall of fuzz",
  "fx.fuzzgun.fuzz":     "how hard the fuzz is driven; the level holds, the grit grows",
  "fx.fuzzgun.octave":   "how much of the fuzz is the rectified octave up",
  "fx.fuzzgun.zap":      "how far above the tone each shot's resonant filter starts before it falls: the pew",
  "fx.fuzzgun.sweep":    "how fast the zap falls, 4ms to 0.4s",
  "fx.fuzzgun.laser":    "a ring modulator falling with the zap: the laser",
  "fx.fuzzgun.tone":     "where the zap lands: dark to open",
  "fx.fuzzgun.spray":    "how many shots go astray: skipped, and the zap of the rest wobbling. The same song misses the same shots",
  "fx.nam":              "dry/wet around the NAM capture: all the way is the amp alone",
  "fx.nam.input":        "how hard the signal hits the capture, \u00b124dB: more is more drive, as on the amp",
  "fx.nam.output":       "the level after the capture, \u00b124dB",
  "fx.nam.gate":         "a noise gate keyed on the input: off at the bottom, then a threshold from -100 to -20dB",
  "fx.nam.bass":         "a low shelf after the capture, \u00b112dB",
  "fx.nam.mid":          "a mid bell after the capture, \u00b112dB",
  "fx.nam.treble":       "a high shelf after the capture, \u00b112dB",
  "fx.nam.mic":          "where the mic sits on the cab's speaker: the middle as it is, down the cone's edge (darker), up its centre (brighter)",
  "fx.nam.cabmix":       "how much of the cab: all the way the cab alone, less blends the capture without it back in",
  "fx.prism":            "dry/wet around the whole prism console",
  "fx.prism.char":       "how much of the character module: drive, sweeten, fuzz, howl or swell",
  "fx.prism.move":       "how much of the movement module: doubler, vibrato, phaser or tremolo depth, or the pitch module's interval",
  "fx.prism.diff":       "how much of the diffusion module: echo, tape, space, collage or reverse, level and feedback together",
  "fx.prism.tex":        "how much of the texture module: filter, squash, cassette, broken or interference",
  "fx.prism.tilt":       "a see-saw eq on the console's output, dark to bright",
  "fx.prism.rate":       "the movement module's speed",
  "fx.prism.time":       "the diffusion module's time: echo spacing, tail, grain or slice",
  "fx.prism.sens":       "how readily swell, the fuzz gate, howl and the texture filter answer the playing",
  "fx.prism.drift":      "slow random wander across everything in the console that moves",

  // Contagion envelope sliders (no tooltip in the markup — the four track sliders
  // carry the engine's own tips, these don't).
  "contagion.atk": "how long each note takes to reach full level",
  "contagion.sus": "the level the amp envelope holds while the note is held",
  "contagion.rel": "how long the note takes to fade once it ends",

  // ── controls with no lfo or automation target: keyed by class ──
  // Ladder oscillator bank.
  "p-osc1range": "octave for oscillator 1, in organ footages",
  "p-osc2range": "octave for oscillator 2, in organ footages",
  "p-osc1wave":  "waveform for oscillator 1. The square and the pulse are the two whose width can be modulated",
  "p-osc2wave":  "waveform for oscillator 2",
  "p-osc2freq":  "oscillator 2's tuning against oscillator 1, seven semitones either way, or three times that with sync on",
  "p-ldrsync":   "hard sync: oscillator 2 starts again every time oscillator 1 does, so its tuning becomes a tone colour",
  "p-ldrkbd":    "how much of the keyboard the cutoff follows: off, half, all. At full, a whistling filter plays in tune",
  "p-ldrenvpol": "whether the envelope opens the filter or shuts it",
  "p-ldrvca":    "what works the volume. Env is the envelope; kb rls holds the note flat while it lasts and leaves the envelope to the filter; drone never closes, so each note only moves the pitch, until stop or mute",
  "p-ldrmodwave": "the modulation oscillator's wave, or sample and hold",
  "p-ldrmoddest": "whether the pitch modulation reaches both oscillators or osc 2 alone, which is the one to pick with sync on",
  "p-ldrprio":   "in mono, which held note plays: the last, the lowest or the highest",
  "p-ldrtrig":   "in mono, whether a note arriving while another is held restarts the envelope",
  "p-ldrmode":   "poly plays every note it is given, six at once. Mono is the machine, with the track's glide",
  // Contagion filter selects the markup only labels in passing.
  "p-vmode1": "what filter 1 does with the signal",
  "p-vmode2": "what filter 2 does with the signal",
  // Filter envelope (env panel). Not modulation targets: they shape the sweep
  // that fires per note rather than being swept themselves.
  "p-envamt": "how far the envelope moves the filter cutoff on each note",
  "p-envatk": "how long the filter sweep takes to reach its peak",
  "p-envdec": "how fast it falls from that peak to the sustain level",
  "p-envsus": "the cutoff level the sweep holds at while the note lasts",
  "p-envrel": "how long the cutoff takes to fall back once the note ends",
  // EQ.
  "p-eq-low":   "low shelf gain. Drag its dot on the curve: across for frequency, up and down for gain",
  "p-eq-lomid": "peaking bell gain. Drag its dot: across for frequency, up and down for gain, the wheel for width",
  "p-eq-mid":   "peaking bell gain. Drag its dot: across for frequency, up and down for gain, the wheel for width",
  "p-eq-himid": "peaking bell gain. Drag its dot: across for frequency, up and down for gain, the wheel for width",
  "p-eq-high":  "high shelf gain. Drag its dot on the curve: across for frequency, up and down for gain",
  ...Object.fromEntries(EQ_KEYS.filter(k => splitEqKey(k).field !== "gain").map(k => {
    const s = splitEqKey(k);
    return [`p-eq-${k}`, s.field === "freq"
      ? `where the ${s.band.label} ${s.band.type === "peaking" ? "bell" : "shelf"} sits, 20Hz to 20kHz. Its dot's place across the curve; an LFO or a lane sweeps it in octaves`
      : `how narrow the ${s.band.label} bell is: low is wide, high is a notch-thin peak. The wheel over its dot`];
  })),
  // Compressor.
  "comp-enabled":    "switches the track compressor in",
  "sq-comp__source": "what the compressor listens to",
  "comp-threshold":  "the level above which the compressor starts working",
  "comp-ratio":      "how hard it pulls back what crosses the threshold",
  "comp-attack":     "how quickly it clamps down once the signal crosses the threshold",
  "comp-release":    "how long it takes to let go afterwards",
  "comp-knee":       "how gradually the ratio comes in around the threshold",
  // FX panel controls with no target.
  "sq-track__glide": "portamento: how long a note takes to slide to the next",
  "fx-shaper-mode":  "the curve the wave shaper folds the signal through",
  "fx-delay-sync":   "locks the delay time to the tempo",
  "fx-delay-div":    "delay time as a division of the tempo, while sync is on",
  // Wavetable editor's wave scan.
  "sq-wt__scan-en":     "cycles the wave knob through the table's frames",
  "sq-wt__scan-dir":    "which way the scan travels through the frames",
  "sq-wt__scan-sync":   "locks the scan to the tempo instead of the speed slider",
  "sq-wt__scan-rate":   "how fast the scan travels, in hz",
  "sq-wt__scan-div":    "scan speed as a division of the tempo, while sync is on",
  "sq-wt__scan-retrig": "restarts the sweep from its start position on every note",
  // Sample editor.
  "sq-samp__snap":      "quantises the region handles to a musical division as you drag them",
  "sq-samp__fit":       "stretches the sample to fit a number of bars at the current tempo",
  "sq-samp__pitchlock": "what a note does to the sample: nothing (pitch lock), resample it (speed) or change its pitch and keep its length (shift)",
  "sq-samp__loop":      "what a step does when it reaches the end of the region",
  "sq-samp__fadein":    "fade at the start of every hit, in seconds",
  "sq-samp__fadeout":   "fade at the end of every hit, in seconds",
  "sq-slice__on-cb":    "plays one slice per step instead of the whole region",
  "sq-slice__n":        "how many equal slices `make` cuts the sample into",
  "sq-slice__sens":     "how much of a transient `detect` needs before it calls it a slice point",
  "sq-slice__base":     "the midi note the first slice sits on",
  "sq-slice__mode":     "whether a slice stops at the next slice point or plays to the end",
};

/**
 * The elements that hold a track's controls: its own node, plus whatever a
 * modal has carried off to the body (every overlay in the app is appended to
 * `document.body`, and the panels it borrows keep their `data-track-id`).
 *
 * Not `document.querySelectorAll` on the id: an attribute-value selector has
 * no index, so it walks every node in the studio, and with ~280 controls a
 * track that measured ~10ms per call on a 4x-throttled CPU. A pattern switch
 * refreshes every track, so in chain mode the bar line paid it once per track,
 * on the main thread the transport's scheduler shares, and the first steps of
 * the next bar came out late (see paintPatternUI in state.js).
 * @param {Track} t @returns {Element[]}
 */
function trackRoots(t) {
  const sel = `[data-track-id="${CSS.escape(String(t.id))}"]`;
  const roots = t.el ? [t.el] : [];
  for (const child of document.body.children) {
    if (t.el && child.contains(t.el)) continue;   // the studio: t.el covers it
    if (child.matches(sel)) roots.push(child);
    for (const el of child.querySelectorAll(sel)) roots.push(el);
  }
  return roots;
}

/**
 * Mark every one of this track's parameter controls with what is currently
 * moving it, so a glance at the labels says where the movement is without
 * opening a panel: `data-motion="mod"` for an LFO, `"aut"` for a live
 * automation lane, `"off"` for a lane that exists but is switched off. The
 * paint is a dot beside the control's label (see style.css).
 *
 * Driven off the DOM rather than a list of controls because the same parameter
 * appears in more than one place (the granular row and the wav modal both have
 * a speed slider), and both should light up.
 *
 * The same pass collects the knobs that are being MOVED — the "mod" and "aut"
 * ones — into `t._motionCtls`, for modMotion.js to draw a live needle on. That
 * list is built here rather than there because this walk already resolves
 * every control's owner and works out which of them is driving it, and because
 * everything that changes the answer already calls this: renderTrack, both
 * panels, the parameter menu and switchPattern. A macro pad is left out on
 * purpose — a pad moves the knob itself, so it has nothing to shadow.
 * @param {Track} t
 */
export function refreshParamIndicators(t) {
  if (!t || t.id == null) return;
  // a whole session loading (batch.js): once a track, when it has all arrived
  if (deferred("indicators", t, () => { if (t.el?.isConnected) refreshParamIndicators(t); })) return;
  const moving = [];
  // The track node and every panel inside it carry the id, so a control sits
  // under more than one root and would otherwise be walked several times.
  const seen = new Set();
  for (const root of trackRoots(t)) {
    for (const el of root.querySelectorAll("input[type=range], select, input[type=checkbox]")) {
      if (seen.has(el)) continue;
      seen.add(el);
      const tg = targetsForControl(el);
      if (!tg) continue;
      const wrap = el.closest(".sq-field, .sq-fx__ctl, .sq-contagion__f, .sq-hexop__f, label");
      if (!wrap) continue;
      // An LFO config exists for every key whether or not it was ever used, so
      // only `enabled` means anything. A lane is only there if it was added, so
      // a disabled one is worth showing as dimmed rather than hiding.
      const lane = tg.auto ? t.automation?.[tg.auto] : null;
      const motion = hasMacroOn(t, tg.auto) ? "macro"
                   : (tg.lfo && t.lfoConfig?.[tg.lfo]?.enabled) ? "mod"
                   : lane?.enabled ? "aut"
                   : lane ? "off"
                   : null;
      if (motion) wrap.dataset.motion = motion;
      else delete wrap.dataset.motion;
      // Knobs only: a select or a checkbox has no travel to draw a needle on.
      // The drawn eq's hidden inputs carry a `_motion` sink instead (eqDraw.js).
      if ((el._knob || el._motion) && (motion === "mod" || motion === "aut")) {
        moving.push({ el, kind: motion, key: motion === "mod" ? tg.lfo : tg.auto });
      }
    }
  }
  t._motionCtls = moving;
  refreshPanelBadges(t);
}

// ── what is on behind a panel button, shown on the track ────────────────────
// Every sound-shaping panel lives behind a button and opens as a modal, so a
// track with a delay on it, an LFO on the cutoff and a sidechain ducking it
// looked exactly like one with nothing on it until all seven were opened in
// turn. Each entry says what, in the track's own state, counts as that panel
// doing something. Two things follow from the answer:
//
// - the button gets `data-on` (a count) and a tooltip naming what is on;
// - the panel is shown INLINE on the track, with only the rows that are on
//   (`is-live` on the panel and on the rows; style.css hides the rest, scoped
//   to `.sq-track` so the same panel opened as a modal is the whole panel
//   again). Nothing is moved or copied: the panel stays where the markup put
//   it, so every `panel.querySelector` in the app still finds its controls,
//   and the modal goes on reparenting the same element.
//
// The rules are the panels' own: a stage is "on" by the same level the rack
// wires it into the chain on; the filter is on when it has been closed at all
// or given resonance; the compressor when its switch is; the mod matrix and
// the lanes when an entry is enabled. A lane that exists but is switched off
// does not count, matching the dimmed dot on its label. The lanes stay a badge
// only — a per-step grid is not a row of knobs — so their entry has no panel.
// The envelope is the one non-toggle exception: its amount knob passes
// through 0 mid-drag like an fx stage's wet knob does, so it is sticky the
// same way (fxShown, keyed "env") and comes off only through its own × —
// wired in renderTrack, beside the fx rack's.
/**
 * Which rack stages a track shows inline, which is deliberately NOT the same
 * question as which are on. A wet knob passes through 0 in the middle of a
 * gesture, and a row that vanished at that moment took the knob being dragged
 * with it — so once a stage has been engaged it stays on the track, at
 * whatever level, until the × on its row says otherwise (wireFxPanel, which
 * zeroes the level and removes it from here in one move).
 *
 * Live UI state, never serialized: a song that comes back shows the stages
 * that are doing something and the set is rebuilt from those, which is why
 * `syncTrackSoundUI` clears it — a sound arriving from a session, a patch or a
 * p-lock recall brings its own answer.
 * @param {Track} t @returns {Set<string>}
 */
export function fxShown(t) {
  return t._fxShown || (t._fxShown = new Set());
}

// `noTotal`: left out of the phone's "more" button sum, which hides the
// buttons that are NOT in sight there — env and comp. filter, fx, eq, mod and
// aut sit in the quick row under the head with dots of their own, and the
// generators' buttons are in the head.
const PANEL_BADGES = [
  { sel: ".sq-track__filter", panel: "_filterPanelEl", modal: "_filterModal", noTotal: true, on: (t) => {
      const f = t.filter || {};
      const on = [];
      if ((f.type || "lowpass") !== "lowpass") on.push(f.type);
      if ((f.cutoff ?? 1) < 0.999) on.push("cutoff");
      if ((f.reson ?? 0) > 0) on.push("resonance");
      return on;
    } },
  { sel: ".sq-track__env", panel: "_envPanelEl", modal: "_envModal",
    on: (t) => ((t.filter?.env ?? 0) > 0 ? ["envelope → cutoff"] : []),
    // Sticky like an fx stage (fxShown, reused — "env" can't collide with a
    // stage key): dragging the amount through 0 is mid-gesture, and the panel
    // vanishing there would take the knob with it. Only the × row-button
    // (wired in renderTrack) turns it off for real.
    rows: (panel, on, t) => {
      const shown = fxShown(t);
      if (on.length) shown.add("env");
      return shown.has("env");
    } },
  // No `modal`: the fx button opens a picker of names, not this panel, so the
  // inline view stays live behind it and follows each pick.
  { sel: ".sq-track__fx", panel: "_fxPanelEl", noTotal: true,
    on: (t) => fxChainOrder(t.fxConfig).filter(k => fxStageLevel(t.fxConfig, k) > 0),
    label: (k) => fxIdLabel(k),
    // Only the stages this track SHOWS. Shown is not the same as on — see
    // fxShown. glide and amp have no level, so they show once they are off
    // neutral (or picked), and stay, like a stage, until their ×.
    rows: (panel, on, t) => {
      const shown = fxShown(t);
      for (const k of on) shown.add(k);
      if ((t.glide ?? 0) > 0) shown.add("glide");
      const amp = t.fxConfig?.amp;
      if (amp && (Math.abs((amp.preamp ?? 0.5) - 0.5) > 1e-3 || Math.abs((amp.level ?? 0.5) - 0.5) > 1e-3)) shown.add("amp");
      // A stage in the chain's order was put on the track and stays until its
      // ×; an instance is on the track for as long as it exists.
      const order = Array.isArray(t.fxConfig?.order) ? t.fxConfig.order : [];
      let any = false;
      for (const row of panel.querySelectorAll(".sq-fx__row[data-fx]")) {
        const id = row.dataset.fxId;
        const live = id ? isFxInstanceId(id) && !!t.fxConfig?.[id] : (shown.has(row.dataset.fx) || order.includes(row.dataset.fx));
        row.classList.toggle("is-live", live);
        any ||= live;
      }
      return any;
    } },
  { sel: ".sq-track__eq", panel: "_eqPanelEl", modal: "_eqModal", noTotal: true,
    // A band counts when it is cut or boosted, or when something moves it: a
    // swept band at 0dB is still the reason to see the curve.
    on: (t) => EQ_BANDS.map(b => b.key).filter(b => Math.abs(t.eq?.[b] ?? 0) >= 0.5
      || EQ_KEYS.some(k => splitEqKey(k).band.key === b
        && (t.lfoConfig?.[`eq_${k}`]?.enabled || t.automation?.[`eq.${k}`]?.enabled))) },
  { sel: ".sq-track__comp", panel: "_compPanelEl", modal: "_compModal", on: (t) => {
      if (!t.comp?.enabled) return [];
      const src = t.comp.source;
      if (!src || src === "self") return ["self"];
      const from = state.tracks.find(x => String(x.id) === String(src));
      return [from ? `sidechain from ${from.name || "track"}` : "sidechain"];
    } },
  { sel: ".sq-track__mod", panel: "_modPanelEl", modal: "_modModal", noTotal: true,
    on: (t) => Object.keys(t.lfoConfig || {}).filter(k => t.lfoConfig[k]?.enabled),
    label: (k) => lfoLabel(k),
    // Each enabled LFO gets its own row-turned-card, like a rack stage — a row
    // left in the DOM after its "on" checkbox was flipped off (the checkbox
    // toggles `enabled` without removing the row; only the × does that) is
    // exactly the state a bypassed fx stage is in, so it drops out the same way.
    rows: (panel, on, t) => {
      const live = new Set(on);
      for (const row of panel.querySelectorAll(".sq-lfo__row[data-key]")) {
        row.classList.toggle("is-live", live.has(row.dataset.key));
      }
      return live.size > 0;
    } },
  // The two generators are cards while they are LIVE, which is the whole of
  // "on" for them: a ring that is not generating is a picture of nothing, and
  // its knobs have nothing to drive. The panel is the card (one panel, one
  // card, like the filter's), shown by `.sq-track__live` beside the rest. Not
  // counted in the "more" button's sum: these buttons sit in the head, not in
  // the track menu that button opens.
  { sel: ".track-euclid", panel: "_euclidPanelEl", modal: "_euclidModal", noTotal: true,
    on: (t) => (t.euclid?.on ? ["live"] : []) },
  { sel: ".track-chance", panel: "_chancePanelEl", modal: "_chanceModal", noTotal: true,
    on: (t) => (t.chance?.on ? ["live"] : []) },
  { sel: ".track-weave", panel: "_weavePanelEl", modal: "_weaveModal", noTotal: true,
    on: (t) => (t.weave?.on ? ["live"] : []) },
  { sel: ".track-aut", noTotal: true,
    on: (t) => Object.keys(t.automation || {}).filter(k => t.automation[k]?.enabled),
    label: (k) => { const l = lfoForAuto(k); return l ? lfoLabel(l) : autoLabel(k); } },
];

/**
 * Stamp each panel button with what is switched on behind it, and show those
 * controls inline on the track. Cheap (a handful of object walks, a class
 * toggle per fx row), so it is called from `refreshParamIndicators` — which
 * already runs after anything that touches the mod matrix or the lanes — and
 * from the panels' own input events for the filter / env / fx / eq / comp
 * values, which change through setters that know nothing about indicators.
 *
 * The buttons are looked up through `t._panelBtns` (stashed by renderTrack)
 * rather than under `t.el`, because the mobile track menu reparents them into
 * its modal, and a badge that went dark whenever that menu was open would be
 * wrong exactly when it was being looked at. A panel currently open as a modal
 * is left alone — the modal owns its `hidden` and shows the whole thing — and
 * the modal's close calls back here to put the inline view back.
 * @param {Track} t
 */
export function refreshPanelBadges(t) {
  if (!t?.el) return;
  if (deferred("badges", t, () => { if (t.el?.isConnected) refreshPanelBadges(t); })) return;
  syncNamRig(t);
  let total = 0;
  for (const b of PANEL_BADGES) {
    let on;
    try { on = b.on(t) || []; } catch { on = []; }
    if (!b.noTotal) total += on.length;
    const btn = t._panelBtns?.[b.sel] || t.el.querySelector(b.sel);
    if (btn) {
      if (btn.dataset.baseTitle == null) btn.dataset.baseTitle = btn.title || "";
      if (on.length) {
        btn.dataset.on = String(on.length);
        const names = b.label ? on.map(b.label) : on;
        btn.title = (btn.dataset.baseTitle ? btn.dataset.baseTitle + "\n" : "") + "on: " + names.join(", ");
      } else {
        delete btn.dataset.on;
        btn.title = btn.dataset.baseTitle;
      }
    }
    const panel = b.panel ? t[b.panel] : null;
    if (!panel || (b.modal && t[b.modal])) continue;
    // `rows` picks which of the panel's rows are shown inline and answers
    // whether any survived, because for the rack "on" and "shown" are two
    // different questions (fxShown).
    const live = b.rows ? b.rows(panel, on, t) : on.length > 0;
    panel.classList.toggle("is-live", live);
    panel.hidden = !live;
  }
  // The mobile "more" button hides env / comp behind it, so it carries their
  // sum (the rest are `noTotal`, above).
  const more = t._trackMoreBtn;
  if (more) {
    if (total) more.dataset.on = String(total);
    else delete more.dataset.on;
  }
}

// Sliders, selects and toggles only: text and number fields keep the browser's
// own menu, which is where cut/paste lives.
export const CONTROL_SEL = "select, input[type=range], input[type=checkbox]";

/**
 * The parameter control an event landed on. A knob's label is a bigger target
 * than the knob, so aiming at the word "harm" has to count as aiming at the
 * control — otherwise the right-click menu looks broken (you get Chrome's
 * "Look Up harm" instead). Shared by that menu and by the macro pads' learn
 * mode, so the two agree on what counts as touching a parameter.
 */
export function controlFromEventTarget(target) {
  if (!(target instanceof Element)) return null;
  if (target.matches(CONTROL_SEL)) return target;
  // The field that wraps the control, then the label. In that order: the volume
  // field puts its label beside a wrapper div rather than around the slider, so
  // starting from the label would find nothing.
  for (const sel of [".sq-field, .sq-fx__ctl, .sq-contagion__f, .sq-hexop__f", "label"]) {
    const inside = target.closest(sel)?.querySelector(CONTROL_SEL);
    if (inside) return inside;
  }
  // Row headings ("filter 1", "unison", "play") sit beside the control they name.
  const heading = target.closest("label, span");
  const beside = heading?.nextElementSibling;
  return beside?.matches?.(CONTROL_SEL) ? beside : null;
}

/** The track that owns a control — panels are reparented into modals, so this
 *  walks to the nearest element stamped with a track id (see renderTrack). */
export function trackForControl(el) {
  const host = el?.closest?.("[data-track-id]");
  if (!host) return null;
  const id = Number(host.dataset.trackId);
  return state.tracks.find(t => t.id === id) || null;
}

/** The mod/automation targets behind a control element, or null if it has none. */
export function targetsForControl(el) {
  if (!el || !el.classList) return null;
  for (const cls of el.classList) {
    const hit = CONTROL_TARGETS[cls];
    if (hit) return hit;
    // A copy's control: its stage's targets, with the copy's number.
    if (cls.startsWith("fxi-")) {
      const base = CONTROL_TARGETS["fx" + cls.slice(3)];
      const id = el.closest(".sq-fx__row[data-fx-id]")?.dataset.fxId;
      const n = id?.split("#")[1];
      if (base && n) return { lfo: base.lfo ? `${base.lfo}#${n}` : null, auto: base.auto ? `${base.auto}#${n}` : null };
    }
  }
  return null;
}
