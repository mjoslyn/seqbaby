// No DOM, no Tone, no woscillators: this module is importable from Node, which
// is what lets songBuilder.js and the tests under test/ read the target tables.
// (`wosc` used to be read off window here; it lives in voices.js now.)
import {
  BASS_MOD_KEYS, BASS_MOD_LABELS, BASS_MOD_RANGE,
  HEXOP_MOD_KEYS, HEXOP_MOD_LABELS, HEXOP_MOD_RANGE,
  GUITAR_MOD_KEYS, GUITAR_MOD_LABELS, GUITAR_MOD_RANGE,
  SUB_MOD_KEYS, SUB_MOD_LABELS, SUB_MOD_RANGE,
  DRONE_MOD_KEYS, DRONE_MOD_LABELS, DRONE_MOD_RANGE,
  VOX_MOD_KEYS, VOX_MOD_LABELS, VOX_MOD_RANGE,
  LANCET_MOD_KEYS, LANCET_MOD_LABELS, LANCET_MOD_RANGE,
  HALO_MOD_KEYS, HALO_MOD_LABELS, HALO_MOD_RANGE,
  SIEGE_MOD_KEYS, SIEGE_MOD_LABELS, SIEGE_MOD_RANGE,
  SQUALL_MOD_KEYS, SQUALL_MOD_LABELS, SQUALL_MOD_RANGE,
  FOUNDRY_MOD_KEYS, FOUNDRY_MOD_LABELS, FOUNDRY_MOD_RANGE,
  LADDER_TARGET_KEYS, LADDER_MOD_LABELS, LADDER_MOD_RANGE,
  ORACLE_MOD_KEYS, ORACLE_MOD_LABELS, ORACLE_MOD_RANGE,
  AURORA_MOD_KEYS, AURORA_MOD_LABELS, AURORA_MOD_RANGE,
  HELLSINE_MOD_KEYS, HELLSINE_MOD_LABELS, HELLSINE_MOD_RANGE,
  CARTRIDGE_MOD_KEYS, CARTRIDGE_MOD_LABELS, CARTRIDGE_MOD_RANGE,
  GLOSS_MOD_KEYS, GLOSS_MOD_LABELS, GLOSS_MOD_RANGE,
  CREATURE_MOD_KEYS, CREATURE_MOD_LABELS, CREATURE_MOD_RANGE,
  MANIFOLD_MOD_KEYS, MANIFOLD_MOD_LABELS, MANIFOLD_MOD_RANGE,
  LEVIATHAN_MOD_KEYS, LEVIATHAN_MOD_LABELS, LEVIATHAN_MOD_RANGE,
  TRELLIS_MOD_KEYS, TRELLIS_MOD_LABELS, TRELLIS_MOD_RANGE,
  VOICE_FILTER_MODS, BREATH_MOD_KEYS, BREATH_MOD_LABELS, BREATH_MOD_RANGE,
} from "./engineData.js";
import { CHANCE_MOD_KEYS, CHANCE_MOD_LABELS } from "./chanceGen.js";
import { staticEngineByKey } from "./engineData.js";
import { WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, workletKnobLabel, workletStageKnobs } from "./fxStageSpecs.js";
import { EQ_KEYS, EUCLID_MOD_KEYS, EUCLID_MOD_LABELS, NAM_KNOBS, NAM_KNOB_LABELS, PRISM_KNOBS, PRISM_KNOB_LABELS, REPEAT_KNOBS, REPEAT_KNOB_LABELS, FUZZGUN_KNOBS, FUZZGUN_KNOB_LABELS, VOCODER_KNOBS, VOCODER_KNOB_LABELS, eqFromUnit, eqKeyLabel, eqRange, eqToUnit, splitEqKey } from "./soundDefaults.js";
import { shaperPreampGain } from "./curves.js";

export const STEPS_PER_BAR = 16;

/**
 * The rest of a namespaced key, after its prefix. The engine prefixes are
 * spelled once here rather than counted into a `slice(n)` at each call site:
 * the emulator rename grew `virus_`/`dx7_` into `contagion_`/`hexop_` and the
 * hand-counted offsets stayed behind, which silently unhooked every contagion
 * and hexop panel control from its AudioParam.
 * @param {string} key @param {string} prefix @returns {string}
 */
export function afterPrefix(key, prefix) { return key.slice(prefix.length); }

// ---- the eq's targets ------------------------------------------------------
// One list, three namespaces, as the emulators' panels are: every eq key
// (EQ_KEYS: a band's gain, `<band>Freq`, a bell's `<band>Q`) is the control
// `.p-eq-<key>`, the LFO target `eq_<key>` and the lane `eq.<key>`. Any track
// has an eq, so none of them is gated on the engine. They drive the band's
// BiquadFilterNode and never `t.eq`: the panel stays the base, as the slider
// does for every other target.
export const EQ_LFO_KEYS = EQ_KEYS.map(k => `eq_${k}`);
export const EQ_AUTO_KEYS = EQ_KEYS.map(k => `eq.${k}`);
const EQ_LFO_SET = new Set(EQ_LFO_KEYS), EQ_AUTO_SET = new Set(EQ_AUTO_KEYS);
/** The eq key an `eq_` / `eq.` target names, or null. */
export function eqKeyOfTarget(key) {
  const k = typeof key === "string" && (EQ_LFO_SET.has(key) || EQ_AUTO_SET.has(key)) ? key.slice(3) : null;
  return k && splitEqKey(k) ? k : null;
}
/** The eq's frequency and Q targets: their travel is in octaves, so they take
 *  the curved LFO path (see CURVED_LFO_KEYS). The gains are linear in dB. */
const EQ_CURVED_LFO_KEYS = EQ_LFO_KEYS.filter(k => splitEqKey(k.slice(3)).field !== "gain");

// Coarse mobile/touch detection — used to widen the transport lookahead and
// throttle meter painting where the main thread is more easily starved.
export const LFO_KEYS = [
  // Volume + instrument params first so they lead the picker.
  "vol",
  "harm", "timb", "morph", "decay",
  "osc1", "osc2", "osc3", "osc4", "ultra", "fm", "noise",
  // Filter
  "cutoff", "reson",
  // The eq: every band's gain, frequency and (bells) Q.
  ...EQ_LFO_KEYS,
  // FX wets/amts (short keys preserved for backward compat).
  "fuzz", "delay", "verb",
  "vinyl", "cassette", "ringmod", "shaper", "crush", "autowah", "chorus", "phaser", "pitch",
  "vocoder", "repeat", "fuzzgun", "prism", "nam", "pan",
  // FX sub-params with AudioParam / Signal targets (audio-rate modable).
  "fuzz_drive", "fuzz_tone", "fuzz_level",
  "vinyl_warmth",
  "shaper_preamp",
  "ring_freq",
  "crush_bits", "crush_rate",
  "chorus_rate", "chorus_depth",
  "phaser_rate",
  "delay_time", "delay_fbk",
  ...VOCODER_KNOBS.map(k => `vocoder_${k}`),
  ...REPEAT_KNOBS.map(k => `repeat_${k}`),
  ...FUZZGUN_KNOBS.map(k => `fuzzgun_${k}`),
  ...WORKLET_STAGE_KEYS.flatMap(s => [s, ...workletStageKnobs(s).map(k => `${s}_${k}`)]),
  ...PRISM_KNOBS.map(k => `prism_${k}`),
  ...NAM_KNOBS.map(k => `nam_${k}`),
  // FX sub-params modulated via setter-driven LFO (no AudioParam target).
  "vinyl_wow",
  "cassette_flutter", "cassette_sat",
  "shaper_amt",
  "autowah_sens", "autowah_range",
  "phaser_depth",
  "pitch_semi",
  "reverb_decay",
  // Wavetable wave-scan window (setter-driven too — the scan config isn't an AudioParam).
  "wt_scan_start", "wt_scan_range",
  // Granular grain controls (setter-driven; each grain reads them as it's scheduled).
  "gran_speed", "gran_pitch", "gran_window", "gran_jitter", "gran_detune", "gran_pan",
  // Euclid's three counts (setter-driven; the generator reads them at step
  // time). Only on a track with live euclid running — see canModulate.
  "euclid_pulses", "euclid_steps", "euclid_rotate",
  // A deck's wet / dry into the master fx bus (signal.js's feed): only on the
  // track that owns one, while there is a master fx bus (canModulate).
  "mfx",
  // A track's send into the first four buses of its deck (signal.js): only
  // where there is such a bus for the track to send to (canModulate).
  "send1", "send2", "send3", "send4",
  // The chance generator's six — the ones the machine puts under CV (chance.js).
  // Setter-driven too, and only while it is the thing making the part.
  ...CHANCE_MOD_KEYS.map(k => `chance_${k}`),
  // Silverbox panel controls outside the four timbre sliders. Real AudioParams on
  // the worklet node, so these take the normal audio-rate path.
  "silverbox_accent", "silverbox_tune",
  // Contagion panel controls outside the four sliders — AudioParams too.
  "contagion_pw", "contagion_fm", "contagion_ring", "contagion_unidet",
  "contagion_cut2", "contagion_bal", "contagion_sat", "contagion_envamt",
  "contagion_osc2semi", "contagion_osc2det", "contagion_unispread",
  "contagion_atk", "contagion_sus", "contagion_rel",
  "contagion_shape2", "contagion_pw2", "contagion_reso2", "contagion_slope",
  "contagion_fatk", "contagion_fdec", "contagion_fsus", "contagion_frel", "contagion_fslope",
  // Hexop: the globals, then every control of all six operators. Generated from
  // the one list in hexop.js — 56 keys is too many to keep in step by hand, and
  // the picker only ever shows them on a hexop track (see canModulate).
  ...HEXOP_MOD_KEYS.map(k => `hexop_${k}`),
  // Electric guitar: the rig's own controls — where the string is picked, which
  // pickup reads it, and every knob on the amp. Generated from the one list in
  // guitar.js, and only offered on a guitar track (see canModulate).
  ...GUITAR_MOD_KEYS.map(k => `gtr_${k}`),
  // Electric bass: the right hand, the parallel dirt, and the amp. Guitar only
  // in spirit — see canModulate for the gate.
  ...BASS_MOD_KEYS.map(k => `bas_${k}`),
  // Sub bass: the oscillator, the drop, the harmonics path and the output
  // stage. Sub only — see canModulate.
  ...SUB_MOD_KEYS.map(k => `sub_${k}`),
  // Drone: the equation oscillator's trims, the filter, its LFO, the delay and
  // the cloud. Drone only — see canModulate.
  ...DRONE_MOD_KEYS.map(k => `drone_${k}`),
  // Vox: the voice, the vibrato, the choir and the consonants. Vox only.
  ...VOX_MOD_KEYS.map(k => `vox_${k}`),
  // Lancet: the tune, the velocity amount and the randomizer's amounts. Lancet only.
  ...LANCET_MOD_KEYS.map(k => `lancet_${k}`),
  // Halo: the tune, the velocity amount, the stick, the bloom, the width and
  // the variation. Halo only.
  ...HALO_MOD_KEYS.map(k => `halo_${k}`),
  // Siege: the kick's tune and velocity floor. Siege only.
  ...SIEGE_MOD_KEYS.map(k => `siege_${k}`),
  // Squall: the whole panel. Squall only.
  ...SQUALL_MOD_KEYS.map(k => `squall_${k}`),
  ...FOUNDRY_MOD_KEYS.map(k => `foundry_${k}`),
  // Ladder: the envelope, the modulation, the patch knobs, drift, tune and osc 2's
  // detune. Ladder only.
  ...LADDER_TARGET_KEYS.map(k => `ladder_${k}`),
  // Oracle: VCO 1's shape, the widths, the slop, the chorus, the envelope. Oracle only.
  ...ORACLE_MOD_KEYS.map(k => `oracle_${k}`),
  // Aurora: the swarm, the swell's times, the motion, the space. Aurora only.
  ...AURORA_MOD_KEYS.map(k => `aurora_${k}`),
  // Hellsine: the dive, crush, chaos, bias, gate, width, the envelope. Hellsine only.
  ...HELLSINE_MOD_KEYS.map(k => `hellsine_${k}`),
  // Cartridge: the channels, the sweep, the vibrato, the echo, the envelope.
  ...CARTRIDGE_MOD_KEYS.map(k => `cartridge_${k}`),
  // Gloss: the plastic, bend, climb, vowel, filter, finish, envelope.
  ...GLOSS_MOD_KEYS.map(k => `gloss_${k}`),
  // Creature: how the flock moves, when it calls, what it sounds like.
  ...CREATURE_MOD_KEYS.map(k => `creature_${k}`),
  ...MANIFOLD_MOD_KEYS.map(k => `manifold_${k}`),
  ...LEVIATHAN_MOD_KEYS.map(k => `leviathan_${k}`),
  // Trellis: the spread time, the bass, the width, the envelope. Trellis only.
  ...TRELLIS_MOD_KEYS.map(k => `trellis_${k}`),
  // Breath: the body, the breath, the pitch, the section. Breath only.
  ...BREATH_MOD_KEYS.map(k => `breath_${k}`),
  // The filters inside a voice (voiceFilter.js), each its own engine only.
  ...VOICE_FILTER_MODS.map(m => `${m.ns}_${m.k}`),
];
// How much each target swings per unit of depth:
//  - 0..1 unit params: amp = depth/2 (swings ±0.5)
//  - cutoff: depth*3000 Hz
//  - reson: depth*10 (Q units)
// Display labels for the mod picker — underscore keys show as "foo bar".
export const LFO_LABELS = {
  euclid_pulses: "euclid pulses", euclid_steps: "euclid cycle", euclid_rotate: "euclid rotate",
  mfx: "master fx wet",
  send1: "send to bus 1", send2: "send to bus 2", send3: "send to bus 3", send4: "send to bus 4",
  ...Object.fromEntries(CHANCE_MOD_KEYS.map(k => [`chance_${k}`, CHANCE_MOD_LABELS[k]])),
  vol: "volume", cutoff: "filter cutoff", reson: "filter reson",
  ...Object.fromEntries(EQ_LFO_KEYS.map(k => [k, eqKeyLabel(k.slice(3))])),
  fuzz: "fuzz wet", delay: "delay wet", verb: "reverb wet", pan: "pan",
  vinyl: "vinyl wet", cassette: "cassette wet", ringmod: "ring mod wet",
  shaper: "shaper wet", shaper_amt: "shaper amt",
  crush: "crush wet", autowah: "auto-wah wet", chorus: "chorus wet",
  phaser: "phaser wet", pitch: "pitch shift wet",
  vocoder: "vocoder wet",
  ...Object.fromEntries(VOCODER_KNOBS.map(k => [`vocoder_${k}`, VOCODER_KNOB_LABELS[k]])),
  repeat: "repeat wet",
  ...Object.fromEntries(REPEAT_KNOBS.map(k => [`repeat_${k}`, REPEAT_KNOB_LABELS[k]])),
  fuzzgun: "fuzz gun wet",
  ...Object.fromEntries(FUZZGUN_KNOBS.map(k => [`fuzzgun_${k}`, FUZZGUN_KNOB_LABELS[k]])),
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [[s, `${WORKLET_STAGE_SPECS[s].label} wet`], ...workletStageKnobs(s).map(k => [`${s}_${k}`, workletKnobLabel(s, k)])])),
  prism: "prism wet",
  ...Object.fromEntries(PRISM_KNOBS.map(k => [`prism_${k}`, PRISM_KNOB_LABELS[k]])),
  nam: "nam wet",
  ...Object.fromEntries(NAM_KNOBS.map(k => [`nam_${k}`, NAM_KNOB_LABELS[k]])),
  fuzz_drive: "fuzz drive", fuzz_tone: "fuzz tone", fuzz_level: "fuzz level",
  vinyl_warmth: "vinyl warmth", vinyl_wow: "vinyl wow",
  shaper_preamp: "shaper preamp",
  cassette_flutter: "cassette flutter", cassette_sat: "cassette sat",
  ring_freq: "ring mod freq",
  crush_bits: "crush bits", crush_rate: "crush rate",
  autowah_sens: "auto-wah sens", autowah_range: "auto-wah range",
  chorus_rate: "chorus rate", chorus_depth: "chorus depth",
  phaser_rate: "phaser rate", phaser_depth: "phaser depth",
  pitch_semi: "pitch shift semi",
  wt_scan_start: "wave scan start", wt_scan_range: "wave scan range",
  gran_speed: "grain speed", gran_pitch: "grain pitch",
  gran_window: "grain window", gran_jitter: "grain jitter",
  gran_detune: "grain detune", gran_pan: "grain pan",
  silverbox_accent: "silverbox accent", silverbox_tune: "silverbox tune",
  contagion_pw: "contagion pulse width", contagion_fm: "contagion fm",
  contagion_ring: "contagion ring mod", contagion_unidet: "contagion unison detune",
  contagion_cut2: "contagion cutoff 2", contagion_bal: "contagion filter balance",
  contagion_sat: "contagion saturation", contagion_envamt: "contagion env amount",
  contagion_osc2semi: "contagion osc2 semi", contagion_osc2det: "contagion osc2 detune",
  contagion_unispread: "contagion unison spread",
  contagion_atk: "contagion attack", contagion_sus: "contagion sustain", contagion_rel: "contagion release",
  contagion_shape2: "contagion osc2 shape", contagion_pw2: "contagion osc2 pulse width",
  contagion_reso2: "contagion resonance 2", contagion_slope: "contagion sustain slope",
  contagion_fatk: "contagion filter attack", contagion_fdec: "contagion filter decay",
  contagion_fsus: "contagion filter sustain", contagion_frel: "contagion filter release",
  contagion_fslope: "contagion filter sustain slope",
  delay_time: "delay time", delay_fbk: "delay fbk",
  reverb_decay: "reverb decay",
  ...Object.fromEntries(HEXOP_MOD_KEYS.map(k => [`hexop_${k}`, HEXOP_MOD_LABELS[k]])),
  ...Object.fromEntries(GUITAR_MOD_KEYS.map(k => [`gtr_${k}`, GUITAR_MOD_LABELS[k]])),
  ...Object.fromEntries(BASS_MOD_KEYS.map(k => [`bas_${k}`, BASS_MOD_LABELS[k]])),
  ...Object.fromEntries(SUB_MOD_KEYS.map(k => [`sub_${k}`, SUB_MOD_LABELS[k]])),
  ...Object.fromEntries(DRONE_MOD_KEYS.map(k => [`drone_${k}`, DRONE_MOD_LABELS[k]])),
  ...Object.fromEntries(VOX_MOD_KEYS.map(k => [`vox_${k}`, VOX_MOD_LABELS[k]])),
  ...Object.fromEntries(LANCET_MOD_KEYS.map(k => [`lancet_${k}`, LANCET_MOD_LABELS[k]])),
  ...Object.fromEntries(HALO_MOD_KEYS.map(k => [`halo_${k}`, HALO_MOD_LABELS[k]])),
  ...Object.fromEntries(SIEGE_MOD_KEYS.map(k => [`siege_${k}`, SIEGE_MOD_LABELS[k]])),
  ...Object.fromEntries(SQUALL_MOD_KEYS.map(k => [`squall_${k}`, SQUALL_MOD_LABELS[k]])),
  ...Object.fromEntries(FOUNDRY_MOD_KEYS.map(k => [`foundry_${k}`, FOUNDRY_MOD_LABELS[k]])),
  ...Object.fromEntries(LADDER_TARGET_KEYS.map(k => [`ladder_${k}`, LADDER_MOD_LABELS[k]])),
  ...Object.fromEntries(ORACLE_MOD_KEYS.map(k => [`oracle_${k}`, ORACLE_MOD_LABELS[k]])),
  ...Object.fromEntries(AURORA_MOD_KEYS.map(k => [`aurora_${k}`, AURORA_MOD_LABELS[k]])),
  ...Object.fromEntries(HELLSINE_MOD_KEYS.map(k => [`hellsine_${k}`, HELLSINE_MOD_LABELS[k]])),
  ...Object.fromEntries(CARTRIDGE_MOD_KEYS.map(k => [`cartridge_${k}`, CARTRIDGE_MOD_LABELS[k]])),
  ...Object.fromEntries(GLOSS_MOD_KEYS.map(k => [`gloss_${k}`, GLOSS_MOD_LABELS[k]])),
  ...Object.fromEntries(CREATURE_MOD_KEYS.map(k => [`creature_${k}`, CREATURE_MOD_LABELS[k]])),
  ...Object.fromEntries(MANIFOLD_MOD_KEYS.map(k => [`manifold_${k}`, MANIFOLD_MOD_LABELS[k]])),
  ...Object.fromEntries(LEVIATHAN_MOD_KEYS.map(k => [`leviathan_${k}`, LEVIATHAN_MOD_LABELS[k]])),
  ...Object.fromEntries(TRELLIS_MOD_KEYS.map(k => [`trellis_${k}`, TRELLIS_MOD_LABELS[k]])),
  ...Object.fromEntries(BREATH_MOD_KEYS.map(k => [`breath_${k}`, BREATH_MOD_LABELS[k]])),
  ...Object.fromEntries(VOICE_FILTER_MODS.map(m => [`${m.ns}_${m.k}`, m.label])),
};
export const lfoLabel = (k) => {
  const inst = splitFxInstanceKey(k);
  if (inst) return `${LFO_LABELS[inst.base] ?? inst.base} (${inst.n})`;
  return LFO_LABELS[k] ?? k;
};
export const LFO_AMP_SCALE = {
  vol: 1, harm: 1, timb: 1, morph: 1, decay: 1, mfx: 1, send1: 1, send2: 1, send3: 1, send4: 1,
  // cutoff and ring_freq are exponential (see cutoffToHz / applyRingMod's log
  // map): a fixed Hz swing summed onto the native AudioParam covers a
  // different fraction of the knob depending on where the base sits, so
  // depth 100% can't be made to hit the slider's ceiling from an arbitrary
  // base this way — these two are a known exception to the "depth 100% is
  // peak-to-peak of the full range" rule below.
  cutoff: 6000,   // Hz
  reson: 19.5,             // Q 0.5..20 (resonToQ) — full span, so depth 1 swings the whole knob
  // An eq band's gain in dB, its full ±18. The frequencies and Qs are curved
  // (below) and swing their travel in octaves, so their scale is 1.
  ...Object.fromEntries(EQ_LFO_KEYS.map(k => {
    const [lo, hi] = eqRange(k.slice(3));
    return [k, splitEqKey(k.slice(3)).field === "gain" ? hi - lo : 1];
  })),
  fuzz: 1, delay: 1, verb: 1,
  pan: 2,   // the knob's 0..1 is the panner's -1..1
  vinyl: 1, cassette: 1, ringmod: 1, shaper: 1, crush: 1, autowah: 1, chorus: 1, phaser: 1, pitch: 1,
  // The prism's mix and every knob on it are 0..1 AudioParams.
  prism: 1, ...Object.fromEntries(PRISM_KNOBS.map(k => [`prism_${k}`, 1])),
  // So are the repeat stage's, the discrete ones included (they pick from lists).
  repeat: 1, ...Object.fromEntries(REPEAT_KNOBS.map(k => [`repeat_${k}`, 1])),
  fuzzgun: 1, ...Object.fromEntries(FUZZGUN_KNOBS.map(k => [`fuzzgun_${k}`, 1])),
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [[s, 1], ...workletStageKnobs(s).map(k => [`${s}_${k}`, 1])])),
  vocoder: 1, ...Object.fromEntries(VOCODER_KNOBS.map(k => [`vocoder_${k}`, 1])),
  // And the NAM stage's (nam.js): the mix around it, every knob 0..1.
  nam: 1, ...Object.fromEntries(NAM_KNOBS.map(k => [`nam_${k}`, 1])),
  // fx sub-params (audio-rate AudioParam targets). Each is the control's own
  // full native-unit span (see applyFuzz / applyChorus / etc. in fxRack.js),
  // so depth 1 is peak-to-peak of the whole knob — same convention as the
  // 0..1 controls below, just in the AudioParam's own units.
  fuzz_drive: 30,         // gain 1..31 (drive path gain is 1+drive*30)
  fuzz_tone: 7800,        // Hz 200..8000 around the tone filter cutoff
  fuzz_level: 0.9,        // gain 0..0.9
  // vinylLP.frequency is 18000 - amount*(18000-(9000-warmth*7200)) — the
  // warmth→Hz slope scales with the vinyl amount knob too, so 7200 (its
  // slope at amount 1, full wet) only reaches the true floor/ceiling there;
  // at a lower amount the same depth covers proportionally less.
  vinyl_warmth: 7200,     // Hz, at amount 1 (see above)
  shaper_preamp: 6,       // swing on shaperPreamp.gain (unit gain ~0.25..8; curved like cutoff, see above)
  ring_freq: 1500,        // Hz (curved like cutoff, see above)
  crush_bits: 15,          // bits 1..16, full span
  crush_rate: 1,           // converter clock, on its own 0..1 knob
  chorus_rate: 4.9,        // Hz 0.1..5, full span
  phaser_rate: 3.95,       // Hz 0.05..4, full span
  delay_time: 0.95,        // seconds 0.05..1, full span
  delay_fbk: 0.95,         // gain 0..0.95, full span
  // fx sub-params modulated via setter LFO (0..1 swing around the user's base value)
  vinyl_wow: 1, cassette_flutter: 1, cassette_sat: 1,
  shaper_amt: 1,
  autowah_sens: 1, autowah_range: 1,
  phaser_depth: 1,
  chorus_depth: 1,
  pitch_semi: 1,
  reverb_decay: 1,
  // silverbox accent is a 0..1 knob; silverbox tune is in semitones, so depth 1 is a
  // half-semitone vibrato either side of wherever the tune slider sits.
  silverbox_accent: 1, silverbox_tune: 1,
  // All 0..1 knobs except cut2, envamt and the two sustain slopes, which are
  // bipolar over the same span.
  contagion_pw: 1, contagion_fm: 1, contagion_ring: 1, contagion_unidet: 1,
  contagion_cut2: 2, contagion_bal: 1, contagion_sat: 1, contagion_envamt: 2,
  // osc2 semi is in semitones over ±24, so depth 1 swings an octave either way.
  contagion_osc2semi: 24,
  contagion_osc2det: 1, contagion_unispread: 1, contagion_atk: 1, contagion_sus: 1, contagion_rel: 1,
  contagion_shape2: 1, contagion_pw2: 1, contagion_reso2: 1, contagion_slope: 2,
  contagion_fatk: 1, contagion_fdec: 1, contagion_fsus: 1, contagion_frel: 1, contagion_fslope: 2,
  // Granular grain controls — 0..1 swing around wherever the slider sits.
  gran_window: 1, gran_jitter: 1, gran_detune: 1, gran_pan: 1,
  // Hexop: each key swings its own control's full span, so an operator's ratio
  // (0..31) sweeps ratios and its level (0..1) sweeps level.
  ...Object.fromEntries(HEXOP_MOD_KEYS.map(k => {
    const [lo, hi] = HEXOP_MOD_RANGE[k];
    return [`hexop_${k}`, hi - lo];
  })),
  // Guitar: same again — the pick and pickup positions live in 0.02..0.5, every
  // amp control in 0..1, and each swings its own span.
  ...Object.fromEntries(GUITAR_MOD_KEYS.map(k => {
    const [lo, hi] = GUITAR_MOD_RANGE[k];
    return [`gtr_${k}`, hi - lo];
  })),
  ...Object.fromEntries(BASS_MOD_KEYS.map(k => {
    const [lo, hi] = BASS_MOD_RANGE[k];
    return [`bas_${k}`, hi - lo];
  })),
  ...Object.fromEntries(SUB_MOD_KEYS.map(k => {
    const [lo, hi] = SUB_MOD_RANGE[k];
    return [`sub_${k}`, hi - lo];
  })),
  ...Object.fromEntries(DRONE_MOD_KEYS.map(k => {
    const [lo, hi] = DRONE_MOD_RANGE[k];
    return [`drone_${k}`, hi - lo];
  })),
  ...Object.fromEntries(VOX_MOD_KEYS.map(k => {
    const [lo, hi] = VOX_MOD_RANGE[k];
    return [`vox_${k}`, hi - lo];
  })),
  ...Object.fromEntries(LANCET_MOD_KEYS.map(k => {
    const [lo, hi] = LANCET_MOD_RANGE[k];
    return [`lancet_${k}`, hi - lo];
  })),
  ...Object.fromEntries(HALO_MOD_KEYS.map(k => {
    const [lo, hi] = HALO_MOD_RANGE[k];
    return [`halo_${k}`, hi - lo];
  })),
  ...Object.fromEntries(SQUALL_MOD_KEYS.map(k => {
    const [lo, hi] = SQUALL_MOD_RANGE[k];
    return [`squall_${k}`, hi - lo];
  })),
  ...Object.fromEntries(FOUNDRY_MOD_KEYS.map(k => {
    const [lo, hi] = FOUNDRY_MOD_RANGE[k];
    return [`foundry_${k}`, hi - lo];
  })),
  ...Object.fromEntries(SIEGE_MOD_KEYS.map(k => {
    const [lo, hi] = SIEGE_MOD_RANGE[k];
    return [`siege_${k}`, hi - lo];
  })),
  ...Object.fromEntries(LADDER_TARGET_KEYS.map(k => {
    const [lo, hi] = LADDER_MOD_RANGE[k];
    return [`ladder_${k}`, hi - lo];
  })),
  ...Object.fromEntries(ORACLE_MOD_KEYS.map(k => {
    const [lo, hi] = ORACLE_MOD_RANGE[k];
    return [`oracle_${k}`, hi - lo];
  })),
  ...Object.fromEntries(AURORA_MOD_KEYS.map(k => {
    const [lo, hi] = AURORA_MOD_RANGE[k];
    return [`aurora_${k}`, hi - lo];
  })),
  ...Object.fromEntries(HELLSINE_MOD_KEYS.map(k => {
    const [lo, hi] = HELLSINE_MOD_RANGE[k];
    return [`hellsine_${k}`, hi - lo];
  })),
  ...Object.fromEntries(CARTRIDGE_MOD_KEYS.map(k => {
    const [lo, hi] = CARTRIDGE_MOD_RANGE[k];
    return [`cartridge_${k}`, hi - lo];
  })),
  ...Object.fromEntries(GLOSS_MOD_KEYS.map(k => {
    const [lo, hi] = GLOSS_MOD_RANGE[k];
    return [`gloss_${k}`, hi - lo];
  })),
  ...Object.fromEntries(CREATURE_MOD_KEYS.map(k => {
    const [lo, hi] = CREATURE_MOD_RANGE[k];
    return [`creature_${k}`, hi - lo];
  })),
  ...Object.fromEntries(MANIFOLD_MOD_KEYS.map(k => {
    const [lo, hi] = MANIFOLD_MOD_RANGE[k];
    return [`manifold_${k}`, hi - lo];
  })),
  ...Object.fromEntries(LEVIATHAN_MOD_KEYS.map(k => {
    const [lo, hi] = LEVIATHAN_MOD_RANGE[k];
    return [`leviathan_${k}`, hi - lo];
  })),
  ...Object.fromEntries(TRELLIS_MOD_KEYS.map(k => {
    const [lo, hi] = TRELLIS_MOD_RANGE[k];
    return [`trellis_${k}`, hi - lo];
  })),
  ...Object.fromEntries(VOICE_FILTER_MODS.map(m => [`${m.ns}_${m.k}`, m.hi - m.lo])),
  ...Object.fromEntries(BREATH_MOD_KEYS.map(k => {
    const [lo, hi] = BREATH_MOD_RANGE[k];
    return [`breath_${k}`, hi - lo];
  })),
};

// ---- the three LFO targets whose knob is exponential, not linear ---------
//
// cutoff, ring_freq and shaper_preamp modulate a real AudioParam via
// cutoffToHz-style curves (signal.js / fxRack.js), so a fixed Hz/gain swing
// summed onto the native param covers a different fraction of the knob
// depending on where the base sits — see LFO_AMP_SCALE's comment on cutoff.
// These three are driven through the setter-LFO path instead (lfo.js): each
// frame, the target knob position is computed the same way every other
// setter key's is (base + depth-scaled shape), then converted through its
// own curve, and only the DIFFERENCE from the curve at the current base is
// summed onto the real AudioParam — so depth 100% reaches the knob's true
// ceiling/floor from wherever the base happens to sit, same as a linear
// control, traded for frame-rate (not audio-rate) resolution.
//
// Duplicated here rather than imported from signal.js / fxRack.js: this
// module has to stay importable from Node, and those two reach into Tone
// and the DOM at load time.
export const CURVED_LFO_KEYS = new Set(["cutoff", "ring_freq", "shaper_preamp", ...EQ_CURVED_LFO_KEYS]);
export const CURVED_LFO_CURVES = {
  cutoff: {                // cutoffToHz (signal.js): 60..20000 Hz, log
    to: (u) => 60 * Math.pow(20000 / 60, u),
    from: (hz) => Math.log(Math.max(1e-6, hz) / 60) / Math.log(20000 / 60),
  },
  ring_freq: {              // applyRingMod (fxRack.js): 20..3000 Hz, log
    to: (u) => 20 * Math.pow(150, u),
    from: (hz) => Math.log(Math.max(1e-6, hz) / 20) / Math.log(150),
  },
  shaper_preamp: {          // shaperPreampGain (curves.js): ~0.25..8x gain
    to: shaperPreampGain,
    from: (g) => (g <= 1 ? (g - 0.25) / 1.5 : 0.5 + Math.log(Math.max(1e-6, g)) / Math.log(8) / 2),
  },
  // An eq band's frequency (20..20000 Hz) and a bell's Q (0.1..18), in octaves.
  ...Object.fromEntries(EQ_CURVED_LFO_KEYS.map(k => {
    const ek = k.slice(3);
    return [k, { to: (u) => eqFromUnit(ek, u), from: (v) => eqToUnit(ek, v) }];
  })),
};

// Non-blocking prompt dialog (browser prompt() halts the transport scheduler)
export const PATTERN_COUNT = 32;
/** How the 32 patterns play: loop the scene, chain the non-empty slots in
 *  order, or play each track's arrangement of blocks (arrangement.js). */
export const PATTERN_MODES = ["repeat", "chain", "arrange"];
/** A stored mode, or repeat for anything that is not one. */
export function patternModeOf(v) { return PATTERN_MODES.includes(v) ? v : "repeat"; }

// Simple sine-blip metronome — accent the downbeat (step 0 of every bar).
export const RATE_MIN = 0.05, RATE_MAX = 20;
export function sliderToRate(v) { return RATE_MIN * Math.pow(RATE_MAX / RATE_MIN, v); }
export function rateToSlider(hz) {
  return Math.log(Math.max(RATE_MIN, hz) / RATE_MIN) / Math.log(RATE_MAX / RATE_MIN);
}

// ---- how long a synced lfo's cycle is ------------------------------------
//
// `cfg.div` is the cycle in BEATS (what rateFromSync divides the beat rate by),
// and these are the values the length knob offers. Ordered shortest first, so a
// rightward turn lengthens the cycle.
//
// Named directly in BEATS, which is the unit `div` already is — the label says
// what the knob is turning rather than a sixteenth-note count the reader has to
// convert back. (For the euclid shape the rate is the RING STEP rate rather than
// the cycle — see lfo.js — so "2 beats" there means each tap lasts two beats.)
//
// The knob is an index into this list rather than a continuous control: a cycle
// length is a menu of musical values, and quantising the drag to the list is
// what keeps it playable.
export const LFO_DIVS = [
  { div: 0.125, label: "1/8 beat" },
  { div: 0.25,  label: "1/4 beat" },
  { div: 0.5,   label: "1/2 beat" },
  { div: 1,     label: "1 beat" },
  { div: 2,     label: "2 beats" },
  { div: 4,     label: "4 beats" },
  { div: 8,     label: "8 beats" },
  { div: 16,    label: "16 beats" },
  { div: 32,    label: "32 beats" },
  { div: 64,    label: "64 beats" },
];

/** Nearest entry for a div in beats — a saved song (or an older one) can hold a
 *  value the list doesn't, and the knob has to land somewhere. Nearest in
 *  RATIO, not difference: these are musical divisions, so 3 belongs with 2, not
 *  with 4. */
export function lfoDivIndex(div) {
  const d = Number(div) > 0 ? Number(div) : 1;
  let best = 0, bestErr = Infinity;
  for (let i = 0; i < LFO_DIVS.length; i++) {
    const err = Math.abs(Math.log(LFO_DIVS[i].div / d));
    if (err < bestErr) { bestErr = err; best = i; }
  }
  return best;
}

/**
 * The name of a div in beats, for the readout beside the knob.
 *
 * A song saved before the list existed (or hand-edited) can hold a division
 * that isn't on it — and it goes on running at exactly that rate, because
 * nothing snaps a loaded value. So the readout says what it really is rather
 * than the nearest entry's name: the knob has to round, the label doesn't, and
 * a row reading "16 beats · 0.61 hz" when it is neither would be worse than
 * either. Touching the knob lands on the list and the two agree again.
 */
export function lfoDivLabel(div) {
  const near = LFO_DIVS[lfoDivIndex(div)];
  const d = Number(div) > 0 ? Number(div) : 1;
  if (Math.abs(near.div - d) < 1e-9) return near.label;
  return `${Number.isInteger(d) ? d : +d.toFixed(3)} beat${d === 1 ? "" : "s"}`;
}

// ---- note helpers ------------------------------------------------------

export const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

// Each stage's wet/amount control, in chain order: the one number that says
// whether the stage is doing anything. The rack wires a stage into the serial
// chain on it (fxRack.js, the chain rewiring), and the fx button on the track
// lights up on it (`refreshPanelBadges`, paramTargets.js) — one table, so the
// two can't disagree about what counts as "on".
export const FX_STAGE_LEVEL_KEY = {
  gain: "drive",
  vinyl: "amount", cassette: "amount", fuzz: "amount", distortion: "wet", overdrive: "wet",
  ringmod: "wet", shaper: "wet", crush: "wet", autowah: "wet", mutant: "wet", chorus: "wet",
  phaser: "wet", flanger: "wet", pitchshift: "wet", harmonizer: "wet", talkbox: "wet", vocoder: "wet", repeat: "wet", tapestop: "wet",
  fuzzgun: "wet", resonator: "wet", rotary: "wet", prism: "wet", nam: "wet", ott: "wet", granulator: "wet", pan: "pos", delay: "wet", tapeecho: "wet", shimmer: "wet", reverb: "wet", pump: "wet",
};
export const FX_STAGE_LABELS = {
  gain: "gain",
  vinyl: "vinyl", cassette: "cassette", fuzz: "fuzz", ringmod: "ring mod",
  shaper: "shaper", crush: "crush", autowah: "auto-wah", chorus: "chorus",
  phaser: "phaser", pitchshift: "pitch shift", vocoder: "vocoder", repeat: "beat repeat", fuzzgun: "fuzz gun", prism: "prism", nam: "nam amp", pan: "pan",
  delay: "delay", reverb: "reverb",
  ...Object.fromEntries(WORKLET_STAGE_KEYS.map(s => [s, WORKLET_STAGE_SPECS[s].label])),
};
export const FX_STAGE_KEYS = Object.keys(FX_STAGE_LEVEL_KEY);
// Where a stage's level control sits when the stage does nothing. 0 for every
// wet / amount; the gain's drive is unity in the middle of its knob.
export const FX_STAGE_NEUTRAL = { gain: 0.5, pan: 0.5 };

// A stage can be on a track more than once. The first is the stage's own key
// ("delay") and everything that names an fx control by stage (the LFO and
// automation targets, the macro pads, vim, code) means that one; each further
// copy is an INSTANCE, "<stage>#<n>" (n from 2), with a config of the stage's
// shape under that key in fxConfig. `fxConfig.order` is the chain: instance
// ids and stage keys, in the order they were put on the track and arranged
// since. Absent, the chain is FX_STAGE_KEYS order, which is what every song
// written before it plays.

/** The stage an fx id names ("delay#2" → "delay"), or null. */
export function fxStageOf(id) {
  const s = String(id ?? "").split("#")[0];
  return FX_STAGE_LEVEL_KEY[s] ? s : null;
}
/** Whether an fxConfig key is an instance of a stage ("delay#2"). */
export function isFxInstanceId(id) {
  return typeof id === "string" && /^[a-z]+#[0-9]+$/.test(id) && !!fxStageOf(id);
}
/** The instance ids an fx config holds. */
export function fxInstanceIds(config) {
  if (!config || typeof config !== "object") return [];
  return Object.keys(config).filter(k => isFxInstanceId(k) && config[k] && typeof config[k] === "object");
}
/**
 * The whole chain, in the order it runs: config.order first (unknown and
 * repeated ids dropped), then any stage it leaves out in FX_STAGE_KEYS order,
 * then any instance it leaves out.
 */
export function fxChainOrder(config) {
  const out = [], seen = new Set();
  const order = Array.isArray(config?.order) ? config.order : [];
  for (const id of order) {
    if (seen.has(id)) continue;
    if (FX_STAGE_LEVEL_KEY[id] || (isFxInstanceId(id) && config[id] && typeof config[id] === "object")) {
      seen.add(id); out.push(id);
    }
  }
  for (const k of FX_STAGE_KEYS) if (!seen.has(k)) { seen.add(k); out.push(k); }
  for (const id of fxInstanceIds(config)) if (!seen.has(id)) { seen.add(id); out.push(id); }
  return out;
}
/** A stage's (or instance's) engagement level (0 = bypassed) read off a plain fx config. */
export function fxStageLevel(config, key) {
  const stage = fxStageOf(key);
  const k = FX_STAGE_LEVEL_KEY[stage];
  if (!k) return 0;
  const n = FX_STAGE_NEUTRAL[stage] ?? 0;
  return Math.abs((config?.[key]?.[k] ?? n) - n);
}
// LFO mod keys (see lfo.js getModTarget) → the FX stage they touch. Used to
// keep a stage engaged (see FXRack chain rewiring) while an LFO targets it,
// even when its stored wet is 0 — the LFO signal adds on top of that base.
export const FX_LFO_STAGE = {
  vinyl: "vinyl", vinyl_warmth: "vinyl", vinyl_wow: "vinyl",
  cassette: "cassette", cassette_flutter: "cassette", cassette_sat: "cassette",
  fuzz: "fuzz", fuzz_drive: "fuzz", fuzz_tone: "fuzz", fuzz_level: "fuzz",
  ringmod: "ringmod", ring_freq: "ringmod",
  shaper: "shaper", shaper_preamp: "shaper", shaper_amt: "shaper",
  crush: "crush", crush_bits: "crush", crush_rate: "crush",
  autowah: "autowah", autowah_sens: "autowah", autowah_range: "autowah",
  chorus: "chorus", chorus_rate: "chorus", chorus_depth: "chorus",
  phaser: "phaser", phaser_rate: "phaser", phaser_depth: "phaser",
  pitch: "pitchshift", pitch_semi: "pitchshift",
  vocoder: "vocoder", ...Object.fromEntries(VOCODER_KNOBS.map(k => [`vocoder_${k}`, "vocoder"])),
  repeat: "repeat", ...Object.fromEntries(REPEAT_KNOBS.map(k => [`repeat_${k}`, "repeat"])),
  fuzzgun: "fuzzgun", ...Object.fromEntries(FUZZGUN_KNOBS.map(k => [`fuzzgun_${k}`, "fuzzgun"])),
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [[s, s], ...workletStageKnobs(s).map(k => [`${s}_${k}`, s])])),
  prism: "prism", ...Object.fromEntries(PRISM_KNOBS.map(k => [`prism_${k}`, "prism"])),
  nam: "nam", ...Object.fromEntries(NAM_KNOBS.map(k => [`nam_${k}`, "nam"])),
  pan: "pan",
  delay: "delay", delay_time: "delay", delay_fbk: "delay",
  verb: "reverb", reverb_decay: "reverb",
};

// ---- the copies' own modulation keys ------------------------------------------
// A copy of a stage ("delay#2") takes every LFO target and automation lane its
// stage does, spelled as the stage's own key with the copy's number after a
// `#`: `delay_time#2`, `verb#2`, `fx.delay.time#2`, `fx.reverb#2`. One rule for
// both namespaces, so a key splits back into the stage's key and the copy
// without a table, and every gate, label and target lookup asks the stage's
// key and then points at the copy's sub-rack.

/** "delay_time#2" → { base: "delay_time", n: "2" }; null for a stage's own key. */
export function splitFxInstanceKey(key) {
  const m = /^(.+)#([0-9]+)$/.exec(String(key ?? ""));
  return m ? { base: m[1], n: m[2] } : null;
}
/** The stage's own key under a copy's ("delay_time#2" → "delay_time"). */
export function baseModKey(key) {
  return splitFxInstanceKey(key)?.base ?? key;
}
// The two fx lanes whose last word is not the config field's name.
const FX_LANE_FIELD = { "shaper.amt": "amount", "pitchshift.semi": "semitones" };

/**
 * Where in a sound an fx automation lane writes, as a path: ["fxConfig",
 * stage or copy id, field]; null for a key that is not an fx lane. The lanes
 * write the stage's config (the rack reads it to decide whether a stage is
 * wired in), and history pins that field while the lane owns it.
 */
export function fxLanePath(key) {
  const inst = splitFxInstanceKey(key);
  const m = /^fx\.([a-z]+)(?:\.([a-z]+))?$/.exec(inst ? inst.base : key);
  if (!m || !FX_STAGE_LEVEL_KEY[m[1]]) return null;
  const field = m[2] ? (FX_LANE_FIELD[`${m[1]}.${m[2]}`] ?? m[2]) : FX_STAGE_LEVEL_KEY[m[1]];
  return ["fxConfig", inst ? `${m[1]}#${inst.n}` : m[1], field];
}

/** The fx stage (or copy) an LFO or automation key reaches, or null. */
export function fxStageOfModKey(key) {
  const inst = splitFxInstanceKey(key);
  const base = inst ? inst.base : key;
  let stage = FX_LFO_STAGE[base] || null;
  if (!stage) { const m = /^fx\.([a-z]+)/.exec(base); stage = m && FX_STAGE_LEVEL_KEY[m[1]] ? m[1] : null; }
  if (!stage) return null;
  return inst ? `${stage}#${inst.n}` : stage;
}
/** Every LFO key the copies in this fx config take. */
export function fxInstanceLfoKeys(config) {
  const out = [];
  for (const id of fxInstanceIds(config)) {
    const [stage, n] = id.split("#");
    for (const k of LFO_KEYS) if (FX_LFO_STAGE[k] === stage) out.push(`${k}#${n}`);
  }
  return out;
}
/** Every automation key the copies in this fx config take. */
export function fxInstanceAutoKeys(config) {
  const out = [];
  for (const id of fxInstanceIds(config)) {
    const [stage, n] = id.split("#");
    for (const k of Object.keys(AUTOMATION_TARGETS)) {
      if (k === `fx.${stage}` || k.startsWith(`fx.${stage}.`)) out.push(`${k}#${n}`);
    }
  }
  return out;
}
/** An automation key's label, a copy's with its number. */
export function autoLabel(key) {
  const inst = splitFxInstanceKey(key);
  if (inst) return `${AUTOMATION_TARGETS[inst.base]?.label ?? inst.base} (${inst.n})`;
  return AUTOMATION_TARGETS[key]?.label ?? key;
}

/** "delay#2" → "delay 2"; a stage key → its label. */
export function fxIdLabel(id) {
  const s = fxStageOf(id);
  if (!s) return String(id);
  const n = String(id).split("#")[1];
  return n ? `${FX_STAGE_LABELS[s]} ${n}` : FX_STAGE_LABELS[s];
}

// ---- automation targets -----------------------------------------------------
// The per-step lanes' namespace (automation.js applies them; the macro pads
// speak it too). Here rather than in automation.js because that module reaches
// for the live graph at import time, and this table is what songBuilder.js
// validates a lane against.
export const AUTOMATION_TARGETS = {
  // volume first
  "vol":           { label: "volume" },
  "mfx":           { label: "master fx wet" },
  "send1":         { label: "send to bus 1" },
  "send2":         { label: "send to bus 2" },
  "send3":         { label: "send to bus 3" },
  "send4":         { label: "send to bus 4" },
  // voice / instrument params (per-engine availability via canAutomate)
  "harm":          { label: "harm" },
  "timb":          { label: "timbre" },
  "morph":         { label: "morph" },
  "decay":         { label: "decay" },
  "osc1":          { label: "osc 1" },
  "osc2":          { label: "osc 2" },
  "osc3":          { label: "osc 3" },
  "osc4":          { label: "osc 4" },
  "ultra":         { label: "ultra" },
  "fm":            { label: "fm" },
  "metal":         { label: "metal" },
  "noise":         { label: "noise" },
  // filter
  "cutoff":        { label: "filter cutoff" },
  "reson":         { label: "filter reson" },
  // the eq's bands (any track)
  ...Object.fromEntries(EQ_AUTO_KEYS.map(k => [k, { label: eqKeyLabel(k.slice(3)) }])),
  // fx wets / amounts
  // wavetable wave-scan window (wavetable engine only — see canAutomate)
  "wt.scan.start":      { label: "wave scan start" },
  "wt.scan.range":      { label: "wave scan range" },
  // euclid's three counts (only while live euclid is generating — see canAutomate)
  ...Object.fromEntries(EUCLID_MOD_KEYS.map(k => [`euclid.${k}`, { label: EUCLID_MOD_LABELS[k] }])),
  // the chance generator's six (only while the dice are generating — same gate)
  ...Object.fromEntries(CHANCE_MOD_KEYS.map(k => [`chance.${k}`, { label: CHANCE_MOD_LABELS[k] }])),
  // granular grain controls (granular engine only)
  "gran.speed":         { label: "grain speed" },
  "gran.pitch":         { label: "grain pitch" },
  "gran.window":        { label: "grain window" },
  "gran.jitter":        { label: "grain jitter" },
  "gran.detune":        { label: "grain detune" },
  "gran.pan":           { label: "grain pan" },
  // Silverbox panel controls outside the four sliders (silverbox engine only)
  "silverbox.accent":   { label: "silverbox accent" },
  "silverbox.tune":     { label: "silverbox tune" },
  "silverbox.wave":     { label: "silverbox wave" },
  // Contagion panel controls (contagion engine only)
  "contagion.pw":       { label: "contagion pulse width" },
  "contagion.fm":       { label: "contagion fm" },
  "contagion.ring":     { label: "contagion ring mod" },
  "contagion.unidet":   { label: "contagion unison detune" },
  "contagion.cut2":     { label: "contagion cutoff 2" },
  "contagion.bal":      { label: "contagion filter balance" },
  "contagion.sat":      { label: "contagion saturation" },
  "contagion.envamt":   { label: "contagion env amount" },
  "contagion.osc2semi": { label: "contagion osc2 semi" },
  "contagion.osc2det":  { label: "contagion osc2 detune" },
  "contagion.unispread": { label: "contagion unison spread" },
  "contagion.atk":      { label: "contagion attack" },
  "contagion.sus":      { label: "contagion sustain" },
  "contagion.rel":      { label: "contagion release" },
  "contagion.shape2":   { label: "contagion osc2 shape" },
  "contagion.pw2":      { label: "contagion osc2 pulse width" },
  "contagion.reso2":    { label: "contagion resonance 2" },
  "contagion.slope":    { label: "contagion sustain slope" },
  "contagion.fatk":     { label: "contagion filter attack" },
  "contagion.fdec":     { label: "contagion filter decay" },
  "contagion.fsus":     { label: "contagion filter sustain" },
  "contagion.frel":     { label: "contagion filter release" },
  "contagion.fslope":   { label: "contagion filter sustain slope" },
  // Hexop panel controls (hexop engine only) — globals, then all six operators.
  // Generated from the same list the LFO keys come from (hexop.js).
  ...Object.fromEntries(HEXOP_MOD_KEYS.map(k => [`hexop.${k}`, { label: HEXOP_MOD_LABELS[k] }])),
  // Electric guitar rig (guitar engine only) — string, pickup, amp, cab.
  ...Object.fromEntries(GUITAR_MOD_KEYS.map(k => [`gtr.${k}`, { label: GUITAR_MOD_LABELS[k] }])),
  // Electric bass rig (bass engine only).
  ...Object.fromEntries(BASS_MOD_KEYS.map(k => [`bas.${k}`, { label: BASS_MOD_LABELS[k] }])),
  // Subby (sub engine only) — oscillator, drop, harmonics, output.
  ...Object.fromEntries(SUB_MOD_KEYS.map(k => [`sub.${k}`, { label: SUB_MOD_LABELS[k] }])),
  // Drone (drone engine only) — oscillator, filter, LFO, delay, cloud.
  ...Object.fromEntries(DRONE_MOD_KEYS.map(k => [`drone.${k}`, { label: DRONE_MOD_LABELS[k] }])),
  // Vox (vox engine only) — voice, vibrato, choir, consonants.
  ...Object.fromEntries(VOX_MOD_KEYS.map(k => [`vox.${k}`, { label: VOX_MOD_LABELS[k] }])),
  // Lancet (lancet engine only) — tune, velocity amount, the randomizer.
  ...Object.fromEntries(LANCET_MOD_KEYS.map(k => [`lancet.${k}`, { label: LANCET_MOD_LABELS[k] }])),
  // Halo (halo engine only) — tune, velocity, stick, bloom, width, vary.
  ...Object.fromEntries(HALO_MOD_KEYS.map(k => [`halo.${k}`, { label: HALO_MOD_LABELS[k] }])),
  // Siege (siege engine only) — tune, velocity floor.
  ...Object.fromEntries(SIEGE_MOD_KEYS.map(k => [`siege.${k}`, { label: SIEGE_MOD_LABELS[k] }])),
  // Squall (squall engine only): the whole panel.
  ...Object.fromEntries(SQUALL_MOD_KEYS.map(k => [`squall.${k}`, { label: SQUALL_MOD_LABELS[k] }])),
  ...Object.fromEntries(FOUNDRY_MOD_KEYS.map(k => [`foundry.${k}`, { label: FOUNDRY_MOD_LABELS[k] }])),
  // Ladder (ladder engine only) — the front plate and osc 2's detune.
  ...Object.fromEntries(LADDER_TARGET_KEYS.map(k => [`ladder.${k}`, { label: LADDER_MOD_LABELS[k] }])),
  // Oracle (oracle engine only) — VCO 1's shape, the widths, slop, chorus, the envelope.
  ...Object.fromEntries(ORACLE_MOD_KEYS.map(k => [`oracle.${k}`, { label: ORACLE_MOD_LABELS[k] }])),
  // Aurora (aurora engine only), likewise.
  ...Object.fromEntries(AURORA_MOD_KEYS.map(k => [`aurora.${k}`, { label: AURORA_MOD_LABELS[k] }])),
  // Hellsine (hellsine engine only) — the dive, crush, chaos, bias, gate, width, the envelope.
  ...Object.fromEntries(HELLSINE_MOD_KEYS.map(k => [`hellsine.${k}`, { label: HELLSINE_MOD_LABELS[k] }])),
  ...Object.fromEntries(CARTRIDGE_MOD_KEYS.map(k => [`cartridge.${k}`, { label: CARTRIDGE_MOD_LABELS[k] }])),
  ...Object.fromEntries(GLOSS_MOD_KEYS.map(k => [`gloss.${k}`, { label: GLOSS_MOD_LABELS[k] }])),
  ...Object.fromEntries(CREATURE_MOD_KEYS.map(k => [`creature.${k}`, { label: CREATURE_MOD_LABELS[k] }])),
  ...Object.fromEntries(MANIFOLD_MOD_KEYS.map(k => [`manifold.${k}`, { label: MANIFOLD_MOD_LABELS[k] }])),
  ...Object.fromEntries(LEVIATHAN_MOD_KEYS.map(k => [`leviathan.${k}`, { label: LEVIATHAN_MOD_LABELS[k] }])),
  // Trellis (trellis engine only) — the spread time, the bass, the width, the envelope.
  ...Object.fromEntries(TRELLIS_MOD_KEYS.map(k => [`trellis.${k}`, { label: TRELLIS_MOD_LABELS[k] }])),
  // Breath (breath engine only) — the body, the breath, the pitch, the section.
  ...Object.fromEntries(BREATH_MOD_KEYS.map(k => [`breath.${k}`, { label: BREATH_MOD_LABELS[k] }])),
  ...Object.fromEntries(VOICE_FILTER_MODS.map(m => [`${m.ns}.${m.k}`, { label: m.label }])),
  // fx
  "fx.gain":            { label: "gain drive" },
  "fx.pan":             { label: "pan" },
  "fx.vinyl":           { label: "vinyl wet" },
  "fx.vinyl.warmth":    { label: "vinyl warmth" },
  "fx.vinyl.wow":       { label: "vinyl wow" },
  "fx.cassette":        { label: "cassette wet" },
  "fx.cassette.flutter":{ label: "cassette flutter" },
  "fx.cassette.sat":    { label: "cassette sat" },
  "fx.fuzz":            { label: "fuzz wet" },
  "fx.fuzz.drive":      { label: "fuzz drive" },
  "fx.fuzz.tone":       { label: "fuzz tone" },
  "fx.fuzz.level":      { label: "fuzz level" },
  "fx.ringmod":         { label: "ring mod wet" },
  "fx.ringmod.freq":    { label: "ring mod freq" },
  "fx.shaper":          { label: "shaper wet" },
  "fx.shaper.preamp":   { label: "shaper preamp" },
  "fx.shaper.amt":      { label: "shaper amt" },
  "fx.crush":           { label: "crush wet" },
  "fx.crush.bits":      { label: "crush bits" },
  "fx.crush.rate":      { label: "crush rate" },
  "fx.autowah":         { label: "auto-wah wet" },
  "fx.autowah.sens":    { label: "auto-wah sens" },
  "fx.autowah.range":   { label: "auto-wah range" },
  "fx.chorus":          { label: "chorus wet" },
  "fx.chorus.rate":     { label: "chorus rate" },
  "fx.chorus.depth":    { label: "chorus depth" },
  "fx.phaser":          { label: "phaser wet" },
  "fx.phaser.rate":     { label: "phaser rate" },
  "fx.phaser.depth":    { label: "phaser depth" },
  "fx.pitchshift":      { label: "pitch shift wet" },
  "fx.pitchshift.semi": { label: "pitch shift semi" },
  "fx.vocoder":         { label: "vocoder wet" },
  ...Object.fromEntries(VOCODER_KNOBS.map(k => [`fx.vocoder.${k}`, { label: VOCODER_KNOB_LABELS[k] }])),
  "fx.repeat":          { label: "repeat wet" },
  ...Object.fromEntries(REPEAT_KNOBS.map(k => [`fx.repeat.${k}`, { label: REPEAT_KNOB_LABELS[k] }])),
  "fx.fuzzgun":         { label: "fuzz gun wet" },
  ...Object.fromEntries(FUZZGUN_KNOBS.map(k => [`fx.fuzzgun.${k}`, { label: FUZZGUN_KNOB_LABELS[k] }])),
  ...Object.fromEntries(WORKLET_STAGE_KEYS.flatMap(s => [[`fx.${s}`, { label: `${WORKLET_STAGE_SPECS[s].label} wet` }], ...workletStageKnobs(s).map(k => [`fx.${s}.${k}`, { label: workletKnobLabel(s, k) }])])),
  "fx.prism":           { label: "prism wet" },
  ...Object.fromEntries(PRISM_KNOBS.map(k => [`fx.prism.${k}`, { label: PRISM_KNOB_LABELS[k] }])),
  "fx.nam":             { label: "nam wet" },
  ...Object.fromEntries(NAM_KNOBS.map(k => [`fx.nam.${k}`, { label: NAM_KNOB_LABELS[k] }])),
  "fx.delay":           { label: "delay wet" },
  "fx.delay.time":      { label: "delay time" },
  "fx.delay.fbk":       { label: "delay fbk" },
  "fx.reverb":          { label: "reverb wet" },
  "fx.reverb.decay":    { label: "reverb decay" },
};
export const AUTOMATION_KEYS = Object.keys(AUTOMATION_TARGETS);

export const VOICE_AUTO_KEYS = ["vol","harm","timb","morph","decay","osc1","osc2","osc3","osc4","ultra","fm","metal","noise"];

// ---- the gates, over an engine key ------------------------------------------
// canModulate / canAutomate / voiceAutoKeysForEngine (lfo.js, automation.js)
// take a track and hand its engine key and generator flags to these, so the
// same answer is available without a track -- which a song being written
// outside the browser does not have. `live` is { euclid, chance }: whether each
// generator is the thing making the part, which is what gates its keys.

export const TRACK_FX_LFO_KEYS = new Set([
  "fuzz","delay","verb","vinyl","cassette","ringmod","shaper","crush","autowah","chorus","phaser","pitch","pan",
  "fuzz_drive","fuzz_tone","fuzz_level","vinyl_warmth","shaper_preamp","ring_freq","crush_bits","crush_rate",
  "chorus_rate","chorus_depth","phaser_rate","delay_time","delay_fbk",
  // setter-driven (non-AudioParam) FX params
  "vinyl_wow","cassette_flutter","cassette_sat",
  "shaper_amt",
  "autowah_sens","autowah_range",
  "phaser_depth","pitch_semi","reverb_decay",
  "prism", ...PRISM_KNOBS.map(k => `prism_${k}`),
  "repeat", ...REPEAT_KNOBS.map(k => `repeat_${k}`),
  "fuzzgun", ...FUZZGUN_KNOBS.map(k => `fuzzgun_${k}`),
  ...WORKLET_STAGE_KEYS.flatMap(s => [s, ...workletStageKnobs(s).map(k => `${s}_${k}`)]),
  "vocoder", ...VOCODER_KNOBS.map(k => `vocoder_${k}`),
  "nam", ...NAM_KNOBS.map(k => `nam_${k}`),
]);

// Engine-aware list of voice/instrument keys that can be automated. Broader
// than canModulate because automation can drive params via setParam even when
// there is no AudioParam behind them.
export function voiceAutoKeysForEngineKey(engineKey) {
  const t = { engineKey: String(engineKey || "") };
  const eng = staticEngineByKey(t.engineKey);
  if (!eng) return ["vol"];
  if (eng.type === "plaits") return ["vol", "harm", "timb", "morph", "decay"];
  // Instruments: the tone and the release, read when a note starts or ends.
  if (eng.type === "instrument") return ["vol", "timb", "decay"];
  switch (t.engineKey) {
    case "dm:silverbox":        return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:snarl": return ["vol", "harm", "timb", "osc1", "osc2", "osc3", "osc4", "ultra", "fm", "metal"];
    case "dm:ladder":       return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "noise"];
    case "dm:drift":       return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "noise"];
    case "dm:guitar":     return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:bass":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:sub":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:drone":     return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:vox":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:lancet":      return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:halo":        return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:siege":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:squall":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:foundry":       return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:tines":     return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:oracle":   return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:aurora":   return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:hellsine": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:cartridge": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:gloss": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:creature": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:manifold": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:leviathan": return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"];
    case "dm:trellis":  return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:breath":   return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:granular":   return ["vol", "harm", "timb", "morph", "decay"];
    case "dm:contagion":      return ["vol", "harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4", "noise"];
    case "dm:hexop":        return ["vol", "harm", "timb", "morph", "decay"];
    case "wt:akwf":       return ["vol", "harm", "timb", "morph", "decay"];
  }
  // 808 / 909 voices: tune / tone / colour / decay all take effect on the next
  // hit, so per-step automation drives them even with no AudioParam to ramp.
  if (t.engineKey.startsWith("dm:808-") || t.engineKey.startsWith("dm:909-")) {
    const noColour = ["dm:808-chat", "dm:808-ohat", "dm:808-cowbell", "dm:909-chat", "dm:909-ohat"];
    return noColour.includes(t.engineKey)
      ? ["vol", "harm", "timb", "decay"]
      : ["vol", "harm", "timb", "morph", "decay"];
  }
  return ["vol"];
}

export function canAutomateKey(engineKey, key, live = {}) {
  // A copy's lane: whatever its stage's lane is (whether the copy is on the
  // track is the caller's to check — this gate has only an engine).
  const inst = splitFxInstanceKey(key);
  if (inst) return inst.base.startsWith("fx.") && !!AUTOMATION_TARGETS[inst.base] && canAutomateKey(engineKey, inst.base, live);
  const t = { engineKey: String(engineKey || "") };
  if (key === "cutoff" || key === "reson") return true;
  if (key.startsWith("eq.")) return EQ_AUTO_SET.has(key);
  if (key.startsWith("wt.scan.")) return t.engineKey === "wt:akwf";
  if (key === "mfx") return !!live.mfx;
  if (/^send[1-4]$/.test(key)) return !!live.sends?.includes(Number(key[4]));
  if (key.startsWith("euclid.")) return !!live.euclid;
  if (key.startsWith("chance.")) return !!live.chance;
  if (key.startsWith("gran.")) return t.engineKey === "dm:granular";
  if (key.startsWith("silverbox.")) return t.engineKey === "dm:silverbox";
  if (key.startsWith("contagion.")) return t.engineKey === "dm:contagion";
  if (key.startsWith("hexop.")) return t.engineKey === "dm:hexop";
  if (key.startsWith("gtr.")) return t.engineKey === "dm:guitar";
  if (key.startsWith("bas.")) return t.engineKey === "dm:bass";
  if (key.startsWith("sub.")) return t.engineKey === "dm:sub";
  if (key.startsWith("drone.")) return t.engineKey === "dm:drone";
  if (key.startsWith("vox.")) return t.engineKey === "dm:vox";
  if (key.startsWith("lancet.")) return t.engineKey === "dm:lancet";
  if (key.startsWith("halo.")) return t.engineKey === "dm:halo";
  if (key.startsWith("siege.")) return t.engineKey === "dm:siege";
  if (key.startsWith("squall.")) return t.engineKey === "dm:squall";
  if (key.startsWith("foundry.")) return t.engineKey === "dm:foundry";
  if (key.startsWith("ladder.")) return t.engineKey === "dm:ladder";
  if (key.startsWith("oracle.")) return t.engineKey === "dm:oracle";
  if (key.startsWith("aurora.")) return t.engineKey === "dm:aurora";
  if (key.startsWith("hellsine.")) return t.engineKey === "dm:hellsine";
  if (key.startsWith("cartridge.")) return t.engineKey === "dm:cartridge";
  if (key.startsWith("gloss.")) return t.engineKey === "dm:gloss";
  if (key.startsWith("creature.")) return t.engineKey === "dm:creature";
  if (key.startsWith("manifold.")) return t.engineKey === "dm:manifold";
  if (key.startsWith("leviathan.")) return t.engineKey === "dm:leviathan";
  if (key.startsWith("trellis.")) return t.engineKey === "dm:trellis";
  if (key.startsWith("breath.")) return t.engineKey === "dm:breath";
  const vf = VOICE_FILTER_MODS.find(m => key === `${m.ns}.${m.k}`);
  if (vf) return t.engineKey === vf.engine;
  if (key.startsWith("fx.")) return true;
  if (VOICE_AUTO_KEYS.includes(key)) return voiceAutoKeysForEngineKey(t.engineKey).includes(key);
  return false;
}

export function canModulateKey(engineKey, key, live = {}) {
  const inst = splitFxInstanceKey(key);
  if (inst) return !!FX_LFO_STAGE[inst.base] && canModulateKey(engineKey, inst.base, live);
  const t = { engineKey: String(engineKey || "") };
  // Always-applicable: track-level fx + master vol + filter.
  if (key === "vol" || key === "cutoff" || key === "reson") return true;
  if (EQ_LFO_SET.has(key)) return true;
  if (TRACK_FX_LFO_KEYS.has(key)) return true;
  // Wave-scan window — wavetable engine only.
  if (key === "wt_scan_start" || key === "wt_scan_range") return t.engineKey === "wt:akwf";
  // Euclid's counts — any engine, but only while the generator is the thing
  // making the rhythm. Modulating them with the pattern in charge would say
  // nothing at all.
  if (key === "mfx") return !!live.mfx;
  if (/^send[1-4]$/.test(key)) return !!live.sends?.includes(Number(key[4]));
  if (key.startsWith("euclid_")) return !!live.euclid;
  // The chance generator's six — likewise any engine, but only while the dice
  // are the thing making the part (chance.js).
  if (key.startsWith("chance_")) return !!live.chance;
  // Grain controls — granular engine only.
  if (key.startsWith("gran_")) return t.engineKey === "dm:granular";
  // Accent depth + tuning — silverbox only.
  if (key === "silverbox_accent" || key === "silverbox_tune") return t.engineKey === "dm:silverbox";
  // Contagion oscillator / filter-pair controls — contagion only.
  if (key.startsWith("contagion_")) return t.engineKey === "dm:contagion";
  // Hexop operator matrix + globals — hexop only.
  if (key.startsWith("hexop_")) return t.engineKey === "dm:hexop";
  // The guitar rig's string / pickup / amp / cab controls — guitar only.
  if (key.startsWith("gtr_")) return t.engineKey === "dm:guitar";
  // The bass rig's right hand, dirt and amp — bass only.
  if (key.startsWith("bas_")) return t.engineKey === "dm:bass";
  // Subby's oscillator, drop, harmonics and output stage — subby only.
  if (key.startsWith("sub_")) return t.engineKey === "dm:sub";
  // The drone's panel — drone only.
  if (key.startsWith("drone_")) return t.engineKey === "dm:drone";
  // The vox panel — vox only.
  if (key.startsWith("vox_")) return t.engineKey === "dm:vox";
  // The lancet panel — lancet only.
  if (key.startsWith("lancet_")) return t.engineKey === "dm:lancet";
  // The halo panel — halo only.
  if (key.startsWith("halo_")) return t.engineKey === "dm:halo";
  // The siege panel — siege only.
  if (key.startsWith("siege_")) return t.engineKey === "dm:siege";
  // The squall panel, squall only.
  if (key.startsWith("squall_")) return t.engineKey === "dm:squall";
  if (key.startsWith("foundry_")) return t.engineKey === "dm:foundry";
  // The ladder panel — ladder only.
  if (key.startsWith("ladder_")) return t.engineKey === "dm:ladder";
  // The oracle panel — oracle only.
  if (key.startsWith("oracle_")) return t.engineKey === "dm:oracle";
  // The aurora panel — aurora only.
  if (key.startsWith("aurora_")) return t.engineKey === "dm:aurora";
  // The hellsine panel — hellsine only.
  if (key.startsWith("hellsine_")) return t.engineKey === "dm:hellsine";
  if (key.startsWith("cartridge_")) return t.engineKey === "dm:cartridge";
  if (key.startsWith("gloss_")) return t.engineKey === "dm:gloss";
  if (key.startsWith("creature_")) return t.engineKey === "dm:creature";
  if (key.startsWith("manifold_")) return t.engineKey === "dm:manifold";
  if (key.startsWith("leviathan_")) return t.engineKey === "dm:leviathan";
  // The trellis panel — trellis only.
  if (key.startsWith("trellis_")) return t.engineKey === "dm:trellis";
  // The breath panel — breath only.
  if (key.startsWith("breath_")) return t.engineKey === "dm:breath";
  const vf = VOICE_FILTER_MODS.find(m => key === `${m.ns}_${m.k}`);
  if (vf) return t.engineKey === vf.engine;
  const eng = staticEngineByKey(t.engineKey);
  if (!eng) return false;
  // Plaits exposes harm/timb/morph/decay as voice params.
  if (eng.type === "plaits") return ["harm", "timb", "morph", "decay"].includes(key);
  // Emulator builders expose specific AudioParams via getAudioParam — only list
  // the keys that are actually wired (see each builder above).
  switch (t.engineKey) {
    // The silverbox's four panel knobs are AudioParams on its worklet node.
    case "dm:silverbox":        return ["harm", "timb", "morph", "decay"].includes(key);
    // Real polyphony inside the worklet, so unlike the pooled emulators the
    // whole instrument follows the LFO, not just voice 0.
    case "dm:contagion":      return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4", "noise"].includes(key);
    // Same: one node, one set of params, so the LFO moves the whole instrument.
    // The oscillator-mix sliders aren't wired — a hexop's six operators have their
    // own levels in the panel, which are reachable under their own keys.
    case "dm:hexop":        return ["harm", "timb", "morph", "decay"].includes(key);
    // Six strings and one amp in one worklet node, so the same holds here: drive
    // and tone are AudioParams the whole instrument follows.
    case "dm:guitar":     return ["harm", "timb", "morph", "decay"].includes(key);
    case "dm:bass":       return ["harm", "timb", "morph", "decay"].includes(key);
    // One node, one voice, so the LFO moves the whole instrument. Putting one
    // on DRIVE is a wobble, because drive is what makes the note audible.
    case "dm:sub":   return ["harm", "timb", "morph", "decay"].includes(key);
    // Cutoff and A0 / A1 / A2. The three equation numbers are integers inside
    // the worklet, so an LFO on one steps through values: a sequence.
    case "dm:drone": return ["harm", "timb", "morph", "decay"].includes(key);
    // Vowel, size, breath and release: one node, so the whole choir follows.
    // An LFO on the vowel is a wah you can sing; a lane on it is a lyric.
    case "dm:vox":   return ["harm", "timb", "morph", "decay"].includes(key);
    // Timbre, color, fx and decay: AudioParams on the worklet node. A hit
    // reads them when it lands (fx live), so an LFO on one is a different
    // snare every hit, which is the randomizer by other means.
    case "dm:lancet":  return ["harm", "timb", "morph", "decay"].includes(key);
    // Tone, size, spread and decay: AudioParams on the worklet node. Tone is
    // read live, so an LFO on it opens and closes a ringing crash; the other
    // three are read per hit.
    case "dm:halo":    return ["harm", "timb", "morph", "decay"].includes(key);
    // Drive, click, depth and decay are the worklet's own AudioParams, one
    // voice. An LFO on the click is a kick that changes its attack per hit.
    case "dm:siege":   return ["harm", "timb", "morph", "decay"].includes(key);
    // One worklet node: the four sliders are a-rate AudioParams on it.
    case "dm:squall":   return ["harm", "timb", "morph", "decay"].includes(key);
    case "dm:foundry":   return ["harm", "timb", "morph", "decay"].includes(key);
    case "dm:snarl": return ["harm", "osc1", "osc2", "osc3", "osc4", "ultra", "fm"].includes(key);
    // One worklet node, so the whole instrument follows: the filter's three
    // knobs and the decay, and the four mixer levels, all AudioParams on it.
    case "dm:ladder":       return ["harm", "timb", "morph", "decay", "osc1", "osc2", "noise"].includes(key);
    case "dm:drift":       return ["harm", "osc1", "osc2", "osc3", "noise"].includes(key);
    // One worklet node: the detune, VCO 2's shape and the drive are a-rate
    // AudioParams on it, the decay and the four mixer levels k-rate ones.
    case "dm:oracle":   return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    // One worklet node: k-rate AudioParams, smoothed inside it, so the whole
    // chord follows. An LFO on the wave or the brightness is a slow tide.
    case "dm:aurora":   return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    // One worklet node: drive, tone and fold are a-rate AudioParams on it, the
    // decay and the four mixer levels k-rate ones.
    case "dm:hellsine": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:cartridge": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:gloss": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:creature": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:manifold": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:leviathan": return ["harm", "timb", "morph", "decay", "osc1", "osc2", "osc3", "osc4"].includes(key);
    case "dm:trellis":  return ["harm", "timb", "morph", "decay"].includes(key);
    // Tone, air, vibrato and release: k-rate AudioParams on the worklet node,
    // read every 16 samples, so an LFO on the tone is a swell in brightness.
    case "dm:breath":   return ["harm", "timb", "morph", "decay"].includes(key);
    // Tines has no per-voice AudioParam targets beyond vol+track fx; its
    // timbre params are still automatable via setParam (see canAutomate).
  }
  return false;
}
