// The mix and feel pass: what a compose turn's song gets in CODE, after the
// model has stopped writing.
//
// What a model does badly from a description and a function does the same way
// every time: a level per part, the song's groove (groove.mjs: accents on a
// part written at one velocity and timing on a part with nothing off the
// grid, from ONE map every track shares), a bass ducked under the kick it
// sits on, and a room for the parts to share. Each works only on what the
// turn itself wrote:
//
//   levels      tracks the turn ADDED: the fader that puts the sound at its
//               role's level, from how loud that engine and preset measured
//               (loudness.mjs). A fader the model set is read as a trim
//               around that level, since it was a guess at an absolute
//   velocities  patterns the turn wrote where every hit is the same velocity
//   timing      patterns the turn wrote with nothing off the grid (not the
//               kick's: it is the clock)
//   sidechain   a bass or sub the turn wrote that plays on most of the
//               kick's hits with no compressor of its own
//   room        a reverb bus and a send from each part the turn added, when
//               the turn built the song and gave nothing a reverb or delay
//
// So an accent pattern the model spelled, a compressor it set, a song with a
// reverb in it, and anything in the song before the turn are never touched.
// Running it twice changes nothing the second time: a shaped part is no
// longer flat, a nudged one no longer on the grid, and what was levelled,
// ducked or sent is remembered per song object for as long as it lives (one
// turn), so a level the model sets AFTER the pass stays where it put it.
//
// Every number is a function of the step's place in the bar, the same for
// every track: the same song polishes the same way, with no seed to carry.
//
// Plain JS, no DOM: the compose job's Durable Object and `node --test` run it.

import { DEFAULT_GROOVE, grooveTrack, normalizeGroove } from "./groove.mjs";
import { tableVol } from "./loudness.mjs";
import { SILVERBOX_MAX_RESO, SILVERBOX_SAFE_HZ, SILVERBOX_TOP_NOTE, addTrack, kickClashes, setFx, setSend, silverboxPeakHz, silverboxWhistle, trackRole } from "../public/js/songBuilder.js";

/** A level per role, 0..1 on the track's fader. Unity-ish for what carries
 *  the song, well under it for what fills the top. */
export const ROLE_LEVEL = {
  kick: 0.86, sub: 0.8, bass: 0.76, snare: 0.74, vox: 0.7, lead: 0.68,
  part: 0.66, keys: 0.58, perc: 0.55, hat: 0.5, pad: 0.5, cymbal: 0.46, texture: 0.42,
};

const trackKey = (t) => `${t?.engineKey}\n${t?.name}`;
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/** A request that wants the machine left on: no feel pass. */
const MECHANICAL_RE = /\b(chip ?tune|8[- ]?bit|bitpop|mechanical|robotic|quanti[sz]ed|rigid|on the grid|no swing|straight sixteenths|kraftwerk)\b/i;
export const wantsMechanical = (message) => MECHANICAL_RE.test(String(message || ""));

/**
 * Which of the song's tracks and patterns this turn wrote, against the session
 * it was handed. Tracks are matched by engine + name, in order, as the merge
 * that will write them matches them.
 */
function turnsWork(song, before) {
  const pool = new Map();
  for (const t of before?.tracks || []) {
    const k = trackKey(t);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(t);
  }
  return (song.tracks || []).map((t) => {
    const was = pool.get(trackKey(t))?.shift() || null;
    const wrote = (t.patterns || []).map((p, i) => !!p?.steps?.some(Boolean) && JSON.stringify(p) !== JSON.stringify(was?.patterns?.[i] ?? null));
    return { t, added: !was, wrote };
  });
}

/**
 * The one thing the pass takes DOWN instead of filling in: a silverbox that
 * would hurt. Its resonance whistles at the filter's corner (no key
 * tracking), so high resonance over a sweep reaching several kHz is a
 * squeal, and a line up in octave 5 is shrill on top of it. On a silverbox
 * this turn added or wrote: the resonance is capped, the env mod (then the
 * cutoff) pulled back until the sweep tops out where it is safe, and the
 * patterns it wrote come down by octaves until the top note is in range.
 */
function tameSilverbox(t, wrote) {
  const did = [];
  const floor2 = (v) => Math.floor(v * 100) / 100;   // down, never up: rounding up lands back over the line
  const P = t.params || (t.params = {});
  const capLane = (key, max) => {
    for (const p of t.patterns || []) {
      const lane = p?.automation?.[key];
      if (lane?.enabled && Array.isArray(lane.values)) lane.values = lane.values.map((v) => (Number(v) > max ? max : v));
    }
  };
  let w = silverboxWhistle(t);
  if (w.reso > SILVERBOX_MAX_RESO) {
    if (Number(P.timb ?? 0.5) > SILVERBOX_MAX_RESO) P.timb = SILVERBOX_MAX_RESO;
    capLane("timb", SILVERBOX_MAX_RESO);
    did.push(`resonance to ${SILVERBOX_MAX_RESO}`);
    w = silverboxWhistle(t);
  }
  if (w.harsh) {
    // the env mod that puts the sweep's top on the safe line, then the cutoff
    const base = silverboxPeakHz(w.harm, w.reso, 0);
    const morph = Math.max(0.15, Math.min(1, Math.log2(SILVERBOX_SAFE_HZ / base) / 4.2));
    if (morph < w.morph) {
      if (Number(P.morph ?? 0.5) > morph) P.morph = floor2(morph);
      capLane("morph", floor2(morph));
    }
    w = silverboxWhistle(t);
    if (w.harsh) {
      const harm = Math.max(0, Math.log(SILVERBOX_SAFE_HZ / (80 * (1 - 0.16 * w.reso) * Math.pow(2, 4.2 * w.morph))) / Math.log(62.5));
      if (Number(P.harm ?? 0.5) > harm) P.harm = floor2(harm);
      capLane("harm", floor2(harm));
    }
    did.push("filter sweep under 4kHz");
  }
  const pats = (t.patterns || []).filter((p, i) => wrote[i]);
  const topOf = () => Math.max(0, ...pats.flatMap((p) => p.steps.flatMap((on, s) => (on ? [p.notes?.[s], ...(p.extraNotes?.[s] || [])] : [])).filter((n) => typeof n === "number")));
  let down = 0;
  while (topOf() > SILVERBOX_TOP_NOTE && down < 4) {
    for (const p of pats) {
      p.notes = (p.notes || []).map((n) => (typeof n === "number" ? n - 12 : n));
      if (Array.isArray(p.extraNotes)) p.extraNotes = p.extraNotes.map((x) => (Array.isArray(x) ? x.map((n) => (typeof n === "number" ? n - 12 : n)) : x));
    }
    down++;
  }
  if (down) did.push(`${down} octave${down === 1 ? "" : "s"} down`);
  return did;
}

// What the pass has already done to a song, so a second pass leaves it: which
// tracks it levelled, and which it sent to the room it made. Keyed by the song
// object, which lives as long as the turn does.
const DONE = new WeakMap();
function doneOf(song) {
  let d = DONE.get(song);
  if (!d) DONE.set(song, (d = { leveled: new Set(), sent: new Set(), room: null }));
  return d;
}

/** Whether the pass set this track's level this turn: the tracks a listen may
 *  re-balance (loudness.mjs's balanceFromReport). */
export function wasLevelled(song, t) {
  return !!DONE.get(song)?.leveled.has(trackKey(t));
}

/** The bass's compressor when the pass ducks it under the kick. */
export const DUCK = { threshold: -24, ratio: 6, attack: 0.005, release: 0.15 };
/** The room the pass makes, and how much of each role goes to it (a send's
 *  level is squared: 0.45 is 14dB down). The low end stays dry. */
export const ROOM = { name: "room", decay: 1.8 };
export const ROOM_SEND = { vox: 0.45, lead: 0.45, texture: 0.45, pad: 0.5, keys: 0.4, part: 0.4, snare: 0.3, perc: 0.2, cymbal: 0.2, hat: 0.12 };
const hasSpace = (t) => Object.entries(t.fxConfig || {}).some(([k, v]) => /^(reverb|delay)(#\d+)?$/.test(k) && Number(v?.wet) > 0.02);

/**
 * Polish `song` in place.
 * @param {object} song the turn's song (songBuilder's)
 * @param {object | null} before the session the turn was handed
 * @param {{ feel?: boolean, room?: boolean, groove?: { feel?: string, amount?: number } | null }} [opts]
 *   `feel: false` leaves velocities and timing alone; `room: false` (and
 *   `feel: false`) makes no reverb bus; `groove` is the feel every part is
 *   given (groove.mjs), the default pocket when none was asked for
 * @returns {string[]} what it did, one line each; empty when nothing wanted doing
 */
export function polishSong(song, before, { feel = true, room = feel, groove = null } = {}) {
  const G = normalizeGroove(groove || DEFAULT_GROOVE);
  const st = doneOf(song);
  const done = [];
  const levels = [], shaped = [], nudged = [], tamed = [];
  const work = turnsWork(song, before);
  for (const { t, added, wrote } of work) {
    const role = trackRole(t);
    if (role === "bus") continue;
    if (added && t.params && ROLE_LEVEL[role] != null && !st.leveled.has(trackKey(t))) {
      const asked = typeof t.params.vol === "number" ? t.params.vol : null;
      const vol = tableVol(t, { asked }) ?? (asked == null ? ROLE_LEVEL[role] : null);
      if (vol != null) {
        t.params.vol = vol;
        levels.push(`${t.name} ${vol}`);
      }
      st.leveled.add(trackKey(t));
    }
    if (t.engineKey === "dm:silverbox" && (added || wrote.some(Boolean))) {
      const did = tameSilverbox(t, wrote);
      if (did.length) tamed.push(`${t.name} (${did.join(", ")})`);
    }
    if (!feel) continue;
    const did = grooveTrack(G, t, wrote);
    if (did.accented) shaped.push(t.name);
    if (did.timed) nudged.push(t.name);
  }
  // A bass on the kick's steps with nothing ducking it: the sidechain.
  const ducked = [];
  for (const c of kickClashes(song)) {
    const w = work[c.bass], b = song.tracks[c.bass];
    if (!w || !(w.added || w.wrote[c.pattern]) || b.comp?.enabled) continue;
    b.comp = { ...(b.comp || {}), ...DUCK, enabled: true };
    b.compSourceIndex = c.kick;
    ducked.push(`${b.name} under ${song.tracks[c.kick].name}`);
  }
  // A song the turn built with no reverb or delay anywhere: one room, shared.
  const sentTo = [];
  if (feel && room) {
    const mine = work.filter((w) => w.added && w.t.engineKey !== "bus");
    let bus = st.room ? song.tracks.findIndex((t) => t.engineKey === "bus" && t.name === st.room) : -1;
    if (bus < 0 && !st.room && mine.length >= 2 && !song.tracks.some(hasSpace)) {
      bus = addTrack(song, { engine: "bus", name: ROOM.name }).index;
      setFx(song, bus, "reverb", { wet: 1, decay: ROOM.decay });
      st.room = ROOM.name;
    }
    if (bus >= 0) {
      for (const { t } of mine) {
        const amt = ROOM_SEND[trackRole(t)];
        if (!amt || st.sent.has(trackKey(t))) continue;
        st.sent.add(trackKey(t));
        if (t.sends?.length || (t.outIndex ?? -1) >= 0 || hasSpace(t)) continue;   // it has a space of its own
        setSend(song, song.tracks.indexOf(t), bus, amt);
        sentTo.push(t.name);
      }
    }
  }
  if (tamed.length) done.push(`a silverbox that would have squealed, taken down: ${tamed.join(", ")}`);
  if (levels.length) done.push(`levels by role, from how loud each sound measures: ${levels.join(", ")}`);
  if (shaped.length) done.push(`the groove's accents on parts written at one velocity: ${shaped.join(", ")}`);
  if (nudged.length) done.push(`one feel (${G.feel}) on the timing of: ${nudged.join(", ")}`);
  if (ducked.length) done.push(`a sidechain where the bass sat on the kick: ${ducked.join(", ")}`);
  if (sentTo.length) done.push(`one reverb bus (${ROOM.name}) and a send to it from: ${sentTo.join(", ")}`);
  return done;
}
