/**
 * Weave: a track's pattern crossed with another one, live, with nothing
 * written. The other is another track's pattern or another slot of the same
 * track. This is the crossing itself, over plain arrays; weaveUI.js is the
 * track and DOM half. Imports only rollNotes.js (itself import-free), so
 * `node --test` and the song builder run it.
 *
 *   rhythm   their rhythm, my notes
 *   notes    my rhythm, their notes
 *   beats    a beat of mine, a beat of theirs
 *   passes   once through mine, once through theirs
 *
 * In the first two the k-th hit takes the k-th note, going round when there
 * are more hits than notes, so a melody keeps its order on a new rhythm.
 */

import { BLANK_STEP, NOTE_STEP_KEYS } from "./rollNotes.js";

export const WEAVE_RULES = ["rhythm", "notes", "beats", "passes"];
export const WEAVE_LABELS = {
  rhythm: "their rhythm, my notes", notes: "my rhythm, their notes",
  beats: "beat by beat", passes: "pass by pass",
};

/** What a hit is, apart from its pitch: when, how long, how hard, whether. */
const RHYTHM_KEYS = new Set(["lengths", "velocities", "offsets", "ratchets", "probs", "conds"]);
const PITCH_KEYS = NOTE_STEP_KEYS.filter(k => !RHYTHM_KEYS.has(k));

/** The stored settings with `slot` (-1: whatever the other track is playing) in range. */
export function normalizeWeave(w, slots = 32) {
  if (!w || typeof w !== "object") return null;
  const slot = Math.round(Number(w.slot));
  return { on: !!w.on, rule: WEAVE_RULES.includes(w.rule) ? w.rule : "rhythm", slot: slot >= 0 && slot < slots ? slot : -1 };
}

const stepsOf = (p) => p?.steps?.length || 0;
const hits = (p) => { const out = []; for (let i = 0; i < stepsOf(p); i++) if (p.steps[i]) out.push(i); return out; };
const read = (p, key, i) => { const v = p[key]?.[i]; return v === undefined ? BLANK_STEP[key] : v; };

/**
 * The crossed pattern, as long as `mine`: the same per-step arrays a pattern
 * has. `mine` as it is when the other has nothing in it.
 * @param {Record<string, any[]>} mine @param {Record<string, any[]>} theirs
 * @param {string} rule
 * @param {{pass?: number, beat?: number, pitched?: boolean}} [opts]
 *   `pass`: how many times round; `beat`: steps in a beat; `pitched` false: a
 *   drum part is on one side, so only rhythm crosses and every pitch is mine
 */
export function weavePattern(mine, theirs, rule, { pass = 0, beat = 4, pitched = true } = {}) {
  const len = stepsOf(mine), n = stepsOf(theirs), their = hits(theirs), my = hits(mine);
  if (!len || !their.length) return mine;
  const out = { steps: new Array(len).fill(0) };
  for (const k of NOTE_STEP_KEYS) out[k] = new Array(len).fill(BLANK_STEP[k]);
  const put = (i, rhythm, ri, pitch, pi) => {
    out.steps[i] = 1;
    for (const k of NOTE_STEP_KEYS) {
      const own = PITCH_KEYS.includes(k);
      if (own ? pitch : rhythm) out[k][i] = own ? read(pitch, k, pi) : read(rhythm, k, ri);
    }
    const span = out.lengths[i] || 1;
    if (out.extraLengths[i]) out.extraLengths[i] = out.extraLengths[i].map(l => Math.min(span, l));
  };
  let count = 0;
  const myNote = () => (my.length ? my[count % my.length] : -1);
  for (let i = 0; i < len; i++) {
    const j = i % n;
    const theirTurn = rule === "rhythm" ? true : rule === "notes" ? false
      : rule === "beats" ? Math.floor(i / beat) % 2 === 1 : pass % 2 === 1;
    const src = theirTurn ? theirs : mine, at = theirTurn ? j : i;
    if (!src.steps[at]) continue;
    if (rule === "notes") put(i, mine, i, pitched ? theirs : mine, pitched ? their[count % their.length] : i);
    else if (theirTurn && (rule === "rhythm" || !pitched)) put(i, theirs, j, my.length ? mine : null, myNote());
    else put(i, src, at, src, at);
    count++;
  }
  // A note written long is cut where the other side's turn begins, or it would ring over it.
  if (rule === "beats") for (let i = 0; i < len; i++) {
    if (out.steps[i]) out.lengths[i] = Math.min(out.lengths[i] || 1, beat - (i % beat));
  }
  return out;
}
