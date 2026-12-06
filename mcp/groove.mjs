// Groove: one feel for the whole song, in code.
//
// A song whose parts were each written (and each humanised) on their own
// sounds patched together: the hats lean one way, the bass another, and no
// two tracks accent the same place. A groove is the opposite: ONE map from a
// position in the bar to how late it lands and how hard it is hit, which
// every part reads, each by as much as its role takes. The kick is the
// clock and never moves; the hats carry the feel; the backbeat sits where
// the feel puts it; the bass and the parts above lean the same way by less.
//
// So the timing and the accents here are functions of the POSITION alone
// (never of the track), and the small unevenness on top is a hash of the
// position too: every track is a little softer on the same sixteenth.
//
// Fill-only, like the polish pass that runs it: timing goes on a pattern
// with nothing off the grid, accents on a pattern written at one velocity.
// What a writer spelled is left alone.
//
// Plain JS, no DOM. Reasoned feels, not measurements of any drum machine.

import { trackRole } from "../public/js/songBuilder.js";

/**
 * Timing is in 24ths of a sixteenth (positive is late), per place in the
 * beat: [the beat, the e, the and, the a]. `back` is the backbeat's (the
 * snare on 2 and 4). `acc` is how far each place falls under the beat, as a
 * share of the hit's velocity. `swing` is the song's swing the feel wants
 * when the song has none.
 */
export const GROOVES = {
  straight: { tip: "tight and on the grid, accents only: machines, techno, synth pop", swing: 0, keep: [0, 0, 0, 0], back: 0, low: [0, 0, 0, 0], top: [0, 0, 0, 0], acc: [0, 0.22, 0.1, 0.22] },
  pocket: { tip: "the default: hats a hair late between the eighths, the backbeat sitting just behind", swing: 0, keep: [0, 1, 0, 1], back: 1, low: [0, 0, 0, 0], top: [0, 0, 0, 1], acc: [0, 0.24, 0.1, 0.2] },
  laidback: { tip: "everything but the kick behind the beat: hip hop, soul, dub, slow rock", swing: 0, keep: [0, 2, 1, 2], back: 2, low: [1, 1, 1, 1], top: [0, 1, 1, 2], acc: [0, 0.26, 0.12, 0.18] },
  pushed: { tip: "the offbeats ahead of the beat, urgent: punk, drum and bass, driving techno", swing: 0, keep: [0, 0, -1, 0], back: 0, low: [0, 0, -1, 0], top: [0, -1, -1, -1], acc: [0, 0.2, 0.04, 0.22] },
  shuffle: { tip: "lightly swung sixteenths with a late backbeat: house, garage, funk", swing: 0.16, keep: [0, 0, 0, 0], back: 1, low: [0, 0, 0, 0], top: [0, 0, 0, 0], acc: [0, 0.28, 0.08, 0.14] },
  swung: { tip: "hard swing, near a triplet, backbeat laid back: boom bap, new jack, a shuffle", swing: 0.28, keep: [0, 0, 0, 0], back: 2, low: [1, 0, 1, 0], top: [0, 0, 1, 0], acc: [0, 0.3, 0.1, 0.12] },
};
export const GROOVE_NAMES = Object.keys(GROOVES);
export const DEFAULT_GROOVE = { feel: "pocket", amount: 0.6 };

const KEEPERS = new Set(["hat", "cymbal", "perc"]);
const LOWS = new Set(["bass", "sub"]);
// How much of the accent map a role takes: the timekeepers all of it.
const ACC_DEPTH = { hat: 1, cymbal: 1, perc: 1, snare: 0.35 };
const GHOST = 0.1;
const ACCENT = 0.6;

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

/** A groove as asked for, checked: a known feel and an amount 0..1. */
export function normalizeGroove(g) {
  const feel = GROOVES[g?.feel] ? g.feel : DEFAULT_GROOVE.feel;
  const a = Number(g?.amount);
  return { feel, amount: Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : DEFAULT_GROOVE.amount };
}

/** A track's step as a sixteenth of the bar (a track may run at a speed of
 *  its own), or null when it falls between sixteenths. */
function sixteenth(t, s) {
  const speed = Number(t.speed) > 0 ? Number(t.speed) : 1;
  const pos = s / speed;
  return Number.isInteger(pos) ? pos : null;
}

/**
 * How late (in the track's own steps) a hit at step `s` lands under `groove`.
 * The same for every track of a role group: that is the point.
 */
export function grooveOffset(groove, t, role, s) {
  const G = GROOVES[groove.feel];
  const pos = sixteenth(t, s);
  if (pos == null || role === "kick") return 0;
  const place = pos % 4;
  let n;
  if (role === "snare") n = pos % 8 === 4 ? G.back : G.keep[place];
  else if (KEEPERS.has(role)) n = G.keep[place];
  else if (LOWS.has(role)) n = G.low[place];
  else n = G.top[place];
  if (!n) return 0;
  // The amount scales it; 0.6 is the table as written. Never under a 24th
  // once the feel asks for any, or a light amount would be no groove at all.
  const scaled = Math.sign(n) * Math.max(groove.amount > 0 ? 1 : 0, Math.round(Math.abs(n) * groove.amount / 0.6));
  const speed = Number(t.speed) > 0 ? Number(t.speed) : 1;
  return round(Math.max(-0.5, Math.min(0.5, (scaled / 24) * speed)), 4);
}

/** How far under its written velocity a hit at step `s` falls: the accent
 *  map by its role's depth, plus a lean every track shares at that place. */
export function grooveFall(groove, t, role, s) {
  const G = GROOVES[groove.feel];
  const pos = sixteenth(t, s);
  const place = pos == null ? 3 : pos % 4;
  const depth = (ACC_DEPTH[role] ?? 0.45) * (0.4 + groove.amount);
  const lean = (hash(`${groove.feel}|${pos == null ? "x" : pos % 32}`) * 2 - 1) * 0.03;
  return G.acc[place] * depth + lean;
}

/** Timing onto one pattern that has nothing off the grid. */
function timePattern(groove, t, role, p) {
  if ((p.offsets || []).some(Boolean)) return false;
  let any = false;
  const offs = p.steps.map((on, s) => {
    const o = on ? grooveOffset(groove, t, role, s) : 0;
    if (o) any = true;
    return o;
  });
  if (any) p.offsets = offs;
  return any;
}

/** Accents onto one pattern written at a single velocity. */
function accentPattern(groove, t, role, p) {
  const on = [];
  p.steps.forEach((x, s) => { if (x) on.push(s); });
  if (on.length < 4) return false;
  const vels = on.map((s) => p.velocities?.[s] ?? 0.5);
  if (new Set(vels.map((v) => Math.round(v * 100))).size !== 1) return false;
  const base = vels[0];
  if (base <= GHOST) return false;
  // A backbeat is two hits a bar at one level, and should be.
  if (role === "snare" && on.length <= (p.steps.length / 16) * 4) return false;
  if (!Array.isArray(p.velocities)) p.velocities = p.steps.map(() => base);
  for (const s of on) {
    let v = Math.min(base, Math.max(0.18, base - grooveFall(groove, t, role, s)));
    // an accent stays an accent (the silverbox and subby read 0.6 as the line)
    if (base > ACCENT) v = Math.max(ACCENT + 0.03, v);
    p.velocities[s] = round(v, 2);
  }
  return true;
}

/**
 * Put `groove` on the patterns `wrote` marks, of one track.
 * @returns {{ timed: boolean, accented: boolean }}
 */
export function grooveTrack(groove, t, wrote) {
  const role = trackRole(t);
  const out = { timed: false, accented: false };
  if (role === "bus" || role === "kick" || t.euclid?.on || t.chance?.on) return out;
  (t.patterns || []).forEach((p, slot) => {
    if (!wrote[slot] || !p?.steps?.some(Boolean)) return;
    if (accentPattern(groove, t, role, p)) out.accented = true;
    if (timePattern(groove, t, role, p)) out.timed = true;
  });
  return out;
}

/**
 * Put a groove on a whole song at once (the MCP server's `set_groove`, which
 * has no polish pass behind it). Fill-only, as above.
 * @returns {{ feel: string, amount: number, swing: number, timed: string[], accented: string[] }}
 */
export function grooveSong(song, asked) {
  const groove = normalizeGroove(asked);
  const swing = wantSwing(song, groove);
  const timed = [], accented = [];
  for (const t of song.tracks || []) {
    const did = grooveTrack(groove, t, (t.patterns || []).map(() => true));
    if (did.timed) timed.push(t.name);
    if (did.accented) accented.push(t.name);
  }
  return { ...groove, swing, timed, accented };
}

/** The feel's swing, onto a song that has none. Returns the song's swing. */
export function wantSwing(song, groove) {
  const want = GROOVES[groove.feel].swing;
  if (want && !(Number(song.swing) > 0)) song.swing = round(want * Math.min(1, 0.4 + groove.amount), 2);
  return Number(song.swing) || 0;
}
