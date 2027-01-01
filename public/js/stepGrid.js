import { liveGeneratorOf, stepGates } from "./stepSource.js";
import { repaintWoven } from "./weaveUI.js";
import { updatePatternCell } from "./patternBar.js";
import { refreshRollIfOpen } from "./pianoRoll.js";
import { restoreSteps, snapshotSteps } from "./rollNotes.js";
import { state } from "./state.js";
import { hasTrig, trigMark } from "./trigCond.js";
import { closeStepEditor, openStepEditor } from "./stepEditor.js";
import { SCALES, applyScale, midiToName, midiToScaleIndex, noteColor, scaleIndexToMidi } from "./theory.js";
import { anchorCovering, extendNote, maxLengthAt, removeNote, startNote } from "./track.js";


/** @typedef {import("./types.js").Track} Track */
export function stepGridCols() { return window.innerWidth <= 768 ? 8 : 16; }

/**
 * Render a track's step cells for the active pattern.
 * @param {Track} t @param {{woven?: boolean}} [opts] `woven: false` leaves the
 *   tracks woven with this one alone (weaveUI.js is redrawing them already)
 */
export function renderStepGrid(t, { woven = true } = {}) {
  const grid = t.el.querySelector(".sq-steps");
  const total = t.length;
  const cols = Math.min(stepGridCols(), total);
  grid.style.setProperty("--count", String(cols));
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.replaceChildren();
  t._stepCells = null;           // paintTrackNow's cache (transport.js)
  t._nowCells = null;
  updatePatternCell(t._patternIdx);
  // A track with a generator running live plays a rhythm rather than its
  // written steps, so that is what the grid has to show — otherwise the one
  // picture of what the track is doing would be a lie. It goes read-only with
  // it (see `.sq-track.is-euclid` / `.is-chance` in style.css); the pattern
  // underneath is untouched and comes straight back when live mode goes off.
  const live = !!liveGeneratorOf(t), gateAt = stepGates(t);
  let i = 0;
  while (i < total) {
    const gate = gateAt(i);
    if (gate) {
      // Drawn to the next note at most, since the grid has one cell per
      // step. The written length is left alone: a note may overlap the next
      // one (the piano view draws them that way) and plays its whole length.
      const span = live ? gate.span : Math.max(1, Math.min(t.lengths[i] || 1, maxLengthAt(t, i)));
      // Visually split a held note that crosses row boundaries. Each chunk
      // points at the same data anchor (data-idx=i); only the first chunk
      // renders the note-name label.
      let remaining = span;
      let visualIdx = i;
      let first = true;
      while (remaining > 0) {
        const colInRow = visualIdx % cols;
        const chunkSpan = Math.min(remaining, cols - colInRow);
        grid.appendChild(makeCell(t, i, chunkSpan, true, /* continuation */ !first, gate.vel, gate.note, gate.from));
        remaining -= chunkSpan;
        visualIdx += chunkSpan;
        first = false;
      }
      i += span;
    } else {
      grid.appendChild(makeCell(t, i, 1, false));
      i += 1;
    }
  }
  paintStepCursor(t);
  refreshRollIfOpen(t);
  if (woven) repaintWoven(t);
}

/**
 * A note played off the grid (the step editor's offset, vim's [ ], a Strudel
 * triplet) gets a tick where it lands: the middle is on the beat, left early,
 * right late. One helper for the step grid and the piano roll, so the two
 * draw the same thing (style.css, `.is-nudged`).
 * @param {HTMLElement} cell @param {number} [offset] fraction of a step, -0.5..0.5
 */
export function markNudge(cell, offset) {
  const off = Number(offset) || 0;
  const on = Math.abs(off) > 0.001;
  cell.classList.toggle("is-nudged", on);
  if (on) cell.style.setProperty("--nudge", String(off));
  else cell.style.removeProperty("--nudge");
}

/**
 * A step that may sit a pass out (a probability under 100%, or a trig
 * condition: trigCond.js) is hatched and carries a short mark in its corner.
 * @param {HTMLElement} cell @param {number} [prob] @param {string} [cond]
 */
export function markTrig(cell, prob, cond) {
  const on = hasTrig(prob, cond);
  cell.classList.toggle("is-cond", on);
  // a span of its own: the cell's pseudo-elements are the accent's and the held note's
  let mark = cell.querySelector(".sq-step__trig");
  if (!on) { mark?.remove(); return; }
  if (!mark) { mark = document.createElement("span"); mark.className = "sq-step__trig"; cell.appendChild(mark); }
  mark.textContent = trigMark(prob, cond);
}

/** Redraw one step's mark after its probability or condition changed (the step editor). */
export function repaintTrig(t, idx) {
  const cell = t.el?.querySelector(`.sq-steps .sq-step[data-idx="${idx}"]`);
  if (cell?.classList.contains("is-on")) markTrig(cell, t.probs?.[idx], t.conds?.[idx]);
}

/** Redraw one note's label after its syllable changed (the step editor's `sings`). */
export function repaintWord(t, idx) {
  const cell = t.el?.querySelector(`.sq-steps .sq-step[data-idx="${idx}"]`);
  const label = cell?.querySelector(".sq-step__note");
  if (label) paintNoteLabel(label, t, idx);
  refreshRollIfOpen(t);
}

/** A note's label on the grid: its pitch (and chord), or the syllable a vox sings on it. */
function paintNoteLabel(label, t, idx) {
  const note = t.notes[idx], chord = t.chords[idx], word = t.words?.[idx];
  const pitch = note == null ? "" : chord ? `${midiToName(note)}${chord}` : midiToName(note);
  label.textContent = word || pitch;
  label.classList.toggle("is-word", !!word);
  label.title = word ? `sings "${word}" on ${pitch}` : "";
}

/** Redraw one note's tick after its offset changed (the step editor's slider), grid and roll. */
export function repaintNudge(t, idx) {
  const cell = t.el?.querySelector(`.sq-steps .sq-step[data-idx="${idx}"]`);
  if (cell?.classList.contains("is-on")) markNudge(cell, t.offsets?.[idx]);
  refreshRollIfOpen(t);
}

/**
 * Mark the step-input cursor (keyboard.js) on the active track's grid. Always
 * marked, shown only while step input is on (`body.kbd-recording` with the
 * transport stopped, style.css). A cursor inside a held note marks the note.
 * @param {Track} t
 */
export function paintStepCursor(t) {
  const grid = t?.el?.querySelector(".sq-steps");
  if (!grid) return;
  for (const c of grid.querySelectorAll(".sq-step.is-cursor")) c.classList.remove("is-cursor");
  if (t.id !== state.activeTrackId) return;
  const len = t.length || t.steps?.length || 0;
  if (!len) return;
  const idx = (((state.kbdCursor | 0) % len) + len) % len;
  const covering = t.steps[idx] ? idx : anchorCovering(t, idx);
  const at = covering >= 0 ? covering : idx;
  grid.querySelector(`.sq-step[data-idx="${at}"]`)?.classList.add("is-cursor");
  // Vim's visual selection (vim.js), on the same track as the cursor.
  for (const c of grid.querySelectorAll(".sq-step.is-vsel")) c.classList.remove("is-vsel");
  const sel = state.vimSel;
  if (!sel) return;
  const lo = Math.min(sel.from, sel.to), hi = Math.max(sel.from, sel.to);
  for (const c of grid.children) {
    const i = Number(c.dataset.idx), span = Number(c.dataset.span) || 1;
    if (i <= hi && i + span - 1 >= lo) c.classList.add("is-vsel");
  }
}

// One cell of the step grid: a hit (and the steps it holds for), or a rest.
export function makeCell(t, idx, span, on, isContinuation = false, velOverride, noteOverride, from = t) {
  const cell = document.createElement("div");
  cell.className = "sq-step";
  cell.dataset.idx = String(idx);
  cell.dataset.span = String(span);
  // A generator that decides the pitch (chance.js) is what the cell has to
  // show — the note under it in the pattern is not what you are hearing.
  // A weave hands over the whole pattern it made (`from`).
  const note = noteOverride ?? from.notes[idx];
  if (on) {
    cell.classList.add("is-on");
    const vel = velOverride ?? t.velocities[idx] ?? 0.5;
    cell.style.setProperty("--vel", String(vel));
    if (note != null) {
      const col = noteColor(note);
      if (col) cell.style.setProperty("--note-color", col);
    }
  }
  if (span > 1) cell.classList.add("is-held");
  if (span > 1) cell.style.gridColumn = `span ${span}`;
  // Drive the held cell's aspect-ratio off its column span so its height
  // stays one-column-tall (width / span) even when it fills the whole row.
  // Without this a full-bar note has no aspect-ratio:1 sibling to reference
  // and the row collapses to the grid-auto-rows floor.
  if (span > 1) cell.style.setProperty("--hspan", String(span));
  if (idx % 4 === 0 && !isContinuation) cell.classList.add("is-beat");
  if (t.accents.has(idx) && !isContinuation) cell.classList.add("is-accent");
  markNudge(cell, on && !isContinuation ? from.offsets?.[idx] : 0);
  // not under a live generator: its steps are not the written ones
  if (on && !isContinuation && (from !== t || !liveGeneratorOf(t))) markTrig(cell, from.probs?.[idx], from.conds?.[idx]);
  if (on && note != null && !isContinuation) {
    const label = document.createElement("span");
    label.className = "sq-step__note";
    paintNoteLabel(label, from, idx);
    cell.appendChild(label);
  }
  return cell;
}

export function attachGridInteraction(t, grid) {
  let drag = null;
  let longPressTimer = null;
  let longPressIdx = -1;
  const cancelLongPress = () => {
    if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
    longPressIdx = -1;
  };
  const idxFromPoint = (x, y) => {
    const r = grid.getBoundingClientRect();
    const total = t.length;
    if (r.width <= 0 || r.height <= 0) return 0;
    const cols = Math.min(stepGridCols(), total);
    const rows = Math.max(1, Math.ceil(total / cols));
    const col = Math.max(0, Math.min(cols - 1, Math.floor(((x - r.left) / r.width) * cols)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor(((y - r.top) / r.height) * rows)));
    return Math.max(0, Math.min(total - 1, row * cols + col));
  };

  // Manual double-click detection — renderStepGrid() rebuilds step cells on
  // every pointerdown, so the browser's native dblclick (which requires the
  // same element for both clicks) never fires. Track time+index between clicks.
  let lastClickTime = 0;
  let lastClickIdx = -1;
  const DBLCLICK_MS = 400;

  grid.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    closeStepEditor();
    const idx = idxFromPoint(e.clientX, e.clientY);
    // A click puts the step-input cursor where it landed, so a keyboard entry
    // can pick up from any step without arrowing there.
    if (idx >= 0) { state.kbdCursor = idx; paintStepCursor(t); }
    const now = performance.now();
    if (now - lastClickTime < DBLCLICK_MS && idx === lastClickIdx) {
      // Double-click: ensure the step is on at `idx` and bump velocity to full.
      // The preceding single click may have just toggled it off via endDrag;
      // re-activate as needed.
      const anchor = anchorCovering(t, idx);
      const target = anchor >= 0 ? anchor : idx;
      if (!t.steps[target]) startNote(t, target);
      t.velocities[target] = 1;
      renderStepGrid(t);
      drag = null;
      lastClickTime = 0;
      lastClickIdx = -1;
      e.preventDefault();
      return;
    }
    lastClickTime = now;
    lastClickIdx = idx;

    // The pattern as the finger found it, in case the browser takes the gesture.
    const before = e.pointerType === "touch" ? snapshotSteps(t) : null;
    const existing = anchorCovering(t, idx);
    let anchor, wasOn = false;
    if (existing >= 0) { anchor = existing; wasOn = true; }
    else { anchor = idx; startNote(t, anchor); renderStepGrid(t); }
    try { grid.setPointerCapture(e.pointerId); } catch {}
    drag = {
      anchor, wasOn, startIdx: idx, lastIdx: idx, moved: false, pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY,
      startNote: t.notes[anchor] ?? 60,
      pitchMode: false, before,
    };
    // Long-press → open step editor (touch alternative to right-click).
    if (e.pointerType === "touch") {
      cancelLongPress();
      longPressIdx = anchor;
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        if (drag) {
          drag.moved = true; // prevent endDrag from toggling the step off
          try { grid.releasePointerCapture(drag.pointerId); } catch {}
          drag = null;
        }
        const cell = grid.querySelector(`.sq-step[data-idx="${longPressIdx}"]`);
        openStepEditor(t, longPressIdx, cell || grid);
      }, 500);
    }
    e.preventDefault();
  });
  const endDrag = (e) => {
    cancelLongPress();
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.moved && drag.wasOn) { removeNote(t, drag.anchor); renderStepGrid(t); }
    try { grid.releasePointerCapture(e.pointerId); } catch {}
    drag = null;
  };
  grid.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    // Safety: if no buttons are pressed but pointerup never fired (pointer
    // capture can get dropped mid-drag when the grid's children are rebuilt
    // by renderStepGrid), end the drag here so the pitch stops tracking.
    if (e.buttons === 0) { endDrag(e); return; }
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (longPressTimer && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) cancelLongPress();
    // Enter pitch mode once the drag is clearly more vertical than horizontal —
    // but not once a horizontal resize has begun, so dragging down into the next
    // bar row keeps extending the note instead of flipping to pitch.
    if (!drag.pitchMode && !drag.lengthMode && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      drag.pitchMode = true;
    }
    if (drag.pitchMode) {
      let target;
      if (state.scale.active && SCALES[state.scale.mode]) {
        // 22 px per scale degree — roomy enough to hold a pitch steady.
        const intervals = SCALES[state.scale.mode];
        const startIdx = midiToScaleIndex(drag.startNote, state.scale.root, intervals);
        const steps = Math.round(-dy / 22);
        target = (startIdx != null)
          ? scaleIndexToMidi(startIdx + steps, state.scale.root, intervals)
          : applyScale(drag.startNote + steps);
      } else {
        // 18 px per semitone in chromatic mode.
        const semis = Math.round(-dy / 18);
        target = drag.startNote + semis;
      }
      target = Math.max(24, Math.min(95, target));
      if (t.notes[drag.anchor] !== target) {
        t.notes[drag.anchor] = target;
        if (!t.isDrumKit) t.lastEditedNote = target;
        renderStepGrid(t);
      }
      drag.moved = true;   // prevent endDrag from treating this as a click-to-toggle-off
      return;
    }
    const idx = idxFromPoint(e.clientX, e.clientY);
    if (idx !== drag.startIdx) drag.moved = true;
    if (idx === drag.lastIdx) return;
    drag.lastIdx = idx;
    if (idx > drag.anchor) drag.lengthMode = true;  // committed to resizing
    if (idx >= drag.anchor) { extendNote(t, drag.anchor, idx); renderStepGrid(t); }
  });
  grid.addEventListener("contextmenu", (e) => {
    const idx = idxFromPoint(e.clientX, e.clientY);
    const anchor = anchorCovering(t, idx);
    if (anchor < 0) return;
    e.preventDefault();
    const cell = grid.querySelector(`.sq-step[data-idx="${anchor}"]`);
    openStepEditor(t, anchor, cell || grid);
  });

  grid.addEventListener("dblclick", (e) => {
    // Two clicks in the same cell normally toggle on→off; nudge it back on and
    // crank velocity to full so a double-click slams the step to 100%.
    const idx = idxFromPoint(e.clientX, e.clientY);
    if (idx < 0 || idx >= t.length) return;
    e.preventDefault();
    if (!t.steps[idx]) startNote(t, idx);
    if (!t.velocities) t.velocities = new Array(t.length).fill(0.5);
    const anchor = anchorCovering(t, idx);
    const target = anchor >= 0 ? anchor : idx;
    t.velocities[target] = 1;
    renderStepGrid(t);
  });
  grid.addEventListener("pointerup", endDrag);
  // Cancelled: on a phone the grid is `touch-action: pan-y`, so a swipe that
  // starts on a step scrolls the page. By then the finger going down has
  // written a note (or a few px of drag has moved one's pitch), so put the
  // steps back: a scroll is not an edit.
  grid.addEventListener("pointercancel", (e) => {
    cancelLongPress();
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { before } = drag;
    drag = null;
    if (!before) return;
    lastClickTime = 0;                  // nor is it half of a double tap
    if (restoreSteps(t, before)) renderStepGrid(t);
  });
}
// ---- step editor popover ------------------------------------------------

