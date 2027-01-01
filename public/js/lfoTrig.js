// The notes that restart a retriggered LFO (`cfg.retrig`, lfo.js), as times on
// the audio clock. Pure, no imports.
//
// The transport plays notes ahead of time, so the list holds the last note
// heard and any still to come: what a shape is doing NOW is counted from the
// first, what is being scheduled from the newest.

/** Add a note at `at`. False when one at or after it is there already (a chord, a strum). */
export function pushTrig(list, at, now) {
  if (!Number.isFinite(at) || (list.length && at <= list[list.length - 1] + 1e-4)) return false;
  list.push(at);
  while (list.length > 1 && list[1] <= now) list.shift();
  return true;
}

/** The last note at or before `now`, or null. */
export function lastTrig(list, now = Infinity) {
  for (let i = (list?.length ?? 0) - 1; i >= 0; i--) if (list[i] <= now) return list[i];
  return null;
}

/** A random shape's sequence for the note at `trig`: a new one each note, not the same draw again. */
export function trigSeed(seed, trig) {
  return trig == null ? seed : (seed ^ Math.imul(Math.round(trig * 1000) | 0, 0x9e3779b1)) >>> 0;
}
