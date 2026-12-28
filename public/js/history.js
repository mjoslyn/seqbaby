// ---- undo / redo --------------------------------------------------------
//
// The stack itself, and why it is a stack of session snapshots rather than a
// log of inverse commands, is historyStore.js. This is the engine half: what a
// snapshot is taken FROM, and when one is taken. Putting one back onto a
// running sequencer is liveSet.js's `mergeSet`.
//
// Three things are load-bearing here.
//
// **Nothing had to be instrumented.** The alternative was a `markEdit()` call
// at every mutation site — the step grid, the piano roll, both generators, the
// dice, clear, every track button, the pattern bar, all 1063 parameter
// controls. One forgotten site is an edit you cannot undo, and a forgotten site
// is what an app with fifty modules and three ways to write the same parameter
// guarantees. Instead a single delegated listener watches the events a human
// interaction actually ends in (a pointer coming up, a key going up, an input
// settling), waits for the gesture to finish, and asks the session whether it
// changed. If it did, that is an edit, whatever produced it — so a feature
// added later is undoable without knowing this file exists.
//
// **Restoring never stops the transport.** A snapshot goes back through
// `mergeSet` (liveSet.js) — the session format written onto a RUNNING engine,
// tracks appearing and going included — so stepping back across an added track,
// an engine change or a re-routed send costs what stepping back across a step
// toggle costs. This file decides WHEN a session is written; liveSet.js is the
// whole of HOW, shared with the compose panel's audition, which needs the same
// thing for the same reason.
//
// It used to split: an in-place diff for the cheap cases, `applySet` wholesale
// for anything needing a voice or the graph rebuilt. The split was never about
// undo — it was about not having a merge. `applySet` survives here as the
// last resort if one ever throws partway (see `restore`), because an undo that
// half lands is worse than one that costs a beat.
//
// **An automated parameter is pinned.** See `pinAutomated` below.

import { VOICE_AUTO_KEYS } from "./automation.js";
import { fxLanePath } from "./constants.js";
import { setStatus } from "./dom.js";
import { chanceSansThrows } from "./chanceGen.js";
import { HistoryStack, sameTree, shareStructure } from "./historyStore.js";
import { ICON_REDO, ICON_UNDO } from "./icons.js";
// Putting a session onto a running engine is liveSet.js's whole job, shared
// with the compose panel's audition. This file owns only WHEN one is put back —
// which is why the list below is as short as it is.
import { deepCopy, mergeSet } from "./liveSet.js";
import { CONTROL_LABELS, controlFromEventTarget } from "./paramTargets.js";
import { applySet, serializeSet } from "./session.js";
import { state, trackSlot } from "./state.js";

/** @typedef {import("./types.js").Track} Track */

/** How long after the last interaction the session is checked for changes.
 *  Long enough that a knob drag, a step painted across eight cells or a
 *  generator's repaint settle into one entry; short enough that the undo button
 *  lights up while you are still looking at what you did. */
const SETTLE_MS = 420;

const stack = new HistoryStack();

/** The snapshot that describes the live engine right now. Kept so the next
 *  check has something to fold onto — and so a restore can diff against where
 *  it is starting from without rebuilding it. */
let live = null;
/** Set while a restore is writing to the engine: the writes go through the same
 *  controls a human uses (the bpm field is restored by dispatching its own
 *  `input` event, which is the one place that knows what a tempo change
 *  entails), and those must not be read back as fresh edits. */
let restoring = false;
let settleTimer = null;
let idleHandle = null;                  // the idle slot the settle moved to
let pending = { label: "", key: null };
let started = false;

/** The snapshot of the session as it was last saved, shared, exported or
 *  opened: what "unsaved changes" is measured against (`hasUnsavedChanges`).
 *  A snapshot rather than a flag, so an edit undone back to it counts as no
 *  change at all. */
let saved = null;
/** A whole session arrived and is waiting for its settle to become an entry;
 *  that entry is the new save point (`onSessionArrived`). */
let savedOnSettle = false;

// ---- taking a snapshot --------------------------------------------------

/**
 * While the transport runs, an enabled automation lane rewrites the very field
 * it automates: `t.filter.cutoff` on every single step, and `t.params[k]` for a
 * voice with no AudioParam behind that key (applyAutomationAtStep). That value
 * is not something the user can hold — the lane overwrites it a sixteenth later
 * — so letting it into the history would fill the stack with entries nobody
 * made, and hand an undo back whatever the lane happened to be at.
 *
 * So those fields are pinned to what the previous snapshot had, for as long
 * as the lane is on: the fx lanes too, which write the stage's config because
 * that is what the rack reads to decide whether a stage is wired in. Playing
 * or not: stopping leaves each field wherever its lane last put it, and with
 * the pin only while playing, the stop click itself became an undo entry and
 * the song read as unsaved. The moment the lane is switched off the live value
 * enters as an ordinary edit.
 *
 * The pin has to reach the p-lock stores as well as the live fields, because
 * `serializeSet` flushes the live sound into `baseSound` (or the locked
 * pattern's own `sound`) on its way out — the drift would otherwise arrive by
 * the back door.
 */
export function pinAutomated(prev, snap) {
  if (!prev) return snap;
  state.tracks.forEach((t, i) => {
    const a = prev.tracks?.[i], b = snap.tracks?.[i];
    if (!a || !b) return;
    // A chance section that throws by itself fills its history as it plays.
    // Saved with the song, but nobody's edit, so it waits for one that is.
    if (a.chance && b.chance && sameTree(chanceSansThrows(a.chance), chanceSansThrows(b.chance))) b.chance = a.chance;
    const ap = trackSlot(t);                       // the pattern THIS track is on
    for (const [key, lane] of Object.entries(t.automation || {})) {
      if (!lane?.enabled) continue;
      const path = (key === "cutoff" || key === "reson") ? ["filter", key]
                 : VOICE_AUTO_KEYS.includes(key) ? ["params", key]
                 : fxLanePath(key);
      if (!path) continue;                       // the rest never touch a store
      pinPath(a, b, path);
      pinPath(a.baseSound, b.baseSound, path);
      pinPath(a.patterns?.[ap]?.sound, b.patterns?.[ap]?.sound, path);
    }
  });
  return snap;
}

function pinPath(from, to, path) {
  const last = path[path.length - 1];
  for (const k of path.slice(0, -1)) { from = from?.[k]; to = to?.[k]; }
  if (!from || !to || typeof from !== "object" || typeof to !== "object") return;
  if (Object.prototype.hasOwnProperty.call(from, last)) to[last] = from[last];
}

/** The live session, as a snapshot folded onto `prev` (see historyStore.js). */
function snapshot(prev) {
  const snap = serializeSet();
  // Which pattern you are LOOKING at is not part of the song's history. Chain
  // mode advances it from inside the transport's scheduler, and a queued switch
  // commits a bar after the click that asked for it — neither is an edit, and
  // both would otherwise leave an entry on the stack whose undo, having nothing
  // else to put back, would do visibly nothing. So it is dropped here, and the
  // restore below hands `applySet` whichever pattern is on screen at the time:
  // an undo changes the song, never the view.
  delete snap.activePattern;
  return shareStructure(prev, pinAutomated(prev, snap));
}

// ---- putting one back ---------------------------------------------------

/**
 * Install a snapshot onto the live engine.
 *
 * `mergeSet` (liveSet.js) is the whole of it: the session format written onto
 * a running engine, tracks appearing and going included. Undo used to split
 * here — an in-place diff for the cheap cases and `applySet` wholesale for
 * anything needing a voice or the graph rebuilt — and the split was never
 * about undo, it was about not having a merge. Now that there is one, stepping
 * back across an added track, an engine change or a re-routed send costs what
 * stepping back across a step toggle costs, and costs the transport nothing.
 *
 * It takes the snapshot as it is. `mergeSet` copies before it writes, which is
 * what lets a snapshot be restored more than once (exactly what redo asks of
 * it), and it does not read `activePattern` — the view stays where it is, the
 * call this file already made.
 */
function restore(target) {
  if (!target || live === target) return;
  restoring = true;
  try {
    mergeSet(target);
  } catch (e) {
    // The merge writes as it goes, so a throw partway through leaves a session
    // that is half of each. `applySet` validates before it tears anything down
    // and rebuilds from nothing, which is the only way back to a state anybody
    // can name — at the cost of the transport, which by then is the lesser
    // problem. A snapshot comes out of `serializeSet`, so this is not a case
    // anything is expected to reach; it is here because an undo that half
    // lands is worse than one that costs a beat.
    console.error("[seqbaby] undo: merge failed, rebuilding the session", e);
    const blob = deepCopy(target);
    blob.activePattern = state.activePattern;
    applySet(blob);
  } finally {
    restoring = false;
  }
  // Not `live = target`: the merge normalizes (clamping, dropping a send that
  // would feed back, moving the buses to the bottom) and leaves anything it
  // decided not to touch. Reading the engine back is the only honest answer to
  // "what state is it in now", and it keeps the next fold comparing against
  // something true.
  live = snapshot(target);
  clearPending();
}

// ---- when a snapshot is taken -------------------------------------------

function clearPending() {
  clearTimeout(settleTimer);
  settleTimer = null;
  pending = { label: "", key: null };
}

/**
 * The gesture has settled: ask the session whether it changed, and if it did,
 * that was an edit. Everything about which edit it was is a label for the
 * tooltip — the stack does not care.
 */
function checkForEdit() {
  // Cleared as well as nulled: undo() calls this early to bank a gesture that
  // has not settled yet, and the timer it was waiting on is still armed.
  clearTimeout(settleTimer);
  settleTimer = null;
  cancelIdle();
  if (restoring) return;
  const { label, key } = pending;
  pending = { label: "", key: null };
  const fresh = snapshot(live);
  if (fresh !== live) {                  // nothing moved — no entry, no cost
    const r = stack.record(fresh, { label, key });
    live = r.snap;
    if (r.status !== "unchanged") { refreshHistoryUI(); announceEdit(label); }
  }
  if (savedOnSettle) { saved = live; savedOnSettle = false; }
}

// The song changed and has settled: what the code drawer listens for, to keep
// the song-as-code in step with it (codePanel.js). Fired from the same place
// an undo entry is made, so it hears every edit the stack does, and none of
// the noise the stack filters out (an automation lane rewriting a knob).
function announceEdit(label) {
  window.dispatchEvent(new CustomEvent("seqbaby:songedited", { detail: { label: label || "" } }));
}

function scheduleCheck(label, key) {
  if (restoring) return;
  // The label of the thing that STARTED the gesture is the one that names it:
  // a knob drag ends with the pointer coming up somewhere else entirely.
  if (!pending.label && label) pending.label = label;
  if (key != null) pending.key = key;
  clearTimeout(settleTimer);
  cancelIdle();
  settleTimer = setTimeout(settle, SETTLE_MS);
}

// The snapshot is a few milliseconds of synchronous work (serializeSet plus
// the structural fold), which matters only while the transport runs: there it
// is taken out of the same lookahead the notes are scheduled in, 420ms after
// every knob release. So while playing it waits for an idle slot, with a
// deadline so a busy tab still gets its entry. Stopped, it runs at once.
function settle() {
  settleTimer = null;
  if (state.playing && typeof requestIdleCallback === "function") {
    idleHandle = requestIdleCallback(() => { idleHandle = null; checkForEdit(); }, { timeout: 1500 });
  } else {
    checkForEdit();
  }
}
function cancelIdle() {
  if (idleHandle == null) return;
  try { cancelIdleCallback(idleHandle); } catch {}
  idleHandle = null;
}

// Tooltips break their first clause with a colon or a full stop (they used to
// use an em dash), so both end the name here.
const firstClause = (s) => String(s || "").split(/[:.(]/)[0].trim().slice(0, 40);

/** A short name for the control an event landed on, for the tooltip. Reads the
 *  same places the right-click parameter menu does, in the same order, so the
 *  two call a control by the same name. */
function controlName(ctl) {
  for (const cls of ctl.classList) if (CONTROL_LABELS[cls]) return CONTROL_LABELS[cls];
  const wrap = ctl.closest(".sq-field, .sq-fx__ctl, .sq-contagion__f, .sq-hexop__f, label");
  const text = wrap?.querySelector("span")?.textContent?.trim()
            || (wrap?.tagName === "LABEL" ? wrap.textContent?.trim() : "");
  if (text) return firstClause(text);
  return ctl.getAttribute("aria-label") || firstClause(ctl.title) || "";
}

/** What to call the edit an event begins. Best-effort and cosmetic: an entry
 *  with no label is still an entry, it just says "undo" on its own. */
function labelForEvent(e) {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return "";
  const ctl = controlFromEventTarget(target);
  if (ctl) return controlName(ctl);
  const btn = target.closest("button");
  if (btn) {
    return btn.querySelector(".sq-btn__label")?.textContent?.trim()
        || btn.getAttribute("aria-label")
        || firstClause(btn.textContent)
        || firstClause(btn.title);
  }
  // The grid as well as the cell: painting a step re-renders the row under the
  // pointer, so by the time the pointer comes up the cell it went down on no
  // longer exists and the event lands on the container.
  if (target.closest(".sq-steps, .sq-step")) return "step";
  if (target.closest(".sq-pr")) return "note";          // the piano roll, in the view or a track's modal
  if (target.closest("#pattern-grid, .sq-pattern__cell")) return "pattern";
  return "";
}

function onInteraction(e) {
  if (restoring) return;
  if (e.target instanceof Element && e.target.closest(".sq-history")) return;
  // Typing in the code drawer is not an edit to the song; running it is, and
  // the drawer says so itself (markExternalEdit), under its own label.
  if (e.target instanceof Element && e.target.closest(".sq-code")) return;
  // Only a settled control coalesces: a knob dragged in three goes is one
  // entry, while three clicks on the dice are three rolls to step back through.
  const key = (e.type === "input" || e.type === "change") ? e.target : null;
  // Only the first event of a gesture names it (scheduleCheck keeps the first
  // label), so the DOM walk that finds the name is skipped for the sixty
  // `input` events a second a knob drag sends after it.
  scheduleCheck(pending.label ? "" : labelForEvent(e), key);
}

/** Text fields keep the browser's own undo — retyping a track name is the
 *  field's history, not the song's, and stealing ⌘Z there would be wrong. */
function isTypingTarget(node) {
  const tag = node?.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = (node.type || "text").toLowerCase();
    return !["range", "checkbox", "radio", "button", "submit", "color"].includes(type);
  }
  return !!node?.isContentEditable;
}

function onKeyDown(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = (e.key || "").toLowerCase();
  if (k !== "z" && k !== "y") return;
  if (isTypingTarget(e.target)) return;
  e.preventDefault();
  if (k === "y" || e.shiftKey) redo(); else undo();
}

// ---- the two buttons ----------------------------------------------------

const el = (id) => document.getElementById(id);

function refreshHistoryUI() {
  const u = el("undo"), r = el("redo");
  if (u) {
    u.disabled = !stack.canUndo();
    const what = stack.undoLabel();
    u.title = (stack.canUndo() ? `undo ${what}`.trim() : "nothing to undo") + " (ctrl/⌘ Z)";
  }
  if (r) {
    r.disabled = !stack.canRedo();
    const what = stack.redoLabel();
    r.title = (stack.canRedo() ? `redo ${what}`.trim() : "nothing to redo") + " (ctrl/⌘ shift Z)";
  }
}

// ---- the public surface -------------------------------------------------

export function canUndo() { return stack.canUndo(); }

/**
 * A change that arrived from somewhere other than this keyboard and mouse —
 * a peer in a jam (jam.js). It goes on the stack like any other edit, labelled
 * with who made it, because the alternative is worse: left out, the next local
 * edit's entry would carry the peer's change with it and undoing that would
 * take theirs back too. `key` coalesces, so a peer's knob drag arriving as
 * several patches is one step.
 */
export function markExternalEdit(label, key = null) {
  scheduleCheck(label, key);
}
export function canRedo() { return stack.canRedo(); }

/**
 * Take whatever edit is still settling as an entry of its own, now. vim.js
 * calls it before each command: there every command is one undo step, and the
 * settle window would otherwise fold `o o x`, typed quickly, into one.
 */
export function flushHistory() {
  if (settleTimer == null && idleHandle == null) return;
  clearTimeout(settleTimer);
  settleTimer = null;
  cancelIdle();
  checkForEdit();
}

export function undo() {
  // A gesture that has not been checked yet is an edit that is not on the stack
  // — take it now, or pressing undo the moment you let go of a knob would step
  // past the drag to whatever came before it.
  if (settleTimer) checkForEdit();
  const step = stack.undo();
  if (!step) { setStatus("nothing to undo"); return false; }
  restore(step.snap);
  setStatus(step.label ? `undo — ${step.label}` : "undo");
  refreshHistoryUI();
  announceEdit("undo");
  return true;
}

export function redo() {
  if (settleTimer) checkForEdit();
  const step = stack.redo();
  if (!step) { setStatus("nothing to redo"); return false; }
  restore(step.snap);
  setStatus(step.label ? `redo — ${step.label}` : "redo");
  refreshHistoryUI();
  announceEdit("redo");
  return true;
}

/**
 * Forget everything and start from where the engine is now. The undo stack is
 * per session, not per page: a song that arrives from the shell replaces the
 * one that was open, and being able to step from the middle of the new song
 * back into the old one's patterns would be a way to lose both.
 */
export function resetHistory() {
  clearPending();
  live = snapshot(null);
  stack.baseline(live, "");
  saved = live;
  savedOnSettle = false;
  refreshHistoryUI();
}

/**
 * Has the song changed since it was last saved, shared, exported or opened?
 * What the leave / new / open prompts ask before they warn (session.js).
 *
 * Measured off the stack rather than off a fresh `serializeSet`, so it sees
 * exactly what undo sees: an edit a person (or a peer, or a compose turn)
 * made, and none of the noise the stack filters out — an automation lane
 * rewriting a knob, the pattern chain mode moved to. A gesture still settling
 * is taken first, so a knob let go of a moment ago counts.
 */
export function hasUnsavedChanges() {
  if (!started) return false;
  flushHistory();
  return !!saved && !sameTree(saved, live);
}

/**
 * The session is somewhere other than this tab now: saved to the account,
 * shared, exported, kept in the browser. `data` is the session that was
 * written (what `serializeSet` returned when the save began), so an edit made
 * while a save was in flight is still a change once it lands; without it, the
 * session as it is now is the save point.
 */
export function markSaved(data) {
  if (!started) return;
  flushHistory();
  if (!data || typeof data !== "object") { saved = live; return; }
  const snap = deepCopy(data);
  // The same normalisation a snapshot gets: the view is not the song, and the
  // stamps a writer adds (`_savedAt`, `_exportedAt`) are not either.
  delete snap.activePattern;
  for (const k of Object.keys(snap)) if (k.startsWith("_") && k !== "_version") delete snap[k];
  saved = shareStructure(live, pinAutomated(live, snap));
}

/**
 * Start watching. Called once from init(), after the starter tracks exist, so
 * the floor of the stack is a session rather than an empty one.
 */
export function initHistory() {
  if (started) return;
  started = true;

  const u = el("undo"), r = el("redo");
  if (u) { u.innerHTML = ICON_UNDO; u.addEventListener("click", undo); }
  if (r) { r.innerHTML = ICON_REDO; r.addEventListener("click", redo); }

  // Capture phase, so an edit still registers when the handler that made it
  // stops the event from bubbling (the step grid and the piano roll both do).
  // `click` as well as `pointerup`, which is not redundant: a button activated
  // from the keyboard fires only the former, and so does an `el.click()` from
  // code — the shell's chrome and the engine's own buttons reach each other
  // that way. A trigger that turns out to have changed nothing costs one walk
  // and no entry, so the list is allowed to be generous.
  for (const ev of ["pointerup", "pointercancel", "click", "keyup", "change", "input", "drop"]) {
    document.addEventListener(ev, onInteraction, true);
  }
  document.addEventListener("keydown", onKeyDown, true);

  // A whole session arriving at once — `new`, a song opened from the shell, a
  // ?s= share link — is not an edit in the middle of one. The first of those to
  // land before anything has been edited is the session the stack should be
  // measuring from (a share link loads a beat or two after boot, and undoing
  // back to the starter tracks nobody asked for would be nonsense); after that
  // it is a step like any other, which is what makes an accidental `new`
  // recoverable.
  // Either way the session that arrived is the new save point: it came from
  // somewhere (a saved song, a share link, a file, the room in a jam), so
  // leaving it untouched loses nothing.
  const onSessionArrived = (label) => {
    if (restoring) return;
    if (stack.size <= 1) { resetHistory(); return; }
    pending.label = label;              // this names the step, not whatever was clicked
    savedOnSettle = true;
    scheduleCheck(label, null);
  };
  window.addEventListener("seqbaby:setapplied", () => onSessionArrived("open song"));
  window.addEventListener("seqbaby:newset", () => onSessionArrived("new song"));

  resetHistory();
}
