import { batch } from "./batch.js";
import { AUTOMATION_TARGETS, canAutomate, laneBases } from "./automation.js";
import { loadBuffer, normalizeAudioBuffer } from "./buffers.js";
import { GRANULAR_SAMPLE_BASE } from "./catalog.js";
import { PATTERN_COUNT, baseModKey, fxInstanceIds } from "./constants.js";
import { normalizeBlocks } from "./arrangement.js";
import { showConfirmDialog, showInputDialog, showSelectDialog } from "./dialogs.js";
import { setStatus } from "./dom.js";
import { hasUnsavedChanges, markSaved } from "./history.js";
import { ICON_FINISH, ICON_NOW } from "./icons.js";
import { applySampleSpeed, defaultLFOConfig, disposeLFOs, syncAllLFOs } from "./lfo.js";
import { guessIsDrumKit, parseMeter } from "./meter.js";
import { normalizeFollow } from "./conductor.js";
import { refreshConductorUI, setConductor } from "./conductorUI.js";
import { refreshWeaveUI, resolveWeave, serializeWeave } from "./weaveUI.js";
import { updatePlaitsControlsVisibility } from "./params.js";
import { renderPatternGrid, setPatternMode } from "./patternBar.js";
import { refreshEuclidUI, renderEuclidPanel } from "./euclid.js";
import { cloneChance, refreshChanceScale, refreshChanceUI, renderChancePanel } from "./chance.js";
import { applyBusMute, paintDiceDensity, placeBusesLast, refreshFxPanelUI, refreshMuteSoloUI, renderModPanel, syncTrackSoundUI } from "./render.js";
import { flushAllPatternSounds, recallLoadedPatternSound, refreshPatternLockUI, refreshPatternSoundUI, resolveSoundSources } from "./patternSound.js";
import { syncScaleUI } from "./scaleUI.js";
import { refreshAutIfOpen } from "./pianoRoll.js";
import { refreshParamIndicators } from "./paramTargets.js";
import { migrateLegacyNames, migrateTrackNames, SET_VERSION, validateSet } from "./sessionFormat.js";
import { EQ_KEYS, EQ_SHAPE_KEYS, eqValue } from "./soundDefaults.js";
import { applyCompressorConfig, ensureFxRack, refreshAllTrackOutputs, refreshCompSourceDropdowns, refreshNoiseBeds, refreshOutputSelects, routeVoiceToRack, setFilter, wouldFeedback, dropFeedbackSends, resolveSends, serializeSends } from "./signal.js";
import { applyMacroPads, serializeMacroPads } from "./macro.js";
import { aliasPattern, clonePattern, inSong, state, switchPattern, syncMeterUI, syncRepeatsUI, trackSlot } from "./state.js";
import { renderStepGrid } from "./stepGrid.js";
import { createTrack, removeTrack, writePatternOnto } from "./track.js";
import { ensureAudio, requestMidiIfNeeded, silenceAllVoices } from "./transport.js";
import { buildVoiceForEngine, migrateGranularParams, stampGranularParams } from "./voices.js";
import { haloTone, normalizeStepWord } from "./engineData.js";
import { serializeMaster, setMaster } from "./master.js";
import { applyMuteScenes, serializeMuteScenes } from "./perform.js";
import { normalizeCond, normalizeProb } from "./trigCond.js";


/** @typedef {import("./types.js").AppState} AppState */
/** @typedef {import("./types.js").Track} Track */
export const SETS_KEY = "seqbaby.sets.v1";
export function loadSetsMap() { try { return JSON.parse(localStorage.getItem(SETS_KEY) || "{}"); } catch { return {}; } }
export function storeSetsMap(m) { try { localStorage.setItem(SETS_KEY, JSON.stringify(m)); } catch {} }

/**
 * Snapshot the whole session (transport, scale, patterns, tracks, sample
 * payloads) into a plain JSON-safe object for save / export / share.
 * @returns {Object}
 */
export function serializeSet({ staged = false, decks = false } = {}) {
  // Tracks on their way out, letting their bar finish (`_leaving`, mix.js),
  // are not the song's any more: written as if they were not there, so every index
  // counts along the song's own tracks. A merge reads them (`staged`), since
  // its comparison runs parallel to state.tracks.
  // Deck B's tracks and the two deck buses (mix.js) are a second song being
  // mixed in, not this one: left out the same way unless `decks` asks for
  // everything (keeping both decks as one song).
  const out = (t) => (!staged && (t._staged || t._leaving)) || (!decks && !inSong(t));
  if (state.tracks.some(out)) {
    const all = state.tracks;
    state.tracks = all.filter(t => !out(t));
    try { return serializeSongNow(); } finally { state.tracks = all; }
  }
  return serializeSongNow();
}

function serializeSongNow() {
  // A locked track's current pattern only gets its snapshot written when you
  // leave the pattern — flush first or the sound you can hear right now is the
  // one thing the save would miss.
  flushAllPatternSounds();
  return {
    _version: SET_VERSION,
    bpm: Number(document.getElementById("bpm").value),
    swing: Number(document.getElementById("swing").value),
    scale: { ...state.scale },
    // The song's chords (conductorUI.js): written only when it has some.
    conductor: state.conductor ? { on: state.conductor.on, chords: state.conductor.chords.map(c => ({ ...c })) } : undefined,
    activePattern: state.activePattern,
    patternMode: state.patternMode,
    patternSwitchMode: state.patternSwitchMode,
    patternMeters: state.patternMeters.map(m => ({ num: m.num, den: m.den })),
    patternRepeats: state.patternRepeats.map(r => Number(r) || 1),
    // Pads are global and cross-track, so they sit up here beside the tempo
    // rather than inside a track. Assignments are stored by track index — ids
    // are handed out fresh by createTrack on load and would not survive.
    macroPads: serializeMacroPads(),
    // The master chain (master.js) and the mute scenes (perform.js): each
    // written only when there is something in it, so a song that uses
    // neither is byte for byte what it was.
    master: serializeMaster(),
    muteScenes: serializeMuteScenes(),
    tracks: state.tracks.map(serializeTrack),
  };
}

/** A track's vocoder carrier, as the format holds it: the source by track
 *  INDEX (ids are handed out afresh on every load), nothing when unset. */
export function vocoderRefs(t) {
  const k = t.vocSrc ? state.tracks.findIndex(x => String(x.id) === String(t.vocSrc)) : -1;
  return k >= 0 ? { vocSourceIndex: k, ...(t.vocHide ? { vocHide: true } : {}) } : {};
}
/** ...and read back, against the tracks made from the session, in its order. */
export function resolveVocoderRefs(t, td, made) {
  const k = Number.isInteger(td?.vocSourceIndex) ? td.vocSourceIndex : -1;
  const src = k >= 0 ? made[k] : null;
  t.vocSrc = src && src !== t ? String(src.id) : "";
  t.vocHide = !!(t.vocSrc && td?.vocHide);
}

/**
 * One track in the session format: what serializeSet writes per track, and
 * what duplicateTrack copies through so a copy is loaded exactly as a song's
 * track is. Cross-track references are indices into state.tracks. The caller
 * flushes the live sound first (serializeSet does, for every track).
 * @param {Track} t
 */
export function serializeTrack(t) {
  const out = serializeTrackFields(t);
  // While the transport runs, a field an automation lane owns holds wherever
  // the lane had got to; the song's value is its knob's (automation.js). In
  // the live fields and in whichever store the flush just wrote them to.
  if (state.playing) {
    const bases = laneBases(t);
    if (bases.length) {
      const own = out.patterns?.[trackSlot(t)];
      const stores = [out, own?.soundLocked ? own.sound : out.baseSound];
      for (const [path, v] of bases) {
        for (const root of stores) {
          let node = root;
          for (const k of path.slice(0, -1)) node = node?.[k];
          if (node && typeof node === "object") node[path[path.length - 1]] = v;
        }
      }
    }
  }
  return out;
}

function serializeTrackFields(t) {
  return {
    name: t.name,
    engineKey: t.engineKey,
    // The SCENE's pattern length, not t.length: a clip launched on this track
    // (clips.js) can have it on a slot of another length, and that is
    // performance state, which must not read as an edit to history, a jam or
    // the unsaved check. Its only reader is trackShellFor's default for slots
    // the blob lacks, so a load is unchanged either way.
    length: t.patterns?.[state.activePattern]?.steps.length ?? t.length,
    // the track's timeline of pattern blocks (arrangement.js), when it has one
    arrangement: t.arrangement?.length ? t.arrangement.map(b => ({ slot: b.slot, start: b.start, bars: b.bars })) : undefined,
    params: stampGranularParams({ ...t.params }),
    filter: { ...t.filter },
    eq: { ...t.eq },
    comp: { ...t.comp },
    fxConfig: JSON.parse(JSON.stringify(t.fxConfig)),
    midi: { ...t.midi },
    customConfig: t.customConfig ? JSON.parse(JSON.stringify(t.customConfig)) : null,
    wavetable: writeWavetable(t.wavetable),
    sampleSource: t.sampleSource ? { ...t.sampleSource } : null,
    slices: Array.isArray(t.slices) ? t.slices.slice() : [],
    sliceOn: !!t.sliceOn,
    sliceBase: t.sliceBase ?? 60,
    slicePlayMode: t.slicePlayMode === "toend" ? "toend" : "region",
    sliceSensitivity: t.sliceSensitivity ?? 0.5,
    uploadAudio: t.uploadAudio || null,
    uploadAudioMime: t.uploadAudioMime || null,
    // Granular textures stream from the sample library, so only the id is
    // stored — no base64 payload, and the session stays small.
    granularSample: t.granularSample ? { ...t.granularSample } : null,
    uploadFileName: t.uploadFileName || null,
    soundPromptText: t.soundPromptText,
    promptText: t.promptText || "",
    sampleDefaults: t.sampleDefaults ? { ...t.sampleDefaults } : undefined,
    // The sound every UNLOCKED pattern shares (patternSound.js). A locked
    // pattern keeps its own in the pattern below.
    baseSound: t.baseSound ? writeSound(t.baseSound) : null,
    muted: t.muted, soloed: t.soloed,
    // The send, stored by track INDEX rather than id: createTrack hands out
    // fresh ids on every load, so an id wouldn't survive the round trip (the
    // macro pads store their assignments the same way, for the same reason).
    // -1 means the master.
    outIndex: t.out && t.out !== "master"
      ? state.tracks.findIndex(x => String(x.id) === String(t.out))
      : -1,
    // The sidechain source, by index for exactly the same reason. `comp` above
    // still carries the raw id for older readers, but this is what load uses.
    // -1 means self.
    compSourceIndex: t.comp?.source && t.comp.source !== "self"
      ? state.tracks.findIndex(x => String(x.id) === String(t.comp.source))
      : -1,
    // Sends (signal.js): a share of the track into a bus beside its output,
    // by index too. Written only when the track has one.
    sends: serializeSends(t),
    // The vocoder's carrier track (signal.js), by index too, and whether it
    // is hidden from the mix. Written only when set.
    ...vocoderRefs(t),
    isDrumKit: !!t.isDrumKit,
    glide: t.glide, speed: t.speed ?? 1, sampleSpeedMode: t.sampleSpeedMode ?? "native",
    pitchLock: t.pitchLock ?? true,
    density: t.density ?? 0.5,          // the dice button's fill level
    noteLength: t.noteLength ?? 0.5,    // and how long the notes it rolls are
    euclid: t.euclid ? { ...t.euclid } : null,   // the euclid generator, live mode included
    // The chance generator, live mode and both throws included — a throw is a
    // seed, so a saved song replays note for note without the notes being in
    // it (chanceGen.js). cloneChance, not a spread: `pcs` is an array.
    chance: cloneChance(t.chance),
    // Crossed with another pattern (weaveUI.js), and what the track does with
    // the song's chords: written only once set.
    weave: serializeWeave(t),
    follow: t.follow || undefined,
    lfoConfig: JSON.parse(JSON.stringify(t.lfoConfig)),
    patterns: t.patterns.map(p => ({
      steps: p.steps.slice(),
      lengths: p.lengths.slice(),
      notes: p.notes.slice(),
      velocities: p.velocities.slice(),
      chords: p.chords.slice(),
      offsets:         (p.offsets         ?? []).slice(),
      arps:            (p.arps            ?? []).slice(),
      arpRates:        (p.arpRates        ?? []).slice(),
      arpRanges:       (p.arpRanges       ?? []).slice(),
      arpDirs:         (p.arpDirs         ?? []).slice(),
      strums:          (p.strums          ?? []).slice(),
      complexities:    (p.complexities    ?? []).slice(),
      ratchets:        (p.ratchets        ?? []).slice(),
      probs:           (p.probs           ?? []).slice(),
      conds:           (p.conds           ?? []).slice(),
      sampleStarts:    (p.sampleStarts    ?? []).slice(),
      sampleEnds:      (p.sampleEnds      ?? []).slice(),
      sampleFadeIns:   (p.sampleFadeIns   ?? []).slice(),
      sampleFadeOuts:  (p.sampleFadeOuts  ?? []).slice(),
      sampleLoopModes: (p.sampleLoopModes ?? []).slice(),
      extraNotes: (p.extraNotes ?? []).map(slot => Array.isArray(slot) ? slot.slice() : null),
      extraLengths: (p.extraLengths ?? []).map(slot => Array.isArray(slot) ? slot.slice() : null),
      automation: p.automation ? Object.fromEntries(
        Object.entries(p.automation)
          .filter(([k]) => AUTOMATION_TARGETS[baseModKey(k)])
          .map(([k, lane]) => [k, { enabled: !!lane.enabled, values: (lane.values || []).slice() }])
      ) : {},
      // p-lock, per track per pattern (patternSound.js).
      soundLocked: !!p.soundLocked,
      sound: p.sound ? writeSound(p.sound) : null,
      // A vox's syllables per step: written only when a step has one, so a
      // song without them is byte for byte what it was.
      ...(p.words?.some(Boolean) ? { words: p.words.slice() } : {}),
    })),
  };
}

/**
 * A p-lock sound snapshot in the session format. Its sidechain source is a
 * track id, like the track's own `comp.source`, and ids are handed out afresh
 * on every load; so it travels with the track's INDEX beside it
 * (`comp.sourceIndex`), which `resolveSoundSources` turns back into an id.
 */
function writeSound(snap) {
  const out = JSON.parse(JSON.stringify(snap));
  const src = out.comp?.source;
  if (src && src !== "self") {
    const k = state.tracks.findIndex(x => String(x.id) === String(src));
    if (k >= 0) out.comp.sourceIndex = k;
  }
  return out;
}

export async function onSaveSet() {
  const suggested = suggestSetName();
  const name = await showInputDialog({ title: "save session as", defaultValue: suggested, placeholder: "my-session" });
  if (!name || !name.trim()) return;
  const finalName = name.trim();
  const all = loadSetsMap();
  const data = serializeSet();
  data._savedAt = new Date().toISOString();
  all[finalName] = data;
  storeSetsMap(all);
  markSaved(data);
  state.currentSetName = finalName;  // bump the version basis for the next save
  setStatus(`saved set "${finalName}"`);
}

// MM/DD/YYYY date string for the load-session chooser; returns null if the
// timestamp is missing or unparseable.
export function formatSavedAt(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getFullYear()}`;
}

// Suggest the next save name. If a session is already loaded/saved under some
// name, bump its "vN" suffix (or append "v2"); look at every existing saved
// set with the same stem so successive saves stay on the highest free version.
// Fresh sessions get a random kenning + 3-char token.
export function suggestSetName() {
  const cur = state.currentSetName;
  if (cur && cur.trim()) {
    const baseM = cur.match(/^(.*?)\s*v(\d+)\s*$/i);
    const stem = (baseM ? baseM[1] : cur).trim();
    let highest = baseM ? parseInt(baseM[2], 10) : 1;
    if (stem) {
      const all = loadSetsMap();
      const esc = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`^${esc}\\s*v(\\d+)\\s*$`, "i");
      for (const n of Object.keys(all)) {
        const m = n.match(re);
        if (m) {
          const v = parseInt(m[1], 10);
          if (v > highest) highest = v;
        }
      }
      return `${stem} v${highest + 1}`;
    }
  }
  const FALLBACK = ["midnight-bloom", "hollow-signal", "copper-ritual", "vapor-drift", "salt-echo", "ash-current", "dusk-thread", "neon-hymn", "glass-tide", "bone-glyph"];
  return FALLBACK[Math.floor(Math.random() * FALLBACK.length)] + "-" + shortToken();
}

export function shortToken() {
  return Math.random().toString(36).slice(2, 5);
}

export function onExportSet() {
  try {
    const data = serializeSet();   // carries _version from serializeSet
    data._exportedAt = new Date().toISOString();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    a.href = url;
    a.download = `seqbaby-${ts}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    markSaved(data);
    setStatus("exported song");
  } catch (err) {
    console.error(err);
    setStatus("export failed — see console", true);
  }
}

// `title`, when the shell has a song open, is that song's own name -- passed
// through untouched so the share doesn't get a freshly generated one instead
// of the name it was actually saved under (see lib/api.js putShare). The
// engine itself has no notion of a saved song's title, hence the parameter
// rather than reading one from state.
export async function onShareSet(title) {
  const btn = document.getElementById("set-share");
  if (btn) btn.disabled = true;
  setStatus("packing song…");
  try {
    const body = { session: serializeSet() };
    if (typeof title === "string" && title.trim()) body.title = title;
    const r = await fetch("/api/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(await r.text());
    const { id } = await r.json();
    // A share link holds the session as it was sent, so that is saved too.
    markSaved(body.session);
    const url = `${location.origin}${location.pathname}?s=${encodeURIComponent(id)}`;
    try { await navigator.clipboard.writeText(url); setStatus(`link copied: ${url}`); }
    catch { setStatus(`share link: ${url}`); prompt("share link", url); }
  } catch (err) {
    console.error(err);
    setStatus("share failed — see console", true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function loadShareFromUrl() {
  const qs = new URLSearchParams(location.search);
  const id = qs.get("s");
  if (!id) return;
  setStatus(`loading shared song ${id}…`);
  try {
    const r = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error(await r.text());
    const { session } = await r.json();
    if (!session) throw new Error("empty session");
    applySet(session);
    setStatus(`loaded shared song ${id}`);
    // Clear the query so subsequent reloads don't keep reapplying it.
    try { history.replaceState({}, "", location.origin + location.pathname); } catch {}
  } catch (err) {
    console.error(err);
    setStatus(`couldn't load share "${id}"`, true);
  }
}

export function onImportSet() {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = "application/json,.json";
  inp.style.display = "none";
  document.body.appendChild(inp);
  inp.addEventListener("change", async () => {
    const file = inp.files?.[0];
    if (!file) { inp.remove(); return; }
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      applySet(data);
      state.songName = null;
      setStatus(`imported ${file.name}`);
    } catch (err) {
      console.error(err);
      setStatus("import failed — see console", true);
    } finally {
      inp.remove();
    }
  });
  inp.click();
}

export async function onLoadSet() {
  const all = loadSetsMap();
  const names = Object.keys(all);
  if (!names.length) { setStatus("no saved sessions", true); return; }
  // Sort newest-first by _savedAt; sessions saved before timestamps existed
  // (no _savedAt) sink to the bottom, then alpha-sorted among themselves.
  names.sort((a, b) => {
    const ta = Date.parse(all[a]?._savedAt ?? "");
    const tb = Date.parse(all[b]?._savedAt ?? "");
    const va = Number.isFinite(ta) ? ta : -Infinity;
    const vb = Number.isFinite(tb) ? tb : -Infinity;
    if (vb !== va) return vb - va;
    return a.localeCompare(b);
  });
  const options = names.map(name => {
    const dt = formatSavedAt(all[name]?._savedAt);
    return { value: name, label: dt ? `${name} — ${dt}` : name };
  });
  const choice = await showSelectDialog({ title: "load session", options });
  if (!choice) return;
  if (choice.action === "delete") {
    delete all[choice.value];
    storeSetsMap(all);
    setStatus(`deleted "${choice.value}"`);
    return;
  }
  // Stamp the basis BEFORE applySet so a throw in apply can't leave us with
  // a loaded session that doesn't bump its version on the next save.
  state.currentSetName = choice.value;
  state.songName = null;
  applySet(all[choice.value]);
}

// ---- loading one track ---------------------------------------------------
//
// Lifted out of applySet's per-track loop so there is ONE reader of a
// serialized track. liveSet.js's merge loads a track that has just appeared
// through exactly this, and a track it has to rebuild (a new engine, a new
// sample) is removed and re-made through it too: a second, subtly-different
// hydrator beside this one is how the two would drift.

/**
 * A serialized track with its legacy sample engines folded onto the unified
 * sampler (upload / eleven / smp:*). Returns `td` itself when nothing moved,
 * and never mutates it.
 * @param {Object} td @returns {Object}
 */
export function migrateTrackData(td) {
  let ek = td.engineKey || "plaits:0";
  let src = td.sampleSource || null;
  let uploadAudio = td.uploadAudio || null;
  let uploadMime  = td.uploadAudioMime || null;
  if (ek === "upload") {
    ek = "sampler"; src = src || { kind: "upload", name: td.uploadFileName || "sample" };
  } else if (ek === "eleven") {
    ek = "sampler"; src = src || { kind: "upload", name: td.uploadFileName || "sample" };
    if (!uploadAudio && td.elevenAudio) { uploadAudio = td.elevenAudio; uploadMime = td.elevenAudioMime || uploadMime; }
  } else if (ek.startsWith("smp:")) {
    const id = ek.slice(4); ek = "sampler"; src = src || { kind: "bundled", id, name: id };
  }
  if (ek === td.engineKey && src === (td.sampleSource ?? null)
      && uploadAudio === (td.uploadAudio ?? null) && uploadMime === (td.uploadAudioMime ?? null)) return td;
  return { ...td, engineKey: ek, sampleSource: src, uploadAudio, uploadAudioMime: uploadMime };
}

/** What createTrack needs to make a shell for a serialized (migrated) track. */
export function trackShellFor(td) {
  return { name: td.name || "track", engineKey: td.engineKey || "plaits:0", length: td.length || 16 };
}

/** A wavetable from the session format, or null for the engine's default. */
function readWavetable(w) {
  return (w?.frames?.length || w?.scan || w?.unison != null) ? {
    frames: w.frames?.length ? w.frames.map(f => Array.from(f)) : [],
    scan: w.scan || undefined,
    unison: w.unison ?? undefined,
  } : null;
}

/** A wavetable in the session format, or null when the track has none of its own. */
function writeWavetable(w) {
  return (w?.frames?.length || w?.scan || w?.unison != null) ? {
    frames: (w.frames || []).map(f => Array.from(f, x => Math.round(x * 1e4) / 1e4)),
    scan: w.scan ? { ...w.scan } : undefined,
    unison: w.unison ?? undefined,
  } : null;
}

/**
 * Fetch the audio a track's sample names, async (the voice picks it up when
 * it lands): a saved upload is decoded from its base64, a granular library
 * texture is fetched by id. Bundled sampler sources need nothing: the
 * SamplerVoice fetches those by id when built.
 * @param {Track} t
 */
function loadTrackAudio(t) {
  if (t.uploadAudio) {
    (async () => {
      try {
        const bytes = Uint8Array.from(atob(t.uploadAudio), c => c.charCodeAt(0));
        await ensureAudio();
        const buffer = normalizeAudioBuffer(await state.audioCtx.decodeAudioData(bytes.buffer));
        t.uploadBuffer = buffer;
        if (t.voice?.type === "sampler" || t.voice?.type === "granular") { t.voice.setBuffer(buffer); applySampleSpeed(t); }
      } catch (e) { console.warn("upload buffer decode failed", e); }
    })();
  } else if (t.granularSample?.id) {
    (async () => {
      try {
        await ensureAudio();
        const buffer = await loadBuffer(state.audioCtx, `${GRANULAR_SAMPLE_BASE}/${t.granularSample.id}.wav`);
        t.uploadBuffer = buffer;
        if (t.voice?.type === "granular") t.voice.setBuffer(buffer);
      } catch (e) { console.warn("granular texture load failed", e); }
    })();
  }
}

/**
 * Fill a freshly created track from its serialized form: fields, sample
 * payloads, patterns, DOM, voice and rack. `td` must have been through
 * migrateTrackData. Cross-track references (`outIndex` / `compSourceIndex`)
 * are deliberately NOT resolved here — the track they name may not exist yet,
 * which is why both callers resolve them in a pass of their own afterwards.
 * @param {Track} t @param {Object} td
 */
export function loadTrackFromData(t, td) {
  migrateGranularParams(td.params);
  Object.assign(t.params, td.params || {});
  Object.assign(t.filter, td.filter || {});
  if (td.eq)   Object.assign(t.eq,   td.eq);
  if (td.comp) Object.assign(t.comp, td.comp);
  Object.assign(t.fxConfig, td.fxConfig || {});
  Object.assign(t.midi, td.midi || {});
  t.customConfig = td.customConfig || null;
  t.wavetable = readWavetable(td.wavetable);
  t.sampleSource = td.sampleSource || null;
  t.uploadAudio = td.uploadAudio || null;
  t.uploadAudioMime = td.uploadAudioMime || null;
  t.uploadFileName = td.uploadFileName || null;
  t.soundPromptText = td.soundPromptText || "";
  t.promptText = td.promptText || "";
  t.sampleDefaults = td.sampleDefaults
    ? { start: 0, end: 1, fadeIn: 0, fadeOut: 0, loopMode: "off", ...td.sampleDefaults }
    : { start: 0, end: 1, fadeIn: 0, fadeOut: 0, loopMode: "off" };
  t.slices = Array.isArray(td.slices) ? td.slices.slice() : [];
  t.sliceOn = !!td.sliceOn;
  t.sliceBase = td.sliceBase ?? 60;
  t.slicePlayMode = td.slicePlayMode === "toend" ? "toend" : "region";
  t.sliceSensitivity = td.sliceSensitivity ?? 0.5;
  t.granularSample = td.granularSample || null;
  loadTrackAudio(t);
  t.baseSound = td.baseSound ? JSON.parse(JSON.stringify(td.baseSound)) : null;
  t.muted  = !!td.muted;
  t.soloed = !!td.soloed;
  t.isDrumKit = typeof td.isDrumKit === "boolean"
    ? td.isDrumKit
    : guessIsDrumKit({ engineKey: t.engineKey, name: t.name });
  t.glide  = td.glide ?? 0;
  t.speed  = td.speed ?? 1;
  t.sampleSpeedMode = td.sampleSpeedMode ?? "native";
  t.pitchLock = td.pitchLock ?? true;
  t.density = Math.max(0, Math.min(1, td.density ?? 0.5));
  t.noteLength = Math.max(0, Math.min(1, td.noteLength ?? 0.5));
  t.euclid = td.euclid ? { ...td.euclid } : null;
  t._euclidMod = null;                // live overrides are never saved
  t.chance = cloneChance(td.chance);
  t.weave = null;                     // names another track: resolveWeave, once they all exist
  t.follow = normalizeFollow(td.follow);
  t._chanceMod = null;
  t._chancePlan = null;               // built on demand; nothing to carry in
  t.arrangement = normalizeBlocks(td.arrangement);   // none, or sorted and non-overlapping
  Object.assign(t.lfoConfig, td.lfoConfig || {});
  if (Array.isArray(td.patterns)) {
    const pad = (arr, fill, n) => { const out = (arr || []).slice(0, n); while (out.length < n) out.push(fill); return out; };
    for (let i = 0; i < Math.min(PATTERN_COUNT, td.patterns.length); i++) {
      const p = td.patterns[i];
      if (!p) continue;
      // Per-pattern length: prefer the saved pattern's own step array length;
      // falls back to t.length for older saves that didn't vary per pattern.
      const n = Math.max(1, Array.isArray(p.steps) ? p.steps.length : t.length);
      const automation = {};
      if (p.automation && typeof p.automation === "object") {
        for (const [k, lane] of Object.entries(p.automation)) {
          if (!AUTOMATION_TARGETS[baseModKey(k)] || !lane) continue;
          automation[k] = {
            enabled: !!lane.enabled,
            values: pad(Array.isArray(lane.values) ? lane.values : [], 0.5, n),
          };
        }
      }
      t.patterns[i] = {
        steps: pad(p.steps, 0, n),
        lengths: pad(p.lengths, 0, n),
        notes: pad(p.notes, null, n),
        velocities: pad(p.velocities, 0.5, n),
        chords: pad(p.chords, "", n),
        offsets:         pad(p.offsets,         0,      n),
        arps:            pad(p.arps,            false,  n),
        arpRates:        pad(p.arpRates,        0.25,   n),
        arpRanges:       pad(p.arpRanges,       1,      n),
        arpDirs:         pad(p.arpDirs,         "up",   n),
        strums:          pad(p.strums,          0,      n),
        complexities:    pad(p.complexities,    0,      n),
        ratchets:        pad(p.ratchets,        1,      n),
        probs:           pad(p.probs,           1,      n).map(normalizeProb),
        conds:           pad(p.conds,           "",     n).map(normalizeCond),
        words:           pad(p.words,           "",     n).map(normalizeStepWord),
        sampleStarts:    pad(p.sampleStarts,    0,      n),
        sampleEnds:      pad(p.sampleEnds,      1,      n),
        sampleFadeIns:   pad(p.sampleFadeIns,   0,      n),
        sampleFadeOuts:  pad(p.sampleFadeOuts,  0,      n),
        sampleLoopModes: pad(p.sampleLoopModes, "off",  n),
        extraNotes:      pad(p.extraNotes,      null,   n),
        extraLengths:    pad(p.extraLengths,    null,   n),
        automation,
        // p-lock (patternSound.js). Absent in every session saved before the
        // lock existed, and in every unlocked pattern.
        // `td.patternLock` is the short-lived per-TRACK form of this flag:
        // any pattern that got a snapshot under it was, in effect, locked.
        soundLocked: !!p.soundLocked || (!!td.patternLock && !!p.sound),
        sound: p.sound && typeof p.sound === "object" ? JSON.parse(JSON.stringify(p.sound)) : null,
      };
    }
  }
  aliasPattern(t, state.activePattern);
  if (t.el) {
    const q = s => t.el.querySelector(s);
    q(".sq-track__name").value = t.name;
    q(".sq-track__len").value = t.length;
    q(".sq-track__engine").value = t.engineKey;
    q(".sq-track__glide").value = t.glide;
    const spd = q(".sq-track__speed"); if (spd) spd.value = String(t.speed);
    syncTrackSoundUI(t);
    refreshPatternLockUI(t);
    refreshMuteSoloUI(t);
    paintDiceDensity(t);
    // After the fields are filled, not from renderTrack: the track's DOM is
    // built by createTrack before any of this is set, so live mode would
    // load without its read-only grid.
    renderEuclidPanel(t);
    refreshEuclidUI(t);
    renderChancePanel(t);
    refreshChanceUI(t);
    refreshFxPanelUI(t);
    renderModPanel(t, t._modPanelEl || t.el.querySelector(".sq-track__mod-panel"));
    const eqPanel = t._eqPanelEl || t.el.querySelector(".sq-track__eq-panel");
    if (eqPanel) {
      for (const key of EQ_KEYS) {
        const el = eqPanel.querySelector(`.p-eq-${key}`);
        if (el) el.value = eqValue(t.eq, key);
      }
    }
    const compPanel = t._compPanelEl || t.el.querySelector(".sq-track__comp-panel");
    if (compPanel) {
      compPanel.querySelector(".comp-enabled").checked = !!t.comp.enabled;
      compPanel.querySelector(".comp-threshold").value = t.comp.threshold;
      compPanel.querySelector(".comp-ratio").value     = t.comp.ratio;
      compPanel.querySelector(".comp-attack").value    = t.comp.attack;
      compPanel.querySelector(".comp-release").value   = t.comp.release;
      compPanel.querySelector(".comp-knee").value      = t.comp.knee;
    }
  }
  if (state.ready) {
    disposeLFOs(t);
    const oldVoice = t.voice;   // let go below, once the new one is connected (routeVoiceToRack says why)
    ensureFxRack(t);
    t.fxRack?.applyConfig();
    t.voice = buildVoiceForEngine(state.audioCtx, t.engineKey, t.params, t);
    if (t.voice.type === "midi") {
      t.voice.setChannel(t.midi.channel);
      const out = state.midi?.outputs.get(t.midi.outputId);
      if (out) t.voice.setOutput(out);
    }
    if (t.voice.setGlide) t.voice.setGlide(t.glide);
    routeVoiceToRack(t);
    oldVoice?.dispose();
    // The filter node, like the eq's bands just below, was built by createTrack's
    // own eager ensureAudio pass (or a previous engine's routeVoiceToRack) before
    // this track's real filter settings landed on `t.filter` — ensureFilter only
    // sets a node's fields at CONSTRUCTION, so a node built early keeps its
    // defaults forever unless pushed onto it explicitly, same as the eq bands.
    if (t.filterNode) {
      setFilter(t, "type",   t.filter.type);
      setFilter(t, "cutoff", t.filter.cutoff);
      setFilter(t, "reson",  t.filter.reson);
    }
    if (t.eqNode) {
      for (const key of EQ_KEYS) t.eqNode.setBand(key, eqValue(t.eq, key));
    }
    applyCompressorConfig(t);
    syncAllLFOs(t);
  }
  // A LOCKED pattern's own sound, which is the only one a load may recall: the
  // track-level fields above are the unlocked sound already, and re-applying
  // `baseSound` over them could only undo what the blob said
  // (`recallLoadedPatternSound`, patternSound.js, says why at length). Runs
  // here rather than with the pattern data because it needs the voice and the
  // rack to exist.
  if (recallLoadedPatternSound(t, state.activePattern)) refreshPatternSoundUI(t);
  updatePlaitsControlsVisibility(t);
  renderStepGrid(t);
}

/**
 * Rebuild the entire app from a serialized session: tracks, voices,
 * patterns, and transport state.
 * @param {Object} s  A snapshot from serializeSet.
 */
export function applySet(s) {
  if (!s) return;
  // Before anything is torn down, not after: everything below this point is
  // destructive, so a blob that throws partway would take the current session
  // with it.
  const check = validateSet(s);
  for (const w of check.warnings) console.warn(`[seqbaby] session: ${w}`);
  if (!check.ok)
    throw new Error(`Not a readable seqbaby session: ${check.errors.join("; ")}`);
  // Songs written before the emulators were renamed still spell them after the
  // hardware — undo that here so nothing below has to know either spelling.
  migrateLegacyNames(s);
  if (state.playing) {
    Tone.getTransport().stop();
    if (state.repeatId !== null) { try { Tone.getTransport().clear(state.repeatId); } catch {} state.repeatId = null; }
    silenceAllVoices();
    state.playing = false;
    const btn = document.getElementById("play");
    btn.textContent = "play";
    btn.classList.remove("is-playing");
    state.tick = 0;
  }
  state.arrRecord = false;                        // a recording into the song being replaced: dropped with it
  state.arrRecStart = null;
  state.arrBar = 0;
  // The old tracks going and the new ones arriving, with the refreshes that
  // walk every track held until they are all here (batch.js): each one ran
  // per track removed and per track made.
  const made = [];
  batch(() => {
  // the master fx bus is the desk's, not the song's (mix.js): it stays
  for (const t of [...state.tracks]) if (!t._masterBus) removeTrack(t);
  if (Number.isFinite(s.bpm))   document.getElementById("bpm").value = s.bpm;
  if (Number.isFinite(s.swing)) document.getElementById("swing").value = s.swing;
  if (s.scale) { Object.assign(state.scale, s.scale); syncScaleUI(); refreshChanceScale(); }
  state._conductHeld = null;
  setConductor(s.conductor);
  state.activePattern = Math.max(0, Math.min(PATTERN_COUNT - 1, s.activePattern ?? 0));
  // Hoist pattern meters: prefer the new global array; otherwise salvage the
  // first track's per-pattern meter from legacy saves.
  const legacyMeters = Array.isArray(s.tracks?.[0]?.patterns)
    ? s.tracks[0].patterns.map(p => p?.meter && parseMeter(`${p.meter.num}/${p.meter.den}`)).map(m => m || { num: 4, den: 4 })
    : [];
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const src = (s.patternMeters && s.patternMeters[i]) || legacyMeters[i];
    const parsed = src ? parseMeter(`${src.num}/${src.den}`) : null;
    state.patternMeters[i] = parsed || { num: 4, den: 4 };
  }
  // Derive customization: any slot whose meter differs from pattern 1's is treated
  // as user-customized (so later edits to #1 don't clobber it).
  {
    const m0 = state.patternMeters[0];
    for (let i = 0; i < PATTERN_COUNT; i++) {
      const mi = state.patternMeters[i];
      state.patternMeterCustomized[i] = i !== 0 && (mi.num !== m0.num || mi.den !== m0.den);
    }
  }
  // Chain-mode bar counts. Written unconditionally (not only when the set
  // carries them) so loading a song can't leave the previous one's repeats
  // behind; a set saved before these were serialized loads as all-1s, which is
  // what it played with.
  for (let i = 0; i < PATTERN_COUNT; i++) {
    const r = Math.round(Number(s.patternRepeats?.[i]));
    state.patternRepeats[i] = Number.isFinite(r) ? Math.max(1, Math.min(16, r)) : 1;
  }
  setPatternMode(s.patternMode);                 // repeat for anything it does not know
  state.patternSwitchMode = s.patternSwitchMode === "finish" ? "finish" : "immediate";
  const switchBtn = document.getElementById("pattern-switch");
  if (switchBtn) {
    switchBtn.innerHTML = state.patternSwitchMode === "finish" ? ICON_FINISH : ICON_NOW;
    switchBtn.setAttribute("aria-pressed", String(state.patternSwitchMode === "finish"));
  }
  // The tracks in the order the file lists them — which is what every stored
  // cross-track INDEX (outIndex / compSourceIndex / the macro pads) counts
  // along. `state.tracks` is not that order once the buses are moved to the
  // bottom, so the resolution passes below walk this instead.
  for (const td0 of s.tracks || []) {
    const td = migrateTrackData(td0);
    const t = createTrack(trackShellFor(td));
    made.push(t);
    loadTrackFromData(t, td);
  }
  });
  // Cross-track references resolve now that every track exists — both are
  // stored as indices (see serializeSet), and the track pointed at has to be
  // real before anything can point at it.
  (s.tracks || []).forEach((td, i) => {
    const t = made[i];
    if (!t) return;
    const j = Number.isInteger(td.outIndex) ? td.outIndex : -1;
    const bus = j >= 0 ? made[j] : null;
    t.out = bus && bus !== t && bus.engineKey === "bus" ? String(bus.id) : "master";
    t.sends = resolveSends(td.sends, made, t);
    // Sidechain source. A session saved before compSourceIndex existed carries
    // only the id it had when it was written, and nothing in the file maps that
    // to a track — so those fall back to self rather than guess at a track and
    // duck the wrong one. (Before this they kept the dead id and silently
    // self-compressed instead, which at least the panel now agrees with.)
    const k = Number.isInteger(td.compSourceIndex) ? td.compSourceIndex : -1;
    const src = k >= 0 ? made[k] : null;
    t.comp.source = src && src !== t ? String(src.id) : "self";
    resolveVocoderRefs(t, td, made);
    if (resolveWeave(t, td, made)) refreshWeaveUI(t);
    // ...and the same for each p-lock sound's own, which a locked pattern
    // would otherwise recall as an id from the session that wrote it.
    resolveSoundSources(t, made, true);
  });
  // A chain can still describe a loop — a hand-edited song, or a bus that was
  // re-engined between the save and now. Drop any send that does.
  for (const t of state.tracks) {
    if (t.out !== "master" && wouldFeedback(t, t.out)) t.out = "master";
  }
  dropFeedbackSends();
  refreshOutputSelects();
  if (state.ready) {
    refreshAllTrackOutputs();
    for (const t of state.tracks) applyBusMute(t);
    refreshNoiseBeds();
  }
  // Re-populate comp-source dropdowns now that every track exists, so cross-
  // track sidechain selections from the saved set resolve to a real option.
  refreshCompSourceDropdowns();
  refreshConductorUI();
  if (state.ready) for (const t of state.tracks) applyCompressorConfig(t);
  // MIDI access is lazy (only requested when a track uses a MIDI engine); a
  // loaded set may introduce the first MIDI track after audio init already ran.
  requestMidiIfNeeded();
  // After the tracks exist, so the stored indices resolve to real tracks — in
  // the order the file wrote them, not the order they now sit in.
  applyMacroPads(s.macroPads, made);
  applyMuteScenes(s.muteScenes, made);
  setMaster(s.master);
  // Every cross-track reference is an id by now, so the list can be reordered:
  // fx buses to the bottom, once, rather than under the loop above.
  placeBusesLast();
  // A song always opens on pattern 1. Loaded on the pattern it was saved on
  // first (the blob's track-level sound is that pattern's), then switched,
  // so a locked pattern's sound goes back to its store and pattern 1's comes.
  if (state.activePattern !== 0) switchPattern(0);
  renderPatternGrid();
  syncRepeatsUI();
  syncMeterUI();
  setStatus("set loaded");
  // A whole session has just replaced the one that was open. Announced rather
  // than called, so the undo stack (history.js) can treat that as the single
  // step it is without this module having to know it exists — the same
  // arrangement as `seqbaby:newset` below, and for the same reason.
  // Counted as well, for a listener that mounts late: the studio's byline
  // (app/SongByline.tsx) streams in behind <Suspense> and may arrive after the
  // linked song already has, so "the first event I hear" cannot tell it which
  // session was the link's.
  window.__seqbabySetsApplied = (window.__seqbabySetsApplied || 0) + 1;
  try { window.dispatchEvent(new CustomEvent("seqbaby:setapplied")); } catch {}
  // Handed back so a caller can surface a warning (chiefly "saved by a newer
  // version"). Existing callers ignore it, which is why this stays a return
  // rather than a status message that their own would immediately overwrite.
  return { version: check.version, warnings: check.warnings };
}

// ---- a new session -----------------------------------------------------

// The five tracks a first-time visitor gets. Exported because two places have to
// agree on what "blank" means: main.js builds them at boot, and newSet() below
// rebuilds them when you ask for a new song.
export const STARTER_TRACKS = [
  { name: "kick",   engineKey: "dm:siege" },
  { name: "snare",  engineKey: "dm:lancet" },
  // The halo on its pedal hat: choked, so a one-step hit is a closed hat and
  // a tied step opens it.
  { name: "hat",    engineKey: "dm:halo", params: haloTone("pedal hat") },
  { name: "bass",   engineKey: "dm:silverbox" },
  { name: "lead",   engineKey: "plaits:0" },
];

/** Is there anything written in this session? */
export function sessionHasNotes() {
  return state.tracks.some(t => (t.patterns || []).some(p => p?.steps?.some(Boolean)));
}

/**
 * Would replacing or leaving this session lose work? It has changed since it
 * was last saved, shared, exported or opened (history.js measures that against
 * the stack, so an edit undone back counts as none), and there is something
 * written in it. A session with no notes has nothing worth a prompt: pressing
 * `new` on a freshly loaded page, or leaving one, should not ask.
 */
export function hasUnsavedWork() {
  return sessionHasNotes() && hasUnsavedChanges();
}

/**
 * Ask before something throws the session away, when there is work to lose.
 * Resolves true when it may go ahead: nothing unsaved, or the person said so.
 * The shell asks through this too (`window.seqbaby.confirmDiscard`), before it
 * opens another song or version over this one.
 * @param {{title?: string, body?: string, confirmLabel?: string}} [opts]
 */
export async function confirmDiscard(opts = {}) {
  if (!hasUnsavedWork()) return true;
  return showConfirmDialog({
    title: opts.title || "discard unsaved changes?",
    body: opts.body || "This song has changes that are not saved or shared yet.",
    confirmLabel: opts.confirmLabel || "discard",
  });
}

// Set once a leave has been confirmed in our own dialog, so the browser's
// `beforeunload` prompt does not ask the same question a second time.
let leaveConfirmed = false;

/**
 * The browser's own prompt, for every way of leaving the page this app does
 * not see coming: reload, closing the tab, the back button, a typed address,
 * an account-bar link. Browsers show their own wording; all a page can do is
 * ask for it. Never in the homepage's hidden player (`?embed`), which nobody
 * edits and whose frame goes away with the page around it.
 */
export function installLeaveGuard() {
  if (new URLSearchParams(location.search).has("embed")) return;
  window.addEventListener("beforeunload", (e) => {
    if (leaveConfirmed || !hasUnsavedWork()) return;
    e.preventDefault();
    e.returnValue = "";              // older Chrome / Safari want it set
  });
}

/**
 * Blank the session — back to the starter tracks with nothing written on them.
 *
 * Routed through applySet rather than tearing down on its own, deliberately:
 * applySet writes every global a song can touch (bpm, swing, scale, the pattern
 * meters / repeats, chain mode, the macro pads) whether the blob carries them or
 * not, so what comes out really is blank, and a field a song learns to store
 * later cannot be left behind here. The three the blob spells out are the ones
 * applySet writes only when they are present.
 */
export function newSet() {
  applySet({
    _version: SET_VERSION,
    bpm: 110,
    swing: 0,
    scale: { active: false, root: 0, mode: "minor" },
    tracks: STARTER_TRACKS.map(t => ({ ...t })),
  });
  state.currentSetName = null;
  state.songName = null;
  setStatus("new song");
  // The React shell keeps its own answer to "which cloud song is open", and
  // after this nothing is. Announced from here rather than left to each caller
  // so every route into a reset lands the shell in the same place.
  try { window.dispatchEvent(new CustomEvent("seqbaby:newset")); } catch {}
}

/**
 * Leave the studio for another page (the logo goes to the homepage). The
 * session lives in this tab and nowhere else until it is saved or shared, so
 * a plain navigation would drop it without a word; asked the way `new` asks.
 * @param {string} href
 */
export async function onLeaveStudio(href) {
  if (!await confirmDiscard({
    title: "leave the studio?",
    body: "This song has changes that are not saved or shared yet. They are gone once you leave the page.",
    confirmLabel: "leave",
  })) return;
  leaveConfirmed = true;
  location.href = href;
}

/**
 * The UI flow around newSet: this throws away everything in the session, so it
 * is confirmed before it goes. Undo (history.js) can bring it back, but only
 * within this page — a reload, or a hundred edits later, and it is gone — which
 * is not a thing to make somebody find out by trying. A session with nothing
 * unsaved in it skips the prompt (`hasUnsavedWork`): pressing `new` on a song
 * just opened or just saved should not ask.
 */
export async function onNewSet() {
  if (!await confirmDiscard({
    title: "start a new song?",
    body: "This song has changes that are not saved or shared yet. The session goes back to empty tracks; undo can bring it back until you leave the page.",
    confirmLabel: "new song",
  })) return;
  newSet();
}

// ---- track patches -----------------------------------------------------
// A "patch" is a track's whole SOUND (engine + params + filter/eq/comp/fx/lfo +
// any embedded audio), independent of its pattern/steps and track-level state
// (name, mute/solo/lock, length). Serialize captures it; apply installs it onto
// any existing track, reusing the same voice/UI rebuild path as session load.

// What a patch holds is the saver's choice (`has`, the save dialog's two
// boxes), and there are three kinds:
//
//   sound            the sound above, plus the automation lanes of the pattern
//                    the track is on (`automation`): a lane is part of how a
//                    sound moves, as its LFOs are. The default.
//   pattern          the notes of the pattern the track is on (`pattern`: every
//                    per-step array, no lanes, no p-lock) and no sound at all.
//                    Loaded onto a track, it keeps that track's sound.
//   sound + pattern  both, of the pattern the track is on: its sound and its
//                    notes with their lanes. Loaded onto a track, that
//                    track's sound and current pattern become these. The
//                    track's other patterns are not in it.
//
// A patch saved before the boxes existed has no `has` and is a sound.
// What is never in one: where the track goes (out, sends, sidechain source,
// mute / solo, its arrangement blocks), which belong to a song.

/** What a patch carries. @param {any} patch @returns {{sound: boolean, pattern: boolean}} */
export function patchHas(patch) {
  const h = patch?.has;
  if (!h || typeof h !== "object") return { sound: true, pattern: false };
  const sound = h.sound !== false, pattern = !!h.pattern;
  return sound || pattern ? { sound, pattern } : { sound: true, pattern: false };
}

const laneCopy = (automation) => Object.fromEntries(
  Object.entries(automation || {})
    .filter(([k, lane]) => lane && AUTOMATION_TARGETS[baseModKey(k)])
    .map(([k, lane]) => [k, { enabled: !!lane.enabled, values: (lane.values || []).slice() }]));

/**
 * @param {Track} t
 * @param {{sound?: boolean, pattern?: boolean}} [what] the save dialog's boxes
 */
export function serializeTrackPatch(t, what = {}) {
  const has = patchHas({ has: { sound: what.sound !== false, pattern: !!what.pattern } });
  const engineKey = t.engineKey.startsWith("saved:") ? "custom" : t.engineKey;
  const slot = trackSlot(t);
  if (!has.sound) {
    // The notes alone. The engine and the kit flag ride along only to say
    // what the part was written for (the bay's list, a card's picture).
    const p = serializeTrack(t).patterns[slot];
    return {
      _kind: "track-patch", engineKey, isDrumKit: !!t.isDrumKit, has,
      pattern: { ...p, automation: {}, soundLocked: false, sound: null },
    };
  }
  const out = { ...serializeTrackSound(t), has };
  if (!has.pattern) {
    out.automation = laneCopy(t.patterns[slot]?.automation);
    return out;
  }
  // Both: the pattern too, lanes and all (they are in `pattern.automation`).
  const p = serializeTrack(t).patterns[slot];
  out.pattern = { ...p, automation: laneCopy(p.automation), soundLocked: false, sound: null };
  return out;
}

/** A track's sound as a patch stores it. @param {Track} t */
function serializeTrackSound(t) {
  return {
    _kind: "track-patch",
    // A saved custom-Tone patch is stored as engineKey "custom" + customConfig.
    engineKey: t.engineKey.startsWith("saved:") ? "custom" : t.engineKey,
    params: stampGranularParams({ ...t.params }),
    filter: { ...t.filter },
    eq: { ...t.eq },
    comp: { ...t.comp },
    fxConfig: JSON.parse(JSON.stringify(t.fxConfig)),
    lfoConfig: JSON.parse(JSON.stringify(t.lfoConfig)),
    customConfig: t.customConfig ? JSON.parse(JSON.stringify(t.customConfig)) : null,
    // A wavetable's frames and a granular texture are the sound on those two
    // engines, as a sample is on the sampler.
    wavetable: writeWavetable(t.wavetable),
    granularSample: t.granularSample ? { ...t.granularSample } : null,
    sampleSource: t.sampleSource ? { ...t.sampleSource } : null,
    slices: Array.isArray(t.slices) ? t.slices.slice() : [],
    sliceOn: !!t.sliceOn,
    sliceBase: t.sliceBase ?? 60,
    slicePlayMode: t.slicePlayMode === "toend" ? "toend" : "region",
    sliceSensitivity: t.sliceSensitivity ?? 0.5,
    uploadAudio: t.uploadAudio || null,
    uploadAudioMime: t.uploadAudioMime || null,
    uploadFileName: t.uploadFileName || null,
    soundPromptText: t.soundPromptText || "",
    sampleDefaults: t.sampleDefaults ? { ...t.sampleDefaults } : undefined,
    isDrumKit: !!t.isDrumKit,
    glide: t.glide ?? 0,
    speed: t.speed ?? 1,
    sampleSpeedMode: t.sampleSpeedMode ?? "native",
    pitchLock: t.pitchLock ?? true,
  };
}

/**
 * A patch's pattern, onto the pattern `t` is on: the paste routine's rules
 * (track.js), so the p-lock stays the track's and a lane its engine cannot
 * play is dropped. `lanes` false leaves the lanes out (a pattern-only patch
 * is the notes).
 */
function applyPatchPattern(t, patch, lanes = false) {
  if (!patch.pattern || t.engineKey === "bus") return;
  const p = clonePattern(patch.pattern);
  p.probs = p.probs.map(normalizeProb);
  p.conds = p.conds.map(normalizeCond);
  p.words = (p.words ?? new Array(p.steps.length).fill("")).map(normalizeStepWord);
  p.automation = lanes ? laneCopy(p.automation) : {};
  writePatternOnto(t, trackSlot(t), p);
}

/** A sound patch's lanes, onto the pattern `t` is on, tiled to its length. */
function applyPatchLanes(t, automation) {
  const p = t.patterns[trackSlot(t)];
  if (!p) return;
  const n = p.steps.length;
  const next = {};
  for (const [k, lane] of Object.entries(laneCopy(automation))) {
    if (!canAutomate(t, k) || !lane.values.length) continue;
    next[k] = { enabled: lane.enabled, values: Array.from({ length: n }, (_, i) => lane.values[i % lane.values.length]) };
  }
  // The patch's lanes are the sound's: the ones the old sound had go with it.
  p.automation = next;
  aliasPattern(t, trackSlot(t));
}

/** @param {Track} t @param {any} patch */
export function applyTrackPatch(t, patch) {
  if (!patch) return;
  migrateTrackNames(patch);   // patches saved before the emulators were renamed
  const has = patchHas(patch);
  if (!has.sound) { applyPatchPattern(t, patch); return; }
  // Migrate legacy sample engines in saved patches onto the unified sampler.
  if (patch.engineKey) {
    let ek = patch.engineKey;
    if (ek === "upload" || ek === "eleven") { patch.sampleSource = patch.sampleSource || { kind: "upload", name: patch.uploadFileName || "sample" }; ek = "sampler"; }
    else if (ek.startsWith("smp:")) { patch.sampleSource = patch.sampleSource || { kind: "bundled", id: ek.slice(4), name: ek.slice(4) }; ek = "sampler"; }
    if (ek === "sampler" && !patch.uploadAudio && patch.elevenAudio) { patch.uploadAudio = patch.elevenAudio; patch.uploadAudioMime = patch.elevenAudioMime || patch.uploadAudioMime; }
    t.engineKey = ek;
  }
  if (patch.params)   { migrateGranularParams(patch.params); Object.assign(t.params, patch.params); }
  if (patch.filter)   Object.assign(t.filter, patch.filter);
  if (patch.eq) {
    // A patch from before the drawn eq says nothing about frequency or Q, and
    // means the defaults, not whatever the last sound left there.
    for (const k of EQ_SHAPE_KEYS) delete t.eq[k];
    Object.assign(t.eq, patch.eq);
  }
  if (patch.comp)     Object.assign(t.comp, patch.comp);
  if (patch.fxConfig) {
    // A patch's chain is the patch's: the order and the extra copies of the
    // sound it replaces go with it.
    delete t.fxConfig.order;
    for (const id of fxInstanceIds(t.fxConfig)) delete t.fxConfig[id];
    Object.assign(t.fxConfig, patch.fxConfig);
  }
  if (patch.lfoConfig) {
    // The patch replaces the whole mod matrix, but layer it over the defaults so
    // keys added since the patch was saved still exist — syncAllLFOs walks every
    // current LFO_KEY and would trip over a missing entry.
    for (const k of Object.keys(t.lfoConfig)) delete t.lfoConfig[k];
    Object.assign(t.lfoConfig, defaultLFOConfig(), patch.lfoConfig);
  }
  t.customConfig     = patch.customConfig || null;
  t.wavetable        = readWavetable(patch.wavetable);
  t.granularSample   = patch.granularSample || null;
  t.sampleSource     = patch.sampleSource || null;
  t.uploadAudio      = patch.uploadAudio || null;
  t.uploadAudioMime  = patch.uploadAudioMime || null;
  t.uploadFileName   = patch.uploadFileName || null;
  t.soundPromptText  = patch.soundPromptText || "";
  if (patch.sampleDefaults) {
    t.sampleDefaults = { start: 0, end: 1, fadeIn: 0, fadeOut: 0, loopMode: "off", ...patch.sampleDefaults };
  }
  t.slices = Array.isArray(patch.slices) ? patch.slices.slice() : [];
  t.sliceOn = !!patch.sliceOn;
  t.sliceBase = patch.sliceBase ?? 60;
  t.slicePlayMode = patch.slicePlayMode === "toend" ? "toend" : "region";
  t.sliceSensitivity = patch.sliceSensitivity ?? 0.5;
  t.isDrumKit        = !!patch.isDrumKit;
  t.glide            = patch.glide ?? 0;
  t.speed            = patch.speed ?? 1;
  t.sampleSpeedMode  = patch.sampleSpeedMode ?? "native";
  t.pitchLock        = patch.pitchLock ?? true;

  // The patch's sample, decoded or fetched (async; the voice picks it up).
  t.uploadBuffer = null;
  loadTrackAudio(t);

  if (t.el) {
    const q = s => t.el.querySelector(s);
    q(".sq-track__engine").value = t.engineKey;
    const spd = q(".sq-track__speed"); if (spd) spd.value = String(t.speed);
    syncTrackSoundUI(t);
    refreshFxPanelUI(t);
    renderModPanel(t, t._modPanelEl || q(".sq-track__mod-panel"));
  }

  if (state.ready) {
    disposeLFOs(t);
    const oldVoice = t.voice;   // let go below, once the new one is connected (routeVoiceToRack says why)
    ensureFxRack(t);
    t.fxRack?.applyConfig();
    t.voice = buildVoiceForEngine(state.audioCtx, t.engineKey, t.params, t);
    if (t.voice.type === "midi") {
      t.voice.setChannel(t.midi.channel);
      const out = state.midi?.outputs.get(t.midi.outputId);
      if (out) t.voice.setOutput(out);
    }
    if (t.voice.setGlide) t.voice.setGlide(t.glide);
    routeVoiceToRack(t);
    oldVoice?.dispose();
    // The filter node, like the eq's bands just below, was built by createTrack's
    // own eager ensureAudio pass (or a previous engine's routeVoiceToRack) before
    // this track's real filter settings landed on `t.filter` — ensureFilter only
    // sets a node's fields at CONSTRUCTION, so a node built early keeps its
    // defaults forever unless pushed onto it explicitly, same as the eq bands.
    if (t.filterNode) {
      setFilter(t, "type",   t.filter.type);
      setFilter(t, "cutoff", t.filter.cutoff);
      setFilter(t, "reson",  t.filter.reson);
    }
    if (t.eqNode) {
      for (const key of EQ_KEYS) t.eqNode.setBand(key, eqValue(t.eq, key));
    }
    applyCompressorConfig(t);
    syncAllLFOs(t);
  }
  requestMidiIfNeeded();
  // A patch can carry an engine, so this track may have just become — or
  // stopped being — a bus, and its voice was rebuilt either way. Which also
  // decides where in the list it belongs: buses at the bottom.
  refreshOutputSelects();
  placeBusesLast();
  if (state.ready) {
    refreshAllTrackOutputs();
    applyBusMute(t);
  }
  // A patch is a portable SOUND, but `comp.source` in one is a track id, which
  // means nothing in another session (or after this one has reloaded). Applying
  // one within the session it was saved in still resolves; anything else falls
  // back to self here rather than silently self-compressing while the panel
  // says otherwise.
  refreshCompSourceDropdowns();
  if (state.ready) applyCompressorConfig(t);
  // What came with the sound: a pattern, or the lanes of one. After the
  // engine is in place, since a lane is kept only if it can play.
  if (has.pattern && patch.pattern) applyPatchPattern(t, patch, true);
  else if (patch.automation) applyPatchLanes(t, patch.automation);
  updatePlaitsControlsVisibility(t);
  renderStepGrid(t);
  refreshAutIfOpen(t);
  refreshParamIndicators(t);
  t._refreshSaveEnabled?.();
}

