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
//   buttons   PLAY, REC, SEQ (steps mode), SEL (shift), FX (the next knob page;
//             with SEL: the one before), EDIT (fill, held),
//             ENV LFO GLO (mute scenes 1..3; with SEL: store),
//             HOME / SAVE (track before / after; with SEL: undo / redo),
//             ARP (mute the track; with SEL: solo), OCT- / OCT+ (octave, or step page)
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
import { trackControl } from "./paramTargets.js";
import { anchorCovering, removeNote, startNote } from "./track.js";
import { renderStepGrid } from "./stepGrid.js";
import { liveGeneratorOf } from "./stepSource.js";
import { setFill, tapMuteScene, storeMuteScene } from "./perform.js";
import { flushHistory, markExternalEdit, undo, redo } from "./history.js";
import { setStatus } from "./dom.js";
import { fxStageAdd } from "./render.js";
import { FX_STAGE_KEYS } from "./constants.js";
import { engineByKey } from "./catalog.js";

const PREF_KEY = "seqbaby.fm1.v1";
const PAINT_MS = 33;
const HELLO_MS = 1000;

/** The SOUND page: the seven encoders' controls on the active track, by class. */
const KNOB_SEL = [".p-vol", ".p-cutoff", ".p-reson", ".p-harm", ".p-timb", ".p-morph", ".p-decay"];
const NKNOB = KNOB_SEL.length;
const ADD_STAGES = FX_STAGE_KEYS.slice().sort();
const SCENE_BTNS = ["ENV", "LFO", "GLO"];
const SHIFT_NAMES = ["TRACK", "PATTERN", "BPM"];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (m) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

const ctl = {
  access: null, input: null, output: null,
  on: false,                 // the user asked for the controller
  mode: "keys",              // "keys" | "steps"
  shift: false,              // SEL held
  oct: 0,                    // keys mode: octaves up or down
  page: 0,                   // steps mode: which sixteen
  knobPage: 0,               // which page of knobs the encoders are on
  addIdx: 0,                 // the ADD FX page: which stage SELECT is on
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

/**
 * The knob pages of a track: SOUND, one per fx stage on it, ADD FX.
 * @returns {Array<{title: string, els: Array<HTMLInputElement|null>, add?: boolean}>}
 */
function knobPages(t) {
  const out = [{ title: "SOUND", els: KNOB_SEL.map((_, i) => soundKnob(t, i)) }];
  for (const row of fxRows(t)) {
    const els = [...row.querySelectorAll('input[type="range"]')].filter(el => !el.closest("[hidden]") || el.closest("[hidden]").contains(row));
    if (els.length) out.push({ title: rowTitle(row), els: els.slice(0, NKNOB) });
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
  const rows = fxRows(t);
  let at = -1;
  rows.forEach((row, i) => { if (row.dataset.fx === stage) at = i; });
  ctl.knobPage = at >= 0 ? at + 1 : ctl.knobPage;
  say(`${stage} added`);
}

function knobLabel(el) {
  return el.closest(".sq-fx__ctl, .sq-field, label")?.querySelector("span, label")?.textContent?.trim() || "";
}

function knobUnit(el) {
  const min = Number(el.min === "" ? 0 : el.min), max = Number(el.max === "" ? 1 : el.max);
  return max > min ? (Number(el.value) - min) / (max - min) : 0;
}

function knobText(el) {
  try { return el._knob ? String(readoutText(el)) : String(el.value); } catch { return String(el.value); }
}

function say(text) {
  ctl.toast = text;
  ctl.toastUntil = performance.now() + 1500;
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

function turnKnob(el, delta, fine) {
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
  if (el) turnKnob(el, delta, ctl.shift);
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
    case "REC": document.getElementById("kbd-record")?.click(); break;
    case "SEQ":
      ctl.mode = ctl.mode === "steps" ? "keys" : "steps";
      say(ctl.mode === "steps" ? "steps: white keys" : "keys");
      break;
    case "FX": {
      const n = knobPages(t).length;
      ctl.knobPage = (Math.min(ctl.knobPage, n - 1) + (ctl.shift ? n - 1 : 1)) % n;
      break;
    }
    case "ENV": case "LFO": case "GLO": {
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
  text(SLOT.ENGINE, COL.AMB, t ? (engineByKey(t.engineKey)?.label || t.engineKey || "") : "");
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
  for (let i = 0; i < NKNOB; i++) {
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
    text(SLOT.NAME0 + i, COL.GRAY, knobLabel(el));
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
    foot = ctl.shift ? "KEYS: PATTERN/TRACK" : `FX: ${pg.title} ${pg.at + 1}/${pg.count}`;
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
  try { paintLeds(t); paintScreen(t); } catch (err) { console.warn("fm1 paint", err); }
}

// ---- the connection ----------------------------------------------------------

function releaseAll() {
  for (const id of ctl.sounding.values()) kbdNoteUp(id);
  ctl.sounding.clear();
  ctl.heldKeys.clear();
  if (ctl.shift) ctl.shift = false;
}

function findPorts() {
  const pick = (ports) => { for (const p of ports.values()) if (P.isFm1Port(p.name) && p.state !== "disconnected") return p; return null; };
  const input = pick(ctl.access.inputs), output = pick(ctl.access.outputs);
  if (input === ctl.input && output === ctl.output) return;
  if (ctl.input) ctl.input.onmidimessage = null;
  releaseAll();
  ctl.input = input;
  ctl.output = output;
  ctl.fw = null;
  ctl.sent.clear();
  if (input) input.onmidimessage = onMessage;
  if (input) setStatus(output ? "fm-1 found, waiting for its firmware to answer" : "fm-1 found (input only: its lights and screen stay its own)");
  else setStatus("fm-1: no FM-1 on USB. Plug it in, it connects by itself");
  syncButton();
  paint();
}

function syncButton() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(ctl.on && !!ctl.input));
  btn.classList.toggle("is-waiting", ctl.on && !ctl.input);
  btn.title = !ctl.on ? "use an M-VAVE FM-1 running seqbaby's firmware as the controller (USB, Chrome or Edge)"
    : !ctl.input ? "fm-1: waiting for an FM-1 on USB. click to stop looking"
    : ctl.fw ? `fm-1 connected (firmware ${ctl.fw.major}.${ctl.fw.minor}). click to disconnect`
    : "fm-1 connected. click to disconnect";
}

/** Start using an FM-1: asks for MIDI (with SysEx, for the lights and screen) the first time. */
export async function connectFm1() {
  if (ctl.on) return true;
  if (!navigator.requestMIDIAccess) { setStatus("fm-1: this browser has no Web MIDI. Use Chrome or Edge", true); return false; }
  try {
    ctl.access = await navigator.requestMIDIAccess({ sysex: true });
  } catch {
    setStatus("fm-1: MIDI with SysEx was not allowed, so the controller is off", true);
    return false;
  }
  ctl.on = true;
  ctl.access.onstatechange = () => { if (ctl.on) findPorts(); };
  try { localStorage.setItem(PREF_KEY, "on"); } catch {}
  ctl.timer = setInterval(paint, PAINT_MS);
  findPorts();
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
  return { on: ctl.on, connected: !!ctl.input, twoWay: !!ctl.output, firmware: ctl.fw, mode: ctl.mode, shift: ctl.shift, oct: ctl.oct, page: ctl.page, knobPage: ctl.knobPage };
}

/** Wire the transport's fm-1 button; reconnect by itself when MIDI was already allowed. */
export function initFm1() {
  const btn = document.getElementById("fm1-btn");
  if (!btn) return;
  if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) { btn.hidden = true; return; }
  btn.addEventListener("click", () => { if (ctl.on) disconnectFm1(); else connectFm1(); });
  syncButton();
  let want = false;
  try { want = localStorage.getItem(PREF_KEY) === "on"; } catch {}
  if (!want || !navigator.permissions?.query) return;
  // Only when the permission is already granted: asking at load would put a
  // prompt up before the first click, which is the play button's to spend.
  navigator.permissions.query(/** @type {any} */ ({ name: "midi", sysex: true }))
    .then(p => { if (p.state === "granted") connectFm1(); })
    .catch(() => {});
}
