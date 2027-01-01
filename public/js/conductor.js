/**
 * The conductor: one chord progression for the song, which the melodic tracks
 * follow. This is the arithmetic (the progression as data, which chord a beat
 * is in, and what a note becomes under it); conductorUI.js is the studio half.
 * Imports only theoryData.js, so `node --test`, the transport and the song
 * builder read one answer.
 *
 *   { on, chords: [{ root, type, beats }] }
 *
 * `root` is semitones above the song's key, 0..11, so changing the key moves
 * the progression with it. `type` is a CHORD_TYPES key. The progression counts
 * beats from play and goes round.
 *
 * A track's notes are written against the key's home chord. What a track does
 * with the chord is its own `follow`:
 *
 *   move    the part moves with the chord along the scale, keeping its shape
 *   chord   every note goes to the nearest note of the chord
 *   root    every note goes to the nearest root of the chord (a bass)
 *   off     plays what is written
 */

import { CHORD_TYPES, SCALES, canonicalChord } from "./theoryData.js";
import { NOTE_NAMES } from "./constants.js";

export const CONDUCTOR_MAX = 16;
export const CONDUCTOR_BEATS = [1, 2, 3, 4, 6, 8, 12, 16];
export const CONDUCTOR_TYPES = Object.keys(CHORD_TYPES).filter(Boolean);
export const FOLLOWS = ["move", "chord", "root", "off"];
export const FOLLOW_LABELS = { move: "moves with it", chord: "chord notes", root: "root only", off: "off" };

const mod = (v, n) => ((v % n) + n) % n;
const pc12 = (v) => mod(Math.round(v), 12);

/** The scale chords are built on: the song's when it has seven whole degrees, else plain major or minor by its third. */
export function harmonicScale(mode) {
  const iv = SCALES[mode];
  if (iv?.length === 7 && iv.every(Number.isInteger)) return iv;
  return iv && iv.includes(4) && !iv.includes(3) ? SCALES.major : SCALES.minor;
}

/** The CHORD_TYPES key for these intervals, or "" when it has none. */
function typeOf(tones) {
  return CONDUCTOR_TYPES.find(k => CHORD_TYPES[k].length === tones.length && CHORD_TYPES[k].every((v, i) => v === tones[i])) || "";
}

/**
 * The chord the key has on a degree (0 the home chord), as a triad or, with
 * `seventh`, its seventh. A stack with no name of its own falls back to the
 * triad, and that to the chord its third says.
 */
export function degreeChord(mode, degree, seventh = false) {
  const iv = harmonicScale(mode), n = iv.length, d = mod(degree, n);
  const at = (k) => iv[(d + k) % n] + (d + k >= n ? 12 : 0) - iv[d];
  const triad = [0, at(2), at(4)];
  const type = (seventh && typeOf([...triad, at(6)])) || typeOf(triad) || (at(2) === 4 ? "maj" : "min");
  return { root: iv[d], type };
}

/** A progression to start from, four bars in the key: i VI III VII in a minor key, I V vi IV in a major one. */
export function startingChords(mode) {
  const degrees = harmonicScale(mode)[2] === 4 ? [0, 4, 5, 3] : [0, 5, 2, 6];
  return degrees.map(d => ({ ...degreeChord(mode, d), beats: 4 }));
}

/** A chord as stored, or null when it is not one. */
export function normalizeChord(c) {
  if (!c || typeof c !== "object" || !Number.isFinite(Number(c.root))) return null;
  const type = canonicalChord(c.type);
  const beats = Math.round(Number(c.beats));
  return { root: pc12(Number(c.root)), type: type && CHORD_TYPES[type] ? type : "maj", beats: beats >= 1 ? Math.min(64, beats) : 4 };
}

/** The conductor as stored, or null for a song with none. */
export function normalizeConductor(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.chords)) return null;
  const chords = raw.chords.map(normalizeChord).filter(Boolean).slice(0, CONDUCTOR_MAX);
  return chords.length ? { on: !!raw.on, chords } : null;
}

export function progressionBeats(chords) { return (chords || []).reduce((a, c) => a + c.beats, 0); }

/** Which chord of the progression a beat is in (-1: there are none). */
export function chordIndexAt(chords, beat) {
  const total = progressionBeats(chords);
  if (!total) return -1;
  let b = mod(Math.floor(beat), total);
  for (let i = 0; i < chords.length; i++) { if (b < chords[i].beats) return i; b -= chords[i].beats; }
  return chords.length - 1;
}

/** "Am", "F", "G7": a chord's name in the key. */
export function chordName(chord, keyRoot = 0) {
  if (!chord) return "-";
  const t = { maj: "", min: "m", dom7: "7", min7: "m7", m7b5: "m7b5" }[chord.type] ?? chord.type;
  return `${NOTE_NAMES[pc12(chord.root + keyRoot)]}${t}`;
}

/** A track's follow as stored: a known one, else null (its default). */
export function normalizeFollow(f) { return FOLLOWS.includes(f) ? f : null; }

/** `move`: the note, the chord's degrees further along the scale, a borrowed chord's own notes taken where it has them. */
function moveNote(n, chord, root, iv, chordPcs) {
  const N = iv.length;
  // The chord's root as a degree: the nearest one, the upper of two.
  let deg = 0, best = Infinity;
  iv.forEach((v, i) => { const d = Math.abs(v - chord.root); if (d <= best) { best = d; deg = i; } });
  if (12 - chord.root < best) deg = 0;
  const shift = deg <= N / 2 ? deg : deg - N;        // the short way round
  const rel = n - root, oct = Math.floor(rel / 12), at = rel - oct * 12;
  let i = 0;
  for (let k = 0; k < N; k++) if (iv[k] <= at + 1e-6) i = k;
  const off = at - iv[i];                            // a note outside the scale keeps its distance
  const to = i + shift, wrap = Math.floor(to / N);
  const out = root + (oct + wrap) * 12 + iv[mod(to, N)] + off;
  if (off || chordPcs.has(pc12(out))) return out;
  for (const d of [-1, 1]) {
    const p = pc12(out + d);
    if (chordPcs.has(p) && !iv.includes(pc12(p - root))) return out + d;
  }
  return out;
}

/** The nearest pitch to `n` whose class is in `pcs`, the lower of two; past those already `used`. */
function nearest(n, pcs, used) {
  const base = Math.round(n);
  for (let d = 0; d < 48; d++) {
    for (const c of d ? [base - d, base + d] : [base]) if (pcs.has(pc12(c)) && !used.has(c)) return c;
  }
  return n;
}

/**
 * A step's notes under a chord. Same length and order as `notes` (the caller
 * keeps a duration beside each), and a stack never folds onto one pitch.
 * @param {number[]} notes @param {{root: number, type: string}|null} chord
 * @param {string} follow @param {{root: number, mode: string}} key
 */
export function followNotes(notes, chord, follow, key) {
  if (!chord || !follow || follow === "off") return notes;
  const root = key?.root | 0, pcs = new Set((CHORD_TYPES[chord.type] || [0]).map(i => pc12(root + chord.root + i)));
  if (follow === "move") {
    const iv = harmonicScale(key?.mode);
    return notes.map(n => moveNote(n, chord, root, iv, pcs));
  }
  const want = follow === "root" ? new Set([pc12(root + chord.root)]) : pcs, used = new Set();
  return notes.map(n => { const to = nearest(n, want, used); used.add(to); return to; });
}
