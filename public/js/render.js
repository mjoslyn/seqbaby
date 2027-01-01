import { toggleCue } from "./cue.js";
import { AUTOMATION_KEYS, AUTOMATION_TARGETS, canAutomate } from "./automation.js";
import { canSavePatches, engineByKey, getPatchConfig, populateEngineSelect, savePatch } from "./catalog.js";
import { applyTrackPatch, patchHas, serializeTrackPatch } from "./session.js";
import { FX_STAGE_LABELS, FX_STAGE_LEVEL_KEY, FX_STAGE_NEUTRAL, LFO_DIVS, fxChainOrder, fxInstanceIds, autoLabel, baseModKey, fxInstanceAutoKeys, fxStageLevel, fxStageOf, fxStageOfModKey, isFxInstanceId, LFO_KEYS, lfoDivIndex, lfoLabel, rateToSlider, sliderToRate } from "./constants.js";
import { showConfirmDialog, showInputDialog, showPatchSaveDialog, showSavedPatchPicker } from "./dialogs.js";
import { upgradeEngineSelect } from "./enginePicker.js";
import { PHONE_MQ, isMobileDevice, isPhoneLayout, setStatus } from "./dom.js";
import { HEXOP_ALG_LABELS, HEXOP_DEFAULTS, HEXOP_NUM_KEYS, HEXOP_PRESET_NAMES, HEXOP_SEL_KEYS, hexopPreset } from "./hexop.js";
import { BASS_DEFAULTS, BASS_NUM_KEYS, BASS_SEL_KEYS, BASS_TONE_NAMES, bassTone, bassToneDescription } from "./bass.js";
import { SUB_DEFAULTS, SUB_NUM_KEYS, SUB_SEL_KEYS, SUB_TONE_NAMES, subTone, subToneDescription } from "./subbass.js";
import { DRONE_DEFAULTS, DRONE_NUM_KEYS, DRONE_SEL_KEYS, DRONE_TONE_NAMES, droneTone, droneToneDescription } from "./drone.js";
import { VOX_DEFAULTS, VOX_NUM_KEYS, VOX_SEL_KEYS, VOX_TEXT_KEYS, VOX_TONE_NAMES, voxTone, voxToneDescription } from "./vox.js";
import { LANCET_DEFAULTS, LANCET_NUM_KEYS, LANCET_SEL_KEYS, LANCET_TONE_NAMES, lancetModelTip, lancetTone, lancetToneDescription } from "./lancet.js";
import { HALO_DEFAULTS, HALO_NUM_KEYS, HALO_SEL_KEYS, HALO_TONE_NAMES, haloModelTip, haloTone, haloToneDescription } from "./halo.js";
import { SIEGE_DEFAULTS, SIEGE_NUM_KEYS, SIEGE_SEL_KEYS, SIEGE_TONE_NAMES, siegeTone, siegeToneDescription } from "./siege.js";
import { SQUALL_DEFAULTS, SQUALL_NUM_KEYS, SQUALL_SEL_KEYS, SQUALL_TONE_NAMES, squallTone, squallToneDescription } from "./squall.js";
import { FOUNDRY_DEFAULTS, FOUNDRY_NUM_KEYS, FOUNDRY_SEL_KEYS, FOUNDRY_TONE_NAMES, foundryTone, foundryToneDescription, FOUNDRY_MACHINE_TIPS } from "./foundry.js";
import { LADDER_DEFAULTS, LADDER_NUM_KEYS, LADDER_SEL_KEYS, LADDER_TONE_NAMES, ladderTone, ladderToneDescription } from "./ladder.js";
import { BREATH_DEFAULTS, BREATH_KIND_TIPS, BREATH_NUM_KEYS, BREATH_SEL_KEYS, BREATH_TONE_NAMES, breathTone, breathToneDescription } from "./engineData.js";
import { AURORA_DEFAULTS, AURORA_NUM_KEYS, AURORA_SEL_KEYS, AURORA_SHAPE_TIPS, AURORA_TONE_NAMES, auroraTone, auroraToneDescription } from "./engineData.js";
import { ORACLE_DEFAULTS, ORACLE_NUM_KEYS, ORACLE_SEL_KEYS, ORACLE_TONE_NAMES, oracleTone, oracleToneDescription } from "./oracle.js";
import { CARTRIDGE_DEFAULTS, CARTRIDGE_NUM_KEYS, CARTRIDGE_SEL_KEYS, CARTRIDGE_ARP_TIPS, CARTRIDGE_TONE_NAMES, cartridgeTone, cartridgeToneDescription } from "./cartridge.js";
import { GLOSS_DEFAULTS, GLOSS_NUM_KEYS, GLOSS_SEL_KEYS, GLOSS_STUT_TIPS, GLOSS_TONE_NAMES, glossTone, glossToneDescription } from "./gloss.js";
import { CREATURE_DEFAULTS, CREATURE_NUM_KEYS, CREATURE_SEL_KEYS, CREATURE_TIME_TIPS, CREATURE_TONE_NAMES, creatureTone, creatureToneDescription } from "./creature.js";
import { HELLSINE_DEFAULTS, HELLSINE_NUM_KEYS, HELLSINE_SEL_KEYS, HELLSINE_STAGE_TIPS, HELLSINE_TONE_NAMES, hellsineTone, hellsineToneDescription } from "./hellsine.js";
import { MANIFOLD_DEFAULTS, MANIFOLD_NUM_KEYS, MANIFOLD_SEL_KEYS, MANIFOLD_MUT_TIPS, MANIFOLD_TONE_NAMES, manifoldTone, manifoldToneDescription } from "./manifold.js";
import { LEVIATHAN_DEFAULTS, LEVIATHAN_NUM_KEYS, LEVIATHAN_SEL_KEYS, LEVIATHAN_TABLE_TIPS, LEVIATHAN_TONE_NAMES, leviathanTone, leviathanToneDescription } from "./leviathan.js";
import { TRELLIS_DEFAULTS, TRELLIS_ENGINE_TIPS, TRELLIS_NUM_KEYS, TRELLIS_PLAY_TIPS, TRELLIS_SEL_KEYS, TRELLIS_TONE_NAMES, trellisTone, trellisToneDescription } from "./trellis.js";
import { euclideanRhythm, refreshEuclidUI, renderEuclidPanel, wireEuclidPanel } from "./euclid.js";
import { refreshChanceUI, renderChancePanel, wireChancePanel } from "./chance.js";
import { randomizeMelody, randomizeTimbre } from "./generate.js";
import { GUITAR_DEFAULTS, GUITAR_NUM_KEYS, GUITAR_SEL_KEYS, GUITAR_TONE_NAMES, guitarTone, guitarToneDescription } from "./guitar.js";
import { wireWeavePanel } from "./weaveUI.js";
import { ICON_WEAVE, ICON_CHANCE, ICON_CLEAR, ICON_DICE, ICON_EUCLID, ICON_FILTER, ICON_FX, ICON_LOAD, ICON_ROLL, ICON_SAVE, ICON_SLIDERS, ICON_WAV, ICON_AUT, ICON_EQ, ICON_INSTRUMENT, ICON_MOD } from "./icons.js";
import { refreshKnobRange, setKnobReadout, upgradeKnobs } from "./knob.js";
import { canModulate, freshLfoEntry, lfoBipolar, lfoEuclid, lfoPhase, lfoRateLabel, syncAllLFOs, syncLFO, trackLfoKeys } from "./lfo.js";
import { autoOwns, fxShown, modOwns, refreshPanelBadges, refreshParamIndicators, trackControl } from "./paramTargets.js";
import { patternLocked, refreshPatternLockUI, refreshPatternSoundUI, setPatternLock } from "./patternSound.js";
import { loadBundledSample, loadGranularTexture, openGranularSourceModal, openSamplerSourceModal, pickAudioFileForTrack } from "./main.js";
import { defaultFxConfig, driveGainLabel, panLabel } from "./fxRack.js";
import { crushRateLabel } from "./crusher.js";
import { PRISM_KNOBS, PRISM_SELECTS, prismRateLabel, prismTimeLabel } from "./prism.js";
import { NAM_KNOBS, NamError, namCabMixLabel, namGainLabel, namGateLabel, namMicLabel, namModelLabel, namToneLabel, packNamIR, packNamModel } from "./nam.js";
import { NAM_CABS, NAM_NORMS } from "./soundDefaults.js";
import { syncNamRig } from "./namRig.js";
import {
  REPEAT_KNOBS, REPEAT_MODES, repeatGateLabel, repeatGridLabel, repeatIntervalLabel, repeatOffsetLabel,
  repeatPercentLabel, repeatPitchLabel,
} from "./repeat.js";
import { WORKLET_STAGE_KEYS, WORKLET_STAGE_SPECS, installStageRows, stageReadout, workletStageKnobs, workletStageSelects } from "./workletStages.js";
import { FX_STAGE_KEYS as RACK_ORDER } from "./constants.js";
import { FUZZGUN_KNOBS, FUZZGUN_PATTERN_NAMES, fuzzgunPercentLabel, fuzzgunRateLabel, fuzzgunSweepLabel, fuzzgunToneLabel } from "./fuzzgun.js";
import { VOCODER_KNOBS, VOCODER_SELECTS, vocoderFormantLabel, vocoderPitchLabel, vocoderReleaseLabel } from "./vocoder.js";
import { patternMeter, redetectDrumKit, stepsPerBarForMeter, stepsPerBeatForMeter } from "./meter.js";
import { refreshHexopAlgorithm, setEngineKey, setParam, updateGranularSpeedEnabled, updatePlaitsControlsVisibility, refreshVoxLyric, voxBankEdit } from "./params.js";
import { setTrackMasterFeed, applyCompressorConfig, eqAnalyser, EQ_BANDS, refreshCompSourceDropdowns, refreshNoiseBeds, refreshVocoderSourceDropdowns, setVocoderSource, refreshOutputSelects, releaseSilencedTracks, setEQ, setFilter, setTrackOutput, shiftSendModsFor } from "./signal.js";
import { ANALOG_FILTER_INFO, ANALOG_FILTER_TYPES, EQ_KEYS, eqValue } from "./soundDefaults.js";
import { mountEqDraw } from "./eqDraw.js";
import { state, trackSlot } from "./state.js";
import { launchClip } from "./clips.js";
import { markExternalEdit } from "./history.js";
import { openAutAsModal, openChanceAsModal, openWeaveAsModal, openCompAsModal, openEnvAsModal, openEqAsModal, openFilterAsModal, openFxAsModal, openGranularWavModal, openInstrumentAsModal, openModAsModal, openEuclidAsModal, openRollAsModal, openSampleEditorModal, openTrackMenu } from "./stepEditor.js";
import { openWavetableEditor } from "./wavetableEditor.js";
import { attachGridInteraction, paintStepCursor, renderStepGrid } from "./stepGrid.js";
import { copyTrackPattern, duplicateTrack, hasTrackClip, pasteTrackPattern, extendPatternByDuplicate, removeTrack, resizePattern, resizeTrack, shiftPatternEdit, shiftTrackOctave, truncatePattern } from "./track.js";
import { CONTAGION_NUM_KEYS, CONTAGION_SEL_KEYS } from "./contagion.js";
import { ANALOG_PATCHES, VOICE_FILTER_DEFAULTS, VOICE_FILTER_NUM_KEYS, VOICE_FILTER_SEL_KEYS } from "./engineData.js";
import { GRAN_DEFAULTS, GRAN_NUM_KEYS, GRAN_SEL_KEYS } from "./voices.js";


/** @typedef {import("./types.js").Track} Track */
/**
 * Build (or rebuild) a track's full DOM: head controls, synth row, step
 * grid, and the collapsible filter/env/fx/eq/comp/mod panels.
 * @param {Track} t
 */
/**
 * Mark a track as the target for computer-keyboard notes (and highlight it).
 * The highlight only shows while keyboard-notes mode is on (body.kbd-notes-on).
 * @param {Track} t
 */
export function setActiveTrack(t) {
  if (!t) return;
  // An fx bus has no instrument in it, so making it the keyboard's target would
  // just swallow every key. Clicking one leaves the previous track selected.
  if (t.engineKey === "bus") return;
  state.activeTrackId = t.id;
  for (const other of state.tracks) {
    other.el?.classList.toggle("is-kbd-active", other.id === t.id);
    paintStepCursor(other);    // the step-input cursor follows the keyboard's track
  }
  try { window.dispatchEvent(new CustomEvent("seqbaby:activetrack", { detail: { id: t.id } })); } catch {}
}

/**
 * Mute on an fx bus has to cut the audio. Everywhere else mute is the transport
 * withholding triggers, and a bus has none to withhold — it would go on passing
 * the tracks feeding it, untouched.
 * @param {Track} t
 */
export function applyBusMute(t) {
  if (t.voice?.type !== "bus") return;
  t.voice.setMuted?.(!!t.muted);
}

/**
 * A track is either muted or soloed, never mid-toggle to both — so each
 * button disables the other rather than letting them fight over the same
 * audible/silent question. Paints both buttons' pressed state too, since
 * every caller that needs one needs the other.
 * @param {Track} t
 */
export function refreshMuteSoloUI(t) {
  if (!t.el) return;
  const soloBtn = t.el.querySelector(".sq-track__solo");
  const muteBtn = t.el.querySelector(".sq-track__mute");
  if (soloBtn) {
    soloBtn.setAttribute("aria-pressed", String(!!t.soloed));
    soloBtn.disabled = !!t.muted;
  }
  if (muteBtn) {
    muteBtn.setAttribute("aria-pressed", String(!!t.muted));
    muteBtn.disabled = !!t.soloed;
  }
  t.el.classList.toggle("is-muted", !!t.muted);
  t.el.classList.toggle("is-soloed", !!t.soloed);
}

/**
 * Paint the dice button from the track: the fill is the density (how full the
 * next roll will be), the line along the bottom its note length.
 * @param {Track} t
 */
export function paintDiceDensity(t) {
  const btn = t.el?.querySelector(".track-dice");
  if (!btn) return;
  const d = Math.max(0, Math.min(1, t.density ?? 0.5));
  btn.style.setProperty("--dice-level", `${Math.round(d * 100)}%`);
  const l = Math.max(0, Math.min(1, t.noteLength ?? 0.5));
  btn.style.setProperty("--dice-length", `${Math.round(l * 100)}%`);
  btn.title = `random pattern, ${Math.round(d * 100)}% dense, note length ${Math.round(l * 100)}%. Drag up and down for density, left and right for length`;
  btn.setAttribute("aria-valuenow", String(Math.round(d * 100)));
}

/**
 * Make a button double as a level control: dragging it up/down sets a 0..1
 * value (the caller paints it in `set`), and a plain click still reaches the click handler.
 * Same drag idiom as the BPM field — a press only becomes a drag past a few
 * pixels. The click that ends a drag is flagged on the button
 * (`btn._levelDragged`) so the click handler can swallow it.
 * `enabled` (optional) says whether a press may start a drag at all; when it
 * answers false the press is an ordinary click.
 * `x` (optional) is a second value, dragged left/right. A drag sets one or the
 * other, whichever way it set off, so one cannot be nudged by the other.
 * @param {HTMLElement} btn
 * @param {{ get: () => number, set: (v: number) => void, enabled?: () => boolean,
 *           x?: { get: () => number, set: (v: number) => void } }} level
 */
export function attachLevelDrag(btn, level) {
  const PX_FULL_TRAVEL = 90;    // px from empty to full
  const PX_THRESH = 4;
  btn.style.touchAction = "none";
  btn.setAttribute("aria-valuemin", "0");
  btn.setAttribute("aria-valuemax", "100");
  let drag = null;
  btn.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (level.enabled && !level.enabled()) return;
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, startVal: 0, on: level, moved: false };
    // Capture straight away: the button is only ~28px tall, so a drag leaves it
    // almost immediately and without capture the moves would go elsewhere.
    try { btn.setPointerCapture(e.pointerId); } catch {}
  });
  btn.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    // Pointer capture retargets every move here until the button is released —
    // and Chrome emits a synthetic move after a scroll. If no button is down,
    // the drag is over (a pointerup we never saw), so drop it.
    if (e.pointerType === "mouse" && e.buttons === 0) { drag = null; return; }
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      const across = level.x ? Math.abs(dx) : 0;
      if (Math.max(Math.abs(dy), across) < PX_THRESH) return;
      drag.moved = true;
      if (level.x && across > Math.abs(dy)) drag.on = level.x;
      drag.startVal = drag.on.get();
    }
    const travel = drag.on === level ? -dy : dx;
    drag.on.set(Math.max(0, Math.min(1, drag.startVal + travel / PX_FULL_TRAVEL)));
    e.preventDefault();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    try { btn.releasePointerCapture(e.pointerId); } catch {}
    // A drag ends with a click event we don't want to act on — swallow it.
    btn._levelDragged = drag.moved;
    drag = null;
  };
  btn.addEventListener("pointerup", end);
  btn.addEventListener("pointercancel", end);
  btn.addEventListener("lostpointercapture", end);
}

// The dice is also two controls: click rolls a new pattern, dragging it up/down
// sets how full that roll comes out (the fill behind the icon), and left/right
// how long its notes are (the line along the bottom).
function attachDiceDensity(t, btn) {
  btn.setAttribute("role", "button");
  paintDiceDensity(t);
  attachLevelDrag(btn, {
    get: () => t.density ?? 0.5,
    set: (v) => { t.density = v; paintDiceDensity(t); },
    x: {
      get: () => t.noteLength ?? 0.5,
      set: (v) => { t.noteLength = v; paintDiceDensity(t); },
    },
  });
  // Kept as a click handler so the keyboard (Enter / Space) still rolls.
  btn.addEventListener("click", () => {
    if (btn._levelDragged) { btn._levelDragged = false; return; }
    randomizeMelody(t);
  });
}

/**
 * Write a track's whole sound — every synth param, the filter and its
 * envelope, the eq and the compressor — from the track state back into its
 * controls. For wherever the values changed underneath the sliders rather than
 * because of them: a session load, a patch load, a pattern-locked track
 * recalling a different sound.
 *
 * The fx rack and the mod matrix have their own repaint (refreshFxPanelUI /
 * renderModPanel) because they rebuild rows rather than set values.
 * @param {Track} t
 */
export function syncTrackSoundUI(t) {
  if (!t?.el) return;
  // Wherever the control is: the synth row and the panels leave the track for
  // a modal (the instrument modal on a phone, the filter's anywhere), and a
  // p-lock recall or a peer's edit can land while one is open.
  const q = (s) => trackControl(t, s);
  const set = (sel, val) => { const el = q(sel); if (el != null && val != null) el.value = val; };
  set(".p-vol",   t.params.vol);
  set(".p-harm",  t.params.harm);
  set(".p-timb",  t.params.timb);
  set(".p-morph", t.params.morph);
  set(".p-decay", t.params.decay);
  for (const k of ["osc1", "osc2", "osc3", "osc4", "ultra", "fm", "metal",
                   "osc1range", "osc2range",
                   "osc1wave", "osc2wave",
                   "osc2freq", "noise",
                   "sbwave", "sbaccent", "sbtune",
                   ...GRAN_NUM_KEYS, ...GRAN_SEL_KEYS,
                   ...CONTAGION_NUM_KEYS, ...CONTAGION_SEL_KEYS,
                   ...HEXOP_NUM_KEYS, ...HEXOP_SEL_KEYS,
                   ...GUITAR_NUM_KEYS, ...GUITAR_SEL_KEYS,
                   ...BASS_NUM_KEYS, ...BASS_SEL_KEYS,
                   ...SUB_NUM_KEYS, ...SUB_SEL_KEYS,
                   ...DRONE_NUM_KEYS, ...DRONE_SEL_KEYS,
                   ...VOX_NUM_KEYS, ...VOX_SEL_KEYS, ...VOX_TEXT_KEYS,
                   ...SIEGE_NUM_KEYS, ...SIEGE_SEL_KEYS,
                   ...SQUALL_NUM_KEYS, ...SQUALL_SEL_KEYS,
                   ...FOUNDRY_NUM_KEYS, ...FOUNDRY_SEL_KEYS,
                   ...LADDER_NUM_KEYS, ...LADDER_SEL_KEYS,
                   ...ORACLE_NUM_KEYS, ...ORACLE_SEL_KEYS,
                   ...AURORA_NUM_KEYS, ...AURORA_SEL_KEYS,
                   ...HELLSINE_NUM_KEYS, ...HELLSINE_SEL_KEYS,
                   ...CARTRIDGE_NUM_KEYS, ...CARTRIDGE_SEL_KEYS,
                   ...GLOSS_NUM_KEYS, ...GLOSS_SEL_KEYS,
                   ...CREATURE_NUM_KEYS, ...CREATURE_SEL_KEYS,
                   ...MANIFOLD_NUM_KEYS, ...MANIFOLD_SEL_KEYS,
                   ...LEVIATHAN_NUM_KEYS, ...LEVIATHAN_SEL_KEYS,
                   ...TRELLIS_NUM_KEYS, ...TRELLIS_SEL_KEYS,
                   ...BREATH_NUM_KEYS, ...BREATH_SEL_KEYS,
                   ...VOICE_FILTER_NUM_KEYS, ...VOICE_FILTER_SEL_KEYS,
                   ...LANCET_NUM_KEYS, ...LANCET_SEL_KEYS,
                   ...HALO_NUM_KEYS, ...HALO_SEL_KEYS]) {
    const el = q(`.p-${k}`);
    if (el && t.params[k] != null) {
      if (el.type === "checkbox") el.checked = t.params[k] === "on";
      else el.value = t.params[k];
    }
  }
  refreshVoxLyric(t);
  showFoundryMachine(t._foundryGroupEl || t.el, t.params.fdymachine);
  const gsync = q(".p-gsync");
  if (gsync) gsync.checked = !!t.params.gsync;
  set(".p-filtertype", t.filter.type);
  set(".p-cutoff", t.filter.cutoff);
  set(".p-reson",  t.filter.reson);
  set(".p-envamt", t.filter.env);
  set(".p-envatk", t.filter.attack);
  set(".p-envdec", t.filter.decay);
  set(".p-envsus", t.filter.sustain);
  set(".p-envrel", t.filter.release);
  const eqPanel = t._eqPanelEl || q(".sq-track__eq-panel");
  if (eqPanel) {
    for (const key of EQ_KEYS) {
      const el = eqPanel.querySelector(`.p-eq-${key}`);
      if (el) el.value = eqValue(t.eq, key);
    }
  }
  const compPanel = t._compPanelEl || q(".sq-track__comp-panel");
  if (compPanel) {
    compPanel.querySelector(".comp-enabled").checked = !!t.comp.enabled;
    compPanel.querySelector(".comp-threshold").value = t.comp.threshold;
    compPanel.querySelector(".comp-ratio").value     = t.comp.ratio;
    compPanel.querySelector(".comp-attack").value    = t.comp.attack;
    compPanel.querySelector(".comp-release").value   = t.comp.release;
    compPanel.querySelector(".comp-knee").value      = t.comp.knee;
    // The sidechain source belongs here with the rest of the compressor — it is
    // in the p-lock snapshot, so a pattern switch can change it under you. The
    // OPTIONS are refreshCompSourceDropdowns's job (it is the one that knows the
    // track list); this only restores the selection, and skips a value that has
    // no option yet — during a session load the other tracks don't all exist,
    // and that pass runs afterwards.
    const srcSel = compPanel.querySelector(".sq-comp__source");
    const want = String(t.comp.source || "self");
    if (srcSel && [...srcSel.options].some(o => o.value === want)) srcSel.value = want;
  }
  refreshHexopAlgorithm(t);
  // The sound just changed under the buttons too (session load, patch load,
  // p-lock recall all come through here), so the panel dots follow it — and
  // the rack's inline rows are rebuilt from the sound that arrived rather than
  // kept from the one that left, so a stage the last song showed at zero does
  // not follow the new one in (fxShown).
  t._fxShown = null;
  refreshPanelBadges(t);
}

/**
 * Push a track's hexop params back into the panel. Needed wherever the values
 * change underneath the controls rather than because of them — loading a voice,
 * applying a session or a patch. The four track sliders come too: brightness
 * and feedback are part of an FM voice, so a preset sets them.
 * @param {Track} t
 */
export function syncHexopPanel(t) {
  const root = t._hexopGroupEl || t.el?.querySelector(".sq-param-group--hexop");
  if (root) {
    for (const k of [...HEXOP_NUM_KEYS, ...HEXOP_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) {
        if (el.type === "checkbox") el.checked = t.params[k] === "on";
        else el.value = t.params[k];
      }
    }
  }
  refreshVoxLyric(t);
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  refreshHexopAlgorithm(t);
}

/**
 * Push a track's guitar params back into the panel, for wherever they changed
 * underneath the controls rather than because of them — loading a tone, a
 * session, a patch. The four track sliders come too: on a guitar the drive and
 * the sustain are as much part of the sound as the amp is.
 * @param {Track} t
 */
export function syncGuitarPanel(t) {
  const root = t._guitarGroupEl || t.el?.querySelector(".sq-param-group--guitar");
  if (root) {
    for (const k of [...GUITAR_NUM_KEYS, ...GUITAR_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the bass panel — a tone loads the whole rig, so every control
 * and the four track sliders have to be written back at once.
 * @param {Track} t
 */
export function syncBassPanel(t) {
  const root = t._bassGroupEl || t.el?.querySelector(".sq-param-group--bass");
  if (root) {
    for (const k of [...BASS_NUM_KEYS, ...BASS_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for subby's panel — a tone loads the whole patch, so every
 * control and the four track sliders have to be written back at once.
 * @param {Track} t
 */
export function syncSubPanel(t) {
  const root = t._subGroupEl || t.el?.querySelector(".sq-param-group--sub");
  if (root) {
    for (const k of [...SUB_NUM_KEYS, ...SUB_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the vox's panel.
 * @param {Track} t
 */
export function syncVoxPanel(t) {
  const root = t._voxGroupEl || t.el?.querySelector(".sq-param-group--vox");
  if (root) {
    for (const k of [...VOX_NUM_KEYS, ...VOX_SEL_KEYS, ...VOX_TEXT_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the lancet's panel.
 * @param {Track} t
 */
export function syncLancetPanel(t) {
  const root = t._lancetGroupEl || t.el?.querySelector(".sq-param-group--lancet");
  if (root) {
    for (const k of [...LANCET_NUM_KEYS, ...LANCET_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the breath's panel.
 * @param {Track} t
 */
export function syncBreathPanel(t) {
  const root = t._breathGroupEl || t.el?.querySelector(".sq-param-group--breath");
  if (root) {
    for (const k of [...BREATH_NUM_KEYS, ...BREATH_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the halo's panel.
 * @param {Track} t
 */
export function syncHaloPanel(t) {
  const root = t._haloGroupEl || t.el?.querySelector(".sq-param-group--halo");
  if (root) {
    for (const k of [...HALO_NUM_KEYS, ...HALO_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the trellis's panel.
 * @param {Track} t
 */
export function syncTrellisPanel(t) {
  const root = t._trellisGroupEl || t.el?.querySelector(".sq-param-group--trellis");
  for (const k of [...TRELLIS_NUM_KEYS, ...TRELLIS_SEL_KEYS]) {
    const el = root?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the hellsine's panel.
 * @param {Track} t
 */
export function syncHellsinePanel(t) {
  const root = t._hellsineGroupEl || t.el?.querySelector(".sq-param-group--hellsine");
  if (root) {
    for (const k of [...HELLSINE_NUM_KEYS, ...HELLSINE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the cartridge's panel.
 * @param {Track} t
 */
export function syncCartridgePanel(t) {
  const root = t._cartridgeGroupEl || t.el?.querySelector(".sq-param-group--cartridge");
  if (root) {
    for (const k of [...CARTRIDGE_NUM_KEYS, ...CARTRIDGE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the gloss's panel.
 * @param {Track} t
 */
export function syncGlossPanel(t) {
  const root = t._glossGroupEl || t.el?.querySelector(".sq-param-group--gloss");
  if (root) {
    for (const k of [...GLOSS_NUM_KEYS, ...GLOSS_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the creature's panel.
 * @param {Track} t
 */
export function syncCreaturePanel(t) {
  const root = t._creatureGroupEl || t.el?.querySelector(".sq-param-group--creature");
  if (root) {
    for (const k of [...CREATURE_NUM_KEYS, ...CREATURE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the manifold's panel.
 * @param {Track} t
 */
export function syncManifoldPanel(t) {
  const root = t._manifoldGroupEl || t.el?.querySelector(".sq-param-group--manifold");
  if (root) {
    for (const k of [...MANIFOLD_NUM_KEYS, ...MANIFOLD_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the leviathan's panel.
 * @param {Track} t
 */
export function syncLeviathanPanel(t) {
  const root = t._leviathanGroupEl || t.el?.querySelector(".sq-param-group--leviathan");
  if (root) {
    for (const k of [...LEVIATHAN_NUM_KEYS, ...LEVIATHAN_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the oracle's panel.
 * @param {Track} t
 */
export function syncOraclePanel(t) {
  const root = t._oracleGroupEl || t.el?.querySelector(".sq-param-group--oracle");
  if (root) {
    for (const k of [...ORACLE_NUM_KEYS, ...ORACLE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the aurora's panel.
 * @param {Track} t
 */
export function syncAuroraPanel(t) {
  const root = t._auroraGroupEl || t.el?.querySelector(".sq-param-group--aurora");
  if (root) {
    for (const k of [...AURORA_NUM_KEYS, ...AURORA_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2", "osc3", "osc4"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the siege's panel.
 * @param {Track} t
 */
export function syncSiegePanel(t) {
  const root = t._siegeGroupEl || t.el?.querySelector(".sq-param-group--siege");
  if (root) {
    for (const k of [...SIEGE_NUM_KEYS, ...SIEGE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the squall's panel.
 * @param {Track} t
 */
export function syncSquallPanel(t) {
  const root = t._squallGroupEl || t.el?.querySelector(".sq-param-group--squall");
  if (root) {
    for (const k of [...SQUALL_NUM_KEYS, ...SQUALL_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/** What the picked machine does with shape, edge and body, under its select. */
function showFoundryMachine(root, machine) {
  const el = root?.querySelector(".sq-foundry__tip");
  if (el) el.textContent = FOUNDRY_MACHINE_TIPS[machine] ?? "";
}

/**
 * The same, for the foundry's panel.
 * @param {Track} t
 */
export function syncFoundryPanel(t) {
  const root = t._foundryGroupEl || t.el?.querySelector(".sq-param-group--foundry");
  if (root) {
    for (const k of [...FOUNDRY_NUM_KEYS, ...FOUNDRY_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
    showFoundryMachine(root, t.params.fdymachine);
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * The same, for the ladder's panel: the oscillator bank, the mixer, the
 * front plate and the switches, plus the four track sliders.
 * @param {Track} t
 */
export function syncLadderPanel(t) {
  const root = t._ladderOscGroupEl || t.el?.querySelector(".sq-param-group--ladder");
  if (root) {
    for (const k of ["osc1range", "osc2range", "osc1wave", "osc2wave",
                     "osc2freq", "noise", ...LADDER_NUM_KEYS, ...LADDER_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const mix = t._oscMixGroupEl || t.el;
  for (const k of ["osc1", "osc2"]) {
    const el = mix?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

/**
 * Write a patch's params back into their controls, for the engines whose
 * patches are plain track params (ANALOG_PATCHES): the sliders, the mixer and
 * mod rows, and the silverbox's and contagion's panels.
 * @param {Track} t
 * @param {string[]} keys
 */
function syncPatchControls(t, keys) {
  const roots = [t._timbreGroupEl, t._oscMixGroupEl, t._oscModGroupEl, t._silverboxGroupEl, t._contagionGroupEl,
                 ...Object.values(t._patchGroupEls ?? {})];
  for (const k of keys) {
    for (const root of roots) {
      const el = root?.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
}

/**
 * The same, for the drone's panel.
 * @param {Track} t
 */
export function syncDronePanel(t) {
  const root = t._droneGroupEl || t.el?.querySelector(".sq-param-group--drone");
  if (root) {
    for (const k of [...DRONE_NUM_KEYS, ...DRONE_SEL_KEYS]) {
      const el = root.querySelector(`.p-${k}`);
      if (el && t.params[k] != null) el.value = t.params[k];
    }
  }
  const timbre = t._timbreGroupEl || t.el;
  for (const k of ["harm", "timb", "morph", "decay"]) {
    const el = timbre?.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
}

// An fx bus is the END of a signal chain — the tracks feeding it read as a
// group above it — so buses always sit at the bottom of the track list, however
// they got there (added, loaded, or an instrument track re-engined into one).
// Stable in both groups: this only ever lifts non-bus tracks above the buses
// that follow them, so hand-ordered tracks keep their order.
//
// State and DOM move together. `state.tracks` order is what the transport
// walks and what `outIndex` / `compSourceIndex` / the macro pads serialize
// against, so the two can never be allowed to disagree — and everything
// cross-track is stored as an INDEX INTO THE SERIALIZED ORDER, which is why
// `applySet` resolves those against the order it created the tracks in and
// calls this once at the end, rather than reordering under itself.
/** @returns {boolean} whether anything moved */
export function placeBusesLast() {
  const isBus = t => t.engineKey === "bus";
  // The song's tracks, then its buses, then whatever a mix has loaded beside
  // it (mix.js: deck B's tracks, its buses, the two deck buses). The song's
  // come first because every index in a serialized session, and every reader
  // that walks `state.tracks` beside one, counts along the song's own.
  // Each deck's tracks together, in the order the decks were loaded (tracks
  // on their way out with the last), then the deck buses, A's first.
  const decks = (state.mix?.decks || []).map(d => d.id);
  const at = id => { const i = decks.indexOf(id); return i < 0 ? decks.length : i; };
  const rank = t => t._masterBus ? 2e6 : t._deckBus ? 1e6 + (t._deckBus === "a" ? 0 : 1 + at(t._deckBus))
    : t._deck ? 2 + 2 * at(t._deck) + (isBus(t) ? 1 : 0)
    : isBus(t) ? 1 : 0;
  if (!state.tracks.some(t => rank(t) > 0)) return false;
  const sorted = state.tracks.map((t, i) => ({ t, i, r: rank(t) })).sort((x, y) => x.r - y.r || x.i - y.i).map(x => x.t);
  if (sorted.every((t, i) => t === state.tracks[i])) return false;
  state.tracks = sorted;
  // Only the buses need moving: appending them in order leaves every other row
  // where it is, which matters because re-parenting a node blurs it — and the
  // engine dropdown that turned a track into a bus is inside one of these.
  const host = document.getElementById("tracks");
  const focused = document.activeElement;
  if (host) for (const t of sorted) if (rank(t) > 0 && t.el && t.el.parentElement === host) host.appendChild(t.el);
  if (focused instanceof HTMLElement && document.activeElement !== focused && host?.contains(focused))
    focused.focus({ preventScroll: true });
  return true;
}

// A phone-only quick-access row: instrument / fx / filter / eq / mod / aut on
// one joined line, pulled out of the desktop's panel button group into a row
// of their own right after the head (the pattern's semi / shift / length
// buttons were a second line here; they are in the "more" menu, whole, so the
// step grid starts a row higher) — visually below the generator icons, since everything else
// in the head past that point is hidden into the "more" menu on a phone.
// Built from the SAME matchMedia breakpoint the head's own mobile CSS uses
// (PHONE_MQ, dom.js), not isMobileDevice() (which also fires for a
// touchscreen laptop at full width, where there's no need for it). Desktop
// keeps the original markup untouched — nothing here runs unless the query
// matches.
//
// On a phone the track card holds nothing but the head, this row and the
// step grid: the instrument's controls (the synth row), the rack's engaged
// stages and the mod matrix's enabled rows are not inline on the track as
// they are on desktop, since a track with a contagion panel, three stages and
// two LFOs on it was a screen and a half to scroll past to reach the next
// track's steps. Each is a modal instead, opened from this row: `instrument`
// (the synth row, openInstrumentAsModal), `fx` (the engaged stages with the
// picker behind an add button — openFxAsModal's phone branch), `mod` and
// `aut` and `eq` (the panels' own modals, moved here from the "more" menu so
// the dot that says something is on is in sight). filter, env, eq and comp
// were modals from their buttons already; env and comp stay in the menu.
const QUICKROW_MQ = PHONE_MQ;

// The buttons in the row get the same icon-plus-caption treatment as the generator row above them on a phone — square,
// icon-first, named underneath via [data-label] — instead of the desktop's
// plain text ghost buttons. Swapped in place, both directions, so the same
// node keeps its listeners and aria-pressed state; only its class and
// innerHTML change. `instrument` is the one node the row makes itself: it
// has no desktop home, the synth row being inline there.
const QUICKROW_ICON_BTNS = [
  { sel: ".sq-track__fx", icon: ICON_FX, label: "fx" },
  { sel: ".sq-track__filter", icon: ICON_FILTER, label: "filter" },
  { sel: ".sq-track__eq", icon: ICON_EQ, label: "eq" },
  { sel: ".sq-track__mod", icon: ICON_MOD, label: "mod" },
  { sel: ".track-aut", icon: ICON_AUT, label: "aut" },
];

function applyQuickRow(t) {
  const head = t.el?.querySelector(".sq-track__head");
  if (!head) return;
  const wantsRow = !!QUICKROW_MQ?.matches;
  if (wantsRow) {
    if (t._quickRowEl) return; // already applied
    // A control mid-modal has already been reparented by openTrackMenu / one
    // of the panel modals — leave it alone rather than fight that move; the
    // next matchMedia change (or the next render) tries again.
    if (t._trackMenuModal || t._filterModal || t._fxModal) return;
    const iconEls = QUICKROW_ICON_BTNS.map(({ sel }) => head.querySelector(sel));
    if (iconEls.some(el => !el)) return;
    const restore = iconEls.map(el => ({ el, parent: el.parentNode, nextSibling: el.nextSibling }));
    const row = document.createElement("div");
    row.className = "sq-track__quickrow";
    const instBtn = document.createElement("button");
    instBtn.type = "button";
    instBtn.className = "sq-track__inst sq-icon-btn sq-btn--ghost";
    instBtn.setAttribute("aria-pressed", "false");
    instBtn.setAttribute("aria-label", "instrument controls");
    instBtn.title = "the instrument's own controls";
    instBtn.dataset.label = "inst";
    instBtn.innerHTML = ICON_INSTRUMENT;
    instBtn.addEventListener("click", () => {
      if (t._instModal) { t._instModal.close(); return; }
      t._trackMenuModal?.close();
      openInstrumentAsModal(t);
      instBtn.setAttribute("aria-pressed", "true");
    });
    row.appendChild(instBtn);
    for (const { el } of restore) row.appendChild(el);
    head.insertAdjacentElement("afterend", row);
    t._quickRowEl = row;
    t._quickRowRestore = restore;
    t._quickRowSwapped = iconEls.map((el, i) => {
      const { icon, label } = QUICKROW_ICON_BTNS[i];
      const original = { html: el.innerHTML, className: el.className };
      el.classList.add("sq-icon-btn");
      el.dataset.label = label;
      el.innerHTML = icon;
      return { el, original };
    });
  } else {
    if (!t._quickRowEl) return;
    for (const { el, original } of t._quickRowSwapped) {
      el.innerHTML = original.html;
      el.className = original.className;
      delete el.dataset.label;
    }
    for (const { el, parent, nextSibling } of t._quickRowRestore) {
      if (nextSibling && nextSibling.parentNode === parent) parent.insertBefore(el, nextSibling);
      else parent.appendChild(el);
    }
    // The instrument modal holds the synth row, which the desktop head wants
    // back inline; closing it puts it there.
    t._instModal?.close();
    t._quickRowEl.remove();
    t._quickRowEl = null;
    t._quickRowRestore = null;
    t._quickRowSwapped = null;
  }
}
QUICKROW_MQ?.addEventListener("change", () => { for (const t of state.tracks) applyQuickRow(t); });

export function renderTrack(t) {
  const tpl = document.getElementById("track-template");
  installStageRows(tpl, RACK_ORDER);
  const node = tpl.content.firstElementChild.cloneNode(true);
  t.el = node;
  node.dataset.trackId = String(t.id);
  // Clicking anywhere in a track makes it the active target for computer-keyboard
  // notes. Capture phase + no preventDefault so it never interferes with the
  // control the user actually clicked.
  node.addEventListener("pointerdown", () => setActiveTrack(t), true);

  const engineSel = node.querySelector(".sq-track__engine");
  populateEngineSelect(engineSel);
  engineSel.value = t.engineKey;
  upgradeEngineSelect(engineSel, {
    // The samples tab: a bundled sample or a texture, loaded straight onto
    // the track, with no source modal in between.
    pickSample: (kind, id, label) => kind === "texture"
      ? loadGranularTexture(t, id, label)
      : loadBundledSample(t, id, label),
    currentSample: () => t.engineKey === "sampler" && t.sampleSource?.kind === "bundled"
      ? `bundled:${t.sampleSource.id}`
      : t.engineKey === "dm:granular" && t.granularSample?.id ? `texture:${t.granularSample.id}` : "",
  });

  node.querySelector(".sq-track__name").value = t.name;
  node.querySelector(".sq-track__len").value = t.length;
  node.querySelector(".p-vol").value = t.params.vol;
  node.querySelector(".p-harm").value = t.params.harm;
  node.querySelector(".p-timb").value = t.params.timb;
  node.querySelector(".p-morph").value = t.params.morph;
  node.querySelector(".p-decay").value = t.params.decay;
  for (const k of ["osc1", "osc2", "osc3", "osc4", "ultra", "fm", "metal",
                   "osc1range", "osc2range",
                   "osc1wave", "osc2wave",
                   "osc2freq", "noise",
                   "sbwave",   "sbaccent", "sbtune",
                   ...CONTAGION_NUM_KEYS, ...CONTAGION_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el && t.params[k] != null) el.value = t.params[k];
  }
  // Granular grain-engine controls fall back to GRAN_DEFAULTS when the track has
  // no saved value yet (fresh track or a session predating these params).
  for (const k of [...GRAN_NUM_KEYS, ...GRAN_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? GRAN_DEFAULTS[k];
  }
  // The hexop's algorithm and voice dropdowns ship empty: their contents live in
  // hexop.js, so the 32 wirings are written down exactly once.
  const algSel = node.querySelector(".p-dalg");
  if (algSel && !algSel.options.length) {
    for (let i = 0; i < HEXOP_ALG_LABELS.length; i++) {
      const o = document.createElement("option");
      o.value = String(i + 1);
      o.textContent = `${i + 1}   ${HEXOP_ALG_LABELS[i]}`;
      algSel.appendChild(o);
    }
  }
  const presetSel = node.querySelector(".sq-hexop__preset");
  if (presetSel && !presetSel.options.length) {
    for (const name of ["", ...HEXOP_PRESET_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      presetSel.appendChild(o);
    }
  }
  for (const k of [...HEXOP_NUM_KEYS, ...HEXOP_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? HEXOP_DEFAULTS[k];
  }
  // The guitar's tone dropdown ships empty for the same reason the hexop's does:
  // the rigs live in guitar.js, and the markup should not be a second copy.
  const toneSel = node.querySelector(".sq-guitar__tone");
  if (toneSel && !toneSel.options.length) {
    for (const name of ["", ...GUITAR_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = guitarToneDescription(name);
      toneSel.appendChild(o);
    }
  }
  for (const k of [...GUITAR_NUM_KEYS, ...GUITAR_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? GUITAR_DEFAULTS[k];
  }
  const bassToneSel = node.querySelector(".sq-bass__tone");
  if (bassToneSel && !bassToneSel.options.length) {
    for (const name of ["", ...BASS_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = bassToneDescription(name);
      bassToneSel.appendChild(o);
    }
  }
  for (const k of [...BASS_NUM_KEYS, ...BASS_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? BASS_DEFAULTS[k];
  }
  const subToneSel = node.querySelector(".sq-sub__tone");
  if (subToneSel && !subToneSel.options.length) {
    for (const name of ["", ...SUB_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = subToneDescription(name);
      subToneSel.appendChild(o);
    }
  }
  for (const k of [...SUB_NUM_KEYS, ...SUB_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? SUB_DEFAULTS[k];
  }
  const droneToneSel = node.querySelector(".sq-drone__tone");
  if (droneToneSel && !droneToneSel.options.length) {
    for (const name of ["", ...DRONE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = droneToneDescription(name);
      droneToneSel.appendChild(o);
    }
  }
  for (const k of [...DRONE_NUM_KEYS, ...DRONE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? DRONE_DEFAULTS[k];
  }
  const voxToneSel = node.querySelector(".sq-vox__tone");
  if (voxToneSel && !voxToneSel.options.length) {
    for (const name of ["", ...VOX_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = voxToneDescription(name);
      voxToneSel.appendChild(o);
    }
  }
  for (const k of [...VOX_NUM_KEYS, ...VOX_SEL_KEYS, ...VOX_TEXT_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el?.type === "checkbox") el.checked = (t.params[k] ?? VOX_DEFAULTS[k]) === "on";
    else if (el) el.value = t.params[k] ?? VOX_DEFAULTS[k];
  }
  const lancetToneSel = node.querySelector(".sq-lancet__tone");
  if (lancetToneSel && !lancetToneSel.options.length) {
    for (const name of ["", ...LANCET_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = lancetToneDescription(name);
      lancetToneSel.appendChild(o);
    }
  }
  for (const k of [...LANCET_NUM_KEYS, ...LANCET_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? LANCET_DEFAULTS[k];
  }
  const haloToneSel = node.querySelector(".sq-halo__tone");
  if (haloToneSel && !haloToneSel.options.length) {
    for (const name of ["", ...HALO_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = haloToneDescription(name);
      haloToneSel.appendChild(o);
    }
  }
  for (const k of [...HALO_NUM_KEYS, ...HALO_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? HALO_DEFAULTS[k];
  }
  const siegeToneSel = node.querySelector(".sq-siege__tone");
  if (siegeToneSel && !siegeToneSel.options.length) {
    for (const name of ["", ...SIEGE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = siegeToneDescription(name);
      siegeToneSel.appendChild(o);
    }
  }
  for (const k of [...SIEGE_NUM_KEYS, ...SIEGE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? SIEGE_DEFAULTS[k];
  }
  const squallToneSel = node.querySelector(".sq-squall__tone");
  if (squallToneSel && !squallToneSel.options.length) {
    for (const name of ["", ...SQUALL_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "patch";
      o.title = squallToneDescription(name);
      squallToneSel.appendChild(o);
    }
  }
  for (const k of [...SQUALL_NUM_KEYS, ...SQUALL_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? SQUALL_DEFAULTS[k];
  }
  const foundryToneSel = node.querySelector(".sq-foundry__tone");
  if (foundryToneSel && !foundryToneSel.options.length) {
    for (const name of ["", ...FOUNDRY_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "patch";
      o.title = foundryToneDescription(name);
      foundryToneSel.appendChild(o);
    }
  }
  for (const k of [...FOUNDRY_NUM_KEYS, ...FOUNDRY_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? FOUNDRY_DEFAULTS[k];
  }
  showFoundryMachine(node, t.params.fdymachine ?? FOUNDRY_DEFAULTS.fdymachine);
  const breathToneSel = node.querySelector(".sq-breath__tone");
  if (breathToneSel && !breathToneSel.options.length) {
    for (const name of ["", ...BREATH_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "— instrument —";
      o.title = breathToneDescription(name);
      breathToneSel.appendChild(o);
    }
  }
  for (const k of [...BREATH_NUM_KEYS, ...BREATH_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? BREATH_DEFAULTS[k];
  }
  const oracleToneSel = node.querySelector(".sq-oracle__tone");
  if (oracleToneSel && !oracleToneSel.options.length) {
    for (const name of ["", ...ORACLE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = oracleToneDescription(name);
      oracleToneSel.appendChild(o);
    }
  }
  for (const k of [...ORACLE_NUM_KEYS, ...ORACLE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? ORACLE_DEFAULTS[k];
  }
  const trellisToneSel = node.querySelector(".sq-trellis__tone");
  if (trellisToneSel && !trellisToneSel.options.length) {
    for (const name of ["", ...TRELLIS_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = trellisToneDescription(name);
      trellisToneSel.appendChild(o);
    }
  }
  for (const k of [...TRELLIS_NUM_KEYS, ...TRELLIS_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? TRELLIS_DEFAULTS[k];
  }
  const auroraToneSel = node.querySelector(".sq-aurora__tone");
  if (auroraToneSel && !auroraToneSel.options.length) {
    for (const name of ["", ...AURORA_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = auroraToneDescription(name);
      auroraToneSel.appendChild(o);
    }
  }
  for (const k of [...AURORA_NUM_KEYS, ...AURORA_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? AURORA_DEFAULTS[k];
  }
  const hellsineToneSel = node.querySelector(".sq-hellsine__tone");
  if (hellsineToneSel && !hellsineToneSel.options.length) {
    for (const name of ["", ...HELLSINE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = hellsineToneDescription(name);
      hellsineToneSel.appendChild(o);
    }
  }
  for (const k of [...HELLSINE_NUM_KEYS, ...HELLSINE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? HELLSINE_DEFAULTS[k];
  }
  const cartridgeToneSel = node.querySelector(".sq-cartridge__tone");
  if (cartridgeToneSel && !cartridgeToneSel.options.length) {
    for (const name of ["", ...CARTRIDGE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = cartridgeToneDescription(name);
      cartridgeToneSel.appendChild(o);
    }
  }
  for (const k of [...CARTRIDGE_NUM_KEYS, ...CARTRIDGE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? CARTRIDGE_DEFAULTS[k];
  }
  const glossToneSel = node.querySelector(".sq-gloss__tone");
  if (glossToneSel && !glossToneSel.options.length) {
    for (const name of ["", ...GLOSS_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = glossToneDescription(name);
      glossToneSel.appendChild(o);
    }
  }
  for (const k of [...GLOSS_NUM_KEYS, ...GLOSS_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? GLOSS_DEFAULTS[k];
  }
  const creatureToneSel = node.querySelector(".sq-creature__tone");
  if (creatureToneSel && !creatureToneSel.options.length) {
    for (const name of ["", ...CREATURE_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = creatureToneDescription(name);
      creatureToneSel.appendChild(o);
    }
  }
  for (const k of [...CREATURE_NUM_KEYS, ...CREATURE_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? CREATURE_DEFAULTS[k];
  }
  const manifoldToneSel = node.querySelector(".sq-manifold__tone");
  if (manifoldToneSel && !manifoldToneSel.options.length) {
    for (const name of ["", ...MANIFOLD_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = manifoldToneDescription(name);
      manifoldToneSel.appendChild(o);
    }
  }
  for (const k of [...MANIFOLD_NUM_KEYS, ...MANIFOLD_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? MANIFOLD_DEFAULTS[k];
  }
  const leviathanToneSel = node.querySelector(".sq-leviathan__tone");
  if (leviathanToneSel && !leviathanToneSel.options.length) {
    for (const name of ["", ...LEVIATHAN_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = leviathanToneDescription(name);
      leviathanToneSel.appendChild(o);
    }
  }
  for (const k of [...LEVIATHAN_NUM_KEYS, ...LEVIATHAN_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? LEVIATHAN_DEFAULTS[k];
  }
  const ladderToneSel = node.querySelector(".sq-ladder__tone");
  if (ladderToneSel && !ladderToneSel.options.length) {
    for (const name of ["", ...LADDER_TONE_NAMES]) {
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name || "—";
      o.title = ladderToneDescription(name);
      ladderToneSel.appendChild(o);
    }
  }
  for (const k of [...LADDER_NUM_KEYS, ...LADDER_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.value = t.params[k] ?? LADDER_DEFAULTS[k];
  }
  const gsyncEl = node.querySelector(".p-gsync");
  if (gsyncEl) gsyncEl.checked = t.params.gsync ?? GRAN_DEFAULTS.gsync;
  // The eight analog characters ship out of the static markup for the same
  // reason the guitar/bass/sub tone dropdowns do: the descriptions live in
  // filterModels.js/soundDefaults.js, and the markup should not be a second
  // copy. Grouped under their own optgroup so the plain shapes above them
  // read as a different kind of choice.
  const filterTypeSel = node.querySelector(".p-filtertype");
  if (filterTypeSel && !filterTypeSel.querySelector(`option[value="${ANALOG_FILTER_TYPES[0]}"]`)) {
    const group = document.createElement("optgroup");
    group.label = "analog character";
    for (const model of ANALOG_FILTER_TYPES) {
      const o = document.createElement("option");
      o.value = model;
      o.textContent = ANALOG_FILTER_INFO[model]?.label || model;
      o.title = ANALOG_FILTER_INFO[model]?.description || "";
      group.appendChild(o);
    }
    filterTypeSel.appendChild(group);
  }
  filterTypeSel.value = t.filter.type;
  node.querySelector(".p-cutoff").value = t.filter.cutoff;
  node.querySelector(".p-reson").value  = t.filter.reson;
  node.querySelector(".p-envamt").value = t.filter.env;
  node.querySelector(".p-envatk").value = t.filter.attack;
  node.querySelector(".p-envrel").value = t.filter.release;

  node.querySelector(".sq-track__name").addEventListener("input", e => {
    t.name = e.target.value;
    redetectDrumKit(t);
    // This track is listed by name in every other track's out dropdown and
    // sidechain-source dropdown, and named in the "what feeds me" line on a bus.
    refreshOutputSelects();
    refreshCompSourceDropdowns();
  });
  node.querySelector(".sq-track__len").addEventListener("change", e => {
    const n = Math.max(1, Math.min(128, Number(e.target.value) || 1));
    resizeTrack(t, n);
  });
  engineSel.addEventListener("change", e => {
    const val = e.target.value;
    // The sampler needs a source (file or bundled) and the granular engine needs
    // a file: intercept and open the matching picker, only committing the engine
    // change if a source is chosen (revert the dropdown otherwise).
    if (val === "sampler") {
      const prev = t.engineKey;
      openSamplerSourceModal(t).then(ok => { if (!ok) engineSel.value = prev; });
      return;
    }
    if (val === "dm:granular") {
      const prev = t.engineKey;
      openGranularSourceModal(t).then(ok => { if (!ok) engineSel.value = prev; });
      return;
    }
    setEngineKey(t, val);
  });

  const outSel = node.querySelector(".sq-track__out");
  if (outSel) outSel.addEventListener("change", () => setTrackOutput(t, outSel.value));

  node.querySelector(".p-vol").addEventListener("input", e => setParam(t, "vol", Number(e.target.value)));
  node.querySelector(".p-mfx")?.addEventListener("input", e => setTrackMasterFeed(t, Number(e.target.value)));
  node.querySelector(".p-harm").addEventListener("input", e => setParam(t, "harm", Number(e.target.value)));
  node.querySelector(".p-timb").addEventListener("input", e => setParam(t, "timb", Number(e.target.value)));
  node.querySelector(".p-morph").addEventListener("input", e => setParam(t, "morph", Number(e.target.value)));
  node.querySelector(".p-decay").addEventListener("input", e => setParam(t, "decay", Number(e.target.value)));
  for (const k of ["osc1", "osc2", "osc3", "osc4", "ultra", "fm", "metal",
                   "osc2freq", "noise", "sbaccent", "sbtune",
                   ...CONTAGION_NUM_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of ["osc1range", "osc2range"]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of ["osc1wave", "osc2wave", "sbwave", ...CONTAGION_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  // Granular grain-engine controls: numeric sliders, string selects, sync toggle.
  for (const k of GRAN_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of GRAN_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "gplay") updateGranularSpeedEnabled(t);   // speed is moving-only
    });
  }
  const gsyncInput = node.querySelector(".p-gsync");
  if (gsyncInput) gsyncInput.addEventListener("change", e => setParam(t, "gsync", e.target.checked));
  // Hexop: 48 operator sliders plus the globals, then the selects — the algorithm
  // redraws the panel's carrier / feedback markers, the rest just set a param.
  for (const k of HEXOP_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of HEXOP_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "dalg") refreshHexopAlgorithm(t);
    });
  }
  // Guitar rig: sliders on input, the amp / cab / pickup / tremolo selects on
  // change, and the tone dropdown loading a whole rig at once.
  for (const k of GUITAR_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of GUITAR_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (toneSel) {
    toneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = guitarTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncGuitarPanel(t);
      refreshParamIndicators(t);
      setStatus(`guitar tone "${name}" — ${guitarToneDescription(name)}`);
    });
  }
  // Bass rig: the same three groups again.
  for (const k of BASS_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of BASS_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (bassToneSel) {
    bassToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = bassTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncBassPanel(t);
      refreshParamIndicators(t);
      setStatus(`bass tone "${name}" — ${bassToneDescription(name)}`);
    });
  }
  // Subby: the same three groups again.
  for (const k of SUB_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of SUB_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (subToneSel) {
    subToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = subTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncSubPanel(t);
      refreshParamIndicators(t);
      setStatus(`subby "${name}" — ${subToneDescription(name)}`);
    });
  }
  // The drone: the same three groups again.
  for (const k of DRONE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of DRONE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (droneToneSel) {
    droneToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = droneTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncDronePanel(t);
      refreshParamIndicators(t);
      setStatus(`drone "${name}" — ${droneToneDescription(name)}`);
    });
  }
  // The vox: the same three groups again.
  for (const k of VOX_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of VOX_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    // phonetic is a checkbox, stored as "on" / "off" like the selects
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.type === "checkbox" ? (e.target.checked ? "on" : "off") : e.target.value);
      refreshVoxLyric(t);
    });
  }
  // The lyric is sung as it is typed: every keystroke that changes a
  // syllable re-posts the phrase (vox.js holds back the ones that don't).
  for (const k of VOX_TEXT_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => { setParam(t, k, e.target.value); refreshVoxLyric(t); });
  }
  // The saved lyrics (params.js voxBankEdit): the select sings one, the two
  // buttons keep and remove the lyric in the box.
  node.querySelector(".p-snglyric")?.addEventListener("change", e => { if (e.target.value !== "") voxBankEdit(t, "pick", Number(e.target.value)); else refreshVoxLyric(t); });
  node.querySelector(".sq-vox__save")?.addEventListener("click", () => voxBankEdit(t, "save"));
  node.querySelector(".sq-vox__drop")?.addEventListener("click", () => voxBankEdit(t, "drop"));
  if (voxToneSel) {
    voxToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = voxTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncVoxPanel(t);
      refreshParamIndicators(t);
      setStatus(`vox "${name}" — ${voxToneDescription(name)}`);
    });
  }
  // The lancet: its knobs, its model (the status line says what the knobs mean
  // on it), and its strikes.
  for (const k of LANCET_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of LANCET_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "lncmodel") setStatus(`lancet ${e.target.value} — ${lancetModelTip(e.target.value)}`);
    });
  }
  if (lancetToneSel) {
    lancetToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = lancetTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncLancetPanel(t);
      refreshParamIndicators(t);
      setStatus(`lancet "${name}" — ${lancetToneDescription(name)}`);
    });
  }
  // The halo: its knobs, its model (the status line says what spread means on
  // it), its choke, and its cymbals.
  for (const k of HALO_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of HALO_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "hlomodel") setStatus(`halo ${e.target.value} — ${haloModelTip(e.target.value)}`);
    });
  }
  if (haloToneSel) {
    haloToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = haloTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncHaloPanel(t);
      refreshParamIndicators(t);
      setStatus(`halo "${name}" — ${haloToneDescription(name)}`);
    });
  }
  // The siege: its two knobs, its four buttons, and the kicks.
  for (const k of SIEGE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of SIEGE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (siegeToneSel) {
    siegeToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = siegeTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncSiegePanel(t);
      refreshParamIndicators(t);
      setStatus(`siege "${name}" — ${siegeToneDescription(name)}`);
    });
  }
  // The squall: its knobs, its selects, and the patches.
  for (const k of SQUALL_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of SQUALL_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (squallToneSel) {
    squallToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = squallTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncSquallPanel(t);
      refreshParamIndicators(t);
      setStatus(`squall "${name}": ${squallToneDescription(name)}`);
    });
  }
  // The foundry: its knobs, its selects, and the patches.
  for (const k of FOUNDRY_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of FOUNDRY_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "fdymachine") {
        showFoundryMachine(node, e.target.value);
        setStatus(`${e.target.value}: ${FOUNDRY_MACHINE_TIPS[e.target.value] ?? ""}`);
      }
    });
  }
  if (foundryToneSel) {
    foundryToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = foundryTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncFoundryPanel(t);
      refreshParamIndicators(t);
      setStatus(`foundry "${name}": ${foundryToneDescription(name)}`);
    });
  }
  // The breath: the body, the breath, the pitch, the section, the exciter
  // (the status line says what it is) and the instruments.
  for (const k of BREATH_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of BREATH_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "brtkind") setStatus(`breath ${e.target.value} — ${BREATH_KIND_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (breathToneSel) {
    breathToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = breathTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncBreathPanel(t);
      refreshParamIndicators(t);
      setStatus(`breath "${name}" — ${breathToneDescription(name)}`);
    });
  }
  // The oracle: VCO 1's shape, the widths, slop, chorus, the envelope, and
  // the patches.
  for (const k of ORACLE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of ORACLE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  if (oracleToneSel) {
    oracleToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = oracleTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncOraclePanel(t);
      refreshParamIndicators(t);
      setStatus(`oracle "${name}" — ${oracleToneDescription(name)}`);
    });
  }
  // The trellis: the chord, how it is played, the bass, the envelope, and the
  // patches.
  for (const k of TRELLIS_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of TRELLIS_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "trlengine") setStatus(`trellis ${e.target.value}: ${TRELLIS_ENGINE_TIPS[e.target.value] ?? ""}`);
      if (k === "trlplay") setStatus(`trellis ${e.target.value}: ${TRELLIS_PLAY_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (trellisToneSel) {
    trellisToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = trellisTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncTrellisPanel(t);
      refreshParamIndicators(t);
      setStatus(`trellis "${name}": ${trellisToneDescription(name)}`);
    });
  }
  // The aurora: the layers, the swell, the motion, the space, the selects (the
  // status line says what a swell shape does) and the patches.
  for (const k of AURORA_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of AURORA_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "aurshape") setStatus(`swell ${e.target.value}: ${AURORA_SHAPE_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (auroraToneSel) {
    auroraToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = auroraTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncAuroraPanel(t);
      refreshParamIndicators(t);
      setStatus(`aurora "${name}": ${auroraToneDescription(name)}`);
    });
  }
  // The hellsine: the dive, crush, chaos, bias, gate, width, the envelope,
  // the mode and stage selects, and the patches.
  for (const k of HELLSINE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of HELLSINE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "hsnstage") setStatus(`hellsine ${e.target.value}: ${HELLSINE_STAGE_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (hellsineToneSel) {
    hellsineToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = hellsineTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncHellsinePanel(t);
      refreshParamIndicators(t);
      setStatus(`hellsine "${name}" — ${hellsineToneDescription(name)}`);
    });
  }
  // The cartridge: the channels, the arp, the sweep, the vibrato,
  // the echo, the envelope, and the patches.
  for (const k of CARTRIDGE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of CARTRIDGE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "crtarp") setStatus(`cartridge arp ${e.target.value}: ${CARTRIDGE_ARP_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (cartridgeToneSel) {
    cartridgeToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = cartridgeTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncCartridgePanel(t);
      refreshParamIndicators(t);
      setStatus(`cartridge "${name}": ${cartridgeToneDescription(name)}`);
    });
  }
  // The gloss: the plastic, the bend, the stutter, the vowel,
  // the filter, the finish, the envelope, and the patches.
  for (const k of GLOSS_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of GLOSS_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "glsstut") setStatus(`gloss stutter ${e.target.value}: ${GLOSS_STUT_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (glossToneSel) {
    glossToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = glossTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncGlossPanel(t);
      refreshParamIndicators(t);
      setStatus(`gloss "${name}": ${glossToneDescription(name)}`);
    });
  }
  // The creature: where they fly, when they call, how they sound, the patches.
  for (const k of CREATURE_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of CREATURE_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k === "cretime") setStatus(`creature time ${e.target.value}: ${CREATURE_TIME_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (creatureToneSel) {
    creatureToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = creatureTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncCreaturePanel(t);
      refreshParamIndicators(t);
      setStatus(`creature "${name}": ${creatureToneDescription(name)}`);
    });
  }
  // The manifold: the banks, the mutators, both filters, the envelopes, and
  // the patches.
  for (const k of MANIFOLD_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of MANIFOLD_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k.startsWith("mfdtype")) setStatus(`mutator ${k.slice(-1)}, ${e.target.value}: ${MANIFOLD_MUT_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (manifoldToneSel) {
    manifoldToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = manifoldTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncManifoldPanel(t);
      refreshParamIndicators(t);
      setStatus(`manifold "${name}": ${manifoldToneDescription(name)}`);
    });
  }
  // The leviathan: the tables, the warp, both filters, the wobble, the amp, and
  // the patches.
  for (const k of LEVIATHAN_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of LEVIATHAN_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => {
      setParam(t, k, e.target.value);
      if (k.startsWith("lvntab")) setStatus(`osc ${k.slice(-1)}, ${e.target.value}: ${LEVIATHAN_TABLE_TIPS[e.target.value] ?? ""}`);
    });
  }
  if (leviathanToneSel) {
    leviathanToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = leviathanTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncLeviathanPanel(t);
      refreshParamIndicators(t);
      setStatus(`leviathan "${name}": ${leviathanToneDescription(name)}`);
    });
  }
  // The ladder: the envelope, the modulation, the patch knobs, the switches, and
  // the patches. (The oscillator bank's own controls are wired above with
  // the osc1range / osc1wave / osc2freq / noise keys.)
  for (const k of LADDER_NUM_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("input", e => setParam(t, k, Number(e.target.value)));
  }
  for (const k of LADDER_SEL_KEYS) {
    const el = node.querySelector(`.p-${k}`);
    if (el) el.addEventListener("change", e => setParam(t, k, e.target.value));
  }
  // The filters inside a voice (voiceFilter.js).
  for (const k of [...VOICE_FILTER_NUM_KEYS, ...VOICE_FILTER_SEL_KEYS]) {
    const el = node.querySelector(`.p-${k}`);
    if (!el) continue;
    el.value = t.params[k] ?? VOICE_FILTER_DEFAULTS[k];
    const isNum = VOICE_FILTER_NUM_KEYS.includes(k);
    el.addEventListener(isNum ? "input" : "change", () => setParam(t, k, isNum ? Number(el.value) : el.value));
  }
  // The patch menus of the silverbox, the contagion, snarl, drift and tines.
  for (const [key, patches] of Object.entries(ANALOG_PATCHES)) {
    const name = key.slice(3);
    const sel = node.querySelector(`.sq-${name}__tone`);
    if (!sel) continue;
    for (const p of ["", ...patches.names]) {
      const o = document.createElement("option");
      o.value = p;
      o.textContent = p || "—";
      o.title = patches.describe(p);
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => {
      const tone = patches.tone(sel.value);
      if (!tone) return;
      for (const [k, v] of Object.entries(tone)) setParam(t, k, v);
      syncPatchControls(t, Object.keys(tone));
      refreshParamIndicators(t);
      setStatus(`${name} "${sel.value}": ${patches.describe(sel.value)}`);
    });
  }
  if (ladderToneSel) {
    ladderToneSel.addEventListener("change", e => {
      const name = e.target.value;
      const tone = ladderTone(name);
      if (!tone) return;
      for (const [key, val] of Object.entries(tone)) setParam(t, key, val);
      syncLadderPanel(t);
      refreshParamIndicators(t);
      setStatus(`ladder "${name}" — ${ladderToneDescription(name)}`);
    });
  }
  // Loading a voice writes every panel control at once — the operators, the
  // algorithm, and the four track sliders, which are as much part of an FM
  // patch as the operators are.
  if (presetSel) {
    presetSel.addEventListener("change", e => {
      const preset = hexopPreset(e.target.value);
      if (!preset) return;
      for (const [key, val] of Object.entries(preset)) setParam(t, key, val);
      syncHexopPanel(t);
      setStatus(`hexop voice "${e.target.value}"`);
    });
  }
  // Header wave/sample icon (between engine dropdown + save): opens the granular
  // visualizer for the granular engine, else the sampler's sample/slice editor.
  // Visibility is toggled per engine in updatePlaitsControlsVisibility.
  const wavBtn = node.querySelector(".sq-track__wav");
  if (wavBtn) {
    wavBtn.innerHTML = ICON_WAV;
    wavBtn.addEventListener("click", () => {
      if (t.engineKey === "dm:granular") openGranularWavModal(t);
      else if (t.engineKey === "sampler") openSampleEditorModal(t);
      else if (t.engineKey === "wt:akwf") openWavetableEditor(t);
    });
  }
  node.querySelector(".p-filtertype").addEventListener("change", e => setFilter(t, "type", e.target.value));
  node.querySelector(".p-cutoff").addEventListener("input", e => setFilter(t, "cutoff", Number(e.target.value)));
  node.querySelector(".p-reson").addEventListener("input",  e => setFilter(t, "reson",  Number(e.target.value)));
  node.querySelector(".p-envamt").addEventListener("input", e => setFilter(t, "env",     Number(e.target.value)));
  node.querySelector(".p-envatk").addEventListener("input", e => setFilter(t, "attack",  Number(e.target.value)));
  node.querySelector(".p-envrel").addEventListener("input", e => setFilter(t, "release", Number(e.target.value)));

  // Taking the envelope off the track is a thing you SAY, not something that
  // happens to you: the amount knob passes through 0 on the way down like any
  // other knob, mid-drag, and the panel vanishing there would take the knob
  // with it (see wireFxPanel's off button, which this matches). So the ×
  // zeroes the amount through the control's own `input` event — exactly "as
  // if you had dragged it there" — and only then drops it from the shown set.
  const envRow = node.querySelector('.sq-track__env-panel .sq-fx__row[data-fx="env"]');
  if (envRow) {
    const envOff = document.createElement("button");
    envOff.type = "button";
    envOff.className = "sq-fx__off";
    envOff.textContent = "×";
    envOff.title = "turn the envelope off and take it off the track — the ADSR settings stay";
    envOff.setAttribute("aria-label", "turn off envelope → cutoff");
    envOff.addEventListener("click", () => {
      const ctl = node.querySelector(".p-envamt");
      if (ctl && Number(ctl.value) !== 0) {
        ctl.value = "0";
        ctl.dispatchEvent(new Event("input", { bubbles: true }));
      }
      fxShown(t).delete("env");
      refreshPanelBadges(t);
    });
    envRow.appendChild(envOff);
  }

  node.querySelector(".track-rand").addEventListener("click", () => randomizeTimbre(t));

  const saveBtn = node.querySelector(".sq-track__save");
  saveBtn.innerHTML = ICON_SAVE;
  // Any track's sound can be saved as a patch now (engine + params + fx + audio).
  const refreshSaveEnabled = () => { saveBtn.disabled = false; };
  refreshSaveEnabled();
  saveBtn.addEventListener("click", async () => {
    // Patches live in the account (catalog.js), so there is nowhere to put one
    // signed out: say so before asking for a name nobody can keep.
    if (!canSavePatches()) { setStatus("sign in to save patches: they live in your account"); return; }
    const suggested = t.soundPromptText ? t.soundPromptText.split(/[.,;]/)[0].slice(0, 40) : t.name;
    // What goes in it is the saver's: the sound (ticked to start), the
    // current pattern's notes, or both together (session.js).
    const ask = await showPatchSaveDialog({ defaultValue: suggested });
    const name = ask?.name;
    if (!name || !name.trim()) return;
    const what = ask.sound && ask.pattern ? "sound and pattern" : ask.pattern ? "pattern" : "sound";
    try {
      setStatus(`saving ${what} "${name.trim()}"…`);
      await savePatch(name.trim(), serializeTrackPatch(t, { sound: ask.sound, pattern: ask.pattern }));
      setStatus(`saved the ${what} as "${name.trim()}" in your patches`);
    } catch (e) {
      setStatus(`could not save patch: ${e?.message || e}`, true);
    }
  });

  const loadPatchBtn = node.querySelector(".sq-track__load-patch");
  if (loadPatchBtn) {
    loadPatchBtn.innerHTML = ICON_LOAD;
    loadPatchBtn.addEventListener("click", async () => {
      const name = await showSavedPatchPicker();
      if (!name) return;
      let patch;
      try { patch = await getPatchConfig(name); }
      catch (e) { setStatus(`could not load patch: ${e?.message || e}`, true); return; }
      if (!patch) return;
      if (patch._kind === "track-patch") {
        applyTrackPatch(t, patch);
        const has = patchHas(patch);
        setStatus(has.sound && has.pattern ? `loaded "${name}": its sound, and its notes onto this pattern`
          : has.pattern ? `loaded the pattern "${name}" onto this track's pattern`
          : `loaded patch "${name}"`);
        return;
      } else {
        // legacy custom-Tone patch: load it as a saved engine
        setEngineKey(t, `saved:${name}`);
        if (node.querySelector(".sq-track__engine")) node.querySelector(".sq-track__engine").value = `saved:${name}`;
      }
      setStatus(`loaded patch "${name}"`);
    });
  }
  // glide + swing are wired in renderModPanel (they live in the mod panel row now).
  const speedSel = node.querySelector(".sq-track__speed");
  if (speedSel) {
    speedSel.value = String(t.speed ?? 1);
    speedSel.addEventListener("change", e => {
      t.speed = Number(e.target.value) || 1;
      t.speedAccum = 0;
    });
  }
  // density slider is rendered inside the mod panel alongside glide + swing

  const octDownBtn = node.querySelector(".track-oct-down");
  const octUpBtn   = node.querySelector(".track-oct-up");
  if (octDownBtn) octDownBtn.addEventListener("click", () => shiftTrackOctave(t, -12));
  if (octUpBtn)   octUpBtn.addEventListener("click",   () => shiftTrackOctave(t, +12));
  const semiDownBtn = node.querySelector(".track-semi-down");
  const semiUpBtn   = node.querySelector(".track-semi-up");
  if (semiDownBtn) semiDownBtn.addEventListener("click", () => shiftTrackOctave(t, -1));
  if (semiUpBtn)   semiUpBtn.addEventListener("click",   () => shiftTrackOctave(t, +1));

  // The length buttons work the pattern this TRACK is on (trackSlot), which
  // t.length mirrors; a launched clip can put it off the scene.
  node.querySelector(".track-len-plus1")?.addEventListener("click", () => {
    const slot = trackSlot(t);
    const spb = stepsPerBarForMeter(patternMeter(slot));
    resizePattern(t, slot, t.length + spb);
  });
  node.querySelector(".track-len-2x")?.addEventListener("click", () => {
    extendPatternByDuplicate(t, trackSlot(t), t.length * 2);
  });
  node.querySelector(".track-len-4x")?.addEventListener("click", () => {
    extendPatternByDuplicate(t, trackSlot(t), t.length * 4);
  });
  node.querySelector(".track-len-half")?.addEventListener("click", () => {
    truncatePattern(t, trackSlot(t), Math.max(1, Math.floor(t.length / 2)));
  });
  node.querySelector(".track-len-quarter")?.addEventListener("click", () => {
    truncatePattern(t, trackSlot(t), Math.max(1, Math.floor(t.length / 4)));
  });
  // shift the pattern a step (shift-click: a beat of its meter), wrapping
  for (const [sel, dir] of [[".track-shift-left", -1], [".track-shift-right", 1]]) {
    node.querySelector(sel)?.addEventListener("click", (e) => {
      const by = e.shiftKey ? stepsPerBeatForMeter(patternMeter(trackSlot(t))) : 1;
      shiftPatternEdit(t, dir * by);
    });
  }

  const soloBtn = node.querySelector(".sq-track__solo");
  soloBtn.addEventListener("click", () => {
    t.soloed = !t.soloed;
    refreshMuteSoloUI(t);
    refreshNoiseBeds();
    releaseSilencedTracks();
  });

  // The slot badge: shown while a launched clip has this track off the scene
  // (clips.js); a click brings it back onto the scene's pattern.
  node.querySelector(".sq-track__slot")?.addEventListener("click", () => { t._frozen = false; launchClip(t, state.activePattern); });

  // p-lock: this track's sound becomes part of THIS pattern (patternSound.js).
  // The state belongs to the pattern, so the button is repainted on every
  // pattern switch as well as here.
  const plockBtn = node.querySelector(".sq-track__plock");
  if (plockBtn) {
    refreshPatternLockUI(t);
    plockBtn.addEventListener("click", () => {
      const idx = trackSlot(t);
      const on = !patternLocked(t, idx);
      if (setPatternLock(t, idx, on)) refreshPatternSoundUI(t);
      setStatus(on
        ? `"${t.name}" locked to pattern ${idx + 1} — its sound lives here now`
        : `"${t.name}" unlocked on pattern ${idx + 1} — back to the track's sound`);
    });
  }

  engineSel.addEventListener("change", () => refreshSaveEnabled());
  // also update save button when customConfig is assigned later — keep a ref on track
  t._refreshSaveEnabled = refreshSaveEnabled;

  const panelModals = [
    { btnSel: ".sq-track__mod",    modalKey: "_modModal" },
    { btnSel: ".track-aut",    modalKey: "_autModal" },
    { btnSel: ".sq-track__roll",   modalKey: "_rollModal" },
    { btnSel: ".sq-track__filter", modalKey: "_filterModal" },
    { btnSel: ".sq-track__env",    modalKey: "_envModal" },
    { btnSel: ".sq-track__fx",     modalKey: "_fxModal" },
    { btnSel: ".sq-track__eq",     modalKey: "_eqModal" },
    { btnSel: ".sq-track__comp",   modalKey: "_compModal" },
  ];
  function closeOtherPanels(keepBtnSel) {
    for (const p of panelModals) {
      if (p.btnSel === keepBtnSel) continue;
      if (t[p.modalKey]) t[p.modalKey].close();
    }
  }

  // Stash stable refs to every collapsible panel — once opened as a modal the
  // panel is reparented out of the track, so t.el.querySelector(...) would
  // miss it. All panels open as a centered modal overlay.
  t._modPanelEl    = node.querySelector(".sq-track__mod-panel");
  t._autPanelEl    = node.querySelector(".sq-track__aut-panel");
  t._rollPanelEl   = node.querySelector(".sq-track__roll-panel");
  t._filterPanelEl = node.querySelector(".sq-track__filter-panel");
  t._envPanelEl    = node.querySelector(".sq-track__env-panel");
  t._fxPanelEl     = node.querySelector(".sq-track__fx-panel");
  t._eqPanelEl     = node.querySelector(".sq-track__eq-panel");
  t._compPanelEl   = node.querySelector(".sq-track__comp-panel");
  t._euclidPanelEl = node.querySelector(".sq-track__euclid-panel");
  t._chancePanelEl = node.querySelector(".sq-track__chance-panel");
  t._weavePanelEl = node.querySelector(".sq-track__weave-panel");
  t._modModal    = null;
  t._autModal    = null;
  t._rollModal   = null;
  t._filterModal = null;
  t._envModal    = null;
  t._fxModal     = null;
  t._eqModal     = null;
  t._compModal   = null;
  t._euclidModal = null;
  t._chanceModal = null;
  t._weaveModal = null;
  t._instModal   = null;

  // Same idea for the synth row and its sub-groups — the row is reparented
  // into the instrument modal on a phone, so updatePlaitsControlsVisibility
  // queries these stashed refs instead of t.el.querySelector.
  t._synthRowEl     = node.querySelector(".sq-track__synth-row");
  t._timbreGroupEl  = node.querySelector(".sq-param-group--timbre");
  t._oscMixGroupEl  = node.querySelector(".sq-param-group--osc-mix");
  t._oscModGroupEl  = node.querySelector(".sq-param-group--osc-mod");
  t._ladderOscGroupEl = node.querySelector(".sq-param-group--ladder");
  t._silverboxGroupEl   = node.querySelector(".sq-param-group--silverbox");
  t._contagionGroupEl   = node.querySelector(".sq-param-group--contagion");
  t._patchGroupEls = Object.fromEntries(["snarl", "drift", "tines"].map(n => [n, node.querySelector(`.sq-param-group--${n}`)]));
  t._hexopGroupEl     = node.querySelector(".sq-param-group--hexop");
  t._guitarGroupEl  = node.querySelector(".sq-param-group--guitar");
  t._bassGroupEl    = node.querySelector(".sq-param-group--bass");
  t._subGroupEl     = node.querySelector(".sq-param-group--sub");
  t._droneGroupEl   = node.querySelector(".sq-param-group--drone");
  t._voxGroupEl     = node.querySelector(".sq-param-group--vox");
  t._lancetGroupEl    = node.querySelector(".sq-param-group--lancet");
  t._haloGroupEl      = node.querySelector(".sq-param-group--halo");
  t._siegeGroupEl     = node.querySelector(".sq-param-group--siege");
  t._squallGroupEl     = node.querySelector(".sq-param-group--squall");
  t._foundryGroupEl     = node.querySelector(".sq-param-group--foundry");
  t._oracleGroupEl    = node.querySelector(".sq-param-group--oracle");
  t._auroraGroupEl    = node.querySelector(".sq-param-group--aurora");
  t._hellsineGroupEl  = node.querySelector(".sq-param-group--hellsine");
  t._cartridgeGroupEl  = node.querySelector(".sq-param-group--cartridge");
  t._glossGroupEl  = node.querySelector(".sq-param-group--gloss");
  t._creatureGroupEl  = node.querySelector(".sq-param-group--creature");
  t._manifoldGroupEl  = node.querySelector(".sq-param-group--manifold");
  t._leviathanGroupEl  = node.querySelector(".sq-param-group--leviathan");
  t._trellisGroupEl   = node.querySelector(".sq-param-group--trellis");
  t._breathGroupEl    = node.querySelector(".sq-param-group--breath");
  t._granGroupEl    = node.querySelector(".sq-param-group--granular");

  // Everything above can be reparented out of the track (panels into their
  // modals, the synth groups into the mobile track menu), and the right-click
  // parameter menu resolves a control's track by walking up to a track id —
  // so stamp each one rather than relying on the track node being an ancestor.
  for (const el of [t._modPanelEl, t._autPanelEl, t._rollPanelEl, t._filterPanelEl,
                    t._envPanelEl, t._fxPanelEl, t._eqPanelEl, t._compPanelEl,
                    t._euclidPanelEl, t._chancePanelEl, t._weavePanelEl, t._synthRowEl,
                    t._timbreGroupEl, t._oscMixGroupEl, t._oscModGroupEl,
                    t._ladderOscGroupEl, t._silverboxGroupEl, t._contagionGroupEl,
                    ...Object.values(t._patchGroupEls),
                    t._hexopGroupEl, t._guitarGroupEl, t._bassGroupEl, t._subGroupEl,
                    t._droneGroupEl, t._voxGroupEl, t._lancetGroupEl, t._haloGroupEl, t._siegeGroupEl, t._squallGroupEl, t._foundryGroupEl, t._oracleGroupEl, t._auroraGroupEl, t._hellsineGroupEl, t._cartridgeGroupEl, t._glossGroupEl, t._creatureGroupEl, t._manifoldGroupEl, t._leviathanGroupEl, t._trellisGroupEl, t._breathGroupEl, t._granGroupEl]) {
    if (el) el.dataset.trackId = String(t.id);
  }

  renderModPanel(t, t._modPanelEl);
  wireFxPanel(t, t._fxPanelEl);
  const eqPanel = t._eqPanelEl;
  for (const key of EQ_KEYS) {
    const el = eqPanel.querySelector(`.p-eq-${key}`);
    el.value = eqValue(t.eq, key);
    el.addEventListener("input", e => setEQ(t, key, Number(e.target.value)));
  }
  mountEqDraw(eqPanel, EQ_BANDS, () => eqAnalyser(t));

  const bindModalOpen = (btnSel, openFn, modalKey, beforeOpen) => {
    const btn = node.querySelector(btnSel);
    btn.addEventListener("click", () => {
      if (t[modalKey]) { t[modalKey].close(); return; }
      closeOtherPanels(btnSel);
      // On a phone these buttons are pressed from inside the track menu, which
      // is itself a modal — so a panel opened from there landed on top of it,
      // over a dimmed copy of the menu, with two `done` buttons on screen and
      // only the nearer one doing anything. Closing the menu first makes it a
      // drill-down: menu, then the panel, then back to the track. It also has
      // to happen before openFn, because closing the menu moves this very
      // button back into the track head — which is where the panel's own close
      // looks for it to unpress it.
      t._trackMenuModal?.close();
      if (beforeOpen) beforeOpen();
      openFn(t);
      btn.setAttribute("aria-pressed", "true");
    });
  };
  bindModalOpen(".sq-track__mod",    openModAsModal,    "_modModal");
  bindModalOpen(".track-aut",    openAutAsModal,    "_autModal");
  bindModalOpen(".sq-track__roll",   openRollAsModal,   "_rollModal");
  bindModalOpen(".sq-track__filter", openFilterAsModal, "_filterModal");
  bindModalOpen(".sq-track__env",    openEnvAsModal,    "_envModal");
  bindModalOpen(".sq-track__fx",     openFxAsModal,     "_fxModal");
  bindModalOpen(".sq-track__eq",     openEqAsModal,     "_eqModal");
  bindModalOpen(".sq-track__comp",   openCompAsModal,   "_compModal");
  bindModalOpen(".track-euclid",     openEuclidAsModal, "_euclidModal");
  bindModalOpen(".track-chance",     openChanceAsModal, "_chanceModal");
  bindModalOpen(".track-weave",      openWeaveAsModal, "_weaveModal");

  // On a phone a live generator's card stays on the track as a summary (the
  // ring or the part, and its formula), with its controls left to the modal.
  // The summary opens it: the modal has the knobs and the `done`, which the
  // card inline never had, so it read as a panel that could not be closed.
  for (const [panelKey, btnSel] of [["_euclidPanelEl", ".track-euclid"], ["_chancePanelEl", ".track-chance"], ["_weavePanelEl", ".track-weave"]]) {
    const panel = t[panelKey];
    panel?.addEventListener("click", (e) => {
      if (!isPhoneLayout() || !panel.closest(".sq-track__live")) return;
      e.preventDefault();
      e.stopPropagation();
      const btn = node.querySelector(btnSel) || document.querySelector(`[data-track-id="${t.id}"] ${btnSel}`);
      btn?.click();
    });
  }

  // The dot on each panel button, and the panel shown inline on the track
  // while something in it is on (refreshPanelBadges). The refs are stashed
  // because the mobile track menu reparents the buttons out of the track; the
  // listeners are on the panels because the filter / env / fx / eq / comp
  // values go through setters that never touch an indicator, while the mod
  // matrix and the lanes already refresh through refreshParamIndicators.
  t._panelBtns = {};
  for (const sel of [".sq-track__filter", ".sq-track__env", ".sq-track__fx",
                     ".sq-track__eq", ".sq-track__comp", ".sq-track__mod", ".track-aut",
                     ".track-euclid", ".track-chance", ".track-weave"]) {
    const btn = node.querySelector(sel);
    if (btn) t._panelBtns[sel] = btn;
  }
  for (const panel of [t._filterPanelEl, t._envPanelEl, t._fxPanelEl, t._eqPanelEl, t._compPanelEl]) {
    if (!panel) continue;
    // After the setter has run — those are bubbling listeners on the inputs
    // themselves, and this one sits on the panel above them.
    panel.addEventListener("input", () => refreshPanelBadges(t));
    panel.addEventListener("change", () => refreshPanelBadges(t));
  }
  wireCompPanel(t, t._compPanelEl);

  node.querySelector(".sq-track__cue")?.addEventListener("click", () => toggleCue(t));
  node.querySelector(".sq-track__mute").addEventListener("click", () => {
    t.muted = !t.muted;
    refreshMuteSoloUI(t);
    applyBusMute(t);
    refreshNoiseBeds();
    releaseSilencedTracks();
  });
  // clear: icon + label — desktop shows the label, mobile the icon (same
  // flip as roll, see the mobile media block)
  const clearBtn = node.querySelector(".sq-track__clear");
  clearBtn.innerHTML = `${ICON_CLEAR}<span class="sq-btn__label">clear</span>`;
  clearBtn.addEventListener("click", () => {
    t.steps.fill(0);
    t.lengths.fill(0);
    t.notes.fill(null);
    t.velocities.fill(0.5);
    t.chords.fill("");
    renderStepGrid(t);
  });
  const diceBtn = node.querySelector(".track-dice");
  if (diceBtn) {
    diceBtn.innerHTML = ICON_DICE;
    attachDiceDensity(t, diceBtn);
  }
  // The other generator, beside the dice: the dice rolls, this one divides.
  const euclidBtn = node.querySelector(".track-euclid");
  if (euclidBtn) euclidBtn.innerHTML = ICON_EUCLID;
  const chanceBtn = node.querySelector(".track-chance");
  if (chanceBtn) chanceBtn.innerHTML = ICON_CHANCE;
  const weaveBtn = node.querySelector(".track-weave");
  if (weaveBtn) weaveBtn.innerHTML = ICON_WEAVE;
  // roll: icon + label — desktop shows the label (matches its text siblings),
  // mobile shows the icon (see the roll rules in the mobile media block)
  const rollBtn = node.querySelector(".sq-track__roll");
  if (rollBtn) rollBtn.innerHTML = `${ICON_ROLL}<span class="sq-btn__label">roll</span>`;
  // remove asks first. Undo brings a track back, but one tap is not the
  // place to find that out.
  const removeBtn = node.querySelector(".sq-track__remove");
  removeBtn.addEventListener("click", async () => {
    const name = t.name?.trim() || "this track";
    const ok = await showConfirmDialog({
      title: `remove ${name}?`,
      body: "the track, its patterns and its sound go. undo brings it back until the tab closes.",
      confirmLabel: "remove",
    });
    if (!ok || !state.tracks.includes(t)) return;
    // a bus going renumbers the ones after it: their send LFOs and lanes follow
    if (t.engineKey === "bus") { shiftSendModsFor(t); removeTrack(t); for (const x of state.tracks) { try { syncAllLFOs(x); } catch {} refreshParamIndicators(x); } }
    else removeTrack(t);
  });
  const dupBtn = node.querySelector(".sq-track__dup");
  if (dupBtn) dupBtn.addEventListener("click", () => duplicateTrack(t));
  node.querySelector(".sq-track__copy")?.addEventListener("click", () => copyTrackPattern(t));
  const pasteBtn = node.querySelector(".sq-track__paste");
  if (pasteBtn) {
    pasteBtn.addEventListener("click", () => pasteTrackPattern(t));
    pasteBtn.disabled = !hasTrackClip();
  }

  // mobile: "more" toggle button opens a modal hosting the hidden track-head
  // extras (save/load patch, len-extend, oct/semi, synth params, dup, remove).
  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "sq-track__more sq-icon-btn sq-btn--ghost";
  moreBtn.setAttribute("aria-pressed", "false");
  moreBtn.setAttribute("aria-label", "show more track controls");
  moreBtn.title = "more";
  // Names itself on a phone, where its tooltip is unreachable — see the icon
  // buttons block in the mobile section of style.css.
  moreBtn.dataset.label = "more";
  moreBtn.innerHTML = ICON_SLIDERS + `<span class="sq-track__more-text">more</span>`;
  moreBtn.title = "more: shift the pitch, copy or paste the pattern, duplicate or remove the track";
  moreBtn.addEventListener("click", () => {
    if (t._trackMenuModal) { t._trackMenuModal.close(); return; }
    openTrackMenu(t);
  });
  // Placed after the panel group, not before: on a phone only roll (the
  // group's first child) stays visible, so this reads as "more" sitting
  // right after roll, not ahead of it.
  const panelGrp = node.querySelector(".sq-panel__btn-group");
  if (panelGrp) panelGrp.after(moreBtn);
  t._trackMoreBtn = moreBtn;
  t._trackMenuModal = null;

  // midi-specific controls
  const midiSel = node.querySelector(".midi-out");
  const midiCh = node.querySelector(".midi-ch");
  midiSel.addEventListener("change", () => {
    t.midi.outputId = midiSel.value;
    if (t.voice?.type === "midi") {
      const out = state.midi?.outputs.get(midiSel.value) || null;
      t.voice.setOutput(out);
    }
  });
  midiCh.addEventListener("change", () => {
    const ch = Math.max(1, Math.min(16, Number(midiCh.value) || 1));
    midiCh.value = ch;
    t.midi.channel = ch;
    if (t.voice?.type === "midi") t.voice.setChannel(ch);
  });

  attachGridInteraction(t, node.querySelector(".sq-steps"));
  renderStepGrid(t);
  document.getElementById("tracks").appendChild(node);
  // After the subtree is in the document: the knob measures nothing at upgrade
  // time, but the readout positions against a laid-out box, and the panels
  // below are all built by now.
  upgradeKnobs(node);
  updateMidiUI(t);
  updatePlaitsControlsVisibility(t);
  // The euclid panel wires once here rather than on open: its three counts are
  // ordinary parameters, so they have to exist in the track's DOM for the
  // parameter menu, the mod/aut dots and the macro pads to find them whether
  // or not the panel has ever been looked at.
  wireEuclidPanel(t, t._euclidPanelEl);
  renderEuclidPanel(t, t._euclidPanelEl);
  refreshEuclidUI(t);
  // Same for the chance generator, and for the same reason.
  wireChancePanel(t, t._chancePanelEl);
  renderChancePanel(t, t._chancePanelEl);
  wireWeavePanel(t);
  refreshChanceUI(t);
  refreshParamIndicators(t);
  applyQuickRow(t);
}

export function updateMidiUI(t) {
  const row = t.el?.querySelector(".sq-track__midi");
  if (!row) return;
  const isMidi = engineByKey(t.engineKey)?.type === "midi";
  row.hidden = !isMidi;
  if (!isMidi) return;
  const sel = row.querySelector(".midi-out");
  const cur = t.midi.outputId || "";
  sel.replaceChildren();
  const none = document.createElement("option");
  none.value = ""; none.textContent = "— no device —";
  sel.appendChild(none);
  if (state.midi) {
    for (const [id, out] of state.midi.outputs) {
      const opt = document.createElement("option");
      opt.value = id; opt.textContent = out.name || id;
      sel.appendChild(opt);
    }
  }
  sel.value = cur;
  row.querySelector(".midi-ch").value = t.midi.channel;
}

export function wireCompPanel(t, panel) {
  const q = s => panel.querySelector(s);
  const en = q(".comp-enabled");
  const src = q(".sq-comp__source");
  const thr = q(".comp-threshold");
  const ratio = q(".comp-ratio");
  const atk = q(".comp-attack");
  const rel = q(".comp-release");
  const knee = q(".comp-knee");
  en.checked = !!t.comp.enabled;
  thr.value = t.comp.threshold;
  ratio.value = t.comp.ratio;
  atk.value = t.comp.attack;
  rel.value = t.comp.release;
  knee.value = t.comp.knee;
  const apply = () => {
    t.comp.enabled   = en.checked;
    t.comp.source    = src.value || "self";
    t.comp.threshold = Number(thr.value);
    t.comp.ratio     = Number(ratio.value);
    t.comp.attack    = Number(atk.value);
    t.comp.release   = Number(rel.value);
    t.comp.knee      = Number(knee.value);
    applyCompressorConfig(t);
  };
  en.addEventListener("change", apply);
  src.addEventListener("change", apply);
  for (const c of [thr, ratio, atk, rel, knee]) c.addEventListener("input", apply);
}

export function applyFxToTrack(t, fx) {
  if (!fx || typeof fx !== "object") return;
  const cfg = t.fxConfig;
  if (!cfg.amp)        cfg.amp        = { preamp: 0.5, level: 0.5 };
  if (!cfg.vinyl)      cfg.vinyl      = { amount: 0, warmth: 0.4, wow: 0.3 };
  if (!cfg.cassette)   cfg.cassette   = { amount: 0, flutter: 0.3, sat: 0.4 };
  if (!cfg.chorus)     cfg.chorus     = { wet: 0, rate: 0.5, depth: 0.5 };
  if (!cfg.ringmod)    cfg.ringmod    = { wet: 0, freq: 0.35 };
  if (!cfg.autowah)    cfg.autowah    = { wet: 0, sens: 0.5, range: 0.5 };
  if (!cfg.phaser)     cfg.phaser     = { wet: 0, rate: 0.3, depth: 0.5 };
  if (!cfg.pitchshift) cfg.pitchshift = { wet: 0, semitones: 0 };
  const readUnit = (group, keys) => {
    if (!fx[group] || typeof fx[group] !== "object") return;
    for (const k of keys) {
      const v = Number(fx[group][k]);
      if (Number.isFinite(v)) cfg[group][k] = Math.max(0, Math.min(1, v));
    }
  };
  readUnit("vinyl",    ["amount","warmth","wow"]);
  readUnit("cassette", ["amount","flutter","sat"]);
  readUnit("fuzz",     ["amount","drive","tone","level"]);
  readUnit("ringmod",  ["wet","freq"]);
  readUnit("autowah",  ["wet","sens","range"]);
  readUnit("chorus",   ["wet","rate","depth"]);
  readUnit("phaser",   ["wet","rate","depth"]);
  if (fx.pitchshift && typeof fx.pitchshift === "object") {
    const w = Number(fx.pitchshift.wet);       if (Number.isFinite(w)) cfg.pitchshift.wet       = Math.max(0, Math.min(1, w));
    const s = Number(fx.pitchshift.semitones); if (Number.isFinite(s)) cfg.pitchshift.semitones = Math.max(-24, Math.min(24, Math.round(s)));
  }
  if (fx.delay && typeof fx.delay === "object") {
    if (typeof fx.delay.sync === "boolean") cfg.delay.sync = fx.delay.sync;
    const div = Number(fx.delay.div);  if (Number.isFinite(div)) cfg.delay.div  = div;
    const time = Number(fx.delay.time);if (Number.isFinite(time)) cfg.delay.time = Math.max(0.02, Math.min(2, time));
    const fbk = Number(fx.delay.fbk);  if (Number.isFinite(fbk))  cfg.delay.fbk  = Math.max(0, Math.min(0.95, fbk));
    const wet = Number(fx.delay.wet);  if (Number.isFinite(wet))  cfg.delay.wet  = Math.max(0, Math.min(1, wet));
  }
  if (fx.reverb && typeof fx.reverb === "object") {
    const decay = Number(fx.reverb.decay); if (Number.isFinite(decay)) cfg.reverb.decay = Math.max(0.2, Math.min(10, decay));
    const wet   = Number(fx.reverb.wet);   if (Number.isFinite(wet))   cfg.reverb.wet   = Math.max(0, Math.min(1, wet));
  }
  if (fx.vocoder && typeof fx.vocoder === "object") {
    cfg.vocoder = { ...defaultFxConfig().vocoder, ...(cfg.vocoder || {}) };
    readUnit("vocoder", ["wet", ...VOCODER_KNOBS]);
    for (const k of Object.keys(VOCODER_SELECTS)) if (VOCODER_SELECTS[k].includes(fx.vocoder[k])) cfg.vocoder[k] = fx.vocoder[k];
  }
  if (fx.repeat && typeof fx.repeat === "object") {
    cfg.repeat = { ...defaultFxConfig().repeat, ...(cfg.repeat || {}) };
    readUnit("repeat", ["wet", ...REPEAT_KNOBS]);
    if (REPEAT_MODES.includes(fx.repeat.mode)) cfg.repeat.mode = fx.repeat.mode;
  }
  if (fx.fuzzgun && typeof fx.fuzzgun === "object") {
    cfg.fuzzgun = { ...defaultFxConfig().fuzzgun, ...(cfg.fuzzgun || {}) };
    readUnit("fuzzgun", ["wet", ...FUZZGUN_KNOBS]);
    if (FUZZGUN_PATTERN_NAMES.includes(fx.fuzzgun.pattern)) cfg.fuzzgun.pattern = fx.fuzzgun.pattern;
  }
  for (const key of WORKLET_STAGE_KEYS) {
    if (!fx[key] || typeof fx[key] !== "object") continue;
    cfg[key] = { ...defaultFxConfig()[key], ...(cfg[key] || {}) };
    readUnit(key, ["wet", ...workletStageKnobs(key)]);
    for (const [k, opts] of Object.entries(workletStageSelects(key))) if (opts.includes(fx[key][k])) cfg[key][k] = fx[key][k];
  }
  if (fx.prism && typeof fx.prism === "object") {
    cfg.prism = { ...defaultFxConfig().prism, ...(cfg.prism || {}) };
    readUnit("prism", ["wet", ...PRISM_KNOBS]);
    for (const k of Object.keys(PRISM_SELECTS)) if (PRISM_SELECTS[k].includes(fx.prism[k])) cfg.prism[k] = fx.prism[k];
  }
  if (fx.nam && typeof fx.nam === "object") {
    cfg.nam = { ...defaultFxConfig().nam, ...(cfg.nam || {}) };
    readUnit("nam", ["wet", ...NAM_KNOBS]);
    if (NAM_NORMS.includes(fx.nam.norm)) cfg.nam.norm = fx.nam.norm;
    if (NAM_CABS.includes(fx.nam.cab)) cfg.nam.cab = fx.nam.cab;
    if ("ir" in fx.nam) cfg.nam.ir = fx.nam.ir && typeof fx.nam.ir === "object" ? fx.nam.ir : null;
    if ("model" in fx.nam) cfg.nam.model = fx.nam.model && typeof fx.nam.model === "object" ? fx.nam.model : null;
  }
  if (fx.crush && typeof fx.crush === "object") {
    if (!cfg.crush) cfg.crush = { bits: 8, rate: 1, wet: 0 };
    const bits = Number(fx.crush.bits); if (Number.isFinite(bits)) cfg.crush.bits = Math.max(1, Math.min(16, Math.round(bits)));
    const wet  = Number(fx.crush.wet);  if (Number.isFinite(wet))  cfg.crush.wet  = Math.max(0, Math.min(1, wet));
    // Absent on anything written before the converter clock: those songs were
    // quantise-only, which is this knob at the top.
    const rate = Number(fx.crush.rate); cfg.crush.rate = Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 1;
  }
  if (t.fxRack) {
    t.fxRack.applyAmp(cfg.amp);
    t.fxRack.applyVinyl(cfg.vinyl);
    t.fxRack.applyCassette(cfg.cassette);
    t.fxRack.applyFuzz(cfg.fuzz);
    t.fxRack.applyRingMod(cfg.ringmod);
    t.fxRack.applyWaveShaper(cfg.shaper || { wet: 0, amount: 0.5 });
    t.fxRack.applyCrush(cfg.crush || { bits: 8, rate: 1, wet: 0 });
    t.fxRack.applyAutoWah(cfg.autowah);
    t.fxRack.applyChorus(cfg.chorus);
    t.fxRack.applyPhaser(cfg.phaser);
    t.fxRack.applyPitchShift(cfg.pitchshift);
    if (cfg.repeat) t.fxRack.applyRepeat(cfg.repeat);
    if (cfg.fuzzgun) t.fxRack.applyFuzzGun(cfg.fuzzgun);
    for (const key of WORKLET_STAGE_KEYS) if (cfg[key]) t.fxRack.applyStage(key, cfg[key]);
    if (cfg.vocoder) t.fxRack.applyVocoder(cfg.vocoder);
    if (cfg.prism) t.fxRack.applyPrism(cfg.prism);
    if (cfg.nam) t.fxRack.applyNam(cfg.nam);
    t.fxRack.applyDelay(cfg.delay);
    t.fxRack.applyReverb(cfg.reverb);
  }
  refreshFxPanelUI(t);
}

export function refreshFxPanelUI(t) {
  if (!t.el) return;
  const panel = t._fxPanelEl || t.el.querySelector(".sq-track__fx-panel");
  if (!panel) return;
  const cfg = t.fxConfig;
  if (!cfg.amp)        cfg.amp        = { preamp: 0.5, level: 0.5 };
  if (!cfg.vinyl)      cfg.vinyl      = { amount: 0, warmth: 0.4, wow: 0.3 };
  if (!cfg.cassette)   cfg.cassette   = { amount: 0, flutter: 0.3, sat: 0.4 };
  if (!cfg.chorus)     cfg.chorus     = { wet: 0, rate: 0.5, depth: 0.5 };
  if (!cfg.ringmod)    cfg.ringmod    = { wet: 0, freq: 0.35 };
  if (!cfg.autowah)    cfg.autowah    = { wet: 0, sens: 0.5, range: 0.5 };
  if (!cfg.phaser)     cfg.phaser     = { wet: 0, rate: 0.3, depth: 0.5 };
  if (!cfg.pitchshift) cfg.pitchshift = { wet: 0, semitones: 0 };
  if (!cfg.shaper)     cfg.shaper     = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
  if (!cfg.shaper.mode) cfg.shaper.mode = "fold";
  if (cfg.shaper.preamp == null) cfg.shaper.preamp = 0.5;
  const q = s => panel.querySelector(s);
  const set = (sel, v) => { const el = q(sel); if (el != null && v != null) el.value = v; };
  set(".sq-track__glide",    t.glide ?? 0);
  cfg.gain = { ...defaultFxConfig().gain, ...(cfg.gain || {}) };
  set(".fx-gain-drive",      cfg.gain.drive);
  cfg.pan = { ...defaultFxConfig().pan, ...(cfg.pan || {}) };
  set(".fx-pan-pos",         cfg.pan.pos);
  set(".fx-amp-level",       cfg.amp.level);
  set(".fx-vinyl-amount",    cfg.vinyl.amount);
  set(".fx-vinyl-warmth",    cfg.vinyl.warmth);
  set(".fx-vinyl-wow",       cfg.vinyl.wow);
  set(".fx-cassette-amount", cfg.cassette.amount);
  set(".fx-cassette-flutter",cfg.cassette.flutter);
  set(".fx-cassette-sat",    cfg.cassette.sat);
  q(".fx-fuzz-amount").value = cfg.fuzz.amount;
  q(".fx-fuzz-drive").value  = cfg.fuzz.drive;
  q(".fx-fuzz-tone").value   = cfg.fuzz.tone;
  q(".fx-fuzz-level").value  = cfg.fuzz.level;
  set(".fx-ringmod-wet",      cfg.ringmod.wet);
  set(".fx-ringmod-freq",     cfg.ringmod.freq);
  set(".fx-shaper-wet",       cfg.shaper.wet);
  set(".fx-shaper-preamp",    cfg.shaper.preamp);
  set(".fx-shaper-amt",       cfg.shaper.amount);
  set(".fx-shaper-mode",      cfg.shaper.mode);
  set(".fx-autowah-wet",      cfg.autowah.wet);
  set(".fx-autowah-sens",     cfg.autowah.sens);
  set(".fx-autowah-range",    cfg.autowah.range);
  set(".fx-chorus-wet",       cfg.chorus.wet);
  set(".fx-chorus-rate",      cfg.chorus.rate);
  set(".fx-chorus-depth",     cfg.chorus.depth);
  set(".fx-phaser-wet",       cfg.phaser.wet);
  set(".fx-phaser-rate",      cfg.phaser.rate);
  set(".fx-phaser-depth",     cfg.phaser.depth);
  set(".fx-pitchshift-wet",   cfg.pitchshift.wet);
  set(".fx-pitchshift-semi",  cfg.pitchshift.semitones);
  q(".fx-delay-time").value  = cfg.delay.time;
  q(".fx-delay-fbk").value   = cfg.delay.fbk;
  q(".fx-delay-wet").value   = cfg.delay.wet;
  q(".fx-delay-sync").checked = !!cfg.delay.sync;
  q(".fx-delay-div").value   = String(cfg.delay.div);
  q(".fx-reverb-decay").value = cfg.reverb.decay;
  q(".fx-reverb-wet").value   = cfg.reverb.wet;
  if (cfg.crush) {
    const b = q(".fx-crush-bits"); if (b) b.value = cfg.crush.bits;
    const w = q(".fx-crush-wet");  if (w) w.value = cfg.crush.wet;
    const r = q(".fx-crush-rate"); if (r) r.value = cfg.crush.rate ?? 1;
  }
  cfg.prism = { ...defaultFxConfig().prism, ...(cfg.prism || {}) };
  for (const k of ["wet", ...PRISM_KNOBS, ...Object.keys(PRISM_SELECTS)]) set(`.fx-prism-${k}`, cfg.prism[k]);
  cfg.repeat = { ...defaultFxConfig().repeat, ...(cfg.repeat || {}) };
  for (const k of ["wet", "mode", ...REPEAT_KNOBS]) set(`.fx-repeat-${k}`, cfg.repeat[k]);
  cfg.fuzzgun = { ...defaultFxConfig().fuzzgun, ...(cfg.fuzzgun || {}) };
  for (const k of ["wet", "pattern", ...FUZZGUN_KNOBS]) set(`.fx-fuzzgun-${k}`, cfg.fuzzgun[k]);
  for (const key of WORKLET_STAGE_KEYS) {
    cfg[key] = { ...defaultFxConfig()[key], ...(cfg[key] || {}) };
    for (const k of ["wet", ...workletStageKnobs(key), ...Object.keys(workletStageSelects(key))]) set(`.fx-${key}-${k}`, cfg[key][k]);
  }
  cfg.vocoder = { ...defaultFxConfig().vocoder, ...(cfg.vocoder || {}) };
  for (const k of ["wet", ...VOCODER_KNOBS, ...Object.keys(VOCODER_SELECTS)]) set(`.fx-vocoder-${k}`, cfg.vocoder[k]);
  cfg.nam = { ...defaultFxConfig().nam, ...(cfg.nam || {}) };
  for (const k of ["wet", "norm", "cab", ...NAM_KNOBS]) set(`.fx-nam-${k}`, cfg.nam[k]);
  syncFxRows(t);
  paintNamRows();
}

export function wireFxPanel(t, panel) {
  const q = (sel) => panel.querySelector(sel);
  // The vocoder's carrier track and its hide box: the track's, not a stage's,
  // so one delegated listener covers the stage's row and every copy's.
  panel.addEventListener("change", (e) => {
    const el = e.target;
    if (!el?.matches) return;
    if (el.matches(".sq-voc__source")) setVocoderSource(t, el.value, undefined);
    else if (el.matches(".sq-voc__hide")) setVocoderSource(t, undefined, el.checked);
    else if (el.matches(".fx-vocoder-carrier, .fxi-vocoder-carrier")) setVocoderSource(t);
  });
  queueMicrotask(refreshVocoderSourceDropdowns);
  const fc = t.fxConfig;
  if (!fc.amp)        fc.amp        = { preamp: 0.5, level: 0.5 };
  if (!fc.crush)      fc.crush      = { bits: 8, rate: 1, wet: 0 };
  if (fc.crush.rate == null) fc.crush.rate = 1;
  if (!fc.vinyl)      fc.vinyl      = { amount: 0, warmth: 0.4, wow: 0.3 };
  if (!fc.cassette)   fc.cassette   = { amount: 0, flutter: 0.3, sat: 0.4 };
  if (!fc.chorus)     fc.chorus     = { wet: 0, rate: 0.5, depth: 0.5 };
  if (!fc.ringmod)    fc.ringmod    = { wet: 0, freq: 0.35 };
  if (!fc.autowah)    fc.autowah    = { wet: 0, sens: 0.5, range: 0.5 };
  if (!fc.phaser)     fc.phaser     = { wet: 0, rate: 0.3, depth: 0.5 };
  if (!fc.pitchshift) fc.pitchshift = { wet: 0, semitones: 0 };
  if (!fc.shaper)     fc.shaper     = { wet: 0, preamp: 0.5, amount: 0.5, mode: "fold" };
  if (!fc.shaper.mode) fc.shaper.mode = "fold";
  if (fc.shaper.preamp == null) fc.shaper.preamp = 0.5;
  fc.prism = { ...defaultFxConfig().prism, ...(fc.prism || {}) };
  fc.repeat = { ...defaultFxConfig().repeat, ...(fc.repeat || {}) };
  fc.vocoder = { ...defaultFxConfig().vocoder, ...(fc.vocoder || {}) };
  fc.nam = { ...defaultFxConfig().nam, ...(fc.nam || {}) };
  const set = (sel, v) => { const el = q(sel); if (el != null && v != null) el.value = v; };
  // Portamento. Not an fx-rack effect (it lives on the voice, as t.glide), but it
  // belongs with the per-track sound controls rather than buried in the mod panel.
  set(".sq-track__glide", t.glide ?? 0);
  { const g = q(".sq-track__glide"); if (g) g.addEventListener("input", e => {
      t.glide = Number(e.target.value);
      if (t.voice?.setGlide) t.voice.setGlide(t.glide);
    });
  }
  fc.gain = { ...defaultFxConfig().gain, ...(fc.gain || {}) };
  set(".fx-gain-drive",      fc.gain.drive);
  fc.pan = { ...defaultFxConfig().pan, ...(fc.pan || {}) };
  set(".fx-pan-pos",         fc.pan.pos);
  set(".fx-amp-level",       fc.amp.level);
  set(".fx-vinyl-amount",    fc.vinyl.amount);
  set(".fx-vinyl-warmth",    fc.vinyl.warmth);
  set(".fx-vinyl-wow",       fc.vinyl.wow);
  set(".fx-cassette-amount", fc.cassette.amount);
  set(".fx-cassette-flutter",fc.cassette.flutter);
  set(".fx-cassette-sat",    fc.cassette.sat);
  q(".fx-fuzz-amount").value = fc.fuzz.amount;
  q(".fx-fuzz-drive").value  = fc.fuzz.drive;
  q(".fx-fuzz-tone").value   = fc.fuzz.tone;
  q(".fx-fuzz-level").value  = fc.fuzz.level;
  set(".fx-ringmod-wet",      fc.ringmod.wet);
  set(".fx-ringmod-freq",     fc.ringmod.freq);
  set(".fx-shaper-wet",       fc.shaper.wet);
  set(".fx-shaper-preamp",    fc.shaper.preamp);
  set(".fx-shaper-amt",       fc.shaper.amount);
  set(".fx-shaper-mode",      fc.shaper.mode);
  set(".fx-autowah-wet",      fc.autowah.wet);
  set(".fx-autowah-sens",     fc.autowah.sens);
  set(".fx-autowah-range",    fc.autowah.range);
  set(".fx-chorus-wet",       fc.chorus.wet);
  set(".fx-chorus-rate",      fc.chorus.rate);
  set(".fx-chorus-depth",     fc.chorus.depth);
  set(".fx-phaser-wet",       fc.phaser.wet);
  set(".fx-phaser-rate",      fc.phaser.rate);
  set(".fx-phaser-depth",     fc.phaser.depth);
  set(".fx-pitchshift-wet",   fc.pitchshift.wet);
  set(".fx-pitchshift-semi",  fc.pitchshift.semitones);
  q(".fx-delay-time").value  = fc.delay.time;
  q(".fx-delay-fbk").value   = fc.delay.fbk;
  q(".fx-delay-wet").value   = fc.delay.wet;
  q(".fx-delay-sync").checked = !!fc.delay.sync;
  q(".fx-delay-div").value   = String(fc.delay.div);
  q(".fx-reverb-decay").value = fc.reverb.decay;
  q(".fx-reverb-wet").value   = fc.reverb.wet;
  { const b = q(".fx-crush-bits"); if (b) b.value = fc.crush.bits; }
  { const w = q(".fx-crush-wet");  if (w) w.value = fc.crush.wet; }
  { const r = q(".fx-crush-rate"); if (r) r.value = fc.crush.rate; }
  for (const k of ["wet", ...PRISM_KNOBS, ...Object.keys(PRISM_SELECTS)]) set(`.fx-prism-${k}`, fc.prism[k]);
  for (const k of ["wet", "mode", ...REPEAT_KNOBS]) set(`.fx-repeat-${k}`, fc.repeat[k]);
  if (fc.fuzzgun) for (const k of ["wet", "pattern", ...FUZZGUN_KNOBS]) set(`.fx-fuzzgun-${k}`, fc.fuzzgun[k]);
  for (const key of WORKLET_STAGE_KEYS) {
    if (fc[key]) for (const k of ["wet", ...workletStageKnobs(key), ...Object.keys(workletStageSelects(key))]) set(`.fx-${key}-${k}`, fc[key][k]);
  }
  for (const k of ["wet", ...VOCODER_KNOBS, ...Object.keys(VOCODER_SELECTS)]) set(`.fx-vocoder-${k}`, fc.vocoder[k]);
  wireFxReadouts(panel, "fx", (stage) => t.fxConfig[stage]);

  const applyAmp = () => {
    fc.amp.level  = Number(q(".fx-amp-level").value);
    t.fxRack?.applyAmp(fc.amp);
  };
  const applyVinyl = () => {
    fc.vinyl.amount = Number(q(".fx-vinyl-amount").value);
    fc.vinyl.warmth = Number(q(".fx-vinyl-warmth").value);
    fc.vinyl.wow    = Number(q(".fx-vinyl-wow").value);
    t.fxRack?.applyVinyl(fc.vinyl);
  };
  const applyCassette = () => {
    fc.cassette.amount  = Number(q(".fx-cassette-amount").value);
    fc.cassette.flutter = Number(q(".fx-cassette-flutter").value);
    fc.cassette.sat     = Number(q(".fx-cassette-sat").value);
    t.fxRack?.applyCassette(fc.cassette);
  };
  const applyFuzz = () => {
    fc.fuzz.amount = Number(q(".fx-fuzz-amount").value);
    fc.fuzz.drive  = Number(q(".fx-fuzz-drive").value);
    fc.fuzz.tone   = Number(q(".fx-fuzz-tone").value);
    fc.fuzz.level  = Number(q(".fx-fuzz-level").value);
    t.fxRack?.applyFuzz(fc.fuzz);
  };
  const applyRingMod = () => {
    fc.ringmod.wet  = Number(q(".fx-ringmod-wet").value);
    fc.ringmod.freq = Number(q(".fx-ringmod-freq").value);
    t.fxRack?.applyRingMod(fc.ringmod);
  };
  const applyWaveShaper = () => {
    fc.shaper.wet    = Number(q(".fx-shaper-wet").value);
    fc.shaper.preamp = Number(q(".fx-shaper-preamp").value);
    fc.shaper.amount = Number(q(".fx-shaper-amt").value);
    const ms = q(".fx-shaper-mode");
    if (ms) fc.shaper.mode = ms.value;
    t.fxRack?.applyWaveShaper(fc.shaper);
  };
  const applyAutoWah = () => {
    fc.autowah.wet   = Number(q(".fx-autowah-wet").value);
    fc.autowah.sens  = Number(q(".fx-autowah-sens").value);
    fc.autowah.range = Number(q(".fx-autowah-range").value);
    t.fxRack?.applyAutoWah(fc.autowah);
  };
  const applyChorus = () => {
    fc.chorus.wet   = Number(q(".fx-chorus-wet").value);
    fc.chorus.rate  = Number(q(".fx-chorus-rate").value);
    fc.chorus.depth = Number(q(".fx-chorus-depth").value);
    t.fxRack?.applyChorus(fc.chorus);
  };
  const applyPhaser = () => {
    fc.phaser.wet   = Number(q(".fx-phaser-wet").value);
    fc.phaser.rate  = Number(q(".fx-phaser-rate").value);
    fc.phaser.depth = Number(q(".fx-phaser-depth").value);
    t.fxRack?.applyPhaser(fc.phaser);
  };
  const applyPitchShift = () => {
    fc.pitchshift.wet       = Number(q(".fx-pitchshift-wet").value);
    fc.pitchshift.semitones = Number(q(".fx-pitchshift-semi").value);
    t.fxRack?.applyPitchShift(fc.pitchshift);
  };
  const applyDelay = () => {
    fc.delay.time = Number(q(".fx-delay-time").value);
    fc.delay.fbk  = Number(q(".fx-delay-fbk").value);
    fc.delay.wet  = Number(q(".fx-delay-wet").value);
    fc.delay.sync = !!q(".fx-delay-sync").checked;
    fc.delay.div  = Number(q(".fx-delay-div").value);
    t.fxRack?.applyDelay(fc.delay);
  };
  const applyReverb = () => {
    fc.reverb.decay = Number(q(".fx-reverb-decay").value);
    fc.reverb.wet   = Number(q(".fx-reverb-wet").value);
    t.fxRack?.applyReverb(fc.reverb);
  };

  const applyPrism = () => {
    if (!fc.prism) fc.prism = { ...defaultFxConfig().prism };
    for (const k of ["wet", ...PRISM_KNOBS]) { const el = q(`.fx-prism-${k}`); if (el) fc.prism[k] = Number(el.value); }
    for (const k of Object.keys(PRISM_SELECTS)) { const el = q(`.fx-prism-${k}`); if (el) fc.prism[k] = el.value; }
    t.fxRack?.applyPrism(fc.prism);
  };

  const applyRepeat = () => {
    if (!fc.repeat) fc.repeat = { ...defaultFxConfig().repeat };
    for (const k of ["wet", ...REPEAT_KNOBS]) { const el = q(`.fx-repeat-${k}`); if (el) fc.repeat[k] = Number(el.value); }
    { const el = q(".fx-repeat-mode"); if (el) fc.repeat.mode = el.value; }
    t.fxRack?.applyRepeat(fc.repeat);
  };

  const applyFuzzGun = () => {
    if (!fc.fuzzgun) fc.fuzzgun = { ...defaultFxConfig().fuzzgun };
    for (const k of ["wet", ...FUZZGUN_KNOBS]) { const el = q(`.fx-fuzzgun-${k}`); if (el) fc.fuzzgun[k] = Number(el.value); }
    { const el = q(".fx-fuzzgun-pattern"); if (el) fc.fuzzgun.pattern = el.value; }
    t.fxRack?.applyFuzzGun(fc.fuzzgun);
  };

  // The worklet stages, one handler each, read off their own row.
  const applyStage = {};
  for (const key of WORKLET_STAGE_KEYS) {
    applyStage[key] = () => {
      if (!fc[key]) fc[key] = { ...defaultFxConfig()[key] };
      for (const k of ["wet", ...workletStageKnobs(key)]) { const el = q(`.fx-${key}-${k}`); if (el) fc[key][k] = Number(el.value); }
      for (const k of Object.keys(workletStageSelects(key))) { const el = q(`.fx-${key}-${k}`); if (el) fc[key][k] = el.value; }
      t.fxRack?.applyStage(key, fc[key]);
    };
  }

  const applyVocoder = () => {
    if (!fc.vocoder) fc.vocoder = { ...defaultFxConfig().vocoder };
    for (const k of ["wet", ...VOCODER_KNOBS]) { const el = q(`.fx-vocoder-${k}`); if (el) fc.vocoder[k] = Number(el.value); }
    for (const k of Object.keys(VOCODER_SELECTS)) { const el = q(`.fx-vocoder-${k}`); if (el) fc.vocoder[k] = el.value; }
    t.fxRack?.applyVocoder(fc.vocoder);
  };

  const applyNam = () => {
    if (!fc.nam) fc.nam = { ...defaultFxConfig().nam };
    for (const k of ["wet", ...NAM_KNOBS]) { const el = q(`.fx-nam-${k}`); if (el) fc.nam[k] = Number(el.value); }
    for (const k of ["norm", "cab"]) { const el = q(`.fx-nam-${k}`); if (el) fc.nam[k] = el.value; }
    t.fxRack?.applyNam(fc.nam);
  };

  const applyCrush = () => {
    const b = q(".fx-crush-bits"); const w = q(".fx-crush-wet"); const r = q(".fx-crush-rate");
    if (b) fc.crush.bits = Number(b.value);
    if (w) fc.crush.wet  = Number(w.value);
    if (r) fc.crush.rate = Number(r.value);
    t.fxRack?.applyCrush(fc.crush);
  };

  q(".fx-amp-level")?.addEventListener("input", applyAmp);
  const applyGain = () => {
    const d = q(".fx-gain-drive");
    if (d) fc.gain.drive = Number(d.value);
    t.fxRack?.applyGain(fc.gain);
  };
  q(".fx-gain-drive")?.addEventListener("input", applyGain);
  const applyPan = () => {
    const p = q(".fx-pan-pos");
    if (p) fc.pan.pos = Number(p.value);
    t.fxRack?.applyPan(fc.pan);
  };
  q(".fx-pan-pos")?.addEventListener("input", applyPan);
  ["amount","warmth","wow"].forEach(n => q(`.fx-vinyl-${n}`)?.addEventListener("input", applyVinyl));
  ["amount","flutter","sat"].forEach(n => q(`.fx-cassette-${n}`)?.addEventListener("input", applyCassette));
  ["amount","drive","tone","level"].forEach(n => q(`.fx-fuzz-${n}`).addEventListener("input", applyFuzz));
  ["wet","freq"].forEach(n => q(`.fx-ringmod-${n}`)?.addEventListener("input", applyRingMod));
  ["wet","amt","preamp"].forEach(n => q(`.fx-shaper-${n}`)?.addEventListener("input", applyWaveShaper));
  q(".fx-shaper-mode")?.addEventListener("change", applyWaveShaper);
  ["wet","sens","range"].forEach(n => q(`.fx-autowah-${n}`)?.addEventListener("input", applyAutoWah));
  ["wet","rate","depth"].forEach(n => q(`.fx-chorus-${n}`)?.addEventListener("input", applyChorus));
  ["wet","rate","depth"].forEach(n => q(`.fx-phaser-${n}`)?.addEventListener("input", applyPhaser));
  ["wet","semi"].forEach(n => q(`.fx-pitchshift-${n}`)?.addEventListener("input", applyPitchShift));
  ["time","fbk","wet"].forEach(n => q(`.fx-delay-${n}`).addEventListener("input", applyDelay));
  q(".fx-delay-sync").addEventListener("change", applyDelay);
  q(".fx-delay-div").addEventListener("change", applyDelay);
  q(".fx-reverb-decay").addEventListener("input", applyReverb);
  q(".fx-reverb-wet").addEventListener("input", applyReverb);
  { const b = q(".fx-crush-bits"); if (b) b.addEventListener("input", applyCrush); }
  { const w = q(".fx-crush-wet");  if (w) w.addEventListener("input", applyCrush); }
  { const r = q(".fx-crush-rate"); if (r) r.addEventListener("input", applyCrush); }
  for (const k of ["wet", ...PRISM_KNOBS]) q(`.fx-prism-${k}`)?.addEventListener("input", applyPrism);
  for (const k of Object.keys(PRISM_SELECTS)) q(`.fx-prism-${k}`)?.addEventListener("change", applyPrism);
  for (const k of ["wet", ...REPEAT_KNOBS]) q(`.fx-repeat-${k}`)?.addEventListener("input", applyRepeat);
  q(".fx-repeat-mode")?.addEventListener("change", applyRepeat);
  for (const k of ["wet", ...FUZZGUN_KNOBS]) q(`.fx-fuzzgun-${k}`)?.addEventListener("input", applyFuzzGun);
  q(".fx-fuzzgun-pattern")?.addEventListener("change", applyFuzzGun);
  for (const key of WORKLET_STAGE_KEYS) {
    for (const k of ["wet", ...workletStageKnobs(key)]) q(`.fx-${key}-${k}`)?.addEventListener("input", applyStage[key]);
    for (const k of Object.keys(workletStageSelects(key))) q(`.fx-${key}-${k}`)?.addEventListener("change", applyStage[key]);
  }
  for (const k of ["wet", ...VOCODER_KNOBS]) q(`.fx-vocoder-${k}`)?.addEventListener("input", applyVocoder);
  for (const k of Object.keys(VOCODER_SELECTS)) q(`.fx-vocoder-${k}`)?.addEventListener("change", applyVocoder);
  for (const k of ["wet", ...NAM_KNOBS]) q(`.fx-nam-${k}`)?.addEventListener("input", applyNam);
  q(".fx-nam-norm")?.addEventListener("change", applyNam);
  q(".fx-nam-cab")?.addEventListener("change", applyNam);
  { const row = panel.querySelector('.sq-fx__row[data-fx="nam"]'); if (row) wireNamRow(t, row, "nam"); }

  // Double-click an effect's name to put that effect back to its defaults. The
  // panel has a lot of knobs, and undo walks back one at a time — getting to a
  // known state otherwise means dragging each one to where you think it started.
  const RESET = {
    amp: applyAmp, gain: applyGain, pan: applyPan, vinyl: applyVinyl, cassette: applyCassette, fuzz: applyFuzz,
    ringmod: applyRingMod, shaper: applyWaveShaper, crush: applyCrush,
    autowah: applyAutoWah, chorus: applyChorus, phaser: applyPhaser,
    pitchshift: applyPitchShift, vocoder: applyVocoder, repeat: applyRepeat, fuzzgun: applyFuzzGun, prism: applyPrism, nam: applyNam,
    delay: applyDelay, reverb: applyReverb, ...applyStage,
  };
  const defaults = defaultFxConfig();
  panel.querySelectorAll(".sq-fx__row").forEach(row => {
    const title = row.querySelector(".sq-fx__title");
    const stage = row.dataset.fx;
    if (!title || !stage) return;
    title.title = "double-click to reset";
    title.classList.add("is-resettable");
    // Taking a stage off the track is a thing you SAY, not something that
    // happens to you: the row used to disappear the moment its wet knob
    // reached 0, which on the way down is mid-drag and takes the knob with it.
    // So the level no longer decides (fxShown) and this button does — it
    // zeroes the level through the control's own `input` event, which is
    // exactly "as if you had dragged it there" and is therefore what the
    // rack, the p-lock snapshot, a save and undo all see (fxStageOff, shared
    // with the fx picker). Built here rather than in the markup because it is
    // one button repeated over every row and its handler is already in this
    // loop. glide and amp have no level, so theirs puts them back to neutral.
    if (FX_STAGE_LEVEL_KEY[stage]) addFxRowControls(t, row, stage);
    else if (FX_NEUTRAL[stage]) row.appendChild(fxOffButton(t, stage));
    title.addEventListener("dblclick", () => {
      if (stage === "glide") {                 // not an fx-rack stage; lives on the track
        t.glide = 0;
        const g = q(".sq-track__glide");
        if (g) g.value = "0";
        if (t.voice?.setGlide) t.voice.setGlide(0);
        return;
      }
      const apply = RESET[stage];
      if (!apply || !defaults[stage]) return;
      // A reset puts the knobs back; a loaded capture stays loaded.
      fc[stage] = stage === "nam" ? { ...defaults.nam, model: fc.nam?.model ?? null, ir: fc.nam?.ir ?? null } : { ...defaults[stage] };
      refreshFxPanelUI(t);                     // writes every control from the config
      apply();                                 // …then re-read them into the rack
    });
  });
  syncFxRows(t);
}

// ── putting a rack stage on the track, and taking it off ────────────────────
// The fx button opens a picker of names (openFxAsModal), and the stage's
// controls live on the track. A pick appends the stage to the END of the
// chain (fxConfig.order), so the chain runs in the order things were put on;
// picking a stage that is already there adds another copy of it, an instance
// ("delay#2", see constants.js) with its own row, its own config and its own
// sub-rack. Rows are drawn in chain order and moved with their ‹ › buttons or
// by dragging the name. Taking a stage off writes through the controls' own
// `input` events, exactly as if the knob had been dragged there, so the rack,
// the p-lock snapshot, a save and undo all see it; an instance is simply
// deleted from the config.

/** Everything the picker lists, alphabetical by what it is called. */
export const FX_PICK_LABELS = { glide: "glide", amp: "amp", ...FX_STAGE_LABELS };
export const FX_PICK_ORDER = ["glide", "amp", ...Object.keys(FX_STAGE_LEVEL_KEY)]
  .sort((a, b) => FX_PICK_LABELS[a].localeCompare(FX_PICK_LABELS[b]));
/** glide and amp have no level: off is their neutral setting. */
const FX_NEUTRAL = { glide: { ".sq-track__glide": 0 }, amp: { ".fx-amp-level": 0.5 } };
/** A control's class suffix where it is not the config field's name. */
const FX_FIELD_ALIAS = { shaper: { amt: "amount" }, pitchshift: { semi: "semitones" } };

function writeFxControl(t, sel, v) {
  const ctl = t._fxPanelEl?.querySelector(sel);
  if (!ctl || Number(ctl.value) === v) return;
  ctl.value = String(v);
  ctl.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * The knobs, selects and toggles in one stage's row, each with the config
 * field it writes. Read off the classes (`fx-<stage>-<field>`, and `fxi-`
 * on an instance's row), so an instance needs no code of its own per stage.
 * @returns {[HTMLInputElement|HTMLSelectElement, string][]}
 */
function fxRowFields(row, stage) {
  const re = new RegExp(`^fxi?-${stage}-([a-z]+)$`);
  const out = [];
  for (const el of row.querySelectorAll("input, select")) {
    for (const c of el.classList) {
      const m = c.match(re);
      if (m) { out.push([el, FX_FIELD_ALIAS[stage]?.[m[1]] || m[1]]); break; }
    }
  }
  return out;
}
function readFxRow(row, stage, cfg) {
  for (const [el, f] of fxRowFields(row, stage)) {
    if (el.type === "checkbox") cfg[f] = el.checked;
    else if (el.tagName === "SELECT") cfg[f] = stage === "delay" && f === "div" ? Number(el.value) : el.value;
    else cfg[f] = Number(el.value);
  }
}
function writeFxRow(row, stage, cfg) {
  for (const [el, f] of fxRowFields(row, stage)) {
    const v = cfg?.[f];
    if (v == null) continue;
    if (el.type === "checkbox") el.checked = !!v;
    else el.value = String(v);
  }
}

/**
 * The knobs whose number reads out in units rather than 0..1: the crusher's
 * converter clock, prism's rate and time (time means something different per
 * diffusion character), and the repeat's discrete knobs, which read out what
 * they pick, not where they sit. `prefix` is "fx" for a stage's own row and
 * "fxi" for an instance's; `cfgOf(stage)` hands back the config they read.
 */
function wireFxReadouts(root, prefix, cfgOf) {
  const ro = (stage, k, fn) => {
    const el = root.querySelector(`.${prefix}-${stage}-${k}`);
    if (el) setKnobReadout(el, fn);
  };
  ro("gain", "drive", driveGainLabel);
  ro("pan", "pos", panLabel);
  ro("crush", "rate", (v) => crushRateLabel(v, state.audioCtx?.sampleRate));
  ro("prism", "rate", prismRateLabel);
  ro("prism", "time", (v) => prismTimeLabel(v, cfgOf("prism")?.diffmode));
  ro("repeat", "grid", repeatGridLabel);
  ro("repeat", "interval", repeatIntervalLabel);
  ro("repeat", "offset", (v) => repeatOffsetLabel(v, cfgOf("repeat")?.interval));
  ro("repeat", "gate", repeatGateLabel);
  ro("repeat", "chance", repeatPercentLabel);
  ro("repeat", "vary", repeatPercentLabel);
  ro("repeat", "decay", repeatPercentLabel);
  ro("repeat", "pitch", (v) => repeatPitchLabel(v, cfgOf("repeat")?.mode));
  for (const key of WORKLET_STAGE_KEYS) {
    for (const k of workletStageKnobs(key)) { const fn = stageReadout(key, k); ro(key, k, (v) => fn(v, cfgOf(key))); }
  }
  ro("fuzzgun", "rate", fuzzgunRateLabel);
  ro("fuzzgun", "sweep", fuzzgunSweepLabel);
  ro("fuzzgun", "tone", fuzzgunToneLabel);
  for (const k of ["gate", "fuzz", "octave", "zap", "laser", "spray"]) ro("fuzzgun", k, fuzzgunPercentLabel);
  ro("vocoder", "pitch", vocoderPitchLabel);
  ro("vocoder", "formant", vocoderFormantLabel);
  ro("vocoder", "release", vocoderReleaseLabel);
  ro("nam", "input", namGainLabel);
  ro("nam", "output", namGainLabel);
  ro("nam", "gate", namGateLabel);
  for (const k of ["bass", "mid", "treble"]) ro("nam", k, namToneLabel);
  ro("nam", "mic", namMicLabel);
  ro("nam", "cabmix", namCabMixLabel);
}

// ── the NAM stage's capture: loading a .nam onto a row ──────────────────────
// The row's `load .nam` reads a file, packs it (nam.js) into the stage's
// config and hands it to the rack; the line beside the button says what is
// loaded and what the worklet made of it (it posts `seqbaby:naminfo`).

/** The rack (or the copy's sub-rack) an id's NAM stage lives on. */
function namRackOf(t, id) { return isFxInstanceId(id) ? t.fxRack?._extra?.[id] : t.fxRack; }

let _namAmps = null;
const namAmps = () => (_namAmps ??= Promise.all([import("./namAmps.js"), import("./namBassAmps.js")])
  .then(([g, b]) => [...g.NAM_AMPS.map((a) => ({ ...a, group: "guitar" })), ...b.NAM_BASS_AMPS.map((a) => ({ ...a, group: "bass" }))]).catch((e) => { _namAmps = null; throw e; }));

function wireNamRow(t, row, id) {
  if (row._namPaint) return;
  const btn = row.querySelector(".sq-nam__load"), clr = row.querySelector(".sq-nam__clear"), label = row.querySelector(".sq-nam__name");
  if (!btn || !label) return;
  const cfgOf = () => t.fxConfig?.[id];
  let error = "", irError = "";
  const irBtn = row.querySelector(".sq-nam__irload"), irLabel = row.querySelector(".sq-nam__irname");
  const cabSel = row.querySelector(".fx-nam-cab, .fxi-nam-cab");
  const pick = row.querySelector(".sq-nam__pick");
  const paint = () => {
    const m = cfgOf()?.model ?? null;
    if (pick) pick.value = [...pick.options].find((o) => o.value && m?.name === o.textContent)?.value ?? "";
    const info = namRackOf(t, id)?.namInfo;
    label.classList.toggle("is-error", !!error || info?.ok === false);
    if (error) label.textContent = error;
    else if (info && info.ok === false && m) label.textContent = `couldn't run it: ${info.error}`;
    else {
      let s = namModelLabel(m);
      if (m && info?.ok && info.sr && info.hostSr && Math.abs(info.sr - info.hostSr) > 1) s += ` · ${Math.round(info.sr / 100) / 10}k resampled`;
      if (m && info?.ok && info.simd === false) s += " · no SIMD (slow)";
      label.textContent = s;
    }
    label.title = m ? `${m.name}: ${m.arch}, ${m.n} weights, trained at ${m.sr}Hz${m.loud != null ? `, ${m.loud.toFixed(1)}dB loud` : ""}` : "";
    if (clr) clr.hidden = !m;
    const ir = cfgOf()?.ir ?? null;
    if (irLabel) {
      irLabel.classList.toggle("is-error", !!irError);
      irLabel.textContent = irError || (ir ? `${ir.name} · ${Math.round(ir.n / ir.sr * 1000)}ms` : "no IR loaded");
    }
    row.classList.toggle("is-ir", cfgOf()?.cab === "file");
    row.classList.toggle("has-cab", !!cfgOf()?.cab && cfgOf().cab !== "off");
  };
  row._namPaint = paint;
  row.dataset.namId = id;
  const apply = () => {
    const cfg = cfgOf();
    if (!cfg) return;
    if (isFxInstanceId(id)) t.fxRack?.applyInstance(id, cfg); else t.fxRack?.applyNam(cfg);
    // A guitar's or bass's own amp gives way to a capture, and comes back
    // when it is unloaded.
    syncNamRig(t);
  };
  // A packed capture onto this row's stage, from a file.
  const useModel = (model) => {
    const cfg = cfgOf();
    if (!cfg) return;
    cfg.model = model;
    apply();
    // A capture is meant to be heard: a stage still at wet 0 comes up to 1,
    // through the knob's own input event, as if it had been turned.
    const wet = row.querySelector(".fx-nam-wet, .fxi-nam-wet");
    if (wet && Number(wet.value) === 0) {
      wet.value = "1";
      wet.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setStatus(`nam: loaded ${model.name}`);
  };
  // The built-in amps (namAmps.js, seqbaby's own captures), fetched the first
  // time a row needs the list.
  if (pick) {
    const fill = () => namAmps().then((amps) => {
      if (pick.options.length < 2) for (const g of ["guitar", "bass"]) {
        const og = document.createElement("optgroup"); og.label = g;
        for (const a of amps) if (a.group === g) { const o = new Option(a.name, a.id); o.title = a.tip; og.append(o); }
        pick.append(og);
      }
      paint();
    }).catch(() => { pick.hidden = true; });
    fill();
    pick.addEventListener("change", async () => {
      const id = pick.value, a = (await namAmps()).find((x) => x.id === id);
      if (!a) { paint(); return; }
      error = "";
      useModel(structuredClone(a.model));
      // An amp without a speaker is a fizz: give it its cab if there is none.
      if (cabSel && cabSel.value === "off") {
        cabSel.value = a.cab;
        cabSel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      paint();
      markExternalEdit(`nam amp: ${a.name}`);
    });
  }
  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".nam,application/json";
  file.hidden = true;
  row.appendChild(file);
  btn.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    error = "";
    try {
      if (f.size > 32 * 1024 * 1024) throw new NamError("that file is too big to be a capture");
      useModel(packNamModel(await f.text(), f.name));
    } catch (e) {
      error = e instanceof NamError ? e.message : `couldn't read ${f.name}`;
      setStatus(`nam: ${error}`);
    }
    paint();
    markExternalEdit("load nam capture");
  });
  // The cab's impulse response: a .wav, decoded, packed (nam.js), and the cab
  // select moved to "IR file" through its own change event.
  const irFile = document.createElement("input");
  irFile.type = "file";
  irFile.accept = ".wav,audio/wav,audio/x-wav,audio/*";
  irFile.hidden = true;
  row.appendChild(irFile);
  irBtn?.addEventListener("click", () => irFile.click());
  cabSel?.addEventListener("change", () => { if (cabSel.value === "file" && !cfgOf()?.ir) irFile.click(); paint(); });
  irFile.addEventListener("change", async () => {
    const f = irFile.files?.[0];
    irFile.value = "";
    if (!f) return;
    irError = "";
    try {
      if (f.size > 16 * 1024 * 1024) throw new NamError("that file is too big to be an impulse response");
      const ctx = state.audioCtx || new OfflineAudioContext(1, 1, 48000);
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      const ir = packNamIR(buf, f.name);
      const cfg = cfgOf();
      if (!cfg) return;
      cfg.ir = ir;
      if (cabSel && cabSel.value !== "file") {
        cabSel.value = "file";
        cabSel.dispatchEvent(new Event("change", { bubbles: true }));
      } else apply();
      setStatus(`nam: cab ${ir.name}`);
    } catch (e) {
      irError = e instanceof NamError ? e.message : `couldn't read ${f.name} as audio`;
      setStatus(`nam: ${irError}`);
    }
    paint();
    markExternalEdit("load cab impulse response");
  });
  clr?.addEventListener("click", () => {
    const cfg = cfgOf();
    if (!cfg) return;
    error = "";
    cfg.model = null;
    apply();
    paint();
    markExternalEdit("unload nam capture");
  });
  paint();
}

/** Repaint every NAM row's capture line (a session load, an undo, the worklet's answer). */
function paintNamRows() {
  if (typeof document === "undefined") return;
  for (const row of document.querySelectorAll(".sq-fx__row[data-fx=\"nam\"]")) row._namPaint?.();
}
if (typeof window !== "undefined") {
  window.addEventListener("seqbaby:naminfo", () => paintNamRows());
}

/** Whether a stage's (or instance's) row is on the track. */
function fxRowShown(t, id) {
  const fc = t.fxConfig || {};
  if (isFxInstanceId(id)) return !!fc[id];
  return fxShown(t).has(id) || fxStageLevel(fc, id) > 0 || (Array.isArray(fc.order) && fc.order.includes(id));
}

/** Whether glide / amp / a stage is on the track. */
export function fxStageOn(t, stage) {
  return FX_STAGE_LEVEL_KEY[stage] ? fxRowShown(t, stage) : fxShown(t).has(stage);
}

/** How many copies of a stage are on the track (glide / amp: 0 or 1). */
export function fxStageCount(t, stage) {
  if (!FX_STAGE_LEVEL_KEY[stage]) return fxStageOn(t, stage) ? 1 : 0;
  return (fxRowShown(t, stage) ? 1 : 0) + fxInstanceIds(t.fxConfig).filter(id => fxStageOf(id) === stage).length;
}

/**
 * The chain as the track shows it: the ids of the rows on the track, in the
 * order they run. A song with no order yet gets one written from this the
 * first time something is added or moved, so what it plays does not change.
 */
function shownChain(t) {
  return fxChainOrder(t.fxConfig).filter(id => fxRowShown(t, id));
}
function writeChain(t, ids) {
  const fc = t.fxConfig;
  fc.order = [...ids, ...fxChainOrder(fc).filter(id => !ids.includes(id) && isFxInstanceId(id))];
  t.fxRack?.syncChain();
  orderFxRows(t);
  refreshPanelBadges(t);
}

/**
 * Put a stage on the track, at the end of the chain. The first time, it is
 * the stage itself, at whatever level it has: picking only shows its
 * controls, and the wet is the player's to set (a stage at 0 stays bypassed
 * until they turn it up). Picked again, it is another copy, from the defaults.
 * glide and amp are not in the chain and can only be on once.
 */
export function fxStageAdd(t, stage) {
  if (!FX_STAGE_LEVEL_KEY[stage]) { fxShown(t).add(stage); refreshPanelBadges(t); return; }
  const fc = t.fxConfig;
  const ids = shownChain(t);
  let id = stage;
  if (ids.includes(stage)) {
    let n = 2;
    while (fc[`${stage}#${n}`]) n++;
    id = `${stage}#${n}`;
    fc[id] = JSON.parse(JSON.stringify(defaultFxConfig()[stage]));
  } else {
    fxShown(t).add(stage);
  }
  writeChain(t, [...ids.filter(x => x !== id), id]);
  syncFxRows(t);
  window.dispatchEvent(new CustomEvent("seqbaby:fxadded", { detail: { trackId: t.id, id } }));   // the FM-1 opens it
}

/** Take a stage off the track: its level to 0 (glide / amp: neutral), its row gone. An instance is deleted. */
export function fxStageOff(t, id) {
  const fc = t.fxConfig;
  if (isFxInstanceId(id)) {
    delete fc[id];
    dropFxCopyMods(t, id);
    writeChain(t, shownChain(t).filter(x => x !== id));
    syncFxRows(t);
    return;
  }
  const levelKey = FX_STAGE_LEVEL_KEY[id];
  if (levelKey) writeFxControl(t, `.fx-${id}-${levelKey}`, FX_STAGE_NEUTRAL[id] ?? 0);
  for (const [sel, v] of Object.entries(FX_NEUTRAL[id] || {})) writeFxControl(t, sel, v);
  // After the events: they bubble to the panel's own refresh, which would put
  // a row back that is still in the shown set.
  fxShown(t).delete(id);
  if (levelKey && Array.isArray(fc.order)) writeChain(t, shownChain(t).filter(x => x !== id));
  refreshPanelBadges(t);
}

/**
 * A copy taken off takes its modulation with it: its LFOs, its lanes in every
 * pattern and its havoc pad assignments. Left behind they would name nothing,
 * and come back to life on whatever copy is next given that number.
 */
function dropFxCopyMods(t, id) {
  for (const k of Object.keys(t.lfoConfig || {})) {
    if (fxStageOfModKey(k) !== id) continue;
    delete t.lfoConfig[k];
    syncLFO(t, k);
  }
  for (const p of t.patterns || []) {
    for (const k of Object.keys(p?.automation || {})) if (fxStageOfModKey(k) === id) delete p.automation[k];
  }
  for (const pad of state.macroPads || []) {
    for (const axis of ["x", "y"]) {
      if (Array.isArray(pad[axis])) pad[axis] = pad[axis].filter(a => !(a.trackId === t.id && fxStageOfModKey(a.key) === id));
    }
  }
  if (t._modPanelEl) renderModPanel(t, t._modPanelEl);
  if (t._autPanelEl) renderAutomationPanel(t, t._autPanelEl);
  refreshParamIndicators(t);
}

/** Move a stage one place along the chain (−1 earlier, +1 later). */
export function fxStageMove(t, id, delta) {
  const ids = shownChain(t);
  const i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  writeChain(t, ids);
}

/** Move a stage to just before (or after) another. */
export function fxStageMoveTo(t, id, targetId, after) {
  if (id === targetId) return;
  const ids = shownChain(t).filter(x => x !== id);
  const k = ids.indexOf(targetId);
  if (k < 0) return;
  ids.splice(after ? k + 1 : k, 0, id);
  writeChain(t, ids);
}

function fxOffButton(t, id) {
  const name = FX_PICK_LABELS[id] || id.replace("#", " ");
  const off = document.createElement("button");
  off.type = "button";
  off.className = "sq-fx__off";
  off.textContent = "×";
  off.title = `turn ${name} off and take it off the track — pick it again from the fx button`;
  off.setAttribute("aria-label", `turn off ${name}`);
  off.addEventListener("click", () => fxStageOff(t, id));
  return off;
}

/** The × and the ‹ › on a chain stage's row, and dragging it by its name. */
function addFxRowControls(t, row, id) {
  const id_ = () => row.dataset.fxId || row.dataset.fx;
  const move = document.createElement("span");
  move.className = "sq-fx__move";
  for (const [txt, d, what] of [["‹", -1, "earlier"], ["›", 1, "later"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sq-fx__mv";
    b.textContent = txt;
    b.title = `move ${what} in the chain`;
    b.setAttribute("aria-label", `move ${id_().replace("#", " ")} ${what} in the chain`);
    b.addEventListener("click", () => fxStageMove(t, id_(), d));
    move.appendChild(b);
  }
  row.appendChild(move);
  row.appendChild(fxOffButton(t, id));
  const title = row.querySelector(".sq-fx__title");
  if (title) {
    title.draggable = true;
    title.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/fx-id", id_());
      e.dataTransfer.effectAllowed = "move";
      row.classList.add("is-dragging");
    });
    title.addEventListener("dragend", () => row.classList.remove("is-dragging"));
  }
  const isFx = (e) => [...(e.dataTransfer?.types || [])].includes("text/fx-id");
  // Side by side on desktop (the rack's rows are cards in a grid), stacked on
  // a phone: before or after is which half of the row the pointer is over.
  const after = (e) => {
    const r = row.getBoundingClientRect();
    const across = getComputedStyle(row.parentElement).display === "contents";
    return across ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
  };
  row.addEventListener("dragover", (e) => {
    if (!isFx(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    row.dataset.dropAt = after(e) ? "after" : "before";
  });
  row.addEventListener("dragleave", () => { delete row.dataset.dropAt; });
  row.addEventListener("drop", (e) => {
    if (!isFx(e)) return;
    e.preventDefault();
    delete row.dataset.dropAt;
    fxStageMoveTo(t, e.dataTransfer.getData("text/fx-id"), id_(), after(e));
  });
}

/** An instance's row: the stage's own markup with its classes renamed `fxi-`, so nothing that finds a stage's control by class finds this one. */
function buildFxInstanceRow(t, id) {
  const stage = fxStageOf(id);
  const src = document.getElementById("track-template")?.content
    .querySelector(`.sq-track__fx-panel .sq-fx__row[data-fx="${stage}"]`);
  if (!src) return null;
  const row = src.cloneNode(true);
  row.dataset.fxId = id;
  for (const el of row.querySelectorAll("[class]")) {
    for (const c of [...el.classList]) if (c.startsWith(`fx-${stage}-`)) el.classList.replace(c, "fxi" + c.slice(2));
  }
  const title = row.querySelector(".sq-fx__title");
  if (title) title.textContent = `${title.textContent.trim()} ${id.split("#")[1]}`;
  writeFxRow(row, stage, t.fxConfig[id]);
  const apply = () => {
    const cfg = t.fxConfig[id];
    if (!cfg) return;
    readFxRow(row, stage, cfg);
    t.fxRack?.applyInstance(id, cfg);
  };
  for (const [el] of fxRowFields(row, stage)) {
    el.addEventListener(el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input", apply);
  }
  wireFxReadouts(row, "fxi", () => t.fxConfig[id]);
  if (stage === "nam") wireNamRow(t, row, id);
  if (title) {
    title.title = "double-click to reset";
    title.classList.add("is-resettable");
    title.addEventListener("dblclick", () => {
      if (!t.fxConfig[id]) return;
      const keep = stage === "nam" ? { model: t.fxConfig[id].model ?? null, ir: t.fxConfig[id].ir ?? null } : null;
      t.fxConfig[id] = JSON.parse(JSON.stringify(defaultFxConfig()[stage]));
      if (keep) Object.assign(t.fxConfig[id], keep);
      writeFxRow(row, stage, t.fxConfig[id]);
      t.fxRack?.applyInstance(id, t.fxConfig[id]);
    });
  }
  addFxRowControls(t, row, id);
  return row;
}

/** Draw the rows in chain order: glide and amp first (they are not in it), then the chain. */
function orderFxRows(t) {
  const panel = t._fxPanelEl;
  if (!panel) return;
  const rows = new Map();
  for (const row of panel.querySelectorAll(":scope > .sq-fx__row")) rows.set(row.dataset.fxId || row.dataset.fx, row);
  const want = ["glide", "amp", ...fxChainOrder(t.fxConfig)];
  let prev = null;
  for (const id of want) {
    const row = rows.get(id);
    if (!row) continue;
    const next = prev ? prev.nextElementSibling : panel.firstElementChild;
    if (next !== row) panel.insertBefore(row, next);
    prev = row;
  }
}

/** Instance rows to match the config (built, dropped, written), then everything into chain order. */
export function syncFxRows(t) {
  const panel = t._fxPanelEl;
  if (!panel) return;
  const fc = t.fxConfig;
  const want = new Set(fxInstanceIds(fc));
  for (const row of panel.querySelectorAll(":scope > .sq-fx__row[data-fx-id]")) {
    const id = row.dataset.fxId;
    if (want.delete(id)) writeFxRow(row, fxStageOf(id), fc[id]);
    else row.remove();
  }
  let built = false;
  for (const id of want) {
    const row = buildFxInstanceRow(t, id);
    if (!row) continue;
    panel.appendChild(row);
    upgradeKnobs(row);
    built = true;
  }
  orderFxRows(t);
  // A new row is shown on the track by the badge pass; it was not there yet
  // when whatever added the copy last ran it.
  if (built) refreshPanelBadges(t);
}

/**
 * Build a live LFO row for one modulation target. The row drives
 * `t.lfoConfig[key]` directly, so the mod panel and the right-click parameter
 * menu can each host one without either becoming the owner of the state.
 * @param {Track} t @param {string} key @param {() => void} [onRemove]
 * @returns {HTMLElement}
 */
export function buildLfoRow(t, key, onRemove) {
  const tpl = document.getElementById("lfo-row-template");
  const cfg = t.lfoConfig[key] || (t.lfoConfig[key] =
    { enabled: false, type: "sine", rate: 1.0, depth: 0.5, sync: true, div: 1 });
  const row = tpl.content.firstElementChild.cloneNode(true);
  row.dataset.key = key;
  row.classList.add("is-active");
  row.querySelector(".sq-lfo__target").textContent = lfoLabel(key);

  const cb    = row.querySelector(".lfo-on");
  const shape = row.querySelector(".sq-lfo__shape");
  const rate  = row.querySelector(".sq-lfo__rate");
  const rateLbl  = row.querySelector(".sq-lfo__rate-label");
  const depth = row.querySelector(".lfo-depth");
  const depthLbl = row.querySelector(".sq-lfo__depth-label");
  const phase = row.querySelector(".lfo-phase");
  const phaseLbl = row.querySelector(".sq-lfo__phase-label");
  const syncCb = row.querySelector(".lfo-sync");
  const divKnob = row.querySelector(".sq-lfo__div");
  const bipCb = row.querySelector(".lfo-bip");
  const trigCb = row.querySelector(".lfo-retrig");
  const rateField = row.querySelector(".sq-lfo__rate-field");
  const rateName = row.querySelector(".sq-lfo__rate-name");
  const removeBtn = row.querySelector(".sq-lfo__remove");
  const eucWrap = row.querySelector(".sq-lfo__euc");
  const eucBits = row.querySelector(".sq-lfo__euc-bits");

  cb.checked   = cfg.enabled;
  shape.value  = cfg.type;
  rate.value   = rateToSlider(cfg.rate);
  depth.value  = cfg.depth;
  depthLbl.textContent = cfg.depth.toFixed(2);
  // Turns in the config, degrees on the face of it — a phase knob reads in
  // degrees everywhere else in the world, and 90° says "a quarter of the way
  // round" in a way 0.25 doesn't.
  const phaseDeg = (v) => `${Math.round(v * 360)}°`;
  if (phase) {
    phase.value = String(lfoPhase(cfg));
    setKnobReadout(phase, phaseDeg);
    if (phaseLbl) phaseLbl.textContent = phaseDeg(lfoPhase(cfg));
  }
  syncCb.checked = cfg.sync;
  // The length knob is an INDEX into LFO_DIVS, so the markup's range is only a
  // placeholder — the list is the truth, and taking the bound from it here means
  // adding a division is one line in constants.js.
  divKnob.max = String(LFO_DIVS.length - 1);
  divKnob.value = String(lfoDivIndex(cfg.div));
  setKnobReadout(divKnob, (i) => LFO_DIVS[i]?.label ?? "");
  bipCb.checked = lfoBipolar(cfg);
  trigCb.checked = !!cfg.retrig;
  rateField.dataset.mode = cfg.sync ? "sync" : "hz";
  row.classList.toggle("is-active", cfg.enabled);

  const refreshLbl = () => {
    rateLbl.textContent = lfoRateLabel(cfg);
    // Synced, the control is a cycle LENGTH off the tempo; free, it's a rate in
    // hz. Same slot, two different questions, so the label has to move too.
    if (rateName) rateName.textContent = cfg.sync ? "length" : "rate";
  };
  refreshLbl();

  // The euclid shape's own controls, and a written-out picture of the ring —
  // the mod panel has no room for the dial the track panel gets, and "x..x..x."
  // says the same thing in one line.
  const eucCtls = eucWrap ? [
    ["pulses", ".sq-lfo__euc-pulses", "epulses", 4, 0],
    ["steps",  ".sq-lfo__euc-steps",  "esteps",  8, 0],
    ["rotate", ".sq-lfo__euc-rotate", "erotate", 0, 0],
    ["decay",  ".sq-lfo__euc-decay",  "edecay",  0.4, 2],
  ].map(([name, sel, field, dflt, dp]) => ({ name, field, dflt, dp, el: row.querySelector(sel) })) : [];

  const refreshEuc = () => {
    if (!eucWrap) return;
    const isEuc = cfg.type === "euclid";
    eucWrap.hidden = !isEuc;
    if (!isEuc) return;
    const e = lfoEuclid(cfg);
    // pulses can't exceed the cycle and a rotation past its end is the same
    // ring again — the same bookkeeping the track panel does, and the knob
    // caches its range, so it has to be told (refreshKnobRange).
    for (const c of eucCtls) {
      if (!c.el) continue;
      const max = c.field === "epulses" ? e.steps
                : c.field === "erotate" ? Math.max(0, e.steps - 1)
                : Number(c.el.max);
      if (c.el.max !== String(max)) { c.el.max = String(max); refreshKnobRange(c.el); }
      const v = Math.min(e[c.name], Number(c.el.max));
      if (Number(c.el.value) !== v) c.el.value = String(v);
      // `closest`, not parentElement: upgradeKnobs wraps the input in a
      // .sq-knob span, so the field is a grandparent once the row is live.
      const out = c.el.closest(".sq-lfo__euc-f")?.querySelector(".sq-lfo__euc-val");
      if (out) out.textContent = c.dp ? v.toFixed(c.dp) : String(v);
    }
    if (eucBits) {
      eucBits.textContent = euclideanRhythm(e.steps, Math.min(e.pulses, e.steps), e.rotate)
        .map(on => (on ? "x" : ".")).join("");
    }
  };
  refreshEuc();

  cb.addEventListener("change", () => {
    cfg.enabled = cb.checked;
    row.classList.toggle("is-active", cfg.enabled);
    syncLFO(t, key);
    refreshParamIndicators(t);
  });
  shape.addEventListener("change", () => {
    cfg.type = shape.value;
    // The euclid fields are written only once the shape is chosen — carrying
    // four extra numbers on each of the ~180 mod entries per track, forever,
    // just to say "this one is a sine" is a real cost in a share link.
    if (cfg.type === "euclid") {
      const e = lfoEuclid(cfg);
      cfg.epulses = e.pulses; cfg.esteps = e.steps; cfg.erotate = e.rotate; cfg.edecay = e.decay;
    }
    // Polarity defaults per shape (a wave swings, a ring taps), so the switch
    // moves under a shape change — until it's been set by hand, after which it
    // is the user's and stays put.
    bipCb.checked = lfoBipolar(cfg);
    refreshEuc();
    refreshLbl();
    syncLFO(t, key);
  });
  rate.addEventListener("input", () => { cfg.rate = sliderToRate(Number(rate.value)); refreshLbl(); syncLFO(t, key); });
  depth.addEventListener("input", () => { cfg.depth = Number(depth.value); depthLbl.textContent = cfg.depth.toFixed(2); syncLFO(t, key); });
  // Written only once the knob is touched, for the same reason the euclid
  // fields are: an entry per target per track carrying "phase: 0" forever is
  // real weight in a share link.
  phase?.addEventListener("input", () => {
    cfg.phase = Number(phase.value);
    if (phaseLbl) phaseLbl.textContent = phaseDeg(cfg.phase);
    syncLFO(t, key);
  });
  bipCb.addEventListener("change", () => { cfg.bipolar = bipCb.checked; syncLFO(t, key); });
  // Written only when touched, as the polarity is.
  trigCb.addEventListener("change", () => { if (trigCb.checked) cfg.retrig = true; else delete cfg.retrig; syncLFO(t, key); });
  syncCb.addEventListener("change", () => { cfg.sync = syncCb.checked; rateField.dataset.mode = cfg.sync ? "sync" : "hz"; refreshLbl(); syncLFO(t, key); });
  divKnob.addEventListener("input", () => {
    const i = Math.max(0, Math.min(LFO_DIVS.length - 1, Math.round(Number(divKnob.value))));
    cfg.div = LFO_DIVS[i].div;
    refreshLbl();
    syncLFO(t, key);
  });
  for (const c of eucCtls) {
    c.el?.addEventListener("input", () => {
      cfg[c.field] = c.dp ? Number(c.el.value) : Math.round(Number(c.el.value));
      // Shrinking the cycle pulls the other two in with it.
      if (c.field === "esteps") {
        const e = lfoEuclid(cfg);
        cfg.epulses = Math.min(e.pulses, e.steps);
        cfg.erotate = Math.min(e.rotate, Math.max(0, e.steps - 1));
      }
      refreshEuc();
      syncLFO(t, key);
    });
  }
  if (removeBtn) removeBtn.addEventListener("click", () => {
    cfg.enabled = false;
    syncLFO(t, key);
    row.remove();
    onRemove?.();
  });
  upgradeKnobs(row);
  return row;
}

export function renderModPanel(t, panel) {
  panel.replaceChildren();
  // (glide lives in the fx panel now — see wireFxPanel. Swing is master-only.)

  // Container for the per-param LFO rows (added one at a time via the picker below).
  const rowsContainer = document.createElement("div");
  rowsContainer.className = "sq-mod__rows";
  panel.appendChild(rowsContainer);

  const addRow = (key) => {
    rowsContainer.appendChild(buildLfoRow(t, key, () => { refreshAdderOptions(); refreshParamIndicators(t); }));
  };

  // Picker row: a "+ add" button that expands into a select of the remaining
  // modulation targets; picking one enables the LFO and drops a fresh row in.
  const adder = document.createElement("div");
  adder.className = "sq-mod__add-row";
  adder.innerHTML = `
    <button class="sq-mod__add-btn sq-btn--ghost" type="button">+ add modulation</button>
    <select class="sq-mod__add-select" hidden></select>
    <span class="sq-mod__hint">one lfo or one automation lane per parameter · ${
      isMobileDevice() ? "long-press" : "right-click"
    } a parameter to see what's on it</span>
  `;
  panel.appendChild(adder);
  const addBtn = adder.querySelector(".sq-mod__add-btn");
  const addSel = adder.querySelector(".sq-mod__add-select");
  const refreshAdderOptions = () => {
    // Only show mods that apply to the current engine, and only for parameters
    // an automation lane hasn't already claimed (see paramTargets.js).
    const available = trackLfoKeys(t).filter(k => !t.lfoConfig[k]?.enabled && canModulate(t, k) && !autoOwns(t, k));
    if (available.length === 0) {
      addBtn.disabled = true;
      addSel.hidden = true;
      addBtn.textContent = "(nothing left to modulate)";
    } else {
      addBtn.disabled = false;
      addBtn.textContent = "+ add modulation";
      addSel.innerHTML = `<option value="" disabled selected>pick a target…</option>`
        + available.map(k => `<option value="${k}">${lfoLabel(k)}</option>`).join("");
    }
  };
  addBtn.addEventListener("click", () => {
    refreshAdderOptions();
    if (addBtn.disabled) return;
    addSel.hidden = false;
    addSel.focus();
  });
  addSel.addEventListener("change", () => {
    const key = addSel.value;
    if (key && !t.lfoConfig[key] && canModulate(t, key)) t.lfoConfig[key] = freshLfoEntry();   // a copy's key has no default entry
    if (!key || !t.lfoConfig[key]) { addSel.hidden = true; return; }
    t.lfoConfig[key].enabled = true;
    syncLFO(t, key);
    addRow(key);
    addSel.hidden = true;
    refreshAdderOptions();
    refreshParamIndicators(t);
  });

  // Pre-populate rows for any LFO that's already enabled on this track.
  for (const key of trackLfoKeys(t)) {
    if (t.lfoConfig[key]?.enabled) addRow(key);
  }
  refreshAdderOptions();
  refreshParamIndicators(t);
}

/**
 * Create the lane for an automation target if it doesn't exist, and resize its
 * values to the track's current length.
 * @param {Track} t @param {string} key
 */
export function ensureAutomationLane(t, key) {
  if (!t.automation) t.automation = {};
  if (!t.automation[key]) {
    t.automation[key] = { enabled: true, values: new Array(t.length).fill(0.5) };
  }
  const vals = t.automation[key].values;
  if (vals.length !== t.length) {
    const out = new Array(t.length).fill(0.5);
    for (let i = 0; i < Math.min(vals.length, t.length); i++) out[i] = vals[i];
    t.automation[key].values = out;
  }
  return t.automation[key];
}

/**
 * Build a per-step automation lane (label, enable, draggable value grid). Draws
 * straight from `t.automation[key].values`, so the aut panel and the
 * right-click parameter menu can each show one over the same data.
 * @param {Track} t @param {string} key @param {() => void} [onRemove]
 * @returns {HTMLElement}
 */
export function buildAutomationLane(t, key, onRemove) {
  const lane = ensureAutomationLane(t, key);
  const row = document.createElement("div");
  row.className = "sq-aut__lane" + (lane.enabled ? " is-active" : "");
  row.dataset.key = key;
  // Found by knobRecord.js to repaint a lane as a knob records into it.
  row.dataset.autTrack = String(t.id);
  row.innerHTML = `
    <span class="sq-aut__label">${autoLabel(key)}</span>
    <input type="checkbox" class="sq-aut__enable" ${lane.enabled ? "checked" : ""} title="enable lane" />
    <div class="sq-aut__grid"></div>
    <button class="sq-aut__clear sq-btn--ghost" type="button" title="reset to 0.5">clear</button>
    <button class="sq-aut__remove" type="button" title="remove lane">×</button>
  `;

  const grid = row.querySelector(".sq-aut__grid");
  for (let i = 0; i < t.length; i++) {
    const cell = document.createElement("div");
    cell.className = "sq-aut__step";
    cell.dataset.idx = i;
    cell.style.setProperty("--v", String(lane.values[i] ?? 0));
    grid.appendChild(cell);
  }

  const setFromPointer = (ev) => {
    const rect = grid.getBoundingClientRect();
    const cols = t.length;
    const relX = Math.max(0, Math.min(rect.width - 1, ev.clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
    const idx = Math.max(0, Math.min(cols - 1, Math.floor((relX / rect.width) * cols)));
    const v = 1 - (relY / rect.height);
    lane.values[idx] = Math.max(0, Math.min(1, v));
    const cell = grid.children[idx];
    if (cell) cell.style.setProperty("--v", String(lane.values[idx]));
  };

  let dragging = false;
  grid.addEventListener("pointerdown", (ev) => {
    dragging = true;
    try { grid.setPointerCapture(ev.pointerId); } catch {}
    setFromPointer(ev);
    ev.preventDefault();
  });
  grid.addEventListener("pointermove", (ev) => { if (dragging) setFromPointer(ev); });
  grid.addEventListener("pointerup", (ev) => {
    dragging = false;
    try { grid.releasePointerCapture(ev.pointerId); } catch {}
  });
  grid.addEventListener("pointercancel", () => { dragging = false; });

  row.querySelector(".sq-aut__enable").addEventListener("change", (ev) => {
    lane.enabled = !!ev.target.checked;
    row.classList.toggle("is-active", lane.enabled);
    refreshParamIndicators(t);
  });
  row.querySelector(".sq-aut__clear").addEventListener("click", () => {
    for (let i = 0; i < lane.values.length; i++) lane.values[i] = 0.5;
    for (let i = 0; i < grid.children.length; i++) grid.children[i].style.setProperty("--v", "0.5");
  });
  row.querySelector(".sq-aut__remove").addEventListener("click", () => {
    delete t.automation[key];
    row.remove();
    onRemove?.();
    refreshParamIndicators(t);
  });
  return row;
}

// Render per-step automation lanes for the track's active pattern. Re-run on
// pattern switch so the grids reflect the active pattern's lanes.
export function renderAutomationPanel(t, panel) {
  panel.replaceChildren();
  if (!t.automation) t.automation = {};
  const enabledKeys = Object.keys(t.automation).filter(k => AUTOMATION_TARGETS[baseModKey(k)]);

  const rows = document.createElement("div");
  rows.className = "aut-rows";
  panel.appendChild(rows);

  const emptyMsg = document.createElement("div");
  emptyMsg.className = "sq-aut__empty";
  emptyMsg.textContent = "no automation — pick a target below to add a lane";
  panel.appendChild(emptyMsg);

  const adder = document.createElement("div");
  adder.className = "sq-aut__add-row";
  adder.innerHTML = `
    <button class="sq-aut__add-btn sq-btn--ghost" type="button">+ add automation</button>
    <select class="sq-aut__add-select" hidden></select>
  `;
  panel.appendChild(adder);
  const addBtn = adder.querySelector(".sq-aut__add-btn");
  const addSel = adder.querySelector(".sq-aut__add-select");

  const refreshAdder = () => {
    // Parameters an LFO is already driving are off the list — one owner each.
    const avail = [...AUTOMATION_KEYS, ...fxInstanceAutoKeys(t.fxConfig)].filter(k => !t.automation[k] && canAutomate(t, k) && !modOwns(t, k));
    if (avail.length === 0) {
      addBtn.disabled = true;
      addSel.hidden = true;
      addBtn.textContent = "(nothing left to automate)";
    } else {
      addBtn.disabled = false;
      addBtn.textContent = "+ add automation";
      addSel.innerHTML = `<option value="" disabled selected>pick a target…</option>`
        + avail.map(k => `<option value="${k}">${autoLabel(k)}</option>`).join("");
    }
    emptyMsg.hidden = Object.keys(t.automation).length > 0;
  };

  const drawRow = (key) => {
    rows.appendChild(buildAutomationLane(t, key, () => refreshAdder()));
  };

  for (const key of enabledKeys) drawRow(key);
  refreshAdder();
  refreshParamIndicators(t);

  addBtn.addEventListener("click", () => {
    refreshAdder();
    if (addBtn.disabled) return;
    addSel.hidden = false;
    addSel.focus();
  });
  addSel.addEventListener("change", () => {
    const key = addSel.value;
    if (!key) { addSel.hidden = true; return; }
    drawRow(key);
    addSel.hidden = true;
    refreshAdder();
    refreshParamIndicators(t);
  });
}

