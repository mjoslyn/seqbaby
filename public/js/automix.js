/**
 * The playlist, and automix: songs in an order, mixed one into the next.
 *
 * Built on the mix's decks (mix.js) and nothing else. The song open is the
 * one playing. Automix loads the playlist's next song onto a deck while it
 * plays, fades over to it as the song ends (the crossfader's own automatic
 * fade, `fadeToDeck`, on a bar line), and once the fade is done the deck
 * takes deck A's place (`promoteDeckById`, a landing with one deck loaded),
 * so the song open is the new one, its tempo the one heard. Then the next.
 *
 * **When a song ends** is the playlist's `length`: "song" reads it off the
 * song (its arrangement in arrange mode, one pass of its chain in chain
 * mode, 32 bars of a song looping one pattern; `automixSongBars`, mixPlan.js)
 * or a fixed count of bars. The fade ends there (`automixFadeAt`). Bars are
 * counted on the transport's bar lines (`automixStep`, called by the
 * transport before `mixStep`, so a fade asked for on a bar line begins on
 * it), and only while it plays.
 *
 * **The hand wins.** A deck ejected by hand is loaded again; a crossfader
 * moved by hand while the fade runs ends that fade, and the song lands when
 * the crossfader gets to the next one's side, whoever takes it there; left
 * still short of it, the fade goes on from where it is at the next bar line
 * (which is also what happens after a stop). Opening another song starts
 * that song's count from its first bar.
 *
 * The playlist is this browser's (`seqbaby.playlist.v1`), never the song's:
 * not saved with a song, not undone, not shared in a jam. A song picked from
 * a file is kept for the page only. Each entry names where a song comes from
 * (`loadEntry`): this browser's saved sessions, the account's songs or
 * everybody's published ones (the shell's mix source), or a share link.
 */

import { PATTERN_COUNT } from "./constants.js";
import { arrangementBars } from "./arrangement.js";
import { setStatus } from "./dom.js";
import { restoreLookAhead, stretchLookAhead } from "./lookahead.js";
import { patternMeter, stepsPerBarForMeter } from "./meter.js";
import {
  deckATracks, deckBTracks, deckSide, ejectDeckB, setDeckAPlaying, setDeckPlaying, fadeToDeck, getDeck, loadDeckB, mixDecks, mixSource, matchDeckTempo, mixTempo, promoteDeckById, setMixTempo, setTempoDeck, setTempoLink, setXfadeOn,
} from "./mix.js";
import { automixFadeAt, automixFadeBars, automixSongBars, normalizeFade, normalizeSpan, playlistNext } from "./mixPlan.js";
import { loadSetsMap } from "./session.js";
import { previewFromSession } from "./songThumb.js";
import { hasUnsavedChanges } from "./history.js";
import { cueActive, toggleCue } from "./cue.js";
import { isPatternNonEmpty, state } from "./state.js";

const KEY = "seqbaby.playlist.v1";
const SAVED_KEY = "seqbaby.playlists.v1";

/**
 * @typedef {{uid: number, kind: "local"|"account"|"share"|"file", id: string, title: string, bpm?: number|null, key?: string, session?: any}} PlaylistItem
 */

/** The playlist and its settings: what is saved per browser. */
const pl = {
  /** @type {PlaylistItem[]} */
  items: [],
  next: 0,         // the index of the song to mix in next
  loop: false,     // past the last song, back to the first
  length: /** @type {"song"|number} */ ("song"),
  fade: 8,         // bars
  // "glide": the tempo rides the crossfader from one song's to the next's;
  // "hold": every song plays at the tempo playing, which never moves
  tempo: /** @type {"glide"|"hold"} */ ("glide"),
  name: "",        // the saved playlist this one was loaded from or last saved as
};
let uid = 1;

/** What automix is doing. Never saved. */
const run = {
  on: false,
  atEnd: false,     // on the playlist's last song: the next song added comes in
  phase: /** @type {"idle"|"playing"|"fading"|"landing"} */ ("idle"),
  bars: 0,          // bar lines since the song open started counting
  len: 0,           // how long it plays, in bars
  at: 0,            // the bar the fade to the next begins on
  deck: /** @type {string|null} */ (null), // the deck the next song is on
  item: -1,         // the playlist index on that deck
  cur: -1,          // the playlist index of the song open, when it came from the playlist
  cue: false,       // a playlist just opened with the transport stopped: its first song lands as soon as it has loaded
  loading: false,
  fadeBars: 8,      // the fade's length, resolved
  outro: 8,         // the song open's outro, where the fade begins
  inBars: 0,        // bars of the fade gone (the next song's first bars)
  lastX: /** @type {number|null} */ (null),
  fails: 0,
};

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      items: pl.items.filter((x) => x.kind !== "file").map(({ session, uid: _u, ...r }) => r),
      next: pl.next, loop: pl.loop, length: pl.length, fade: pl.fade, tempo: pl.tempo, name: pl.name,
    }));
  } catch {}
}

/** The playlist as a saved one is kept: no files (their audio is the page's), no uids. */
function snapshot() {
  return {
    items: pl.items.filter((x) => x.kind !== "file").map(({ session, uid: _u, ...r }) => r),
    loop: pl.loop, length: pl.length, fade: pl.fade, tempo: pl.tempo,
  };
}

/**
 * Where saved playlists live: the account's when the shell has handed one
 * over (app/PlaylistBay.tsx, signed in), else this browser's.
 * @type {{backend: {save(name: string, data: any): Promise<void>, remove(name: string): Promise<void>}, saved: Record<string, any>} | null}
 */
let remote = null;

function readLocal() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED_KEY) || "null");
    return s && typeof s === "object" && !Array.isArray(s) ? s : {};
  } catch { return {}; }
}
function readSaved() { return remote ? remote.saved : readLocal(); }
function writeLocal(all) {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

/**
 * The account's saved playlists, and the way to write them. Playlists saved
 * in this browser before are moved into the account once (a name the account
 * already holds with other songs is saved beside it as "name 2"), then
 * removed here. Null: signed out, back to this browser's.
 */
export async function setPlaylistBackend(backend, saved) {
  remote = backend ? { backend, saved: { ...(saved || {}) } } : null;
  announce();
  if (!remote) return;
  const local = readLocal();
  const left = {};
  for (const [name, data] of Object.entries(local)) {
    const same = (a, b) => JSON.stringify(a?.items ?? []) === JSON.stringify(b?.items ?? []);
    let to = name;
    for (let k = 2; remote.saved[to] && !same(remote.saved[to], data); k++) to = `${name} ${k}`;
    if (remote.saved[to]) continue;
    try { await backend.save(to, data); remote.saved[to] = data; if (pl.name === name) pl.name = to; }
    catch { left[name] = data; }
  }
  if (Object.keys(local).length) {
    try { Object.keys(left).length ? writeLocal(left) : localStorage.removeItem(SAVED_KEY); } catch {}
    save(); announce();
  }
}

/** Write one saved playlist (null: delete it) to wherever they live. */
function storeSaved(name, data) {
  if (remote) {
    const r = remote;
    if (data) r.saved[name] = data; else delete r.saved[name];
    (data ? r.backend.save(name, data) : r.backend.remove(name))
      .catch((e) => setStatus(`the playlist did not ${data ? "save" : "delete"} in your account: ${e?.message || "error"}`, true));
    return true;
  }
  const all = readLocal();
  if (data) all[name] = data; else delete all[name];
  return writeLocal(all);
}

/** Entries read back from storage, kept only where they still name a song. */
function readItems(list) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && ["local", "account", "share"].includes(x.kind) && typeof x.id === "string")
    .map((x) => ({ uid: uid++, kind: x.kind, id: x.id, title: String(x.title || "untitled"), bpm: Number(x.bpm) || null, key: typeof x.key === "string" ? x.key : "", intro: normalizeSpan(x.intro), outro: normalizeSpan(x.outro) }));
}

function readOptions(s) {
  pl.loop = !!s.loop;
  // every song plays its own length: a stored length is not read
  const f = normalizeFade(s.fade);
  if (f != null) pl.fade = f;
  // written before the one setting: ride off or lock on held the tempo
  pl.tempo = s.tempo === "hold" || s.tempo === "glide" ? s.tempo : s.lock || s.ride === false ? "hold" : "glide";
}

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!s || typeof s !== "object") return;
    if (Array.isArray(s.items)) pl.items = readItems(s.items);
    pl.next = Math.max(0, Math.min(pl.items.length - 1, Number(s.next) | 0));
    readOptions(s);
    if (typeof s.name === "string") pl.name = s.name;
  } catch {}
}

/** Something about the playlist changed: the view repaints (never from inside the scheduler). */
function announce() {
  setTimeout(() => { try { window.dispatchEvent(new CustomEvent("seqbaby:playlist")); } catch {} }, 0);
}
const later = (fn) => setTimeout(fn, 0);

// ---- reading a song from where an entry says ------------------------------------

/**
 * A playlist entry (or a picker's) read into a session.
 * @returns {Promise<{session: any, title: string, source: any}>}
 */
export async function loadEntry(entry) {
  if (entry.kind === "file") return { session: entry.session, title: entry.title, source: { kind: "file" } };
  if (entry.kind === "local") {
    const session = loadSetsMap()[entry.id];
    if (!session) throw new Error(`"${entry.title}" is no longer saved in this browser`);
    return { session, title: entry.title, source: { kind: "local", name: entry.id } };
  }
  if (entry.kind === "account") {
    const src = mixSource();
    if (!src) throw new Error("songs from an account need the studio's song list (sign in, or reload)");
    const r = await src.load(entry.id);
    return { session: r.session, title: r.title || entry.title, source: { kind: "account", id: entry.id, versionId: r.versionId ?? null, owned: r.owned !== false } };
  }
  if (entry.kind === "share") {
    const r = await fetch(`/api/share?id=${encodeURIComponent(entry.id)}`);
    if (!r.ok) throw new Error("that share link did not load");
    const { session } = await r.json();
    return { session, title: entry.title || `shared ${entry.id}`, source: { kind: "share", slug: entry.id } };
  }
  throw new Error("unknown source");
}

// ---- the playlist -----------------------------------------------------------------

/** The playlist and what automix is doing, for the view. */
export function playlist() {
  return {
    items: pl.items.slice(), next: pl.next, loop: pl.loop, length: pl.length, fade: pl.fade, tempo: pl.tempo,
    on: run.on, phase: run.phase, bars: run.bars, len: run.len, at: run.at, cur: run.cur,
    sel: pl.items.findIndex((x) => x.uid === selUid),
    cueing: livePrev()?.uid ?? null, cueLoading: !!prev?.loading,
    loadingItem: run.deck || run.loading ? run.item : -1, deck: run.deck, inBars: run.inBars, fadeBars: run.fadeBars, outro: run.outro,
    name: pl.name, changed: playlistChanged(),
  };
}

// ---- saved playlists (this browser's) ---------------------------------------------

/** Whether saved playlists are the account's (signed in) or this browser's. */
export const playlistsInAccount = () => !!remote;

/** The saved playlists, by name, with how many songs each holds. */
export function savedPlaylists() {
  return Object.entries(readSaved())
    .map(([name, v]) => ({ name, count: Array.isArray(v?.items) ? v.items.length : 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether the playlist differs from the saved one it was loaded from or saved as. */
export function playlistChanged() {
  if (!pl.name) return pl.items.length > 0;
  const saved = readSaved()[pl.name];
  if (!saved) return true;
  const items = readItems(saved.items).map(({ uid: _u, ...r }) => r);
  const was = { items, loop: !!saved.loop, length: "song", fade: normalizeFade(saved.fade) ?? 8, tempo: saved.tempo === "hold" ? "hold" : "glide" };
  return JSON.stringify(snapshot()) !== JSON.stringify(was);
}

/**
 * Save the playlist under a name (replacing one of that name).
 * @returns {{ok: boolean, skipped: number}} skipped: songs from files, which are not kept
 */
export function savePlaylist(name) {
  const n = String(name || "").trim().slice(0, 80);
  if (!n) return { ok: false, skipped: 0 };
  if (!storeSaved(n, snapshot())) { setStatus("the playlist did not save: this browser's storage is full", true); return { ok: false, skipped: 0 }; }
  pl.name = n;
  save(); announce();
  return { ok: true, skipped: pl.items.filter((x) => x.kind === "file").length };
}

/** Put a saved playlist in place of this one. Refused while a song is on its way in. */
export function loadPlaylist(name) {
  const saved = readSaved()[name];
  if (!saved) return false;
  if (run.deck || run.loading) { setStatus("a song is on its way in: let it land, or switch automix off, first", true); return false; }
  pl.items = readItems(saved.items);
  pl.next = 0; run.cur = -1; run.atEnd = false;
  readOptions(saved);
  pl.name = name;
  // shown, not started: automix (and play) are the next presses
  if (run.on) setAutomix(false);
  save(); announce();
  return true;
}

/**
 * Whether deck A holds nothing worth keeping: no notes, or a starting point
 * (the starter tracks, `new`, a template) nobody has edited since it arrived.
 */
function deckAEmpty() {
  if (starter && !hasUnsavedChanges()) return true;
  return !deckATracks().some((t) => t.engineKey !== "bus" && (t.patterns || []).some((p) => p?.steps?.some(Boolean)));
}

/**
 * The session open is a starting point rather than a song: true at boot and on
 * `new`, false once a song arrives, and set again by the shell when what
 * arrived is a template (`markPlaylistStarter`, from app/songs/openSong.ts).
 */
let starter = true;
export function markPlaylistStarter() { starter = true; }

/**
 * A link to a saved playlist (/studio?pl=<id>), made by the account
 * (lib/data/playlists.js sharePlaylist). The link shows the playlist as last
 * SAVED, so a list changed since is saved first by the caller or shared as
 * it was. Songs saved in this browser are not in it, and a song of the
 * account plays for a visitor only once it is public.
 * @returns {Promise<{url: string, local: number, mine: number} | {error: string}>}
 */
export async function sharePlaylistLink(name) {
  const saved = readSaved()[name];
  if (!saved) return { error: "save the playlist first" };
  if (!remote?.backend?.share) return { error: "sign in to share a playlist: a link needs it kept in your account" };
  try {
    const id = await remote.backend.share(name);
    const items = Array.isArray(saved.items) ? saved.items : [];
    return {
      url: `${location.origin}/studio?pl=${encodeURIComponent(id)}`,
      local: items.filter((x) => x.kind === "local").length,
      mine: items.filter((x) => x.kind === "account").length,
    };
  } catch (e) { return { error: e?.message || "the playlist could not be shared" }; }
}

/**
 * Put a playlist that arrived by a link in place of this one, unsaved (it is
 * the visitor's to save under a name of their own). Shown, not started.
 * @param {{name?: string, data: any}} shared
 * @returns {number} how many songs it holds, 0 when it was refused or empty
 */
export function openSharedPlaylist(shared) {
  const items = readItems(shared?.data?.items).filter((x) => x.kind !== "local");
  if (!items.length) return 0;
  if (run.deck || run.loading) { setStatus("a song is on its way in: let it land, or switch automix off, first", true); return 0; }
  if (run.on) setAutomix(false);
  pl.items = items;
  pl.next = 0; run.cur = -1; run.atEnd = false;
  selUid = null;
  readOptions(shared.data);
  pl.name = "";
  save(); announce();
  return items.length;
}

/** Press the transport's own play button, when it is not playing. */
function pressPlay() { if (!state.playing) document.getElementById("play")?.click(); }

/**
 * Automix on, and playing without a second press: over an empty deck A the
 * first song lands as the song open and play is pressed once it has; over a
 * song, play is pressed now and the playlist comes in after it. Called from
 * a click, so the audio may start.
 */
export function playAutomixed() {
  if (!pl.items.length) return false;
  if (run.on) setAutomix(false);
  setAutomix(true);
  if (!run.on) return false;
  if (run.cue) autoplay = true; else pressPlay();
  return true;
}
let autoplay = false;

/** Forget a saved playlist. The playlist open keeps its songs. */
export function deletePlaylist(name) {
  if (!(name in readSaved())) return;
  storeSaved(name, null);
  if (pl.name === name) pl.name = "";
  save(); announce();
}

/** Add a song to the end. @param {Omit<PlaylistItem, "uid">} entry */
export function addToPlaylist(entry) {
  if (!entry || !["local", "account", "share", "file"].includes(entry.kind)) return false;
  pl.items.push({
    uid: uid++, kind: entry.kind, id: String(entry.id ?? ""), title: String(entry.title || "untitled"),
    bpm: Number(entry.bpm) || null, key: typeof entry.key === "string" ? entry.key : "",
    intro: normalizeSpan(entry.intro), outro: normalizeSpan(entry.outro),
    ...(entry.kind === "file" ? { session: entry.session } : {}),
  });
  if (Array.isArray(entry.tags)) setTags(entry, entry.tags);
  if (entry.preview) setPlaylistThumb(entry, entry.preview);
  else if (entry.session) thumbFrom(entry, entry.session);
  if (pl.items.length === 1) pl.next = 0;
  // automix on the playlist's last song: the song added is the next one
  if (run.on && run.atEnd) {
    run.atEnd = false;
    pl.next = pl.items.length - 1;
    setStatus(`automix: "${pl.items[pl.next].title}" is next`);
    if (!run.deck && !run.loading) later(loadNext);
  }
  save(); announce();
  return true;
}

/**
 * Each entry's step preview, this page's only (never saved with a playlist):
 * from the song list (an account's or a published song's `preview`), from a
 * session in this browser, or from the session once automix has loaded it.
 * Keyed by where the song comes from, so a song listed twice shares one.
 */
const thumbs = new Map();
const thumbKey = (it) => `${it.kind}:${it.id}`;
export function playlistThumb(it) { return it ? thumbs.get(thumbKey(it)) ?? null : null; }
/** Each entry's tags, the same way: from the song list or the picker, this page's. */
const tags = new Map();
export function playlistTags(it) { return (it && tags.get(thumbKey(it))) || []; }
function setTags(it, list) {
  if (!it || !Array.isArray(list) || tags.has(thumbKey(it))) return;
  tags.set(thumbKey(it), list.filter((x) => typeof x === "string").slice(0, 8));
  announce();
}
export function setPlaylistThumb(it, raw) { if (it && raw && !thumbs.has(thumbKey(it))) { thumbs.set(thumbKey(it), raw); announce(); } }
/** From a session: a file's, a local one's, or a song just loaded. */
function thumbFrom(it, session) { if (it && session && !thumbs.has(thumbKey(it))) setPlaylistThumb(it, previewFromSession(session)); }

/**
 * Previews for the entries that have none yet: this browser's sessions read
 * here, the account's and published songs from the song list (`list`, the
 * shell's, asked once a page for the songs it has not been asked about).
 * @param {{list?: () => Promise<any[]>} | null} source
 */
const thumbAsked = new Set();
export function fillPlaylistThumbs(source) {
  let sets = null;
  const want = [];
  for (const it of pl.items) {
    if (it.kind === "account" && !tags.has(thumbKey(it)) && !thumbAsked.has(it.id)) { want.push(it); continue; }
    if (thumbs.has(thumbKey(it))) continue;
    if (it.kind === "local") { sets ??= loadSetsMap(); thumbFrom(it, sets?.[it.id]); }
    else if (it.kind === "file") thumbFrom(it, it.session);
    else if (it.kind === "account" && !thumbAsked.has(it.id)) want.push(it);
  }
  if (!want.length || !source?.list) return;
  for (const it of want) thumbAsked.add(it.id);
  source.list().then((rows) => {
    const by = new Map((rows || []).map((r) => [String(r.id), r]));
    for (const it of pl.items) {
      const r = it.kind === "account" && by.get(it.id);
      if (!r) continue;
      if (r.preview) setPlaylistThumb(it, r.preview);
      setTags(it, Array.isArray(r.tags) ? r.tags : []);
    }
  }).catch(() => { for (const it of want) thumbAsked.delete(it.id); });
}

// ---- the row selected in the list (where automix starts) --------------------------

/** The selected entry's uid: this page's, never saved. */
let selUid = null;
/** Select playlist song `i`, or let it go when it is the one selected. */
export function selectPlaylistItem(i) {
  const it = pl.items[i];
  if (!it) return;
  selUid = selUid === it.uid ? null : it.uid;
  announce();
}

// ---- a song heard in the cue (the headphones) before it is mixed in --------------

/**
 * The song a playlist row's ▶ cue plays: a deck of its own, off the
 * crossfader, whose bus is cued and kept out of the mix (`_cueOnly`, which
 * cue.js's gate reads), so it is heard in the cue output alone.
 * @type {null | {uid: number, deck: string | null, loading: boolean, started: boolean, aWasOff: boolean, stopped: string[]}}
 */
let prev = null;
/** The preview, if its deck is still there (a landing or an eject takes it). */
function livePrev() {
  if (prev && !prev.loading && (!prev.deck || !getDeck(prev.deck))) prev = null;
  return prev;
}

/** Play playlist song `i` in the cue, or stop it when it is the one playing there. */
export async function cuePreview(i) {
  const it = pl.items[i];
  if (!it) return;
  const was = livePrev();
  if (was) { stopCuePreview(); if (was.uid === it.uid) return; }
  if (!cueActive()) { setStatus("switch a cue output on first (the transport's cue)", true); return; }
  if (run.loading || prev) { setStatus("a song is loading: try again in a moment", true); return; }
  const p = prev = { uid: it.uid, deck: null, loading: true, started: false, aWasOff: false, stopped: [] };
  announce();
  if (state.playing) stretchLookAhead();
  try {
    const got = await loadEntry(it);
    if (!got?.session) throw new Error("that song is empty");
    thumbFrom(it, got.session);
    if (prev !== p) { restoreLookAhead(); return; }
    const before = new Set(mixDecks());
    const done = loadDeckB(got.session, { title: `cue · ${got.title || it.title}`, source: got.source, xf: null });
    p.deck = mixDecks().find((d) => !before.has(d))?.id ?? null;
    const ok = await done;
    const d = p.deck && getDeck(p.deck);
    if (!ok || !d || prev !== p) { if (prev === p) prev = null; announce(); return; }
    d.cueOnly = true;
    const bus = state.tracks.find((t) => t._deckBus === d.id);
    if (bus) { bus._cueOnly = true; toggleCue(bus, true); }
    p.loading = false;
    if (state.playing) setDeckPlaying(true, d.id);
    else {
      // stopped: the transport starts for the cue alone, everything else held
      const m = state.mix;
      p.aWasOff = !!m?.aOff;
      if (m && !m.aOff) setDeckAPlaying(false);
      for (const x of mixDecks()) if (x.id !== d.id && x.on) { p.stopped.push(x.id); setDeckPlaying(false, x.id); }
      setDeckPlaying(true, d.id);
      p.started = true;
      document.getElementById("play")?.click();
    }
    setStatus(`cue: "${it.title}" plays in the cue output only`);
  } catch (err) {
    console.error("automix: the cue did not load", err);
    if (prev === p) prev = null;
    if (!mixDecks().some((x) => x.loading)) restoreLookAhead();
    setStatus(`cue: "${it.title}" did not load (${err?.message || "error"})`, true);
  }
  announce();
}

/** Stop the song playing in the cue: its deck goes, and a transport started for it stops. */
export function stopCuePreview() {
  const p = prev;
  if (!p) return;
  prev = null;
  if (p.started && state.playing) document.getElementById("play")?.click();
  if (p.deck && getDeck(p.deck)) ejectDeckB({ id: p.deck, quiet: true });
  if (p.started && state.mix) {
    if (!p.aWasOff) setDeckAPlaying(true);
    for (const id of p.stopped) if (getDeck(id)) setDeckPlaying(true, id);
  }
  announce();
}

/** An index's place moved by the removal or move of another. */
function remap(i, fn) { return i < 0 ? i : fn(i); }

export function removeFromPlaylist(i) {
  if (!(i >= 0 && i < pl.items.length)) return;
  // the song loading or loaded on a deck stays where it is; only its index moves
  if (i === run.item && (run.deck || run.loading)) { setStatus("that song is on its way in: it can go once it is playing", true); return; }
  pl.items.splice(i, 1);
  const shift = (j) => (j > i ? j - 1 : j === i ? -1 : j);
  run.cur = remap(run.cur, shift);
  run.item = remap(run.item, shift);
  if (pl.next > i) pl.next--;
  if (pl.next >= pl.items.length) pl.next = pl.loop ? 0 : Math.max(0, pl.items.length - 1);
  save(); announce();
}

/** Move a song from `i` to before the song now at `to` (`to` = length: the end). */
export function movePlaylistItem(i, to) {
  const n = pl.items.length;
  if (!(i >= 0 && i < n) || !(to >= 0 && to <= n) || to === i || to === i + 1) return;
  const ids = pl.items.map((x) => x.uid);
  const keep = { next: ids[pl.next], cur: ids[run.cur], item: ids[run.item] };
  const [it] = pl.items.splice(i, 1);
  pl.items.splice(to > i ? to - 1 : to, 0, it);
  const at = (u) => (u == null ? -1 : pl.items.findIndex((x) => x.uid === u));
  pl.next = Math.max(0, at(keep.next));
  run.cur = at(keep.cur);
  run.item = at(keep.item);
  save(); announce();
}

/**
 * A card's `next`: the song is moved to come straight after the song playing
 * (after the one already on its way in, when one is) and is the next one.
 */
export function queuePlaylistNext(i) {
  if (!(i >= 0 && i < pl.items.length) || i === run.cur) return;
  const incoming = (run.deck || run.loading) && run.item >= 0 && run.phase !== "playing" ? run.item : -1;
  if (i === incoming) return;
  const uid = pl.items[i].uid;
  const after = incoming >= 0 ? incoming : run.cur;
  movePlaylistItem(i, after + 1);
  setPlaylistNext(pl.items.findIndex((x) => x.uid === uid));
  setStatus(`automix: "${pl.items[pl.next].title}" is next`);
}

export function clearPlaylist() {
  if (run.deck || run.loading) { setStatus("a song is on its way in: let it land, or switch automix off, first", true); return; }
  pl.items = []; pl.next = 0; run.cur = -1; pl.name = ""; run.atEnd = false;
  save(); announce();
}

/** Which song comes in next. Changing it drops a next song already loaded for another. */
/**
 * A song's own intro or outro: "auto" (its first / last pattern) or bars.
 * Its outro is where the fade out of it begins; the fade's length is the
 * mix bar's, which can be the outro going out or the intro coming in.
 */
export function setPlaylistSpan(i, which, v) {
  const it = pl.items[i];
  if (!it || (which !== "intro" && which !== "outro")) return;
  it[which] = normalizeSpan(v);
  if (run.phase === "playing") measure();
  save(); announce();
}

/**
 * The mix bar's fade pattern select, handed in by the mix view: while it says
 * `auto: playing`, `auto: queued` or a pattern number (with the bar select),
 * automix's fades are planned by it
 * (`plan(side)`: {bars, at, bar, ref}, the fade waiting for its pattern) as
 * soon as the next song is on its deck, instead of at the song's length.
 * @type {{auto: () => boolean, plan: (side: "l"|"r") => any} | null}
 */
let fadePlanner = null;
export function setFadePlanner(p) { fadePlanner = p; }
const plannedFade = () => !!fadePlanner?.auto();

/** The fade length the mix bar's select sets (bars, "intro" or "outro"), shared with automix. */
export const fadeSetting = () => pl.fade;

export function setPlaylistNext(i) {
  if (!(i >= 0 && i < pl.items.length)) return;
  pl.next = i;
  // picked by hand on the last song: that one comes in next
  if (run.atEnd) { run.atEnd = false; if (!run.deck && !run.loading) later(loadNext); }
  if (run.deck && run.item !== i && run.phase === "playing") dropDeck();
  save(); announce();
}

/** loop / length / fade / tempo ("glide" | "hold"). */
export function setPlaylistOption(k, v) {
  if (k === "loop") {
    pl.loop = !!v;
    // looped on the last song: the first comes in next
    if (pl.loop && run.atEnd && pl.items.length) { run.atEnd = false; pl.next = 0; if (!run.deck && !run.loading) later(loadNext); }
  }
  else if (k === "tempo" && (v === "glide" || v === "hold")) { pl.tempo = v; holdTempo(); }
  else if (k === "fade") {
    const f = normalizeFade(v);
    if (f == null) return;
    pl.fade = f;
    if (run.phase === "fading") run.fadeBars = automixFadeBars(pl.fade, { outroBars: run.outro, introBars: introBars() });
  }
  else return;
  if (run.phase === "playing") measure();
  save(); announce();
}

// ---- automix ------------------------------------------------------------------------

/** How many bars the song open plays one pattern for: its repeat count, or its own length when longer. */
function patternBars(tracks, slot) {
  const perBar = Math.max(1, stepsPerBarForMeter(patternMeter(slot)));
  const own = Math.max(1, ...tracks.map((t) => Math.ceil(((t.patterns?.[slot]?.steps?.length || 0) / (Number(t.speed) || 1)) / perBar)));
  return Math.max(1, Math.min(64, Math.max(own, Number(state.patternRepeats?.[slot]) || 1)));
}

/** How long the song open plays, and where the fade out of it begins: where its outro does. */
function measure() {
  const tracks = deckATracks().filter((t) => t.engineKey !== "bus");
  let pass = 0;
  for (let s = 0; s < PATTERN_COUNT; s++) if (isPatternNonEmpty(s)) pass += patternBars(tracks, s);
  run.len = automixSongBars({ mode: state.patternMode, passBars: pass, arrBars: arrangementBars(tracks) }, pl.length);
  const spans = { outroBars: outroBars(tracks), introBars: introBars() };
  run.outro = automixFadeBars(spans.outroBars || 8);
  run.fadeBars = automixFadeBars(pl.fade, spans);
  run.at = automixFadeAt(run.len, run.outro);
}

/**
 * How far through the song open is, in bars, at this bar line (automixStep
 * runs before the chain moves on). With the song's own length, it is where
 * the song IS, so a skip to a later pattern brings the fade closer: in chain
 * mode the bars of every filled pattern before the one playing plus the bars
 * of it played; in arrange mode the ruler's bar. Otherwise, or with a fixed
 * length, the bar lines counted since the song started (`counted`).
 */
function songPosition(counted) {
  if (pl.length !== "song") return counted;
  if (state.patternMode === "arrange") return (Number(state.arrBar) || 0) + 1;
  if (state.patternMode !== "chain") return counted;
  const tracks = deckATracks().filter((t) => t.engineKey !== "bus");
  let pos = 0;
  for (let s = 0; s < state.activePattern; s++) if (isPatternNonEmpty(s)) pos += patternBars(tracks, s);
  return pos + (Number(state.chainBarCount) || 0) + 1;
}

/** Filled pattern slots of some tracks, in order. */
function filled(tracks) {
  const out = [];
  for (let s = 0; s < PATTERN_COUNT; s++) if (tracks.some((t) => t.patterns?.[s]?.steps?.some(Boolean))) out.push(s);
  return out;
}

/** The song open's outro in bars: its playlist entry's, else its last pattern. */
function outroBars(tracks) {
  const own = pl.items[run.cur]?.outro;
  if (run.cur >= 0 && typeof own === "number") return own;
  const slots = filled(tracks);
  return slots.length ? patternBars(tracks, slots[slots.length - 1]) : 0;
}

/** The next song's intro in bars: its entry's, else its first pattern once it is on its deck (0 before). */
function introBars() {
  const it = pl.items[run.deck || run.loading ? run.item : pl.next];
  if (typeof it?.intro === "number") return it.intro;
  const d = run.deck && getDeck(run.deck);
  if (!d || d.loading) return 0;
  const dt = deckBTracks(d.id).filter((t) => t.engineKey !== "bus");
  const s = filled(dt)[0];
  if (s == null) return 0;
  const perBar = Math.max(1, stepsPerBarForMeter(patternMeter(s)));
  const own = Math.max(1, ...dt.map((t) => Math.ceil(((t.patterns?.[s]?.steps?.length || 0) / (Number(t.speed) || 1)) / perBar)));
  return Math.min(64, Math.max(own, Number(d.repeats?.[s]) || 1));
}

/** Take the next song's deck back off (a different next was picked, or automix stopped). */
function dropDeck() {
  const id = run.deck;
  run.deck = null;
  if (id && getDeck(id)) ejectDeckB({ id, quiet: true });
}

/**
 * Switch automix on or off. On, the song open is the first, counted from now;
 * the playlist's next song is loaded onto a deck while it plays. Off, a deck
 * loaded for the next song is taken off again unless its fade has begun.
 */
export function setAutomix(on) {
  on = !!on;
  if (on === run.on) return;
  if (on && !pl.items.length) { setStatus("add songs to the playlist first", true); return; }
  run.on = on;
  run.atEnd = false;
  if (on) {
    run.phase = "playing";
    run.bars = 0; run.fails = 0;
    // it starts from the song selected in the list, or from the first
    const s = pl.items.findIndex((x) => x.uid === selUid);
    pl.next = s >= 0 ? s : 0;
    run.cur = -1;
    // each fade starts out as long as the next song's intro (the length
    // select beside the crossfader changes it from there)
    pl.fade = "intro";
    // over an empty deck A (a starter or template nobody has touched) the
    // next song lands as the song open, as when a playlist is opened
    run.cue = deckAEmpty();
    measure();
    setStatus(`automix: this song plays ${run.len} bars, then "${pl.items[pl.next]?.title}" comes in over ${run.fadeBars} bars${state.playing ? "" : ". Press play"}`);
    if (!run.deck && !run.loading) later(loadNext);
  } else {
    if (run.phase !== "fading" && run.phase !== "landing") dropDeck();
    autoplay = false;
    run.phase = "idle";
    setStatus("automix off: the song open plays on");
  }
  announce();
}

/** Mix to the next song now: on the next bar line, or as soon as it has loaded. */
export function automixNow() {
  if (!pl.items.length) { setStatus("the playlist is empty", true); return; }
  if (!run.on) setAutomix(true);
  if (run.phase !== "playing") return;
  if (run.atEnd) { setStatus("automix: this is the playlist's last song. Add a song to mix it in", true); return; }
  run.at = Math.min(run.at, run.bars);
  if (!run.deck && !run.loading) later(loadNext);
  setStatus(`automix: "${pl.items[pl.next]?.title}" comes in ${run.deck && !getDeck(run.deck)?.loading ? "on the next bar" : "once it has loaded"}${state.playing ? "" : ". Press play"}`);
  announce();
}

async function loadNext() {
  if (!run.on || run.atEnd || run.deck || run.loading || run.phase !== "playing") return;
  // a song on its way into the cue: the next bar line asks again
  if (prev?.loading) return;
  const i = pl.next;
  const it = pl.items[i];
  if (!it) { setAutomix(false); return; }
  run.loading = true; run.item = i;
  announce();
  // a song arrives as megabytes: the lookahead stretched before reading it,
  // as the picker does, so the steps playing are scheduled past the work
  if (state.playing) stretchLookAhead();
  try {
    const got = await loadEntry(it);
    if (!got?.session) throw new Error("that song is empty");
    thumbFrom(it, got.session);
    if (!run.on || pl.items[i]?.uid !== it.uid) { restoreLookAhead(); return; }
    // on the side of the crossfader deck A is not on
    const side = state.mix && deckSide("a") === "r" ? "l" : "r";
    const before = new Set(mixDecks());
    const p = loadDeckB(got.session, { title: got.title, source: got.source, xf: side });
    run.deck = mixDecks().find((d) => !before.has(d))?.id ?? null;
    run.loading = false;
    announce();
    const ok = await p;
    if (!ok && run.deck && !getDeck(run.deck)) run.deck = null;
    run.fails = 0;
    if (run.deck) holdTempo();
    // a playlist opened over an empty deck A: its first song is the song open now
    if (run.cue && run.deck && getDeck(run.deck) && deckAEmpty()) {
      run.cue = false; run.phase = "landing";
      // tempo glides: the song lands at its own tempo, not the one it replaces
      if (pl.tempo !== "hold") { setTempoDeck(run.deck); setMixTempo(1); }
      await land();
      if (autoplay) { autoplay = false; pressPlay(); }
      return;
    }
    run.cue = false;
    if (autoplay) { autoplay = false; pressPlay(); }
    // the fade's length may be the next song's intro: known now it is loaded
    if (run.deck && run.phase === "playing") { measure(); announce(); }
  } catch (err) {
    console.error("automix: a song did not load", err);
    restoreLookAhead();
    run.fails++;
    setStatus(`automix: "${it.title}" did not load (${err?.message || "error"}), so it is skipped`, true);
    const nx = playlistNext(i, pl.items.length, pl.loop);
    if (nx < 0 || run.fails >= pl.items.length) setAutomix(false);
    else { pl.next = nx; save(); }
  } finally {
    run.loading = false;
    announce();
  }
}

/** The fade to the next song's deck, beginning on the bar line this is called on. */
/**
 * Tempo held: the tempo playing stays. The crossfader stops pulling it, and
 * the next song's deck is put at it, so a landing keeps it too.
 */
function holdTempo() {
  const m = state.mix;
  if (pl.tempo !== "hold" || !m) return;
  if (m.tempoLink) setTempoLink(false);
  const d = run.deck && getDeck(run.deck);
  if (d && !d.loading && Math.abs((Number(d.bpm) || 0) - mixTempo()) > 0.01) matchDeckTempo(d.id);
  // the slider at deck A's end: the tempo is the bpm field's, so changing
  // the field changes it, mid-song and mid-fade alike
  if (m.tempoX !== 0) setMixTempo(0);
}

function beginFade() {
  const m = state.mix;
  const d = getDeck(run.deck);
  if (!m || !d || d.loading) return false;
  if (m.xfOff) setXfadeOn(true);
  const side = deckSide(d.id) || (deckSide("a") === "r" ? "l" : "r");
  if (pl.tempo === "hold") holdTempo();
  else if (Math.abs((Number(d.bpm) || 0) - (Number(document.getElementById("bpm")?.value) || 0)) > 0.01) {
    if (m.focus !== d.id) setTempoDeck(d.id);
    if (!m.tempoLink) setTempoLink(true);
  }
  const plan = plannedFade() ? fadePlanner.plan(side) : null;
  if (plan) {
    run.fadeBars = plan.bars;
    fadeToDeck(side, plan.bars, { at: plan.at, bar: plan.bar, ref: plan.ref });
  } else {
    run.fadeBars = automixFadeBars(pl.fade, { outroBars: run.outro, introBars: introBars() });
    fadeToDeck(side, run.fadeBars, { at: "bar" });
  }
  if (!m.fade && Math.abs(m.x - (side === "l" ? 0 : 1)) > 0.01) return false;
  run.phase = "fading";
  run.lastX = null;
  announce();
  return true;
}

async function land() {
  const id = run.deck;
  const item = run.item;
  let ok = false;
  try { ok = await promoteDeckById(id); } catch (e) { console.error("automix: the landing failed", e); }
  run.deck = null;
  if (!ok) {
    // still where it was: wait for the crossfader at the next bar line
    if (getDeck(id)) { run.deck = id; run.phase = "fading"; } else run.phase = "playing";
    announce();
    return;
  }
  run.cur = item;
  run.item = -1;
  run.bars = run.inBars;
  measure();
  const nx = playlistNext(item, pl.items.length, pl.loop);
  if (nx < 0) {
    // the last song: it plays on, and automix waits for a song to be added
    run.atEnd = true; run.phase = "playing";
    setStatus(`automix: "${pl.items[item]?.title}" is the last song in the playlist, and plays on. A song added now comes in next`);
  } else {
    pl.next = nx;
    run.phase = "playing";
    setStatus(`automix: "${pl.items[item]?.title}" for ${run.len} bars, then "${pl.items[nx]?.title}"`);
    later(loadNext);
  }
  save(); announce();
}

/**
 * The transport's every step (before `mixStep`). Does nothing but on a bar
 * line, and nothing heavy there: loading and landing go to their own tasks.
 * @param {boolean} barLine
 */
export function automixStep(barLine) {
  if (!run.on || !barLine) return;
  // the next song's deck went (ejected by hand, a song opened): load it again
  if (run.deck && !getDeck(run.deck)) { run.deck = null; if (run.phase === "fading") run.phase = "playing"; }
  if (run.phase === "playing") {
    run.bars = songPosition(run.bars + 1);
    if (!run.deck && !run.loading) { later(loadNext); return; }
    if ((plannedFade() || run.bars >= run.at) && run.deck && !getDeck(run.deck)?.loading) beginFade();
    else if (run.bars % 4 === 0) announce();
    return;
  }
  if (run.phase !== "fading") return;
  const m = state.mix;
  if (!m?.fade?.wait) run.inBars++;
  if (!m) { run.phase = "playing"; return; }
  if (m.fade) { run.lastX = m.x; if (run.inBars % 4 === 0) announce(); return; }
  const side = deckSide(run.deck);
  const target = side === "l" ? 0 : 1;
  if (side && Math.abs(m.x - target) < 0.01) { run.phase = "landing"; announce(); later(land); return; }
  // no fade running and the crossfader short of the next song: a hand on it
  // (wait while it moves), or a stop that cleared the fade (go on from here)
  if (run.lastX != null && Math.abs(m.x - run.lastX) > 1e-4) { run.lastX = m.x; return; }
  beginFade();
}

export function installAutomix() {
  restore();
  // a song opened by hand (or `new`): its count starts from its first bar,
  // and any deck loaded for the next song went with the old one
  const arrived = () => {
    if (!run.on) return;
    run.deck = null; run.cur = -1;
    if (run.phase !== "landing") { run.phase = "playing"; run.bars = 0; measure(); }
    announce();
  };
  window.addEventListener("seqbaby:setapplied", () => { starter = false; arrived(); });
  window.addEventListener("seqbaby:newset", () => { starter = true; });
  window.addEventListener("seqbaby:newset", arrived);
  // the song's own edits can change how long it is
  window.addEventListener("seqbaby:songedited", () => { if (run.on && run.phase === "playing") measure(); });
}
