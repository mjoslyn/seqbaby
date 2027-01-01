// The M-VAVE FM-1 as the studio's controller, running seqbaby's firmware
// (firmware/fm1). The firmware is a thin panel: every key, button and encoder
// arrives here as its own MIDI event, and the lights and the screen show what
// this module last sent. So what a control MEANS is decided here, and a new
// mode is an edit to this file, not a firmware flash. fm1Proto.js is the wire.
//
//   The rule: a button TAPPED goes there, or switches it, when it is let go.
//   HELD, the screen lists everything it reaches, numbered, and a white key
//   goes straight to one (holdItems). Nothing has to be paged to or remembered.
//
//   keys      keys mode: notes on the keyboard's track (velocity, record).
//             Leaning on one (pressure) pushes the knob turned last, for as
//             long as it is leaned on (pressTarget)
//             steps mode (SEQ): the 16 white keys are 16 steps, the black keys tracks.
//             A step HELD: the seven encoders are its own (when, ratchet or
//             strum, nudge, velocity, length, chance, pitch), a later step's
//             key stretches its note, OCT shifts the pattern, and HOME, ENV
//             or FX makes the knobs that page's, locked to the step (EDIT: back)
//             throws mode (SEL + FX): effects while held, white keys 1..8 the
//             drums, 9..16 the rest, black keys the fill (throws.js)
//             SEL held: the white keys are patterns 1..16, the black keys tracks
//   encoders  SELECT is the pager (two detents a page, the pages listed while
//             it turns), and the other six
//             are a page of knobs. SOUND: ALGORITHM is which instrument
//             the track plays (loaded once the turning stops; the cutoff
//             on a bus), PRESETS which track the panel is on (two
//             detents a track), and the four sliders. Then the instrument's panel, FILTER, FILTER ENV and
//             the eq (EQ, EQ FREQ, EQ Q), a page per fx stage on the track,
//             in chain order (the stage's own knobs, as its row draws them),
//             ADD FX (ALGO picks a stage, a turn of PRESET to the right adds
//             it), DICE, EUCLID and CHANCE (a button there, roll or write, is
//             pressed by a turn to the right), then
//             ROUTE once the song has an fx bus (the track's output, and a send
//             to each bus), and ADD TRACK (ALGO picks an fx bus or an
//             instrument, a turn of PRESET to the right adds it and goes to it).
//             A sampler or granular track has a SAMPLE page after SOUND:
//             ALGO steps through the bundled samples (or textures), PRESET
//             jumps a kit at a time
//   MASTER    the keyboard track's volume; with SEL held, the studio's output
//             volume (this screen's, cue.js). A pot is absolute, so it takes
//             hold only once it passes the value it is about to move
//             SEL held: SELECT pan, ALGO pattern, PRESET the instrument's presets; the rest fine
//             MOD (the LFO button, on the knob turned last): that knob's lfo,
//             ALGO shape (off is the stop before the first), PRESET amount,
//             K1 length (or rate), K2 phase, K3 sync, K4 polarity; SELECT
//             leaves it. On a knob with an automation lane: ALGO the lane
//             on / off, a turn of PRESET to the left removes it
//   buttons   named for what is printed on them where that is possible:
//             held: HOME every page (OCT pages the list; a knob turned goes
//             back to its default), FX a menu: the effects on the track to edit,
//             then the rest to add (a white key, or turn a knob and let go;
//             OCT pages it), SAVE the same way: save, save and start a new
//             song, start one (twice, over work that is not saved), or load one
//             of the account's, EDIT the
//             generators and the pattern's x2, x4, pitch and shift, PLAY whether patterns
//             loop or chain and when a picked one comes in, ENV, ARP and LFO theirs,
//             GLO the mixer (level, pan, two sends; black keys mute), SEQ
//             the other key mode while held (knobs: pattern length, shift,
//             copy, swing), SEL what every button does with it.
//             Tapped: PLAY (with SEL: cue the track, heard in the cue output alone;
//             the cue's output is switched on in the studio's cue panel, and
//             a CUE page is there while it is: level, cue / mix, this
//             track, clear), REC, SEQ (steps mode), SEL (shift),
//             FX (the effects: each stage's pages in turn, then ADD FX; with
//             SEL: throws mode),
//             ENV (to FILTER, again FILTER ENV, again EQ; with SEL: mute scene 1),
//             GLO (the SCALE page: scale on / off, root, mode, fits song;
//             again, or FX, closed; with SEL: mute scene 2),
//             EDIT (to DICE, again EUCLID, again CHANCE; with SEL: fill, held),
//             LFO (the MOD page of the knob turned last; again, or FX, leaves it;
//             with SEL: the grid, every track's steps on the screen),
//             HOME (the SOUND page; with SEL: undo),
//             SAVE (the studio's own save; with SEL: redo),
//             ARP (the ARP page: chord, arp on, rate, range, direction, voicing,
//             strum; again, the CHORD page: chord mode on / off, type,
//             voicing, strum; again, closed; with SEL: mute the track),
//             with the scale on, the white keys play its degrees (the root
//             on the C keys' first) and the black keys are silent
//             SEL + SEQ (solo),
//             OCT- / OCT+ (octave, or step page; with SEL: the tempo down / up a bpm)
//
// Nothing here is the song's: the mode, the page and the octave are this
// screen's. Every edit goes through the control or routine a hand would use
// (the knob's own input event, startNote / removeNote, the buttons' clicks),
// so undo, a save, a jam and knob recording see it as any other edit.

import { state, trackSlot, requestPatternSwitch, inSong, isPatternNonEmpty } from "./state.js";
import * as P from "./fm1Proto.js";
import { hearNotes, kbdNoteDown, kbdNoteUp } from "./keyboard.js";
import { focusTrack } from "./trackSwitch.js";
import { writeKnobValue, readoutText } from "./knob.js";
import { trackControl, controlUnit, unitToControl, targetsForControl, trackForControl, hasMod, hasMacroOn, modOwns, controlForKey, autoForLfo, refreshParamIndicators } from "./paramTargets.js";
import { canModulate, syncLFO, freshLfoEntry, lfoBipolar, lfoPhase, lfoEuclid, lfoRateLabel } from "./lfo.js";
import { anchorCovering, removeNote, startNote, extendNote, maxLengthAt, resizePattern, shiftPatternEdit, extendPatternByDuplicate, transposePatternEdit } from "./track.js";
import { renderStepGrid } from "./stepGrid.js";
import { liveGeneratorOf, stepGates } from "./stepSource.js";
import { CONDUCTOR_MAX, CONDUCTOR_TYPES, FOLLOWS, degreeChord, progressionBeats, startingChords } from "./conductor.js";
import { canFollow, conductorNow, editChord, holdChord, removeChord, resizeConductor, setConductorOn, setFollow, trackFollow } from "./conductorUI.js";
import { trackWeave } from "./weaveUI.js";
import { setFill, tapMuteScene } from "./perform.js";
import { copyPattern, setPatternMode } from "./patternBar.js";
import { flushHistory, hasUnsavedChanges, markExternalEdit, undo, redo } from "./history.js";
import { hasUnsavedWork, newSet, sessionHasNotes } from "./session.js";
import { setStatus } from "./dom.js";
import { SCALES, chordNotes, midiToScaleIndex, scaleIndexToMidi } from "./theory.js";
import { FX_PICK_LABELS, fxStageAdd, ensureAutomationLane, paintDiceDensity, renderModPanel, renderAutomationPanel } from "./render.js";
import { FX_STAGE_KEYS, PATTERN_COUNT, autoLabel, fxLanePath, LFO_DIVS, lfoDivIndex, rateToSlider, sliderToRate } from "./constants.js";
import { engineByKey, ENGINES, BUNDLED_SAMPLES, SAMPLE_KIT_LABELS } from "./catalog.js";
import { GRANULAR_SAMPLES } from "./engineData.js";
import { loadBundledSample, loadGranularTexture, toggleRecord } from "./main.js";
import { createTrack } from "./track.js";
import { activeMeter, stepsPerBarForMeter } from "./meter.js";
import { applyAutomationAtStep, canAutomate } from "./automation.js";
import { refreshAutIfOpen } from "./pianoRoll.js";
import { TRIG_CONDS, trigCondLabel, normalizeProb, hasTrig } from "./trigCond.js";
import { THROWS, loadThrowsWorklet } from "./throws.js";
import { trackHue } from "./trackDetail.js";
import { currentBpm } from "./lfo.js";
import { liveUnit } from "./modMotion.js";
import { outputVolume, setOutputVolume, cueActive, cueConfig, setCue, toggleCue, clearCues } from "./cue.js";

const PREF_KEY = "seqbaby.fm1.v1";
const PAINT_MS = 33;
const HELLO_MS = 1000;

/**
 * The SOUND page, by encoder. SELECT (the first) is the pager on every knob
 * page, so a page holds six controls; the track's volume is MASTER's.
 */
const KNOB_SEL = [null, ".p-cutoff", ".p-reson", ".p-harm", ".p-timb", ".p-morph", ".p-decay"];
const NKNOB = KNOB_SEL.length;
const NCELL = NKNOB - 1;
const ADD_STAGES = FX_STAGE_KEYS.slice().sort();
const SCENE_BTNS = ["ENV", "GLO"];
const MOD_SHAPES = [["sine", "SINE"], ["triangle", "TRI"], ["sawtooth", "SAW"], ["square", "SQUARE"], ["randsq", "RND SQ"], ["euclid", "EUCLID"]];
const MOD_NAMES = ["LFO", "SHAPE", "AMOUNT", "LENGTH", "PHASE", "TIMING", "POLAR"];
// One knob for the tempo and the retrigger: [its word, sync, every note restarts it].
const LFO_TIMING = [["FREE", false, false], ["SYNC", true, false], ["SYNC TRG", true, true], ["FREE TRG", false, true]];
const lfoTiming = (cfg) => LFO_TIMING.findIndex(([, sync, trig]) => sync === !!cfg.sync && trig === !!cfg.retrig);
const SHIFT_NAMES = ["PAN", "PATTERN", "PRESET"];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (m) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

const ctl = {
  access: null, emu: null, input: null, output: null,
  on: false,                 // the user asked for the controller
  mode: "keys",              // "keys" | "steps"
  shift: false,              // SEL held
  oct: 0,                    // keys mode: octaves up or down
  page: 0,                   // steps mode: which sixteen
  knobPage: 0,               // which page of knobs the encoders are on
  trackAcc: 0,               // PRESETS' detents towards the next track
  pageAcc: 0,                // SELECT's detents towards the next page
  addIdx: 0,                 // the ADD FX page: which stage ALGO is on
  addTrackIdx: 0,            // the ADD TRACK page: which kind ALGO is on
  enginePick: null,          // the instrument ALGORITHM is on, until it is loaded: {id, at, timer}
  samplePick: null,          // the SAMPLE page: {id, at, timer}, a pick not loaded yet
  busId: null,               // an fx bus the panel is on (the keyboard has no bus to be on)
  pot: { last: null, key: null, wrote: null },   // MASTER: where it was, what it has hold of
  last: null,                // the knob an encoder turned last
  mod: null,                 // the MOD page: the knob it is about
  genre: null,               // the GENRE SONG menu, or a flat list, MY PROMPTS or LOAD SONG (`songs`): {flat, songs, ask, fam, at, page, picking, turnedAt, pressedAt}
  arp: false,                // the ARP button's page: false | "arp" | "chord" | "chords" (the song's) | "scale"
  chordAt: 0,                // the SONG CHORDS page: which chord (one past the last: add)
  chordCut: false,           // its beats turned below one: the next turn takes the chord out
  chordKeys: new Map(),      // key -> the chord it is holding
  fillHeld: false,           // SEL + EDIT is holding the fill
  hold: null,                // a button held: {name, at, used, temp}: what it lists, and whether the hold was spent
  instrAt: 0,                // when ALGO last turned through the instruments: their list shows while it does
  pagerAt: 0,                // when SELECT last turned: the page list shows while it does
  touched: { enc: -1, at: 0 },   // the knob turned last, and when: shown big
  steps: new Map(),          // steps mode: the steps held, key -> {idx, at, used}
  stepLock: false,           // with a step held: false its own values, true the page's knobs, locked to it
  grid: false,               // the screen is every track's steps (SEL + LFO), not the knobs
  throws: false,             // the keys are throws
  thrown: new Map(),         // key -> {group, index}
  press: null,               // the knob pressure is on: {t, key, el, base, now}
  pressed: new Map(),        // key -> how hard
  jack: new Set(), jackPress: 0,   // the TRS jack's notes sounding, and its pressure
  throwFill: null,           // the black key holding the fill on the throws page
  mirrors: [],               // emulator windows shown what the panel is shown: [{input, output}]
  lastChord: "",             // the chord the CHORD page's switch puts back
  modTimer: null,
  heldKeys: new Set(),       // keys down on the panel
  sounding: new Map(),       // key -> the kbdNoteDown id it started
  fw: null,                  // the firmware's hello: {proto, major, minor, link}
  ble: { queue: new Map(), flying: [] },   // over Bluetooth: frames waiting by region, and frames sent and not answered
  sent: new Map(),           // what the panel was last told, by region
  lastPaint: 0, lastHello: 0,
  timer: null,
  toast: "", toastUntil: 0,
  acc: new WeakMap(),        // a knob's unquantised value between detents
};

// ---- the song, as the panel sees it ----------------------------------------

/** The tracks a key can select: the song's own, buses left out. */
/** The song's tracks, its fx buses after them (as the studio lists them). */
function tracks() { return state.tracks.filter(t => inSong(t)); }
const isBus = (t) => t?.engineKey === "bus";

/** The track the panel is on: the keyboard's, or an fx bus picked from the panel. */
function activeTrack() {
  const list = tracks();
  if (ctl.busId != null) {
    const b = list.find(t => t.id === ctl.busId && isBus(t));
    if (b) return b;
    ctl.busId = null;
  }
  return list.find(t => t.id === state.activeTrackId && !isBus(t)) || list.find(t => !isBus(t)) || list[0] || null;
}

function trackLen(t) { return t ? (t.length || t.steps?.length || 0) : 0; }
function pages(t) { return Math.max(1, Math.ceil(Math.min(trackLen(t), P.STEPS_MAX) / 16)); }
function page(t) { return Math.min(ctl.page, pages(t) - 1); }

/** The instruments ALGORITHM steps through: every one ADD TRACK offers but the bus. */
const instrumentKinds = () => addKinds().filter(k => k.key !== "bus");

/** Which instrument the track is on: the pick still on its way, else its engine (-1: not in the list). */
function instrumentAt(t) {
  if (ctl.enginePick?.id === t.id) return ctl.enginePick.at;
  return instrumentKinds().findIndex(k => k.key === t.engineKey);
}

/**
 * Give the track another instrument, as the studio's picker does: the engine
 * select's own change event, or for a sampler or a granular track the first
 * sample of its list (which switches the engine, with no source modal).
 */
function setInstrument(t, kind) {
  if (t.engineKey === kind.key) return;
  flushHistory();
  const done = () => { markExternalEdit(`fm-1 instrument ${kind.label}`); say(kind.label); };
  const list = kind.key === "sampler" ? BUNDLED_SAMPLES : kind.key === "dm:granular" ? GRANULAR_SAMPLES : null;
  if (list?.length) {
    (kind.key === "sampler" ? loadBundledSample(t, list[0].id, list[0].label) : loadGranularTexture(t, list[0].id, list[0].label)).then(done, done);
    return;
  }
  const sel = /** @type {HTMLSelectElement|null} */ (trackControl(t, ".sq-track__engine"));
  if (!sel) return;
  sel.value = kind.key;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  done();
}

/** The SOUND page's ALGORITHM cell: the track's instrument, loaded once the turning stops. */
function instrumentCell(t) {
  let cell = t._fm1Instrument;
  if (!cell) {
    cell = t._fm1Instrument = {
      virt: true, name: "instr",
      unit: () => { const n = instrumentKinds().length, at = instrumentAt(t); return n > 1 && at >= 0 ? at / (n - 1) : 0; },
      text: () => { const at = instrumentAt(t); return at >= 0 ? instrumentKinds()[at].label : (engineByKey(t.engineKey)?.label || t.engineKey); },
      turn: (delta) => {
        ctl.instrAt = performance.now();
        const kinds = instrumentKinds(), cur = instrumentAt(t);
        const at = clamp((cur < 0 ? 0 : cur) + Math.sign(delta), 0, kinds.length - 1);
        if (at === cur) return;
        clearTimeout(ctl.enginePick?.timer);
        const id = t.id;
        // Every instrument passed would be a voice built and thrown away.
        ctl.enginePick = { id, at, timer: setTimeout(() => {
          ctl.enginePick = null;
          const now = tracks().find(x => x.id === id);
          if (now) setInstrument(now, kinds[at]);
        }, 350) };
      },
    };
  }
  return cell;
}

/** The engine's own preset dropdown (voices, tones, kicks ...), if it has one on show. */
function presetSelect(t) {
  const row = t ? trackControl(t, ".sq-track__synth-row") : null;
  if (!row) return null;
  return [...row.querySelectorAll("select")].find(el => /__(tone|preset)\b/.test(el.className)
    && el.options.length > 1 && liveControls(el.parentNode, row).includes(el)) || null;
}

/** PRESETS, where a page leaves it free: which track the panel is on, a track every two detents. */
const trackCell = {
  virt: true, name: "track",
  unit: () => { const list = tracks(), at = list.indexOf(activeTrack()); return list.length > 1 && at >= 0 ? at / (list.length - 1) : 0; },
  text: () => { const list = tracks(), at = list.indexOf(activeTrack()); return at < 0 ? "-" : `${at + 1}/${list.length}`; },
  turn: (delta) => {
    ctl.trackAcc = Math.sign(ctl.trackAcc) === -Math.sign(delta) ? delta : ctl.trackAcc + delta;
    const steps = Math.trunc(ctl.trackAcc / 2);
    if (!steps) return;
    ctl.trackAcc -= steps * 2;
    stepTrack(Math.sign(steps));
  },
};

/** One bpm up or down, through the tempo field's own input event. */
function nudgeTempo(d) {
  const bpm = /** @type {HTMLInputElement|null} */ (document.getElementById("bpm"));
  if (!bpm) return;
  const v = Math.max(Number(bpm.min) || 40, Math.min(Number(bpm.max) || 240, Math.round(Number(bpm.value) || 120) + d));
  bpm.value = String(v);
  bpm.dispatchEvent(new Event("input", { bubbles: true }));
  say(`${v} bpm`);
}

function soundKnob(t, i) {
  // The two encoders with a name of their own: ALGORITHM is which
  // instrument the track plays, PRESETS that instrument's presets where it
  // has them. The cutoff and the resonance are on the FILTER page (ENV).
  if (i === 1 && t && !isBus(t)) return instrumentCell(t);
  if (i === 2) return trackCell;             // PRESETS: which track; its presets are SEL + PRESETS
  const el = t && KNOB_SEL[i] ? trackControl(t, KNOB_SEL[i]) : null;
  if (!el) return null;
  // A slider its engine does not use sits in the track hidden.
  const field = el.closest(".sq-field");
  if (field && (field.hidden || field.style.display === "none")) return null;
  return el;
}

/** The fx stages on the track, as their rows: the ones its inline view shows, in chain order. */
function fxRows(t) {
  const panel = t?._fxPanelEl;
  return panel ? [...panel.querySelectorAll(".sq-fx__row.is-live[data-fx]")] : [];
}

function rowTitle(row) {
  if (row.dataset.fxId) return row.dataset.fxId.replace("#", " ");
  return (row.querySelector(".sq-fx__title")?.textContent || row.dataset.fx || "").replace(/\(.*\)/, "").trim();
}

/** Which encoder a page's n-th control is on: KNOB 1..4, then the top row. */
const FX_ENC = [3, 4, 5, 6, 1, 2];

/** n controls laid out on the encoders, KNOB 1..4 first. */
function onEncoders(els) {
  const at = new Array(NKNOB).fill(null);
  els.slice(0, NCELL).forEach((el, i) => { at[FX_ENC[i]] = el; });
  return at;
}

// ---- the instrument's own panel, as pages ------------------------------------

const PANEL_CTL = 'input[type="range"], select, input[type="checkbox"]';

/** The controls under a node that are in use: not hidden, not disabled. */
function liveControls(node, top) {
  return [...node.querySelectorAll(PANEL_CTL)].filter(el => {
    if (el.disabled) return false;
    for (let n = el; n && n !== top.parentNode; n = n.parentNode) {
      if (n.hidden || n.style?.display === "none") return false;
    }
    return true;
  });
}

function rowName(node) {
  const lbl = [...node.children].find(c => /(__|-)(lbl|opn)\b/.test(c.className || ""));
  return (lbl?.textContent || "").trim();
}

/**
 * A panel node as pages of at most seven controls: one page when it fits,
 * else a page per row, else its controls dealt out evenly.
 */
function panelPages(node, top, name, out) {
  const els = liveControls(node, top);
  if (!els.length) return;
  const title = rowName(node) || name;
  if (els.length <= NCELL) { out.push({ title, els: onEncoders(els) }); return; }
  const kids = [...node.children].filter(c => liveControls(c, top).length);
  if (kids.length > 1 && kids.some(c => liveControls(c, top).length > 1)) {
    for (const c of kids) panelPages(c, top, title, out);
    return;
  }
  const n = Math.ceil(els.length / NCELL), per = Math.ceil(els.length / n);
  for (let i = 0; i < n; i++) out.push({ title: i ? `${title} ${"abcdefgh"[i]}` : title, els: onEncoders(els.slice(i * per, (i + 1) * per)) });
}

/** The pages of the track's instrument panel: every group its engine shows but the four sliders. */
function instrumentPages(t) {
  const row = t ? trackControl(t, ".sq-track__synth-row") : null;
  const out = [];
  if (!row) return out;
  for (const g of row.querySelectorAll(".sq-param-group")) {
    if (g.classList.contains("sq-param-group--timbre")) continue;
    const name = (g.className.match(/sq-param-group--([\w-]+)/)?.[1] || "inst").replace("-", " ");
    panelPages(g, g, name, out);
  }
  return out;
}

/**
 * The knob pages of a track: SOUND, the instrument's own panel, one per fx
 * stage on it, ADD FX.
 * @returns {Array<{title: string, els: Array<HTMLElement|null>, add?: boolean, row?: Element}>}
 */
function knobPages(t) {
  const out = [{ title: "SOUND", els: KNOB_SEL.map((_, i) => soundKnob(t, i)) }];
  if (sampleList(t)) out.push({ title: "SAMPLE", els: [], sample: true });
  // ALGORITHM stays the instrument on a panel page that leaves it free.
  for (const pg of instrumentPages(t)) {
    if (!pg.els[1] && t && !isBus(t)) pg.els[1] = instrumentCell(t);
    if (!pg.els[2]) pg.els[2] = trackCell;
    out.push(pg);
  }
  out.push(...shapePages(t));
  for (const row of fxRows(t)) {
    // The stage's knobs first, seven a page, then its selects and switches
    // (a prism's characters, a vocoder's carrier and the track it comes
    // from) on pages after them.
    const shown = (el) => (!el.closest("[hidden]") || el.closest("[hidden]").contains(row)) && !el.disabled
      && getComputedStyle(el.closest("label") || el).display !== "none";
    const knobs = [...row.querySelectorAll('input[type="range"]')].filter(shown);
    const picks = [...row.querySelectorAll('select, input[type="checkbox"]')].filter(shown);
    const title = rowTitle(row);
    let n = 0;
    for (const list of [knobs, picks]) {
      for (let i = 0; i < list.length; i += NCELL) {
        out.push({ title: n ? `${title} ${"abcdefgh"[n]}` : title, els: onEncoders(list.slice(i, i + NCELL)), row });
        n++;
      }
    }
  }
  if (t) out.push({ title: "ADD FX", els: [], add: "fx" });
  out.push(...generatorPages(t));
  const route = routeControls(t);
  if (route.length) out.push({ title: "ROUTE", els: onEncoders(route) });
  if (cueActive()) out.push({ title: "CUE", els: onEncoders(cueCells) });
  out.push({ title: "ADD TRACK", els: [], add: "track" });
  return out;
}

// ---- the filter, the eq and the three generators, as pages -------------------

/** A name for a cell that its markup does not give it (a bare checkbox, a button). */
const CELL_NAMES = new WeakMap();

/** A page from [selector, name?] pairs, in encoder order (KNOB 1..4, then the top row). */
function pickedPage(t, title, defs) {
  const els = [];
  for (const [sel, name] of defs) {
    const el = typeof sel === "string" ? trackControl(t, sel) : sel;
    if (!el) continue;
    if (name) CELL_NAMES.set(el, name);
    els.push(el);
  }
  return els.length ? { title, els: onEncoders(els) } : null;
}

/** The track's filter, its envelope and its eq: what the filter and eq panels hold. */
function shapePages(t) {
  if (!t) return [];
  const eq = (keys) => keys.map(k => [`.p-eq-${k}`]);
  return [
    pickedPage(t, "FILTER", [[".p-cutoff", "cutoff"], [".p-reson", "reso"], [".p-filtertype"], ...(t.engineKey === "bus" ? [] : [[".p-envamt", "env amt"]])]),
    t.engineKey === "bus" ? null
      : pickedPage(t, "FILTER ENV", [[".p-envamt", "env amt"], [".p-envatk", "attack"], [".p-envdec", "decay"], [".p-envsus", "sustain"], [".p-envrel", "release"]]),
    pickedPage(t, "EQ", eq(["low", "lomid", "mid", "himid", "high"])),
    pickedPage(t, "EQ FREQ", eq(["lowFreq", "lomidFreq", "midFreq", "himidFreq", "highFreq"])),
    pickedPage(t, "EQ Q", eq(["lomidQ", "midQ", "himidQ"])),
  ].filter(Boolean);
}

/** One of the dice's two levels (`density`, `noteLength`): a value on the
 *  track, not an input, so a cell of its own. */
function diceCell(t, key, name) {
  const cells = (t._fm1Dice ??= {});
  let cell = cells[key];
  if (!cell) {
    cell = cells[key] = {
      virt: true, name,
      unit: () => Math.max(0, Math.min(1, t[key] ?? 0.5)),
      text: () => `${Math.round(cell.unit() * 100)}%`,
      turn: (delta, fine) => {
        flushHistory();
        t[key] = Math.max(0, Math.min(1, cell.unit() + delta / (fine ? 400 : 100)));
        paintDiceDensity(t);
        markExternalEdit(`fm-1 dice ${name}`);
      },
    };
  }
  return cell;
}

// ---- the cue --------------------------------------------------------------------
// The headphone cue (cue.js) is this browser's, not the song's: nothing here
// is an edit. Which output it goes to is chosen in the studio's cue panel.

/** SEL + PLAY: cue the track, or take it out of the cue. */
function cueTrack(t) {
  if (!t) return;
  if (!cueActive()) { say("cue is off"); setStatus("fm-1: the cue has no output yet. Open cue in the transport and pick one", true); return; }
  toggleCue(t);
  say(t._cue ? "cue" : "cue off");
}

const cueKnob = (name, key) => ({
  virt: true, name,
  unit: () => cueConfig()[key],
  text: () => `${Math.round(cueConfig()[key] * 100)}%`,
  turn: (delta, fine) => setCue({ [key]: Math.max(0, Math.min(1, cueConfig()[key] + delta / (fine ? 400 : 100))) }),
});
/** The CUE page: level, cue / mix, the track in or out of the cue, clear. */
const cueCells = [
  cueKnob("level", "level"),
  cueKnob("cue/mix", "blend"),
  {
    virt: true, name: "this trk",
    unit: () => (activeTrack()?._cue ? 1 : 0),
    text: () => (activeTrack()?._cue ? "cued" : "off"),
    turn: (delta) => { const t = activeTrack(); if (t && delta && !!t._cue !== delta > 0) toggleCue(t, delta > 0); },
  },
  {
    virt: true, name: "clear",
    unit: () => (state.tracks.some(t => t._cue) ? 1 : 0),
    text: () => { const n = state.tracks.filter(t => t._cue).length; return n ? `${n} cued` : "-"; },
    turn: (delta) => { if (delta > 0 && state.tracks.some(t => t._cue)) { clearCues(); say("cues cleared"); } },
  },
];

/** The WEAVE page's two lists in words a cell has room for; the line under the picture says the rule out. */
const WEAVE_SHORT = { rhythm: "RHYTHM", notes: "NOTES", beats: "BEATS", passes: "PASSES" };
const WEAVE_FOOT = { rhythm: "THEIR HITS, MY NOTES", notes: "MY HITS, THEIR NOTES", beats: "TURNS: EACH BEAT", passes: "TURNS: EACH PASS" };
const weaveSelect = (name, sel, text) => ({
  virt: true, name,
  el: () => { const t = activeTrack(); return /** @type {HTMLSelectElement|null} */ (t ? trackControl(t, sel) : null); },
  unit() { const el = this.el(); return el && el.options.length > 1 ? Math.max(0, el.selectedIndex) / (el.options.length - 1) : 0; },
  text() { const el = this.el(); return el ? text(el.value) : "-"; },
  turn(delta) { const el = this.el(); if (el) turnPick(el, delta); },
});
const weaveCells = {
  slot: weaveSelect("pattern", ".sq-weave__slot", v => (Number(v) >= 0 ? `P${Number(v) + 1}` : "PLAYING")),
  rule: weaveSelect("takes", ".sq-weave__rule", v => WEAVE_SHORT[v] || v),
};

// ---- the song's chords, on the keys -------------------------------------------
// ARP's SONG CHORDS page (conductorUI.js is what it edits). Its white keys are
// the key's own chords in order, held for as long as the key is; with REC lit
// one is written into the chord the page is on, which moves on by itself.

/** The song's, or the ones it would start with: looking at the page is not an edit. */
const songChords = () => state.conductor?.chords || startingChords(state.scale.mode);
const chordSlot = () => clamp(ctl.chordAt, 0, songChords().length);
const editSong = (label, fn) => { flushHistory(); fn(); markExternalEdit(`fm-1 ${label}`); };
const chordCell = (name, unit, text, turn) => ({
  virt: true, name,
  unit: () => { const c = songChords()[chordSlot()]; return c ? unit(c) : null; },
  text: () => { const c = songChords()[chordSlot()]; return c ? text(c) : "-"; },
  turn: (delta) => { const c = songChords()[chordSlot()]; if (c) turn(c, Math.sign(delta)); },
});
const FOLLOW_SHORT = { move: "MOVES", chord: "CHORD", root: "ROOT", off: "OFF" };
const chordCells = {
  // One past the last is where a chord is added: turn on once more.
  slot: {
    virt: true, name: "chord",
    unit: () => (songChords().length > 1 ? Math.min(1, chordSlot() / (songChords().length - 1)) : null),
    text: () => (chordSlot() < songChords().length ? `${chordSlot() + 1} OF ${songChords().length}` : "ADD >"),
    turn: (delta) => {
      const n = songChords().length, at = chordSlot(), d = Math.sign(delta);
      ctl.chordCut = false;
      if (d > 0 && at === n) { if (n < CONDUCTOR_MAX) editSong("add chord", () => resizeConductor(n + 1)); else say("16 is the most"); return; }
      ctl.chordAt = clamp(at + d, 0, n < CONDUCTOR_MAX ? n : n - 1);
    },
  },
  root: chordCell("root", c => c.root / 11, c => NOTE_NAMES[(c.root + (state.scale.root | 0)) % 12],
    (c, d) => { const to = clamp(c.root + d, 0, 11); if (to !== c.root) editSong("chord root", () => editChord(chordSlot(), { root: to })); }),
  kind: chordCell("kind", c => Math.max(0, CONDUCTOR_TYPES.indexOf(c.type)) / (CONDUCTOR_TYPES.length - 1), c => c.type,
    (c, d) => {
      const to = CONDUCTOR_TYPES[clamp(CONDUCTOR_TYPES.indexOf(c.type) + d, 0, CONDUCTOR_TYPES.length - 1)];
      if (to !== c.type) editSong("chord kind", () => editChord(chordSlot(), { type: to }));
    }),
  // Under one beat is the chord taken out: it says so, and the next turn does it.
  beats: chordCell("beats", c => (ctl.chordCut ? 0 : Math.min(1, c.beats / 16)), c => (ctl.chordCut ? "< REMOVE" : String(c.beats)),
    (c, d) => {
      if (d < 0 && c.beats === 1) {
        if (!ctl.chordCut) { ctl.chordCut = songChords().length > 1; return; }
        ctl.chordCut = false;
        editSong("remove chord", () => removeChord(chordSlot()));
        ctl.chordAt = Math.min(chordSlot(), songChords().length - 1);
        return;
      }
      if (ctl.chordCut) { ctl.chordCut = false; return; }
      editSong("chord beats", () => editChord(chordSlot(), { beats: clamp(c.beats + d, 1, 64) }));
    }),
  on: {
    virt: true, name: "chords",
    unit: () => (state.conductor?.on ? 1 : 0),
    text: () => (state.conductor?.on ? "ON" : "OFF"),
    turn: (delta) => { if (!!state.conductor?.on !== delta > 0) { editSong("song chords", () => setConductorOn(delta > 0)); say(delta > 0 ? "tracks follow" : "chords off"); } },
  },
  follow: {
    virt: true, name: "this trk",
    unit: () => null,
    text: () => { const t = activeTrack(); return canFollow(t) ? FOLLOW_SHORT[trackFollow(t)] : "-"; },
    turn: (delta) => {
      const t = activeTrack();
      if (!canFollow(t)) { say("drums never follow"); return; }
      const to = FOLLOWS[clamp(FOLLOWS.indexOf(trackFollow(t)) + Math.sign(delta), 0, FOLLOWS.length - 1)];
      if (to !== trackFollow(t)) editSong("follow", () => setFollow(t, to));
    },
  },
};

/** The chord a white key plays: the scale's degrees from the root, and its sevenths an octave up. */
function chordOfKey(key) {
  const deg = scaleDegreeOf(key);
  return deg == null ? null : degreeChord(state.scale.mode, deg, deg >= 7);
}
/** A chord's name on a screen with capitals only, where Cm and CM would read the same. */
const keyName = (c) => `${NOTE_NAMES[(c.root + (state.scale.root | 0)) % 12]} ${c.type}`;

function chordKey(key) {
  const chord = chordOfKey(key);
  if (!chord) return;
  if (state.kbdRecord) {
    const at = chordSlot();
    editSong("write chord", () => {
      if (at >= songChords().length) resizeConductor(at + 1);
      editChord(at, chord);
      if (!state.conductor?.on) setConductorOn(true);
    });
    ctl.chordAt = at + 1 < CONDUCTOR_MAX ? at + 1 : at;
    say(`chord ${at + 1}: ${keyName(chord)}`);
  }
  ctl.chordKeys.set(key, chord);
  holdChord(chord);
  // With the song stopped there is nothing for it to move, so this track says it.
  const t = activeTrack();
  if (!state.playing && canFollow(t)) {
    const root = 48 + (state.scale.root | 0) + chord.root;
    hearNotes(t, chordNotes(root, chord.type));
  }
}

function chordKeyUp(key) {
  ctl.chordKeys.delete(key);
  holdChord([...ctl.chordKeys.values()].pop() || null);
}

/** The progression as the picture of steps: a bar where a chord starts, as long as its beats. */
function chordPicture() {
  const states = [], marks = [], at = chordSlot();
  let head = null;
  const now = conductorNow(), total = progressionBeats(songChords());
  songChords().forEach((c, i) => { for (let b = 0; b < c.beats; b++) { states.push(b ? P.STEP.TIE : i === at ? P.STEP.ACCENT : P.STEP.ON); marks.push((i === at ? 7 : 4) * P.MARK.VEL); } });
  if (now.index >= 0 && total) head = Math.floor((state._nowTick ?? 0) / 4) % total;
  return P.stepsFrame(states, head, null, marks);
}

/** The dice, the euclid ring, the chance generator and the weave. A bus plays no notes and has none. */
function generatorPages(t) {
  if (!t || t.engineKey === "bus") return [];
  return [
    pickedPage(t, "DICE", [[diceCell(t, "density", "density")], [".track-dice", "roll"], [diceCell(t, "noteLength", "length")]]),
    pickedPage(t, "EUCLID", [
      [".p-eucpulses"], [".p-eucsteps"], [".p-eucrotate"], [".sq-euclid__on", "live"],
      [".sq-euclid__gate", "gate"]]),
    pickedPage(t, "EUCLID b", [[".sq-euclid__accent", "accent"], [".sq-euclid__write", "write"]]),
    // CHANCE is the rhythm and the switch, b the melody, c the rest.
    pickedPage(t, "CHANCE", [
      [".p-chnnote"], [".p-chnvar"], [".p-chnleg"], [".p-chnrest"],
      [".sq-chance__on", "live"], [".sq-chance__dice-r", "roll rhy"]]),
    pickedPage(t, "CHANCE b", [
      [".p-chnlo"], [".p-chnhi"], [".p-chnfirst"], [".p-chnlast"],
      [".sq-chance__dice-m", "roll mel"], [".sq-chance__mrep", "mel hold"]]),
    pickedPage(t, "CHANCE c", [[".sq-chance__rrep", "rhy hold"], [".sq-chance__write", "write"]]),
    pickedPage(t, "WEAVE", [
      [".sq-weave__with", "with"], [weaveCells.slot], [weaveCells.rule], [".sq-weave__on", "live"],
      [".sq-weave__write", "write"]]),
  ].filter(Boolean);
}

/** Where a track goes: its output select and a send knob per bus, once the song has a bus. */
function routeControls(t) {
  const row = t ? trackControl(t, ".sq-track__volrow") : null;
  if (!row) return [];
  const shown = (el) => el && !el.hidden && !el.closest("[hidden]");
  const out = row.querySelector(".sq-track__out");
  return [shown(out) && out.options.length > 1 ? out : null, ...row.querySelectorAll(".p-send")].filter(shown).slice(0, NCELL);
}

// ---- the SAMPLE page: which sample a sampler plays, which texture a granular ----

/** The samples a track can be given from the panel (null: it takes none). */
function sampleList(t) {
  if (t?.engineKey === "sampler") return BUNDLED_SAMPLES;
  if (t?.engineKey === "dm:granular") return GRANULAR_SAMPLES;
  return null;
}

/** Where the track is in its list: the pick still on its way, else what it holds (-1: a file of its own). */
function sampleAt(t) {
  const list = sampleList(t);
  if (!list) return -1;
  if (ctl.samplePick?.id === t.id) return ctl.samplePick.at;
  const id = t.engineKey === "sampler" ? (t.sampleSource?.kind === "bundled" ? t.sampleSource.id : null) : t.granularSample?.id;
  return list.findIndex(x => x.id === id);
}

const kitName = (x) => (x?.kit ? (SAMPLE_KIT_LABELS?.[x.kit] || x.kit) : "");

function loadSample(t, x) {
  flushHistory();
  const done = () => markExternalEdit(`fm-1 sample ${x.label}`);
  (t.engineKey === "sampler" ? loadBundledSample(t, x.id, x.label) : loadGranularTexture(t, x.id, x.label)).then(done, done);
}

/** Step the track's sample: `d` samples on, or `kits` kits on (to that kit's first). Loaded once the turning stops. */
function stepSample(t, d, kits) {
  const list = sampleList(t);
  if (!list?.length) return;
  let at = sampleAt(t);
  if (kits && list[0].kit != null) {
    const firsts = list.map((x, i) => (i === 0 || x.kit !== list[i - 1].kit ? i : -1)).filter(i => i >= 0);
    let k = 0;
    firsts.forEach((f, i) => { if (f <= at) k = i; });
    at = firsts[clamp(k + kits, 0, firsts.length - 1)];
  } else at = clamp(at + d, 0, list.length - 1);
  clearTimeout(ctl.samplePick?.timer);
  const id = t.id;
  ctl.samplePick = { id, at, timer: setTimeout(() => {
    ctl.samplePick = null;
    const now = tracks().find(x => x.id === id);
    if (now && sampleList(now) === list) loadSample(now, list[at]);
  }, 300) };
}

/** What ADD TRACK offers: an fx bus, then every instrument that plays as soon as it is made. */
function addKinds() {
  const skip = new Set(["bus", "midi", "custom", "saved", "upload", "sample"]);
  return [{ key: "bus", label: "fx bus" }, ...ENGINES.filter(e => !skip.has(e.type)).map(e => ({ key: e.key, label: e.label || e.key }))];
}

/** Make the track ALGO is on, and go to it. */
function addTrack() {
  const kinds = addKinds(), kind = kinds[Math.min(ctl.addTrackIdx, kinds.length - 1)];
  if (!kind) return;
  flushHistory();
  let t;
  if (kind.key === "bus") {
    const n = state.tracks.filter(x => isBus(x)).length + 1;
    t = createTrack({ name: n === 1 ? "bus" : `bus ${n}`, engineKey: "bus" });
  } else {
    t = createTrack({ name: kind.label, engineKey: kind.key, length: stepsPerBarForMeter(activeMeter()) });
    // a sampler or a granular track is silent until it holds a sample: the first
    // of the list, and the SAMPLE page (the one after SOUND) picks another
    const list = sampleList(t);
    if (list?.length) loadSample(t, list[0]);
  }
  markExternalEdit(`fm-1 add ${kind.label}`);
  if (t) selectTrack(tracks().indexOf(t));
  ctl.knobPage = sampleList(t) ? 1 : 0;
  say(`${kind.label} added`);
}

/**
 * The ARP page (the ARP button): chord mode's own controls, the ones the
 * computer keyboard and a tapped step use. The arp plays a chord, so the
 * chord's type comes first; a control chord mode is not showing reads "-".
 */
/** Chord mode on / off as one switch: off remembers the chord, on puts it back. */
const chordSwitch = {
  virt: true, name: "chord",
  sel: () => /** @type {HTMLSelectElement|null} */ (document.getElementById("kbd-chord-type")),
  unit: () => (chordSwitch.sel()?.value ? 1 : 0),
  text: () => (chordSwitch.sel()?.value ? "on" : "off"),
  turn: (delta) => {
    const sel = chordSwitch.sel();
    if (!sel || !delta || !!sel.value === delta > 0) return;
    if (delta < 0) ctl.lastChord = sel.value;
    const to = delta < 0 ? "" : (ctl.lastChord || [...sel.options].find(o => o.value)?.value || "");
    sel.value = to;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    say(to ? `chord ${knobText(sel)}` : "chord off");
  },
};

function arpPage() {
  const shown = (el) => !!el && !el.closest("[hidden]");
  const cell = (id, name) => {
    const el = document.getElementById(id);
    if (!shown(el)) return null;
    CELL_NAMES.set(el, name);
    return el;
  };
  if (ctl.arp === "chords") {
    const c = chordCells;
    return { title: "SONG", at: 0, count: 1, arp: true, els: onEncoders([c.slot, c.root, c.kind, c.beats, c.on, c.follow]) };
  }
  if (ctl.arp === "scale") {
    // The scale row's own controls. The fold and fit boxes hide themselves
    // (scale off / scale on), so one of them reads "-" at a time.
    return { title: "SCALE", at: 0, count: 1, arp: true, els: onEncoders([
      cell("scale-on", "scale"), cell("scale-root", "root"), cell("scale-mode", "mode"), cell("scale-fit", "fits song")]) };
  }
  if (ctl.arp === "chord") {
    return { title: "CHORD", at: 0, count: 1, arp: true, els: onEncoders([
      chordSwitch, cell("kbd-chord-type", "type"), cell("kbd-chord-cpx", "voicing"), cell("kbd-strum-ms", "strum")]) };
  }
  return { title: "ARP", at: 0, count: 1, arp: true, els: onEncoders([
    cell("kbd-chord-type", "chord"), cell("kbd-arp-on", "arp"), cell("kbd-arp-rate", "rate"), cell("kbd-arp-range", "range"),
    cell("kbd-arp-dir", "dir"), cell("kbd-chord-cpx", "voicing")]) };
}

function knobPage(t) {
  if (holding("GLO") && performance.now() - ctl.hold.at > HOLD_MS) return mixPage(t);
  if (holding("SEQ") && performance.now() - ctl.hold.at > HOLD_MS) return patternPage(t);
  if (t && stepsShown() && !ctl.stepLock) return stepPage(t);
  if (ctl.arp) return arpPage();
  const list = knobPages(t);
  const at = Math.min(ctl.knobPage, list.length - 1);
  return { ...list[at], at, count: list.length };
}

/** Put a stage on the track (the one ALGO is on, on the ADD FX page), and go to its page. */
function addStage(t, stage = ADD_STAGES[ctl.addIdx]) {
  if (!t || !stage) return;
  flushHistory();
  fxStageAdd(t, stage);
  markExternalEdit(`fm-1 add ${stage}`);
}

/** An effect was just put on a track, from here or in the studio: if it is the panel's track, its knobs are next. */
function onFxAdded({ trackId, id }) {
  const t = activeTrack();
  if (!ctl.on || t?.id !== trackId) return;
  const at = knobPages(t).findIndex(pg => pg.row && (pg.row.dataset.fxId || pg.row.dataset.fx) === id);
  if (at >= 0) goPage(at);
  const [stage, n] = id.split("#");
  say(`${FX_PICK_LABELS[stage] || stage}${n ? ` ${n}` : ""} added`);
}

/** The short names in full, up to what a cell fits: a letter is a guess. */
const SPELLED = { a: "attack", d: "decay", s: "sustain", r: "release", harm: "harmonic", timb: "timbre" };
function knobLabel(el) {
  if (el.virt) return el.name;
  const named = CELL_NAMES.get(el);
  if (named) return named;
  const own = el.closest(".sq-fx__ctl, .sq-field, label")?.querySelector("span, label")?.textContent?.trim();
  if (own) return SPELLED[own.toLowerCase()] || own;
  // A bare select is named by the row label before it; a grid cell by its key.
  const prev = el.previousElementSibling;
  if (prev && /(__|-)lbl\b/.test(prev.className || "")) return prev.textContent.trim();
  const key = [...el.classList].find(c => c.startsWith("p-"))?.slice(2) || "";
  return key.replace(/^(drf|snf|aur|trl|brt|gt|ldr|sge|squ|fdy|lvn|hlo|lnc|sng|drn|sub|orc|bs|sb|d\d|d(?=lfo)|v(?=[a-z]{4}))/, "") || (el.tagName === "SELECT" ? "pick" : "");
}

const isPick = (el) => el.tagName === "SELECT" || el.type === "checkbox";
/** A button under an encoder: a turn to the right presses it. */
const isAct = (el) => el.tagName === "BUTTON";

function knobUnit(el) {
  if (el.virt) return el.unit();
  if (isAct(el)) return null;
  if (el.dataset?.scale === "log") return controlUnit(el);
  if (el.type === "checkbox") return el.checked ? 1 : 0;
  if (el.tagName === "SELECT") return el.options.length > 1 ? Math.max(0, el.selectedIndex) / (el.options.length - 1) : 0;
  const min = Number(el.min === "" ? 0 : el.min), max = Number(el.max === "" ? 1 : el.max);
  return max > min ? (Number(el.value) - min) / (max - min) : 0;
}

function knobText(el) {
  if (el.virt) return el.text();
  if (isAct(el)) return el.disabled ? "-" : "TURN >";
  // A generator's knob prints its own reading beside it (1/8, C3).
  const shown = el.closest("label")?.querySelector("output")?.textContent?.trim();
  if (shown) return shown;
  if (el.type === "checkbox") return el.checked ? "on" : "off";
  if (el.tagName === "SELECT") {
    // A preset dropdown rests on a placeholder the screen's font cannot draw.
    const txt = (el.selectedOptions[0]?.textContent || el.value || "").trim().replace(/\u2190/g, "<").replace(/[^\x20-\x7e]/g, "").trim();
    return txt || "turn";
  }
  try { return el._knob ? String(readoutText(el)) : String(el.value); } catch { return String(el.value); }
}

function say(text) {
  ctl.toast = text;
  ctl.toastUntil = performance.now() + 1500;
}

// ---- the MOD page: one knob's lfo, or its automation lane --------------------

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * What the MOD page is about, or null when it is shut (or its knob has gone,
 * or belongs to another track by now).
 * kind: "lfo" (the knob's lfo, on or not), "lane" (an automation lane owns
 * it), "pad" (a havoc pad does), "none" (nothing can modulate it).
 */
function modInfo(t) {
  const el = ctl.mod;
  if (!el) return null;
  if (!t || !el.isConnected || trackForControl(el) !== t) { ctl.mod = null; return null; }
  const spec = targetsForControl(el) || {};
  const label = knobLabel(el) || "knob";
  const lane = spec.auto ? t.automation?.[spec.auto] : null;
  if (lane) return { el, label, kind: "lane", key: spec.auto, lane };
  if (spec.auto && hasMacroOn(t, spec.auto)) return { el, label, kind: "pad" };
  if (spec.lfo && canModulate(t, spec.lfo)) return { el, label, kind: "lfo", key: spec.lfo, cfg: t.lfoConfig?.[spec.lfo] || freshLfoEntry() };
  return { el, label, kind: "none", auto: !!spec.auto };
}

function toggleMod(t) {
  if (ctl.mod) { ctl.mod = null; return; }
  const el = ctl.last;
  if (!t || !el || !el.isConnected || trackForControl(el) !== t) { say("turn a knob first"); return; }
  ctl.mod = el;
  ctl.toast = "";
}

/** The panels and the undo stack hear of a mod edit once the turning stops. */
function modSettle(t, label) {
  clearTimeout(ctl.modTimer);
  ctl.modTimer = setTimeout(() => {
    try {
      if (t._modPanelEl) renderModPanel(t, t._modPanelEl);
      if (t._autPanelEl && t._autModal) renderAutomationPanel(t, t._autPanelEl);
    } catch (err) { console.warn("fm1 mod", err); }
    markExternalEdit(label);
  }, 300);
}

function modTurn(t, m, enc, delta, fine) {
  const up = delta > 0;
  if (m.kind === "lane") {
    if (enc === 1) m.lane.enabled = up;
    else if (enc === 2 && !up) { delete t.automation[m.key]; say("lane removed"); }
    else return;
    refreshParamIndicators(t);
    modSettle(t, "fm-1 lane");
    return;
  }
  if (m.kind !== "lfo") return;
  if (!t.lfoConfig) t.lfoConfig = {};
  const cfg = t.lfoConfig[m.key] || (t.lfoConfig[m.key] = freshLfoEntry());
  const s = Math.sign(delta);
  switch (enc) {
    case 1: {
      // ALGORITHM is the shape, and off is the stop before the first shape:
      // SELECT is the pager here as everywhere, so there is no switch.
      if (!cfg.enabled) { if (!up) return; cfg.enabled = true; break; }
      const at = Math.max(0, MOD_SHAPES.findIndex(([v]) => v === cfg.type));
      if (at === 0 && s < 0) { cfg.enabled = false; break; }
      const to = clamp(at + s, 0, MOD_SHAPES.length - 1);
      if (to === at) return;
      cfg.type = MOD_SHAPES[to][0];
      // The ring's fields are written once the shape is picked, as the row does.
      if (cfg.type === "euclid") {
        const e = lfoEuclid(cfg);
        cfg.epulses = e.pulses; cfg.esteps = e.steps; cfg.erotate = e.rotate; cfg.edecay = e.decay;
      }
      break;
    }
    case 2: cfg.depth = Math.round(clamp((Number(cfg.depth) || 0) + delta * (fine ? 0.0025 : 0.01), 0, 1) * 10000) / 10000; break;
    case 3:
      if (cfg.sync) cfg.div = LFO_DIVS[clamp(lfoDivIndex(cfg.div) + s, 0, LFO_DIVS.length - 1)].div;
      else cfg.rate = sliderToRate(clamp(rateToSlider(cfg.rate) + delta * (fine ? 0.0025 : 0.01), 0, 1));
      break;
    case 4: cfg.phase = clamp(Math.round(lfoPhase(cfg) * 360) + delta * (fine ? 1 : 5), 0, 360) / 360; break;
    case 5: {
      const at = lfoTiming(cfg), to = clamp(at + s, 0, LFO_TIMING.length - 1);
      if (to === at) return;
      cfg.sync = LFO_TIMING[to][1];
      if (LFO_TIMING[to][2]) cfg.retrig = true; else delete cfg.retrig;
      break;
    }
    case 6: if (lfoBipolar(cfg) === up) return; cfg.bipolar = up; break;
    default: return;
  }
  syncLFO(t, m.key);
  refreshParamIndicators(t);
  modSettle(t, "fm-1 mod");
}

/** The MOD page as the screen draws it: seven [name, value, unit] cells and a foot. */
function modCells(m) {
  const cells = MOD_NAMES.map(() => ["", "", null]);
  if (m.kind === "lane") {
    cells[1] = ["LANE", m.lane.enabled ? "ON" : "OFF", null];
    cells[2] = ["REMOVE", "< TURN", null];
    return { cells, foot: `AUT: ${m.label}` };
  }
  if (m.kind === "pad") { cells[1] = ["PAD", "OWNS IT", null]; return { cells, foot: `MOD: ${m.label}` }; }
  if (m.kind === "none") {
    cells[1] = ["LFO", "NONE", null];
    return { cells, foot: m.auto ? "REC + TURN: AUTOMATE" : `MOD: ${m.label}` };
  }
  const cfg = m.cfg;
  const shape = MOD_SHAPES.find(([v]) => v === cfg.type)?.[1] || String(cfg.type || "");
  return {
    cells: [
      ["", "", null],
      ["LFO", cfg.enabled ? shape : "OFF", null],
      ["AMOUNT", (Number(cfg.depth) || 0).toFixed(2), Number(cfg.depth) || 0],
      [cfg.sync ? "LENGTH" : "RATE", String(lfoRateLabel(cfg)).split("·")[0].trim(),
        cfg.sync ? lfoDivIndex(cfg.div) / (LFO_DIVS.length - 1) : rateToSlider(cfg.rate)],
      ["PHASE", `${Math.round(lfoPhase(cfg) * 360)}`, lfoPhase(cfg)],
      ["TIMING", LFO_TIMING[lfoTiming(cfg)][0], null],
      ["POLAR", lfoBipolar(cfg) ? "+/-" : "+", null],
    ],
    foot: `MOD: ${m.label}`,
  };
}

/** What is on a knob, for its name on the screen: "^" an lfo, "*" a lane. */
function knobMark(t, el) {
  if (el.virt || isAct(el)) return "";
  const spec = targetsForControl(el);
  if (!spec || !t) return "";
  if (hasMod(t, spec.lfo)) return P.drawsSteps(ctl.fw) ? "~" : "^";   // 0.6's faces end at _, and draw ~ as ?
  if (spec.auto && t.automation?.[spec.auto]?.enabled) return "*";
  return "";
}

// ---- a button held: what it reaches, as a list on the white keys -------------
// The rule on every page button: a tap goes there (or switches it), a hold
// shows everything it reaches, numbered, and a white key goes straight to one.

/** How long before a hold is a hold: a tap shows no list. */
const HOLD_MS = 220;
const LIST_BTNS = ["FX", "ENV", "EDIT", "HOME", "ARP", "LFO", "SAVE", "PLAY"];
/** The lists that do something rather than go somewhere: one pick a hold, by key or by turning a knob and letting go. */
const MENU_BTNS = ["FX", "SAVE", "EDIT", "PLAY"];

const holding = (name) => ctl.hold?.name === name;
/** PLAY down, and not for long enough to be a hold: a key or a knob meanwhile is played, not the menu's. */
const tappingPlay = () => holding("PLAY") && !ctl.hold.used && performance.now() - ctl.hold.at <= HOLD_MS;
const pressPlay = () => document.getElementById("play")?.click();
/** The held button's list is on the screen. */
const listOpen = () => !!ctl.hold && !ctl.hold.used && LIST_BTNS.includes(ctl.hold.name) && performance.now() - ctl.hold.at > HOLD_MS;

const pageTitle = (pg) => (pg.title || "").toUpperCase();

/** A colour of firmware 0.5's, or what an older one shows in its place. */
const tint = (colour, old = P.COL.HI) => (P.hasColours(ctl.fw) ? colour : old);

/**
 * What a colour means, and it means one thing: the button a thing belongs to.
 * The pages, the menus, the knobs on them and SEL's legend all wear it. Red is
 * recording, and what cannot be had back.
 */
const FAMILY = { HOME: P.COL.CYAN, ENV: P.COL.ORANGE, FX: P.COL.GREEN, EDIT: P.COL.PINK, SEQ: P.COL.PINK, ARP: P.COL.PURPLE, LFO: P.COL.BLUE, GLO: P.COL.YELLOW };
function pageFamily(pg) {
  if (pg.step || pg.title === "PATTERN") return "SEQ";
  if (pg.row || pg.add === "fx") return "FX";
  if (pg.arp) return "ARP";
  if (/^(FILTER|EQ)/.test(pg.title)) return "ENV";
  if (/^(DICE|EUCLID|CHANCE|WEAVE)/.test(pg.title)) return "EDIT";
  if (/^(MIX|ROUTE|CUE|ADD TRACK|COMP)/.test(pg.title)) return "GLO";
  return "HOME";
}
const pageColour = (pg) => FAMILY[pageFamily(pg)];

/** Go to knob page i, out of whatever else was open. */
function goPage(i) { ctl.mod = null; ctl.arp = false; ctl.genre = null; ctl.knobPage = i; }

/**
 * FX held: one menu of the effects to edit and to add. The ones on the track
 * in chain order, each opening its first page, then every other stage ("+"),
 * which puts it on and opens it. A second copy of one is the ADD FX page's.
 */
function fxMenu(t) {
  if (!t) return [];
  const pages = knobPages(t), rows = fxRows(t), open = !ctl.mod && !ctl.arp ? knobPage(t).row : null;
  const on = rows.map(row => ({ row, i: pages.findIndex(pg => pg.row === row) })).filter(({ i }) => i >= 0)
    .map(({ row, i }) => ({ id: `edit:${row.dataset.fxId || row.dataset.fx}`, text: rowTitle(row), colour: tint(P.COL.GREEN, P.COL.WHITE), on: row === open, go: () => goPage(i) }));
  const have = new Set(rows.map(row => row.dataset.fx));
  return [...on, ...ADD_STAGES.filter(s => !have.has(s))
    .map(s => ({ id: `add:${s}`, text: `+${FX_PICK_LABELS[s] || s}`, colour: tint(P.COL.SOFT), add: true, on: false, go: () => addStage(t, s) }))];
}

/** How long NEW waits for its second press over a song that is not saved. */
const SURE_MS = 10000;
/** NEW would lose something: changes not saved, or a song the compose panel wrote that nobody has kept. */
const atRisk = () => hasUnsavedWork() || composing()?.phase === "review";
const sureOpen = () => performance.now() < (ctl.sureUntil || 0);

// ---- GENRE SONG: the compose panel's genre picker ----------------------------
// The panel is the shell's (app/ComposeChat.tsx), which hands over its genres
// and its buttons (`setFm1Composer`): a build from here is the same turn, and
// what it writes waits for the same audition / keep / discard.

/** @type {null | {families: {id: string, name: string}[], genres: {id: string, name: string, family: string}[], state: () => any, build: (id: string) => void, send: (text: string) => void}} */
let composer = null;
export function setFm1Composer(c) { composer = c; if (!c && !ctl.genre?.songs) ctl.genre = null; }

const composing = () => (hasLists() ? composer?.state() : null) || null;
const familyList = (fam) => composer.genres.filter(g => g.family === composer.families[fam]?.id);
/** "trance & hard" is TRANCE: the line has twenty letters. */
const familyName = (f) => f.name.split(" & ")[0].toUpperCase();
const since = (at) => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** What the menu picks from: one family's genres, the account's saved prompts, or its songs. */
const genreList = (g) => (g.songs ? g.songs : g.flat ? (composing()?.prompts || []).map(s => ({ id: s, name: s.replace(/\s+/g, " ") })) : familyList(g.fam));

function openGenres(prompts = false) {
  const why = composing()?.why;
  if (why) { say(why); return; }
  if (prompts && !composing().prompts?.length) { say("SAVE ONE IN COMPOSE"); return; }
  dropSteps();
  setThrows(false);
  goPage(ctl.knobPage);
  ctl.genre = { flat: prompts, fam: ctl.lastFamily || 0, at: -1, page: 0, picking: !prompts, turnedAt: 0, pressedAt: 0 };
}

function goFamily(i, picking) {
  ctl.lastFamily = clamp(i, 0, composer.families.length - 1);
  Object.assign(ctl.genre, { fam: ctl.lastFamily, at: -1, page: 0, picking, turnedAt: picking ? performance.now() : 0 });
}

/** A white key on the menu: a family, a genre, and the same genre again to build it. */
function genreKey(white) {
  const g = ctl.genre, ask = menuAsk(), now = performance.now();
  // The press that built it may have been one of several: the question is read before it is answered.
  if (ask) { if (g.askedAt && now - g.askedAt > 800) ask[white]?.run(); return; }
  if (g.picking) { if (composer.families[white]) goFamily(white, false); return; }
  const list = genreList(g);
  if (white < 0 && g.flat) return;
  // A black key is one at random, not built until a white key says so.
  const at = white < 0 ? Math.floor(Math.random() * list.length) : g.page * P.LIST_MAX + white;
  if (!list[at]) return;
  if (white >= 0 && at === g.at) {
    if (now - g.pressedAt < 200) return;        // a key that bounced
    if (g.songs) pickSong(list[at]);
    else if (g.flat) composer.send(list[at].id); else composer.build(list[at].id);
    return;
  }
  Object.assign(g, { at, page: Math.floor(at / P.LIST_MAX), pressedAt: now });
}

/** SELECT turns through the families, any other knob along the genres. */
function turnGenre(enc, delta) {
  const g = ctl.genre, d = Math.sign(delta);
  ctl.touched.at = -Infinity;                   // the bottom line is the menu's
  if (menuAsk() || !genreList(g).length) return;
  if (enc === 0 && !g.flat) {
    ctl.genreAcc = Math.sign(ctl.genreAcc || 0) === -d ? delta : (ctl.genreAcc || 0) + delta;
    const steps = Math.trunc(ctl.genreAcc / 2);
    ctl.genreAcc -= steps * 2;
    goFamily(g.fam + steps, true);
    return;
  }
  g.at = clamp(g.at + d, 0, genreList(g).length - 1);
  g.page = Math.floor(g.at / P.LIST_MAX);
  g.picking = false;
  g.pressedAt = 0;
}

const genrePages = () => Math.ceil(genreList(ctl.genre).length / P.LIST_MAX);

/** What the menu shows: a question the build has to ask first, the families, or one family's genres. */
function genreScreen() {
  const g = ctl.genre, ask = menuAsk(), kind = P.LIST.KEYS, colour = P.COL.CYAN, soft = tint(P.COL.SOFT);
  if (ask) return { kind, colour: P.COL.RED, title: "SONG IS NOT SAVED", cursor: null, foot: "PRESS A KEY", items: ask.map(a => ({ text: a.text, colour: tint(P.COL.CYAN) })) };
  if (g.picking) return { kind, colour, title: "PICK A GENRE", cursor: g.fam, foot: "KEY, OR TURN SELECT", items: composer.families.map(f => ({ text: familyName(f), colour: tint(P.COL.CYAN) })) };
  const list = genreList(g), n = genrePages(), from = g.page * P.LIST_MAX, on = list[g.at];
  return { kind, colour, title: on ? on.name.toUpperCase() : `${g.songs ? "LOAD SONG" : g.flat ? "MY PROMPTS" : `GENRE ${familyName(composer.families[g.fam])}`}${n > 1 ? ` ${g.page + 1}/${n}` : ""}`,
    cursor: on ? g.at - from : null, items: list.slice(from, from + P.LIST_MAX).map(x => ({ text: x.name.toUpperCase(), colour: x.open ? tint(P.COL.CYAN, P.COL.WHITE) : soft })),
    foot: !list.length ? "LOADING THE LIST" : on ? (g.songs ? "KEY AGAIN: LOAD IT" : g.flat ? "KEY AGAIN: SEND IT" : "KEY AGAIN: BUILD IT") : g.flat && n < 2 ? "PRESS A KEY OR TURN" : n > 1 ? "PICK ONE. OCT: MORE" : "BLACK KEY: SURPRISE" };
}

/** Once a paint: the menu settles on the family SELECT stopped at, and a turn that began or ended says so. */
function watchComposer() {
  const c = composing(), g = ctl.genre, was = ctl.composePhase;
  if (g?.turnedAt && performance.now() - g.turnedAt > PAGER_MS) { g.turnedAt = 0; g.picking = false; }
  if (g) g.askedAt = menuAsk() ? g.askedAt || performance.now() : 0;
  ctl.composePhase = c?.phase ?? null;
  if (!c || was === c.phase) return;
  if (c.phase === "busy") { if (!ctl.genre?.songs) ctl.genre = null; say("writing it"); }
  else if (was === "busy") {
    say(c.phase === "review" ? "song ready" : c.failed ? "no song: see studio" : "compose: answered");
    ctl.toastUntil += 3000;
  }
}

// ---- LOAD SONG: the account's songs ------------------------------------------
// The songs panel is the shell's too (app/SongsMenu.tsx): it hands over its
// list and its own way of opening one (`setFm1Songs`).

/** @type {null | {list: () => {id: string, title: string, open: boolean}[], refresh: () => Promise<{error?: string}>, open: (id: string) => Promise<{error?: string}>}} */
let songsPanel = null;
export function setFm1Songs(c) { songsPanel = c; if (!c && ctl.genre?.songs) ctl.genre = null; }

/** The question over the menu: the compose panel's, or LOAD SONG's own. */
const menuAsk = () => (ctl.genre?.songs ? ctl.genre.ask : composing()?.ask) || null;

const songList = () => songsPanel.list().map(s => ({ id: s.id, name: (s.title || "untitled").replace(/\s+/g, " "), open: s.open }));

function openSongs() {
  if (!songsPanel) { say("SIGN IN TO LOAD"); return; }
  dropSteps();
  setThrows(false);
  goPage(ctl.knobPage);
  const g = ctl.genre = { flat: true, songs: songList(), ask: null, fam: 0, at: -1, page: 0, picking: false, turnedAt: 0, pressedAt: 0 };
  // The list as it is now, unless one is picked by then: it must not change under a second press.
  songsPanel.refresh().catch(() => ({ error: "offline" })).then(({ error }) => {
    if (ctl.genre !== g || g.at >= 0 || !songsPanel) return;
    g.songs = songList();
    g.page = clamp(g.page, 0, Math.max(0, genrePages() - 1));
    if (!g.songs.length) { ctl.genre = null; say(error ? "CANNOT GET SONGS" : "no saved songs"); }
  });
}

/** A song picked twice: opened, or over work that is not saved a question first. */
function pickSong(song) {
  if (!atRisk()) { loadSong(song); return; }
  const wrote = composing()?.phase === "review";     // what compose wrote is kept or not in SAVE's menu, not by a save
  ctl.genre.ask = [
    ...(wrote ? [] : [{ text: "SAVE + LOAD", run: () => saveThenLoad(song) }]),
    { text: "JUST LOAD", run: () => loadSong(song) },
    { text: "CANCEL", run: () => { ctl.genre.ask = null; } },
  ];
}

async function loadSong(song) {
  ctl.genre = null;
  say("loading");
  ctl.toastUntil += 20000;
  const res = await songsPanel?.open(song.id);
  if (!res || res.error) { say("did not load"); return; }
  dropSteps();
  ctl.busId = null;
  ctl.page = 0;
  goPage(0);
  say(song.name);
}

/** As SAVE + NEW: only once it is saved, and not over what was edited meanwhile. */
async function saveThenLoad(song) {
  ctl.genre = null;
  if (!await saveSong()) return;                // it did not save, and the screen says so
  if (hasUnsavedWork()) { say("EDITED: STILL HERE"); return; }
  await loadSong(song);
}

/** What SAVE's menu holds for the compose panel: its genres, the turn being written, or what to do with what it wrote. */
function composeItems() {
  const c = composing();
  if (!c) return [];
  if (c.phase === "busy") return [{ id: "genre", text: `WRITING ${since(c.startedAt)}`, colour: tint(P.COL.GRAY), foot: "WRITING YOUR SONG", go: () => "stay" }];
  if (c.phase !== "review") return [{ id: "genre", text: "GENRE SONG", colour: tint(c.why ? P.COL.GRAY : P.COL.PURPLE), foot: c.why || "LET GO: GENRES", go: () => openGenres() },
    { id: "prompts", text: "MY PROMPTS", colour: tint(c.why ? P.COL.GRAY : P.COL.PURPLE), foot: c.why || "LET GO: PROMPTS", go: () => openGenres(true) }];
  const sure = performance.now() < (ctl.dropUntil || 0);
  return c.actions.map(a => {
    const drop = a.id === "discard";
    return { id: a.id, text: drop && sure ? "SURE? DISCARD" : a.text, colour: tint(drop ? P.COL.RED : P.COL.PURPLE), foot: `LET GO: ${drop ? "DISCARD IT" : a.text}`.slice(0, P.TEXT_MAX), go: () => {
      if (drop && !sure) { ctl.dropUntil = performance.now() + SURE_MS; say("AGAIN TO DISCARD"); return "stay"; }
      ctl.dropUntil = 0;
      a.run();
      if (a.id === "keep" || a.id === "keepnew") { say("kept"); sayKept(); }
      else say(a.said);
    } };
  });
}

/** Keeping saves too, when there is a song to save into: say how that went. */
function sayKept() {
  const t0 = performance.now();
  const look = () => {
    const note = composing()?.note || "";
    if ((!note || note === "saving\u2026") && performance.now() - t0 < 30000) { setTimeout(look, 200); return; }
    if (/not saved/.test(note)) say("kept, not saved");
    else if (/saved as/.test(note)) say("kept and saved");
    else if (/press save/.test(note)) say("kept: now tap save");
  };
  setTimeout(look, 300);
}

/** SAVE held: save, save and start a new song, start one without saving, or load one; then the compose panel's. */
function saveMenu() {
  const risk = atRisk(), sure = sureOpen() && risk;
  return [
    { id: "save", text: "SAVE", colour: tint(P.COL.CYAN), foot: "LET GO: SAVE", go: () => { saveSong(); } },
    { id: "savenew", text: "SAVE + NEW", colour: tint(P.COL.CYAN), foot: "LET GO: SAVE + NEW", go: () => { saveThenNew(); } },
    { id: "new", text: sure ? "SURE? NEW" : "NEW SONG", colour: tint(risk ? P.COL.RED : P.COL.CYAN, sure ? P.COL.WHITE : P.COL.HI), foot: "LET GO: NEW SONG", go: () => startNew() },
    { id: "load", text: "LOAD SONG", colour: tint(songsPanel ? P.COL.CYAN : P.COL.GRAY), foot: songsPanel ? "LET GO: YOUR SONGS" : "SIGN IN TO LOAD", go: () => openSongs() },
    ...composeItems(),
  ];
}

/** Blank the studio as its `new` does. Over work that is not saved it has to be picked twice: "stay" is the first. */
function startNew() {
  if (atRisk() && !sureOpen()) {
    ctl.sureUntil = performance.now() + SURE_MS;
    say(NOT_SAVED);
    return "stay";
  }
  blankSong();
  say("new song");
}
const NOT_SAVED = "NOT SAVED: AGAIN=YES";

function blankSong() {
  ctl.sureUntil = 0;
  dropSteps();
  ctl.busId = null;
  newSet();
  goPage(0);
}

/** Save, and only once it is saved start a new song. A song edited while it was being saved stays. */
async function saveThenNew() {
  if (composing()?.phase === "review") { say("KEEP IT OR DISCARD"); return; }   // the new song nobody has answered yet would go
  const first = document.querySelector("[data-sq-save]")?.getAttribute("data-sq-save") !== "version";
  const said = hasUnsavedChanges() || (first && sessionHasNotes()) ? await saveSong() : "new song";
  if (!said) return;                            // it did not save, and the screen says so
  if (hasUnsavedWork()) { say("EDITED: STILL HERE"); return; }
  blankSong();
  say(said);                                    // the name it was saved under
}

/**
 * EDIT held: the generators' pages, then what can be done to the pattern the
 * track is on. Those keep the menu up ("stay"), so a key pressed again does it
 * again; each press is its own undo step.
 */
function editMenu(t) {
  const pages = knobPages(t).map((pg, i) => ({ pg, i })).filter(({ pg }) => JUMPS.EDIT.includes(pg.title))
    .map(({ pg, i }) => ({ id: `page:${pg.title}`, text: pageTitle(pg), colour: tint(P.COL.PINK, P.COL.WHITE), on: !ctl.mod && !ctl.arp && knobPage(t).at === i, go: () => goPage(i) }));
  if (!t || isBus(t)) return pages;
  const tool = (colour) => (text, run) => ({ id: text, text, colour: tint(colour), add: true, on: false, go: () => { run(); return "stay"; } });
  const longer = tool(P.COL.CYAN), pitched = tool(P.COL.PURPLE), moved = tool(P.COL.YELLOW);   // told apart by what they change
  const times = (n) => () => {
    const slot = trackSlot(t), len = t.patterns[slot].steps.length;
    if (len >= MAX_LEN) { say(`${MAX_LEN} steps: the most`); return; }
    flushHistory();
    extendPatternByDuplicate(t, slot, len * n);
    markExternalEdit(`fm-1 pattern x${n}`);
    say(`${t.patterns[slot].steps.length} steps`);
  };
  const pitch = (semis, said) => () => {
    const n = transposePatternEdit(t, semis);
    say(n > 0 ? said : n < 0 ? (semis > 0 ? "no room above" : "no room below") : "no notes to move");
  };
  const move = (by, said) => () => { shiftPatternEdit(t, by); say(said); };
  return [...pages,
    longer("PATTERN X2", times(2)), longer("PATTERN X4", times(4)),
    pitched("OCTAVE UP", pitch(12, "up an octave")), pitched("OCTAVE DOWN", pitch(-12, "down an octave")),
    pitched("SEMITONE UP", pitch(1, "up a semitone")), pitched("SEMITONE DOWN", pitch(-1, "down a semitone")),
    moved("STEP LATER", move(1, "a step later")), moved("STEP EARLIER", move(-1, "a step earlier")),
  ];
}
const MAX_LEN = 128;

/**
 * PLAY held: how patterns follow one another, and when a picked one comes in.
 * The pattern bar's two buttons, as they are there: the arrangement is its own
 * view's, and picking either of these leaves it.
 */
function playMenu() {
  const one = (id, text, on, run) => ({ id, text, on, add: true, colour: on ? tint(P.COL.GREEN, P.COL.WHITE) : tint(P.COL.SOFT, P.COL.GRAY), go: () => {
    if (!on) { flushHistory(); run(); markExternalEdit(`fm-1 ${text.toLowerCase()}`); }
    say(text);
    return "stay";
  } });
  const waits = state.patternSwitchMode === "finish", flip = () => document.getElementById("pattern-switch")?.click();
  return [
    one("loop", "LOOP PATTERN", state.patternMode === "repeat", () => setPatternMode("repeat")),
    one("chain", "CHAIN PATTERNS", state.patternMode === "chain", () => setPatternMode("chain")),
    one("now", "SWITCH: NOW", !waits, flip),
    one("wait", "SWITCH: WAIT", waits, flip),
  ];
}

const menuItems = (t, name) => (name === "PLAY" ? playMenu() : name === "SAVE" ? saveMenu() : name === "EDIT" ? editMenu(t) : fxMenu(t));

/** All a paged list (HOME's, FX's) holds, or null for a button whose list is one page. */
const longList = (t, name) => (name === "HOME" ? knobPages(t) : name === "FX" ? fxMenu(t) : null);
const lastListPage = (t, name) => Math.max(0, Math.floor(((longList(t, name)?.length || 1) - 1) / P.LIST_MAX));

/** A knob turned with a menu's button held: along the menu, to be let go on. Back past the first is none of them. */
function turnMenu(t, d) {
  const h = ctl.hold, all = menuItems(t, h.name);
  let at = all.findIndex(it => it.id === h.pick);
  if (at < 0 && !h.turned) at = all.findIndex(it => it.on);
  h.turned = true;
  at = clamp(at + d, -1, all.length - 1);
  h.pick = all[at]?.id ?? null;
  h.page = Math.floor(Math.max(0, at) / P.LIST_MAX);
  h.at = -Infinity;                             // it is a hold from here on
  ctl.touched.at = -Infinity;                   // the bottom line is the menu's: what letting go does
  ctl.toastUntil = 0;
}

/**
 * What a button reaches, in key order: {text, go, on}. Sixteen at most, the
 * white keys; HOME (every page) and FX are paged with OCT- and OCT+.
 */
function holdItems(t, name) {
  const pagesOf = (want) => knobPages(t).map((pg, i) => ({ pg, i })).filter(({ pg }) => want(pg))
    .map(({ pg, i }) => ({ text: pageTitle(pg), colour: tint(pageColour(pg)), on: !ctl.mod && !ctl.arp && knobPage(t).at === i, go: () => goPage(i) }));
  switch (name) {
    case "SAVE": return saveMenu();
    case "PLAY": return playMenu();
    case "FX": {
      const at = P.LIST_MAX * Math.min(ctl.hold?.page || 0, lastListPage(t, "FX"));
      return fxMenu(t).slice(at, at + P.LIST_MAX);
    }
    case "ENV": return pagesOf((pg) => /^(FILTER|EQ)/.test(pg.title));
    case "EDIT": return editMenu(t);
    case "HOME": {
      const all = pagesOf(() => true), at = P.LIST_MAX * Math.min(ctl.hold?.page || 0, lastListPage(t, "HOME"));
      return all.slice(at, at + P.LIST_MAX);
    }
    case "ARP": return [["arp", "ARP"], ["chord", "CHORD"], ["chords", "SONG CHORDS"], ["scale", "SCALE"]]
      .map(([v, text]) => ({ text, colour: tint(P.COL.PURPLE), on: ctl.arp === v, go: () => { ctl.mod = null; goArp(v); } }));
    case "LFO": return Object.entries(t?.lfoConfig || {}).filter(([, c]) => c?.enabled)
      .map(([key]) => ({ key, el: controlForKey(t, autoForLfo(key)) })).filter(({ el }) => el).slice(0, P.LIST_MAX)
      .map(({ key, el }) => ({ text: SPELLED[autoLabel(autoForLfo(key))] || autoLabel(autoForLfo(key)) || knobLabel(el), colour: tint(P.COL.BLUE), on: ctl.mod === el, go: () => { ctl.arp = false; ctl.last = el; ctl.mod = el; } }));
    default: return [];
  }
}

/** Open one of ARP's pages. The song's chords have the white keys while theirs is open. */
function goArp(page) {
  ctl.genre = null;
  ctl.arp = page;
  if (page !== "chords") return;
  ctl.chordCut = false;
  dropSteps();
  setThrows(false);
}

/** What a button does on a tap, when it is let go unspent. */
function tapButton(t, name) {
  if (name === "PLAY") { pressPlay(); return; }
  if (name !== "SAVE") ctl.genre = null;        // any page's button is the way out of the genres
  switch (name) {
    case "SAVE": saveSong(); break;
    case "LFO": ctl.arp = false; toggleMod(t); break;
    case "FX": jumpPage(t, IS_FX); break;      // the effects: each stage's pages, then ADD FX
    case "ENV": case "EDIT": jumpPage(t, JUMPS[name]); break;
    case "HOME": goPage(0); break;
    case "GLO": ctl.mod = null; ctl.arp = ctl.arp === "scale" ? false : "scale"; break;
    case "ARP":
      ctl.mod = null;
      goArp(ctl.arp === "arp" ? "chord" : ctl.arp === "chord" ? "chords" : ctl.arp === "chords" ? false : "arp");
      break;
    case "SEQ": setMode(ctl.throws || ctl.mode !== "steps" ? "steps" : "keys"); break;
  }
}

/** What the keys are: "keys", "steps" or "throws" ("chords" while the SONG CHORDS page is open). */
function setMode(mode) {
  dropSteps();
  ctl.genre = null;
  if (ctl.arp === "chords") ctl.arp = false;   // the keys are no longer chords
  setThrows(mode === "throws");
  if (mode !== "throws") ctl.mode = mode;
  say(mode === "steps" ? "steps" : mode === "throws" ? "throws" : "keys");
}

/** What the keys are right now: SEQ held makes them the other of keys and steps. */
function keyMode() {
  if (ctl.throws && !holding("SEQ")) return "throws";
  if (holding("SEQ") && performance.now() - ctl.hold.at > HOLD_MS) return ctl.hold.temp;
  if (ctl.genre) return "genre";
  if (ctl.arp === "chords" && !ctl.mod) return "chords";
  return ctl.mode;
}

// ---- GLO held: the mixer; SEQ held: the pattern -------------------------------

/** GLO held: the track's level, pan and first two sends. A black key mutes its track. */
function mixPage(t) {
  const sends = t ? [...(trackControl(t, ".sq-track__volrow")?.querySelectorAll(".p-send") || [])].filter(el => !el.hidden && !el.closest("[hidden]")) : [];
  const vol = t ? trackControl(t, ".p-vol") : null, pan = panOf(t);
  if (vol) CELL_NAMES.set(vol, "level");
  if (pan) CELL_NAMES.set(pan, "pan");
  const els = onEncoders([vol, pan, sends[0] || null, sends[1] || null]);
  els[2] = trackCell;
  return { title: "MIX", els, at: 0, count: 1, held: true };
}

function muteTrack(i) {
  const t = tracks()[i];
  if (!t) return;
  flushHistory();
  clickOn(t, ".sq-track__mute");
  markExternalEdit("fm-1 mute");
  say(`${t.name || `track ${i + 1}`} ${t.muted ? "muted" : "on"}`);
}

/** SEQ held: the pattern's length, where it starts, a copy of it, the song's swing. */
const patternCells = {
  length: {
    virt: true, name: "length",
    unit: () => trackLen(activeTrack()) / P.STEPS_MAX,
    text: () => `${trackLen(activeTrack())} steps`,
    turn: (delta) => {
      const t = activeTrack();
      if (!t || isBus(t)) return;
      const to = clamp(trackLen(t) + Math.sign(delta), 1, 128);
      if (to === trackLen(t)) return;
      flushHistory();
      resizePattern(t, trackSlot(t), to);
      markExternalEdit("fm-1 pattern length");
    },
  },
  shift: {
    virt: true, name: "shift",
    unit: () => null, text: () => "< >",
    turn: (delta) => shiftPatternEdit(activeTrack(), Math.sign(delta)),
  },
  copy: {
    virt: true, name: "copy",
    unit: () => null,
    text: () => { const i = nextEmptyPattern(); return i < 0 ? "full" : `> P${i + 1}`; },
    turn: (delta) => { if (delta > 0 && !ctl.hold?.copied) { if (ctl.hold) ctl.hold.copied = true; copyToNextEmpty(); } },
  },
};

/** The first empty pattern after the one playing (-1: none). */
function nextEmptyPattern() {
  for (let i = state.activePattern + 1; i < PATTERN_COUNT; i++) if (!isPatternNonEmpty(i)) return i;
  return -1;
}

/** Every track's pattern onto the next empty slot, and go there: the next section starts from this one. */
function copyToNextEmpty() {
  const from = state.activePattern, to = nextEmptyPattern();
  if (to < 0) { say("no empty pattern"); return; }
  flushHistory();
  copyPattern(from, to);
  markExternalEdit(`fm-1 copy pattern ${from + 1} to ${to + 1}`);
  requestPatternSwitch(to);
  say(`copied to P${to + 1}`);
}

function patternPage(t) {
  const swing = document.getElementById("swing");
  const els = onEncoders([patternCells.length, patternCells.shift, patternCells.copy, swing]);
  els[2] = trackCell;
  return { title: "PATTERN", els, at: 0, count: 1, held: true };
}

// ---- a step held: its own values, or a knob locked to it ----------------------

/** A tap that is over before this never stretches a note to the next key pressed. */
const STRETCH_MS = 250;

/** A step held this long shows its own values: a tap, or a slow press writing notes, does not. */
const STEP_SHOW_MS = 500;
/** The held step's page is on the screen: held long enough, or already turned, stretched or locked. */
const stepsShown = () => !!ctl.steps.size && (ctl.stepLock
  || [...ctl.steps.values()].some(s => s.used || performance.now() - s.at > STEP_SHOW_MS));

/** The steps held, oldest first. */
const heldSteps = () => [...ctl.steps.values()];
/** The step the knobs are on: the first one held. */
const heldStep = () => ctl.steps.values().next().value || null;
function dropSteps() { ctl.steps.clear(); ctl.stepUndo = null; }

/** Every held step is spent: letting go of it is not a tap. */
function spendSteps() { for (const s of ctl.steps.values()) s.used = true; }

/** The anchors of the held steps, a note put on each that has none. */
function heldAnchors(t) {
  const out = [];
  for (const s of ctl.steps.values()) {
    let a = anchorCovering(t, s.idx);
    if (a < 0) { startNote(t, s.idx); a = s.idx; }
    if (!out.includes(a)) out.push(a);
  }
  return out;
}

/** One edit of the held steps: undo takes back a whole hold of the same knob at once. */
function editSteps(t, name, fn) {
  if (liveGeneratorOf(t)) { say("generator: locked"); return; }
  if (ctl.stepUndo !== name) { flushHistory(); ctl.stepUndo = name; }
  spendSteps();
  fn();
  try { renderStepGrid(t); } catch {}
  markExternalEdit(`fm-1 step ${name}`);
}

const stepCell = (name, read, unit, text, write) => ({
  virt: true, name,
  at: () => { const t = activeTrack(), s = heldStep(); return t && s ? { t, a: anchorCovering(t, s.idx) } : { t: null, a: -1 }; },
  unit() { const { t, a } = this.at(); return a < 0 ? null : unit(read(t, a), t, a); },
  text() { const { t, a } = this.at(); return a < 0 ? "-" : text(read(t, a), t, a); },
  turn(delta, fine) {
    const t = activeTrack();
    if (t) editSteps(t, name, () => { for (const a of heldAnchors(t)) write(t, a, delta, fine, read(t, a)); });
  },
});

const isStacked = (t, a) => !!t.chords?.[a] || !!t.extraNotes?.[a]?.length;
const STEP_CELLS = {
  vel: stepCell("velocity", (t, a) => t.velocities[a] ?? 0.5, v => v, v => `${Math.round(v * 100)}%`,
    (t, a, d, fine, v) => { t.velocities[a] = Math.round(clamp(v + d / (fine ? 400 : 50), 0, 1) * 1000) / 1000; }),
  len: stepCell("length", (t, a) => t.lengths[a] || 1, (v, t) => v / trackLen(t), v => `${v} step${v === 1 ? "" : "s"}`,
    (t, a, d, _f, v) => extendNote(t, a, a + clamp(v + Math.sign(d), 1, maxLengthAt(t, a)) - 1)),
  prob: stepCell("chance", (t, a) => normalizeProb(t.probs?.[a]), v => v, v => `${Math.round(v * 100)}%`,
    (t, a, d, fine, v) => { t.probs[a] = clamp(Math.round((v + Math.sign(d) * (fine ? 0.01 : 0.05)) * 100) / 100, 0, 1); }),
  pitch: stepCell("pitch", (t, a) => t.notes[a] ?? engineByKey(t.engineKey)?.defaultNote ?? 60, v => (v - 24) / 71, v => noteName(Math.round(v)),
    (t, a, d, _f, v) => {
      const iv = scaleIntervals(), s = Math.sign(d);
      const to = iv ? scaleIndexToMidi((midiToScaleIndex(v, state.scale.root | 0, iv) ?? 0) + s, state.scale.root | 0, iv) : v + s;
      const by = clamp(to, 24, 95) - v;
      t.notes[a] = v + by;
      if (t.extraNotes?.[a]?.length) t.extraNotes[a] = t.extraNotes[a].map(n => n + by);
    }),
  cond: stepCell("when", (t, a) => t.conds?.[a] || "", v => Math.max(0, TRIG_CONDS.indexOf(v)) / (TRIG_CONDS.length - 1), v => (v ? trigCondLabel(v) : "always"),
    (t, a, d, _f, v) => { t.conds[a] = TRIG_CONDS[clamp(Math.max(0, TRIG_CONDS.indexOf(v)) + Math.sign(d), 0, TRIG_CONDS.length - 1)]; }),
  nudge: stepCell("nudge", (t, a) => t.offsets?.[a] ?? 0, v => v + 0.5, v => (v ? `${v > 0 ? "+" : ""}${Math.round(v * 100)}%` : "on grid"),
    (t, a, d, _f, v) => { t.offsets[a] = clamp(Math.round((v + Math.sign(d) * 0.02) * 100) / 100, -0.5, 0.5); }),
  ratchet: stepCell("ratchet", (t, a) => t.ratchets?.[a] || 1, v => (v - 1) / 7, v => `x${v}`,
    (t, a, d, _f, v) => { t.ratchets[a] = clamp(v + Math.sign(d), 1, 8); }),
  strum: stepCell("strum", (t, a) => t.strums?.[a] || 0, v => (v + 80) / 160, v => (v ? `${v > 0 ? "up" : "down"} ${Math.abs(v)}ms` : "off"),
    (t, a, d, _f, v) => { t.strums[a] = clamp(v + Math.sign(d) * 2, -80, 80); }),
};

/** A step held: seven things about it, one a knob, with no pages. A chord has a strum where a note has a ratchet. */
function stepPage(t) {
  const s = heldStep(), a = anchorCovering(t, s.idx), c = STEP_CELLS;
  return { title: `STEP ${s.idx + 1}`, at: 0, count: 1, step: true,
    els: [c.cond, c.nudge, a >= 0 && isStacked(t, a) ? c.strum : c.ratchet, c.vel, c.len, c.prob, c.pitch] };
}

/** The lane a knob would lock into, or why it has none. */
function lockable(t, el) {
  if (!el || el.virt || el.type !== "range") return { why: "no lock on this" };
  const key = targetsForControl(el)?.auto;
  if (!key || !canAutomate(t, key)) return { why: "no lock on this" };
  if (modOwns(t, key)) return { why: hasMacroOn(t, key) ? "a havoc pad has it" : "an lfo has it" };
  return { key };
}

/** A knob turned with a step held: that step's value in the parameter's lane. The knob itself stays. */
function lockKnob(t, el, delta, fine) {
  const { key, why } = lockable(t, el);
  if (!key) { say(why); return; }
  const base = controlUnit(el) ?? 0;
  if (ctl.stepUndo !== key) { flushHistory(); ctl.stepUndo = key; }
  const fresh = !t.automation?.[key];
  const lane = ensureAutomationLane(t, key);
  if (fresh) lane.values.fill(base);
  lane.enabled = true;
  spendSteps();
  for (const s of ctl.steps.values()) lane.values[s.idx] = clamp((lane.values[s.idx] ?? base) + delta / (fine ? 400 : 100), 0, 1);
  refreshAutIfOpen(t);
  if (fresh) refreshParamIndicators(t);
  markExternalEdit(`fm-1 lock ${knobLabel(el)}`);
}

/** What a control would read at a lane's value, without moving it. */
function textAtUnit(el, u) {
  const v = unitToControl(el, u);
  if (el._knobText) { try { return String(el._knobText(v)); } catch {} }
  return el._knob ? v.toFixed(el._knob.decimals) : String(Math.round(v * 100) / 100);
}

/** A knob put back to what its markup says it starts at (HOME held). */
function resetKnob(t, el) {
  if (!el || el.virt || el.type !== "range") { say("no default here"); return; }
  flushHistory();
  ctl.acc.delete(el);
  if (el._knob) writeKnobValue(el, Number(el.defaultValue));
  else { el.value = el.defaultValue; el.dispatchEvent(new Event("input", { bubbles: true })); }
  markExternalEdit(`fm-1 reset ${knobLabel(el)}`);
  say(`${knobLabel(el)} reset`);
}

// ---- throws: the keys as effects held (throws.js) -----------------------------
// White keys 1..8 throw the drums, 9..16 everything else, the same eight in
// the same order; a black key is the fill.

/** Whether a track is drums, for which half of the keys throws it. */
function isDrums(t) {
  if (t.isDrumKit || t.engineKey === "sampler") return true;
  const e = engineByKey(t.engineKey);
  return /^plaits:1[345]$/.test(t.engineKey || "") || e?.melodic === false;
}
const throwGroup = (group) => tracks().filter(t => !isBus(t) && isDrums(t) === (group === 0));
const stepSeconds = () => 60 / (currentBpm() || 120) / 4;

function setThrows(on) {
  if (!on) {
    if (!ctl.throws) return;
    releaseThrows();
    ctl.throws = false;
    for (const t of state.tracks) t.fxRack?.setThrows(false);
    return;
  }
  ctl.throws = true;
  const ctx = state.audioCtx;
  if (ctx) loadThrowsWorklet(ctx).catch(e => { console.warn("throws", e); say("throws: no audio"); });
}

/** Every track has its insert while the page is open, one added or rebuilt since too. */
function syncThrows() {
  if (!ctl.throws) return;
  for (const t of tracks()) if (!isBus(t)) t.fxRack?.setThrows(true, stepSeconds());
}

function throwKey(key, down) {
  const white = P.WHITE_KEYS.indexOf(key);
  if (white < 0) { if (down || ctl.throwFill === key) { ctl.throwFill = down ? key : null; setFill(down); } return; }
  const held = ctl.thrown.get(key);
  if (!down && !held) return;
  const group = white >> 3, th = THROWS[white & 7];
  if (down) { syncThrows(); ctl.thrown.set(key, { group, index: white & 7 }); } else ctl.thrown.delete(key);
  const targets = throwGroup(group);
  for (const t of targets) t.fxRack?.throwMessage({ type: "hold", kind: th.kind, grid: th.grid, on: down });
  if (!down) for (const t of targets) t.fxRack?.throwMessage({ type: "press", value: throwPressure(group) });
  if (down) say(targets.length ? `${group ? "rest" : "drums"} ${th.label.replace("stutter", "stut")}` : group ? "no other tracks" : "no drum tracks");
}

/** How hard the hardest pressed of a group's throws is. */
function throwPressure(group) {
  let u = 0;
  for (const [k, h] of ctl.thrown) if (h.group === group) u = Math.max(u, ctl.pressed.get(k) || 0);
  return u;
}

function releaseThrows() {
  for (const t of state.tracks) t.fxRack?.throwMessage({ type: "release" });
  ctl.thrown.clear();
  if (ctl.throwFill != null) { ctl.throwFill = null; setFill(false); }
}

// ---- pressure: leaning on a note turns the knob turned last up -----------------

/**
 * What pressure is on: the knob turned last if a lane could move it, else the
 * cutoff, else (the cutoff is open, as on a new track) the second slider, the
 * brightness of most instruments.
 */
function pressTarget(t) {
  const cut = trackControl(t, ".p-cutoff");
  for (const el of [ctl.last, cut && (controlUnit(cut) ?? 1) < 0.9 ? cut : null, soundKnob(t, 4), soundKnob(t, 3)]) {
    if (!el?.isConnected || trackForControl(el) !== t) continue;
    const { key } = lockable(t, el);
    if (key && !t.automation?.[key]?.enabled) return { t, key, el };
  }
  return null;
}

/** Where the song keeps what a lane's key moves ([object, field]), if it keeps it anywhere. */
function storeOf(t, key) {
  const path = key === "cutoff" || key === "reson" ? ["filter", key] : fxLanePath(key) || ["params", key];
  let o = t;
  for (const k of path.slice(0, -1)) o = o?.[k];
  const last = path[path.length - 1];
  return o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, last) ? [o, last] : null;
}

/** Play a parameter somewhere for a moment: heard, and the song's own value left as it was. */
function playParam(t, key, u) {
  const ctx = state.audioCtx;
  if (!ctx) return;
  const at = storeOf(t, key), was = at ? at[0][at[1]] : undefined;
  try { applyAutomationAtStep(t, key, u, ctx.currentTime, u, 0.03); } catch {}
  if (at) at[0][at[1]] = was;
}

function onPressure(key, unit) {
  if (unit > 0) ctl.pressed.set(key, unit); else ctl.pressed.delete(key);
  if (ctl.thrown.has(key)) {
    const g = ctl.thrown.get(key).group, value = throwPressure(g);
    for (const t of throwGroup(g)) t.fxRack?.throwMessage({ type: "press", value });
    return;
  }
  let u = 0;
  for (const k of ctl.sounding.keys()) u = Math.max(u, ctl.pressed.get(k) || 0);
  if (ctl.jackPress) u = Math.max(u, ctl.jackPress);
  bendTo(u);
}

/** The pressure now, 0..1: the knob goes from where it is towards its top (from the top, down). */
function bendTo(u) {
  const t = activeTrack();
  if (ctl.press && (u <= 0 || ctl.press.t !== t)) {
    const p = ctl.press;
    ctl.press = null;
    playParam(p.t, p.key, controlUnit(p.el) ?? 0);
  }
  if (u <= 0 || !t) return;
  const p = ctl.press || (ctl.press = pressTarget(t));
  if (!p) return;
  const base = controlUnit(p.el) ?? 0;
  p.now = base > 0.9 ? base * (1 - u) : base + (1 - base) * u;   // already up: down instead
  playParam(p.t, p.key, p.now);
}

// ---- the TRS jack: a keyboard plugged into the FM-1 ----------------------------

function onJack(m) {
  const id = `fm1jack:${m.channel}:${m.d1}`;
  if (m.kind === 0x90 && m.d2 > 0) { ctl.jack.add(id); kbdNoteDown(id, m.d1, m.d2 / 127); recorded(); }
  else if (m.kind === 0x90 || m.kind === 0x80) { ctl.jack.delete(id); kbdNoteUp(id); recorded(); if (!ctl.jack.size) { ctl.jackPress = 0; bendTo(0); } }
  else if (m.kind === 0xD0 || m.kind === 0xA0) { ctl.jackPress = (m.kind === 0xD0 ? m.d1 : m.d2) / 127; bendTo(ctl.jackPress); }
}

// ---- panel -> studio ---------------------------------------------------------

function selectTrack(i) {
  const t = tracks()[i];
  if (!t) return;
  ctl.busId = isBus(t) ? t.id : null;      // focusTrack leaves the keys where they were for a bus
  focusTrack(t);
  say(t.name || `track ${i + 1}`);
}

function stepTrack(d) {
  const list = tracks();
  if (!list.length) return;
  const at = Math.max(0, list.indexOf(activeTrack()));
  selectTrack(Math.max(0, Math.min(list.length - 1, at + d)));
}

/**
 * A step's key down. The note goes on or off when it is let go, so a step can
 * be held: the knobs are then its own (stepPage), or locked to it, and a later
 * step's key stretches its note that far.
 */
function stepDown(key, i) {
  const t = activeTrack();
  if (!t || !Array.isArray(t.steps)) return;
  const idx = page(t) * 16 + i;
  if (idx >= trackLen(t)) return;
  const first = heldStep();
  if (first && idx > first.idx && performance.now() - first.at > STRETCH_MS && !ctl.stepLock) {
    editSteps(t, "length", () => {
      let a = anchorCovering(t, first.idx);
      if (a < 0) { startNote(t, first.idx); a = first.idx; }
      extendNote(t, a, idx);
    });
    say(`${t.lengths[anchorCovering(t, first.idx)] || 1} steps long`);
    return;
  }
  ctl.steps.set(key, { idx, at: performance.now(), used: false });
}

function stepUp(key) {
  const s = ctl.steps.get(key);
  ctl.steps.delete(key);
  if (!ctl.steps.size) ctl.stepUndo = null;
  if (!s.used) toggleStep(s.idx);
}

/** A note on step `idx`, or the one there taken away. */
function toggleStep(idx) {
  const t = activeTrack();
  if (!t || !Array.isArray(t.steps)) return;
  if (liveGeneratorOf(t)) { say("generator: steps locked"); setStatus(`"${t.name}" is playing a live generator. Switch it off to write steps`, true); return; }
  if (idx >= trackLen(t)) return;
  flushHistory();                                  // each step is its own undo entry
  const anchor = anchorCovering(t, idx);
  if (anchor >= 0) removeNote(t, anchor);
  else startNote(t, idx);
  try { renderStepGrid(t); } catch {}
  markExternalEdit("fm-1 step");
}

/** The white key that is C4 with the octave at 0: the scale's root sits there. */
const ROOT_WHITE = P.WHITE_KEYS.indexOf(60 - P.KEY_NOTE0);

/** The scale's intervals while the scale is on, else null. */
const scaleIntervals = () => (state.scale?.active && SCALES[state.scale.mode]) || null;

/**
 * Which degree of the scale a key plays while the scale is on: the white
 * keys are its degrees in order, the root on the C keys' first, as the
 * computer keyboard's white row is. A black key plays nothing (null).
 */
function scaleDegreeOf(key) {
  const w = P.WHITE_KEYS.indexOf(key);
  return w < 0 ? null : w - ROOT_WHITE;
}

/** The note a key plays: chromatic, or the scale's degrees on the white keys. */
function noteForPanelKey(key) {
  const iv = scaleIntervals();
  let midi;
  if (!iv) midi = P.KEY_NOTE0 + key + 12 * ctl.oct;
  else {
    const deg = scaleDegreeOf(key);
    if (deg == null) return null;
    const root = state.scale.root | 0;
    // The root nearest C4 (F# and up sit below it), moved by the octave.
    const base = midiToScaleIndex(60 + 12 * ctl.oct + (root > 6 ? root - 12 : root), root, iv) ?? 0;
    midi = Math.round(scaleIndexToMidi(base + deg, root, iv));
  }
  return midi < 0 || midi > 127 ? null : midi;
}

/** With REC lit a key wrote a note, or its length: history and a jam are told, a run of them as one edit. */
function recorded() { if (state.kbdRecord) markExternalEdit("fm-1 record", "fm1rec"); }

function onKey(key, down, vel) {
  if (down) ctl.heldKeys.add(key); else ctl.heldKeys.delete(key);
  // A note this key started is let go whatever the keys mean by now.
  if (!down && ctl.sounding.has(key)) {
    kbdNoteUp(ctl.sounding.get(key));
    ctl.sounding.delete(key);
    recorded();
    onPressure(key, 0);
    return;
  }
  if (!down) {
    ctl.pressed.delete(key);
    if (ctl.chordKeys.has(key)) chordKeyUp(key);
    else if (ctl.steps.has(key)) stepUp(key);
    else throwKey(key, false);
    return;
  }
  const white = P.WHITE_KEYS.indexOf(key), black = P.BLACK_KEYS.indexOf(key);
  if (ctl.shift) {
    if (white >= 0) { requestPatternSwitch(white); say(`pattern ${white + 1}`); }
    else selectTrack(black);
    return;
  }
  if (holding("GLO")) { ctl.hold.used = true; if (black >= 0) muteTrack(black); return; }
  if (ctl.hold && LIST_BTNS.includes(ctl.hold.name) && !tappingPlay()) {
    if (MENU_BTNS.includes(ctl.hold.name) && ctl.hold.used) return;   // one pick a hold: the menu is gone
    const item = white >= 0 ? holdItems(activeTrack(), ctl.hold.name)[white] : null;
    ctl.hold.used = true;                       // whatever was pressed, letting go is no tap
    if (item) {
      const r = item.go();
      if (r === "stay") { ctl.hold.used = false; ctl.hold.at = -Infinity; ctl.hold.pick = null; ctl.touched.at = -Infinity; }
      else if (!MENU_BTNS.includes(ctl.hold.name) || ctl.hold.name !== "SAVE" && !item.add) say(item.text);
    }
    return;
  }
  if (holding("SEQ")) ctl.hold.used = true;
  const mode = holding("SEQ") ? ctl.hold.temp : keyMode();
  if (mode === "throws") { throwKey(key, true); return; }
  if (mode === "genre") { genreKey(white); return; }
  if (mode === "chords") { if (white >= 0) chordKey(key); else selectTrack(black); return; }
  if (mode === "steps") {
    if (white < 0) selectTrack(black);
    else if (isBus(activeTrack())) say("a bus has no steps");
    else stepDown(key, white);
    return;
  }
  const midi = noteForPanelKey(key);
  if (midi == null) return;
  const id = `fm1:${key}`;
  ctl.sounding.set(key, id);
  kbdNoteDown(id, midi, vel);
  recorded();
}

/** A select or a checkbox under an encoder: one choice a detent, through its own change event. */
function turnPick(el, delta) {
  const d = Math.sign(delta);
  if (!d) return;
  flushHistory();
  if (el.type === "checkbox") {
    if (el.checked === d > 0) return;
    el.checked = d > 0;
  } else {
    const to = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + d));
    if (to === el.selectedIndex) return;
    el.selectedIndex = to;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  markExternalEdit(`fm-1 ${knobLabel(el)}`);
}

function turnKnob(el, delta, fine) {
  if (el.virt) { el.turn(delta, fine); return; }
  if (isAct(el)) {
    if (delta <= 0 || el.disabled) return;
    flushHistory();
    el.click();
    markExternalEdit(`fm-1 ${knobLabel(el)}`);
    say(knobLabel(el));
    return;
  }
  if (isPick(el)) { turnPick(el, delta); return; }
  if (el.dataset?.scale === "log") {
    // A frequency or a Q travels in octaves, as its control does.
    const cur = controlUnit(el) ?? 0;
    let u = ctl.acc.get(el);
    if (u == null || Math.abs(u - cur) > 0.02) u = cur;
    u = Math.max(0, Math.min(1, u + delta / (fine ? 400 : 100)));
    ctl.acc.set(el, u);
    el.value = String(unitToControl(el, u));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const min = Number(el.min === "" ? 0 : el.min), max = Number(el.max === "" ? 1 : el.max);
  const span = max - min;
  const step = Number(el.step) > 0 ? Number(el.step) : span / 100;
  // The unquantised value is kept between detents, or small turns of a coarse
  // control each round back to where they began.
  let acc = ctl.acc.get(el);
  if (acc == null || Math.abs(acc - Number(el.value)) > step) acc = Number(el.value);
  // A control of a few whole steps (pulses, a note value) moves a step every
  // two detents rather than every hundredth of its range.
  const per = fine ? span / 400 : Math.max(span / 100, step / 2);
  acc = Math.max(min, Math.min(max, acc + delta * per));
  ctl.acc.set(el, acc);
  if (el._knob) writeKnobValue(el, acc);
  else { el.value = String(acc); el.dispatchEvent(new Event("input", { bubbles: true })); }
}

/**
 * SELECT is the pager: two detents a page, stopping at the first and the
 * last (FX still steps round). It leaves the ARP, CHORD or SCALE page for
 * the knob page that was under it.
 */
function turnPage(t, delta) {
  if (ctl.arp) { ctl.arp = false; ctl.pageAcc = 0; return; }
  ctl.pageAcc = Math.sign(ctl.pageAcc) === -Math.sign(delta) ? delta : ctl.pageAcc + delta;
  ctl.grid = false;
  ctl.pagerAt = performance.now();             // the list is up from the first click
  const steps = Math.trunc(ctl.pageAcc / 2);
  if (!steps) return;
  ctl.pageAcc -= steps * 2;
  const n = knobPages(t).length;
  ctl.knobPage = Math.max(0, Math.min(n - 1, Math.min(ctl.knobPage, n - 1) + steps));
}

/** The track's pan: the position of its rack's pan stage. */
const panOf = (t) => (t ? trackControl(t, ".fx-pan-pos") : null);

function onEncoder(enc, delta) {
  ctl.touched = { enc, at: performance.now() };
  if (enc !== 0) ctl.pagerAt = 0;
  if (enc !== 1) ctl.instrAt = 0;
  const h = ctl.hold;
  if (h && !ctl.shift && !tappingPlay()) {
    // A button held and a knob turned: HOME resets the knob, GLO is the mixer, SEQ the pattern.
    const t = activeTrack();
    if (MENU_BTNS.includes(h.name) && !h.used) { turnMenu(t, Math.sign(delta)); return; }
    if (h.name === "HOME" && enc > 0) { h.used = true; resetKnob(t, knobPage(t).els?.[enc]); return; }
    if (h.name === "GLO" || h.name === "SEQ") {
      h.used = true;
      h.at = -Infinity;                         // it is a hold from here on, however soon it came
      const el = (h.name === "GLO" ? mixPage(t) : patternPage(t)).els[enc];
      if (el) turnKnob(el, delta, false);
      return;
    }
  }
  if (ctl.steps.size) {
    const t = activeTrack();
    if (!t) return;
    if (!ctl.stepLock) { stepPage(t).els[enc].turn(delta, ctl.shift); return; }
    if (enc > 0) { lockKnob(t, knobPage(t).els?.[enc], delta, ctl.shift); return; }
  }
  if (ctl.genre && !ctl.shift) { turnGenre(enc, delta); return; }
  const mod = modInfo(activeTrack());
  if (mod && enc === 0 && !ctl.shift) { ctl.mod = null; ctl.pageAcc = 0; return; }   // the pager leaves MOD
  if (mod && !(ctl.shift && enc === 0)) { modTurn(activeTrack(), mod, enc, delta, ctl.shift); return; }
  if (ctl.shift && enc < 3) {
    if (enc === 0) {                          // the track's pan (its rack's pan stage)
      const pan = panOf(activeTrack());
      if (!pan) { say("no pan here"); return; }
      // A twentieth a detent, so the centre is always a stop on the way.
      const lo = Number(pan.min) || 0, hi = Number(pan.max) || 1;
      const u = (Number(pan.value) - lo) / (hi - lo);
      const to = Math.max(0, Math.min(1, Math.round((u + Math.sign(delta) * 0.05) * 20) / 20));
      writeKnobValue(pan, lo + to * (hi - lo));
    } else if (enc === 1) {
      const to = Math.max(0, Math.min(31, state.activePattern + Math.sign(delta)));
      if (to !== state.activePattern) requestPatternSwitch(to);
    } else {                                  // the instrument's own presets
      const pre = presetSelect(activeTrack());
      if (pre) turnPick(pre, delta); else say("no presets here");
    }
    return;
  }
  const t = activeTrack();
  if (enc === 0) { turnPage(t, delta); return; }
  const pg = knobPage(t);
  // The pages with no inputs behind them: ALGO picks, PRESET acts.
  if (pg.add === "fx") {
    if (enc === 1) ctl.addIdx = Math.max(0, Math.min(ADD_STAGES.length - 1, ctl.addIdx + Math.sign(delta)));
    else if (enc === 2 && delta > 0) addStage(t);
    return;
  }
  if (pg.sample) {
    if (enc === 1) stepSample(t, Math.sign(delta), 0);
    else if (enc === 2) stepSample(t, 0, Math.sign(delta));
    return;
  }
  if (pg.add === "track") {
    if (enc === 1) ctl.addTrackIdx = Math.max(0, Math.min(addKinds().length - 1, ctl.addTrackIdx + Math.sign(delta)));
    else if (enc === 2 && delta > 0) addTrack();
    return;
  }
  const el = pg.els[enc];
  if (el) { if (!isPick(el) && !isAct(el) && !el.virt) ctl.last = el; turnKnob(el, delta, ctl.shift); }
}

/**
 * MASTER, 0..1: the track's volume, or with SEL the studio's output volume. A
 * pot says where it IS, so moving it must not snap a value to wherever the pot
 * was left: it takes hold only when it reaches (or passes) the value, and lets
 * go when the target changes or the value is moved from somewhere else.
 */
function onMaster(u) {
  const t = activeTrack(), pot = ctl.pot;
  const vol = !ctl.shift && t ? trackControl(t, ".p-vol") : null;
  if (!ctl.shift && !vol) return;
  const lo = vol ? Number(vol.min) || 0 : 0, hi = vol ? Number(vol.max) || 1 : 1;
  const cur = vol ? (Number(vol.value) - lo) / (hi - lo) : outputVolume();
  const key = vol ? `t${t.id}` : "out", name = vol ? "vol" : "output";
  const last = pot.last;
  pot.last = u;
  if (pot.key !== key || pot.wrote == null || Math.abs(cur - pot.wrote) > 0.02) {
    const reached = Math.abs(u - cur) <= 0.03 || (last != null && (last - cur) * (u - cur) <= 0);
    if (!reached) {
      pot.key = null;
      say(`${name} ${Math.round(cur * 100)}%: turn ${u < cur ? "up" : "down"} to it`);
      return;
    }
    pot.key = key;
  }
  if (vol) writeKnobValue(vol, lo + u * (hi - lo));
  else setOutputVolume(u);
  pot.wrote = vol ? (Number(vol.value) - lo) / (hi - lo) : outputVolume();
  say(`${name} ${Math.round(pot.wrote * 100)}%`);
}

function clickOn(t, sel) { trackControl(t, sel)?.click(); }

/** The pages a shortcut button steps through, by title. */
const JUMPS = { ENV: ["FILTER", "FILTER ENV", "EQ"], EDIT: ["DICE", "EUCLID", "CHANCE", "WEAVE"] };

/** Go to the first of these pages, or from one of them to the next. */
function jumpPage(t, titles, ok = () => true) {
  const list = knobPages(t);
  const at = (typeof titles === "function" ? list.map((pg, i) => (titles(pg) ? i : -1)).filter(i => i >= 0)
    : titles.map(n => list.findIndex(pg => pg.title === n)).filter(i => i >= 0)).filter(i => ok(list[i]));
  if (!at.length) { say(isBus(t) && titles === JUMPS.EDIT ? "a bus has no generators" : "no such page here"); return; }
  const open = !ctl.mod && !ctl.arp;
  const here = open ? at.indexOf(Math.min(ctl.knobPage, list.length - 1)) : -1;
  ctl.mod = null; ctl.arp = false;
  ctl.knobPage = at[(here + 1) % at.length];
}

/** FX's pages: every stage on the track, then ADD FX. */
const IS_FX = (pg) => !!pg.row || pg.add === "fx";

/**
 * SAVE presses the studio's own save button (as vim's :w does): the next
 * version of the open song, or a new song, named for what is in it. How it went
 * is what the button says once it is done (`data-sq-said`), and what this
 * resolves to: null when it was not saved.
 * @returns {Promise<string|null>}
 */
function saveSong() {
  const btn = /** @type {HTMLButtonElement|null} */ (document.querySelector("[data-sq-save]"));
  if (!btn || btn.disabled) { say(btn ? "saving" : "sign in to save"); return Promise.resolve(null); }
  btn.click();
  say("saving");
  const t0 = performance.now();
  return new Promise((done) => {
    const look = () => {
      if (btn.disabled && performance.now() - t0 < 30000) { setTimeout(look, 150); return; }
      const said = btn.disabled ? "still saving" : (btn.dataset.sqSaid || "saved").replace(" · ", ", ");   // the panel has no ·
      say(said);
      done(btn.disabled || said === "not saved" ? null : said);
    };
    setTimeout(look, 150);
  });
}

/** Whether the page showing is one of a shortcut button's. */
const onJump = (t, name) => !ctl.mod && !ctl.arp && JUMPS[name].includes(knobPage(t).title);

/** With a step held, a page button goes to the next of its pages with a knob on it a step can hold. */
function lockPage(t, name) {
  const ok = (pg) => pg.els.some(el => lockable(t, el).key);
  const titles = name === "HOME" ? (pg) => !pg.row && !pg.add && !/^(FILTER|EQ|DICE|EUCLID|CHANCE|WEAVE|ROUTE|CUE)\b/.test(pg.title) : name === "FX" ? IS_FX : ["FILTER", "EQ"];
  if (!knobPages(t).some((pg) => ok(pg) && (typeof titles === "function" ? titles(pg) : titles.includes(pg.title)))) {
    say(name === "FX" ? "no effects on it" : "nothing to lock");
    return;
  }
  ctl.stepLock = true;
  jumpPage(t, titles, ok);
}

/** What each button does with SEL held, in the panel's order: the map the screen draws. */
function shiftMap(t) {
  const scene = (i) => (state.muteScenes?.[i] ? `MUTES ${i + 1}` : `KEEP M${i + 1}`);
  return {
    FX: "THROWS", ENV: scene(0), EDIT: "FILL", GLO: scene(1), HOME: "UNDO", SAVE: "REDO",
    ARP: t?.muted ? "UNMUTE" : "MUTE", SEQ: "SOLO", PLAY: "CUE", "OCT-": "BPM -", "OCT+": "BPM +",
    ...(hasGrid() ? { LFO: ctl.grid ? "KNOBS" : "GRID" } : {}),
  };
}

function onButton(btn, down) {
  const name = P.BUTTONS[btn];
  if (name === "SEL") { ctl.shift = down; ctl.shiftAt = performance.now(); return; }
  // Fill is SEL + EDIT, held: it ends when EDIT is let go, SEL down or not.
  if (name === "EDIT" && (ctl.fillHeld || (down && ctl.shift))) { ctl.fillHeld = down; setFill(down); return; }
  const t = activeTrack();
  if (!down) {
    // The page buttons act when they are let go: a tap, unless the hold was spent.
    const h = ctl.hold;
    if (h?.name !== name) return;
    const pick = h.pick && !h.used ? menuItems(t, h.name).find(it => it.id === h.pick) : null;
    ctl.hold = null;
    if (KNOB_BTNS.includes(name)) ctl.grid = false;      // asked for a page of knobs: they are shown
    if (pick) { pick.go(); if (name !== "SAVE" && !pick.add) say(pick.text); return; }
    if (!h.used && performance.now() - h.at < 2 * HOLD_MS) tapButton(t, name);
    return;
  }
  if (ctl.shift) { shiftButton(t, name); return; }
  // With a step held: EDIT is the step's own values, a page button that page's knobs, locked to it.
  if (ctl.steps.size) {
    if (name === "EDIT") { spendSteps(); ctl.stepLock = false; say("the step"); return; }
    if (["FX", "ENV", "HOME"].includes(name)) { spendSteps(); lockPage(t, name); return; }
    if (name === "OCT-" || name === "OCT+") { spendSteps(); shiftPatternEdit(t, name === "OCT+" ? 1 : -1); say(name === "OCT+" ? "later" : "earlier"); return; }
  }
  switch (name) {
    case "PLAY":                                // let go: play / stop. With something else held there is no menu: at once
      if (ctl.hold || ctl.steps.size) pressPlay();
      else ctl.hold = { name, at: performance.now(), used: false };
      break;
    case "REC": toggleRecord(); break;   // not a click: the button is disabled on a phone
    case "OCT-": case "OCT+": {
      const d = name === "OCT+" ? 1 : -1;
      if (holding("HOME") || (holding("FX") && !ctl.hold.used)) {
        ctl.hold.page = clamp((ctl.hold.page || 0) + d, 0, lastListPage(t, ctl.hold.name));
        ctl.hold.pick = null;
        ctl.hold.at = -Infinity;
      }
      else if (keyMode() === "genre") { if (!ctl.genre.picking) Object.assign(ctl.genre, { page: clamp(ctl.genre.page + d, 0, genrePages() - 1), at: -1 }); }
      else if (keyMode() === "steps") ctl.page = Math.max(0, Math.min(pages(t) - 1, page(t) + d));
      else if (keyMode() === "keys") ctl.oct = Math.max(-4, Math.min(4, ctl.oct + d));
      break;
    }
    default:
      if (tappingPlay()) pressPlay();           // the next button came before PLAY was let go
      ctl.hold = { name, at: performance.now(), used: false, temp: ctl.mode === "steps" || ctl.throws ? "keys" : "steps" };
  }
}

function shiftButton(t, name) {
  switch (name) {
    case "PLAY": cueTrack(t); break;
    case "FX": setMode(ctl.throws ? ctl.mode : "throws"); break;
    case "SEQ":
      if (!t) break;
      flushHistory();
      clickOn(t, ".sq-track__solo");
      markExternalEdit("fm-1 solo");
      say(t.soloed ? "solo" : "solo off");
      break;
    case "ENV": case "GLO": {                  // mute scenes 1 and 2
      const i = SCENE_BTNS.indexOf(name);
      tapMuteScene(i); say(`mute scene ${i + 1}`);
      markExternalEdit("fm-1 mutes");
      break;
    }
    case "LFO": if (hasGrid()) ctl.grid = !ctl.grid; break;
    case "HOME": undo(); say("undo"); break;
    case "SAVE": redo(); say("redo"); break;
    case "ARP": if (t) muteTrack(tracks().indexOf(t)); break;
    case "OCT-": case "OCT+": nudgeTempo(name === "OCT+" ? 1 : -1); break;
  }
}

function onMessage(e) {
  const m = P.parseMessage(e.data);
  if (!m) return;
  try {
    if (m.type === "key") onKey(m.key, m.down, m.vel);
    else if (m.type === "enc") onEncoder(m.enc, m.delta);
    else if (m.type === "btn") onButton(m.btn, m.down);
    else if (m.type === "master") { ctl.touched = { enc: 7, at: performance.now() }; onMaster(m.unit); }
    else if (m.type === "press") onPressure(m.key, m.unit);
    else if (m.type === "jack") onJack(m);
    else if (m.type === "ack") { ctl.ble.flying.splice(0, m.count); pumpBle(); return; }
    else if (m.type === "hello") {
      const first = !ctl.fw || ctl.fw.link !== m.link;
      ctl.fw = m;
      if (first) {
        dropBle();
        ctl.sent.clear();
        if (overBle()) ctl.ble.flying.push({ packets: 2, at: performance.now() });   // the hello just answered: its ack is on the way
        setStatus(!P.panelHeard(m)
          ? `fm-1 firmware ${m.major}.${m.minor} cannot play over Bluetooth: update it to 0.4, or use the USB cable`
          : m.proto === P.PROTO
          ? `fm-1 connected${overBle() ? " over Bluetooth" : ""} (firmware ${m.major}.${m.minor})${hasLists() ? "" : ". Update it (firmware/fm1) for the lists on its screen"}`
          : `fm-1 connected, but its firmware speaks protocol ${m.proto} and this studio ${P.PROTO}: update the firmware`, m.proto !== P.PROTO || !P.panelHeard(m));
        syncButton();
      }
    }
  } catch (err) { console.warn("fm1", err); }
  paint();                                          // the panel answers at once
}

/** A mirror's controls work as the panel's do; its hello is not the panel's. */
function onMirrorMessage(e) {
  if (["hello", "ack"].includes(P.parseMessage(e.data)?.type)) return;
  onMessage(e);
}

// ---- studio -> panel ---------------------------------------------------------

function send(key, ...frames) {
  const sig = frames.join(";");
  if (ctl.sent.get(key) === sig) return;
  ctl.sent.set(key, sig);
  out(key, frames);
}

/** A region's frames to the panel, and to every emulator window mirroring it. */
function out(key, frames) {
  for (const m of ctl.mirrors) for (const f of frames) { try { m.output.send(f); } catch {} }
  if (overBle()) { ctl.ble.queue.set(key, frames.slice()); pumpBle(); return; }
  for (const f of frames) toPanel(f);
}

function toPanel(frame) {
  try { ctl.output?.send(frame); } catch (err) { console.warn("fm1 send", err); }
}

// The panel over Bluetooth. Its queue is short and drops what does not fit, so
// only so much is ever unanswered (P.BLE_WINDOW); the rest waits here, a region
// painted again meanwhile taking the place of what was waiting for it. Nothing
// answered for a while means frames were lost: everything is said again.
const overBle = () => ctl.fw?.link === P.LINK.BLE;
const BLE_LOST_MS = 600;

function pumpBle() {
  const { queue, flying } = ctl.ble;
  let room = P.BLE_WINDOW - flying.reduce((n, f) => n + f.packets, 0);
  for (const [key, frames] of queue) {
    while (frames.length && P.packetsOf(frames[0]) <= room) {
      const f = frames.shift(), packets = P.packetsOf(f);
      flying.push({ packets, at: performance.now() });
      room -= packets;
      toPanel(f);
    }
    if (frames.length) return;
    queue.delete(key);
  }
}

function dropBle() { ctl.ble.queue.clear(); ctl.ble.flying.length = 0; }

/** Once a paint: frames unanswered too long were lost. */
function checkBle() {
  const first = ctl.ble.flying[0];
  if (!first || performance.now() - first.at < BLE_LOST_MS) return;
  dropBle();
  ctl.sent.clear();
}

function text(slot, colour, s) { send(`t${slot}`, P.textFrame(slot, colour, s)); }

/** Whether the firmware draws lists and has the third light level (0.2 on). */
const hasLists = () => !!ctl.fw && (ctl.fw.major > 0 || ctl.fw.minor >= 2);

/**
 * The lights say three things: lit is where you are or what is on, mid is
 * something is there, dim is you can press it. Firmware 0.1 has no mid, and is
 * sent it as dim.
 */
function paintLeds(t) {
  const { B } = P;
  const btn = new Set(), midBtn = new Set(), dimBtn = new Set();
  const keys = new Set(), midKeys = new Set(), dimKeys = new Set();
  const mode = keyMode(), list = tracks();
  const here = !ctl.mod && !ctl.arp && (!ctl.hold || holding("PLAY")) ? knobPage(t) : null;

  // With SEL held the buttons show what SEL makes them.
  if (ctl.shift) {
    btn.add(B.SEL);
    for (const n of Object.keys(shiftMap(t))) dimBtn.add(B[n]);
    if (t?._cue && cueActive()) btn.add(B.PLAY);
    if (state.fill) btn.add(B.EDIT);
    if (ctl.throws) btn.add(B.FX);
    if (ctl.grid && hasGrid()) btn.add(B.LFO);
    if (t?.muted) btn.add(B.ARP);
    if (t?.soloed) btn.add(B.SEQ);
    SCENE_BTNS.forEach((n, i) => { if (state._muteScene === i) btn.add(B[n]); else if (state.muteScenes?.[i]) midBtn.add(B[n]); });
  } else {
    if (state.playing) btn.add(state.kbdRecord ? B.PLAY : P.LED_PLAY_GREEN); else dimBtn.add(B.PLAY);
    for (const n of ["SEQ", "FX", "ENV", "EDIT", "GLO", "HOME", "ARP", "LFO", "SAVE"]) dimBtn.add(B[n]);
    if (mode === "steps") btn.add(B.SEQ);
    if (state.fill || onJump(t, "EDIT")) btn.add(B.EDIT);
    if (mode === "throws" || (here && IS_FX(here))) btn.add(B.FX); else if (fxRows(t).length) midBtn.add(B.FX);
    if (onJump(t, "ENV")) btn.add(B.ENV);
    if (here && here.at === 0 && !here.step) btn.add(B.HOME);
    if (modInfo(t)) btn.add(B.LFO);
    else if (t && Object.values(t.lfoConfig || {}).some(c => c?.enabled)) midBtn.add(B.LFO);
    if (ctl.arp === "scale") btn.add(B.GLO); else if (state.scale?.active) midBtn.add(B.GLO);
    if (ctl.arp && ctl.arp !== "scale") btn.add(B.ARP); else if (state.kbdChordType) midBtn.add(B.ARP);
    if (ctl.hold) btn.add(B[ctl.hold.name]);
    if (ctl.hold && !ctl.hold.used && longList(t, ctl.hold.name)) {      // lit: the list goes on that way
      const p = ctl.hold.page || 0;
      if (p > 0) btn.add(B["OCT-"]);
      if (p < lastListPage(t, ctl.hold.name)) btn.add(B["OCT+"]);
    } else if (mode === "genre") {
      if (!ctl.genre.picking && ctl.genre.page > 0) btn.add(B["OCT-"]);
      if (!ctl.genre.picking && ctl.genre.page < genrePages() - 1) btn.add(B["OCT+"]);
    } else if (mode === "steps") {
      if (page(t) > 0) btn.add(B["OCT-"]);
      if (page(t) < pages(t) - 1) btn.add(B["OCT+"]);
    } else if (mode === "keys") {
      if (ctl.oct < 0) btn.add(B["OCT-"]);
      if (ctl.oct > 0) btn.add(B["OCT+"]);
    }
  }
  if (state.kbdRecord) btn.add(B.REC); else dimBtn.add(B.REC);

  const lightOf = (level) => (level === "lit" ? keys : level === "dim" ? dimKeys : hasLists() ? midKeys : keys);
  const trackKeys = () => P.BLACK_KEYS.forEach((k, i) => { if (list[i]) (list[i] === t ? keys : midKeys).add(k); });
  if (ctl.shift) {
    P.WHITE_KEYS.forEach((k, i) => (i === state.activePattern ? keys : isPatternNonEmpty(i) ? midKeys : dimKeys).add(k));
    trackKeys();
  } else if (holding("GLO")) {
    // the mixer: a black key lit is a track that is heard
    P.BLACK_KEYS.forEach((k, i) => { if (list[i]) (list[i].muted ? dimKeys : keys).add(k); });
  } else if (ctl.hold && LIST_BTNS.includes(ctl.hold.name) && !tappingPlay()) {
    if (!(MENU_BTNS.includes(ctl.hold.name) && ctl.hold.used)) holdItems(t, ctl.hold.name).forEach((it, i) => (it.on || (it.id && it.id === ctl.hold.pick) ? keys : it.add ? dimKeys : midKeys).add(P.WHITE_KEYS[i]));
  } else if (mode === "throws") {
    P.WHITE_KEYS.forEach((k, i) => (ctl.thrown.has(k) ? keys : i < 8 ? midKeys : dimKeys).add(k));
    for (const k of P.BLACK_KEYS) (ctl.throwFill === k ? keys : dimKeys).add(k);
  } else if (mode === "genre") {
    const { items, cursor } = genreScreen();
    items.forEach((_, i) => (i === cursor ? keys : midKeys).add(P.WHITE_KEYS[i]));
    if (!ctl.genre.picking && !ctl.genre.flat && !menuAsk()) for (const k of P.BLACK_KEYS) dimKeys.add(k);
  } else if (mode === "chords") {
    // Lit: the chord being heard. Mid: one the progression uses. Dim: the rest of the key's.
    const heard = conductorNow().chord, is = (a, b) => !!a && !!b && a.root === b.root && a.type === b.type;
    for (const k of P.WHITE_KEYS) {
      const c = chordOfKey(k);
      (ctl.chordKeys.has(k) || is(heard, c) ? keys : songChords().some(x => is(x, c)) ? midKeys : dimKeys).add(k);
    }
    trackKeys();
  } else if (mode === "steps" || (mode === "keys" && state.playing && t && !isBus(t))) {
    // The steps. Under keys that play notes they are there while the song
    // runs: the sixteen being heard, as they play (a generator's, a weave's).
    const edit = mode === "steps", len = trackLen(t);
    const head = state.playing && t ? t._nowIdx ?? -1 : -1, held = edit && ctl.steps.size ? heldStep() : null;
    const base = 16 * (edit ? page(t) : Math.floor(Math.max(0, head) / 16)), gateAt = edit ? null : stepGates(t);
    const velAt = (idx) => (gateAt ? gateAt(idx)?.vel : t.steps?.[idx] ? t.velocities?.[idx] ?? 0.5 : null);
    P.WHITE_KEYS.forEach((k, i) => {
      const idx = base + i;
      if (idx >= len) return;
      // A note is as bright as it is loud. Step 1 is lit, note or not: where the pattern starts.
      const vel = velAt(idx), level = !idx ? "lit" : vel != null ? P.velLight(vel) : null;
      if (ctl.steps.has(k)) keys.add(k);
      // The playhead is lit, and out on a step that is lit already, so it reads on a full row too.
      else if (idx === head) { if (level !== "lit") keys.add(k); }
      else if (level) lightOf(level).add(k);
      // How long the held step's note is. (Not every note's: dim is a soft one.)
      else if (held && anchorCovering(t, idx) === held.idx) midKeys.add(k);
    });
    if (edit) trackKeys();
    else for (const k of ctl.heldKeys) { midKeys.delete(k); dimKeys.delete(k); keys.add(k); }
  } else {
    // Dim: the Cs, or with the scale on the white keys that play its root.
    const iv = scaleIntervals();
    for (let k = 0; k < P.NKEYS; k++) {
      const deg = iv ? scaleDegreeOf(k) : null;
      const isRoot = iv ? deg != null && ((deg % iv.length) + iv.length) % iv.length === 0
                        : (P.KEY_NOTE0 + k) % 12 === 0;
      if (ctl.heldKeys.has(k) && !(iv && deg == null)) keys.add(k);
      else if (isRoot) dimKeys.add(k);
    }
  }
  const old = !hasLists(), m = (...sets) => P.maskOf([...new Set(sets.flatMap(x => [...x]))]);
  send("leds", P.ledsFrame({
    btn: m(btn), keys: m(keys), midBtn: m(midBtn), midKeys: m(midKeys),
    dimBtn: old ? m(dimBtn, midBtn) : m(dimBtn), dimKeys: old ? m(dimKeys, midKeys) : m(dimKeys),
  }));
}

/** How long a turned knob stays up big, and the page list after SELECT. */
const TOUCH_MS = 900, PAGER_MS = 1100;
const touchedNow = () => performance.now() - ctl.touched.at < TOUCH_MS;

/** A long list as the screen has room for it, around the one it is on. `at` -1: none of them. */
function listAround(names, at, colours = []) {
  const from = clamp(at - 7, 0, Math.max(0, names.length - P.LIST_MAX));
  return { items: names.slice(from, from + P.LIST_MAX).map((text, i) => ({ text, colour: colours[from + i] ?? tint(P.COL.SOFT) })), cursor: at < 0 ? null : at - from };
}

/** SEL's legend: back and forth, what is heard, the tempo. */
const SHIFT_COLOUR = { HOME: P.COL.CYAN, SAVE: P.COL.CYAN, FX: P.COL.GREEN, EDIT: P.COL.PINK, ENV: P.COL.ORANGE, GLO: P.COL.ORANGE,
  ARP: P.COL.YELLOW, SEQ: P.COL.YELLOW, PLAY: P.COL.YELLOW, "OCT-": P.COL.PURPLE, "OCT+": P.COL.PURPLE };

/** What is over the knobs and the steps right now, if anything: {kind, items, cursor, title, foot}. */
function overlay(t) {
  const now = performance.now();
  if (ctl.shift && now - (ctl.shiftAt || 0) > HOLD_MS && !(touchedNow() && ctl.touched.at > ctl.shiftAt)) {
    const map = shiftMap(t);
    return { kind: P.LIST.BUTTONS, title: "SEL HELD", colour: P.COL.SOFT, foot: "PAN PATTERN PRESET",
      items: [...P.BUTTONS.map(n => ({ text: map[n] || "", colour: tint(SHIFT_COLOUR[n] ?? P.COL.SOFT) })),
        { text: "WHITE: PATTERN", colour: P.COL.WHITE }, { text: "BLACK: TRACK", colour: P.COL.WHITE }] };
  }
  if (listOpen()) {
    const items = holdItems(t, ctl.hold.name);
    if (ctl.hold.name === "SAVE") {
      const it = items.find(x => x.id === ctl.hold.pick);
      return { kind: P.LIST.KEYS, title: "SAVE: KEY OR TURN", cursor: items.indexOf(it), items,
        foot: now < (ctl.dropUntil || 0) && (!it || it.id === "discard") ? "AGAIN TO DISCARD" : sureOpen() && atRisk() && (!it || it.id === "new") ? NOT_SAVED : it ? it.foot : "PRESS A KEY OR TURN" };
    }
    if (ctl.hold.name === "PLAY") {
      const { pick, turned } = ctl.hold, it = items.find(x => x.id === pick), mode = { chain: "CHAIN", arrange: "ARRANGE" }[state.patternMode] || "LOOP";
      return { kind: P.LIST.KEYS, title: "PLAY: KEY OR TURN", colour: P.COL.GREEN, cursor: turned ? items.indexOf(it) : -1, items,
        foot: it ? "LET GO: SET IT" : `${mode}, ${state.patternSwitchMode === "finish" ? "WAIT" : "NOW"}: KEY SETS` };
    }
    if (ctl.hold.name === "EDIT" && items.length) {
      const { pick, turned } = ctl.hold, it = items.find(x => x.id === pick);
      return { kind: P.LIST.KEYS, title: "EDIT: KEY OR TURN", cursor: items.findIndex(x => (turned ? x === it : x.on)), items,
        foot: now < ctl.toastUntil ? ctl.toast : it ? (it.add ? "LET GO: DO IT" : "LET GO: GO THERE") : "PRESS A KEY OR TURN" };
    }
    if (ctl.hold.name === "FX") {
      const { pick, turned } = ctl.hold, n = lastListPage(t, "FX") + 1, it = items.find(x => x.id === pick);
      return { kind: P.LIST.KEYS, title: `FX: EDIT, + ADDS${n > 1 ? ` ${Math.min(ctl.hold.page || 0, n - 1) + 1}/${n}` : ""}`,
        cursor: items.findIndex(x => (turned ? x === it : x.on)), items: items.length ? items : [{ text: "NO TRACK", colour: P.COL.GRAY }],
        foot: it ? (it.add ? "LET GO: ADD IT" : "LET GO: EDIT IT") : n > 1 ? "KEY, TURN. OCT: MORE" : "PRESS A KEY OR TURN" };
    }
    const empty = ctl.hold.name === "LFO" ? "NO LFO ON YET" : "NOTHING HERE";
    return { kind: P.LIST.KEYS, title: `${ctl.hold.name}: PRESS A KEY`, cursor: items.findIndex(it => it.on),
      items: items.length ? items : [{ text: empty, colour: P.COL.GRAY }],
      foot: ctl.hold.name === "HOME" ? "TURN A KNOB: RESET" : items.length ? "WHITE KEY: GO THERE" : "TAP LFO: PUT ONE ON" };
  }
  if ((!ctl.hold || tappingPlay()) && !ctl.shift && ctl.genre) return genreScreen();
  if ((!ctl.hold || tappingPlay()) && !ctl.steps.size && !ctl.shift) {
    if (now - ctl.pagerAt < PAGER_MS && !ctl.arp && !ctl.mod) {
      const list = knobPages(t);
      return { kind: P.LIST.KEYS, title: "SELECT: THE PAGES", ...listAround(list.map(pageTitle), Math.min(ctl.knobPage, list.length - 1), list.map(pg => tint(pageColour(pg)))), foot: "OR HOLD HOME" };
    }
    if (t && now - ctl.instrAt < PAGER_MS) {
      return { kind: P.LIST.KEYS, title: "ALGO: INSTRUMENT", ...listAround(instrumentKinds().map(k => k.label), instrumentAt(t)), foot: "STOP ON ONE: LOADS" };
    }
    const pg = knobPage(t);
    if (pg.add && touchedNow() && ctl.touched.enc === 1) {       // ALGORITHM picks from a list: show it
      const names = pg.add === "track" ? addKinds().map(k => k.label) : ADD_STAGES;
      const at = Math.min(pg.add === "track" ? ctl.addTrackIdx : ctl.addIdx, names.length - 1);
      return { kind: P.LIST.KEYS, title: pg.title, ...listAround(names, at), foot: "PRESETS >: ADD IT" };
    }
    if (keyMode() === "throws" && !touchedNow()) {
      const col = (group) => THROWS.map((th, i) => ({ text: th.label, colour: [...ctl.thrown.values()].some(h => h.group === group && h.index === i) ? P.COL.WHITE : tint(group ? P.COL.CYAN : P.COL.ORANGE) }));
      return { kind: P.LIST.KEYS, title: "1-8 DRUMS  9-16 REST", items: [...col(0), ...col(1)], foot: "BLACK KEYS: FILL" };
    }
  }
  return null;
}

/** The line under the picture when nothing has just happened: what could be done next. */
function hintFoot(t, pg, mp) {
  if (stepsShown()) return ctl.stepLock ? "EDIT: BACK TO STEP" : "FX ENV HOME: LOCKS";
  if (holding("GLO")) return "BLACK KEYS: MUTE";
  if (holding("SEQ")) return keyMode() === "keys" ? "KEYS PLAY WHILE HELD" : "STEPS WHILE HELD";
  if (mp) return mp.foot;
  const p = ctl.press?.el;
  if (p) return `PRESS: ${knobLabel(p)}`;
  if (keyMode() === "chords") return state.kbdRecord ? (chordSlot() < CONDUCTOR_MAX ? `KEY: WRITES CHORD ${chordSlot() + 1}` : "") : "HOLD A KEY: PLAY IT";
  if (gridShown()) return "SEL + LFO: THE KNOBS";
  const c = composing();
  if (c?.phase === "busy") return `WRITING SONG ${since(c.startedAt)}`;
  if (c?.phase === "review") return "READY: HOLD SAVE";
  if (pg.title === "WEAVE") return WEAVE_FOOT[trackWeave(t).rule];
  return keyMode() === "steps" ? "HOLD A STEP: EDIT IT" : "HOLD A BUTTON: PAGES";
}

/** MASTER's cell: the volume it would move, and which way to turn until it has hold of it. */
function masterCell(t) {
  const vol = !ctl.shift && t ? trackControl(t, ".p-vol") : null;
  const u = vol ? (controlUnit(vol) ?? 0) : outputVolume(), pot = ctl.pot;
  const has = pot.key === (vol ? `t${t.id}` : "out") && pot.wrote != null && Math.abs(u - pot.wrote) <= 0.02;
  const name = vol || !ctl.shift ? (P.drawsSteps(ctl.fw) ? "track vol" : "volume") : "output";
  return { name, u: (vol && liveUnit(vol)) ?? u, value: `${Math.round(u * 100)}%${has || pot.last == null ? "" : pot.last < u ? " UP" : " DOWN"}` };
}

/** Whether more of this knob is more, so its bar is a gradient: not a choice, and not one with a middle. */
function warms(el) {
  if (!el) return false;
  if (el.virt) return el.name === "velocity";
  if (el.type !== "range") return false;
  if (/\b(pan|pos|tilt|balance|tune|pitch|phase)\b/i.test(`${knobLabel(el)} ${el.className.replace(/-/g, " ")}`)) return false;
  const min = Number(el.min), max = Number(el.max), step = Number(el.step) || 1;
  return min >= 0 && (max - min) / step >= 12;
}

/** The value a lane holds on most of its steps: what a locked step stands out from. */
function commonest(values) {
  const n = new Map();
  let best = values[0];
  for (const v of values) { n.set(v, (n.get(v) || 0) + 1); if (n.get(v) > (n.get(best) || 0)) best = v; }
  return best;
}

const hasGrid = () => !!ctl.fw && !P.drawsSteps(ctl.fw);
/** The buttons whose page is knobs, so pressing one puts the grid away. */
const KNOB_BTNS = ["FX", "ENV", "EDIT", "HOME", "ARP", "LFO"];
/** Whether the grid is up: not under a held step's values, or GLO's or SEQ's knobs. */
const gridShown = () => ctl.grid && hasGrid() && !stepsShown() && !(ctl.hold && performance.now() - ctl.hold.at > HOLD_MS);

/**
 * The grid: every track's steps as they play (a generator's and a weave's
 * too), eight rows around the keys' track. A row is the sixteen being heard;
 * the keys' own, in steps mode, the sixteen on the keys.
 */
function paintGrid(t) {
  if (!hasGrid()) return;
  if (!gridShown()) { send("grid", P.gridFrame()); return; }
  const all = tracks().filter(x => !isBus(x)), at = all.indexOf(t);
  const from = clamp(at - 4, 0, Math.max(0, all.length - P.GRID_MAX)), rows = all.slice(from, from + P.GRID_MAX), heads = [];
  rows.forEach((x, r) => {
    const len = trackLen(x), head = state.playing ? x._nowIdx ?? -1 : -1;
    const base = 16 * (x === t && (keyMode() === "steps" || head < 0) ? page(x) : head < 0 ? 0 : Math.floor(head / 16));
    const gateAt = stepGates(x), cells = [];
    let until = -1;
    for (let i = 0; i < Math.min(len, base + 16); i++) {      // from the start: a long note runs into this sixteen
      const gate = gateAt(i);
      if (gate) until = i + gate.span;
      if (i >= base) cells.push(gate ? { kind: P.CELL.ON, vel: gate.vel } : { kind: i < until ? P.CELL.TIE : P.CELL.OFF });
    }
    heads.push(head >= base && head < base + 16 ? head - base : null);
    send(`gridrow${r}`, P.gridRowFrame(r, [trackHue(x)[0]], x.muted ? P.COL.GRAY : P.COL.WHITE, x.name || "track", cells));
  });
  send("gridheads", P.gridHeadsFrame(heads));
  send("grid", P.gridFrame(rows.length, at - from));
}

/** The sixteen the playhead is on, where the keys are steps and one may be out of sight: " 3/4". */
function playingPage(t, keysAre) {
  const n = (keysAre === "steps" || keysAre === "keys") && state.playing && t?._nowIdx >= 0 ? pages(t) : 0;
  return n > 1 ? ` ${Math.floor(t._nowIdx / 16) + 1}/${n}` : "";
}

/** The pattern as the picture of steps firmware 0.5 and older draw. */
function stepPicture(t, pg, keysAre) {
  if (pg.arp && ctl.arp === "chords") return chordPicture();
  const { MARK } = P, len = Math.min(trackLen(t), P.STEPS_MAX), states = [], marks = [];
  const lanes = Object.entries(t?.automation || {}).filter(([, l]) => l?.enabled).map(([, l]) => ({ v: l.values, rest: commonest(l.values) }));
  const gateAt = t?.weave?.on ? stepGates(t) : null;       // a weave is drawn as it plays
  let until = 0;
  for (let i = 0; i < len; i++) {
    const gate = gateAt?.(i);
    const vel = gate?.vel ?? t.velocities?.[i] ?? 0.8;
    if (gate) until = i + gate.span;
    if (gateAt ? gate : t.steps?.[i]) states.push(vel > 0.6 && t.accents?.has?.(i) ? P.STEP.ACCENT : P.STEP.ON);
    else states.push((gateAt ? i < until : anchorCovering(t, i) >= 0) ? P.STEP.TIE : P.STEP.OFF);
    // A lock is a step whose value is not what most of its lane holds.
    const lock = lanes.some(l => l.v[i] !== l.rest);
    marks.push((hasTrig(t.probs?.[i], t.conds?.[i]) ? MARK.TRIG : 0) | (lock ? MARK.LOCK : 0)
      | ((t.ratchets?.[i] || 1) > 1 || t.strums?.[i] ? MARK.RATCH : 0) | Math.round(clamp(vel, 0, 1) * 7) * MARK.VEL);
  }
  return P.stepsFrame(states, state.playing && t ? t._nowIdx : null, keysAre === "steps" && !ctl.shift ? page(t) * 16 : null, marks);
}

function paintScreen(t) {
  const { SLOT, COL } = P;
  const bpm = Math.round(Number(/** @type {HTMLInputElement|null} */ (document.getElementById("bpm"))?.value) || 0);
  text(SLOT.TITLE, t?.muted ? COL.GRAY : COL.WHITE, t ? (t.muted ? "(m) " : "") + (t._cue && cueActive() ? "(c) " : "") + (t.name || "track") : "no track");
  text(SLOT.ENGINE, tint(COL.TRACK, COL.AMB), t ? (engineByKey(t.engineKey)?.label || t.engineKey || "") : "");
  text(SLOT.INFO, tint(COL.SOFT, COL.GRAY), `P${(t ? trackSlot(t) : state.activePattern) + 1}  ${bpm}`);
  send("colour", t && !isBus(t) ? P.colourFrame(trackHue(t)[0]) : P.colourFrame(0, 0, 0.6));

  const over = overlay(t), keysAre = keyMode();
  const colours = P.hasColours(ctl.fw), drawn = P.drawsSteps(ctl.fw);
  let mode, tag = COL.CYAN;                     // the mode's tag: the sound's colour while the keys play it
  if (over) { mode = over.title; tag = over.colour ?? (keysAre === "throws" && !ctl.hold ? COL.RED : FAMILY[ctl.hold?.name] ?? COL.CYAN); }
  else if (ctl.shift) { mode = "SEL HELD"; tag = COL.SOFT; }
  else if (holding("GLO")) { mode = "MIXER"; tag = COL.YELLOW; }
  else if (stepsShown()) { tag = COL.PINK; mode = ctl.stepLock ? `LOCK TO STEP ${heldStep().idx + 1}` : `STEP ${heldStep().idx + 1}${ctl.steps.size > 1 ? ` +${ctl.steps.size - 1}` : ""}`; }
  else if (keysAre === "throws") { mode = "THROWS"; tag = COL.RED; }
  else if (keysAre === "chords") {
    const now = conductorNow().chord;
    tag = COL.PURPLE;
    mode = now ? `CHORD ${keyName(now)}` : `CHORDS IN ${NOTE_NAMES[state.scale.root | 0] ?? ""} ${state.scale.mode}`;
  }
  else if (keysAre === "steps") {
    const a = page(t) * 16 + 1, len = trackLen(t);
    tag = COL.PINK;
    mode = `STEPS ${a}-${Math.min(a + 15, len)} OF ${len}`;
  } else {
    // With the scale on the keys are its degrees, so the line names the scale.
    mode = scaleIntervals()
      ? `KEYS ${NOTE_NAMES[state.scale.root | 0] ?? ""} ${state.scale.mode}`
      : `KEYS ${noteName(P.KEY_NOTE0 + 12 * ctl.oct)}-${noteName(P.KEY_NOTE0 + 26 + 12 * ctl.oct)}`;
    if (state.kbdChordType) mode += ` ${state.kbdChordType}`;
  }
  text(SLOT.MODE, colours ? tag : over || ctl.shift || ctl.hold || stepsShown() ? COL.WHITE : COL.HI, mode);
  text(SLOT.STATE, state.kbdRecord ? tint(COL.RED, COL.WHITE) : state.playing ? tint(COL.GREEN) : tint(COL.GRAY, COL.DIM),
    (state.kbdRecord ? "REC" : state.playing ? "PLAY" : "STOP") + playingPage(t, keysAre));

  // The knobs, each as [name, value, unit, name's colour].
  const pg = knobPage(t), m = pg.held || pg.step ? null : modInfo(t), mp = m ? modCells(m) : null;
  const locking = ctl.steps.size > 0 && ctl.stepLock && t;
  // The page's name has a line of its own over the knobs (0.5 and 0.6: over KNOB 1..4; 0.5: not with more than 32 steps to draw, no room).
  const own = mp ? COL.BLUE : pageColour(pg), steps = Math.min(trackLen(t), P.STEPS_MAX);
  const strip = colours && (!drawn || steps <= 32);
  if (colours) text(SLOT.PAGE, own, mp ? `MOVES ${m.label}` : pg.step ? "THIS STEP'S OWN" : pg.held || pg.arp || pg.count < 2 ? pageTitle(pg) : `${pageTitle(pg)}  ${pg.at + 1}/${pg.count}`);
  const cellOf = (i) => {
    if (ctl.shift && i < 3) {
      const pan = i === 0 ? panOf(t) : null, pre = i === 2 ? presetSelect(t) : null;
      return [SHIFT_NAMES[i], i === 0 ? (pan ? knobText(pan) : "-") : i === 1 ? String(state.activePattern + 1) : pre ? knobText(pre) : "-", pan ? knobUnit(pan) : null, COL.WHITE];
    }
    if (pg.step) { const el = pg.els[i]; return [el.name, el.text(), el.unit(), COL.WHITE]; }
    if (mp && i > 0) { const [name, value, unit] = mp.cells[i]; return [name, value, unit, i === 1 && m.kind !== "none" ? COL.WHITE : COL.GRAY]; }
    if (i === 0) {                            // SELECT: where the pager is
      const at = mp ? "MOD" : pg.arp || pg.held ? pageTitle(pg) : "";
      return [strip && !at ? "PAGE" : at || pageTitle(pg) || "PAGE", at ? "" : `${pg.at + 1}/${pg.count}`, mp ? liveUnit(m.el) : at || pg.count < 2 ? null : pg.at / (pg.count - 1), COL.WHITE];
    }
    if (pg.sample && i < 3) {
      const list = sampleList(t), x = list[sampleAt(t)], kits = list[0]?.kit != null, k = i - 1;
      return [k ? (kits ? "KIT" : "") : "SAMPLE", k ? kitName(x) : x ? x.label : "own file", null, COL.GRAY];
    }
    if (pg.add && i < 3) {
      const kinds = pg.add === "track" ? addKinds() : null, k = i - 1;
      return [k ? "ADD IT" : kinds ? "KIND" : "EFFECT", k ? "TURN >" : kinds ? kinds[Math.min(ctl.addTrackIdx, kinds.length - 1)].label : ADD_STAGES[ctl.addIdx], null, COL.GRAY];
    }
    const el = pg.els[i];
    if (!el) return ["", "", null, COL.DIM];
    if (locking) {
      const { key } = lockable(t, el), lane = key ? t.automation?.[key] : null;
      if (!key) return [knobLabel(el), "-", null, COL.DIM];
      const u = lane?.values[heldStep().idx] ?? controlUnit(el) ?? 0;
      return [(lane ? "*" : "") + knobLabel(el), textAtUnit(el, u), u, lane ? COL.WHITE : COL.GRAY];
    }
    const mark = knobMark(t, el);
    // The bar is where the lfo or the lane has it, the number what it is set to; being turned, both are the setting.
    const moved = mark && !(ctl.touched.enc === i && touchedNow()) ? liveUnit(el) : null;
    return [mark + knobLabel(el), knobText(el), moved ?? knobUnit(el), mark ? COL.WHITE : COL.GRAY];
  };
  const units = [], cells = [];
  for (let i = 0; i < NKNOB; i++) {
    const [name, value, unit, colour] = cells[i] = cellOf(i);
    const hot = ctl.touched.enc === i && touchedNow();
    text(SLOT.NAME0 + i, colour === COL.GRAY ? tint(COL.SOFT, COL.GRAY) : colour, name);
    text(SLOT.VALUE0 + i, hot ? COL.WHITE : tint(ctl.shift && i < 3 ? COL.SOFT : i === 1 && pg.title === "SOUND" && !mp ? COL.TRACK : own), value);
    units.push(unit);
  }
  const master = masterCell(t);
  text(SLOT.NAME7, tint(COL.SOFT, COL.GRAY), master.name);
  text(SLOT.VALUE7, tint(COL.YELLOW), master.value);
  const warm = units.map((_, i) => (ctl.shift && i < 3 ? false : mp ? mp.cells[i]?.[0] === "AMOUNT" : i > 0 && warms(pg.els[i])));
  send("knobs", P.knobsFrame([...units, master.u], colours ? [...warm, true] : null));

  if (drawn) send("steps", stepPicture(t, pg, keysAre));

  // What just happened, big: a message, or the knob being turned.
  const toast = ctl.toast && performance.now() < ctl.toastUntil ? ctl.toast : "";
  const e = ctl.touched.enc;
  const turned = touchedNow() && e > 0 && e < NKNOB && cells[e][0] ? `${cells[e][0]} ${cells[e][1]}` : "";
  const big = toast || turned;
  text(SLOT.FOOT, toast ? (toast === NOT_SAVED ? tint(COL.RED, COL.WHITE) : COL.WHITE) : turned ? tint(own, COL.WHITE) : tint(COL.SOFT, COL.GRAY), big || over?.foot || hintFoot(t, pg, mp));
  paintGrid(t);
  if (hasLists()) send("list", ...(!over ? [P.listFrame(P.LIST.NONE)] : overBle() ? P.listFrames(over.kind, over.items, over.cursor) : [P.listFrame(over.kind, over.items, over.cursor)]));
}

function paint() {
  if (!ctl.output) return;
  const now = performance.now();
  // The panel forgets everything it was told after HOST_TIMEOUT_MS without a
  // hello (a throttled tab), so after a long gap everything is said again.
  if (now - ctl.lastPaint > P.HOST_TIMEOUT_MS - 500) ctl.sent.clear();
  ctl.lastPaint = now;
  checkBle();
  watchComposer();
  if (now - ctl.lastHello >= HELLO_MS) {
    ctl.lastHello = now;
    out("hello", [P.helloFrame()]);
  }
  // Nothing is painted before the panel has said which link it is on.
  if (!ctl.fw) { syncThrows(); return; }
  const t = activeTrack();
  syncThrows();
  try { paintLeds(t); paintScreen(t); } catch (err) { console.warn("fm1 paint", err); }
}

// ---- the connection ----------------------------------------------------------

function releaseAll() {
  for (const id of ctl.sounding.values()) kbdNoteUp(id);
  ctl.sounding.clear();
  ctl.heldKeys.clear();
  if (ctl.chordKeys.size) { ctl.chordKeys.clear(); holdChord(null); }
  if (ctl.shift) ctl.shift = false;
  if (ctl.fillHeld) { ctl.fillHeld = false; setFill(false); }
  for (const id of ctl.jack) kbdNoteUp(id);
  ctl.jack.clear();
  ctl.pressed.clear();
  ctl.jackPress = 0;
  bendTo(0);
  ctl.hold = null;
  dropSteps();
  setThrows(false);
}

/** Where the emulated FM-1 is served (firmware/fm1/emu.sh publishes it there). */
export const EMU_URL = "/fm1/index.html";
const EMU_CHANNEL = "fm1-emu";
const EMU_LAPSE_MS = 15000;

/**
 * The emulated FM-1s open in this browser (the firmware in WebAssembly,
 * public/fm1), as MIDI ports: fm1-base's "port" part, the other end of
 * its BroadcastChannel. { t: "here", emu, name } announces one (every 2s, and
 * when asked with "who"), "gone" takes it away, "from" is a message it sent
 * and "to" one into it. Same origin, so no permission is asked.
 */
function emuAccess(onChange) {
  if (typeof BroadcastChannel === "undefined") return null;
  const ch = new BroadcastChannel(EMU_CHANNEL);
  const access = { inputs: new Map(), outputs: new Map() };
  const seen = new Map();
  const gone = (emu) => {
    if (!seen.delete(emu)) return;
    access.inputs.delete(emu); access.outputs.delete(emu);
    onChange();
  };
  ch.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.t === "here") {
      const fresh = !seen.has(m.emu);
      seen.set(m.emu, Date.now());
      if (!fresh) return;
      access.inputs.set(m.emu, { name: m.name, emulator: true, onmidimessage: null });
      access.outputs.set(m.emu, { name: m.name, emulator: true, send: (data) => ch.postMessage({ t: "to", emu: m.emu, data: Uint8Array.from(data) }) });
      onChange();
    } else if (m.t === "gone") gone(m.emu);
    else if (m.t === "from" && seen.has(m.emu)) {
      seen.set(m.emu, Date.now());
      access.inputs.get(m.emu)?.onmidimessage?.({ data: Uint8Array.from(m.data) });
    }
  };
  setInterval(() => { for (const [emu, at] of seen) if (Date.now() - at > EMU_LAPSE_MS) gone(emu); }, 1000);
  access.ask = () => ch.postMessage({ t: "who" });
  access.ask();
  return access;
}

/**
 * A real FM-1 on USB: the button's click asks for MIDI with SysEx when no
 * emulator is open. Still alpha (the firmware is new on real hardware);
 * false puts the button back to the emulator alone, with no MIDI asked.
 */
const REAL_DEVICE = true;

function openEmulator() {
  try { window.open(EMU_URL, "seqbaby-fm1", "width=920,height=860"); } catch {}
}

/** The iOS app's Bluetooth MIDI screen (mobile/lib/bridge.dart), or null anywhere else. */
const bluetoothScreen = () => /** @type {any} */ (window).seqbabyApp?.bluetoothMidi || null;
async function openBluetooth() {
  let ok = false;
  takeFm1();
  try { ok = (await bluetoothScreen()?.()) !== false; } catch {}
  if (!ok) setStatus("the Bluetooth MIDI screen could not open", true);
}

/** With the panel off and the Bluetooth list up: an FM-1 that connects switches it on. */
async function takeFm1() {
  if (ctl.on) return;                       // findPorts is listening already
  try { ctl.access = ctl.access || await navigator.requestMIDIAccess({ sysex: true }); } catch { return; }
  if (ctl.on) return;
  const look = () => {
    if (!ctl.on && [...ctl.access.inputs.values()].some(p => P.isFm1Port(p.name) && p.state !== "disconnected")) connectFm1();
  };
  ctl.access.onstatechange = look;          // connectFm1 and disconnectFm1 put their own in its place
  look();
}

function findPorts() {
  // On the cable it is named for its firmware ("FM-1 seqbaby"), over Bluetooth
  // for itself ("FM-1 3A7C"): with both there, the cable.
  const pick = (ports) => {
    const fm1 = [...(ports?.values() || [])].filter(p => P.isFm1Port(p.name) && p.state !== "disconnected");
    return fm1.find(p => /seqbaby/i.test(p.name)) || fm1[0] || null;
  };
  // A real FM-1 first, else an emulated one.
  let input = REAL_DEVICE ? pick(ctl.access?.inputs) : null, output = REAL_DEVICE ? pick(ctl.access?.outputs) : null;
  if (!input && ctl.emu?.inputs.size) {
    const emu = ctl.emu.inputs.keys().next().value;
    input = ctl.emu.inputs.get(emu);
    output = ctl.emu.outputs.get(emu);
  }
  // Mirrors: every emulator window that is not the panel itself is sent
  // what the panel is sent, and its controls work too. So with a device on
  // USB an emulator beside it is a second screen (its mapping overlay names
  // the knobs), and a second emulator window follows the first.
  const mirrors = [];
  for (const [emu, inp] of ctl.emu?.inputs || []) if (inp !== input) mirrors.push({ input: inp, output: ctl.emu.outputs.get(emu) });
  const same = mirrors.length === ctl.mirrors.length && mirrors.every((m, i) => m.input === ctl.mirrors[i].input);
  if (!same) {
    for (const m of ctl.mirrors) m.input.onmidimessage = null;
    ctl.mirrors = input ? mirrors : [];
    for (const m of ctl.mirrors) m.input.onmidimessage = onMirrorMessage;
    ctl.sent.clear();                         // a new window is told everything
  }
  if (input === ctl.input && output === ctl.output) { if (!same) paint(); return; }
  if (ctl.input) ctl.input.onmidimessage = null;
  releaseAll();
  ctl.input = input;
  ctl.output = output;
  ctl.fw = null;
  ctl.lastHello = 0;
  dropBle();
  ctl.sent.clear();
  if (input) input.onmidimessage = onMessage;
  if (input) setStatus(input.emulator ? "fm-1: the emulator is connected" : output ? "fm-1 found, waiting for its firmware to answer" : "fm-1 found (input only: its lights and screen stay its own)");
  else if (bluetoothScreen()) setStatus("fm-1: no FM-1 found. Plug it in, or tap its name in the Bluetooth list. It connects by itself");
  else setStatus(REAL_DEVICE ? `fm-1: no FM-1 found. Plug it in, connect it in your computer's Bluetooth MIDI settings, or open the emulator at ${EMU_URL}. It connects by itself`
    : "fm-1 (alpha): press Switch on in the emulator window. It connects by itself");
  syncButton();
  paint();
}

function syncButton() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(ctl.on && !!ctl.input));
  btn.classList.toggle("is-waiting", ctl.on && !ctl.input);
  btn.title = !ctl.on ? (REAL_DEVICE ? `use an M-VAVE FM-1 running seqbaby's firmware as the controller (USB or Bluetooth, Chrome or Edge), or an emulated one (right-click opens it)`
      : "alpha: an emulated M-VAVE FM-1 as the studio's controller. click opens it in a window and connects (a real FM-1 on USB is not switched on yet)")
    : !ctl.input ? (REAL_DEVICE ? "fm-1: waiting for an FM-1 on USB or Bluetooth, or the emulator. click to stop looking" : "fm-1: waiting for the emulator window. click to stop looking")
    : ctl.input.emulator ? "fm-1 emulator connected. click to disconnect"
    : !P.panelHeard(ctl.fw) ? "fm-1: this firmware's keys, knobs and buttons do not work over Bluetooth. Update it to 0.4, or use the USB cable. click to disconnect"
    : ctl.fw ? `fm-1 connected${overBle() ? " over Bluetooth" : ""} (firmware ${ctl.fw.major}.${ctl.fw.minor}). click to disconnect`
    : "fm-1 connected. click to disconnect";
}

/**
 * Start using an FM-1. An emulated one open in this browser is taken as it
 * is; otherwise MIDI is asked for (with SysEx, for the lights and screen),
 * unless `ask` is false (at load, where a prompt would be out of place).
 */
export async function connectFm1({ ask = true } = {}) {
  if (ctl.on) return true;
  if (!ctl.emu) ctl.emu = emuAccess(() => { if (ctl.on) findPorts(); });
  if (ctl.emu) {
    ctl.emu.ask();
    await new Promise(r => setTimeout(r, 350));      // one in another tab answers
    if (ctl.on) return true;
  }
  const emulated = !!ctl.emu?.inputs.size;
  if (!REAL_DEVICE) {
    if (!ctl.emu) return false;
    // At load, only an emulator that is already open; a click opens one and waits for it.
    if (!emulated && !ask) return false;
    if (!emulated) openEmulator();
  } else if (!emulated && !ctl.access) {
    if (!ask) return false;
    if (navigator.requestMIDIAccess) {
      try { ctl.access = await navigator.requestMIDIAccess({ sysex: true }); }
      catch { ctl.access = null; }
    }
    if (!ctl.access && !ctl.emu) { setStatus("fm-1: this browser has no Web MIDI. Use Chrome or Edge", true); return false; }
    if (ctl.on) return true;
  }
  ctl.on = true;
  if (ctl.access) ctl.access.onstatechange = () => { if (ctl.on) findPorts(); };
  try { localStorage.setItem(PREF_KEY, "on"); } catch {}
  ctl.timer = setInterval(paint, PAINT_MS);
  findPorts();
  if (REAL_DEVICE && !ctl.access && !ctl.input) setStatus(`fm-1: MIDI with SysEx is not available here, so only the emulator at ${EMU_URL} can connect`, true);
  syncButton();
  return true;
}

export function disconnectFm1() {
  if (!ctl.on) return;
  ctl.on = false;
  clearInterval(ctl.timer);
  ctl.timer = null;
  if (ctl.access) ctl.access.onstatechange = null;
  if (ctl.input) ctl.input.onmidimessage = null;
  for (const m of ctl.mirrors) m.input.onmidimessage = null;
  ctl.mirrors = [];
  releaseAll();
  ctl.input = ctl.output = ctl.fw = null;     // with no more hellos the panel shows itself again
  ctl.sent.clear();
  try { localStorage.removeItem(PREF_KEY); } catch {}
  setStatus("fm-1 off");
  syncButton();
}

/** What the controller is doing, for window.seqbaby.fm1 and the tests. */
export function fm1State() {
  return { on: ctl.on, connected: !!ctl.input, twoWay: !!ctl.output, firmware: ctl.fw, mode: ctl.mode,
    // What the ADD TRACK page's ALGO is on, and the sample the SAMPLE page shows.
    adding: addKinds()[Math.min(ctl.addTrackIdx, addKinds().length - 1)]?.label ?? null,
    sample: (() => { const t = activeTrack(), list = sampleList(t); return list ? (list[sampleAt(t)]?.label ?? "own file") : null; })(), shift: ctl.shift, oct: ctl.oct, page: ctl.page, knobPage: ctl.knobPage,
    keysAre: keyMode(), holding: ctl.hold?.name ?? null, stepsHeld: heldSteps().map(s => s.idx), stepLock: ctl.stepLock,
    thrown: [...ctl.thrown.values()].map(h => `${h.group ? "rest" : "drums"} ${THROWS[h.index].label}`),
    press: ctl.press ? { key: ctl.press.key, now: ctl.press.now } : null,
    overlay: (() => { const o = overlay(activeTrack()); return o && { title: o.title, items: o.items.map(i => i.text), cursor: o.cursor ?? null }; })(),
    cells: (() => { const t = activeTrack(); return knobPage(t).els.map(el => (el ? `${knobLabel(el)} ${knobText(el)}` : null)); })(),
    mirrors: ctl.mirrors.length,
    cued: state.tracks.filter(t => t._cue).map(t => t.name),
    arpPage: ctl.arp || null,
    link: overBle() ? "ble" : "usb", unanswered: ctl.ble.flying.length, waiting: ctl.ble.queue.size,
    keyNotes: Array.from({ length: P.NKEYS }, (_, k) => noteForPanelKey(k)),
    arp: ctl.arp ? arpPage().els.map(el => el ? knobLabel(el) : null) : null,
    // The knob pages of the keyboard's track, each encoder's control by name.
    pages: knobPages(activeTrack()).map(pg => ({ title: pg.title, knobs: pg.els.map(el => el ? knobLabel(el) : null) })) };
}

/** Wire the transport's fm-1 button; reconnect by itself when MIDI was already allowed. */
export function initFm1() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  if (typeof navigator === "undefined" || typeof BroadcastChannel === "undefined") { btn.hidden = true; return; }
  btn.addEventListener("click", async () => {
    if (ctl.on) { disconnectFm1(); return; }
    // In the iOS app, no FM-1 on a cable means the Bluetooth list.
    if (await connectFm1() && !ctl.input && bluetoothScreen()) openBluetooth();
  });
  const bt = document.getElementById("bt-midi-btn");
  if (bt && bluetoothScreen()) {
    bt.hidden = false;
    bt.addEventListener("click", openBluetooth);
  }
  // The keyboard's track picked anywhere else takes the panel off a bus.
  window.addEventListener("seqbaby:activetrack", () => { ctl.busId = null; });
  window.addEventListener("seqbaby:fxadded", (e) => onFxAdded(/** @type {CustomEvent} */ (e).detail));
  // A right-click opens the emulated FM-1 in a window of its own and connects to it.
  btn.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openEmulator();
    if (!REAL_DEVICE) { if (!ctl.on) connectFm1(); return; }
    if (!ctl.on) connectFm1({ ask: false }).then(ok => { if (!ok) setTimeout(() => connectFm1({ ask: false }), 3000); });
  });
  syncButton();
  let want = false;
  try { want = localStorage.getItem(PREF_KEY) === "on"; } catch {}
  if (!want) return;
  // MIDI only when the permission is already granted: asking at load would
  // put a prompt up before the first click, which is the play button's to
  // spend. An emulator needs none.
  const quiet = () => connectFm1({ ask: false });
  if (!REAL_DEVICE || !navigator.permissions?.query || !navigator.requestMIDIAccess) { quiet(); return; }
  navigator.permissions.query(/** @type {any} */ ({ name: "midi", sysex: true }))
    .then(p => connectFm1({ ask: p.state === "granted" }))
    .catch(quiet);
}
