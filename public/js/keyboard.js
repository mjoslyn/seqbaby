// Computer keyboard → notes. Letter keys always play the active track's voice
// (except while a text field is focused), sustaining while held (note-on on
// keydown, note-off on keyup). The piano sits on the top two rows, so the home
// row is free for vim's hjkl: q row = white keys (q w e r t y u i o p [ ]),
// number row = black keys (2 3 5 6 7 9 0 =), z / x shift the octave.
//
// When a scale is active the WHITE keys map to the scale's degrees (root anchored
// near kbdBase) and the black keys go inert — everything you can play is in key.
// With no scale it's a plain chromatic piano.
//
// Record armed with the transport STOPPED is step input: a key writes at the
// step cursor instead of the playhead, and letting go of every key moves the
// cursor on past what was written. Vim mode's insert (vim.js) is how it is
// reached from the keyboard, and vim.js drives its cursor.

import { samplePitchMode } from "./buffers.js";
import { currentBpm, retriggerLFOs } from "./lfo.js";
import { invertChord, state } from "./state.js";
import { paintStepCursor, renderStepGrid } from "./stepGrid.js";
import { liveGeneratorOf } from "./stepSource.js";
import { anchorCovering, applyKbdArpToStep, applySampleDefaultsToStep, removeNote, resizeTrack, shiftPatternEdit, startNote } from "./track.js";
import { patternMeter, stepsPerBeatForMeter } from "./meter.js";
import { PHONE_MQ, setStatus } from "./dom.js";
import { CHORD_TYPES, SCALES, chordNotes, chordTypeForTones, diatonicChordNotes, midiToScaleIndex, quantizeToScale, scaleIndexToMidi } from "./theory.js";
import { strumOffsets } from "./theoryData.js";
import { stepsHeld } from "./rollNotes.js";
import { holdNoiseBed, releaseNoiseBed } from "./signal.js";
import { ensureAudio, wakeMasterBus } from "./transport.js";

const KBD_REC_VEL = 0.85;
const CAPTURE_WINDOW_SEC = 32;   // rolling lookback buffer for "capture"
const CAPTURE_GAP_SEC = 1.5;     // silence gap that separates phrases

// Rolling buffer of recently-played notes { midi, time, dur, chord, cpx } for
// Ableton-style retroactive capture — always accumulating while the keyboard
// plays. `dur` is filled in on key release (null while the note is still held),
// so capture can reproduce how long each note was actually held. A chord-mode
// press buffers one entry carrying its chord type instead of one per tone.
const captureBuffer = [];
function bufferForCapture(midi, time, chord = "", cpx = 0) {
  const entry = { midi, time, dur: null, chord, cpx };
  captureBuffer.push(entry);
  const cutoff = time - CAPTURE_WINDOW_SEC;
  while (captureBuffer.length && captureBuffer[0].time < cutoff) captureBuffer.shift();
  if (captureBuffer.length > 4000) captureBuffer.splice(0, captureBuffer.length - 4000);
  return entry;
}
/** Same monotonic clock the buffer is stamped with (independent of the audio ctx). */
const captureNow = () => performance.now() / 1000;

// Chromatic offset from the base note (state.kbdBase = the "q" key).
const KEY_SEMITONES = {
  q: 0, 2: 1, w: 2, 3: 3, e: 4, r: 5, 5: 6, t: 7, 6: 8, y: 9, 7: 10, u: 11,
  i: 12, 9: 13, o: 14, 0: 15, p: 16, "[": 17, "=": 18, "]": 19,
};
// Scale layout: white keys → scale-degree offsets. Keys absent from this map
// (the black row: 2 3 5 6 7 9 0 =) are silent while a scale is active.
const WHITE_DEGREE = { q: 0, w: 1, e: 2, r: 3, t: 4, y: 5, u: 6, i: 7, o: 8, p: 9, "[": 10, "]": 11 };

// Desktop-only: mobile has no physical keyboard (and the kbd controls are hidden
// by CSS below the 768px breakpoint), so note keys are gated to desktop widths.
export function isDesktopKeyboard() { return !PHONE_MQ?.matches; }

const HELD_HIT_DUR = 1.5;      // fallback note length for voices without note-off

// key(lowercase) → { t, midi, usedNoteOn } for currently-held keys.
const held = new Map();

/** The track that receives keyboard notes: the active one, else the first. */
function targetTrack() {
  if (state.activeTrackId != null) {
    const t = state.tracks.find(x => x.id === state.activeTrackId);
    if (t) return t;
  }
  return state.tracks[0] || null;
}

// True only for fields that actually consume typed letters, so a focused control
// swallows the keys. A range slider (or checkbox/button) keeps focus after you
// drag it but doesn't type — note keys should still play there without a re-click.
const TEXT_INPUT_TYPES = new Set([
  "text", "number", "search", "email", "password", "tel", "url",
  "date", "time", "datetime-local", "month", "week",
]);
export function isTypingTarget(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  // Only genuine text entry blocks note keys. A <select> keeps focus after you
  // pick a value, and its letter type-ahead would otherwise steal note keys (and
  // change the dropdown) — while the keyboard is on, note keys win instead.
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") return TEXT_INPUT_TYPES.has((el.type || "text").toLowerCase());
  return false;
}

// Resolve a key to a MIDI note for the current mode (chromatic or scale).
// Returns null for a key that plays nothing — under a scale that's the black
// row, which has no accidentals to play once every degree lives on a white key.
export function noteForKey(k) {
  const semi = KEY_SEMITONES[k];
  if (semi == null) return null;
  const intervals = state.scale.active ? SCALES[state.scale.mode] : null;
  if (!intervals) return clampNote(state.kbdBase + semi);
  const degree = WHITE_DEGREE[k];
  if (degree == null) return null;
  const root = state.scale.root | 0;
  const baseIdx = midiToScaleIndex(quantizeToScale(state.kbdBase, root, intervals), root, intervals) ?? 0;
  return clampNote(scaleIndexToMidi(baseIdx + degree, root, intervals));
}
const clampNote = n => Math.max(0, Math.min(127, Math.round(n)));

// Mirror the transport's per-hit sample options so a sampler/granular voice plays
// its region / fades / slices; harmless (ignored) for the synth voices.
export function hitOptsFor(t) {
  const sd = t.sampleDefaults || {};
  return {
    startOffset: sd.start ?? 0, endOffset: sd.end ?? 1,
    fadeIn: sd.fadeIn ?? 0, fadeOut: sd.fadeOut ?? 0, loopMode: sd.loopMode ?? "off", playMode: sd.play,
    pitchBase: t.isDrumKit ? 36 : 60, isDrumKit: t.isDrumKit,
    sampleSpeedMode: t.sampleSpeedMode, pitchLocked: t.pitchLock !== false, pitchShift: samplePitchMode(t) === "shift",
  };
}

// Whether keyboard chord mode is producing diatonic (scale-quantized) chords.
function scaleChordActive() {
  return !!(state.scale.active && SCALES[state.scale.mode] && state.kbdChordType);
}

// The arp controls only mean anything while chord mode is on (a single note has
// nothing to arpeggiate), so the group follows the chord picker, and its
// rate/range/direction follow the arp checkbox.
export function syncKbdArpUI() {
  const group = document.getElementById("kbd-arp");
  const opts = document.getElementById("kbd-arp-opts");
  if (!group || !opts) return;
  group.toggleAttribute("hidden", !state.kbdChordType);
  opts.toggleAttribute("hidden", !state.kbdArp);
  // An arp plays one note at a time, so a strum means nothing under one.
  document.getElementById("kbd-strum")?.toggleAttribute("hidden", !state.kbdChordType || !!state.kbdArp);
  const on = document.getElementById("kbd-arp-on");
  if (on) on.checked = !!state.kbdArp;
}

// What chord mode writes to a step for a given root: root + chord type + cpx,
// exactly like the step editor's own chord settings, so the piano roll shows one
// labelled root note instead of a stack. Under a scale the chord is diatonic, so
// its quality is looked up from the tones (Dmin for ii of C major, etc.); a
// voicing that isn't one of CHORD_TYPES (stacked thirds in a pentatonic scale,
// say) falls back to explicit notes so it still reproduces exactly.
// Used by a keypress and by a plain step click alike (see startNote).
export function chordSelectionFor(rootMidi) {
  const root = clampNote(rootMidi);
  const cpx = state.kbdChordCpx | 0;
  if (!scaleChordActive()) {
    // "on" is the scale-mode picker's value and isn't a real chord type — if the
    // scale went off before the picker was resynced, fall back to a plain note.
    const chord = CHORD_TYPES[state.kbdChordType] ? state.kbdChordType : "";
    return { root, chord, cpx: chord ? cpx : 0, extras: null };
  }
  // A keypress is already in-scale; a step click's root (the track's last-used
  // note) may not be, and an off-scale root has no diatonic chord at all.
  const inScale = clampNote(quantizeToScale(root, state.scale.root, SCALES[state.scale.mode]));
  const base = diatonicChordNotes(inScale, 3).map(clampNote);
  const type = chordTypeForTones(base);
  if (type) return { root: inScale, chord: type, cpx, extras: null };
  const tones = tonesFor(inScale);
  return { root: tones[0], chord: "", cpx: 0, extras: tones.length > 1 ? tones.slice(1) : null };
}

// The note/chord a keypress represents, for click-to-apply on a step. Chord mode
// yields a chord config (above); otherwise every held key is its own note — the
// lowest is the root, the rest are polyphonic extras.
function kbdSelection(pressedMidi) {
  if (state.kbdChordType) return chordSelectionFor(pressedMidi);
  const notes = [...new Set([...held.values()].map(r => Math.round(r.midi)).filter(Number.isFinite))].sort((a, b) => a - b);
  const root = notes.length ? notes[0] : Math.round(pressedMidi);
  return { root, chord: "", cpx: 0, extras: notes.length > 1 ? notes.slice(1) : null };
}

// In chord mode each single key plays a whole chord; otherwise just the one note.
// Under an active scale the chord is built diatonically (stacked scale-thirds, so
// the quality follows the scale degree) instead of from a fixed chord type.
// Returns the actual tones to sound.
function tonesFor(midi) {
  if (scaleChordActive()) {
    let tones = diatonicChordNotes(midi, 3);
    if (state.kbdChordCpx) tones = invertChord(tones, state.kbdChordCpx | 0);
    return tones.map(clampNote);
  }
  if (state.kbdChordType) {
    let tones = chordNotes(midi, state.kbdChordType);
    if (state.kbdChordCpx) tones = invertChord(tones, state.kbdChordCpx | 0);
    return tones.map(clampNote);
  }
  return [midi];
}

// ---- live arpeggiator (held chord keys) ---------------------------------
// The transport arps a *step*; this arps what you're playing right now, firing
// one note at a time for as long as the key is held. Notes are scheduled ahead
// on the audio clock (a timer only decides *when to schedule*, never when a note
// sounds), so the rate stays steady even when the JS timer drifts.
const ARP_LOOKAHEAD = 0.12;   // seconds of notes queued ahead of the audio clock
const ARP_TICK_MS = 25;

/** Expand chord tones into the arp's note order — same shape as the transport's. */
function arpSequence(tones) {
  const range = Math.max(1, Math.min(4, Number(state.kbdArpRange) || 1));
  const expanded = [];
  for (let o = 0; o < range; o++) for (const n of tones) expanded.push(clampNote(n + o * 12));
  switch (state.kbdArpDir) {
    case "down": return expanded.slice().reverse();
    case "updown": {
      const seq = expanded.concat(expanded.slice(0, -1).reverse().slice(0, -1));
      return seq.length ? seq : expanded;
    }
    default: return expanded;   // "up", and "random" (which picks per note below)
  }
}

/** Start arpeggiating `tones` on the track until the key is released. */
function startLiveArp(rec, t, tones, startAt, opts) {
  const seq = arpSequence(tones);
  if (!seq.length) return false;
  const rateSec = Math.max(0.02, (Number(state.kbdArpRate) || 0.25) * (60 / currentBpm()));
  const random = state.kbdArpDir === "random";
  const arp = { seq, i: 0, next: startAt, rateSec, timer: null };
  const tick = () => {
    const ctx = state.audioCtx;
    if (!ctx || !t.voice) return;
    while (arp.next < ctx.currentTime + ARP_LOOKAHEAD) {
      const n = random ? seq[Math.floor(Math.random() * seq.length)] : seq[arp.i % seq.length];
      const at = Math.max(arp.next, ctx.currentTime + 0.002);
      try { t.voice.hit(n, at, rateSec * 0.92, 0.85, { ...opts, stack: seq.length }); } catch (e) { console.warn("kbd arp hit", e); }
      t.fxRack?.notes([n], at);
      arp.i++;
      arp.next += rateSec;
    }
  };
  tick();                                   // first note immediately
  arp.timer = setInterval(tick, ARP_TICK_MS);
  rec.arp = arp;
  return true;
}

function stopLiveArp(rec) {
  if (!rec?.arp) return;
  clearInterval(rec.arp.timer);
  rec.arp = null;
}

async function pressNote(k, midi) {
  const t = targetTrack();
  if (!t) return;
  await ensureAudio();
  if (!t.voice || !held.has(k)) return;   // key may have been released during await
  // Stop leaves the master bus muted (see wakeMasterBus) — ask for it back, or
  // the note plays into a zeroed gain and you hear nothing.
  wakeMasterBus();
  const now = state.audioCtx.currentTime + 0.01;
  const opts = { ...hitOptsFor(t), stack: 1 };
  const rec = held.get(k);
  rec.t = t; rec.midi = midi;
  retriggerLFOs(t, now);
  const vel = rec.vel ?? 0.85;         // a computer key has no velocity; a MIDI key brings its own
  // The track is playing for as long as this key is down: its vinyl / cassette
  // beds open with the note and close a moment after the release (signal.js).
  holdNoiseBed(t); rec.bedHeld = true;
  const tones = tonesFor(midi);
  rec.tones = tones;
  opts.stack = tones.length;             // a chord already made (trellis.js)
  // Arp mode plays the chord one note at a time instead of as a block. It always
  // uses hit() (each arp note has its own length), so there's no note-off to send.
  if (state.kbdChordType && state.kbdArp && tones.length > 1) {
    rec.usedNoteOn = false;
    if (startLiveArp(rec, t, tones, now, opts)) return;
  }
  // Strum: each tone of a chord a few ms after the one before (theoryData.js).
  const strum = strumOffsets(tones, state.kbdChordType ? state.kbdStrum : 0, Infinity);
  rec.toneAt = strum.map(s => now + s);
  t.fxRack?.notes(tones, now);
  if (typeof t.voice.noteOn === "function") {
    rec.usedNoteOn = true;
    tones.forEach((n, i) => { try { t.voice.noteOn(n, rec.toneAt[i], vel, opts); } catch (e) { console.warn("kbd noteOn", e); } });
  } else {
    rec.usedNoteOn = false;
    tones.forEach((n, i) => { try { t.voice.hit(n, rec.toneAt[i], HELD_HIT_DUR, vel, opts); } catch (e) { console.warn("kbd hit", e); } });
  }
}

// Ableton-style Capture: quantize the last played phrase (the tail of the rolling
// buffer, after the most recent silence gap) into the active track's pattern,
// sizing the clip to the phrase (rounded up to whole bars). Note lengths come
// from how long each key was held, quantized to 16ths (minimum one step). Notes
// on the same 16th step stack as root + polyphonic extras. Works whether or not
// playing.
export function captureSequence() {
  const t = targetTrack();
  if (!t) return { ok: false, msg: "no active track" };
  if (!captureBuffer.length) return { ok: false, msg: "nothing to capture. Play some keys first" };
  // Isolate the last contiguous phrase (after any gap > CAPTURE_GAP_SEC).
  let start = 0;
  for (let i = captureBuffer.length - 1; i > 0; i--) {
    if (captureBuffer[i].time - captureBuffer[i - 1].time > CAPTURE_GAP_SEC) { start = i; break; }
  }
  const phrase = captureBuffer.slice(start);
  const bpm = currentBpm();
  const stepDur = (60 / bpm) / 4;          // one 16th-note step
  const t0 = phrase[0].time;
  const now = captureNow();
  const events = phrase.map(e => ({
    midi: Math.round(e.midi),
    step: Math.max(0, Math.round((e.time - t0) / stepDur)),
    // Still-held keys have no dur yet — measure them up to this moment.
    len: Math.max(1, Math.round((e.dur ?? Math.max(0, now - e.time)) / stepDur)),
    chord: e.chord || "",
    cpx: e.cpx | 0,
  }));
  // Size to where the last note *ends*, so a held tail isn't clipped away.
  const maxStep = events.reduce((m, e) => Math.max(m, e.step + e.len - 1), 0);
  const totalSteps = Math.min(128, Math.max(16, Math.ceil((maxStep + 1) / 16) * 16));
  // Size the clip, then clear it for a fresh capture.
  resizeTrack(t, totalSteps);
  for (let i = 0; i < totalSteps; i++) {
    t.steps[i] = 0; if (Array.isArray(t.lengths)) t.lengths[i] = 0;
    if (Array.isArray(t.notes)) t.notes[i] = null;
    if (Array.isArray(t.chords)) t.chords[i] = "";
    if (Array.isArray(t.complexities)) t.complexities[i] = 0;
    if (Array.isArray(t.extraNotes)) t.extraNotes[i] = null;
    if (Array.isArray(t.extraLengths)) t.extraLengths[i] = null;
  }
  // Group by step (wrap into length): midi → { len, chord, cpx }, longest wins
  // for a repeated note on the same step. Root = lowest, rest → extras.
  const byStep = new Map();
  for (const ev of events) {
    const s = ev.step % totalSteps;
    if (!byStep.has(s)) byStep.set(s, new Map());
    const at = byStep.get(s);
    const prev = at.get(ev.midi);
    at.set(ev.midi, {
      len: Math.max(prev?.len || 1, ev.len),
      chord: ev.chord || prev?.chord || "",
      cpx: ev.chord ? ev.cpx : (prev?.cpx | 0),
    });
  }
  let noteCount = 0;
  for (const [s, at] of byStep) {
    const notes = [...at.keys()].sort((a, b) => a - b);
    // Don't run past the clip. (A note that overlaps the *next* captured step is
    // also trimmed back to it — renderStepGrid enforces that, see maxLengthAt:
    // a track lane is monophonic in time, polyphony being chords + extras.)
    const lenOf = n => Math.max(1, Math.min(totalSteps - s, at.get(n)?.len || 1));
    const rootInfo = at.get(notes[0]);
    t.steps[s] = 1;
    if (Array.isArray(t.lengths)) t.lengths[s] = lenOf(notes[0]);
    if (Array.isArray(t.notes)) t.notes[s] = notes[0];
    if (Array.isArray(t.velocities)) t.velocities[s] = KBD_REC_VEL;
    // A chord-mode press restores as a chord config, so the roll shows one root.
    if (Array.isArray(t.chords)) t.chords[s] = rootInfo?.chord || "";
    if (Array.isArray(t.complexities)) t.complexities[s] = rootInfo?.chord ? (rootInfo.cpx | 0) : 0;
    applyKbdArpToStep(t, s, !!rootInfo?.chord);
    const extras = notes.slice(1);
    if (Array.isArray(t.extraNotes)) t.extraNotes[s] = extras.length ? extras : null;
    if (Array.isArray(t.extraLengths)) t.extraLengths[s] = extras.length ? extras.map(lenOf) : null;
    noteCount += notes.length;
  }
  if (!t.isDrumKit && byStep.size) t.lastEditedNote = t.notes[[...byStep.keys()].sort((a, b) => a - b)[0]];
  captureBuffer.length = 0;
  try { renderStepGrid(t); } catch {}
  return { ok: true, msg: `captured ${noteCount} note${noteCount === 1 ? "" : "s"} into ${totalSteps} steps on "${t.name}"` };
}

function releaseNote(k) {
  const rec = held.get(k);
  held.delete(k);
  stopLiveArp(rec);
  endLiveNote(rec);
  if (rec?.bedHeld) { rec.bedHeld = false; releaseNoiseBed(rec.t); }
  if (rec?.capture) {
    const now = captureNow();
    for (const e of rec.capture) e.dur = Math.max(0, now - e.time);
  }
  if (!rec || !rec.usedNoteOn || !rec.t?.voice) return;
  const now = (state.audioCtx?.currentTime ?? 0) + 0.005;
  // A key let go mid-strum still releases each tone after it has started.
  (rec.tones || []).forEach((n, i) => {
    const at = Math.max(now, (rec.toneAt?.[i] ?? 0) + 0.02);
    try { rec.t.voice.noteOff?.(n, at); } catch (e) { console.warn("kbd noteOff", e); }
  });
}

// Live-record onto the active track's currently-playing step (round-to-current-
// step quantize), one step long until the key is let go: then it is as long as
// it was held (endLiveNote). In chord mode the pressed key writes root + chord
// type + cpx. Otherwise keys that go down together are one step: the lowest is
// its root, the rest its polyphonic extras (t.extraNotes). A key still down
// from an earlier step is that step's long note, and stays out of this one.

/** The step the last live key wrote, which a key landing with it joins. */
let liveEntry = null;
/** Keys this close (seconds) are one chord even when a step line falls between them. */
const LIVE_CHORD_SEC = 0.04;

function captureNote(k, pressedMidi, vel = KBD_REC_VEL) {
  if (!state.kbdRecord || !state.playing) return;
  const t = targetTrack(), p = t?.patterns?.[t._patternIdx];
  if (!p || !Array.isArray(t.steps)) return;
  const len = t.length || t.steps.length;
  if (!len) return;
  const count = (t.trackTick ?? 0) - 1, now = captureNow();
  const joins = liveEntry && liveEntry.p === p && (liveEntry.count === count || now - liveEntry.at < LIVE_CHORD_SEC);
  if (!joins) liveEntry = { t, p, count, at: now, idx: ((count % len) + len) % len, len };
  const entry = liveEntry, idx = entry.idx;
  held.get(k).live = { entry, at: now, chord: !!state.kbdChordType };
  t.steps[idx] = 1;
  if (Array.isArray(t.lengths)) t.lengths[idx] = 1;
  if (Array.isArray(t.velocities)) t.velocities[idx] = vel;
  if (Array.isArray(t.extraNotes))   t.extraNotes[idx]   = null;
  if (Array.isArray(t.extraLengths)) t.extraLengths[idx] = null;
  if (state.kbdChordType) {
    // chord mode: store root + chord type + inversion (the transport expands it),
    // so the step reads as one chord rather than a stack of notes
    const sel = chordSelectionFor(pressedMidi);
    if (Array.isArray(t.notes)) t.notes[idx] = sel.root;
    if (Array.isArray(t.chords)) t.chords[idx] = sel.chord;
    if (Array.isArray(t.complexities)) t.complexities[idx] = sel.cpx;
    if (Array.isArray(t.extraNotes))   t.extraNotes[idx]   = sel.extras;
    if (Array.isArray(t.extraLengths)) t.extraLengths[idx] = sel.extras ? sel.extras.map(() => 1) : null;
    applyKbdArpToStep(t, idx, !!sel.chord);
    if (!t.isDrumKit) t.lastEditedNote = sel.root;
  } else {
    const notes = [...new Set([...held.values()].filter(r => r.live?.entry === entry).map(r => Math.round(r.midi)))].sort((a, b) => a - b);
    const root = notes[0];
    const extras = notes.slice(1);
    if (Array.isArray(t.notes)) t.notes[idx] = root;
    if (Array.isArray(t.chords)) t.chords[idx] = "";
    if (Array.isArray(t.complexities)) t.complexities[idx] = 0;
    if (Array.isArray(t.extraNotes))   t.extraNotes[idx]   = extras.length ? extras : null;
    if (Array.isArray(t.extraLengths)) t.extraLengths[idx] = extras.length ? extras.map(() => 1) : null;
    if (!t.isDrumKit) t.lastEditedNote = root;
  }
  try { renderStepGrid(t); } catch {}
}

/** A live-recorded key was let go: its note is as long as it was held, to the pattern's end at most. */
function endLiveNote(rec) {
  const live = rec?.live;
  if (!live) return;
  rec.live = null;
  const { t, p, idx, len } = live.entry, midi = Math.round(rec.midi);
  if (!p.steps?.[idx] || !Array.isArray(p.lengths)) return;      // cleared meanwhile
  const n = Math.min(Math.min(len, p.steps.length) - idx, stepsHeld(captureNow() - live.at, currentBpm(), t.speed));
  if (!(n >= 1)) return;
  const extras = p.extraNotes?.[idx] || [], lens = p.extraLengths?.[idx];
  if (live.chord) { p.lengths[idx] = n; if (lens) p.extraLengths[idx] = lens.map(() => n); }
  else if (p.notes?.[idx] === midi) p.lengths[idx] = n;
  else if (lens && extras.includes(midi)) lens[extras.indexOf(midi)] = n;
  else return;                                                  // written over by a later key
  // A stack's root is its longest note (rollNotes.js): the key held longest takes the place.
  if (!live.chord && lens) {
    const i = lens.indexOf(Math.max(...lens));
    if (lens[i] > p.lengths[idx]) {
      [p.notes[idx], extras[i]] = [extras[i], p.notes[idx]];
      [p.lengths[idx], lens[i]] = [lens[i], p.lengths[idx]];
    }
  }
  if (t.patterns?.[t._patternIdx] === p) { try { renderStepGrid(t); } catch {} }
}

/** The transport is stopping: keys still down are notes that end here. */
export function endLiveNotes() {
  for (const rec of held.values()) endLiveNote(rec);
  liveEntry = null;
}

// ---- step input ------------------------------------------------------------
// Record armed with the transport stopped. The keys held together are one
// entry (a chord is several keys down at once), written at the cursor as they
// land; the cursor moves on once they are all up. → while keys are down ties
// the entry one step longer instead of moving the cursor.

/** @type {{t: any, idx: number, len: number, keys: Set<string>} | null} */
let stepEntry = null;

export function stepInputActive() { return !!state.kbdRecord && !state.playing; }

/** The cursor as a step index on `t` (it is one number for every track, wrapped to each one's length). */
function cursorIdx(t) {
  const len = t.length || t.steps?.length || 0;
  if (!len) return 0;
  return (((state.kbdCursor | 0) % len) + len) % len;
}

/** A track step input can write to: not a bus, not one a generator is playing. */
function stepInputTrack() {
  const t = targetTrack();
  if (!t || !Array.isArray(t.steps)) return null;
  if (liveGeneratorOf(t)) { setStatus(`"${t.name}" is playing a live generator. Switch it off to write steps`, true); return null; }
  return t;
}

function writeEntry(t, idx, sel, len, vel = KBD_REC_VEL) {
  let { root, chord, cpx, extras } = sel;
  // As startNote does: a chord on a kit is one sample fired at three pitches.
  if (t.isDrumKit && chord) { chord = ""; cpx = 0; extras = null; }
  if (!t.steps[idx]) startNote(t, idx, root);
  t.steps[idx] = 1;
  t.lengths[idx] = len;
  t.notes[idx] = root;
  if (Array.isArray(t.velocities)) t.velocities[idx] = vel;
  if (Array.isArray(t.chords)) t.chords[idx] = chord || "";
  if (Array.isArray(t.complexities)) t.complexities[idx] = chord ? (cpx | 0) : 0;
  if (Array.isArray(t.extraNotes)) t.extraNotes[idx] = extras && extras.length ? extras.slice() : null;
  if (Array.isArray(t.extraLengths)) t.extraLengths[idx] = extras && extras.length ? extras.map(() => len) : null;
  applyKbdArpToStep(t, idx, !!chord);
  applySampleDefaultsToStep(t, idx);
  if (!t.isDrumKit) t.lastEditedNote = root;
}

/** A note key went down in step input: write it (with whatever else is held) at the cursor. */
function stepInputNote(k, midi, vel = KBD_REC_VEL) {
  if (stepEntry && !state.tracks.includes(stepEntry.t)) stepEntry = null;
  const t = stepEntry?.t || stepInputTrack();
  if (!t) return;
  if (!stepEntry) stepEntry = { t, idx: cursorIdx(t), len: 1, keys: new Set() };
  stepEntry.keys.add(k);
  writeEntry(t, stepEntry.idx, kbdSelection(midi), stepEntry.len, vel);
  try { renderStepGrid(t); } catch {}
}

function stepInputRelease(k) {
  if (!stepEntry || !stepEntry.keys.delete(k) || stepEntry.keys.size) return;
  const { t, idx, len } = stepEntry;
  stepEntry = null;
  state.kbdCursor = idx + len;
  paintStepCursor(t);
}

/** → with keys down: tie the entry one step longer. False when there is no entry to tie. */
export function extendStepEntry() {
  if (!stepEntry) return false;
  const { t, idx } = stepEntry;
  const room = (t.length || t.steps.length) - idx;
  if (stepEntry.len >= room) return true;
  stepEntry.len += 1;
  t.lengths[idx] = stepEntry.len;
  if (Array.isArray(t.extraLengths) && t.extraLengths[idx]) t.extraLengths[idx] = t.extraLengths[idx].map(() => stepEntry.len);
  try { renderStepGrid(t); } catch {}
  return true;
}

/** Move the step cursor by `d` steps on the active track, wrapping. */
export function moveStepCursor(d) {
  const t = targetTrack();
  if (!t) return;
  const len = t.length || t.steps.length;
  state.kbdCursor = (((cursorIdx(t) + d) % len) + len) % len;
  paintStepCursor(t);
}

/** Clear whatever note covers the cursor. `back` steps the cursor back first (backspace). */
export function clearStepAtCursor(back = false) {
  const t = stepInputTrack();
  if (!t) return;
  if (back) moveStepCursor(-1);
  const anchor = anchorCovering(t, cursorIdx(t));
  if (anchor < 0) return;
  removeNote(t, anchor);
  try { renderStepGrid(t); } catch {}
}

/** Enter: toggle the cursor's step (the track's usual note: C2 on a kit) and move on. */
export function toggleStepAtCursor() {
  const t = stepInputTrack();
  if (!t) return;
  const idx = cursorIdx(t);
  const anchor = anchorCovering(t, idx);
  if (anchor >= 0) removeNote(t, anchor);
  else { startNote(t, idx); if (Array.isArray(t.velocities)) t.velocities[idx] = KBD_REC_VEL; }
  state.kbdCursor = idx + 1;
  try { renderStepGrid(t); } catch {}
}

/** Arm / disarm recording: the record button's state, the body class, the cursor. */
export function setKbdRecord(on) {
  state.kbdRecord = !!on;
  stepEntry = null;
  document.getElementById("kbd-record")?.setAttribute("aria-pressed", String(!!on));
  document.body.classList.toggle("kbd-recording", !!on);
  const t = targetTrack();
  if (t) paintStepCursor(t);
}

/**
 * alt + , / . shifts the keyboard track's pattern a step earlier / later (with
 * shift: a beat), vim on or off. Matched on the physical key (`code`): on a Mac
 * the option layer turns , and . into other characters. Alt is what keeps it
 * clear of the piano (which ignores any modifier) and of vim (whose commands
 * are bare keys).
 * @returns {boolean} whether the key was taken
 */
function patternShiftKey(e) {
  if (!e.altKey || e.metaKey || e.ctrlKey) return false;
  if (e.code !== "Comma" && e.code !== "Period") return false;
  if (isTypingTarget(e.target)) return false;
  const t = targetTrack();
  if (!t || t.engineKey === "bus") return false;
  e.preventDefault();
  const by = e.shiftKey ? stepsPerBeatForMeter(patternMeter(t._patternIdx ?? state.activePattern)) : 1;
  shiftPatternEdit(t, e.code === "Comma" ? -by : by);
  return true;
}

function onKeyDown(e) {
  // A key vim mode already took (vim.js listens on window capture, first).
  if (e.defaultPrevented) return;
  if (patternShiftKey(e)) return;
  // Vim mode (vim.js): the letters are commands except in insert and play.
  if (state.vimMode && state.vimMode !== "insert" && state.vimMode !== "play") return;
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!isDesktopKeyboard()) return;
  if (isTypingTarget(e.target)) return;
  const k = e.key.toLowerCase();
  // A <select> keeps focus after a pick, and its native letter type-ahead can
  // run as the keydown's default action — the note key then switches the
  // dropdown (e.g. the engine) instead of playing. preventDefault alone isn't
  // reliable across browsers for select type-ahead, so drop the focus first.
  if (e.target?.tagName === "SELECT" && (KEY_SEMITONES[k] != null || k === "z" || k === "x")) {
    e.target.blur();
  }
  if (k === "z") { state.kbdBase = Math.max(0, state.kbdBase - 12); updateKbdOctaveLabel(); e.preventDefault(); return; }
  if (k === "x") { state.kbdBase = Math.min(108, state.kbdBase + 12); updateKbdOctaveLabel(); e.preventDefault(); return; }
  if (KEY_SEMITONES[k] == null || held.has(k)) return;
  const midi = noteForKey(k);
  // Inert note key (the black row under a scale) — still swallow it, so it can't
  // reach a focused control as type-ahead.
  if (midi == null) { e.preventDefault(); return; }
  e.preventDefault();
  kbdNoteDown(k, midi);
}

/**
 * A note key went down: play it on the keyboard's track, and record it when
 * record is armed (live onto the playing step, or at the step cursor while
 * stopped). The computer keyboard's own keydown ends here, and so does a note
 * from a MIDI controller (fm1.js), which is why `id` is any string that names
 * the key until kbdNoteUp(id), and `vel` (0..1) is the controller's velocity;
 * a computer key has none.
 * @param {string} k @param {number} midi @param {number} [vel]
 */
export function kbdNoteDown(k, midi, vel) {
  if (held.has(k) || !Number.isFinite(midi)) return;
  const v = Number.isFinite(vel) ? Math.max(0.05, Math.min(1, vel)) : undefined;
  held.set(k, { t: null, midi, tones: null, usedNoteOn: false, arp: null, vel: v });
  state.kbdLast = kbdSelection(midi);   // remember for click-to-apply on a step
  // Buffer for capture at press time (monotonic clock) — independent of whether
  // audio is unlocked, so Capture works like Ableton's retroactive capture. The
  // entries are kept on the held record so the release can stamp their length.
  {
    const now = captureNow();
    const sel = state.kbdLast;
    held.get(k).capture = sel.chord
      ? [bufferForCapture(sel.root, now, sel.chord, sel.cpx)]   // one chord, not one entry per tone
      : tonesFor(midi).map(n => bufferForCapture(n, now));
  }
  if (stepInputActive()) stepInputNote(k, midi, v);
  else captureNote(k, midi, v);
  pressNote(k, midi);
}

/** Hear notes on a track for a moment: nothing is held, captured or recorded. */
export async function hearNotes(t, notes, dur = 0.6, vel = 0.7) {
  await ensureAudio();
  if (!t?.voice || t.muted || !state.audioCtx) return;
  wakeMasterBus();
  holdNoiseBed(t, dur);
  const at = state.audioCtx.currentTime + 0.01;
  for (const n of t.voice.poly ? notes : notes.slice(0, 1)) { try { t.voice.hit(n, at, dur, vel, hitOptsFor(t)); } catch (e) { console.warn("hear", e); } }
}

/** The key `id` of kbdNoteDown was let go. */
export function kbdNoteUp(k) {
  releaseNote(k);
  stepInputRelease(k);
}

function onKeyUp(e) {
  kbdNoteUp((e.key || "").toLowerCase());
}

const _OCT_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** Update the top-bar readout of the keyboard's current base octave (z/x shifts). */
export function updateKbdOctaveLabel() {
  const el = document.getElementById("kbd-octave");
  if (!el) return;
  const b = Math.round(state.kbdBase);
  el.textContent = _OCT_NAMES[((b % 12) + 12) % 12] + (Math.floor(b / 12) - 1);
  window.dispatchEvent(new Event("seqbaby:kbdoctave"));
}

let _installed = false;
export function initComputerKeyboard() {
  if (_installed) return;
  _installed = true;
  updateKbdOctaveLabel();
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", resetKbdKeys);
  // Selects don't need to keep focus once a value is committed, and a focused
  // select turns the next note key into type-ahead (see onKeyDown). Blur on
  // change so the keyboard goes straight back to playing notes.
  document.addEventListener("change", (e) => {
    if (e.target?.tagName === "SELECT") e.target.blur();
  });
}

/** Release + forget all held keys — call when the feature is toggled off. */
export function resetKbdKeys() {
  for (const k of [...held.keys()]) releaseNote(k);
  held.clear();
  stepEntry = null;
  state.kbdLast = null;
}
