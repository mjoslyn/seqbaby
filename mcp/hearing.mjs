// What the studio heard, read as notes for the model that wrote the song.
//
// A compose turn runs where there is no audio (a Durable Object), so the model
// writes blind: a filter shut on a sub, a part twelve dB over the rest and a
// bus nothing reaches all look fine in the JSON. The browser that asked for
// the turn has the engine, though. Before a turn that changed the song
// finishes, the panel plays that song silently in a hidden studio
// (public/js/measure.js, app/enginePlayer.ts), reads every track's meter per
// section, and posts the numbers back. This file is the server's half: it
// takes that report as untrusted input (numbers only, clamped, indices
// checked against the song) and turns it into sentences.
//
// Plain JS, no DOM: the job object and `node --test` run it.

import { trackRole } from "../public/js/songBuilder.js";

const SILENT_DB = -55;
const HOT_DB = 3;
const MAX_SECTIONS = 8;
/** The bands a reading's spectrum is cut into (public/js/measure.js's
 *  BAND_EDGES: under 60Hz, to 200, to 500, to 2k, to 6k, above), each as its
 *  share of the power in dB under the whole. */
export const BANDS = ["sub", "low", "lowmid", "mid", "presence", "air"];
const bandsOf = (v) => {
  if (!Array.isArray(v) || v.length !== BANDS.length) return null;
  const out = v.map((x) => num(x, -60, 0));
  return out.every((x) => x != null) ? out.map((x) => Math.round(x * 10) / 10) : null;
};
const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
/** An index is in range or it is nothing: clamping one would name another track. */
const idx = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

/**
 * The browser's report, cut down to what is believable about `song`, or null.
 * Shape in: { sections: [{ pattern, seconds, samples, master: { rmsDb, peakDb },
 * tracks: [{ index, rmsDb, peakDb }] }] }.
 */
export function sanitizeReport(raw, song) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.sections)) return null;
  const count = song?.tracks?.length || 0;
  const sections = [];
  for (const s of raw.sections.slice(0, MAX_SECTIONS)) {
    const pattern = idx(s?.pattern, 0, 31);
    const seconds = num(s?.seconds, 0, 60);
    const samples = num(s?.samples, 0, 100000);
    const rmsDb = num(s?.master?.rmsDb, -120, 24), peakDb = num(s?.master?.peakDb, -120, 24);
    if (pattern == null || seconds == null || samples == null || rmsDb == null || peakDb == null) continue;
    // Too few reads to say anything: a tab in the background runs its timers
    // once a second.
    if (samples < 8 || seconds < 1) continue;
    const seen = new Set();
    const tracks = [];
    for (const t of Array.isArray(s.tracks) ? s.tracks.slice(0, 64) : []) {
      const index = idx(t?.index, 0, count - 1);
      const r = num(t?.rmsDb, -120, 24), p = num(t?.peakDb, -120, 24);
      if (index == null || r == null || p == null || seen.has(index)) continue;
      seen.add(index);
      // `loudDb` (the level its louder moments reach) and `bands` are newer
      // than the report: an engine cached from before them sends neither.
      const l = num(t?.loudDb, -120, 24), b = bandsOf(t?.bands);
      tracks.push({ index, rmsDb: Math.round(r * 10) / 10, peakDb: Math.round(p * 10) / 10, ...(l != null ? { loudDb: Math.round(l * 10) / 10 } : {}), ...(b ? { bands: b } : {}) });
    }
    const ml = num(s?.master?.loudDb, -120, 24), mb = bandsOf(s?.master?.bands);
    sections.push({ pattern, seconds, samples, master: { rmsDb: Math.round(rmsDb * 10) / 10, peakDb: Math.round(peakDb * 10) / 10, ...(ml != null ? { loudDb: Math.round(ml * 10) / 10 } : {}), ...(mb ? { bands: mb } : {}) }, tracks });
  }
  return sections.length ? { sections } : null;
}

/** Whether track `t` starts a note in pattern `p` inside the first `seconds`. */
function playsEarly(song, t, p, seconds) {
  if (t.euclid?.on || t.chance?.on) return true;
  const pat = t.patterns?.[p];
  if (!pat?.steps?.some(Boolean)) return false;
  const stepSec = 60 / (Number(song.bpm) || 120) / 4 / (t.speed > 0 ? t.speed : 1);
  const within = Math.floor((seconds * 0.6) / stepSec);
  return pat.steps.slice(0, Math.max(1, within)).some(Boolean);
}

const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
const list = (xs) => xs.join(", ");

// The spectrum, read cautiously: each line is drawn well outside what a
// finished song usually measures, so a note is a real lopsidedness and not a
// matter of taste. Reasoned thresholds, checked against published songs (none
// of which trips more than one), not against any reference curve.
const MUD_DB = -2.5;      // over half the power between 200 and 500Hz
const HARSH_DB = -6;      // a quarter of it between 2k and 6k
const FIZZ_DB = -5;       // a third of it above 6k
const DULL_DB = -30;      // a thousandth of it above 2k
const THIN_DB = -14;      // under a twentieth below 200Hz
const LOWS_ONLY_DB = -18; // a bass with nothing above 200Hz

/**
 * What to tell the model about a (sanitized) report.
 * @param {{ levels?: boolean, moved?: Set<number>, trimmed?: boolean }} [opts]
 *        what was already put right in code (loudness.mjs), and so is not
 *        said: `moved` the tracks whose level was moved, `trimmed` a hot
 *        master brought down; `levels: false` leaves out every balance note
 * @returns {{ notes: string[], table: string }} `notes` are the problems;
 *          `table` is every reading, for it to judge the balance itself
 */
export function hearingNotes(song, report, { levels = true, moved = new Set(), trimmed = false } = {}) {
  const notes = [];
  const tracks = song.tracks || [];
  const soloed = tracks.some((t) => t.soloed);
  const silentIn = new Map(), loud = new Map(), buried = new Map();
  const hot = [], quiet = [];
  const lines = [];
  const mud = [], harsh = [], dull = [], thin = [];
  const lowsOnly = new Set();
  let full = 0;
  for (const sec of report?.sections || []) {
    const audible = [];
    const cells = [];
    for (const m of sec.tracks) {
      const t = tracks[m.index];
      if (!t || t.engineKey === "bus") continue;
      // A part with nothing written in this pattern is not in the reading.
      if (!t.euclid?.on && !t.chance?.on && !t.patterns?.[sec.pattern]?.steps?.some(Boolean)) continue;
      cells.push(`${m.index} ${t.name} ${m.rmsDb}/${m.peakDb}`);
      if (t.muted || soloed) continue;
      const role = trackRole(t);
      if (m.bands && (role === "bass" || role === "sub") && m.peakDb >= SILENT_DB && m.bands.slice(2).every((b) => b < LOWS_ONLY_DB)) lowsOnly.add(m.index);
      if (m.peakDb < SILENT_DB) {
        if (playsEarly(song, t, sec.pattern, sec.seconds)) (silentIn.get(m.index) || silentIn.set(m.index, []).get(m.index)).push(sec.pattern);
      } else audible.push(m);
    }
    lines.push(`pattern ${sec.pattern}: master ${sec.master.rmsDb}/${sec.master.peakDb} | ${cells.join(" | ")}`);
    const mid = median(audible.map((m) => m.rmsDb));
    if (mid != null && audible.length >= 3) {
      for (const m of audible) {
        const d = m.rmsDb - mid;
        // A kick or a sub is meant to lead; give them more room before saying so.
        const role = trackRole(tracks[m.index]);
        const over = role === "kick" || role === "sub" ? 16 : 12;
        if (d > over && d > (loud.get(m.index) ?? 0)) loud.set(m.index, d);
        if (d < -22 && d < (buried.get(m.index) ?? 0)) buried.set(m.index, d);
      }
    }
    // The reading is taken before the limiter (-2dB), and one kick at its
    // usual level already touches it: only a mix well into it is said.
    if (sec.master.peakDb > HOT_DB) hot.push(`${sec.pattern} (${sec.master.peakDb}dB)`);
    else if (audible.length >= 3 && sec.master.rmsDb < -32) quiet.push(`${sec.pattern} (${sec.master.rmsDb}dB)`);
    // The spectrum of a section with enough in it to be a mix.
    const b = sec.master.bands;
    if (b && audible.length >= 3 && !soloed) {
      full++;
      const [sub, low, lowmid, , presence, air] = b;
      if (lowmid > MUD_DB) mud.push(sec.pattern);
      if (presence > HARSH_DB || air > FIZZ_DB) harsh.push(sec.pattern);
      if (presence < DULL_DB && air < DULL_DB) dull.push(sec.pattern);
      const lows = audible.some((m) => ["kick", "bass", "sub"].includes(trackRole(tracks[m.index])));
      if (lows && sub < THIN_DB && low < THIN_DB) thin.push(sec.pattern);
    }
  }
  const name = (i) => `track ${i} (${tracks[i].name})`;
  for (const [i, pats] of silentIn) notes.push(`${name(i)} has notes in pattern${pats.length > 1 ? "s" : ""} ${list(pats)} but made no sound there. Look at its filter cutoff, its volume, the octave its notes are in, and where it is sent`);
  if (levels) {
    for (const [i, d] of loud) if (!moved.has(i)) notes.push(`${name(i)} is ${Math.round(d)}dB louder than the middle of the mix: bring its vol down`);
    for (const [i, d] of buried) if (!moved.has(i)) notes.push(`${name(i)} is ${Math.round(-d)}dB under the middle of the mix, close to inaudible: bring its vol up, or open its filter`);
    if (hot.length && !trimmed) notes.push(`the master is into the limiter in pattern${hot.length > 1 ? "s" : ""} ${list(hot)}: pull the loudest tracks down a little rather than leaning on it`);
    if (quiet.length) notes.push(`the whole mix is quiet in pattern${quiet.length > 1 ? "s" : ""} ${list(quiet)}: raise the parts that carry it`);
  }
  // Tone, which no fader fixes. A section is allowed to be dark (an intro, a
  // breakdown): only a song that is dull in EVERY full section is told so.
  const pats = (xs) => `pattern${xs.length > 1 ? "s" : ""} ${list(xs)}`;
  for (const i of lowsOnly) notes.push(`${name(i)} has almost nothing above 200Hz, so a phone or a laptop will not play it at all: give it harmonics (drive, a brighter shape, a little saturation in its rack)`);
  if (mud.length) notes.push(`more than half the mix's energy sits between 200 and 500Hz in ${pats(mud)}: it will sound boxy. Cut the low mids (set_eq lomid) on the pads, keys or guitars, or move one of them up an octave`);
  if (harsh.length) notes.push(`the top is very strong in ${pats(harsh)} (a large share of the energy above 2kHz): it will sound harsh. Close a filter, lower a resonance, or bring the hats and cymbals down`);
  if (full >= 1 && dull.length === full) notes.push(`there is almost nothing above 2kHz anywhere in the song: it will sound dull and muffled. Open a filter on the lead or chords, or add hats or a shaker`);
  if (thin.length) notes.push(`the bottom is thin in ${pats(thin)} although a kick or bass plays there: check the bass's octave (C1 to C3) and its filter, and the kick's tune`);
  return { notes, table: lines.join("\n") };
}

/**
 * The message a turn is sent back with after a listen, or null to let it stop.
 * @param {{ levels?: boolean, moved?: Set<number>, trimmed?: boolean, again?: boolean, did?: string }} [opts]
 *        the first three as in hearingNotes; `again`: the song will be
 *        listened to once more after the fix; `did`: what was already put
 *        right in code, to say so
 */
export function hearingNudge(song, report, { levels = true, moved = new Set(), trimmed = false, again = false, did = "" } = {}) {
  const { notes, table } = hearingNotes(song, report, { levels, moved, trimmed });
  if (!notes.length) return null;
  return `The studio played the song back and read the meters (rms/peak in dB per track, per pattern):\n${table}\n\nWhat that shows:\n- ${notes.join("\n- ")}\n${did ? `${did}\n` : ""}Fix these, then reply. The readings are of the song as it stood; ${again ? "it will be played back once more after your fix, to check it." : "you will not get another listen this turn."}`;
}
