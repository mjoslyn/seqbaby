// The M-VAVE FM-1 as the studio's controller, running seqbaby's firmware
// (firmware/fm1). The firmware is a thin panel: every key, button and encoder
// arrives here as its own MIDI event, and the lights and the screen show what
// this module last sent. So what a control MEANS is decided here, and a new
// mode is an edit to this file, not a firmware flash. fm1Proto.js is the wire.
//
//   keys      keys mode: notes on the keyboard's track (velocity, record)
//             steps mode (SEQ): the 16 white keys are 16 steps, the black keys tracks
//             SEL held: the white keys are patterns 1..16, the black keys tracks
//   encoders  a page of seven knobs. SOUND: vol, cutoff, reson and the four
//             sliders. Then a page per fx stage on the track, in chain order
//             (the stage's own knobs, as its row draws them), and ADD FX
//             (SELECT picks a stage, a turn of ALGO to the right adds it)
//             SEL held: SELECT track, ALGO pattern, PRESET tempo; the rest fine
//             MOD (the LFO button, on the knob turned last): that knob's lfo,
//             SELECT on / off, ALGO shape, PRESET amount, K1 length (or rate),
//             K2 phase, K3 sync, K4 polarity. On a knob with an automation
//             lane: SELECT the lane on / off, a turn of ALGO to the left removes it
//   buttons   PLAY, REC, SEQ (steps mode), SEL (shift), FX (the next knob page;
//             with SEL: the one before), EDIT (fill, held),
//             ENV GLO (mute scenes 1 and 2; with SEL: store),
//             LFO (the MOD page of the knob turned last; again, or FX, leaves it),
//             HOME / SAVE (track before / after; with SEL: undo / redo),
//             ARP (mute the track; with SEL: solo), OCT- / OCT+ (octave, or step page)
//   voice     the FM-1 carries a hexop of its own (firmware/fm1/app/dsp/hexop.c).
//             SEL + REC: the keyboard's track is played by it instead of by
//             the studio (its notes sent as MIDI; a hexop track's patch too)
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
import { trackControl, targetsForControl, trackForControl, hasMod, hasMacroOn, refreshParamIndicators } from "./paramTargets.js";
import { canModulate, syncLFO, freshLfoEntry, lfoBipolar, lfoPhase, lfoEuclid, lfoRateLabel } from "./lfo.js";
import { anchorCovering, removeNote, startNote } from "./track.js";
import { renderStepGrid } from "./stepGrid.js";
import { liveGeneratorOf } from "./stepSource.js";
import { setFill, tapMuteScene, storeMuteScene } from "./perform.js";
import { flushHistory, markExternalEdit, undo, redo } from "./history.js";
import { setStatus } from "./dom.js";
import { fxStageAdd, renderModPanel, renderAutomationPanel } from "./render.js";
import { FX_STAGE_KEYS, LFO_DIVS, lfoDivIndex, rateToSlider, sliderToRate } from "./constants.js";
import { engineByKey } from "./catalog.js";

const PREF_KEY = "seqbaby.fm1.v1";
const PAINT_MS = 33;
const HELLO_MS = 1000;

/** The SOUND page: the seven encoders' controls on the active track, by class. */
const KNOB_SEL = [".p-vol", ".p-cutoff", ".p-reson", ".p-harm", ".p-timb", ".p-morph", ".p-decay"];
const NKNOB = KNOB_SEL.length;
const ADD_STAGES = FX_STAGE_KEYS.slice().sort();
const SCENE_BTNS = ["ENV", "GLO"];
const MOD_SHAPES = [["sine", "SINE"], ["triangle", "TRI"], ["sawtooth", "SAW"], ["square", "SQUARE"], ["randsq", "RND SQ"], ["euclid", "EUCLID"]];
const MOD_NAMES = ["LFO", "SHAPE", "AMOUNT", "LENGTH", "PHASE", "SYNC", "POLAR"];
const SHIFT_NAMES = ["TRACK", "PATTERN", "BPM"];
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
  addIdx: 0,                 // the ADD FX page: which stage SELECT is on
  last: null,                // the knob an encoder turned last
  mod: null,                 // the MOD page: the knob it is about
  modTimer: null,
  voice: false,              // the FM-1's own voice plays the keyboard's track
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
function tracks() { return state.tracks.filter(t => inSong(t) && t.engineKey !== "bus"); }

function activeTrack() {
  const list = tracks();
  return list.find(t => t.id === state.activeTrackId) || list[0] || null;
}

function trackLen(t) { return t ? (t.length || t.steps?.length || 0) : 0; }
function pages(t) { return Math.max(1, Math.ceil(Math.min(trackLen(t), P.STEPS_MAX) / 16)); }
function page(t) { return Math.min(ctl.page, pages(t) - 1); }

function soundKnob(t, i) {
  const el = t ? trackControl(t, KNOB_SEL[i]) : null;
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
const FX_ENC = [3, 4, 5, 6, 0, 1, 2];

/** n controls laid out on the encoders, KNOB 1..4 first. */
function onEncoders(els) {
  const at = new Array(NKNOB).fill(null);
  els.slice(0, NKNOB).forEach((el, i) => { at[FX_ENC[i]] = el; });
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
  if (els.length <= NKNOB) { out.push({ title, els: onEncoders(els) }); return; }
  const kids = [...node.children].filter(c => liveControls(c, top).length);
  if (kids.length > 1 && kids.some(c => liveControls(c, top).length > 1)) {
    for (const c of kids) panelPages(c, top, title, out);
    return;
  }
  const n = Math.ceil(els.length / NKNOB), per = Math.ceil(els.length / n);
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
  out.push(...instrumentPages(t));
  for (const row of fxRows(t)) {
    const els = [...row.querySelectorAll('input[type="range"]')].filter(el => !el.closest("[hidden]") || el.closest("[hidden]").contains(row));
    if (els.length) out.push({ title: rowTitle(row), els: onEncoders(els), row });
  }
  if (t) out.push({ title: "ADD FX", els: [], add: true });
  return out;
}

function knobPage(t) {
  const list = knobPages(t);
  const at = Math.min(ctl.knobPage, list.length - 1);
  return { ...list[at], at, count: list.length };
}

/** Put the stage SELECT is on onto the track, and go to its page. */
function addStage(t) {
  const stage = ADD_STAGES[ctl.addIdx];
  if (!t || !stage) return;
  flushHistory();
  fxStageAdd(t, stage);
  markExternalEdit(`fm-1 add ${stage}`);
  let at = -1;
  knobPages(t).forEach((pg, i) => { if (pg.row?.dataset.fx === stage) at = i; });
  if (at >= 0) ctl.knobPage = at;
  say(`${stage} added`);
}

function knobLabel(el) {
  const own = el.closest(".sq-fx__ctl, .sq-field, label")?.querySelector("span, label")?.textContent?.trim();
  if (own) return own;
  // A bare select is named by the row label before it; a grid cell by its key.
  const prev = el.previousElementSibling;
  if (prev && /(__|-)lbl\b/.test(prev.className || "")) return prev.textContent.trim();
  const key = [...el.classList].find(c => c.startsWith("p-"))?.slice(2) || "";
  return key.replace(/^(brt|gt|ldr|sge|hlo|lnc|sng|drn|sub|orc|bs|sb|d\d|d(?=lfo)|v(?=[a-z]{4}))/, "") || (el.tagName === "SELECT" ? "pick" : "");
}

const isPick = (el) => el.tagName === "SELECT" || el.type === "checkbox";

function knobUnit(el) {
  if (el.type === "checkbox") return el.checked ? 1 : 0;
  if (el.tagName === "SELECT") return el.options.length > 1 ? Math.max(0, el.selectedIndex) / (el.options.length - 1) : 0;
  const min = Number(el.min === "" ? 0 : el.min), max = Number(el.max === "" ? 1 : el.max);
  return max > min ? (Number(el.value) - min) / (max - min) : 0;
}

function knobText(el) {
  if (el.type === "checkbox") return el.checked ? "on" : "off";
  if (el.tagName === "SELECT") return (el.selectedOptions[0]?.textContent || el.value || "").trim().replace(/\u2190/g, "<");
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
    if (enc === 0) m.lane.enabled = up;
    else if (enc === 1 && !up) { delete t.automation[m.key]; say("lane removed"); }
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
    case 0: if (cfg.enabled === up) return; cfg.enabled = up; break;
    case 1: {
      const at = Math.max(0, MOD_SHAPES.findIndex(([v]) => v === cfg.type));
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
    cells[0] = ["LANE", m.lane.enabled ? "ON" : "OFF", null];
    cells[1] = ["REMOVE", "< TURN", null];
    return { cells, foot: `AUT: ${m.label}` };
  }
  if (m.kind === "pad") { cells[0] = ["PAD", "OWNS IT", null]; return { cells, foot: `MOD: ${m.label}` }; }
  if (m.kind === "none") {
    cells[0] = ["LFO", "NONE", null];
    return { cells, foot: m.auto ? "REC + TURN: AUTOMATE" : `MOD: ${m.label}` };
  }
  const cfg = m.cfg;
  const shape = MOD_SHAPES.find(([v]) => v === cfg.type)?.[1] || String(cfg.type || "");
  return {
    cells: [
      ["LFO", cfg.enabled ? "ON" : "OFF", null],
      ["SHAPE", shape, null],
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
    if (white >= 0) toggleStep(white);
    else selectTrack(black);
    return;
  }
  const midi = P.KEY_NOTE0 + key + 12 * ctl.oct;
  if (midi < 0 || midi > 127) return;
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
  if (isPick(el)) { turnPick(el, delta); return; }
  const min = Number(el.min === "" ? 0 : el.min), max = Number(el.max === "" ? 1 : el.max);
  const span = max - min;
  const step = Number(el.step) > 0 ? Number(el.step) : span / 100;
  // The unquantised value is kept between detents, or small turns of a coarse
  // control each round back to where they began.
  let acc = ctl.acc.get(el);
  if (acc == null || Math.abs(acc - Number(el.value)) > step) acc = Number(el.value);
  acc = Math.max(min, Math.min(max, acc + delta * span / (fine ? 400 : 100)));
  ctl.acc.set(el, acc);
  if (el._knob) writeKnobValue(el, acc);
  else { el.value = String(acc); el.dispatchEvent(new Event("input", { bubbles: true })); }
}

function onEncoder(enc, delta) {
  const mod = modInfo(activeTrack());
  if (mod) { modTurn(activeTrack(), mod, enc, delta, ctl.shift); return; }
  if (ctl.shift && enc < 3) {
    if (enc === 0) stepTrack(Math.sign(delta));
    else if (enc === 1) {
      const to = Math.max(0, Math.min(31, state.activePattern + Math.sign(delta)));
      if (to !== state.activePattern) requestPatternSwitch(to);
    } else {
      const bpm = /** @type {HTMLInputElement|null} */ (document.getElementById("bpm"));
      if (!bpm) return;
      const v = Math.max(Number(bpm.min) || 40, Math.min(Number(bpm.max) || 240, Math.round(Number(bpm.value) || 120) + delta));
      bpm.value = String(v);
      bpm.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  const t = activeTrack(), pg = knobPage(t);
  if (pg.add) {
    if (enc === 0) ctl.addIdx = Math.max(0, Math.min(ADD_STAGES.length - 1, ctl.addIdx + Math.sign(delta)));
    else if (enc === 1 && delta > 0) addStage(t);
    return;
  }
  const el = pg.els[enc];
  if (el) { if (!isPick(el)) ctl.last = el; turnKnob(el, delta, ctl.shift); }
}

function clickOn(t, sel) { trackControl(t, sel)?.click(); }

function onButton(btn, down) {
  const name = P.BUTTONS[btn];
  if (name === "SEL") { ctl.shift = down; return; }
  if (name === "EDIT") { setFill(down); return; }
  if (!down) return;
  const t = activeTrack();
  switch (name) {
    case "PLAY": document.getElementById("play")?.click(); break;
    case "REC":
      if (ctl.shift) setDeviceVoice(!ctl.voice);
      else document.getElementById("kbd-record")?.click();
      break;
    case "SEQ":
      ctl.mode = ctl.mode === "steps" ? "keys" : "steps";
      say(ctl.mode === "steps" ? "steps: white keys" : "keys");
      break;
    case "LFO": toggleMod(t); break;
    case "FX": {
      if (ctl.mod) { ctl.mod = null; break; }
      const n = knobPages(t).length;
      ctl.knobPage = (Math.min(ctl.knobPage, n - 1) + (ctl.shift ? n - 1 : 1)) % n;
      break;
    }
    case "ENV": case "GLO": {
      const i = SCENE_BTNS.indexOf(name);
      if (ctl.shift) { storeMuteScene(i); say(`scene ${i + 1} stored`); }
      else { tapMuteScene(i); say(`mute scene ${i + 1}`); }
      markExternalEdit("fm-1 mutes");
      break;
    }
    case "HOME": if (ctl.shift) { undo(); say("undo"); } else stepTrack(-1); break;
    case "SAVE": if (ctl.shift) { redo(); say("redo"); } else stepTrack(1); break;
    case "ARP":
      if (!t) break;
      flushHistory();
      clickOn(t, ctl.shift ? ".sq-track__solo" : ".sq-track__mute");
      markExternalEdit(ctl.shift ? "fm-1 solo" : "fm-1 mute");
      break;
    case "OCT-": case "OCT+": {
      const d = name === "OCT+" ? 1 : -1;
      if (ctl.mode === "steps") ctl.page = Math.max(0, Math.min(pages(t) - 1, page(t) + d));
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
    else if (m.type === "hello") {
      const first = !ctl.fw;
      ctl.fw = m;
      if (!m.voice && ctl.voice) setDeviceVoice(false);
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

// ---- studio -> panel ---------------------------------------------------------

function send(key, frame) {
  const sig = frame.join(",");
  if (ctl.sent.get(key) === sig) return;
  ctl.sent.set(key, sig);
  try { ctl.output?.send(frame); } catch (err) { console.warn("fm1 send", err); }
}

function text(slot, colour, s) { send(`t${slot}`, P.textFrame(slot, colour, s)); }

function paintLeds(t) {
  const { B } = P;
  let btn = 0, dimBtn = 0, keys = 0, dimKeys = 0;
  const lit = (b) => { btn += 2 ** b; };
  if (state.playing) lit(state.kbdRecord ? B.PLAY : P.LED_PLAY_GREEN);
  else dimBtn += 2 ** B.PLAY;
  if (state.kbdRecord) lit(B.REC);
  if (ctl.mode === "steps") lit(B.SEQ); else dimBtn += 2 ** B.SEQ;
  if (ctl.shift) lit(B.SEL);
  if (state.fill) lit(B.EDIT);
  if (knobPage(t).at > 0) lit(B.FX); else dimBtn += 2 ** B.FX;
  if (modInfo(t)) lit(B.LFO);
  else if (t && Object.values(t.lfoConfig || {}).some(c => c?.enabled)) dimBtn += 2 ** B.LFO;
  SCENE_BTNS.forEach((n, i) => {
    if (state._muteScene === i) lit(B[n]);
    else if (state.muteScenes?.[i]) dimBtn += 2 ** B[n];
  });
  if (t?.muted) lit(B.ARP);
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
    const root = state.scale?.active ? (state.scale.root | 0) : 0;
    for (let k = 0; k < P.NKEYS; k++) {
      if (ctl.heldKeys.has(k)) keys += 2 ** k;
      else if ((((P.KEY_NOTE0 + k) % 12) + 12) % 12 === root) dimKeys += 2 ** k;
    }
  }
  send("leds", P.ledsFrame({ btn, keys, dimBtn, dimKeys }));
}

function paintScreen(t) {
  const { SLOT, COL } = P;
  const bpm = Math.round(Number(/** @type {HTMLInputElement|null} */ (document.getElementById("bpm"))?.value) || 0);
  text(SLOT.TITLE, COL.WHITE, t ? (t.name || "track") : "no track");
  text(SLOT.ENGINE, COL.AMB, ctl.voice ? "> fm-1 hexop" : t ? (engineByKey(t.engineKey)?.label || t.engineKey || "") : "");
  text(SLOT.INFO, COL.GRAY, `P${(t ? trackSlot(t) : state.activePattern) + 1}  ${bpm}`);

  let mode;
  if (ctl.shift) mode = "SHIFT";
  else if (ctl.mode === "steps") {
    const a = page(t) * 16 + 1, len = trackLen(t);
    mode = `STEPS ${a}-${Math.min(a + 15, len)} OF ${len}`;
  } else mode = `KEYS ${noteName(P.KEY_NOTE0 + 12 * ctl.oct)}-${noteName(P.KEY_NOTE0 + 26 + 12 * ctl.oct)}`;
  text(SLOT.MODE, ctl.shift ? COL.WHITE : COL.HI, mode);
  text(SLOT.STATE, state.kbdRecord ? COL.WHITE : state.playing ? COL.HI : COL.DIM,
    state.kbdRecord ? "REC" : state.playing ? "PLAY" : "STOP");

  const units = [], pg = knobPage(t);
  const m = modInfo(t), mp = m ? modCells(m) : null;
  for (let i = 0; i < NKNOB; i++) {
    if (mp) {
      const [name, value, unit] = mp.cells[i];
      text(SLOT.NAME0 + i, i === 0 && m.kind !== "none" ? COL.WHITE : COL.GRAY, name);
      text(SLOT.VALUE0 + i, COL.HI, value);
      units.push(unit);
      continue;
    }
    if (ctl.shift && i < 3) {
      text(SLOT.NAME0 + i, COL.WHITE, SHIFT_NAMES[i]);
      const list = tracks();
      text(SLOT.VALUE0 + i, COL.HI, i === 0 ? `${list.indexOf(t) + 1}/${list.length}` : i === 1 ? String(state.activePattern + 1) : String(bpm));
      units.push(null);
      continue;
    }
    if (pg.add && i < 2) {
      text(SLOT.NAME0 + i, COL.GRAY, i ? "ADD" : "STAGE");
      text(SLOT.VALUE0 + i, COL.HI, i ? "TURN >" : ADD_STAGES[ctl.addIdx]);
      units.push(null);
      continue;
    }
    const el = pg.els[i];
    if (!el) { text(SLOT.NAME0 + i, COL.DIM, pg.add ? "" : "-"); text(SLOT.VALUE0 + i, COL.DIM, ""); units.push(null); continue; }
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
    try { ctl.output.send(P.helloFrame()); } catch (err) { console.warn("fm1 hello", err); }
  }
  const t = activeTrack();
  try { syncDeviceVoice(t); paintLeds(t); paintScreen(t); } catch (err) { console.warn("fm1 paint", err); }
}

// ---- the voice in the FM-1 ---------------------------------------------------
// The firmware carries a hexop (a port of hexop.js) and plays the notes it is
// sent. With `ctl.voice` on, the keyboard's track is played there: its voice's
// own hit / noteOn / noteOff are stood in for by ones that send MIDI, so the
// transport, the computer keys, the piano roll and the FM-1's keys all reach
// it with no code of their own, and the studio's voice for that track makes no
// sound. A hexop track's panel goes with it as a patch, again whenever it
// changes; any other track is played on whatever patch the FM-1 has. A
// prototype: notes leave on a timer, so they are a few ms loose against the
// studio's own tracks, and the track's filter, rack and mods are not in the
// FM-1's sound.

const dev = { voice: null, own: null, timers: new Set() };
const VOICE_METHODS = ["hit", "noteOn", "noteOff", "silence"];

function midiOut(bytes) { try { ctl.output?.send(bytes); } catch (err) { console.warn("fm1 midi", err); } }

/** Run `fn` when audio time `time` comes round. */
function atAudioTime(time, fn) {
  const ms = ((Number(time) || 0) - (state.audioCtx?.currentTime ?? 0)) * 1000;
  if (ms <= 2) { fn(); return; }
  const id = setTimeout(() => { dev.timers.delete(id); fn(); }, ms);
  dev.timers.add(id);
}

const midiNote = (n) => clamp(Math.round(n), 0, 127);
const noteOn = (n, time, vel) => atAudioTime(time, () => midiOut([0x90, midiNote(n), clamp(Math.round((vel ?? 1) * 127), 1, 127)]));
const noteOff = (n, time) => atAudioTime(time, () => midiOut([0x80, midiNote(n), 0]));

function allNotesOff() {
  for (const id of dev.timers) clearTimeout(id);
  dev.timers.clear();
  midiOut([0xB0, P.NOTE_ALL_OFF_CC, 0]);
}

function unhookVoice() {
  const v = dev.voice;
  if (!v) return;
  for (const k of VOICE_METHODS) {
    if (dev.own[k]) v[k] = dev.own[k]; else delete v[k];
  }
  dev.voice = dev.own = null;
  allNotesOff();
}

function hookVoice(v) {
  dev.voice = v;
  dev.own = Object.fromEntries(VOICE_METHODS.map(k => [k, Object.prototype.hasOwnProperty.call(v, k) ? v[k] : null]));
  const silence = v.silence;
  v.hit = (n, time, dur, vel) => { noteOn(n, time, vel); noteOff(n, (Number(time) || 0) + Math.max(0.01, Number(dur) || 0.1)); };
  v.noteOn = (n, time, vel) => noteOn(n, time, vel);
  v.noteOff = (n, time) => noteOff(n, time);
  v.silence = function (...a) { allNotesOff(); return silence?.apply(this, a); };
}

/** Each paint: the keyboard's track's voice is the hooked one, and the FM-1 has its patch. */
function syncDeviceVoice(t) {
  const v = ctl.voice && ctl.output ? (t?.voice ?? null) : null;
  if (v !== dev.voice) {
    unhookVoice();
    if (v) hookVoice(v);
  }
  if (v && t.engineKey === "dm:hexop") send("patch", P.patchFrame(t.params));
}

/** Switch the FM-1's own voice on or off for the keyboard's track. */
export function setDeviceVoice(on) {
  on = !!on;
  if (on && !ctl.fw?.voice) {
    setStatus(ctl.output ? "this fm-1's firmware has no voice in it: update the firmware" : "connect the fm-1 first", true);
    return false;
  }
  ctl.voice = on;
  ctl.sent.delete("patch");
  syncDeviceVoice(activeTrack());
  say(on ? "fm-1 plays this track" : "studio plays this track");
  setStatus(on ? "the fm-1's own hexop plays the keyboard's track" : "the studio plays the keyboard's track again");
  return true;
}

// ---- the connection ----------------------------------------------------------

function releaseAll() {
  for (const id of ctl.sounding.values()) kbdNoteUp(id);
  ctl.sounding.clear();
  ctl.heldKeys.clear();
  if (ctl.shift) ctl.shift = false;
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
 * Alpha: the emulator only. A real FM-1 on USB is switched off until the
 * firmware has been run on one, so nothing here asks for MIDI.
 */
const REAL_DEVICE = false;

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
  if (input === ctl.input && output === ctl.output) return;
  if (ctl.input) ctl.input.onmidimessage = null;
  releaseAll();
  ctl.voice = false;
  unhookVoice();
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
    // The FM-1's own voice: whether it plays the keyboard's track, and what it
    // last said it costs ({cpu %, xruns, voices}, once a second).
    voice: ctl.voice, load: ctl.fw?.voice ?? null, shift: ctl.shift, oct: ctl.oct, page: ctl.page, knobPage: ctl.knobPage,
    // The knob pages of the keyboard's track, each encoder's control by name.
    pages: knobPages(activeTrack()).map(pg => ({ title: pg.title, knobs: pg.els.map(el => el ? knobLabel(el) : null) })) };
}

/** Wire the transport's fm-1 button; reconnect by itself when MIDI was already allowed. */
export function initFm1() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  if (typeof navigator === "undefined" || typeof BroadcastChannel === "undefined") { btn.hidden = true; return; }
  btn.addEventListener("click", () => { if (ctl.on) disconnectFm1(); else connectFm1(); });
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
