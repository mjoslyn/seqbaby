// The M-VAVE FM-1 as the studio's controller, running seqbaby's firmware
// (firmware/fm1). The firmware is a thin panel: every key, button and encoder
// arrives here as its own MIDI event, and the lights and the screen show what
// this module last sent. So what a control MEANS is decided here, and a new
// mode is an edit to this file, not a firmware flash. fm1Proto.js is the wire.
//
//   keys      keys mode: notes on the keyboard's track (velocity, record)
//             steps mode (SEQ): the 16 white keys are 16 steps, the black keys tracks
//             SEL held: the white keys are patterns 1..16, the black keys tracks
//   encoders  SELECT is the pager (two detents a page), and the other six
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
//             PLAY (with SEL: cue the track, heard in the cue output alone;
//             the cue's output is switched on in the studio's cue panel, and
//             a CUE page is there while it is: level, cue / mix, this
//             track, clear), REC, SEQ (steps mode), SEL (shift),
//             FX (the effects: each stage's pages in turn, then ADD FX; with
//             SEL: ADD FX),
//             ENV (to FILTER ENV, again FILTER, again EQ; with SEL: mute scene 1),
//             GLO (the SCALE page: scale on / off, root, mode, fits song;
//             again, or FX, closed; with SEL: mute scene 2),
//             EDIT (to DICE, again EUCLID, again CHANCE; with SEL: fill, held),
//             LFO (the MOD page of the knob turned last; again, or FX, leaves it),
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
import { kbdNoteDown, kbdNoteUp } from "./keyboard.js";
import { focusTrack } from "./trackSwitch.js";
import { writeKnobValue, readoutText } from "./knob.js";
import { trackControl, controlUnit, unitToControl, targetsForControl, trackForControl, hasMod, hasMacroOn, refreshParamIndicators } from "./paramTargets.js";
import { canModulate, syncLFO, freshLfoEntry, lfoBipolar, lfoPhase, lfoEuclid, lfoRateLabel } from "./lfo.js";
import { anchorCovering, removeNote, startNote } from "./track.js";
import { renderStepGrid } from "./stepGrid.js";
import { liveGeneratorOf } from "./stepSource.js";
import { setFill, tapMuteScene } from "./perform.js";
import { flushHistory, markExternalEdit, undo, redo } from "./history.js";
import { setStatus } from "./dom.js";
import { SCALES, midiToScaleIndex, scaleIndexToMidi } from "./theory.js";
import { fxStageAdd, paintDiceDensity, renderModPanel, renderAutomationPanel } from "./render.js";
import { FX_STAGE_KEYS, LFO_DIVS, lfoDivIndex, rateToSlider, sliderToRate } from "./constants.js";
import { engineByKey, ENGINES, BUNDLED_SAMPLES, SAMPLE_KIT_LABELS } from "./catalog.js";
import { GRANULAR_SAMPLES } from "./engineData.js";
import { loadBundledSample, loadGranularTexture, toggleRecord } from "./main.js";
import { createTrack } from "./track.js";
import { activeMeter, stepsPerBarForMeter } from "./meter.js";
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
const MOD_NAMES = ["LFO", "SHAPE", "AMOUNT", "LENGTH", "PHASE", "SYNC", "POLAR"];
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
  arp: false,                // the ARP button's page: false | "arp" | "chord"
  fillHeld: false,           // SEL + EDIT is holding the fill
  mirrors: [],               // emulator windows shown what the panel is shown: [{input, output}]
  lastChord: "",             // the chord the CHORD page's switch puts back
  modTimer: null,
  heldKeys: new Set(),       // keys down on the panel
  sounding: new Map(),       // key -> the kbdNoteDown id it started
  fw: null,                  // the firmware's hello: {proto, major, minor}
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
    pickedPage(t, "FILTER", [[".p-cutoff"], [".p-reson"], [".p-filtertype"]]),
    t.engineKey === "bus" ? null
      : pickedPage(t, "FILTER ENV", [[".p-envamt"], [".p-envatk"], [".p-envdec"], [".p-envsus"], [".p-envrel"]]),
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

/** The dice, the euclid ring and the chance generator. A bus plays no notes and has none. */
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
  if (ctl.arp) return arpPage();
  const list = knobPages(t);
  const at = Math.min(ctl.knobPage, list.length - 1);
  return { ...list[at], at, count: list.length };
}

/** Put the stage ALGO is on onto the track, and go to its page. */
function addStage(t) {
  const stage = ADD_STAGES[ctl.addIdx];
  if (!t || !stage) return;
  flushHistory();
  fxStageAdd(t, stage);
  markExternalEdit(`fm-1 add ${stage}`);
  // the newest row of that stage, on the first of its pages
  const pages = knobPages(t);
  let row = null;
  for (const pg of pages) if (pg.row?.dataset.fx === stage) row = pg.row;
  const at = row ? pages.findIndex(pg => pg.row === row) : -1;
  if (at >= 0) ctl.knobPage = at;
  say(`${stage} added`);
}

function knobLabel(el) {
  if (el.virt) return el.name;
  const named = CELL_NAMES.get(el);
  if (named) return named;
  const own = el.closest(".sq-fx__ctl, .sq-field, label")?.querySelector("span, label")?.textContent?.trim();
  if (own) return own;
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
    case 5: if (!!cfg.sync === up) return; cfg.sync = up; break;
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
      ["SYNC", cfg.sync ? "ON" : "FREE", null],
      ["POLAR", lfoBipolar(cfg) ? "+/-" : "+", null],
    ],
    foot: `MOD: ${m.label}`,
  };
}

/** What is on a knob, for its name on the screen: "~" an lfo, "*" a lane. */
function knobMark(t, el) {
  if (el.virt || isAct(el)) return "";
  const spec = targetsForControl(el);
  if (!spec || !t) return "";
  if (hasMod(t, spec.lfo)) return "~";
  if (spec.auto && t.automation?.[spec.auto]?.enabled) return "*";
  return "";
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

function toggleStep(i) {
  const t = activeTrack();
  if (!t || !Array.isArray(t.steps)) return;
  if (liveGeneratorOf(t)) { say("generator: steps locked"); setStatus(`"${t.name}" is playing a live generator. Switch it off to write steps`, true); return; }
  const idx = page(t) * 16 + i;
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

function onKey(key, down, vel) {
  if (down) ctl.heldKeys.add(key); else ctl.heldKeys.delete(key);
  // A note this key started is let go whatever the keys mean by now.
  if (!down && ctl.sounding.has(key)) {
    kbdNoteUp(ctl.sounding.get(key));
    ctl.sounding.delete(key);
    return;
  }
  if (!down) return;
  const white = P.WHITE_KEYS.indexOf(key), black = P.BLACK_KEYS.indexOf(key);
  if (ctl.shift) {
    if (white >= 0) { requestPatternSwitch(white); say(`pattern ${white + 1}`); }
    else selectTrack(black);
    return;
  }
  if (ctl.mode === "steps") {
    if (white < 0) selectTrack(black);
    else if (isBus(activeTrack())) say("a bus has no steps");
    else toggleStep(white);
    return;
  }
  const midi = noteForPanelKey(key);
  if (midi == null) return;
  const id = `fm1:${key}`;
  ctl.sounding.set(key, id);
  kbdNoteDown(id, midi, vel);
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
  const steps = Math.trunc(ctl.pageAcc / 2);
  if (!steps) return;
  ctl.pageAcc -= steps * 2;
  const n = knobPages(t).length;
  ctl.knobPage = Math.max(0, Math.min(n - 1, Math.min(ctl.knobPage, n - 1) + steps));
}

/** The track's pan: the position of its rack's pan stage. */
const panOf = (t) => (t ? trackControl(t, ".fx-pan-pos") : null);

function onEncoder(enc, delta) {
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
const JUMPS = { ENV: ["FILTER ENV", "FILTER", "EQ"], EDIT: ["DICE", "EUCLID", "CHANCE"] };

/** Go to the first of these pages, or from one of them to the next. */
function jumpPage(t, titles) {
  const list = knobPages(t);
  const at = typeof titles === "function" ? list.map((pg, i) => (titles(pg) ? i : -1)).filter(i => i >= 0)
    : titles.map(n => list.findIndex(pg => pg.title === n)).filter(i => i >= 0);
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
 * version of the open song, or its name box when the session has no song yet.
 */
function saveSong() {
  const btn = /** @type {HTMLButtonElement|null} */ (document.querySelector("[data-sq-save]"));
  if (!btn || btn.disabled) { say(btn ? "saving" : "sign in to save"); return; }
  const quick = btn.dataset.sqSave === "quick";
  btn.click();
  say(quick ? "saved" : "name it in the studio");
}

/** Whether the page showing is one of a shortcut button's. */
const onJump = (t, name) => !ctl.mod && !ctl.arp && JUMPS[name].includes(knobPage(t).title);

function onButton(btn, down) {
  const name = P.BUTTONS[btn];
  if (name === "SEL") { ctl.shift = down; return; }
  // Fill is SEL + EDIT, held: it ends when EDIT is let go, SEL down or not.
  if (name === "EDIT" && (ctl.fillHeld || (down && ctl.shift))) { ctl.fillHeld = down; setFill(down); return; }
  if (!down) return;
  const t = activeTrack();
  switch (name) {
    case "PLAY":
      if (ctl.shift) cueTrack(t); else document.getElementById("play")?.click();
      break;
    case "REC": toggleRecord(); break;   // not a click: the button is disabled on a phone
    case "SEQ":
      if (ctl.shift) {
        if (!t) break;
        flushHistory();
        clickOn(t, ".sq-track__solo");
        markExternalEdit("fm-1 solo");
        say(t.soloed ? "solo" : "solo off");
        break;
      }
      ctl.mode = ctl.mode === "steps" ? "keys" : "steps";
      say(ctl.mode === "steps" ? "steps: white keys" : "keys");
      break;
    case "LFO": ctl.arp = false; toggleMod(t); break;
    case "FX":                                  // the effects: each stage's pages, then ADD FX
      jumpPage(t, ctl.shift ? (pg) => pg.add === "fx" : IS_FX);
      break;
    case "ENV": case "GLO": case "EDIT": {
      if (ctl.shift) {                         // SEL + ENV / GLO: mute scenes 1 and 2
        const i = SCENE_BTNS.indexOf(name);
        tapMuteScene(i); say(`mute scene ${i + 1}`);
        markExternalEdit("fm-1 mutes");
      } else if (name === "GLO") {             // the song's scale
        ctl.mod = null;
        ctl.arp = ctl.arp === "scale" ? false : "scale";
      } else jumpPage(t, JUMPS[name]);
      break;
    }
    case "HOME":
      if (ctl.shift) { undo(); say("undo"); }
      else { ctl.mod = null; ctl.arp = false; ctl.knobPage = 0; }
      break;
    case "SAVE":
      if (ctl.shift) { redo(); say("redo"); break; }
      saveSong();
      break;
    case "ARP":
      if (ctl.shift) {
        if (!t) break;
        flushHistory();
        clickOn(t, ".sq-track__mute");
        markExternalEdit("fm-1 mute");
        say(t.muted ? "muted" : "unmuted");
        break;
      }
      ctl.mod = null;
      ctl.arp = ctl.arp === "arp" ? "chord" : ctl.arp === "chord" ? false : "arp";
      break;
    case "OCT-": case "OCT+": {
      const d = name === "OCT+" ? 1 : -1;
      if (ctl.shift) nudgeTempo(d);
      else if (ctl.mode === "steps") ctl.page = Math.max(0, Math.min(pages(t) - 1, page(t) + d));
      else ctl.oct = Math.max(-4, Math.min(4, ctl.oct + d));
      break;
    }
  }
}

function onMessage(e) {
  const m = P.parseMessage(e.data);
  if (!m) return;
  try {
    if (m.type === "key") onKey(m.key, m.down, m.vel);
    else if (m.type === "enc") onEncoder(m.enc, m.delta);
    else if (m.type === "btn") onButton(m.btn, m.down);
    else if (m.type === "master") onMaster(m.unit);
    else if (m.type === "hello") {
      const first = !ctl.fw;
      ctl.fw = m;
      if (first) {
        setStatus(m.proto === P.PROTO
          ? `fm-1 connected (firmware ${m.major}.${m.minor})`
          : `fm-1 connected, but its firmware speaks protocol ${m.proto} and this studio ${P.PROTO}: update the firmware`, m.proto !== P.PROTO);
        syncButton();
      }
    }
  } catch (err) { console.warn("fm1", err); }
  paint();                                          // the panel answers at once
}

/** A mirror's controls work as the panel's do; its hello is not the panel's. */
function onMirrorMessage(e) {
  if (P.parseMessage(e.data)?.type === "hello") return;
  onMessage(e);
}

// ---- studio -> panel ---------------------------------------------------------

function send(key, frame) {
  const sig = frame.join(",");
  if (ctl.sent.get(key) === sig) return;
  ctl.sent.set(key, sig);
  out(frame);
}

/** A frame to the panel, and to every emulator window mirroring it. */
function out(frame) {
  try { ctl.output?.send(frame); } catch (err) { console.warn("fm1 send", err); }
  for (const m of ctl.mirrors) { try { m.output.send(frame); } catch {} }
}

function text(slot, colour, s) { send(`t${slot}`, P.textFrame(slot, colour, s)); }

function paintLeds(t) {
  const { B } = P;
  let btn = 0, dimBtn = 0, keys = 0, dimKeys = 0;
  const lit = (b) => { btn += 2 ** b; };
  // With SEL held PLAY shows whether the track is cued.
  if (ctl.shift && cueActive()) { if (t?._cue) lit(B.PLAY); }
  else if (state.playing) lit(state.kbdRecord ? B.PLAY : P.LED_PLAY_GREEN);
  else dimBtn += 2 ** B.PLAY;
  if (state.kbdRecord) lit(B.REC);
  if (ctl.mode === "steps") lit(B.SEQ); else dimBtn += 2 ** B.SEQ;
  if (ctl.shift) lit(B.SEL);
  // ENV and EDIT are lit on their pages; with SEL held they and GLO show
  // what SEL makes them: the fill, and mute scenes 1 and 2.
  if (ctl.shift ? state.fill : state.fill || onJump(t, "EDIT")) lit(B.EDIT);
  const here = !ctl.mod && !ctl.arp ? knobPage(t) : null;
  if (here && IS_FX(here)) lit(B.FX); else if (fxRows(t).length) dimBtn += 2 ** B.FX;
  if (here && here.at === 0) lit(B.HOME);
  if (modInfo(t)) lit(B.LFO);
  else if (t && Object.values(t.lfoConfig || {}).some(c => c?.enabled)) dimBtn += 2 ** B.LFO;
  if (ctl.shift) SCENE_BTNS.forEach((n, i) => {
    if (state._muteScene === i) lit(B[n]);
    else if (state.muteScenes?.[i]) dimBtn += 2 ** B[n];
  });
  else {
    if (onJump(t, "ENV")) lit(B.ENV);
    if (ctl.arp === "scale") lit(B.GLO);
    else if (state.scale?.active) dimBtn += 2 ** B.GLO;
  }
  if (ctl.arp && ctl.arp !== "scale") lit(B.ARP);
  else if (state.kbdChordType) dimBtn += 2 ** B.ARP;
  if (ctl.mode === "steps") {
    if (page(t) > 0) lit(B["OCT-"]);
    if (page(t) < pages(t) - 1) lit(B["OCT+"]);
  } else {
    if (ctl.oct < 0) lit(B["OCT-"]);
    if (ctl.oct > 0) lit(B["OCT+"]);
  }

  const list = tracks();
  const trackKeys = () => {
    P.BLACK_KEYS.forEach((k, i) => {
      if (!list[i]) return;
      if (list[i] === t) keys += 2 ** k; else dimKeys += 2 ** k;
    });
  };
  if (ctl.shift) {
    P.WHITE_KEYS.forEach((k, i) => {
      if (i === state.activePattern) keys += 2 ** k;
      else if (isPatternNonEmpty(i)) dimKeys += 2 ** k;
    });
    trackKeys();
  } else if (ctl.mode === "steps") {
    const base = page(t) * 16, len = trackLen(t);
    const head = state.playing && t ? t._nowIdx : -1;
    P.WHITE_KEYS.forEach((k, i) => {
      const idx = base + i;
      if (idx >= len) return;
      const on = !!t.steps?.[idx];
      // The playing step shows as the opposite of what it holds, so the
      // playhead reads on a full row and on an empty one.
      if (idx === head ? !on : on) keys += 2 ** k;
      else if (!on && anchorCovering(t, idx) >= 0) dimKeys += 2 ** k;
    });
    trackKeys();
  } else {
    // Dim: the Cs, or with the scale on the white keys that play its root.
    const iv = scaleIntervals();
    for (let k = 0; k < P.NKEYS; k++) {
      const deg = iv ? scaleDegreeOf(k) : null;
      const isRoot = iv ? deg != null && ((deg % iv.length) + iv.length) % iv.length === 0
                        : (P.KEY_NOTE0 + k) % 12 === 0;
      if (ctl.heldKeys.has(k) && !(iv && deg == null)) keys += 2 ** k;
      else if (isRoot) dimKeys += 2 ** k;
    }
  }
  send("leds", P.ledsFrame({ btn, keys, dimBtn, dimKeys }));
}

function paintScreen(t) {
  const { SLOT, COL } = P;
  const bpm = Math.round(Number(/** @type {HTMLInputElement|null} */ (document.getElementById("bpm"))?.value) || 0);
  text(SLOT.TITLE, t?.muted ? COL.GRAY : COL.WHITE, t ? (t.muted ? "(m) " : "") + (t._cue && cueActive() ? "(c) " : "") + (t.name || "track") : "no track");
  text(SLOT.ENGINE, COL.AMB, t ? (engineByKey(t.engineKey)?.label || t.engineKey || "") : "");
  text(SLOT.INFO, COL.GRAY, `P${(t ? trackSlot(t) : state.activePattern) + 1}  ${bpm}`);

  let mode;
  if (ctl.shift) mode = "SHIFT";
  else if (ctl.mode === "steps") {
    const a = page(t) * 16 + 1, len = trackLen(t);
    mode = `STEPS ${a}-${Math.min(a + 15, len)} OF ${len}`;
  } else {
    // With the scale on the keys are its degrees, so the line names the scale.
    mode = scaleIntervals()
      ? `KEYS ${NOTE_NAMES[state.scale.root | 0] ?? ""} ${state.scale.mode}`
      : `KEYS ${noteName(P.KEY_NOTE0 + 12 * ctl.oct)}-${noteName(P.KEY_NOTE0 + 26 + 12 * ctl.oct)}`;
    if (state.kbdChordType) mode += ` ${state.kbdChordType}`;
  }
  text(SLOT.MODE, ctl.shift ? COL.WHITE : COL.HI, mode);
  text(SLOT.STATE, state.kbdRecord ? COL.WHITE : state.playing ? COL.HI : COL.DIM,
    state.kbdRecord ? "REC" : state.playing ? "PLAY" : "STOP");

  const units = [], pg = knobPage(t);
  const m = modInfo(t), mp = m ? modCells(m) : null;
  for (let i = 0; i < NKNOB; i++) {
    if (mp && i > 0) {
      const [name, value, unit] = mp.cells[i];
      text(SLOT.NAME0 + i, i === 1 && m.kind !== "none" ? COL.WHITE : COL.GRAY, name);
      text(SLOT.VALUE0 + i, COL.HI, value);
      units.push(unit);
      continue;
    }
    if (ctl.shift && i < 3) {
      text(SLOT.NAME0 + i, COL.WHITE, SHIFT_NAMES[i]);
      const pan = i === 0 ? panOf(t) : null;
      const pre = i === 2 ? presetSelect(t) : null;
      text(SLOT.VALUE0 + i, COL.HI, i === 0 ? (pan ? knobText(pan) : "-") : i === 1 ? String(state.activePattern + 1) : pre ? knobText(pre) : "-");
      units.push(pan ? knobUnit(pan) : null);
      continue;
    }
    if (i === 0) {                            // SELECT: where the pager is
      // The cell is named for the page it is on: the fx stage on an fx page.
      const over = mp ? "MOD" : pg.arp ? pg.title : "";
      text(SLOT.NAME0, COL.WHITE, (over || pg.title || "PAGE").toUpperCase().slice(0, 10));
      text(SLOT.VALUE0, COL.HI, over ? "" : `${pg.at + 1}/${pg.count}`);
      units.push(over || pg.count < 2 ? null : pg.at / (pg.count - 1));
      continue;
    }
    if (pg.sample && i < 3) {
      const list = sampleList(t), x = list[sampleAt(t)], kits = list[0]?.kit != null, k = i - 1;
      text(SLOT.NAME0 + i, COL.GRAY, k ? (kits ? "KIT" : "") : "SAMPLE");
      text(SLOT.VALUE0 + i, COL.HI, k ? kitName(x) : x ? x.label : "own file");
      units.push(null);
      continue;
    }
    if (pg.add && i < 3) {
      const kinds = pg.add === "track" ? addKinds() : null, k = i - 1;
      text(SLOT.NAME0 + i, COL.GRAY, k ? "ADD" : kinds ? "KIND" : "STAGE");
      text(SLOT.VALUE0 + i, COL.HI, k ? "TURN >" : kinds ? kinds[Math.min(ctl.addTrackIdx, kinds.length - 1)].label : ADD_STAGES[ctl.addIdx]);
      units.push(null);
      continue;
    }
    const el = pg.els[i];
    if (!el) { text(SLOT.NAME0 + i, COL.DIM, pg.add || pg.sample ? "" : "-"); text(SLOT.VALUE0 + i, COL.DIM, ""); units.push(null); continue; }
    const mark = knobMark(t, el);
    text(SLOT.NAME0 + i, mark ? COL.WHITE : COL.GRAY, mark + knobLabel(el));
    text(SLOT.VALUE0 + i, COL.HI, knobText(el));
    units.push(knobUnit(el));
  }
  send("knobs", P.knobsFrame(units));

  const len = Math.min(trackLen(t), P.STEPS_MAX), states = [];
  for (let i = 0; i < len; i++) {
    if (t.steps?.[i]) states.push((t.velocities?.[i] ?? 0.8) > 0.6 && t.accents?.has?.(i) ? P.STEP.ACCENT : P.STEP.ON);
    else states.push(anchorCovering(t, i) >= 0 ? P.STEP.TIE : P.STEP.OFF);
  }
  send("steps", P.stepsFrame(states, state.playing && t ? t._nowIdx : null, ctl.mode === "steps" && !ctl.shift ? page(t) * 16 : null));

  let foot = ctl.toast && performance.now() < ctl.toastUntil ? ctl.toast : "";
  if (!foot) {
    foot = ctl.shift ? "KEYS: PATTERN/TRACK" : mp ? mp.foot : `FX: ${pg.title} ${pg.at + 1}/${pg.count}`;
  }
  text(SLOT.FOOT, ctl.toast && foot === ctl.toast ? COL.WHITE : COL.DIM, foot);
}

function paint() {
  if (!ctl.output) return;
  const now = performance.now();
  // The panel forgets everything it was told after HOST_TIMEOUT_MS without a
  // hello (a throttled tab), so after a long gap everything is said again.
  if (now - ctl.lastPaint > P.HOST_TIMEOUT_MS - 500) ctl.sent.clear();
  ctl.lastPaint = now;
  if (now - ctl.lastHello >= HELLO_MS || !ctl.sent.size) {
    ctl.lastHello = now;
    out(P.helloFrame());
  }
  const t = activeTrack();
  try { paintLeds(t); paintScreen(t); } catch (err) { console.warn("fm1 paint", err); }
}

// ---- the connection ----------------------------------------------------------

function releaseAll() {
  for (const id of ctl.sounding.values()) kbdNoteUp(id);
  ctl.sounding.clear();
  ctl.heldKeys.clear();
  if (ctl.shift) ctl.shift = false;
  if (ctl.fillHeld) { ctl.fillHeld = false; setFill(false); }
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

function findPorts() {
  const pick = (ports) => { for (const p of ports?.values() || []) if (P.isFm1Port(p.name) && p.state !== "disconnected") return p; return null; };
  // A real FM-1 on USB first, else an emulated one.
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
  ctl.sent.clear();
  if (input) input.onmidimessage = onMessage;
  if (input) setStatus(input.emulator ? "fm-1: the emulator is connected" : output ? "fm-1 found, waiting for its firmware to answer" : "fm-1 found (input only: its lights and screen stay its own)");
  else setStatus(REAL_DEVICE ? `fm-1: no FM-1 on USB. Plug it in, or open the emulator at ${EMU_URL}. It connects by itself`
    : "fm-1 (alpha): press Switch on in the emulator window. It connects by itself");
  syncButton();
  paint();
}

function syncButton() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(ctl.on && !!ctl.input));
  btn.classList.toggle("is-waiting", ctl.on && !ctl.input);
  btn.title = !ctl.on ? (REAL_DEVICE ? `use an M-VAVE FM-1 running seqbaby's firmware as the controller (USB, Chrome or Edge), or an emulated one (right-click opens it)`
      : "alpha: an emulated M-VAVE FM-1 as the studio's controller. click opens it in a window and connects (a real FM-1 on USB is not switched on yet)")
    : !ctl.input ? (REAL_DEVICE ? "fm-1: waiting for an FM-1 on USB or the emulator. click to stop looking" : "fm-1: waiting for the emulator window. click to stop looking")
    : ctl.input.emulator ? "fm-1 emulator connected. click to disconnect"
    : ctl.fw ? `fm-1 connected (firmware ${ctl.fw.major}.${ctl.fw.minor}). click to disconnect`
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
    mirrors: ctl.mirrors.length,
    cued: state.tracks.filter(t => t._cue).map(t => t.name),
    arpPage: ctl.arp || null,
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
  btn.addEventListener("click", () => { if (ctl.on) disconnectFm1(); else connectFm1(); });
  // The keyboard's track picked anywhere else takes the panel off a bus.
  window.addEventListener("seqbaby:activetrack", () => { ctl.busId = null; });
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
