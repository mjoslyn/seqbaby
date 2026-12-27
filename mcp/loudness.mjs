// Levels in code: how loud each sound is, and where each part of a mix sits.
//
// A model writing blind sets a fader by guess, and a fader position means
// nothing by itself: at the same position a siege kick and a breathy flute
// are 20dB apart. When the studio listened to finished turns it found a level
// problem in nearly every song. So levels are not the model's job:
//
//   tableVol          before anything is heard: the fader that puts a sound at
//                     its role's level, from how loud that engine and preset
//                     MEASURED (loudnessData.mjs, made by
//                     scripts/make-loudness.mjs in the real engine)
//   balanceFromReport after a listen: each part moved toward its role's place
//                     in the mix by what its meter actually read
//
// Both only move parts the turn itself added (the caller says which), and
// both are arithmetic on a linear fader: a dB change is 20 log10 of the ratio.
//
// The role levels are reasoned, not measured against records: where a part of
// that kind usually sits against the others, with the kick on top.
//
// Plain JS, no DOM: the compose job's Durable Object and `node --test` run it.

import { presetOf, trackRole } from "../public/js/songBuilder.js";
import { LOUDNESS } from "./loudnessData.mjs";

/** The fader the table was measured at (the engine's default). */
export const LOUD_FADER = 0.8;
const MIN_VOL = 0.12, MAX_VOL = 1;

/** Where a part sits, in dB of `loud` (the level its louder moments reach,
 *  before the master): the kick on top, what fills the top well under it.
 *  Set so that eight or nine parts at these levels sum to a master that
 *  peaks about where the limiter starts, not past it. */
export const ROLE_TARGET = {
  kick: -13, sub: -17, bass: -19, snare: -19, vox: -22, lead: -22, part: -23,
  keys: -24, perc: -25, pad: -26, hat: -28, cymbal: -29, texture: -30,
};

const LOW_ENGINES = new Set(["dm:sub", "dm:bass", "inst:bass-electric", "dm:silverbox"]);
const LOW_PRESET = /\b(bass|sub|808|reese|tuba|basso)\b/;

/** A sound's name in the table: the engine, then its preset, sample or texture. */
export function loudnessKey({ engine, preset, sample, texture }) {
  const tail = preset || sample || texture;
  return tail ? `${engine}/${String(tail).toLowerCase()}` : engine;
}

/** The phrase a sound is measured with: quarter-note hits for a drum, held
 *  notes in its own register for anything pitched. */
export function phraseFor(t, preset) {
  const role = trackRole(t);
  if (t.isDrumKit || ["kick", "snare", "hat", "cymbal", "perc"].includes(role)) return { steps: "7...7...7...7...", note: null };
  // A pad's swell is fitted to its note, so one is heard at its own length.
  if (t.engineKey === "dm:aurora") return { steps: "7_______________", note: "C4" };
  const low = LOW_ENGINES.has(t.engineKey) || LOW_PRESET.test(String(preset || "").toLowerCase());
  return { steps: "7_..7_..7_..7_..", note: low ? "C2" : "C4" };
}

/** What a track is, as the table names it. */
export function soundKeyOf(t) {
  if (t.engineKey === "sampler") return t.sampleSource?.kind === "bundled" ? loudnessKey({ engine: "sampler", sample: t.sampleSource.id }) : null;
  if (t.engineKey === "dm:granular") return t.granularSample?.id ? loudnessKey({ engine: t.engineKey, texture: t.granularSample.id }) : null;
  return loudnessKey({ engine: t.engineKey, preset: presetOf(t) });
}

/** How loud the track's sound measured at the default fader, or null. */
export function measuredLoud(t, table = LOUDNESS) {
  const key = soundKeyOf(t);
  const hit = (key && table[key]) || table[t.engineKey];
  if (hit) return hit[0];
  // A bundled sample the table has no reading for (a kit served from
  // elsewhere, unreachable when the table was made): bundled samples are
  // normalized on load, so the same piece of the measured kits stands in.
  if (t.engineKey === "sampler" && key) {
    const part = key.split("/").pop();
    const same = Object.entries(table).filter(([k]) => k.startsWith("sampler/") && k.endsWith(`/${part}`)).map(([, v]) => v[0]).sort((a, b) => a - b);
    if (same.length) return same[same.length >> 1];
  }
  return null;
}

/** How many notes a hit of this track sounds at once, on average: a chord is
 *  louder than the one note the table was measured with. */
function voicesOf(t) {
  let hits = 0, notes = 0;
  for (const p of t.patterns || []) {
    if (!p?.steps) continue;
    p.steps.forEach((on, s) => {
      if (!on) return;
      hits++;
      notes += 1 + (Array.isArray(p.extraNotes?.[s]) ? p.extraNotes[s].length : 0) + (p.chords?.[s] ? 2 : 0);
    });
  }
  return hits ? notes / hits : 1;
}

const clampVol = (v) => Math.round(Math.min(MAX_VOL, Math.max(MIN_VOL, v)) * 1000) / 1000;
const toDb = (ratio) => 20 * Math.log10(ratio);

/**
 * The fader that puts a track at its role's level, from the table, or null
 * when the table does not know the sound (an upload, a role with no level).
 * `asked` is a fader the model set: read as a trim around the role's level,
 * half its size in dB, since the model was guessing at an absolute.
 * @returns {number | null}
 */
export function tableVol(t, { asked = null, table = LOUDNESS } = {}) {
  const role = trackRole(t);
  const target = ROLE_TARGET[role];
  const measured = measuredLoud(t, table);
  if (target == null || measured == null) return null;
  const chord = -8 * Math.log10(Math.max(1, voicesOf(t)));
  const trim = typeof asked === "number" && asked > 0 ? Math.max(-5, Math.min(2, toDb(asked / LOUD_FADER) / 2)) : 0;
  return clampVol(LOUD_FADER * Math.pow(10, (target - measured + chord + trim) / 20));
}

const BALANCE_DEADBAND = 3;   // dB a part may be off its place before it is moved
const BALANCE_MAX = 12;       // and the most one listen moves it
const HOT_PEAK = 1;           // master peak (before the limiter) to keep under

/**
 * Move parts toward their role's place in the mix by what was heard.
 *
 * `report` is a sanitized listen (mcp/hearing.mjs). For every part with a
 * reading, how far it sits from its role's level is compared with how far the
 * mix as a whole does (the median, so the balance is fixed and not the
 * overall level); a part more than a few dB off that is moved, if `mine` says
 * it is the turn's to move. Then, if the master peaks past the limiter, every
 * part of the turn's comes down together.
 * @param {object} song
 * @param {{ sections: object[] } | null} report
 * @param {(t: object, index: number) => boolean} mine which tracks may be moved
 * @returns {{ moved: { index: number, name: string, db: number }[], trimmed: number }}
 */
export function balanceFromReport(song, report, mine = () => true) {
  const out = { moved: [], trimmed: 0 };
  const tracks = song.tracks || [];
  if (!report?.sections?.length || tracks.some((t) => t.soloed)) return out;
  // each part's loudest reading across the sections it plays in
  const loud = new Map();
  let masterPeak = -120;
  for (const sec of report.sections) {
    masterPeak = Math.max(masterPeak, sec.master?.peakDb ?? -120);
    for (const m of sec.tracks || []) {
      const t = tracks[m.index];
      if (!t || t.engineKey === "bus" || t.muted) continue;
      if (!t.euclid?.on && !t.chance?.on && !t.patterns?.[sec.pattern]?.steps?.some(Boolean)) continue;
      const v = typeof m.loudDb === "number" ? m.loudDb : m.rmsDb;
      if (m.peakDb < -55 || typeof v !== "number") continue;   // silent: not a level problem
      if (v > (loud.get(m.index) ?? -200)) loud.set(m.index, v);
    }
  }
  const off = [...loud].map(([index, v]) => ({ index, role: trackRole(tracks[index]), v }))
    .filter((x) => ROLE_TARGET[x.role] != null)
    .map((x) => ({ ...x, d: x.v - ROLE_TARGET[x.role] }));
  if (off.length >= 3) {
    const sorted = off.map((x) => x.d).sort((a, b) => a - b);
    const mid = sorted[sorted.length >> 1];
    for (const x of off) {
      const t = tracks[x.index];
      const want = mid - x.d;   // dB to move it by
      if (Math.abs(want) < BALANCE_DEADBAND || !mine(t, x.index)) continue;
      const db = Math.max(-BALANCE_MAX, Math.min(BALANCE_MAX, want));
      const was = Number(t.params?.vol ?? LOUD_FADER);
      const now = clampVol(was * Math.pow(10, db / 20));
      if (Math.abs(now - was) < 0.005) continue;
      (t.params || (t.params = {})).vol = now;
      out.moved.push({ index: x.index, name: t.name, db: Math.round(toDb(now / was) * 10) / 10 });
    }
  }
  // A mix into the limiter: everything of the turn's down together, so the
  // balance just made is kept.
  if (masterPeak > HOT_PEAK + 2) {
    const db = -Math.min(8, masterPeak - HOT_PEAK);
    let any = false;
    tracks.forEach((t, i) => {
      if (t.engineKey === "bus" || !loud.has(i) || !mine(t, i)) return;
      const was = Number(t.params?.vol ?? LOUD_FADER);
      (t.params || (t.params = {})).vol = clampVol(was * Math.pow(10, db / 20));
      any = true;
    });
    if (any) out.trimmed = Math.round(db * 10) / 10;
  }
  return out;
}
