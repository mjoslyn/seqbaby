// The arithmetic of a mix between two songs (mix.js, mixView.js): what the
// crossfader does to each deck, where the tempo sits between the two songs,
// which pattern deck B's chain goes to next, and what a loaded song says about
// itself. No imports, so `node --test` runs it (test/mixPlan.test.js).

export const XFADE_CURVES = ["blend", "smooth", "linear", "full", "dip", "cut"];
/** What each shape is for, in a line (the select's tooltip and the status line). */
export const XFADE_CURVE_TIPS = {
  blend: "equal power: the level holds across the travel, both sides at -3dB in the middle",
  smooth: "equal power, eased: slow off each end and quick through the middle",
  linear: "straight lines: both at half in the middle, so the level dips there (right for two copies of one song)",
  full: "each side stays full until the middle and only then falls: both at full in the middle",
  dip: "each side is nearly gone by the middle: a breath between the two songs",
  cut: "both full across the middle, each cut at its far end: a swap on the beat",
};
export const FADE_BARS = [1, 2, 4, 8, 16];

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

/**
 * Each deck's gain for a crossfader at `x` (0 all deck A, 1 all deck B).
 *   blend  equal power: the two songs are not correlated, so their powers add
 *          and cos / sin keeps the sum's level put across the travel (both
 *          at -3dB in the middle). The ends are exact: 1 and 0.
 *   cut    both decks full across the middle, each cut over the last tenth of
 *          the travel at its far end: for a swap on the beat, not a blend.
 *   smooth blend's cos / sin over an eased travel (smoothstep), so the fader
 *          does little near either end and most of its work in the middle.
 *   linear 1 - x and x: the sum of two COPIES holds, two songs dip 3dB.
 *   full   each side full on its own half and falling (cos) across the other:
 *          both full in the middle, for a mix that should not thin.
 *   dip    (1 - x)^2 and x^2: both a quarter in the middle, a gap between.
 * Every shape is exactly 1 / 0 at its ends and never rises on the way out.
 * @param {number} x @param {string} [curve]
 * @returns {{a: number, b: number}}
 */
export function xfadeGains(x, curve = "blend") {
  const q = clamp01(x);
  if (curve === "cut") {
    const edge = 0.1;
    return { a: clamp01((1 - q) / edge), b: clamp01(q / edge) };
  }
  if (q <= 0) return { a: 1, b: 0 };
  if (q >= 1) return { a: 0, b: 1 };
  if (curve === "linear") return { a: 1 - q, b: q };
  if (curve === "dip") return { a: (1 - q) * (1 - q), b: q * q };
  if (curve === "full") {
    return {
      a: q <= 0.5 ? 1 : Math.cos((q - 0.5) * Math.PI),
      b: q >= 0.5 ? 1 : Math.sin(q * Math.PI),
    };
  }
  const e = curve === "smooth" ? q * q * (3 - 2 * q) : q;
  return { a: Math.cos((e * Math.PI) / 2), b: Math.sin((e * Math.PI) / 2) };
}

/**
 * How the crossfader moves the bass, mids and highs. Each band crossfades over
 * its own window of the travel, centred on the middle, through the curve, so
 * every one is exact at the ends and mirrors (a band's left gain at x is its
 * right gain at 1 - x), which the eject-of-deck-A mirror relies on.
 *   together   every band over the whole travel: the plain crossfader.
 *   bass swap  mids and highs over the whole travel, the bass swapped in the
 *              middle: never two basslines at once.
 *   staggered  highs over the whole travel, mids over its middle half, bass
 *              swapped in the middle: the new song's top end leads it in.
 *   highs swap bass and mids over the whole travel, the highs swapped in the
 *              middle: one set of hats at a time.
 */
export const XFADE_BANDS = ["together", "bass swap", "staggered", "highs swap"];
export const XFADE_BAND_TIPS = {
  together: "bass, mids and highs move together",
  "bass swap": "mids and highs blend across the travel, the bass swaps in the middle: never two basslines at once",
  staggered: "highs blend across the whole travel, mids across the middle half, the bass swaps in the middle",
  "highs swap": "bass and mids blend across the travel, the highs swap in the middle: one set of hats at a time",
};
const BAND_WIDTHS = {
  together: { lo: 1, mid: 1, hi: 1 },
  "bass swap": { lo: 0.06, mid: 1, hi: 1 },
  staggered: { lo: 0.06, mid: 0.5, hi: 1 },
  "highs swap": { lo: 1, mid: 1, hi: 0.06 },
};

/**
 * Each band's gains for a crossfader at `x`: `{lo: {a, b}, mid: {a, b}, hi:
 * {a, b}}`, `a` the left side, `b` the right.
 * @param {number} x @param {string} [curve] @param {string} [bands]
 */
export function xfadeBandGains(x, curve = "blend", bands = "together") {
  const w = BAND_WIDTHS[bands] || BAND_WIDTHS.together;
  const q = clamp01(x);
  const at = (width) => xfadeGains(width >= 1 ? q : clamp01((q - 0.5 + width / 2) / width), curve);
  return { lo: at(w.lo), mid: at(w.mid), hi: at(w.hi) };
}

/**
 * The tempo `x` of the way from deck A's to deck B's. Linear in bpm, as a
 * pitch fader is. A missing tempo on either side is the other's.
 */
export function mixBpm(a, b, x) {
  const from = Number(a) > 0 ? Number(a) : Number(b) > 0 ? Number(b) : 120;
  const to = Number(b) > 0 ? Number(b) : from;
  return from + (to - from) * clamp01(x);
}

/**
 * How two tempos sit against each other: "same", "half" / "double" (the beat
 * already lines up, so the mix can stay at one tempo) or "apart" with the
 * percentage the faster one is ahead.
 * @returns {{kind: string, pct: number}}
 */
export function tempoRelation(a, b) {
  if (!(a > 0) || !(b > 0)) return { kind: "same", pct: 0 };
  const r = b / a;
  if (Math.abs(r - 1) < 0.002) return { kind: "same", pct: 0 };
  if (Math.abs(r - 2) < 0.02) return { kind: "double", pct: 0 };
  if (Math.abs(r - 0.5) < 0.005) return { kind: "half", pct: 0 };
  return { kind: "apart", pct: Math.round(Math.abs(r - 1) * 1000) / 10 };
}

/**
 * Where an automatic fade has got to: from `from` to `to` over `steps` steps,
 * `done` of them gone. Eased at both ends (smoothstep) so it neither starts
 * nor arrives with a lurch.
 */
export function fadeAt(from, to, done, steps) {
  const p = steps > 0 ? clamp01(done / steps) : 1;
  const e = p * p * (3 - 2 * p);
  return from + (to - from) * e;
}

/** Whether any step of a serialized or live pattern is on. */
export function patternHasNotes(p) {
  const s = p?.steps;
  if (!s) return false;
  for (let i = 0; i < s.length; i++) if (s[i]) return true;
  return false;
}

/**
 * Which of a deck's 32 slots hold notes, from its tracks (live or serialized).
 * @param {Array<{patterns?: any[], engineKey?: string}>} tracks
 * @returns {boolean[]}
 */
export function filledSlots(tracks, count = 32) {
  const out = new Array(count).fill(false);
  for (const t of tracks || []) {
    if (t?.engineKey === "bus") continue;
    for (let i = 0; i < count; i++) if (!out[i] && patternHasNotes(t.patterns?.[i])) out[i] = true;
  }
  return out;
}

/** The next filled slot after `from`, wrapping; `from` itself when it is the only one; -1 when none. */
export function nextFilled(filled, from) {
  const n = filled.length;
  for (let off = 1; off <= n; off++) {
    const i = (((from + off) % n) + n) % n;
    if (filled[i]) return i;
  }
  return -1;
}

const NOTE = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** A scale as a short label ("F# minor"), or "" when it is off. */
export function scaleLabel(scale) {
  if (!scale?.active) return "";
  const pc = ((Number(scale.root) | 0) % 12 + 12) % 12;
  return `${NOTE[pc]} ${scale.mode || ""}`.trim();
}

/** Whether two scales snap notes the same way (both off counts as the same). */
export function sameScale(a, b) {
  const on = (s) => !!s?.active;
  if (!on(a) && !on(b)) return true;
  if (on(a) !== on(b)) return false;
  return (((a.root | 0) % 12) + 12) % 12 === (((b.root | 0) % 12) + 12) % 12 && a.mode === b.mode;
}

/** A session's meter for pattern `slot`: its own, else pattern 1's, else 4/4. */
export function meterOf(session, slot = 0) {
  const m = session?.patternMeters?.[slot] || session?.patternMeters?.[0];
  const num = Number(m?.num) > 0 ? Number(m.num) : 4;
  const den = Number(m?.den) > 0 ? Number(m.den) : 4;
  return { num, den };
}

/**
 * What a session says about itself, for the deck's header: tempo, key, the
 * meter of the pattern it was saved on, how many tracks play notes and which
 * slots hold any.
 */
export function deckSummary(session) {
  const tracks = Array.isArray(session?.tracks) ? session.tracks : [];
  const filled = filledSlots(tracks);
  const slot = Number.isInteger(session?.activePattern) ? session.activePattern : 0;
  return {
    bpm: Number(session?.bpm) > 0 ? Number(session.bpm) : 120,
    key: scaleLabel(session?.scale),
    meter: meterOf(session, slot),
    tracks: tracks.filter((t) => t?.engineKey !== "bus").length,
    patterns: filled.filter(Boolean).length,
    filled,
  };
}

/**
 * The slot a deck starts on: the one the song was saved on when it has notes,
 * else its first filled slot, else that slot anyway.
 */
export function startSlot(session) {
  const filled = filledSlots(session?.tracks);
  const slot = Number.isInteger(session?.activePattern) ? Math.max(0, Math.min(31, session.activePattern)) : 0;
  if (filled[slot]) return slot;
  const first = filled.indexOf(true);
  return first >= 0 ? first : slot;
}

/**
 * A bus fader's value with the crossfader's gain folded into it, for keeping
 * both decks as one song: the crossfader goes away and the level must not move.
 */
export function bakeLevel(vol, gain) {
  return Math.round(clamp01((Number(vol) || 0) * Math.max(0, Number(gain) || 0)) * 100) / 100;
}

// ---- the playlist's automix (automix.js) -------------------------------------

/** How long each song plays before the next comes in: "song" reads it off the song. */
export const AUTOMIX_LENGTHS = ["song", 16, 32, 64, 128];
/** How long the fade from one song to the next takes, in bars. */
export const AUTOMIX_FADES = ["intro", "outro", 1, 2, 4, 8, 16, 32];
/** A playlist song's own intro / outro length: "auto" (its first / last pattern) or bars. */
export const AUTOMIX_SPANS = ["auto", 1, 2, 4, 8, 16, 32];

/** A fade setting as stored, older spellings read ("end" was the outro, "start" the intro). */
export function normalizeFade(v) {
  if (v === "end" || v === "outro") return "outro";
  if (v === "start" || v === "intro") return "intro";
  const n = Number(v);
  return AUTOMIX_FADES.includes(n) ? n : null;
}

/** A song's intro / outro setting as stored: "auto" or one of the spans. */
export function normalizeSpan(v) {
  const n = Number(v);
  return v !== "auto" && AUTOMIX_SPANS.includes(n) ? n : "auto";
}

/**
 * A fade setting as bars. "outro": as long as the song going out's outro,
 * "intro": as long as the song coming in's intro. Either unknown (the next
 * song not loaded yet): 8. 1..64.
 */
export function automixFadeBars(setting, { outroBars = 0, introBars = 0 } = {}) {
  const f = normalizeFade(setting);
  const pick = f === "outro" ? outroBars : f === "intro" ? introBars : f;
  const n = Math.round(Number(pick) || 0);
  return n > 0 ? Math.min(64, n) : 8;
}

/**
 * How many bars a song plays for in an automix, from its first bar to the end
 * of the fade out of it. A number set on the playlist wins. Otherwise the song
 * says: its arrangement in arrange mode, one pass of its chain in chain mode
 * (at least 16 bars, so a short chain goes round again), and 32 bars of a
 * song that loops one pattern, since nothing in it says when it ends.
 * @param {{mode?: string, passBars?: number, arrBars?: number}} song
 * @param {"song"|number} setting
 */
export function automixSongBars(song, setting = "song") {
  const n = Math.round(Number(setting));
  if (n > 0) return n;
  const { mode, passBars = 0, arrBars = 0 } = song || {};
  if (mode === "arrange" && arrBars > 0) return Math.round(arrBars);
  if (mode === "chain" && passBars > 0) return Math.max(16, Math.round(passBars));
  return 32;
}

/**
 * The bar (counted from 0, the song's first) the fade to the next song
 * begins on: it ends where the song does, but never begins before bar
 * `min`, so a song shorter than its fade still gets played first.
 */
export function automixFadeAt(songBars, fadeBars, min = 4) {
  const len = Math.max(1, Math.round(Number(songBars) || 1));
  return Math.max(Math.min(min, len), len - Math.max(1, Math.round(Number(fadeBars) || 1)));
}

/** The playlist index after `i` of `n`: wrapping when it loops, -1 past the end. */
export function playlistNext(i, n, loop = false) {
  if (!(n > 0)) return -1;
  const j = (Number.isInteger(i) ? i : -1) + 1;
  return j < n ? j : loop ? 0 : -1;
}
