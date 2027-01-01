import { installAppApi } from "./appApi.js";
import { buildBeatIndicator, paintBeatIndicator } from "./beat.js";
import { bounceAudio, bounceOnServer, showBounceDialog } from "./bounce.js";
import { loadBuffer, normalizeAudioBuffer } from "./buffers.js";
import { ACOUSTIC_KITS, BUNDLED_SAMPLES, GRANULAR_SAMPLES, GRANULAR_SAMPLE_BASE, GRANULAR_SAMPLE_CREDIT, SAMPLE_KIT_LABELS, bundledSampleUrl, rebuildEngineCatalog } from "./catalog.js";
import { PATTERN_COUNT } from "./constants.js";
import { isMobileDevice, setStatus } from "./dom.js";
import { initHistory } from "./history.js";
import { HELP_TIPS, ICON_BOUNCE, ICON_CAPTURE, ICON_FINISH, ICON_KEYBOARD, ICON_METRONOME, ICON_NOW, ICON_MACRO, ICON_REC, ICON_SESSION } from "./icons.js";
import { upgradeKnobs } from "./knob.js";
import { startModMotion } from "./modMotion.js";
import { openMacroPads } from "./macro.js";
import { installCodePanel } from "./codePanel.js";
import { installViews } from "./views.js";
import { installClipView } from "./clipView.js";
import { installClipPad } from "./clipPad.js";
import { installArrangeView } from "./arrangeView.js";
import { installPianoView } from "./pianoView.js";
import { installMixView } from "./mixView.js";
import { installMix } from "./mix.js";
import { installAutomix } from "./automix.js";
import { announceClips } from "./clips.js";
import { applySampleSpeed, attachBpmDrag, lfoRateLabel, retuneSyncedLFOs } from "./lfo.js";
import { captureSequence, initComputerKeyboard, isDesktopKeyboard, resetKbdKeys, setKbdRecord } from "./keyboard.js";
import { initVim } from "./vim.js";
import { initPerform } from "./perform.js";
import { initMasterUI } from "./master.js";
import { initCue } from "./cue.js";
import { initTrackSwitch } from "./trackSwitch.js";
import { initTrackBar } from "./trackBar.js";
import { initFm1 } from "./fm1.js";
import { installKnobRecord } from "./knobRecord.js";
import { installSetRecorder } from "./setRecorder.js";
import { activeMeter, redetectDrumKit, stepsPerBarForMeter } from "./meter.js";
import { meterTick } from "./meters.js";
import { startTrackSleep } from "./trackSleep.js";
import { busesFedBy } from "./signal.js";
import { setEngineKey } from "./params.js";
import { installParamContextMenu } from "./paramMenu.js";
import { copyPattern, openPatternMenu, renderPatternGrid, setPatternMeter, setPatternMode, syncPatternModeUI } from "./patternBar.js";
import { attachLevelDrag, setActiveTrack } from "./render.js";
import { initConductor } from "./conductorUI.js";
import { initScaleUI, openChordMenu, syncChordUI } from "./scaleUI.js";
import { inJam, jamTogglePlay } from "./jam.js";
import { installLeaveGuard, loadShareFromUrl, onExportSet, onImportSet, onLeaveStudio, onLoadSet, onSaveSet, onShareSet, STARTER_TRACKS } from "./session.js";
import { makeOfflineContext, offlineSpec } from "./offline.js";
import { state, switchPattern } from "./state.js";
import { renderStepGrid } from "./stepGrid.js";
import { createTrack } from "./track.js";
import { ensureAudio, loadWorklet, togglePlay } from "./transport.js";

/**
 * Arm or disarm record, as the record button does. The button is disabled on
 * a phone (no computer keyboard to record), so the FM-1's REC calls this
 * rather than clicking it: its keys and knobs record there too.
 */
export function toggleRecord() {
  if (!state.kbdRecord) {
    if (state.activeTrackId == null && state.tracks[0]) setActiveTrack(state.tracks[0]);
    setKbdRecord(true);
    setStatus("recording: keyboard notes land on the active track's current step, and a knob turned while it plays writes its automation lane. click a track to target it.");
    if (!state.playing) togglePlay();   // roll the transport so notes get captured
  } else {
    setKbdRecord(false);
    setStatus("recording off");
  }
}

export function showAudioGateDialog() {
  if (!state.audioCtx) return;
  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  if (!isTouch) return;
  // The mobile app (mobile/, user agent tagged SeqbabyApp) runs the studio in
  // a WebView that lets audio start without a gesture, so there is nothing
  // for a tap to unlock. Try without one first and show the gate only if the
  // context would not come up — the permanent first-gesture listeners still
  // cover that case either way.
  if (/SeqbabyApp\//.test(navigator.userAgent)) {
    unlockWithoutGesture().then((ok) => { if (!ok) openAudioGate(); });
    return;
  }
  openAudioGate();
}

async function unlockWithoutGesture() {
  const ctx = state.audioCtx;
  try {
    primeAudioForIOS();
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
    if (ctx.state !== "running") return false;
    await ensureAudio();
    setStatus("audio ready");
    return true;
  } catch {
    return false;
  }
}

function openAudioGate() {
  const overlay = document.createElement("div");
  overlay.className = "sq-modal-overlay sq-audio__gate-overlay";
  const modal = document.createElement("div");
  modal.className = "sq-modal sq-audio__gate-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.innerHTML = `
    <div class="sq-audio__gate-title">tap to enable audio</div>
    <div class="sq-audio__gate-note"><strong>designed for larger screens.</strong> the clip launcher, the arrangement, the mix decks and live code are desktop only.</div>
    <div class="sq-audio__gate-hint" aria-live="polite"></div>
    <button class="sq-audio__gate-btn" type="button">enable audio</button>
  `;
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  const hintEl = modal.querySelector(".sq-audio__gate-hint");
  let tipIdx = Math.floor(Math.random() * HELP_TIPS.length);
  hintEl.textContent = HELP_TIPS[tipIdx];
  const tipTimer = setInterval(() => {
    tipIdx = (tipIdx + 1) % HELP_TIPS.length;
    hintEl.style.opacity = "0";
    setTimeout(() => {
      hintEl.textContent = HELP_TIPS[tipIdx];
      hintEl.style.opacity = "";
    }, 180);
  }, 3200);
  const btn = modal.querySelector(".sq-audio__gate-btn");
  // The tap does the part that needs the gesture (the context's resume, the
  // silent element's play: primeAudioForIOS, all synchronous) and the dialog
  // goes at once. Building the voices and racks is main-thread work that
  // needs no gesture, and waiting on it here left the dialog sitting on
  // "unlocking…" for as long as that took. It runs a frame later, once the
  // dialog's going has been painted; a play press meanwhile joins the same
  // build (ensureAudio is single-flight), and one that fails says so on the
  // status line and is tried again by the next press.
  btn.addEventListener("click", () => {
    primeAudioForIOS();
    clearInterval(tipTimer);
    overlay.remove();
    setStatus("starting audio…");
    const build = () => {
      ensureAudio().then(
        () => setStatus(`audio ready (ctx: ${state.audioCtx?.state || "?"})`),
        (err) => setStatus(`audio failed to start: ${err?.message || err}. press play to try again`, true),
      );
    };
    // a frame for the paint, then a task; the timer alone if frames are not running
    let ran = false;
    const once = () => { if (!ran) { ran = true; build(); } };
    requestAnimationFrame(() => setTimeout(once, 0));
    setTimeout(once, 120);
  });
}

// Build a 1-second silent WAV (8 kHz mono 8-bit unsigned PCM) and attach it to
// the iOS audio unlock element. The element has loop=true so once it's playing
// it keeps the iOS audio session in "playback" mode indefinitely. The HTML
// previously inlined a 44-byte WAV with zero sample data, which makes play()
// resolve immediately and lets the session deactivate — symptom: ctx.state
// stays "running" but no audio is emitted until a tab switch forces iOS to
// re-engage the session.
export function initSilentAudioLoop() {
  const el = document.getElementById("ios-audio-unlock");
  if (!el) return;
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1 second
  const buf = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buf);
  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + numSamples, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits/sample
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, numSamples, true);
  new Uint8Array(buf, 44).fill(0x80); // 0x80 = silence for unsigned 8-bit PCM
  try { el.src = URL.createObjectURL(new Blob([buf], { type: "audio/wav" })); } catch {}
}

// iOS Safari parks the AudioContext in a non-standard "interrupted" state
// (not "suspended") when the tab is backgrounded, the screen locks, or a
// call/Siri/another app takes the audio session. Any strict === "suspended"
// check misses it, so no recovery path ever fires and the app stays silent
// until reload. Use this everywhere a resume decision is made.
export function needsResume(ctx) {
  // an offline render's context (offline.js) is not one a gesture resumes
  if (state.offline) return false;
  return !!ctx && (ctx.state === "suspended" || ctx.state === "interrupted");
}

export function primeAudioForIOS() {
  const ctx = state.audioCtx;
  if (!ctx) return;
  if (needsResume(ctx)) {
    try { ctx.resume(); } catch {}
  }
  // Silent buffer through destination — token "something played" signal.
  try {
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {}
  // Real (but inaudible) oscillator briefly. iOS's audio renderer sometimes
  // refuses to fully engage from a silent BufferSource alone — Safari only
  // starts pumping the worklet graph once a real signal-producing node has
  // run through ctx.destination. Volume is at -120 dB and the pulse is 30 ms,
  // so it's effectively inaudible but it kicks the audio pipeline awake.
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.00001;
    osc.frequency.value = 440;
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.03);
  } catch {}
  // Always (re-)play inside the gesture. With loop=true the element should
  // stay playing indefinitely, but if iOS ever pauses it (background tab,
  // low-power mode, route change) the next gesture will re-engage the
  // playback session. play() on an already-playing element is a no-op.
  const el = document.getElementById("ios-audio-unlock");
  if (el && el.paused) {
    try {
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {}
  }
}

// Recovery when the tab becomes visible again (visibilitychange/pageshow).
// Three iOS failure modes on return from background:
//  1. state "suspended" — a plain resume() works.
//  2. state "interrupted" — resume() sometimes works without a gesture; when
//     it's rejected, the permanent gesture unlock listener picks it up on the
//     next tap.
//  3. state "running" but the renderer isn't actually pumping (audio session
//     lost while backgrounded) — detectable as a frozen currentTime; a
//     suspend+resume cycle re-engages the session. Touch devices only: on
//     desktop Chrome a resume() outside user activation can be silently
//     rejected, and the suspend would then leave a previously-working
//     context dead (same reasoning as the kick in ensureAudio).
let _recoveringAudio = false;
async function recoverAudioAfterReturn() {
  const ctx = state.audioCtx;
  if (!ctx || ctx.state === "closed" || _recoveringAudio) return;
  _recoveringAudio = true;
  try {
    if (needsResume(ctx)) {
      try { await ctx.resume(); } catch {}
    }
    if (ctx.state !== "running") return; // gesture unlock will handle it
    const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
    if (!isTouch) return;
    const t0 = ctx.currentTime;
    await new Promise((r) => setTimeout(r, 250));
    if (document.visibilityState !== "visible" || ctx.state !== "running") return;
    if (ctx.currentTime > t0) return; // renderer is healthy
    try {
      await ctx.suspend();
      await ctx.resume();
    } catch {}
  } finally {
    _recoveringAudio = false;
  }
}

export async function pickAudioFileForTrack(t, targetEngine = "sampler") {
  return new Promise(resolve => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac";
    inp.style.display = "none";
    document.body.appendChild(inp);
    let resolved = false;
    inp.addEventListener("change", async () => {
      const file = inp.files?.[0];
      inp.remove();
      if (!file) { if (!resolved) resolve(false); resolved = true; return; }
      try {
        setStatus(`loading "${file.name}"...`);
        await putAudioOnTrack(t, await file.arrayBuffer(), { name: file.name, mime: file.type || "audio/wav", targetEngine });
        resolve(true);
      } catch (err) {
        console.error(err);
        setStatus(`failed to load "${file.name}"`, true);
        resolve(false);
      }
    }, { once: true });
    // if user cancels the picker there's no "cancel" event; fall back to a short timeout
    window.addEventListener("focus", () => {
      setTimeout(() => { if (!resolved && !inp.files?.length) { resolved = true; inp.remove(); resolve(false); } }, 300);
    }, { once: true });
    inp.click();
  });
}

// Audio of the track's own (a picked file, a sound from the search), decoded
// onto it and kept as base64 so a save carries it. `source` is what a sampler
// remembers about where it came from, besides its name.
async function putAudioOnTrack(t, arrayBuf, { name, mime, targetEngine = "sampler", source = null }) {
  await ensureAudio();
  // decodeAudioData mutates the buffer, so keep a copy for persistence
  const persistBytes = arrayBufferToBase64(arrayBuf.slice(0));
  const audioBuf = normalizeAudioBuffer(await state.audioCtx.decodeAudioData(arrayBuf));
  t.uploadBuffer = audioBuf;
  t.uploadAudio = persistBytes;
  t.uploadAudioMime = mime;
  t.uploadFileName = name;
  t.soundPromptText = name;
  if (targetEngine === "sampler") t.sampleSource = { ...(source || {}), kind: "upload", name };
  else t.granularSample = null;   // its own audio now, not a library texture
  // Push the decoded buffer to the matching live voice if we're already on
  // the target engine; otherwise switch to it (which rebuilds the voice and
  // picks up the freshly-set uploadBuffer). Both the sampler and the granular
  // engine read from track.uploadBuffer.
  const targetType = targetEngine === "dm:granular" ? "granular" : "sampler";
  if (t.engineKey === targetEngine && t.voice?.type === targetType) {
    t.voice.setBuffer(audioBuf);
  } else {
    setEngineKey(t, targetEngine);
    if (t.el) t.el.querySelector(".sq-track__engine").value = targetEngine;
  }
  // Root note tracks the sample's natural-playback octave: C2 for drum-kit
  // samples, C4 otherwise. New notes on an empty grid anchor to this root
  // (via lastUsedNote), so clear the stale last-edited pitch on load.
  if (targetEngine === "sampler") { redetectDrumKit(t); t.sliceBase = t.isDrumKit ? 36 : 60; t.lastEditedNote = null; }
  applySampleSpeed(t);
  setStatus(`"${t.name}" ← ${name} (${Math.round(audioBuf.duration * 1000)}ms)`);
}

// The sound search in a source picker: CC0 sounds from freesound.org, through
// /api/sounds (the site's key; lib/freesound.js). ▶ auditions a result from
// freesound's own preview, a click on its name loads it onto the track, where
// it is the track's own audio like a picked file. `maxSeconds` is how long a
// sound this engine takes. Returns a cleanup for the modal's close.
function attachSoundSearch(modal, t, targetEngine, maxSeconds, finish) {
  const box = modal.querySelector(".sq-sampler__find");
  const input = box.querySelector("input");
  const out = box.querySelector(".sq-sampler__find-list");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let player = null, playing = null, seq = 0, sounds = [];
  const stop = () => { if (player) { player.pause(); player = null; } if (playing) { playing.textContent = "▶"; playing = null; } };
  const say = (text, bad) => { out.innerHTML = `<div class="sq-sampler__find-note${bad ? " is-error" : ""}">${esc(text)}</div>`; };
  const search = async () => {
    const q = input.value.trim();
    if (q.length < 2) return;
    const mine = ++seq;
    stop(); say("searching…");
    try {
      const res = await fetch(`/api/sounds?q=${encodeURIComponent(q)}&max=${maxSeconds}`);
      const body = await res.json().catch(() => ({}));
      if (mine !== seq) return;
      if (!res.ok) return say(res.status === 503 ? "sound search is not set up on this site" : body.error || "the search failed", true);
      sounds = Array.isArray(body.sounds) ? body.sounds : [];
      if (!sounds.length) return say(`nothing free to use under ${maxSeconds}s matches "${q}"`);
      out.innerHTML = sounds.map((s, i) => `<div class="sq-sampler__find-row">
          <button type="button" class="sq-btn--ghost" data-play="${i}" aria-label="hear ${esc(s.name)}" title="hear it">▶</button>
          <button type="button" class="sq-btn--ghost sq-sampler__find-pick" data-pick="${i}" title="load it onto this track. ${esc(s.tags.join(" "))}"><b>${esc(s.name)}</b><span>${s.seconds}s${s.by ? ` · ${esc(s.by)}` : ""}</span></button>
        </div>`).join("");
    } catch { if (mine === seq) say("the search failed", true); }
  };
  box.querySelector(".sq-sampler__find-go").addEventListener("click", search);
  input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); search(); } });
  out.addEventListener("click", async (e) => {
    const play = e.target.closest("[data-play]"), pick = e.target.closest("[data-pick]");
    if (play) {
      const was = playing; stop();
      if (was === play) return;
      player = new Audio(sounds[+play.dataset.play].preview);
      playing = play; play.textContent = "■";
      player.addEventListener("ended", stop);
      player.play().catch(stop);
    } else if (pick) {
      const s = sounds[+pick.dataset.pick];
      stop(); setStatus(`loading "${s.name}"…`);
      for (const b of out.querySelectorAll("button")) b.disabled = true;
      try {
        const res = await fetch(`/api/sounds/${s.id}`);
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "could not load that sound");
        await putAudioOnTrack(t, await res.arrayBuffer(), { name: s.name, mime: "audio/mpeg", targetEngine,
          source: { from: "freesound", soundId: s.id, by: s.by, license: s.license, url: s.url } });
        finish(true);
      } catch (err) {
        console.warn("sound load", err);
        setStatus(err?.message || `failed to load "${s.name}"`, true);
        for (const b of out.querySelectorAll("button")) b.disabled = false;
      }
    }
  });
  return stop;
}
const SOUND_FIND = (what) => `
      <div class="sq-sampler__src-sep">or search freesound.org (free to use, CC0)</div>
      <div class="sq-sampler__find">
        <div class="sq-sampler__find-bar"><input type="search" placeholder="${what}" aria-label="search freesound" maxlength="100" /><button type="button" class="sq-sampler__find-go sq-btn">search</button></div>
        <div class="sq-sampler__find-list"></div>
      </div>`;

// Put a bundled sample on a track, switching it to the sampler if it is not
// one already. Shared by the sampler's source picker and the instrument
// picker's samples tab.
/**
 * The sample editor's search: one box over the bundled samples (matched as
 * you type, by name and kit) and freesound.org (asked on enter). ▶ hears a
 * result, its name loads it onto the track. Resolves true when one was loaded.
 */
export function openSampleFinder(t) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const modal = document.createElement("div");
    modal.className = "sq-modal sq-sampler__src-modal sq-sampler__finder";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML = `
      <div class="sq-modal__title">find a sample</div>
      <div class="sq-sampler__find">
        <div class="sq-sampler__find-bar"><input type="search" placeholder="kick, snare, rain, door…" aria-label="search the bundled samples and freesound" maxlength="100" /><button type="button" class="sq-sampler__find-go sq-btn" title="search freesound.org too (free to use, CC0)">freesound</button></div>
        <div class="sq-sampler__src-sep">bundled</div>
        <div class="sq-sampler__finder-own"></div>
        <div class="sq-sampler__src-sep">freesound.org (free to use, CC0): press enter</div>
        <div class="sq-sampler__find-list"></div>
      </div>
      <div class="sq-modal__actions"><button type="button" class="sq-sampler__src-cancel sq-btn--ghost">cancel</button></div>`;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    let stopFind = null, own = null, ownBtn = null, done = false;
    const stopOwn = () => { if (own) { own.pause(); own = null; } if (ownBtn) { ownBtn.textContent = "▶"; ownBtn = null; } };
    const finish = (ok) => {
      if (done) return;
      done = true; stopOwn(); stopFind?.(); overlay.remove();
      resolve(!!ok);
    };
    stopFind = attachSoundSearch(modal, t, "sampler", 10, finish);
    const input = modal.querySelector("input");
    const list = modal.querySelector(".sq-sampler__finder-own");
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const paint = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = BUNDLED_SAMPLES.filter((b) => {
        const hay = `${b.label} ${SAMPLE_KIT_LABELS[b.kit] || b.kit} ${b.id}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const shown = hits.slice(0, 40);
      list.innerHTML = shown.length
        ? shown.map((b) => `<div class="sq-sampler__find-row">
            <button type="button" class="sq-btn--ghost" data-hear="${esc(b.id)}" aria-label="hear ${esc(b.label)}" title="hear it">▶</button>
            <button type="button" class="sq-btn--ghost sq-sampler__find-pick" data-own="${esc(b.id)}" title="load it onto this track"><b>${esc(b.label)}</b><span>${esc(SAMPLE_KIT_LABELS[b.kit] || b.kit)}</span></button>
          </div>`).join("") + (hits.length > shown.length ? `<div class="sq-sampler__find-note">${hits.length - shown.length} more: type to narrow</div>` : "")
        : `<div class="sq-sampler__find-note">no bundled sample matches</div>`;
    };
    input.addEventListener("input", () => { stopOwn(); paint(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(false); });
    list.addEventListener("click", async (e) => {
      const hear = e.target.closest("[data-hear]"), pick = e.target.closest("[data-own]");
      if (hear) {
        const was = ownBtn; stopOwn();
        if (was === hear) return;
        own = new Audio(bundledSampleUrl(hear.dataset.hear));
        ownBtn = hear; hear.textContent = "■";
        own.addEventListener("ended", stopOwn);
        own.play().catch(stopOwn);
      } else if (pick) {
        const b = BUNDLED_SAMPLES.find((x) => x.id === pick.dataset.own);
        if (!b) return;
        stopOwn();
        await loadBundledSample(t, b.id, b.label);
        finish(true);
      }
    });
    modal.querySelector(".sq-sampler__src-cancel").addEventListener("click", () => finish(false));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(false); });
    paint();
    input.focus();
  });
}

export async function loadBundledSample(t, id, label) {
  t.sampleSource = { kind: "bundled", id, name: label };
  t.uploadBuffer = null; t.uploadAudio = null; t.uploadFileName = label;
  const already = t.engineKey === "sampler";
  if (already) {
    if (t.voice?.type === "sampler") { t.voice.buffer = null; t.voice.loadBundled?.(id); }
  } else {
    setEngineKey(t, "sampler");
    if (t.el) t.el.querySelector(".sq-track__engine").value = "sampler";
  }
  redetectDrumKit(t);
  t.sliceBase = t.isDrumKit ? 36 : 60;   // root note matches the sample octave
  t.lastEditedNote = null;               // new grid notes anchor to that root
  try {
    await ensureAudio();
    const buf = await loadBuffer(state.audioCtx, bundledSampleUrl(id));
    t.uploadBuffer = buf;
    if (t.voice?.type === "sampler") t.voice.setBuffer(buf);
    applySampleSpeed(t);
  } catch (e) { console.warn("bundled sample load", e); }
  setStatus(`"${t.name}" ← ${label}`);
}

// Put a granular texture on a track, switching it to the granular engine.
// Shared by the granular source picker and the instrument picker.
export async function loadGranularTexture(t, id, label) {
  const already = t.engineKey === "dm:granular";
  t.uploadAudio = null;                 // streamed, not persisted as base64
  t.uploadFileName = label;
  t.soundPromptText = label;
  t.granularSample = { id, label };     // remembered so a reload restores it
  if (!already) {
    setEngineKey(t, "dm:granular");
    if (t.el) t.el.querySelector(".sq-track__engine").value = "dm:granular";
  }
  setStatus(`loading "${label}"…`);
  try {
    await ensureAudio();
    const buf = await loadBuffer(state.audioCtx, `${GRANULAR_SAMPLE_BASE}/${id}.wav`);
    t.uploadBuffer = buf;
    if (t.voice?.type === "granular") t.voice.setBuffer(buf);
    setStatus(`"${t.name}" ← ${label} (${Math.round(buf.duration * 1000)}ms)`);
  } catch (e) {
    console.warn("granular texture load", e);
    setStatus(`failed to load "${label}"`, true);
  }
}

// Sampler source picker: choose "load file…" or one of the bundled samples.
// Resolves true if a source was chosen (and the track switched to the sampler),
// false if the user dismissed it. Mirrors pickAudioFileForTrack's commit/cancel
// contract so the engine dropdown can revert on cancel.
export function openSamplerSourceModal(t) {
  return new Promise(resolve => {
    let done = false;
    let stopFind = () => {};
    const finish = (ok) => { if (done) return; done = true; stopFind(); overlay.remove(); document.removeEventListener("keydown", esc); resolve(ok); };
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const modal = document.createElement("div");
    modal.className = "sq-modal sq-sampler__src-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML = `
      <div class="sq-modal__title">sampler source</div>
      <button type="button" class="sq-sampler__src-file sq-btn">load file…</button>
      <div class="sq-sampler__src-sep">or a bundled sample</div>
      <div class="sq-sampler__src-list"></div>${SOUND_FIND("a sound: snare, clap, rain, door…")}
      <div class="sq-modal__credit">${ACOUSTIC_KITS.map(k =>
        `<a href="${k.url}" target="_blank" rel="noopener">${k.title}</a> by ${k.author} (<a href="${k.licenseUrl}" target="_blank" rel="noopener">${k.license}</a>)`).join(" · ")}</div>
      <div class="sq-modal__actions"><button type="button" class="sq-sampler__src-cancel sq-btn--ghost">cancel</button></div>`;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    stopFind = attachSoundSearch(modal, t, "sampler", 10, finish);

    const chooseBundled = async (id, label) => {
      await loadBundledSample(t, id, label);
      finish(true);
    };

    const list = modal.querySelector(".sq-sampler__src-list");
    let kit = null;
    for (const s of BUNDLED_SAMPLES) {
      if (s.kit !== kit) {
        kit = s.kit;
        const h = document.createElement("div");
        h.className = "sq-sampler__src-kit"; h.textContent = SAMPLE_KIT_LABELS[kit] || kit;
        list.appendChild(h);
      }
      const b = document.createElement("button");
      b.type = "button"; b.className = "sq-sampler__src-item sq-btn--ghost"; b.textContent = s.label.slice(s.label.indexOf(" ") + 1); b.title = s.label;   // the heading names the kit
      b.addEventListener("click", () => chooseBundled(s.id, s.label));
      list.appendChild(b);
    }
    modal.querySelector(".sq-sampler__src-file").addEventListener("click", async () => {
      // hand off to the file picker; keep this modal's promise tied to its result
      const ok = await pickAudioFileForTrack(t, "sampler");
      finish(ok);
    });
    modal.querySelector(".sq-sampler__src-cancel").addEventListener("click", () => finish(false));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(false); });
    const esc = (e) => { if (e.key === "Escape") finish(false); };
    document.addEventListener("keydown", esc);
  });
}

// Source picker for the granular engine: the bundled texture library or your own
// file. Same commit/cancel contract as openSamplerSourceModal so the engine
// dropdown can revert when it's dismissed.
export function openGranularSourceModal(t) {
  return new Promise(resolve => {
    let done = false;
    let stopFind = () => {};
    const finish = (ok) => { if (done) return; done = true; stopFind(); overlay.remove(); document.removeEventListener("keydown", esc); resolve(ok); };
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const modal = document.createElement("div");
    modal.className = "sq-modal sq-sampler__src-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const c = GRANULAR_SAMPLE_CREDIT;
    modal.innerHTML = `
      <div class="sq-modal__title">granular source</div>
      <button type="button" class="sq-sampler__src-file sq-btn">load file…</button>
      <div class="sq-sampler__src-sep">or a texture to granulate</div>
      <div class="sq-sampler__src-list"></div>${SOUND_FIND("a texture: rain, choir, strings, crowd…")}
      <div class="sq-modal__credit">textures from <a href="${c.url}" target="_blank" rel="noopener">${c.title}</a> by ${c.author} (${c.license})</div>
      <div class="sq-modal__actions"><button type="button" class="sq-sampler__src-cancel sq-btn--ghost">cancel</button></div>`;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    stopFind = attachSoundSearch(modal, t, "dm:granular", 30, finish);

    const chooseTexture = async (id, label) => {
      await loadGranularTexture(t, id, label);
      finish(true);
    };

    const list = modal.querySelector(".sq-sampler__src-list");
    for (const s of GRANULAR_SAMPLES) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "sq-sampler__src-item sq-btn--ghost"; b.textContent = s.label;
      b.addEventListener("click", () => chooseTexture(s.id, s.label));
      list.appendChild(b);
    }
    modal.querySelector(".sq-sampler__src-file").addEventListener("click", async () => {
      const ok = await pickAudioFileForTrack(t, "dm:granular");
      finish(ok);
    });
    modal.querySelector(".sq-sampler__src-cancel").addEventListener("click", () => finish(false));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(false); });
    const esc = (e) => { if (e.key === "Escape") finish(false); };
    document.addEventListener("keydown", esc);
  });
}

export function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// ---- scale UI ----------------------------------------------------------

// Firefox still hasn't implemented the AudioListener position/orientation
// AudioParams (positionX…upZ are undefined — bugzilla #1283029). Tone v15
// dropped the standardized-audio-context polyfill that used to paper over
// this, so its Listener wraps those undefineds in Tone.Param during the lazy
// context init and the "param must be an AudioParam" assert throws. That
// poisons Tone.getDestination()/getListener() for the whole session: every
// Tone-based voice and FX rack build fails, and the transport runs without
// producing sound (keyboard-played Plaits voices still work — they never
// touch Tone). Stand in real AudioParams borrowed from dangling
// ConstantSourceNodes (never started or connected, so they're inert and
// cost nothing). seqbaby does no 3D spatialization, so the values are moot.
function shimFirefoxListenerParams(ctx) {
  const l = ctx.listener;
  if (!l || l.positionX) return;
  const defaults = {
    positionX: 0, positionY: 0, positionZ: 0,
    forwardX: 0, forwardY: 0, forwardZ: -1,
    upX: 0, upY: 1, upZ: 0,
  };
  for (const [key, dv] of Object.entries(defaults)) {
    try {
      const src = ctx.createConstantSource();
      src.offset.value = dv;
      Object.defineProperty(l, key, { value: src.offset, configurable: true });
    } catch (e) { console.warn("listener param shim failed for", key, e); }
  }
}

export function init() {
  // The engine's code is all here — tell the preloader it's past downloading
  // and into building the studio. Guarded: nothing in the engine requires the
  // preloader to exist (the legacy static server serves no overlay at all).
  try { window.__sqPreload?.step("engine"); } catch {}
  // Create the AudioContext and bind Tone to it. The sequencer must always
  // reach the transport through Tone.getTransport(), never Tone.Transport:
  // in Tone 15, Tone.Transport (like Tone.Draw) is a constant bound at import
  // to Tone's DEFAULT context, a second AudioContext that Tone.start() only
  // resumes on the play click. Its clock then runs behind this one by however
  // long the studio context has been running, so every step time it hands the
  // loop is in the past here, and the Math.max(now + 0.002) clamp in the
  // transport loop fired every note "now": no lookahead (its 0.1s also ignored
  // the tuning below), swing and nudges flattened, timing at the mercy of the
  // main thread (measured: note gaps off by p95 50-100ms, worst ~220ms).
  // Creating the context here is fine — it starts suspended and Tone.start()
  // resumes it inside the user gesture.
  // "interactive" asks for the smallest render buffer the device supports,
  // which leaves no headroom: one long render quantum and the output crackles.
  // Pattern playback is scheduled ahead of time, so mobile can afford
  // "playback" (the largest buffer). Desktop takes "balanced": a big song
  // peaks near its deadline there too, but notes are played live on the
  // keyboard, where "playback" would lag. Chrome's ctx.outputLatency feeds
  // visualOutputLatency() so the playhead stays aligned with the ear.
  // `?offline=` (offline.js): this engine is a render, not a studio. Its
  // context is an OfflineAudioContext and Tone's clock is ticked by the render.
  const offline = offlineSpec();
  if (offline) state.audioCtx = makeOfflineContext(offline);
  else state.audioCtx = new AudioContext({ latencyHint: isMobileDevice() ? "playback" : "balanced" });
  shimFirefoxListenerParams(state.audioCtx);
  // `true` disposes Tone's default context: closes its AudioContext (which
  // the old Tone.Transport path used to resume on play, an idle second audio
  // thread for the whole session) and stops its 20Hz worker ticker. Anything
  // still reaching for Tone.Transport / Tone.Draw now fails loudly instead of
  // quietly running on the wrong clock.
  if (!offline) Tone.setContext(state.audioCtx, true);
  memoizeOscillatorInitialValue();
  // Widen the transport's scheduler lookahead. Tone's clock ticks on the main
  // thread; when that thread stalls (layout, GC, a heavy pattern switch — all
  // worse on mobile), callbacks fire late and every note they schedule gets
  // clamped to "now" by the Math.max guard in the transport loop. That clamp
  // both drags the groove off the grid ("falls out of time") and piles the
  // delayed hits onto one instant (amplitude spike → clipping). A larger
  // lookahead schedules events far enough ahead that a brief stall is absorbed
  // before it can reach the audio clock. Latency is irrelevant for pattern
  // playback, so we can afford a generous window — more so on mobile.
  try {
    const ctxWrap = Tone.getContext();
    // Safari's main-thread timers fire late more often than Chrome's, which
    // pushes scheduled hits into the Math.max "now" clamp in the transport
    // loop (audio lands late relative to the beat). Give it the same wider
    // window as mobile; latency is irrelevant for pattern playback.
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    if (!offline) ctxWrap.lookAhead = (isMobileDevice() || isSafari) ? 0.25 : 0.15;
  } catch (e) { console.warn("lookAhead tune failed", e); }
  // Track when the output pipeline first actually starts running, and pin it
  // open. Two jobs:
  //  1. `_outputRunningSince` lets togglePlay size the transport lead — on a
  //     cold start macOS drops the first fraction of a second of DAC output
  //     while the device spins up (clock advances, no sound), so a
  //     freshly-started output needs a longer lead than a warm one.
  //  2. A session-long silent ConstantSource keep-alive (offset 0 = pure DC,
  //     inaudible) holds the render graph and output device engaged between
  //     plays, so only the very first start can ever be cold.
  state.audioCtx.addEventListener("statechange", () => {
    if (state.audioCtx.state !== "running") return;
    if (!state._outputRunningSince) state._outputRunningSince = performance.now();
    if (!state._keepAlive) {
      try {
        const ka = state.audioCtx.createConstantSource();
        ka.offset.value = 0;
        ka.connect(state.audioCtx.destination);
        ka.start();
        state._keepAlive = ka;
      } catch (e) { console.warn("keep-alive init failed", e); }
    }
  });
  // Resume/unlock on the first gesture of ANY kind, not just the play button —
  // a session usually taps steps, drags sliders, or presses note keys first.
  // Autoplay policy requires the resume to originate inside a real gesture;
  // doing it on the earliest one also warms the output device seconds before
  // play is hit, so the play click starts against an already-running pipeline.
  // Kept installed permanently: it's a cheap no-op while running and quietly
  // recovers whenever the browser re-suspends the context.
  const unlockAudio = () => {
    // Also re-prime when the silent unlock <audio> element has been paused —
    // iOS pauses media elements on background, which demotes the audio
    // session; the context can then read "running" while nothing is actually
    // rendered. Replaying the element (inside this gesture) re-engages it.
    const el = document.getElementById("ios-audio-unlock");
    if (needsResume(state.audioCtx) || (el && el.paused)) primeAudioForIOS();
  };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) {
    document.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  }
  // Warm the Plaits worklet/WASM fetch+compile off the play path (addModule
  // works fine on a suspended context). By play time this is usually resolved,
  // so ensureAudio's await is instant instead of a network+compile stall
  // between the click and Transport.start.
  loadWorklet().catch(() => {});
  initSilentAudioLoop();
  rebuildEngineCatalog();
  requestAnimationFrame(meterTick);
  if (!offline) startTrackSleep({ tracks: () => state.tracks, now: () => state.audioCtx.currentTime, fedBy: busesFedBy }, state.audioCtx.sampleRate);

  // In a jam, a start lands on the room's current step instead of always
  // step 0; play/stop are still this screen's own decision either way (see
  // the playhead-position section of jam.js).
  document.getElementById("play").addEventListener("click", () => {
    if (inJam()) jamTogglePlay(); else togglePlay();
  });
  buildBeatIndicator();
  paintBeatIndicator(1);
  const metroBtn = document.getElementById("metronome");
  if (metroBtn) {
    metroBtn.innerHTML = ICON_METRONOME;
    // The button is also the click's volume, the way the dice is the density:
    // drag up/down sets it, drawn as the fill behind the icon. Only while the
    // metronome is on — off, the button is a plain toggle and the fill is
    // hidden (style.css). Remembered per browser, since it is a preference
    // rather than part of a song.
    const METRO_LEVEL_KEY = "seqbaby.metronome.v1";
    try {
      const raw = localStorage.getItem(METRO_LEVEL_KEY);
      const v = raw == null ? NaN : Number(raw);
      if (Number.isFinite(v) && v >= 0 && v <= 1) state.metronomeLevel = v;
    } catch {}
    const paintMetroLevel = () => {
      const pct = Math.round(state.metronomeLevel * 100);
      metroBtn.style.setProperty("--metro-level", `${pct}%`);
      metroBtn.title = state.metronome
        ? `metronome on, ${pct}% (drag up or down for its volume)`
        : "metronome: a click on every beat, the downbeat accented";
      metroBtn.setAttribute("aria-valuenow", String(pct));
    };
    paintMetroLevel();
    attachLevelDrag(metroBtn, {
      enabled: () => state.metronome,
      get: () => state.metronomeLevel,
      set: (v) => {
        state.metronomeLevel = v;
        paintMetroLevel();
        try { localStorage.setItem(METRO_LEVEL_KEY, String(v)); } catch {}
      },
    });
    metroBtn.addEventListener("click", () => {
      if (metroBtn._levelDragged) { metroBtn._levelDragged = false; return; }
      state.metronome = !state.metronome;
      metroBtn.setAttribute("aria-pressed", String(state.metronome));
      paintMetroLevel();
    });
  }
  const runBounce = async (btnId, mode) => {
    const opts = await showBounceDialog({ mode });
    if (!opts) return;
    const btn = document.getElementById(btnId);
    btn.disabled = true;
    // The caption only: the button is an icon and a label, and writing its
    // textContent took the icon with it for good.
    const label = btn.querySelector(".sq-dl__label") || btn;
    const prev = label.textContent;
    label.textContent = "rendering…";
    // once: a server render closed early gives the button back before it ends,
    // and another may be using it by then
    let released = false;
    const release = () => { if (released) return; released = true; btn.disabled = false; label.textContent = prev; };
    setStatus(`rendering ${opts.bars} bar${opts.bars === 1 ? "" : "s"} to ${opts.format}…`);
    const song = mode === "track" ? "song" : "pattern";
    try {
      if (opts.server) {
        const url = await bounceOnServer({ mode: song, filename: opts.filename, stems: opts.stems, tail: opts.tail, onDismiss: () => {
          release();
          setStatus("still rendering on the server: the link comes up here when it is ready");
        } });
        setStatus(url ? "rendered on the server: the link is ready" : "render ready");
      } else {
        await bounceAudio({
          mode: song,
          stems: opts.stems,
          tail: opts.tail,
          bars: opts.bars,
          format: opts.format,
          chainWhole: mode === "track",
          fileStem: song,
          filename: opts.filename,
        });
        setStatus(`render ready — downloaded`);
      }
    } catch (err) {
      console.error(err);
      setStatus(`render failed: ${err?.message || "see console"}`, true);
    } finally {
      release();
    }
  };
  document.getElementById("bounce-audio")?.addEventListener("click", () => runBounce("bounce-audio", "pattern"));
  document.getElementById("bounce-track")?.addEventListener("click", () => runBounce("bounce-track", "track"));
  for (const btn of document.querySelectorAll(".sq-dl__btn .sq-dl__icon")) btn.innerHTML = ICON_BOUNCE;
  document.getElementById("bpm").addEventListener("input", e => {
    if (state.ready) Tone.getTransport().bpm.value = Number(e.target.value);
    retuneSyncedLFOs();
    for (const t of state.tracks) {
      if (t.fxRack && t.fxConfig.delay.sync) t.fxRack.applyDelay({});
      for (const sub of Object.values(t.fxRack?._extra || {})) if (sub.config.delay?.sync) sub.applyDelay({});
      applySampleSpeed(t);
    }
    // A synced mod's length is quoted in hz off the tempo, so the reading beside
    // every open row is stale the moment the tempo moves. lfoRateLabel is the
    // one place that sentence is written (buildLfoRow draws the same text).
    for (const t of state.tracks) {
      // From the rows that are drawn, not from LFO_KEYS: every key defaults to
      // synced, so that was a search of the whole card per key per track, on
      // every bpm of a drag.
      for (const row of t.el.querySelectorAll(".sq-lfo__row")) {
        const cfg = t.lfoConfig[/** @type {HTMLElement} */ (row).dataset.key];
        const lbl = cfg?.sync ? row.querySelector(".sq-lfo__rate-label") : null;
        if (lbl) lbl.textContent = lfoRateLabel(cfg);
      }
    }
  });
  // Vertical drag on the BPM field — on mobile there's no spinner and tapping
  // a number input only opens the numeric keypad, so let users drag up/down to
  // scrub the value. A clean tap still focuses the input to type a value.
  attachBpmDrag(document.getElementById("bpm"));
  // On a phone the tempo is a dial (#bpm-dial) beside the hidden number field.
  // #bpm stays the value everything reads; the dial writes it through its
  // own input event, and every write to #bpm (a session load, the mix, vim)
  // reaches the dial because its value accessor is shadowed here, the way
  // knob.js shadows the ranges.
  {
    const field = /** @type {HTMLInputElement} */ (document.getElementById("bpm"));
    const dial = /** @type {HTMLInputElement|null} */ (document.getElementById("bpm-dial"));
    const lbl = dial?.closest(".sq-field")?.querySelector("label");
    if (dial) {
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      const mirror = (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n)) dial.value = String(n);
        if (lbl) lbl.textContent = `${Number.isFinite(n) ? n : v} bpm`;
      };
      Object.defineProperty(field, "value", {
        configurable: true,
        get() { return desc.get.call(this); },
        set(v) { desc.set.call(this, v); mirror(v); },
      });
      field.addEventListener("input", () => mirror(field.value));
      dial.addEventListener("input", () => {
        if (field.value === dial.value) return;
        desc.set.call(field, dial.value);
        if (lbl) lbl.textContent = `${dial.value} bpm`;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      });
      mirror(field.value);
    }
  }
  // Right-click any parameter control → its mods + automation lanes. One
  // delegated listener covers every track, now and after any rebuild.
  installParamContextMenu();
  // Everything outside a track — the transport's swing, mainly. Tracks upgrade
  // their own subtree in renderTrack and the modals theirs as they build, so
  // this only has to cover what was in the document from the start.
  upgradeKnobs(document);
  // An lfo and an automation lane both write around the slider rather than to
  // it, so a swept parameter used to draw the same knob as a still one. This
  // puts a second needle on it at wherever the parameter actually is.
  startModMotion();
  const macroBtn = document.getElementById("macro-pads");
  if (macroBtn) {
    // Text on desktop, icon over caption on a phone (style.css flips them).
    macroBtn.insertAdjacentHTML("afterbegin", ICON_MACRO);
    macroBtn.addEventListener("click", openMacroPads);
  }
  // The code drawer: Strudel / Tidal, read into tracks (codePanel.js). Its
  // reader is imported only when the drawer runs something.
  installCodePanel();
  // The three views of the song (views.js): the switcher, the clip grid and
  // the arrangement, the last two drawn only while open.
  installClipView();
  installClipPad();
  installArrangeView();
  installPianoView();
  installMixView();
  installMix();
  installAutomix();
  installSetRecorder();
  installViews();
  // The master swing slider has no listener on purpose: the transport loop reads
  // its value straight off the DOM each callback (~0.1 µs), so there's nothing to
  // mirror into state and nothing to do when it moves.
  document.getElementById("add-track").addEventListener("click", () => {
    // One bar of the pattern's meter, not a fixed 16: a new track in a 7/4
    // song is 28 steps, so it doesn't wrap after four beats.
    createTrack({ name: `track ${state.tracks.length + 1}`, engineKey: "plaits:0",
      length: stepsPerBarForMeter(activeMeter()) });
  });

  // The fx bus is reachable from the engine dropdown like everything else, but
  // it isn't an instrument and nobody goes looking for it there.
  document.getElementById("add-bus")?.addEventListener("click", () => {
    const n = state.tracks.filter(t => t.engineKey === "bus").length + 1;
    createTrack({ name: n === 1 ? "bus" : `bus ${n}`, engineKey: "bus" });
  });

  // Computer keyboard → notes. On desktop it's always active — letter keys play
  // the active track's voice unless a text field is focused (see keyboard.js).
  // Skipped on mobile: no physical keyboard, and the kbd controls are hidden by
  // CSS below 768px.
  const kbdIcon = document.getElementById("kbd-icon");
  if (kbdIcon) kbdIcon.innerHTML = ICON_KEYBOARD;
  const kbdChordPanel = document.getElementById("kbd-chord");
  const kbdCaptureBtn = document.getElementById("kbd-capture");
  if (kbdCaptureBtn) kbdCaptureBtn.innerHTML = ICON_CAPTURE;
  // Fill, the mute scenes and the master panel: every device.
  initPerform();
  initMasterUI();
  initCue();
  initTrackSwitch();
  initTrackBar();
  // The FM-1 as a controller (fm1.js). Not in the hidden player's frame.
  if (!new URLSearchParams(location.search).has("embed")) initFm1();
  if (isDesktopKeyboard()) {
    initComputerKeyboard();
    initVim();
    installKnobRecord();
    if (kbdChordPanel) kbdChordPanel.hidden = false;
    if (kbdCaptureBtn) kbdCaptureBtn.disabled = false;
    document.body.classList.add("kbd-notes-on");
    if (state.activeTrackId == null && state.tracks[0]) setActiveTrack(state.tracks[0]);
  }
  if (kbdCaptureBtn) kbdCaptureBtn.addEventListener("click", () => {
    const res = captureSequence();
    setStatus(res.msg, !res.ok);
  });
  const chordTypeSel = document.getElementById("kbd-chord-type");
  if (chordTypeSel) { chordTypeSel.value = state.kbdChordType; chordTypeSel.addEventListener("change", () => { state.kbdChordType = chordTypeSel.value; syncChordUI(); }); }
  const chordCpxSel = document.getElementById("kbd-chord-cpx");
  if (chordCpxSel) { chordCpxSel.value = String(state.kbdChordCpx); chordCpxSel.addEventListener("change", () => { state.kbdChordCpx = Math.max(0, Math.min(4, Number(chordCpxSel.value) || 0)); }); }
  // Arp settings for keyboard chords — the group only appears in chord mode.
  const arpOnBox   = document.getElementById("kbd-arp-on");
  const arpRateSel = document.getElementById("kbd-arp-rate");
  const arpRngSel  = document.getElementById("kbd-arp-range");
  const arpDirSel  = document.getElementById("kbd-arp-dir");
  if (arpOnBox) { arpOnBox.checked = !!state.kbdArp; arpOnBox.addEventListener("change", () => { state.kbdArp = arpOnBox.checked; syncChordUI(); }); }
  if (arpRateSel) { arpRateSel.value = String(state.kbdArpRate); arpRateSel.addEventListener("change", () => { state.kbdArpRate = Number(arpRateSel.value) || 0.25; }); }
  if (arpRngSel)  { arpRngSel.value  = String(state.kbdArpRange); arpRngSel.addEventListener("change", () => { state.kbdArpRange = Number(arpRngSel.value) || 1; }); }
  if (arpDirSel)  { arpDirSel.value  = String(state.kbdArpDir); arpDirSel.addEventListener("change", () => { state.kbdArpDir = arpDirSel.value || "up"; }); }
  const strumSel = document.getElementById("kbd-strum-ms");
  if (strumSel) { strumSel.value = String(state.kbdStrum); strumSel.addEventListener("change", () => { state.kbdStrum = Number(strumSel.value) || 0; syncChordUI(); }); }
  // Mobile: the scale row and the cluster above are hidden below 768px, so this
  // button hosts both in one modal. Chord mode reaches a tapped step
  // (startNote), not just the computer keyboard, so it is not gated on
  // isDesktopKeyboard().
  document.getElementById("chord-menu-btn")?.addEventListener("click", openChordMenu);
  syncChordUI();

  // Record computer-keyboard notes into the active track (while the transport plays).
  const recBtn = document.getElementById("kbd-record");
  if (recBtn) { recBtn.innerHTML = ICON_REC; recBtn.disabled = !isDesktopKeyboard(); }
  if (recBtn) recBtn.addEventListener("click", toggleRecord);

  const modeBtn = document.getElementById("pattern-mode");
  syncPatternModeUI();
  // repeat ↔ chain (patternBar.js draws it). The bar is the groove view's,
  // and arrange mode belongs to the arrangement view (play there switches to
  // it, followView in transport.js), so this button never cycles into it; a
  // song left in arrange mode goes back to repeat.
  modeBtn.addEventListener("click", () => {
    const next = state.patternMode === "repeat" ? "chain" : "repeat";
    setPatternMode(next);
  });
  const switchBtn = document.getElementById("pattern-switch");
  if (switchBtn) {
    const syncSwitchLabel = () => {
      switchBtn.innerHTML = state.patternSwitchMode === "finish" ? ICON_FINISH : ICON_NOW;
      switchBtn.title = state.patternSwitchMode === "finish"
        ? "switch: finish. Waits for the current bar to end"
        : "switch: now. Changes pattern immediately";
      switchBtn.setAttribute("aria-pressed", String(state.patternSwitchMode === "finish"));
      switchBtn.dataset.label = state.patternSwitchMode === "finish" ? "finish" : "now";
    };
    syncSwitchLabel();
    switchBtn.addEventListener("click", () => {
      state.patternSwitchMode = state.patternSwitchMode === "finish" ? "immediate" : "finish";
      syncSwitchLabel();
      // Flipping back to immediate commits any currently queued switch right away.
      if (state.patternSwitchMode === "immediate" && state.queuedPattern !== null) {
        switchPattern(state.queuedPattern);
      }
    });
  }
  // These session buttons moved to the top account bar; guard in case they're
  // absent from the markup.
  document.getElementById("set-save")?.addEventListener("click", onSaveSet);
  document.getElementById("set-load")?.addEventListener("click", onLoadSet);
  document.getElementById("set-export")?.addEventListener("click", onExportSet);
  document.getElementById("set-import")?.addEventListener("click", onImportSet);
  document.getElementById("set-share")?.addEventListener("click", onShareSet);
  // The logo is a real link to the homepage, so a new tab or a middle click
  // opens it the ordinary way. A plain click leaves THIS page, which is where
  // the unsaved session lives, so it asks first when there is one to lose.
  // (A blank editor is the top bar's `new`.)
  document.querySelector(".sq-logo")?.addEventListener("click", e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onLeaveStudio(e.currentTarget.href);
  });
  const patternMenuBtn = document.getElementById("pattern-menu-btn");
  if (patternMenuBtn) {
    patternMenuBtn.innerHTML = ICON_SESSION;
    patternMenuBtn.addEventListener("click", openPatternMenu);
  }
  document.getElementById("pattern-dup").addEventListener("click", () => {
    const next = (state.activePattern + 1) % PATTERN_COUNT;
    copyPattern(state.activePattern, next);
    switchPattern(next);
  });
  document.getElementById("pattern-repeats").addEventListener("change", e => {
    const v = Math.max(1, Math.min(16, Number(e.target.value) || 1));
    e.target.value = v;
    state.patternRepeats[state.activePattern] = v;
  });
  const meterSel = document.getElementById("pattern-meter");
  meterSel?.addEventListener("change", () => setPatternMeter(state.activePattern, meterSel.value));
  renderPatternGrid();

  initScaleUI();

  initConductor();

  // starter kit — the same list newSet() rebuilds, so "new song" and a fresh
  // page load land on the same session (session.js).
  for (const t of STARTER_TRACKS) createTrack({ ...t });
  // The views were installed (and the remembered one drawn) before any track
  // existed: a studio reopened on clips, arrange or piano would stay empty
  // until something else repainted it. Tell them the tracks are here.
  announceClips();

  setStatus("ready");
  // Undo/redo starts watching here, after the starter tracks exist: the floor
  // of its stack has to be a session rather than an empty one, or the first
  // undo of the day would hand back a studio with no tracks in it. It installs
  // its own listeners and owns the two buttons (history.js).
  initHistory();
  // Leaving the page with changes nobody saved asks first (session.js).
  installLeaveGuard();
  // Expose the engine API on window.seqbaby for the Next.js shell.
  installAppApi();
  // if the URL carries ?s=<id>, pull that shared session
  loadShareFromUrl();
  // Close the AudioContext on page hide. Chrome reuses its audio process across
  // tab reloads; a leaked AudioContext from the previous page leaves the worklet
  // graph and clock in a degraded state, which surfaces as "first play is delayed
  // and out of sync after a refresh — only a full browser restart clears it".
  // Only close on a real unload. When the page goes into the back/forward
  // cache instead (e.persisted — common on iOS Safari), it comes back with all
  // JS state intact; closing the context here would restore the page around a
  // permanently-dead "closed" AudioContext that no resume() can revive, so the
  // app looks fine but never makes sound again until a manual reload.
  window.addEventListener("pagehide", (e) => {
    try { Tone.getTransport().stop(); } catch {}
    if (!e.persisted) { try { state.audioCtx?.close(); } catch {} }
  });
  // Visibility resume: iOS often suspends or "interrupts" the audio context
  // (or just stops rendering it) when the tab loses focus. Re-resuming on
  // visibility change gets sound back without requiring a tap; when the
  // resume needs gesture authority (common from "interrupted") the permanent
  // unlockAudio listener above catches the next tap.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") recoverAudioAfterReturn();
  });
  window.addEventListener("pageshow", () => { recoverAudioAfterReturn(); });
  // The studio is built and wired: drop the preloader. It fades over the audio
  // gate below rather than the other way round, which is why it goes first —
  // the gate is the next thing the visitor is meant to be looking at.
  try { window.__sqPreload?.done(); } catch {}
  // Up-front audio permission gate. A single tap on this dialog runs the
  // full iOS unlock dance inside a user-gesture frame (resume + silent
  // BufferSource + <audio>.play() to switch the iOS audio session to
  // "playback"). After the gate, the play button only has to start the
  // Transport — no late awaits, no chance of losing gesture authority.
  // Not when embedded (`?embed`, the homepage's hidden player): nobody can see
  // a dialog in a frame nobody can see, and the page around it primes the
  // audio from its own click instead (appApi's `unlock`).
  if (!new URLSearchParams(location.search).has("embed")) showAudioGateDialog();
  // Re-render step grids when crossing the mobile/desktop breakpoint so the
  // visual column count (16 vs 8) tracks the viewport. Debounced + gated so
  // rotation triggers a single render.
  let _lastIsMobile = window.innerWidth <= 768;
  let _resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => {
      const now = window.innerWidth <= 768;
      if (now !== _lastIsMobile) {
        _lastIsMobile = now;
        for (const t of state.tracks) {
          try { renderStepGrid(t); } catch {}
        }
      }
    }, 120);
  });
}

init();


// Tone works out where an oscillator starts (getInitialValue) with 33 inverse
// FFTs of 2048 partials every time a type or phase is set, and every rack
// sets several (chorus, phaser, flanger, wow, flutter...). That was a third of
// the time a new track took to build, which lands inside the scheduler when a
// compose transition brings tracks in. The answer depends only on the type
// and the phase for the stock shapes, so it is worked out once per pair.
function memoizeOscillatorInitialValue() {
  const proto = Tone.Oscillator?.prototype;
  const orig = proto?.getInitialValue;
  if (typeof orig !== "function" || orig._memo) return;
  const cache = new Map();
  const memo = function () {
    if (this._type === "custom") return orig.call(this);
    const k = this._type + "|" + this._phase;
    let v = cache.get(k);
    if (v === undefined) { v = orig.call(this); cache.set(k, v); }
    return v;
  };
  memo._memo = true;
  proto.getInitialValue = memo;
}
