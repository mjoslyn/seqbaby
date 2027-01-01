import { applyAutomationAtStep, canAutomate } from "./automation.js";
import { engineByKey } from "./catalog.js";
import { clearEuclidLive, euclidFromUnit, euclidToUnit, euclideanRhythm, setEuclidLive, trackEuclid } from "./euclid.js";
import { clearChanceLive, setChanceLive, trackChance } from "./chance.js";
import { CHANCE_MOD_KEYS, chanceFromUnit, chanceToUnit } from "./chanceGen.js";
import { afterPrefix as after, CURVED_LFO_CURVES, CURVED_LFO_KEYS, LFO_AMP_SCALE, LFO_KEYS, baseModKey, canModulateKey, eqKeyOfTarget, fxInstanceLfoKeys, fxStageOfModKey, lfoDivLabel, splitFxInstanceKey } from "./constants.js";
import { makeCassetteSatCurve, makeShaperCurve } from "./curves.js";
import { eqToUnit, eqValue, splitEqKey } from "./soundDefaults.js";
import { setParam } from "./params.js";
import { hasMasterFeed, masterFeedParam, sendKeyOrdinal, sendOrdinals, sendParam } from "./signal.js";
import { VOICE_FILTER_MODS } from "./engineData.js";
import { fanOf } from "./paramHold.js";
import { lastTrig, pushTrig, trigSeed } from "./lfoTrig.js";
import { aliasPattern, state } from "./state.js";
import { GRAN_DEFAULTS, granFromUnit, granToUnit } from "./voices.js";


/** @typedef {import("./types.js").Track} Track */
/** One mod-matrix entry, switched off. */
export function freshLfoEntry() {
  return { enabled: false, type: "sine", rate: 1.0, depth: 0.5, sync: true, div: 1 };
}
export function defaultLFOConfig() {
  const cfg = {};
  for (const k of LFO_KEYS) cfg[k] = freshLfoEntry();
  return cfg;
}

export function currentBpm() { return Number(document.getElementById("bpm").value || 120); }

/** Default wave-scan config for the wavetable synth (see WavetableVoice.setScan). */
export function defaultWavetableScan() {
  return { enabled: false, rate: 0.5, sync: true, div: 1, dir: "up", start: 0, range: 1, retrig: false };
}

/** Push a track's wavetable wave-scan config down to its voice (resolving bpm-sync to Hz). */
export function applyWavetableScan(t) {
  if (t.voice?.type !== "wavetable" || typeof t.voice.setScan !== "function") return;
  const cfg = t.wavetable?.scan;
  if (!cfg?.enabled) { t.voice.setScan(null, 0); return; }
  const hz = cfg.sync ? rateFromSync(cfg.div) : cfg.rate;
  t.voice.setScan(cfg, hz);
}

// Vertical pointer-drag on the BPM number input. Mobile number inputs have no
// spinner and tapping pops the numeric keypad — drag-to-scrub gives a way to
// nudge tempo without typing. A drag past PX_THRESH engages scrub mode and
// suppresses focus/keyboard; an un-dragged tap focuses the input as normal.
// Moves and the release are heard on the window: the field is ~20px tall, so a
// quick mouse drag has left it before the threshold is crossed, and a release
// out there used to leave the drag armed for the next hover. (Not captured on
// the press, which would take the native spinner's clicks.)
export function attachBpmDrag(el) {
  if (!el) return;
  const PX_PER_BPM = 4;
  const PX_THRESH = 6;
  let drag = null;
  el.style.touchAction = "none";
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const min = Number(el.min) || 40;
    const max = Number(el.max) || 240;
    drag = {
      id: e.pointerId, type: e.pointerType,
      startY: e.clientY, startVal: Number(el.value) || 120,
      min, max, moved: false,
    };
    // Touch: block default focus so the keyboard doesn't pop while scrubbing.
    // We restore focus on pointerup if no drag happened.
    if (e.pointerType !== "mouse") e.preventDefault();
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    // Released where we could not hear it (outside the browser window).
    if (e.pointerType === "mouse" && e.buttons === 0) { drag = null; return; }
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) < PX_THRESH) return;
      drag.moved = true;
      try { el.setPointerCapture(e.pointerId); } catch {}
      if (document.activeElement === el) el.blur();
    }
    const next = Math.max(drag.min, Math.min(drag.max, drag.startVal + Math.round(-dy / PX_PER_BPM)));
    if (Number(el.value) !== next) {
      el.value = String(next);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    e.preventDefault();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    try { el.releasePointerCapture(e.pointerId); } catch {}
    // Tap-without-drag on touch: we suppressed the default focus, so restore it
    // so the user can still tap-to-type a BPM value.
    if (!drag.moved && drag.type !== "mouse") {
      el.focus();
      try { el.select(); } catch {}
    }
    drag = null;
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

// Compute the base playback rate for a sample buffer so its natural length fits the
// selected bar-count at the current BPM. Returns 1 for "native" (no time-sync).
export function computeSampleBaseRate(buffer, mode, bpm) {
  if (!buffer || mode === "native" || !mode) return 1;
  const barSec = (60 / bpm) * 4;  // one 4/4 bar at BPM
  const targets = { "2xbpm": 0.5, "1xbpm": 1, "1/2bpm": 2, "1/4bpm": 4 };
  const bars = targets[mode];
  if (!bars) return 1;
  return buffer.duration / (bars * barSec);
}

// Per-hit correction so the TRIMMED slice fits the selected bars, not the full
// buffer. baseRate is computed from the full buffer duration; if a step only
// plays 25% of the buffer, the slice would otherwise finish in 25% of a bar.
// Multiplying the rate by the slice span makes the slice fill the bar.
// Returns 1 when mode is "native" (no time-sync) or when the whole buffer plays.
export function sliceFitFactor(opts) {
  const mode = opts?.sampleSpeedMode;
  if (!mode || mode === "native") return 1;
  const start = Math.max(0, Math.min(1, opts?.startOffset ?? 0));
  const end   = Math.max(0, Math.min(1, opts?.endOffset ?? 1));
  const span = Math.max(0.001, end - start);
  return span;
}

// Playback rate for one hit of a bpm-fittable sample voice (upload / eleven).
// `fit` is the bar-fit rate (baseRate × slice span) — it's 1 in "native" mode
// and stretches the loop to the selected bars in a bpm mode. When pitch-lock is
// on, timing wins: the fit rate is used verbatim and per-note pitch is ignored,
// so the sample stays on the grid (and at natural pitch) whatever note the step
// plays. When off, the note transposes the sample on top of the fit rate.
export function sampleHitRate(baseRate, midiNote, opts) {
  const fit = (baseRate || 1) * sliceFitFactor(opts);
  if (opts?.pitchLocked) return fit;
  const pitchBase = Number.isFinite(opts?.pitchBase) ? opts.pitchBase : 60;
  return fit * Math.pow(2, (midiNote - pitchBase) / 12);
}

export function applySampleSpeed(t) {
  const type = t.voice?.type;
  if (type !== "sampler") return;
  const buf = t.voice.buffer;
  const rate = computeSampleBaseRate(buf, t.sampleSpeedMode, currentBpm());
  if (t.voice.setBaseRate) t.voice.setBaseRate(rate);
}
export function rateFromSync(divBeats) { return currentBpm() / 60 / divBeats; }
export function effectiveRate(cfg) { return cfg.sync ? rateFromSync(cfg.div) : cfg.rate; }

/**
 * Whether a modulation swings either side of where the knob sits (bipolar) or
 * only lifts it (unipolar).
 *
 * Unset means the shape's own default — a waveform swings, a euclid ring taps
 * upward — which is what each of them wants, and is exactly what they did
 * before the switch existed. It's written only when the switch is actually
 * touched, for the same reason the euclid fields are: `lfoConfig` carries an
 * entry per target per track whether used or not, and a field on every one of
 * them, forever, to say "this one is a sine" is real weight in a share link.
 *
 * Either way the peak-to-peak is the amount knob, so flipping the switch moves
 * where the modulation sits, not how much of it there is.
 */
export function lfoBipolar(cfg) { return cfg?.bipolar ?? (cfg?.type !== "euclid"); }

/**
 * Where in its own cycle a shape starts, in turns (0..1).
 *
 * One knob, one meaning, whatever the shape: a quarter turn is a quarter of a
 * cycle. For a waveform that is the classic phase offset — two LFOs at the same
 * rate a quarter apart is a circular pan, and half a turn is the same sweep
 * upside down. For the euclid ring the cycle is one ring STEP (that is what its
 * rate counts), so the knob nudges the taps off the grid — a shuffle. Whole
 * steps are what `rotate` moves; this is the space between them.
 *
 * Written lazily like the euclid fields — 0 is the default and the behaviour
 * every existing song already has, and `lfoConfig` carries an entry per target
 * per track whether used or not.
 */
export function lfoPhase(cfg) { return cfg?.phase ?? 0; }

/**
 * The text beside the length knob. Here rather than in the row that draws it
 * because the bpm field repaints it too — a synced length is a tempo reading.
 */
export function lfoRateLabel(cfg) {
  // For the euclid shape the rate is the RING STEP rate, not the cycle rate —
  // one ring step per division, as on every euclidean module — so the label has
  // to say which it is, or 1/16 reads as a very long cycle.
  const per = cfg?.type === "euclid" ? "/step" : "";
  return cfg?.sync
    ? `${lfoDivLabel(cfg.div)} · ${rateFromSync(cfg.div).toFixed(2)} hz${per}`
    : `${(cfg?.rate ?? 0).toFixed(2)} hz${per}`;
}

// ---- a copy of an fx stage --------------------------------------------------
//
// A copy's keys ("delay_time#2") are its stage's keys aimed at the copy's own
// sub-rack (fxRack.js `_extra`). Rather than teach every lookup below about
// copies, they are handed a VIEW of the track whose fxRack is that sub-rack:
// everything else falls through to the track, and the stage's own key then
// finds the copy's nodes and the copy's config (the sub-rack's config holds
// the copy's under the stage's name).

/** The track as a copy's own lookups see it, or null if the copy is not built. */
export function fxCopyView(t, key) {
  const id = fxStageOfModKey(key);
  const sub = id ? t.fxRack?._extra?.[id] : null;
  return sub ? Object.create(t, { fxRack: { value: sub } }) : null;
}
/** Every LFO key this track has: the global list, then its copies' keys. */
export function trackLfoKeys(t) {
  const copies = fxInstanceLfoKeys(t.fxConfig);
  const stale = Object.keys(t.lfoConfig || {}).filter(k => splitFxInstanceKey(k) && !copies.includes(k));
  return copies.length || stale.length ? [...LFO_KEYS, ...copies, ...stale] : LFO_KEYS;
}
const isSetterKey = (key) => SETTER_LFO_KEYS.has(baseModKey(key));
const isCurvedKey = (key) => CURVED_LFO_KEYS.has(baseModKey(key));

/** An eq key's AudioParam on the track's eq chain, or null before audio. */
export function eqParam(t, eqKey) {
  const s = splitEqKey(eqKey);
  const f = s && t.eqNode?.[s.band.key];
  if (!f) return null;
  t.eqNode.engage(s.band.key);   // about to be driven: a flat band is not in the chain
  return s.field === "freq" ? f.frequency : s.field === "q" ? f.Q : f.gain;
}

/**
 * Resolve the AudioParam / Tone.Signal an LFO key modulates for a track.
 * @param {Track} t @param {string} key @returns {(AudioParam|{value:number}|null)}
 */
export function getModTarget(t, key) {
  if (splitFxInstanceKey(key)) {
    const view = fxCopyView(t, key);
    return view ? getModTarget(view, baseModKey(key)) : null;
  }
  if (key === "mfx") return masterFeedParam(t);
  if (sendKeyOrdinal(key)) return sendParam(t, key);
  if (["vol","harm","timb","morph","decay","osc1","osc2","osc3","osc4","ultra","fm","noise"].includes(key)) {
    return t.voice?.getAudioParam(key) ?? null;
  }
  // silverbox accent + tune: AudioParams on the worklet node, under their own keys
  // (the generic list above only covers the shared slider names).
  if (key === "silverbox_accent") return t.voice?.getAudioParam?.("sbaccent") ?? null;
  if (key === "silverbox_tune")   return t.voice?.getAudioParam?.("sbtune") ?? null;
  // Contagion panel controls: AudioParams on its worklet node, under their own keys.
  // The saturation AMOUNT is `vsatamt` on the voice (`vsat` is the curve select
  // next to it, which isn't a param at all), so that one key needs translating.
  if (key.startsWith("contagion_")) {
    const which = after(key, "contagion_");
    return t.voice?.getAudioParam?.("v" + (which === "sat" ? "satamt" : which)) ?? null;
  }
  // Hexop: every panel control is an AudioParam on its worklet node, and the key
  // spells the param — hexop_3lvl is operator 3's level, d3lvl on the voice.
  if (key.startsWith("hexop_")) return t.voice?.getAudioParam?.("d" + after(key, "hexop_")) ?? null;
  // Electric guitar: same shape — gtr_bass is the amp's bass control, gtbass on
  // the voice, and an AudioParam on its worklet node.
  if (key.startsWith("gtr_")) return t.voice?.getAudioParam?.("gt" + after(key, "gtr_")) ?? null;
  if (key.startsWith("bas_")) return t.voice?.getAudioParam?.("bs" + after(key, "bas_")) ?? null;
  // Subby: same again — sub_xover is the crossover, subxover on the voice.
  if (key.startsWith("sub_")) return t.voice?.getAudioParam?.("sub" + after(key, "sub_")) ?? null;
  // Drone: drone_cfbk is the cloud feedback, drncfbk on the voice.
  if (key.startsWith("drone_")) return t.voice?.getAudioParam?.("drn" + after(key, "drone_")) ?? null;
  // Vox: vox_vib is the vibrato depth, sngvib on the voice.
  if (key.startsWith("vox_")) return t.voice?.getAudioParam?.("sng" + after(key, "vox_")) ?? null;
  // Lancet: lancet_tune is the tune, lnctune on the voice.
  if (key.startsWith("lancet_")) return t.voice?.getAudioParam?.("lnc" + after(key, "lancet_")) ?? null;
  // Halo: halo_bloom is the swell, hlobloom on the voice.
  if (key.startsWith("halo_")) return t.voice?.getAudioParam?.("hlo" + after(key, "halo_")) ?? null;
  // Siege: siege_tune is the kick's tuning, sgetune on the voice.
  if (key.startsWith("siege_")) return t.voice?.getAudioParam?.("sge" + after(key, "siege_")) ?? null;
  // Squall: squall_feed is the feedback, squfeed on the voice.
  if (key.startsWith("squall_")) return t.voice?.getAudioParam?.("squ" + after(key, "squall_")) ?? null;
  if (key.startsWith("foundry_")) return t.voice?.getAudioParam?.("fdy" + after(key, "foundry_")) ?? null;
  // Ladder: ladder_rate is the modulation oscillator's rate, ldrrate on the voice.
  if (key.startsWith("ladder_")) return t.voice?.getAudioParam?.("ldr" + after(key, "ladder_")) ?? null;
  // The filters inside a voice: drift_cut is the cutoff, drfcut on the voice,
  // and connectMod reaches every voice's copy.
  const vf = VOICE_FILTER_MODS.find(m => key === `${m.ns}_${m.k}`);
  if (vf) return t.voice?.getAudioParam?.(vf.param) ?? null;
  // Breath: breath_growl is the growl, brtgrowl on the voice.
  if (key.startsWith("breath_")) return t.voice?.getAudioParam?.("brt" + after(key, "breath_")) ?? null;
  // Aurora: aurora_motion is the per-voice movement, aurmotion on the voice.
  if (key.startsWith("aurora_")) return t.voice?.getAudioParam?.("aur" + after(key, "aurora_")) ?? null;
  // Oracle: oracle_slop is the voice cards' tuning spread, orcslop on the voice.
  if (key.startsWith("oracle_")) return t.voice?.getAudioParam?.("orc" + after(key, "oracle_")) ?? null;
  // Hellsine: hellsine_chaos is the feedback around the drive, hsnchaos on the voice.
  if (key.startsWith("hellsine_")) return t.voice?.getAudioParam?.("hsn" + after(key, "hellsine_")) ?? null;
  // Cartridge: cartridge_sweep is the pitch sweep, crtsweep on the voice.
  if (key.startsWith("cartridge_")) return t.voice?.getAudioParam?.("crt" + after(key, "cartridge_")) ?? null;
  if (key.startsWith("gloss_")) return t.voice?.getAudioParam?.("gls" + after(key, "gloss_")) ?? null;
  if (key.startsWith("creature_")) return t.voice?.getAudioParam?.("cre" + after(key, "creature_")) ?? null;
  if (key.startsWith("manifold_")) return t.voice?.getAudioParam?.("mfd" + after(key, "manifold_")) ?? null;
  if (key.startsWith("leviathan_")) return t.voice?.getAudioParam?.("lvn" + after(key, "leviathan_")) ?? null;
  // Trellis: trellis_bass is the bass level, trlbass on the voice.
  if (key.startsWith("trellis_")) return t.voice?.getAudioParam?.("trl" + after(key, "trellis_")) ?? null;
  if (key === "cutoff") return t.filterNode?.frequency ?? null;
  if (key === "reson")  return t.filterNode?.Q ?? null;
  // The eq: the band's own biquad, its gain, frequency or Q.
  const eqKey = eqKeyOfTarget(key);
  if (eqKey) return eqParam(t, eqKey);
  const rack = t.fxRack;
  if (!rack) return null;
  // The prism: its mix is the crossfade around the node, every knob on it an
  // AudioParam on the node (null on the pass-through fallback).
  if (key === "prism") return rack.prismWetBus?.gain ?? null;
  // The repeat stage likewise: the mix around the node, the knobs on it.
  if (key === "vocoder") return rack.vocoderWetBus?.gain ?? null;
  if (key.startsWith("vocoder_")) return rack.vocoderParams?.[after(key, "vocoder_")] ?? null;
  if (key === "repeat") return rack.repeatWetBus?.gain ?? null;
  if (key.startsWith("repeat_")) return rack.repeatParams?.[after(key, "repeat_")] ?? null;
  // The worklet stages (workletStages.js): the mix, and the knobs on the node.
  if (rack.ws) {
    const u = key.indexOf("_"), st = u < 0 ? key : key.slice(0, u);
    const w = rack.ws[st];
    if (w) return u < 0 ? w.wet.gain : (w.params[key.slice(u + 1)] ?? null);
  }
  if (key === "fuzzgun") return rack.fuzzgunWetBus?.gain ?? null;
  if (key.startsWith("fuzzgun_")) return rack.fuzzgunParams?.[after(key, "fuzzgun_")] ?? null;
  if (key.startsWith("prism_")) return rack.prismParams?.[after(key, "prism_")] ?? null;
  // The NAM stage likewise (nam.js).
  if (key === "nam") return rack.namWetBus?.gain ?? null;
  if (key.startsWith("nam_")) return rack.namParams?.[after(key, "nam_")] ?? null;
  // FX wet/amt targets (LFO adds on top of dry — crossfade fx still get movement).
  switch (key) {
    case "fuzz":         return rack.wetBus?.gain ?? null;
    case "delay":        return rack.delay?.wet ?? null;
    case "verb":         return rack.reverbCross?.fade ?? null;
    case "pan":          return rack.panStage?.pan ?? null;
    case "vinyl":        return rack.vinylWetBus?.gain ?? null;
    case "cassette":     return rack.cassetteWetBus?.gain ?? null;
    case "ringmod":      return rack.ringWet?.gain ?? null;
    case "shaper":       return rack.shaperWetBus?.gain ?? null;
    case "shaper_preamp":return rack.shaperPreamp?.gain ?? null;
    case "crush":        return rack.crushWetBus?.gain ?? null;
    case "autowah":      return rack.autowah?.wet ?? null;
    case "chorus":       return rack.chorus?.wet ?? null;
    case "phaser":       return rack.phaser?.wet ?? null;
    case "pitch":        return rack.pitchshift?.wet ?? null;
    // sub-params
    case "fuzz_drive":   return rack.fuzzDrive?.gain ?? null;
    case "fuzz_tone":    return rack.fuzzFilter?.frequency ?? null;
    case "fuzz_level":   return rack.fuzzLevel?.gain ?? null;
    case "vinyl_warmth": return rack.vinylLP?.frequency ?? null;
    case "ring_freq":    return rack.ringCarrier?.frequency ?? null;
    case "crush_bits":   return rack.crushBitsParam ?? null;
    case "crush_rate":   return rack.crushRateParam ?? null;
    case "chorus_rate":  return rack.chorus?.frequency ?? null;
    case "chorus_depth": return rack.chorus?.depth ?? null;  // may not be Signal — returns null if so
    case "phaser_rate":  return rack.phaser?.frequency ?? null;
    case "delay_time":   return rack.delay?.delayTime ?? null;
    case "delay_fbk":    return rack.delay?.feedback ?? null;
  }
  return null;
}

// Put a modulation source onto one of those params — SUMMED onto it, leaving
// the param's own value alone. Both mod sources go through here (the Tone.LFO
// and the scheduled gate the stepped shapes use).
//
// `source.connect(param)` cannot do that, and this is the one place it
// matters. Tone routes every signal→param connection through `connectSignal`,
// which first does `param.cancelScheduledValues(0)` and
// `param.setValueAtTime(0, 0)`: a signal feeding a param is normally that
// param's ONLY source, so Tone hands it the param outright. Here it is the
// opposite — the slider is the base and the LFO swings around it (the whole
// modulation model, and what modMotion draws its needle around). Left to
// Tone, switching an LFO on dropped the parameter to ZERO: a cutoff to 0Hz,
// a wet to dry, a hexop operator to silence. A native AudioParam came back the
// next time the slider was moved; a Tone.Param never did, because
// connectSignal also marks it `overridden`, and an overridden Param writes 0
// whatever value it is given (Param._fromType) — so a delay's wet stayed dry
// for the life of the rack, LFO removed or not.
//
// `Tone.connect` is the raw graph connect underneath, without that override
// step, so the param keeps its value and its schedule (a filter envelope
// mid-sweep included) and the source is simply summed on top. Teardown is
// unchanged: disconnect/dispose still remove the edge, and now leave the base
// behind rather than a zero.
function connectMod(source, param) {
  // Kept running while its track sleeps (trackSleep.js): an oscillator that
  // only reaches a sleeping track is not run, and would come back out of step.
  try { Tone.connect(source, modSink()); } catch {}
  // Every copy of the param: a pooled voice has one per voice (fanOf).
  for (const p of fanOf(param)) {
    try { Tone.connect(source, p); }
    catch (e) { console.warn("mod connect failed", e); }
  }
}
let _modSink = null;
/** A gain of 0 into the output: reached by the graph, never heard. */
function modSink() {
  const ctx = Tone.getContext().rawContext;
  if (_modSink?.ctx !== ctx) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(ctx.destination);
    _modSink = { ctx, g };
  }
  return _modSink.g;
}
export { TRACK_FX_LFO_KEYS } from "./constants.js";
// FX params with no AudioParam / Signal handle — driven by a JS-side LFO that
// polls in a RAF loop and applies values through the corresponding setter.
// `CURVED_LFO_KEYS` (cutoff, ring_freq, shaper_preamp) rides the same loop for
// a different reason: they DO have an AudioParam, but it's reached through an
// exponential curve, so the loop has to compute a KNOB position (same as every
// other setter key) before converting it — see syncLFO's curved branch, which
// intercepts these three before they reach the rest of this Set's handling.
export const SETTER_LFO_KEYS = new Set([
  "vinyl_wow","cassette_flutter","cassette_sat",
  "shaper_amt",
  "autowah_sens","autowah_range",
  "phaser_depth","chorus_depth","pitch_semi","reverb_decay",
  "wt_scan_start","wt_scan_range",
  "gran_speed","gran_pitch","gran_window","gran_jitter","gran_detune","gran_pan",
  "euclid_pulses","euclid_steps","euclid_rotate",
  ...CHANCE_MOD_KEYS.map(k => `chance_${k}`),
  ...CURVED_LFO_KEYS,
]);

// Granular mod keys → the track param each drives. Grains read these when they
// are scheduled, so a sequenced note takes one value per hit and a held note
// re-reads every scheduler tick.
export const GRAN_LFO_PARAM = {
  gran_speed: "gspeed", gran_pitch: "gpitch", gran_window: "gwindow",
  gran_jitter: "gjitter", gran_detune: "gdetune", gran_pan: "gpan",
};

// Read the user's current 0..1 base value for a setter LFO target so the LFO
// swings AROUND that value instead of overwriting it.
export function setterLfoBase(t, key) {
  if (splitFxInstanceKey(key)) {
    const view = fxCopyView(t, key);
    return view ? setterLfoBase(view, baseModKey(key)) : 0.5;
  }
  // Euclid's counts: the knobs on the panel are the base, as 0..1 across their
  // own (track-length-dependent) range.
  if (key.startsWith("euclid_")) {
    const k = key.slice(7);
    // trackEuclid, not liveEuclid: the base has to be the stored knob, or the
    // LFO would swing around its own output.
    return euclidToUnit(t, k, trackEuclid(t)[k]);
  }
  // The chance generator's six: the knobs on its panel are the base, as 0..1
  // across their own (constant) ranges. trackChance, not liveChance, for the
  // reason above — an LFO must not swing around its own output.
  if (key.startsWith("chance_")) {
    const k = key.slice(7);
    return chanceToUnit(k, trackChance(t)[k]);
  }
  // Wave-scan window lives on the track's wavetable config, not the fx rack.
  if (key === "wt_scan_start") return t.wavetable?.scan?.start ?? 0;
  if (key === "wt_scan_range") return t.wavetable?.scan?.range ?? 1;
  // Granular grain controls: the track's own sliders are the base, converted
  // into the 0..1 the LFO swings around.
  const granParam = GRAN_LFO_PARAM[key];
  if (granParam) return granToUnit(granParam, t.params?.[granParam] ?? GRAN_DEFAULTS[granParam]);
  // Cutoff lives on the track's own filter, not the fx rack — read before the
  // rack gate below, since a track has a filter whether or not it has a rack.
  if (key === "cutoff") return t.filter?.cutoff ?? 1;
  // An eq frequency or Q: the panel's value, in octaves of its travel.
  const eqKey = eqKeyOfTarget(key);
  if (eqKey) return eqToUnit(eqKey, eqValue(t.eq, eqKey));
  const c = t.fxRack?.config;
  if (!c) return 0.5;
  switch (key) {
    case "vinyl_wow":        return c.vinyl?.wow ?? 0.3;
    case "cassette_flutter": return c.cassette?.flutter ?? 0.3;
    case "cassette_sat":     return c.cassette?.sat ?? 0.4;
    case "shaper_amt":       return c.shaper?.amount ?? 0.5;
    case "shaper_preamp":    return c.shaper?.preamp ?? 0.5;
    case "ring_freq":        return c.ringmod?.freq ?? 0.35;
    case "autowah_sens":     return c.autowah?.sens ?? 0.5;
    case "autowah_range":    return c.autowah?.range ?? 0.5;
    case "phaser_depth":     return c.phaser?.depth ?? 0.5;
    case "chorus_depth":     return c.chorus?.depth ?? 0.5;
    case "pitch_semi":       return (((c.pitchshift?.semitones ?? 0) + 12) / 24);
    case "reverb_decay":     return Math.max(0, Math.min(1, ((c.reverb?.decay ?? 2) - 0.2) / 7.8));
  }
  return 0.5;
}

// Apply a 0..1 LFO value to a setter-only FX target. Pokes the audio graph
// directly WITHOUT updating rack.config — the user's slider value remains the
// stored base, and the slider's onInput keeps writing config on user moves.
export function applySetterLfoValue(t, key, v) {
  v = Math.max(0, Math.min(1, v));
  // Curved AudioParam targets (cutoff, ring_freq, shaper_preamp): `v` is the
  // shape's target KNOB position, same as any other setter key. Converting
  // both it and the current base through the target's own curve and summing
  // only the DIFFERENCE onto the persistent Signal (built in syncLFO) is what
  // makes depth 100% reach the real ceiling/floor from wherever the base
  // sits — a fixed native-unit swing can't do that on an exponential curve.
  if (isCurvedKey(key)) {
    const node = t.lfos?.[key];
    if (!node?.signal) return;
    const curve = CURVED_LFO_CURVES[baseModKey(key)];
    const base = setterLfoBase(t, key);
    try { node.signal.value = curve.to(v) - curve.to(base); } catch {}
    return;
  }
  if (splitFxInstanceKey(key)) {
    const view = fxCopyView(t, key);
    if (view) applySetterLfoValue(view, baseModKey(key), v);
    return;
  }
  // Euclid: write the live override, never the stored setting, so the knob
  // stays the base the LFO swings around. The generator reads it at step time.
  if (key.startsWith("euclid_")) {
    setEuclidLive(t, key.slice(7), euclidFromUnit(t, key.slice(7), v));
    return;
  }
  // Chance: same as euclid — write the live override, never the stored knob. The
  // generator reads it when it next builds a throw.
  if (key.startsWith("chance_")) {
    const k = key.slice(7);
    setChanceLive(t, k, chanceFromUnit(k, v));
    return;
  }
  // The wave scan reads its window off the voice's own live scan object, so the
  // modulation moves the sweep without disturbing the stored slider values.
  if (key === "wt_scan_start" || key === "wt_scan_range") {
    const sc = t.voice?.scan;
    if (sc) sc[key === "wt_scan_start" ? "start" : "range"] = v;
    return;
  }
  // Granular: write the live voice only, never t.params, so the slider stays the
  // base the LFO swings around.
  const granParam = GRAN_LFO_PARAM[key];
  if (granParam) {
    try { t.voice?.setParam?.(granParam, granFromUnit(granParam, v)); } catch {}
    return;
  }
  const rack = t.fxRack;
  if (!rack) return;
  switch (key) {
    case "vinyl_wow": {
      const base = 0.005, span = 0.0008 + v * 0.006;
      try { rack.vinylWowLFO.min = base - span; rack.vinylWowLFO.max = base + span; } catch {}
      return;
    }
    case "cassette_flutter": {
      const base = 0.003, span = 0.0004 + v * 0.004;
      try { rack.cassetteFlutterLFO.min = base - span; rack.cassetteFlutterLFO.max = base + span; } catch {}
      return;
    }
    case "cassette_sat":
      try {
        // Cached per amount (curves.js), so the same curve object comes back
        // for the same value and the 8KB copy to the render thread is skipped.
        const c = makeCassetteSatCurve(v);
        if (rack._liveCassetteCurve !== c) { rack._liveCassetteCurve = c; rack.cassetteSat.curve = c; }
      } catch {}
      return;
    case "shaper_amt":
      try {
        const mode = rack.config?.shaper?.mode ?? "fold";
        const c = makeShaperCurve(mode, v);
        if (rack._liveShaperCurve !== c) { rack._liveShaperCurve = c; rack.shaperNode.curve = c; }
      } catch {}
      return;
    case "autowah_sens":
      try { rack.autowah.sensitivity = -10 - v * 30; } catch {}
      return;
    case "autowah_range":
      try { rack.autowah.octaves = 1 + v * 4; } catch {}
      return;
    case "phaser_depth":
      try { rack.phaser.octaves = 1 + v * 5; } catch {}
      return;
    case "chorus_depth":
      try { rack.chorus.depth = v; } catch {}
      return;
    case "pitch_semi":
      // Don't round — Tone.PitchShift.pitch accepts fractional semitones, and
      // rounding eats every modulation narrower than ±0.5 semitone (which is
      // exactly the range a vibrato-style mod wants to live in).
      try { rack.pitchshift.pitch = v * 24 - 12; } catch {}
      return;
    case "reverb_decay":
      // One write to one AudioParam on the reverb worklet — the tail length is
      // a coefficient, not an impulse response, so this is as cheap as any
      // other setter here. The stored knob is left alone.
      try { rack.setReverbDecayLive?.(0.2 + v * 7.8); } catch {}
      return;
  }
}

// ---- the stepped shapes: euclid + random square --------------------------
//
// Two of the six shapes aren't waveforms, and they share their machinery: they
// hold a value for a whole step and then jump, so neither is expressible as a
// Tone.LFO oscillator type and both are driven by a Tone.Signal scheduled ahead
// (see makeStepGate). What differs between them is only where the value for
// step n comes from — the ring, or the hash.

/** Shapes that step rather than sweep, and so take the scheduled-signal path
 *  instead of a Tone.LFO. */
export function isSteppedShape(type) { return type === "euclid" || type === "randsq"; }

// ---- the random square shape ---------------------------------------------
//
// Sample-and-hold: a fresh random value each cycle, held flat until the next
// one. The value for step n is a HASH of (this lfo, n) rather than a draw from
// a running generator, because three separate code paths have to agree on it —
// the taps scheduled ahead into the audio graph, the rAF setter loop, and the
// needle modMotion.js draws on the knob. A hash gives all three the same answer
// from the step index alone, with no shared state to keep in step and nothing
// extra in the saved song.
//
// The seed is the track's id and the target's key, so two tracks with a random
// square on the same parameter don't move together. Ids are handed out afresh
// on load (see the macro pads), so a song replays with a different sequence
// than it was written with — a random modulation that came back identical every
// time would be a sequence, not a random one.

/** @param {Track} t @param {string} key */
function lfoSeed(t, key) {
  const str = `${t?.id ?? 0}|${key}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** 0..1 for step `n` of the sequence `seed` names. */
function randStep(seed, n) {
  let h = (seed ^ Math.imul(n | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

// ---- the euclid shape ----------------------------------------------------
//
// A fifth LFO shape, and the odd one out: the other four are waveforms, this
// one is a rhythm. The ring steps at the LFO's rate — a division of 1/16 means
// one ring step per sixteenth, as on every euclidean module — so the *cycle*
// is `steps` long rather than one period of a wave. Rests sit at zero and hits
// rise to the depth, which makes it unipolar where the waveforms are bipolar:
// a tap should lift a parameter off its slider and let it fall back, not swing
// it either side.
//
// It runs on any target the mod matrix already offers, so "euclidean filter
// sweep", "euclidean reverb throw" and "euclidean rotate on a euclidean track"
// all come out of one shape entry.

/** Per-LFO euclid settings, defaulted on read. Written lazily (see
 *  `defaultLFOConfig`) so a session doesn't carry four extra numbers on each of
 *  the ~180 mod entries per track just to say "this one is a sine". */
export function lfoEuclid(cfg) {
  return {
    pulses: Math.max(0, Math.round(cfg?.epulses ?? 4)),
    steps: Math.max(1, Math.round(cfg?.esteps ?? 8)),
    rotate: Math.max(0, Math.round(cfg?.erotate ?? 0)),
    decay: Math.max(0, Math.min(1, cfg?.edecay ?? 0.4)),
  };
}

/** Cached ring for an LFO's settings — the rAF loop asks per frame per LFO. */
const _ringCache = new Map();
function lfoRing(e) {
  const key = `${e.steps}|${e.pulses}|${e.rotate}`;
  let ring = _ringCache.get(key);
  if (!ring) {
    ring = euclideanRhythm(e.steps, Math.min(e.pulses, e.steps), e.rotate);
    if (_ringCache.size > 256) _ringCache.clear();
    _ringCache.set(key, ring);
  }
  return ring;
}

/**
 * Where step 0 of a stepped shape sits on the audio clock.
 *
 * A drifting sine is a texture; a drifting rhythm is a mistake, so a synced
 * euclid ring — or a synced random square, which is just as much a rhythm —
 * hangs off the moment the transport started rather than free-running from
 * whenever it was switched on. Unsynced (or stopped), it runs from the
 * context's own zero, which is stable for as long as the page is.
 */
function stepOrigin(cfg) {
  if (cfg.sync && state.playing && state._transportStartTime != null) return state._transportStartTime;
  return 0;
}

/** How far a tap has fallen `frac` of the way through its step. */
function tapEnvelope(frac, decay) {
  if (decay <= 0.02) return 1;                    // a gate: hold for the step
  return Math.exp(-frac / Math.max(0.02, 0.6 * (1 - decay) + 0.02));
}

/**
 * A shape's value at `phase` cycles in. Bipolar -1..1, except euclid, which is
 * a tap and so is 0..1 (see lfoBipolar for what happens to either afterwards).
 *
 * The phase knob is applied HERE, once, so every path that asks a shape where
 * it is — the setter loop and the display needle both — gets the offset for
 * free. The scheduled paths place taps in time instead and shift their origin.
 * @param {string} type @param {number} phase @param {LFOConfig} [cfg]
 * @param {number} [seed] identifies the sequence for the random shape
 */
export function evalLfoShape(type, phase, cfg, seed = 0) {
  const ph = phase + lfoPhase(cfg);
  const p = ph - Math.floor(ph);
  switch (type) {
    case "sine":     return Math.sin(2 * Math.PI * p);
    case "triangle": return p < 0.5 ? (p * 4 - 1) : (3 - p * 4);
    case "sawtooth": return p * 2 - 1;
    case "square":   return p < 0.5 ? 1 : -1;
    // Sample-and-hold: one draw per cycle, held flat across it.
    case "randsq":   return randStep(seed, Math.floor(ph)) * 2 - 1;
    // Unipolar 0..1: `phase` counts ring STEPS here, not wave cycles.
    case "euclid": {
      const e = lfoEuclid(cfg);
      const ring = lfoRing(e);
      const n = Math.floor(ph);
      const on = ring[((n % ring.length) + ring.length) % ring.length];
      return on ? tapEnvelope(ph - n, e.decay) : 0;
    }
  }
  return 0;
}

/** The note a retriggered LFO is counting from at `now`, or null: free running. */
const trigOf = (t, cfg, now) => (cfg?.retrig ? lastTrig(t._lfoTrigs, now) : null);

/** Steps elapsed at `now`. Absolute rather than accumulated, so a stepped shape
 *  can't drift away from the bar over a long session. */
function steppedPhase(t, cfg, now) {
  const stepHz = Math.max(0.01, effectiveRate(cfg));
  return (now - (trigOf(t, cfg, now) ?? stepOrigin(cfg))) * stepHz;
}

/** A waveform's phase, moved on by `dt`: back to the start when a note has gone by. */
function runningPhase(t, key, cfg, phase, now, dt) {
  const trig = trigOf(t, cfg, now), seen = t._trigSeen || (t._trigSeen = {});
  const hz = effectiveRate(cfg), fresh = trig != null && seen[key] !== trig;
  seen[key] = trig;
  return fresh ? (now - trig) * hz : (phase ?? 0) + dt * hz;
}

/** A step's peak-to-peak: the whole amount knob. Where it hangs relative to the
 *  slider is the polarity switch's business (see lfoBipolar). */
function steppedAmp(key, cfg) {
  return (cfg.depth ?? 0) * (LFO_AMP_SCALE[baseModKey(key)] ?? 1);
}

// A stepped LFO on an AudioParam target is a constant source scheduled ahead,
// not a Tone.LFO: there is no oscillator type for a rhythm, and none for a
// sample-and-hold either. The signal is summed onto the param exactly as the
// oscillator was, so the slider stays the base and everything downstream
// (disconnect, dispose, t.lfos) is unchanged.
//
// Scheduling ahead is what keeps the edges sample-accurate off a 60Hz loop —
// the same bargain the transport strikes. A step decided this frame is placed
// at the audio time it actually belongs at.
const STEP_LOOKAHEAD = 0.25;

function makeStepGate(param) {
  const signal = new Tone.Signal(0);
  connectMod(signal, param);
  return {
    isStepped: true,
    signal,
    nextStep: null,
    origin: null,
    stop() { try { this.signal.cancelScheduledValues(0); } catch {} },
    disconnect() { try { this.signal.disconnect(); } catch {} },
    dispose() { try { this.signal.dispose(); } catch {} },
  };
}

/** Place every step that starts inside the lookahead window, counted from `trig`
 *  (the newest note, retriggered) or the transport. */
function scheduleSteppedTaps(t, key, cfg, now, until = now + STEP_LOOKAHEAD) {
  const trig = trigOf(t, cfg, Infinity);
  const g = t.lfos[key];
  if (!g?.isStepped) return;
  const isRing = cfg.type === "euclid";
  const e = isRing ? lfoEuclid(cfg) : null;
  const ring = isRing ? lfoRing(e) : null;
  const seed = isRing ? 0 : trigSeed(lfoSeed(t, key), trig);
  const stepDur = 1 / Math.max(0.01, effectiveRate(cfg));
  // The phase knob moves the steps in time rather than changing their values,
  // which is the same offset the waveforms get, expressed the only way a
  // scheduled edge can express it.
  const origin = (trig ?? stepOrigin(cfg)) - lfoPhase(cfg) * stepDur;
  const from = Math.max(now, trig ?? 0);           // what an earlier note placed stays until this one
  const peak = steppedAmp(key, cfg);
  // Unipolar (the ring's default): rests sit on the knob and taps lift off it.
  // Bipolar: the same peak-to-peak, hung half either side, so a rest pulls the
  // parameter down as far as a tap pushes it up.
  const bip = lfoBipolar(cfg);
  const level = (u) => (bip ? (u - 0.5) * peak : u * peak);
  const restV = level(0);
  const tapV = level(1);
  // The transport starting (or stopping) moves the origin under us, so anything
  // already queued against the old one has to go.
  if (g.origin !== origin) {
    g.origin = origin;
    g.nextStep = null;
    try { g.signal.cancelScheduledValues(from); } catch {}
  }
  let n = g.nextStep ?? Math.floor((from - origin) / stepDur + 1e-9);
  for (let guard = 0; guard < 256; guard++) {
    const at = origin + n * stepDur;
    if (at > until) break;
    if (at >= from - stepDur) {
      const when = Math.max(at, from);
      if (isRing) {
        const on = ring[((n % ring.length) + ring.length) % ring.length];
        try {
          g.signal.setValueAtTime(on ? tapV : restV, when);
          if (on && e.decay > 0.02) {
            g.signal.setTargetAtTime(restV, when, Math.max(0.004, stepDur * 0.6 * (1 - e.decay)));
          }
        } catch {}
      } else {
        // Random square: one draw per cycle, held flat until the next — the
        // hold IS the shape, so there is no envelope on it.
        try { g.signal.setValueAtTime(level(randStep(seed, n)), when); } catch {}
      }
    }
    n++;
  }
  g.nextStep = n;
}

// A retriggered waveform on an AudioParam. A Tone.LFO cannot be restarted on a
// note to the sample, so this is one cycle of the shape as a looped buffer: a
// note stops the copy that is running and starts another, at the phase knob's
// place in the cycle, at the note's own time.
const WAVE_N = 16384;
const _waves = new WeakMap();
function waveBuffer(ctx, type) {
  let set = _waves.get(ctx);
  if (!set) _waves.set(ctx, set = {});
  if (!set[type]) {
    const b = ctx.createBuffer(1, WAVE_N, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < WAVE_N; i++) d[i] = evalLfoShape(type, i / WAVE_N);
    set[type] = b;
  }
  return set[type];
}
function makeRetrigWave(param) {
  const ctx = Tone.getContext().rawContext;
  const out = ctx.createGain(), depth = ctx.createGain(), lift = ctx.createConstantSource();
  out.gain.value = 1;
  depth.connect(out); lift.connect(out); lift.start();
  connectMod(out, param);
  return {
    isRetrig: true, nodes: new Set(), cur: null, type: "sine", hz: 1, phase: 0,
    set(type, hz, phase, lo, hi) {
      const turned = this.cur && type !== this.type;
      this.type = type; this.hz = hz; this.phase = phase;
      depth.gain.value = (hi - lo) / 2; lift.offset.value = (hi + lo) / 2;
      for (const n of this.nodes) n.playbackRate.value = hz * WAVE_N / ctx.sampleRate;
      return turned;
    },
    // `into`: cycles already gone by at `at`
    start(at, into = 0) {
      const n = ctx.createBufferSource(), p = this.phase + into;
      n.buffer = waveBuffer(ctx, this.type); n.loop = true;
      n.playbackRate.value = this.hz * WAVE_N / ctx.sampleRate;
      n.connect(depth);
      n.start(at, (p - Math.floor(p)) * n.buffer.duration);
      try { this.cur?.stop(at); } catch {}
      this.cur = n; this.nodes.add(n);
      n.onended = () => { this.nodes.delete(n); try { n.disconnect(); } catch {} };
    },
    stop() { for (const n of this.nodes) { try { n.stop(); } catch {} } try { lift.stop(); } catch {} this.cur = null; },
    disconnect() { try { out.disconnect(); } catch {} },
    dispose() { try { depth.disconnect(); lift.disconnect(); } catch {} },
  };
}

/** Which of the three sources an LFO on an AudioParam is played by. */
const sourceKind = (lfo) => (lfo.isStepped ? "stepped" : lfo.isRetrig ? "retrig" : "wave");

/**
 * A note starts on this track at `at`: every LFO set to retrigger starts its
 * cycle again there. Called for a step that plays and for a live key.
 * @param {Track} t @param {number} at audio time
 */
export function retriggerLFOs(t, at) {
  const now = state.audioCtx?.currentTime ?? 0;
  const list = t._lfoTrigs || (t._lfoTrigs = []);
  const hit = Object.keys(t.lfos || {}).filter(k => t.lfos[k] && t.lfoConfig[k]?.enabled && t.lfoConfig[k].retrig);
  const newest = lastTrig(list);
  if (newest == null || at > newest) {
    // The steps before this note still belong to the last one.
    for (const k of hit) if (t.lfos[k].isStepped) scheduleSteppedTaps(t, k, t.lfoConfig[k], now, at - 1e-4);
  }
  if (!pushTrig(list, at, now)) return;
  for (const k of hit) {
    const lfo = t.lfos[k];
    if (lfo.isStepped) scheduleSteppedTaps(t, k, t.lfoConfig[k], now, Math.max(at, now + STEP_LOOKAHEAD));
    else if (lfo.isRetrig) lfo.start(Math.max(at, now));
  }
}

/**
 * Where an LFO's shape is right now, as a 0..1 lift, so the knob it is moving
 * can draw a needle at the value the parameter has actually been pushed to
 * (modMotion.js). Null when the key isn't a running LFO of this kind.
 *
 * Two shapes of clock, for the same reason the setter loop has two: a ring is
 * timed absolutely off the transport so it can't drift away from the bar, and
 * a waveform keeps a running phase so changing its rate doesn't jump it. This
 * phase is the display's own — the Tone.LFO driving the audio free-runs inside
 * the graph with no phase to read back, so the two agree on rate and depth but
 * not on where in the cycle they happen to be.
 * @param {Track} t @param {string} key @param {number} now @param {number} dt
 * @returns {number|null}
 */
export function lfoLiftNow(t, key, now, dt) {
  const cfg = t.lfoConfig?.[key];
  if (!cfg?.enabled) return null;
  const seed = trigSeed(lfoSeed(t, key), trigOf(t, cfg, now));
  if (isSteppedShape(cfg.type)) {
    const v = evalLfoShape(cfg.type, steppedPhase(t, cfg, now), cfg, seed);
    // The ring is already a 0..1 lift; the random square is a wave's -1..1.
    return cfg.type === "euclid" ? v : (v + 1) * 0.5;
  }
  const phases = t._modPhase || (t._modPhase = {});
  const phase = runningPhase(t, key, cfg, phases[key], now, dt);
  phases[key] = phase;
  return (evalLfoShape(cfg.type || "sine", phase, cfg, seed) + 1) * 0.5;
}

// One RAF loop drives every active setter LFO across every track.
export let _setterLfoRafId = null;
export function startSetterLfoLoopIfNeeded() {
  if (_setterLfoRafId != null) return;
  let lastT = (state.audioCtx?.currentTime ?? performance.now() / 1000);
  const tick = () => {
    const now = state.audioCtx?.currentTime ?? performance.now() / 1000;
    const dt = Math.max(0, Math.min(0.1, now - lastT));
    lastT = now;
    let anyActive = false;
    for (const t of state.tracks) {
      // Stepped LFOs on AudioParam targets: this loop only decides what to
      // queue — the steps themselves are placed at their exact audio times
      // (scheduleSteppedTaps), so the edges don't inherit the frame rate.
      if (t._stepLfoKeys?.size) {
        for (const key of t._stepLfoKeys) {
          const cfg = t.lfoConfig[key];
          if (!cfg?.enabled || !isSteppedShape(cfg.type)) continue;
          anyActive = true;
          scheduleSteppedTaps(t, key, cfg, now);
        }
      }
      // The rack gate is for the fx targets; the two generators' controls are
      // the sequencer's, and run whether or not audio has been built.
      if (!t._setterLfoPhase) continue;
      const hasRack = !!t.fxRack;
      for (const key of t._setterKeys || SETTER_LFO_KEYS) {
        const cfg = t.lfoConfig[key];
        if (!cfg?.enabled) continue;
        if (!hasRack && !key.startsWith("euclid_") && !key.startsWith("chance_")) continue;
        anyActive = true;
        // A stepped shape is timed from the clock, not accumulated frame by
        // frame — see stepOrigin. A waveform can keep its running phase, which
        // is what lets its rate change without a jump.
        let phase;
        if (isSteppedShape(cfg.type)) {
          phase = steppedPhase(t, cfg, now);
        } else {
          phase = runningPhase(t, key, cfg, t._setterLfoPhase[key], now, dt);
        }
        t._setterLfoPhase[key] = phase;
        const shape = evalLfoShape(cfg.type || "sine", phase, cfg, trigSeed(lfoSeed(t, key), trigOf(t, cfg, now)));
        const base = setterLfoBase(t, key);
        // Normalize every shape to a 0..1 lift first — the waveforms and the
        // random square come back bipolar, the ring unipolar — then place that
        // lift either side of the base or wholly above it. Same peak-to-peak
        // from the same knob.
        const u = cfg.type === "euclid" ? shape : (shape + 1) * 0.5;
        const amt = cfg.depth ?? 0;
        let v;
        if (isCurvedKey(key)) {
          // A fixed peak-to-peak hung around the base (the formula below)
          // wastes half its swing whenever the base is already near an edge
          // — cutoff at 0 with depth 100% would swing -0.5..+0.5 and only
          // ever reach 0.5, the ceiling unreachable no matter how the depth
          // knob is turned. These three are exactly the ones the whole
          // point was to make reach the true ceiling/floor (see
          // CURVED_LFO_KEYS in constants.js), so each half of the swing is
          // scaled by the room actually available to that extreme instead —
          // depth 100% then reaches exactly 0 and exactly 1 from ANY base,
          // and at a centered base (0.5) this is identical to the fixed
          // formula (base and 1-base are equal there).
          v = lfoBipolar(cfg)
            ? (u >= 0.5 ? base + (u - 0.5) * 2 * (1 - base) * amt
                        : base - (0.5 - u) * 2 * base * amt)
            : base + u * (1 - base) * amt;
        } else {
          v = base + (lfoBipolar(cfg) ? (u - 0.5) * amt : u * amt);
        }
        // These targets are already in the slider's own 0..1, so the value the
        // setter writes is exactly where the knob's needle belongs. Recorded
        // rather than recomputed: modMotion.js would otherwise have to keep a
        // second phase accumulator alongside this one and hope they agreed.
        (t._modLive || (t._modLive = {}))[key] = v;
        applySetterLfoValue(t, key, v);
      }
    }
    _setterLfoRafId = anyActive ? requestAnimationFrame(tick) : null;
  };
  _setterLfoRafId = requestAnimationFrame(tick);
}

// Which modulation keys make sense for the current engine? Voice-independent
// so the picker hides irrelevant entries even before audio is initialized.
/**
 * Whether an LFO key applies to this track's engine (gates the mod picker).
 * @param {Track} t @param {string} key @returns {boolean}
 */export function canModulate(t, key) {
  // A copy's target exists only while the copy is on the track.
  const inst = splitFxInstanceKey(key);
  if (inst && !t.fxConfig?.[fxStageOfModKey(key)]) return false;
  return canModulateKey(t.engineKey, key, { euclid: !!t.euclid?.on, chance: !!t.chance?.on, mfx: hasMasterFeed(t), sends: sendKeyOrdinal(key) ? sendOrdinals(t) : null });
}
export function syncLFO(t, key, { refresh = true } = {}) {
  const cfg = t.lfoConfig[key] || { enabled: false };
  let lfo = t.lfos[key];
  // The setter loop walks the global setter keys, plus any copy's.
  if (splitFxInstanceKey(key) && isSetterKey(key)) {
    const keys = t._setterKeys || (t._setterKeys = new Set(SETTER_LFO_KEYS));
    if (cfg.enabled) keys.add(key);
  }

  // FX-target LFOs must keep their stage wired into the rack's chain even at
  // wet 0 (the LFO signal adds on top of the base) — re-evaluate stage bypass.
  if (refresh) { try { t.fxRack?.refreshStageActivity?.(); } catch {} }

  // ── curved AudioParam LFO path (cutoff, ring_freq, shaper_preamp) ──
  //
  // These DO have a real AudioParam (getModTarget still resolves them), but a
  // fixed native-unit swing summed straight onto it can't be made to reach the
  // knob's ceiling from an arbitrary base on an exponential curve (see
  // CURVED_LFO_KEYS's comment in constants.js). So instead of a Tone.LFO, a
  // plain Signal sums the difference between the curve at the shape's target
  // knob position and the curve at the current base — computed every frame by
  // the same setter loop every other setter key uses (this key is also in
  // SETTER_LFO_KEYS, for the RAF loop and the needle), which is why this
  // branch has to run first and return: the generic setter-key branch below
  // would otherwise tear the persistent Signal down on every call.
  if (isCurvedKey(key)) {
    if (!cfg.enabled) {
      if (lfo) {
        try { lfo.disconnect(); } catch {}
        try { lfo.dispose(); } catch {}
        t.lfos[key] = null;
      }
      if (t._setterLfoPhase && t._setterLfoPhase[key] != null) {
        delete t._setterLfoPhase[key];
        if (t._modLive) delete t._modLive[key];
      }
      return;
    }
    if (!state.ready) return;
    const param = getModTarget(t, key);
    if (!param) return;
    if (!lfo?.isCurved) {
      if (lfo) { try { lfo.disconnect(); } catch {} try { lfo.dispose(); } catch {} }
      const signal = new Tone.Signal(0);
      connectMod(signal, param);
      lfo = t.lfos[key] = {
        isCurved: true,
        signal,
        stop() {},
        disconnect() { try { this.signal.disconnect(); } catch {} },
        dispose() { try { this.signal.dispose(); } catch {} },
      };
    }
    if (!t._setterLfoPhase) t._setterLfoPhase = {};
    if (t._setterLfoPhase[key] == null) t._setterLfoPhase[key] = 0;
    startSetterLfoLoopIfNeeded();
    return;
  }

  // ── setter-driven LFO path (FX params without an AudioParam target) ──
  if (isSetterKey(key)) {
    if (lfo) {
      try { lfo.stop(); } catch {}
      try { lfo.disconnect(); } catch {}
      try { lfo.dispose(); } catch {}
      t.lfos[key] = null;
    }
    if (!cfg.enabled) {
      if (t._setterLfoPhase && t._setterLfoPhase[key] != null) {
        delete t._setterLfoPhase[key];
        if (t._modLive) delete t._modLive[key];
        // Euclid keeps its live overrides in a separate object rather than in
        // the audio graph, so releasing means deleting the override — writing
        // the base back would leave the control looking driven forever.
        if (key.startsWith("euclid_")) clearEuclidLive(t, key.slice(7));
        else if (key.startsWith("chance_")) clearChanceLive(t, key.slice(7));
        // restore base value to the audio graph so the param stops where the slider sits
        else applySetterLfoValue(t, key, setterLfoBase(t, key));   // no-ops safely without a rack
      }
      return;
    }
    if (!t._setterLfoPhase) t._setterLfoPhase = {};
    if (t._setterLfoPhase[key] == null) t._setterLfoPhase[key] = 0;
    startSetterLfoLoopIfNeeded();
    return;
  }

  if (!cfg.enabled) {
    if (lfo) {
      try { lfo.stop(); } catch {}
      try { lfo.disconnect(); } catch {}
      try { lfo.dispose(); } catch {}
      t.lfos[key] = null;
    }
    t._stepLfoKeys?.delete(key);
    return;
  }
  if (!state.ready) return;
  const param = getModTarget(t, key);
  if (!param) return;

  // Neither a rhythm nor a sample-and-hold is an oscillator type, so the
  // stepped shapes swap the source: a scheduled constant instead of a Tone.LFO,
  // summed onto the same param. Switching between a stepped shape and a
  // waveform therefore means rebuilding, not retuning.
  const wantStepped = isSteppedShape(cfg.type);
  if (lfo && sourceKind(lfo) !== (wantStepped ? "stepped" : cfg.retrig ? "retrig" : "wave")) {
    try { lfo.stop(); } catch {}
    try { lfo.disconnect(); } catch {}
    try { lfo.dispose(); } catch {}
    lfo = t.lfos[key] = null;
  }
  if (wantStepped) {
    if (!lfo) lfo = t.lfos[key] = makeStepGate(param);
    // Anything already queued was placed against the settings that just
    // changed — depth, rate, phase and the ring all move the steps.
    lfo.nextStep = null;
    lfo.origin = null;
    try { lfo.signal.cancelScheduledValues(state.audioCtx?.currentTime ?? 0); } catch {}
    (t._stepLfoKeys || (t._stepLfoKeys = new Set())).add(key);
    startSetterLfoLoopIfNeeded();
    return;
  }

  // The amount knob is the peak-to-peak; the polarity switch decides where it
  // hangs — half either side of the slider, or all of it above.
  const span = cfg.depth * (LFO_AMP_SCALE[baseModKey(key)] ?? 1);
  const bipolar = lfoBipolar(cfg);
  const lo = bipolar ? -span / 2 : 0;
  const hi = bipolar ? span / 2 : span;
  const hz = effectiveRate(cfg);
  // Tone counts phase in degrees. Assigning it rebuilds the wave, so it is only
  // written when it has actually moved — every other control on the row calls
  // through here too, and a depth nudge shouldn't restart the oscillator.
  const phaseDeg = lfoPhase(cfg) * 360;
  if (cfg.retrig) {
    const made = !lfo;
    if (made) lfo = t.lfos[key] = makeRetrigWave(param);
    // A new phase is heard from the next note; a new shape at once.
    if (lfo.set(cfg.type, hz, lfoPhase(cfg), lo, hi) || made) {
      const now = state.audioCtx?.currentTime ?? 0, trig = trigOf(t, cfg, now);
      lfo.start(now, trig == null ? 0 : (now - trig) * hz);
      for (const at of t._lfoTrigs || []) if (at > now) lfo.start(at);
    }
    return;
  }
  if (!lfo) {
    lfo = new Tone.LFO({ frequency: hz, min: lo, max: hi, type: cfg.type, phase: phaseDeg });
    lfo.start();
    connectMod(lfo, param);
    t.lfos[key] = lfo;
  } else {
    lfo.frequency.value = hz;
    lfo.min = lo;
    lfo.max = hi;
    lfo.type = cfg.type;
    if (Math.abs((lfo.phase ?? 0) - phaseDeg) > 0.001) lfo.phase = phaseDeg;
  }
}

export function syncAllLFOs(t) {
  // Anything still running that the matrix no longer names (a copy taken off,
  // a patch without it) is synced too, which switches it off.
  // The rack's stage wiring is asked once at the end, not once per key: with
  // ~180 keys that was 180 walks of every stage against the whole matrix.
  for (const k of new Set([...trackLfoKeys(t), ...Object.keys(t.lfos || {})])) syncLFO(t, k, { refresh: false });
  try { t.fxRack?.refreshStageActivity?.(); } catch {}
  try { applyWavetableScan(t); } catch (e) { console.warn("wavetable scan sync failed", e); }
}

export function disposeLFOs(t) {
  for (const k of Object.keys(t.lfos || {})) {
    const lfo = t.lfos[k];
    if (!lfo) continue;
    try { lfo.stop(); } catch {}
    try { lfo.disconnect(); } catch {}
    try { lfo.dispose(); } catch {}
    t.lfos[k] = null;
  }
  if (t._setterLfoPhase) t._setterLfoPhase = {};
  t._stepLfoKeys?.clear();
  try { t.fxRack?.refreshStageActivity?.(); } catch {}
}

export function retuneSyncedLFOs() {
  for (const t of state.tracks) {
    for (const k of trackLfoKeys(t)) {
      if (t.lfoConfig[k]?.enabled && t.lfoConfig[k].sync) syncLFO(t, k, { refresh: false });   // a tempo engages no fx stage
    }
    if (t.wavetable?.scan?.enabled && t.wavetable.scan.sync) applyWavetableScan(t);
  }
}

// ---- per-step automation -----------------------------------------------
// Lanes live on the pattern (t.patterns[i].automation[key] = { enabled, values })
// and are aliased to t.automation by aliasPattern(). Lane values are normalized
// 0..1 per step; applyAutomationAtStep maps that to the target's physical range.

