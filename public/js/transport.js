import { samplePitchMode } from "./buffers.js";
import { cuePlays, wireOutput } from "./cue.js";
import { restoreLaneBases, runAutomationForStep } from "./automation.js";
import { fireMetronome, paintBeatIndicator, repeatReadout } from "./beat.js";
import { engineByKey } from "./catalog.js";
import { setStatus } from "./dom.js";
import { euclidFallbackNote } from "./euclid.js";
import { liveGeneratorOf, stepGateAt } from "./stepSource.js";
import { conductNotes, holdChord } from "./conductorUI.js";
import { endLiveNotes } from "./keyboard.js";
import { stepFires } from "./trigCond.js";
import { initMasterChain } from "./master.js";
import { loadBassWorklet } from "./bass.js";
import { loadHexopWorklet } from "./hexop.js";
import { loadSubBassWorklet } from "./subbass.js";
import { loadDroneWorklet } from "./drone.js";
import { loadVoxWorklet } from "./vox.js";
import { loadLancetWorklet } from "./lancet.js";
import { loadHaloWorklet } from "./halo.js";
import { loadSiegeWorklet } from "./siege.js";
import { loadSquallWorklet } from "./squall.js";
import { loadFoundryWorklet } from "./foundry.js";
import { loadLadderWorklet } from "./ladder.js";
import { loadAuroraWorklet } from "./aurora.js";
import { loadOracleWorklet } from "./oracle.js";
import { loadHellsineWorklet } from "./hellsine.js";
import { loadCartridgeWorklet } from "./cartridge.js";
import { loadGlossWorklet } from "./gloss.js";
import { loadCreatureWorklet } from "./creature.js";
import { loadManifoldWorklet } from "./manifold.js";
import { loadLeviathanWorklet } from "./leviathan.js";
import { loadVoiceFilterWorklet } from "./voiceFilter.js";
import { loadTrellisWorklet, setTrellisScaleSource } from "./trellis.js";
import { loadBreathWorklet } from "./breath.js";
import { loadCrusherWorklet } from "./crusher.js";
import { loadPrismWorklet } from "./prism.js";
import { loadRepeatWorklet } from "./repeat.js";
import { loadFuzzGunWorklet } from "./fuzzgun.js";
import { loadWorkletStages, setStageScaleSource } from "./workletStages.js";
import { SCALES } from "./theoryData.js";

// The key the harmonizer and the trellis play in: the song's scale as a 12-bit
// pitch-class mask, -1 off.
const songScaleMask = () => {
  const degrees = SCALES[state.scale?.mode];
  if (!state.scale?.active || !Array.isArray(degrees)) return -1;
  const root = (((state.scale.root | 0) % 12) + 12) % 12;
  let m = 0;
  for (const d of degrees) m |= 1 << ((root + d) % 12);
  return m;
};
setStageScaleSource(songScaleMask);
setTrellisScaleSource(songScaleMask);
import { loadVocoderWorklet } from "./vocoder.js";
import { loadNamWorklet } from "./nam.js";
import { loadReverbWorklet } from "./reverb.js";
import { loadFilterModelsWorklet } from "./filterModels.js";
import { loadGuitarWorklet } from "./guitar.js";
import { currentBpm, syncAllLFOs } from "./lfo.js";
import { init, needsResume, primeAudioForIOS } from "./main.js";
import { applyBusMute, updateMidiUI } from "./render.js";
import { ensureFxRack, fireFilterEnv, refreshAllTrackOutputs, refreshNoiseBeds, routeVoiceToRack, soloAudibleTracks } from "./signal.js";
import { stepsPerBarForMeter, stepsPerBeatForMeter, transportMeter } from "./meter.js";
import { deckOf, deckSilent, invertChord, loopRange, nextChainPattern, onDeckA, state, switchPattern, trackSlot } from "./state.js";
import { advanceArrangement, clearQueuedClips, commitPhraseClips, commitQueuedClips, recordArrangementBar, restartTrackCount, seedArrangement, seedTrackCount, setArrangeRecord } from "./clips.js";
import { setPatternMode } from "./patternBar.js";
import { loadSilverboxWorklet } from "./silverbox.js";
import { loadContagionWorklet } from "./contagion.js";
import { applyScale, chordNotes, nameToMidi } from "./theory.js";
import { mixStep, patternLine } from "./mix.js";
import { automixStep } from "./automix.js";
import { strumOffsets } from "./theoryData.js";
import { buildVoiceForEngine, wosc } from "./voices.js";


/** @typedef {import("./types.js").Track} Track */
/**
 * Paint ONE track's "now" highlight (step grid + piano roll column) on `idx`.
 * `idx < 0` clears it. Per-track because there's no single moment that's "now"
 * for the whole rig: swing, per-step nudges and per-track speed all move a
 * step off the grid, so each track's playhead is scheduled on its own time.
 * @param {Track} t @param {number} idx
 * @param {number} [slot]  the pattern the step belongs to, taken when it was
 *   scheduled: the track may have switched pattern since (a bar line runs a
 *   lookahead before it is heard)
 */
export function paintTrackNow(t, idx, slot = trackSlot(t)) {
  const on = idx >= 0;
  // what is sounding, for anything else that follows the playhead (the code
  // drawer lights up the tokens that wrote this step; the piano view places
  // its playhead in the pattern being heard, not the one already switched to)
  t._nowIdx = idx;
  t._nowSlot = slot;
  // The cells are cached on the track (renderStepGrid drops the cache when it
  // rebuilds them) and only the cells that change are touched: this runs per
  // track per step, and querying and toggling every cell each time was the
  // biggest piece of DOM work the transport did.
  let cells = t._stepCells;
  if (!cells) {
    cells = t._stepCells = Array.from(t.el.querySelectorAll(".sq-step"), c => ({
      el: c, start: Number(c.dataset.idx), span: Number(c.dataset.span) || 1,
    }));
    t._nowCells = null;
  }
  const next = on ? cells.filter(c => idx >= c.start && idx < c.start + c.span) : [];
  const prev = t._nowCells;
  if (prev) for (const c of prev) if (!next.includes(c)) c.el.classList.remove("is-now");
  for (const c of next) if (!prev || !prev.includes(c)) c.el.classList.add("is-now");
  t._nowCells = next;
  // The piano roll, open on this track or in the piano view, draws its own
  // playhead from _nowIdx / _nowSlot (pianoEditor.js).
}

/**
 * Repaint every track's "now" highlight at once, from their tick counters.
 * The transport doesn't use this while running — it paints each track from the
 * step loop, on that step's own time (see paintTrackNow). This is for the
 * callers that need a whole-rig repaint outside the schedule: stop, re-renders.
 * `ticks` is an optional per-track snapshot of trackTick values; omit it to
 * read live.
 * @param {number[]} [ticks]
 */
export function paintNowIndicator(ticks) {
  for (let ti = 0; ti < state.tracks.length; ti++) {
    const t = state.tracks[ti];
    const tk = ticks ? (ticks[ti] ?? 0) : (t.trackTick ?? 0);
    paintTrackNow(t, tk > 0 ? ((tk - 1) % t.length + t.length) % t.length : -1);
  }
}

// ---- transport ---------------------------------------------------------

// How far the audible output trails the render clock, used to delay the
// playhead/beat visuals so they track what you HEAR. Chrome reports it
// (ctx.outputLatency, including Bluetooth). Safari has no outputLatency API
// and its real render→speaker latency on macOS is large enough to see (the
// playhead visibly leads the sound), so it gets an ear-tuned estimate.
// `?vlat=<seconds>` overrides for calibration or unusual outputs.
const VISUAL_LATENCY_OVERRIDE = (() => {
  const v = new URLSearchParams(location.search).get("vlat");
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
})();
const IS_SAFARI = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
// Fallback for Safari ≤18.3, which has no outputLatency API: an ear-tuned
// net estimate of the render→speaker latency. Safari 18.4+ (WebKit, Jan
// 2025) reports the real ctx.outputLatency and takes the measured path
// below. (An earlier 0.18 value was tuned against the broken Tone.Draw
// scheduler that painted ~0.32s early — with correct scheduling the estimate
// should be an actual device latency, not a bug offset.)
const SAFARI_OUTPUT_LATENCY_EST = 0.09;
// Paints land ~2-3 display frames after their scheduled time anyway (next rAF
// + compositor), which already cancels small audio output latencies. Only
// compensate beyond that, or Chrome visuals go late and the audio reads early.
const DISPLAY_LAG_EST = 0.03;
export function visualOutputLatency() {
  if (VISUAL_LATENCY_OVERRIDE !== null) return VISUAL_LATENCY_OVERRIDE;
  const ctx = state.audioCtx;
  if (!ctx) return 0;
  // outputLatency reads 0 until the context is actually running (and on old
  // Safari it's undefined) — the || chain treats both as "not reported".
  const reported = ctx.outputLatency || 0;
  if (reported > 0) return Math.max(0, reported - DISPLAY_LAG_EST);
  if (IS_SAFARI) return SAFARI_OUTPUT_LATENCY_EST;
  return Math.max(0, (ctx.baseLatency || 0) - DISPLAY_LAG_EST);
}

/**
 * Schedule a UI callback for the wall-clock moment an audio event becomes
 * AUDIBLE. Deliberately not Tone.Draw: measured on Chrome, Tone.Draw fired
 * callbacks a rock-constant ~316ms before the audio graph even rendered the
 * event — a fixed clock skew (its timeline latches onto Tone's default
 * context, which starts ticking at page load, not the raw context we pass to
 * Tone.setContext). Mapping audio time → wall clock against OUR context
 * sidesteps that whole class of bug, and works while the tab is hidden
 * (setTimeout still fires, throttled; rAF-driven Draw stops entirely — which
 * silently stalled pattern-switch commits in background tabs).
 * @param {() => void} cb @param {number} audioTime context time of the event
 * @param {number} [extra] additional seconds (e.g. output latency compensation)
 */
function scheduleAtAudible(cb, audioTime, extra = 0) {
  const ctx = state.audioCtx;
  const delayMs = Math.max(0, (audioTime - ctx.currentTime + extra) * 1000);
  setTimeout(cb, delayMs);
}

/**
 * Lazily build the AudioContext, master bus, and every track voice on the
 * first play. Safe to call repeatedly.
 * @returns {Promise<void>}
 */
// Single-flight: the phone's audio gate starts this behind its tap and a play
// press can land while it is still building, and two runs at once would each
// do the touch kick below (a suspend under the other's resume). A failed run
// clears the slot so the next press tries again.
let _ensuring = null;
export function ensureAudio() {
  if (state.ready) return Promise.resolve();
  if (!_ensuring) _ensuring = buildAudio().finally(() => { _ensuring = null; });
  return _ensuring;
}
async function buildAudio() {
  if (state.ready) return;
  // state.audioCtx + Tone.setContext are wired up at init() time; the
  // transport is always Tone.getTransport() (see init() for why not
  // Tone.Transport).
  await Tone.start();
  // Tone.start() resolves successfully even when our underlying raw AudioContext
  // (passed to Tone.setContext at init) stays "suspended" — Tone v15 sometimes
  // doesn't propagate resume() to externally-provided contexts. Resume directly
  // from inside the user gesture so audio actually unlocks.
  if (needsResume(state.audioCtx)) {
    try { await state.audioCtx.resume(); } catch (e) { console.warn("audioCtx.resume failed", e); }
  }
  if (!state.masterGain) {
    state.masterGain = state.audioCtx.createGain();
    state.masterGain.gain.value = 1;
    // Brickwall-ish safety limiter on the master bus. When many voices stack
    // (or a burst of late-scheduled events piles onto the same instant on a
    // janky mobile main thread) the summed signal can rocket past 0 dBFS and
    // hard-clip at ctx.destination — the "sound blows out" symptom. This catches
    // peaks transparently: it sits idle until the signal approaches full scale.
    state.masterLimiter = state.audioCtx.createDynamicsCompressor();
    state.masterLimiter.threshold.value = -2;
    state.masterLimiter.knee.value = 0;
    state.masterLimiter.ratio.value = 20;
    state.masterLimiter.attack.value = 0.002;
    state.masterLimiter.release.value = 0.1;
    // Between the two sits the master chain (master.js): tone, glue and
    // drive, each out of the circuit until it is turned up.
    initMasterChain();
    // to the device, by way of the cue's routing (cue.js): stereo, split mono
    // or an interface's extra pair
    wireOutput();
    state.masterAnalyser = state.audioCtx.createAnalyser();
    state.masterAnalyser.fftSize = 1024;
    state.masterAnalyser.smoothingTimeConstant = 0.25;
    // Tap pre-limiter so the clip indicator still warns when the mix is hot.
    state.masterGain.connect(state.masterAnalyser);
  }
  // Worklet WASM is kicked off at init() (loadWorklet below is single-flight),
  // so this await is usually instant by the time the user hits play.
  await loadWorklet();
  // Web MIDI is NOT awaited here. Chrome 124+ shows a permission prompt for
  // requestMIDIAccess even without sysex; awaiting it stalls audio init on the
  // prompt and burns the play click's user activation, after which the context
  // resume() below gets silently rejected and the app starts dead-silent. It's
  // requested in the background — and only when a track actually uses MIDI.
  requestMidiIfNeeded();
  for (const t of state.tracks) {
    try { ensureFxRack(t); } catch (e) { console.warn("fx rack init failed for", t.name, e); }
    if (!t.voice) {
      try {
        t.voice = buildVoiceForEngine(state.audioCtx, t.engineKey, t.params, t);
        if (t.voice.type === "midi") {
          t.voice.setChannel(t.midi.channel);
          const out = state.midi?.outputs.get(t.midi.outputId);
          if (out) t.voice.setOutput(out);
        }
        if (t.voice.setGlide) t.voice.setGlide(t.glide);
      } catch (e) { console.error("voice init failed for", t.name, e); }
    }
    try { routeVoiceToRack(t); } catch (e) { console.warn("route failed for", t.name, e); }
  }
  // Sends resolve only now: a track routed into a bus further down the list had
  // no summing gain to connect to when its own rack was built, and fell back to
  // the master. One pass over the finished graph fixes every such case.
  try { refreshAllTrackOutputs(); } catch (e) { console.warn("output routing failed", e); }
  for (const t of state.tracks) { try { applyBusMute(t); } catch {} }
  state.ready = true;
  for (const t of state.tracks) { try { syncAllLFOs(t); } catch (e) { console.warn("lfo sync failed", e); } }
  // iOS Safari quirk: after AudioWorklet load + voice construction, the
  // context's state can be "running" while the underlying audio renderer
  // hasn't actually started pumping — sound only appears after a visibility
  // change. A suspend+resume cycle forces iOS to re-engage the audio session
  // and start rendering the worklet graph. Best-effort; ignore failures.
  //
  // TOUCH DEVICES ONLY. On desktop Chrome this cycle runs many awaits past the
  // original play-click gesture (Tone.start → worklet load → voice build), so
  // the resume() after suspend() is no longer covered by user activation and
  // Chrome silently rejects it — leaving the context suspended and the app
  // dead-silent even though the status line reads "ready". The kick is only
  // needed for the iOS renderer, so gate it to touch devices.
  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  if (isTouch) {
    try {
      await state.audioCtx.suspend();
      await state.audioCtx.resume();
    } catch (e) {
      console.warn("audio kick cycle failed", e);
    }
  }
  // Belt-and-suspenders: if the context is still suspended here (e.g. an
  // earlier resume was rejected), the status readout would misleadingly show
  // "ready". Try one more resume and surface the real state.
  if (needsResume(state.audioCtx)) {
    try { await state.audioCtx.resume(); } catch (e) { console.warn("final resume failed", e); }
    if (needsResume(state.audioCtx)) {
      console.warn(`audioCtx still ${state.audioCtx.state} after ensureAudio — audio will be silent`);
    }
  }
}

/**
 * Load the engine's AudioWorklets exactly once: Plaits (+ its WASM), the
 * silverbox, the contagion and the hexop. Single-flight so a preload at init()
 * and the await in ensureAudio can't double-register a processor; a failed
 * load clears the slot so the next play retries. A synth worklet's failure is
 * swallowed — it falls back to a Tone voice (see voices.js) rather than taking
 * the play path down.
 * @returns {Promise<unknown>}
 */
export function loadWorklet() {
  if (!state.woscLoad) {
    state.woscLoad = wosc.loadOscillator(state.audioCtx);
    state.woscLoad.catch(() => { state.woscLoad = null; });
  }
  const silverbox = loadSilverboxWorklet(state.audioCtx).catch(e => { console.warn("silverbox worklet load failed", e); });
  const contagion = loadContagionWorklet(state.audioCtx).catch(e => { console.warn("contagion worklet load failed", e); });
  const hexop = loadHexopWorklet(state.audioCtx).catch(e => { console.warn("hexop worklet load failed", e); });
  const guitar = loadGuitarWorklet(state.audioCtx).catch(e => { console.warn("guitar worklet load failed", e); });
  const bass = loadBassWorklet(state.audioCtx).catch(e => { console.warn("bass worklet load failed", e); });
  const sub = loadSubBassWorklet(state.audioCtx).catch(e => { console.warn("subby worklet load failed", e); });
  const drone = loadDroneWorklet(state.audioCtx).catch(e => { console.warn("drone worklet load failed", e); });
  const vox = loadVoxWorklet(state.audioCtx).catch(e => { console.warn("vox worklet load failed", e); });
  const lancet = loadLancetWorklet(state.audioCtx).catch(e => { console.warn("lancet worklet load failed", e); });
  const halo = loadHaloWorklet(state.audioCtx).catch(e => { console.warn("halo worklet load failed", e); });
  const siege = loadSiegeWorklet(state.audioCtx).catch(e => { console.warn("siege worklet load failed", e); });
  const squall = loadSquallWorklet(state.audioCtx).catch(e => { console.warn("squall worklet load failed", e); });
  const foundry = loadFoundryWorklet(state.audioCtx).catch(e => { console.warn("foundry worklet load failed", e); });
  const ladder = loadLadderWorklet(state.audioCtx).catch(e => { console.warn("ladder worklet load failed", e); });
  const aurora = loadAuroraWorklet(state.audioCtx).catch(e => { console.warn("aurora worklet load failed", e); });
  const oracle = loadOracleWorklet(state.audioCtx).catch(e => { console.warn("oracle worklet load failed", e); });
  const hellsine = loadHellsineWorklet(state.audioCtx).catch(e => { console.warn("hellsine worklet load failed", e); });
  const cartridge = loadCartridgeWorklet(state.audioCtx).catch(e => { console.warn("cartridge worklet load failed", e); });
  const gloss = loadGlossWorklet(state.audioCtx).catch(e => { console.warn("gloss worklet load failed", e); });
  const creature = loadCreatureWorklet(state.audioCtx).catch(e => { console.warn("creature worklet load failed", e); });
  const manifold = loadManifoldWorklet(state.audioCtx).catch(e => { console.warn("manifold worklet load failed", e); });
  const leviathan = loadLeviathanWorklet(state.audioCtx).catch(e => { console.warn("leviathan worklet load failed", e); });
  const trellis = loadTrellisWorklet(state.audioCtx).catch(e => { console.warn("trellis worklet load failed", e); });
  const breath = loadBreathWorklet(state.audioCtx).catch(e => { console.warn("breath worklet load failed", e); });
  // The filters inside drift's and snarl's voices.
  const voiceFilter = loadVoiceFilterWorklet(state.audioCtx).catch(e => { console.warn("voice filter worklet load failed", e); });
  // The bitcrusher's converter clock is a sample-and-hold, so it needs a
  // worklet too — and it belongs to the fx rack, which every track has.
  const crusher = loadCrusherWorklet(state.audioCtx).catch(e => { console.warn("crusher worklet load failed", e); });
  // The reverb is a feedback delay network, for the same reason: a tank has
  // state. It is also the rack's, so every track wants it registered.
  const reverb = loadReverbWorklet(state.audioCtx).catch(e => { console.warn("reverb worklet load failed", e); });
  // The eight analog filter characters — every track's filter slot wants
  // this registered, the same reason the rack's crusher/reverb are here.
  const analogFilter = loadFilterModelsWorklet(state.audioCtx).catch(e => { console.warn("analog filter worklet load failed", e); });
  // The prism console: delay lines, followers and grains, the rack's again.
  const prism = loadPrismWorklet(state.audioCtx).catch(e => { console.warn("prism worklet load failed", e); });
  // The beat repeat / slicer: a buffer and a read head on the transport's clock.
  const repeat = loadRepeatWorklet(state.audioCtx).catch(e => { console.warn("repeat worklet load failed", e); });
  // The fuzz gun: shots of fuzz on the transport's clock.
  const fuzzgun = loadFuzzGunWorklet(state.audioCtx).catch(e => { console.warn("fuzz gun worklet load failed", e); });
  // The eight worklet stages (workletStages.js), one module for all of them.
  const stages = loadWorkletStages(state.audioCtx).catch(e => { console.warn("worklet stages load failed", e); });
  // The vocoder: a filter bank and a carrier, the rack's.
  const vocoder = loadVocoderWorklet(state.audioCtx).catch(e => { console.warn("vocoder worklet load failed", e); });
  // A Neural Amp Modeler capture: a network run per sample, the rack's.
  const nam = loadNamWorklet(state.audioCtx).catch(e => { console.warn("nam worklet load failed", e); });
  return Promise.all([state.woscLoad, silverbox, contagion, hexop, guitar, bass, sub, drone, vox, lancet, halo, siege, squall, foundry, ladder, oracle, aurora, hellsine, cartridge, gloss, creature, manifold, leviathan, trellis, breath, voiceFilter, crusher, reverb, analogFilter, prism, repeat, fuzzgun, stages, nam, vocoder]);
}

/**
 * Open the master bus back up.
 *
 * Stop ramps the master to 0 to swallow the events Tone's lookahead had already
 * queued, and leaves it there — a timer can't restore it, because silencing a
 * voice releases it and a long-release patch would fade back in over the top.
 * But the master is also what the computer keyboard plays through, and that is
 * meant to work whether the transport runs or not: before this, every key was
 * silent once you'd pressed stop. So anything that wants to make a sound while
 * stopped asks for the bus first.
 */
export function wakeMasterBus() {
  if (state.playing) return;                       // already open
  const g = state.masterGain?.gain;
  if (!g || !state.audioCtx || g.value > 0.999) return;
  const now = state.audioCtx.currentTime;
  try {
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(1, now + 0.015);
  } catch {}
}

/**
 * Request Web MIDI access in the background — but only if a track actually
 * uses a MIDI engine (the Chrome permission prompt shouldn't appear for
 * sessions that never touch MIDI). Once granted, wire the outputs onto any
 * already-built MIDI voices. Never awaited on the play path.
 */
export function requestMidiIfNeeded() {
  if (state.midi) { wireMidiOutputs(); return; }
  const anyMidi = state.tracks.some(t => engineByKey(t.engineKey)?.type === "midi");
  if (!anyMidi) return;
  ensureMidi().then(wireMidiOutputs).catch(() => null);
}

function wireMidiOutputs() {
  if (!state.midi) return;
  for (const t of state.tracks) {
    if (t.voice?.type !== "midi") continue;
    t.voice.setChannel(t.midi.channel);
    const out = state.midi.outputs.get(t.midi.outputId);
    if (out) t.voice.setOutput(out);
  }
}

export async function ensureMidi() {
  if (state.midi || !navigator.requestMIDIAccess) return state.midi;
  state.midi = await navigator.requestMIDIAccess({ sysex: false });
  const refresh = () => {
    for (const t of state.tracks) if (engineByKey(t.engineKey)?.type === "midi") updateMidiUI(t);
  };
  state.midi.addEventListener("statechange", refresh);
  refresh();
  return state.midi;
}

/** @type {((time: number, stepDur: number) => void)|null} */
let stepHook = null;
/** One function the transport calls at the top of every step (setRecorder.js). */
export function setStepHook(fn) { stepHook = fn; }

export function silenceAllVoices() {
  const now = state.audioCtx?.currentTime ?? 0;
  for (const t of state.tracks) {
    try { t.voice?.silence(now); } catch {}
  }
}

// ---- audio bounce (WAV / WebM) ----------------------------------------
// Render the current pattern(s) by capturing live playback via a
// MediaStreamDestinationNode + MediaRecorder. Optional post-decode to 16-bit
// PCM WAV.
/**
 * Stop the transport. Idempotent — a no-op if already stopped, which is what
 * lets a jam's remote "stop" land on a peer whose local state.playing already
 * agrees without a toggle turning it back on.
 */
export async function stopPlayback() {
  if (!state.playing) return;
  const btn = document.getElementById("play");
  Tone.getTransport().stop();
  Tone.getTransport().cancel(0);
  if (state.repeatId !== null) { Tone.getTransport().clear(state.repeatId); state.repeatId = null; }
  // Fast master-gain cut. Tone synth triggerAttackRelease calls issued by the
  // last few scheduleRepeat callbacks live inside Tone's ~100 ms lookahead and
  // are already queued as native Web Audio events — stopping the Transport
  // doesn't unschedule them. Ramping master to 0 makes them inaudible so stop
  // actually stops.
  if (state.masterGain && state.audioCtx) {
    const now = state.audioCtx.currentTime;
    const g = state.masterGain.gain;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 0.02);
    } catch {}
  }
  // The gain stays down until something asks for the bus back (see
  // wakeMasterBus). Restoring it on a timer instead sounds wrong: silencing a
  // voice *releases* it, and a long-release patch would then fade back in
  // over the top of the silence you just asked for.
  silenceAllVoices();
  endLiveNotes();                                  // while the tempo and the patterns are still the take's
  holdChord(null);
  for (const t of state.tracks) t.fxRack?.clockStop();
  // The lanes let go: each field one wrote goes back to its knob (automation.js).
  for (const t of state.tracks) restoreLaneBases(t);
  state.playing = false;
  document.body.classList.remove("sq-playing");   // step input's cursor shows while stopped (style.css)
  state._transportStartTime = null;
  refreshNoiseBeds();                              // vinyl crackle follows the transport
  btn.textContent = "play";
  btn.classList.remove("is-playing");
  state.tick = 0;
  state.barTick = 0;
  for (const t of state.tracks) { t.trackTick = 0; t.speedAccum = 0; }
  window.dispatchEvent(new CustomEvent("seqbaby:transport"));   // the views' play buttons follow
  syncWakeLock();
  clearQueuedClips();
  state._arrJump = null;                              // a clip waiting for a bar that will not come
  setArrangeRecord(false);                         // recording stops with the transport, and the take lands
  paintNowIndicator();
  paintBeatIndicator(1);                           // back to 1.1, the repeat count cleared
  setStatus("stopped");
}

// A pattern switched in on a bar line starts every track from its first step.
// Patterns have lengths of their own, so a track's count carried over from the
// last one lands anywhere in the next: a two-bar pattern following a pattern
// played three times came in on its second bar. Same starting point as a play
// press (the speed < 1 accumulator included). An immediate switch from a click
// keeps counting, since it lands mid-bar.
/** One global tick of a track withheld from playing: its count moves on, nothing fires. */
function skipTrackStep(t, time, baseStepDur, lat) {
  const speed = Math.max(0.0001, t.speed ?? 1);
  t.speedAccum = (t.speedAccum ?? 0) + speed;
  let sub = 0;
  while (t.speedAccum >= 1) {
    t.speedAccum -= 1;
    const count = t.trackTick ?? 0;
    t.trackTick = count + 1;
    // The playhead still runs on a track that is muted or soloed out: it
    // shows where the track is, so it must not freeze on the step the mute
    // landed on. Not on a stopped clip or a stopped deck, which is not
    // playing at all.
    if (time != null && t.length > 0) {
      const idx = count % t.length, nowSlot = trackSlot(t);
      scheduleAtAudible(() => { if (state.playing) paintTrackNow(t, idx, nowSlot); }, time + sub * baseStepDur / speed, lat);
    }
    sub++;
  }
}

function restartTrackCounts() {
  // Where every track's count starts from now (seedFromTransport, clips.js).
  state._countOrigin = state.tick;
  // Deck B of a mix counts on its own (mix.js): the song's chain advancing
  // must not send the other deck back to its first step.
  for (const t of state.tracks) if (onDeckA(t)) restartTrackCount(t);
}

/**
 * The mode the open view wants (the play-follows-the-view rule), written when
 * it differs: the arrangement view arrange mode, the clip view the last loop
 * mode, the groove view nothing. With the recorder armed, a loop mode
 * whichever view is open. Returns true when the mode moved. Called by
 * startPlayback and, after a view switch while playing, at the next bar line.
 */
function followView() {
  const before = state.patternMode;
  if (state.arrRecord) { if (state.patternMode === "arrange") setPatternMode(state._loopMode || "repeat"); }
  else if (state.view === "arrange" && state.patternMode !== "arrange") setPatternMode("arrange");
  else if (state.view === "clips" && state.patternMode === "arrange") setPatternMode(state._loopMode || "repeat");
  return state.patternMode !== before;
}

/**
 * Start the transport from the top. Idempotent — a no-op if already playing,
 * for the same reason stopPlayback() is (see there).
 *
 * `opts.tick` starts the count somewhere other than the top — a global 16th-
 * note index rather than 0, so this screen's step 0 doesn't always coincide
 * with the moment this particular press landed. A jam uses it to land on the
 * step the room's been on all along (jam.js); solo play never passes it.
 */
export async function startPlayback(opts = {}) {
  if (state.playing) return;
  const btn = document.getElementById("play");
  // iOS: synchronously prime audio inside the click's gesture task BEFORE
  // awaiting anything else. Without this the context resume that ensureAudio
  // attempts later won't be honored on Safari.
  primeAudioForIOS();
  setStatus(`unlocking audio (ctx: ${state.audioCtx?.state || "?"})...`);
  try {
    await ensureAudio();
  } catch (err) {
    console.error("ensureAudio failed:", err);
    setStatus(`audio init failed: ${err?.message || err}`, true);
    return;
  }
  // Confirm post-unlock state on screen so a no-dev-console iPhone user can
  // tell us whether the context actually resumed.
  setStatus(`audio ready (ctx: ${state.audioCtx?.state || "?"})`);
  Tone.getTransport().bpm.value = Number(document.getElementById("bpm").value);
  // Per-track swing is applied manually in the transport loop; keep Tone's global swing disabled.
  Tone.getTransport().swing = 0;
  Tone.getTransport().swingSubdivision = "16n";

  if (state.repeatId !== null) Tone.getTransport().clear(state.repeatId);
  // Play plays what the open view shows (views.js): the arrangement view its
  // arrangement, the clip view its clips (the last repeat / chain mode). The
  // groove view keeps whatever the pattern bar says, since that is where the
  // mode button is in sight. With the recorder armed, play plays the CLIPS
  // whichever view is open: a recording is of the clips playing, and the
  // recorder is off in arrange mode. The mode is the song's, so a jam hears
  // the change as any edit.
  followView();
  state._viewSwitched = false;
  const startTick = Math.max(0, Math.floor(opts.tick ?? 0));
  state.tick = startTick;
  // Where in the bar that tick is. The bar is the active pattern's meter, not
  // a fixed 16: a 7/4 bar is 28 sixteenths, and ending it at 16 cut every
  // chained pattern off after four beats (see the bar line below).
  state.barTick = startTick % stepsPerBarForMeter(transportMeter());
  state.chainBarCount = 0;
  // A track's own trackTick runs at `speed` steps per global tick (see the
  // scheduler below); land it where it would be had it been counting from
  // the same global tick this screen is starting at, not from 0.
  // A track slower than the transport (speed < 1) starts its accumulator one
  // tick's worth short of full, so its first step fires ON the downbeat rather
  // than a tick after it: with 0 a half-speed track played every odd sixteenth.
  state._countOrigin = 0;
  for (const t of state.tracks) seedTrackCount(t, startTick);
  // Arrange mode lands in the arrangement where the tick says (clips.js),
  // from the view's start marker when this screen pressed play on its own (a
  // jam's shared beat is everyone's, and the marker is this screen's);
  // otherwise a recording armed before play writes from bar 0.
  if (state.patternMode === "arrange") seedArrangement(startTick, { startBar: opts.tick == null ? state.arrStartBar : 0 });
  else if (state.arrRecord) state.arrRecBar = 0;
  // Restore master gain — the stop branch ramps it to 0 to kill the lookahead-
  // queued tail of Tone synth events that Transport.stop() can't unschedule.
  if (state.masterGain && state.audioCtx) {
    const now = state.audioCtx.currentTime;
    const g = state.masterGain.gain;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(1, now + 0.02);
    } catch {}
  }
  state.repeatId = Tone.getTransport().scheduleRepeat((time) => {
    // Derived from the transport that is actually running the sequence, not
    // from Tone.Time("16n"). `Tone.setContext` leaves Tone's time helpers
    // resolving against a different transport than the one we schedule on, so
    // Tone.Time("16n").toSeconds() answers 0.125s — the 120bpm value — at every
    // tempo. Everything scaled by a step took that: note lengths, swing, the
    // per-step micro-timing offsets, automation ramps and arp spans. At 60bpm
    // notes came out half the length of their step; at 180 they overlapped the
    // next one.
    const baseStepDur = 60 / (Tone.getTransport().bpm.value || currentBpm()) / 4;
    // A recorded set (setRecorder.js): what was done before this step, sampled
    // while recording, written back while replaying. First, so a clip launched
    // or a track muted then is what this step plays.
    if (stepHook) { try { stepHook(time, baseStepDur); } catch (e) { console.warn(e); } }
    // null when nothing is soloed; otherwise the set that stays audible, which
    // includes whatever feeds a soloed bus (see soloAudibleTracks).
    const soloAudible = soloAudibleTracks();
    const masterSwing = Number(document.getElementById("swing")?.value) || 0;
    const lat = visualOutputLatency();
    // The repeat stage's clock (repeat.js): this step's grid time and global
    // tick, to every rack, muted or not, so a repeat lands on the same grid the
    // notes do. Unswung: the grid is the bar, not the groove.
    for (const t of state.tracks) t.fxRack?.clockStep(time, state.tick, baseStepDur);
    for (const t of state.tracks) {
      if (!t.voice) continue;
      const isBus = t.voice.type === "bus";
      // Mute and solo here mean "withhold this track's triggers", which says
      // nothing about a bus — it has none. Its lanes and its mod are the only
      // thing it contributes, and they have to keep running for the tracks
      // feeding it, so a soloed lead still arrives through its reverb. Muting a
      // bus cuts its audio instead (BusVoice.setMuted, via applyBusMute).
      // A stopped clip (clips.js: the clip view's stop, or a gap in the
      // arrangement) withholds the track exactly as mute does.
      // It keeps COUNTING, though: left frozen, a muted track came back on the
      // step it was muted on rather than the one everyone else is on.
      // Deck B of a mix that has not been started is withheld the same way.
      if (!isBus && (t._clipOff || t._leaving || t._staged || deckSilent(t))) { skipTrackStep(t); continue; }
      if (!isBus && (soloAudible ? !soloAudible.has(t) : t.muted) && !cuePlays(t)) { skipTrackStep(t, time, baseStepDur, lat); continue; }
      const speed = Math.max(0.0001, t.speed ?? 1);
      const effDur = baseStepDur / speed;
      t.speedAccum = (t.speedAccum ?? 0) + speed;
      let slot = 0; // sub-tick offset (for speed > 1, multiple steps per global tick)
      while (t.speedAccum >= 1) {
        t.speedAccum -= 1;
        const count = t.trackTick ?? 0;
        const idx = count % t.length;
        t.trackTick = count + 1;
        // Where this step actually lands: the grid slot, pushed by master swing
        // (odd steps only) and the step's own micro-nudge.
        const swingOffset = (idx % 2 === 1) ? effDur * masterSwing : 0;
        const microOffset = (t.offsets?.[idx] ?? 0) * effDur;
        const stepTime = Math.max(state.audioCtx.currentTime + 0.002,
          time + slot * effDur + swingOffset + microOffset);
        // Automation runs every step regardless of whether a note fires — at the
        // step's real time, not the bare grid time, or a swung/nudged step's lane
        // lands up to half a step early and the *previous* note hears the value.
        // Silent steps swing too, so the lane keeps the same groove as the notes.
        runAutomationForStep(t, idx, stepTime, effDur);
        // Same for the playhead: paint it when this step is AUDIBLE, so a swung
        // or nudged step lights up with its note instead of on the bare grid.
        // Also before the silent-step bail — the playhead moves on every step.
        // The `playing` guard matters because these are scheduled up to the
        // lookahead plus a swung step ahead: stop clears the highlights, and
        // without it a paint still in flight would re-light a step afterwards.
        const nowSlot = trackSlot(t);
        // Into a pattern this track has nothing in: a latched note (the
        // drone's HOLD) ends here. Only the next note lets one go, and there
        // is none, so it used to drone on through every section it was left
        // out of. Only one the sequence played: a hand-held note is left be.
        if (t._heldSlot !== nowSlot) {
          t._heldSlot = nowSlot;
          if (t._seqHeld && !liveGeneratorOf(t) && !t.steps.some(Boolean)) {
            t._seqHeld = false;
            try { t.voice.releaseHeld?.(stepTime); } catch {}
          }
        }
        scheduleAtAudible(() => { if (state.playing) paintTrackNow(t, idx, nowSlot); }, stepTime, lat);
        // A bus stops here every step: it has just run its automation, and
        // everything below this line is about firing a note.
        // What this step plays, and which of the three things decided it —
        // the written pattern, the euclid ring or the chance generator
        // (stepSource.js). The ring replaces only the step mask, so pitch,
        // chords, arps, ratchets and nudges below all still come from the
        // pattern; the dice replaces the pitch and the ratchet too, and says so
        // by handing them back on the gate.
        const pass = Math.floor(count / t.length);
        const gate = stepGateAt(t, idx, pass);
        // A weave taking turns shows the turn it is on.
        if (idx === 0 && t.weave?.on && t.weave.rule === "passes") scheduleAtAudible(() => { if (state.playing) renderStepGrid(t); }, stepTime, lat);
        if (isBus || !gate) { slot++; continue; }
        // Where the step's own fields are read: the track, or the pattern a
        // weave made (weaveUI.js), which has them all.
        const p = gate.from || t;
        // A written step may be withheld: its probability and trig condition
        // (trigCond.js), counted in passes of the pattern since the track's
        // count last started. A generator's steps are its own decisions and
        // are left alone. The lane and the playhead above ran regardless.
        if ((gate.from || !liveGeneratorOf(t)) && ((p.probs?.[idx] ?? 1) < 1 || p.conds?.[idx])
          && !stepFires({ prob: p.probs?.[idx], cond: p.conds?.[idx], pass, fill: state.fill, seed: t.id | 0, step: idx })) {
          slot++; continue;
        }
        t._seqHeld = true;
        // When this note is heard, for the track bar's flash (trackBar.js).
        scheduleAtAudible(() => { if (state.playing) t._hitAt = performance.now(); }, stepTime, lat);
        const span = gate.span;
        // A syllable written on the step (vox.js sings it in place of the
        // lyric's next one); "" lets the lyric go on.
        const word = p.words?.[idx] || "";
        // A note lasts its written step length. Voices that honor `duration`
        // (Plaits, samples, melodic synths) follow it; drum-synth recipes with
        // fixed envelopes don't.
        const duration = span * effDur;
        const hitTime = stepTime;
        // A generated hit on a step the pattern never wrote falls back to C2
        // on a drum kit, the track's last-used note otherwise — the same
        // choice the written generator makes.
        //
        // A generator that decided the PITCH is taken at its word and skips
        // `applyScale`: the chance generator's twelve semitone probabilities ARE
        // its scale, and snapping its notes to the session's would quietly
        // delete whichever faders the two disagreed about while the panel went
        // on claiming them (chance.js has the button that meets them properly).
        const root = gate.note != null
          ? gate.note
          : noteForStep(t, idx, t.euclid?.on ? euclidFallbackNote(t) : undefined, p);
        const vel = gate.vel;
        const chord = p.chords[idx] || "";
        const arp = !!(p.arps && p.arps[idx]);
        const cpx = (p.complexities && p.complexities[idx]) || 0;
        let notes = chord ? chordNotes(root, chord) : [root];
        if (chord && cpx) notes = invertChord(notes, cpx);
        const chordCount = notes.length;
        // Polyphonic extras (from the piano roll) stack on top of the chord/root.
        // Per-extra length comes from p.extraLengths; falls back to the anchor's
        // length so the simple "all the same length" stack still works.
        const extras = p.extraNotes && p.extraNotes[idx];
        const extraLens = p.extraLengths && p.extraLengths[idx];
        const extraDurs = [];
        if (Array.isArray(extras) && extras.length) {
          for (let e = 0; e < extras.length; e++) {
            const eSpan = Math.max(1, Math.min(span, (Array.isArray(extraLens) ? extraLens[e] : null) ?? span));
            const eDur  = eSpan * effDur;
            extraDurs.push(eDur);
          }
          notes = [...notes, ...extras];
        }
        // The song's chords (conductorUI.js), last: what is written is what is moved.
        notes = conductNotes(t, notes);
        const list = (t.voice.poly && !arp) ? notes : (arp ? notes : [notes[0]]);
        // and which, for the FM-1's key lights (fm1.js), until they end
        scheduleAtAudible(() => { if (state.playing) t._heard = { notes: list, vel, until: performance.now() + duration * 1000 }; }, stepTime, lat);
        const durationFor = (i) => i < chordCount ? duration : (extraDurs[i - chordCount] ?? duration);
        // Sample-based voices play longer than the step; extend the envelope sustain
        // so the ADSR actually shapes the whole sample, not just the first few ms.
        const sampleDur = (t.voice.buffer && t.voice.type === "sampler")
          ? (t.voice.buffer.duration || 0)
          : 0;
        const envDur = Math.max(duration, sampleDur);
        try { fireFilterEnv(t, hitTime, envDur); } catch (e) { console.warn(e); }
        if (arp && notes.length > 1) {
          // classic arpeggiator: rate (beats per note) × range (octaves) × direction
          const rateBeats = p.arpRates?.[idx] ?? 0.25;
          const rateSec = Math.max(0.02, rateBeats * (60 / currentBpm()));
          const range = Math.max(1, Math.min(4, p.arpRanges?.[idx] ?? 1));
          const dir = p.arpDirs?.[idx] ?? "up";
          let expanded = [];
          for (let o = 0; o < range; o++) for (const n of notes) expanded.push(n + o * 12);
          let seq;
          if (dir === "down") seq = expanded.slice().reverse();
          else if (dir === "updown") {
            seq = expanded.concat(expanded.slice(0, -1).reverse().slice(0, -1));
            if (seq.length === 0) seq = expanded;
          } else if (dir === "random") {
            seq = expanded.slice();
            for (let k = seq.length - 1; k > 0; k--) {
              const j = Math.floor(Math.random() * (k + 1));
              [seq[k], seq[j]] = [seq[j], seq[k]];
            }
          } else seq = expanded;
          // The arp runs for the note's whole written length. That's the step
          // span, not `duration` — in trigger mode `duration` is a fixed 50 ms,
          // which would collapse the whole arp to a single hit. Round the count
          // up so a length that isn't a whole number of arp notes still gets
          // filled to its end (the last note is trimmed to what's left).
          const arpSpan = span * effDur;
          const count = Math.max(1, Math.ceil(arpSpan / rateSec - 1e-6));
          for (let k = 0; k < count; k++) {
            const n = seq[k % seq.length];
            const remain = arpSpan - k * rateSec;
            const noteDur = Math.max(0.01, Math.min(rateSec, remain) * 0.92);
            // the step's syllable (a vox's `words`) on the arp's first note only
            try { t.voice.hit(n, hitTime + k * rateSec, noteDur, vel, { word: k === 0 ? word : "", stack: notes.length }); } catch (e) { console.warn(e); }
            t.fxRack?.notes([n], hitTime + k * rateSec);
          }
        } else {
          const sd = t.sampleDefaults || {};
          // Non-sampler voices still get the step's written span — the silverbox
          // reads it to tell a tie (slides into the next note) from a plain step.
          const sampleOpts = (t.voice.type !== "sampler")
            // `stack`: how many notes the step wrote (trellis.js).
            ? { span, word, stack: list.length }
            : {
                startOffset: sd.start ?? 0,
                endOffset:   sd.end   ?? 1,
                fadeIn:      sd.fadeIn  ?? 0,
                fadeOut:     sd.fadeOut ?? 0,
                loopMode:    sd.loopMode ?? "off",
                playMode:    sd.play,
                pitchBase:   t.isDrumKit ? 36 : 60,
                isDrumKit:   t.isDrumKit,
                // Propagate the time-sync mode so the voice can re-fit the rate
                // to the trimmed slice (1× bpm should fit a bar whether the
                // user plays the whole buffer or a quarter of it).
                sampleSpeedMode: t.sampleSpeedMode,
                pitchLocked: t.pitchLock !== false,
                pitchShift: samplePitchMode(t) === "shift",
              };
          const ratchet = Math.max(1, Math.min(8, Math.round(gate.ratchet ?? p.ratchets?.[idx] ?? 1)));
          // A strum spreads the stack in time, each note starting later and
          // all of them ending where the block chord would have.
          const strum = strumOffsets(list, p.strums?.[idx], ratchet > 1 && !chord ? duration / ratchet : duration);
          // the vocoder's carrier takes the step's notes (FXRack.notes)
          t.fxRack?.notes(list, hitTime);
          if (ratchet > 1 && !chord) {
            // retrigger the single note N times evenly across the step
            const sub = duration / ratchet;
            // Each retrigger is its own note, tie or not — otherwise the silverbox
            // would read a tied step's repeats as one long slide and swallow them.
            const ratchetOpts = (t.voice.type !== "sampler") ? { span: 1, word, stack: list.length } : sampleOpts;
            for (let r = 0; r < ratchet; r++) {
              for (let i = 0; i < list.length; i++) {
                try { t.voice.hit(list[i], hitTime + r * sub + strum[i], Math.max(0.01, sub * 0.92 - strum[i]), vel, ratchetOpts); } catch (e) { console.warn(e); }
              }
            }
          } else {
            for (let i = 0; i < list.length; i++) {
              try { t.voice.hit(list[i], hitTime + strum[i], Math.max(0.01, durationFor(i) - strum[i]), vel, sampleOpts); } catch (e) { console.warn(e); }
            }
          }
        }
        slot++;
      }
    }
    // Paint at the time the audio actually reaches the speakers, not when the
    // graph renders it (see visualOutputLatency + scheduleAtAudible above).
    // The step playheads are scheduled per track inside the loop above, on each
    // step's own swung/nudged time. The beat indicator stays on the bare grid:
    // it marks quarters, which land on even 16ths and never swing.
    // Snapshot the tick now — it advances before the deferred paint fires.
    const globalTickSnap = state.tick;
    // ...and which repeat this step's bar is, before the bar line below moves
    // the count on (beat.js: the dial shows it under the beat).
    const repSnap = repeatReadout(stepsPerBarForMeter(transportMeter()));
    // `_nowTick` is the tick being HEARD, for anything that draws a position
    // against the song (the arrangement view's playhead) rather than a step.
    scheduleAtAudible(() => { if (!state.playing) return; state._nowTick = globalTickSnap; paintBeatIndicator(globalTickSnap, repSnap); }, time, lat);
    // The bar line comes from the scene's meter: its length in sixteenths (16
    // in 4/4, 28 in 7/4, 14 in 7/8), or the ruler's (slot 0) in arrange mode.
    // The metronome clicks on its beats and accents its downbeat.
    const meter = transportMeter();
    const barLen = stepsPerBarForMeter(meter);
    const barTick = state.barTick ?? 0;
    if (state.metronome && barTick % stepsPerBeatForMeter(meter) === 0) fireMetronome(time, barTick === 0);
    state.tick++;
    state.barTick = barTick + 1 >= barLen ? 0 : barTick + 1;
    const barLine = state.barTick === 0;
    // Recording the arrangement (clips.js): what each track played this bar,
    // written before any switch below so the slot written is the one heard.
    if (barLine && state.arrRecord) recordArrangementBar();
    // Deck B of a mix (mix.js): its start, its queued scene and its own
    // chain, on the same bar line.
    // The playlist's automix (automix.js): counts the song's bars and asks
    // for the fade to the next one on a bar line, before mixStep reads it.
    automixStep(barLine);
    if (state.mix) mixStep(time + baseStepDur, barLine);
    // A view opened while playing takes the transport with it here (views.js
    // raised the flag): into arrange mode, the arrangement is seeded from the
    // start marker at this bar line, as a play press would seed it.
    // Seeded here, the arrangement is already on the bar it starts from, so
    // this bar line does not also advance it (that started it a bar late).
    let arrSeeded = false;
    if (barLine && state._viewSwitched) {
      state._viewSwitched = false;
      if (followView() && state.patternMode === "arrange") {
        seedArrangement(state.tick, { startBar: state.arrStartBar, deferUi: true, fromHere: true });
        arrSeeded = true;
      }
    }
    // Clips queued for the end of their track's pattern (the clip view's
    // click) land on the bar line it comes round on, whatever the switch
    // setting. The arrangement decides for itself.
    if (barLine && state.patternMode !== "arrange") commitPhraseClips();
    if (state.patternMode === "arrange" && barLine) {
      // The arrangement decides every track's pattern at every bar line
      // (clips.js); the scene queue and the chain have no say in this mode.
      if (!arrSeeded) advanceArrangement();
    } else if (state.queuedPattern !== null && barLine && state._queueOnPattern) {
      // Queued for when the pattern comes round (the mix view's click on a
      // pattern number, mix.js): held past bar lines until it does, then
      // committed like any queued switch, and the chain sits this bar out
      // (the count it would add to is the new pattern's first).
      if (patternLine({ queue: false })) {
        switchPattern(state.queuedPattern, { deferUi: true });
        restartTrackCounts();
        return;
      }
    } else if (state.patternSwitchMode === "finish" && state.queuedPattern !== null && barLine) {
      // manual pattern queue: when switch-mode is "finish" and the user queued a
      // different pattern, commit at the next bar boundary. Synchronous, NOT
      // deferred to the audible moment: this callback runs ~lookAhead ahead of
      // the speakers, and the next callback (the new bar's first step) must read
      // the switched pattern's data or it plays the old pattern's opening steps.
      switchPattern(state.queuedPattern, { deferUi: true });
      restartTrackCounts();
    } else if (state.patternSwitchMode === "finish" && barLine) {
      // Clips waiting on single tracks (clips.js). The scene queue above wins
      // when both are set: switchPattern clears the per-track queue.
      commitQueuedClips();
    }
    // pattern chaining: advance at bar boundaries in chain mode, or round the
    // loop range in repeat mode (loopRange), respecting per-pattern repeats
    // Deck A stopped from the mix view (state.mix.aOff) holds its place: its
    // chain does not run on while nothing of it is heard.
    if ((state.patternMode === "chain" || loopRange()) && barLine && !state.mix?.aOff) {
      state.chainBarCount++;
      const needed = Math.max(1, state.patternRepeats[state.activePattern] ?? 1);
      if (state.chainBarCount >= needed) {
        state.chainBarCount = 0;
        const next = nextChainPattern(state.activePattern);
        if (next >= 0 && next !== state.activePattern) {
          switchPattern(next, { deferUi: true }); // synchronous — same reasoning as the manual queue above
          restartTrackCounts();
        }
      }
    }
  }, "16n");

  // Start with offset 0 — the explicit offset is the canonical way to rewind,
  // avoiding the stop/cancel/position dance which in Tone 15 can leave the
  // first events unscheduled. The lead keeps the first "16n" callbacks from
  // landing at `time < currentTime` (the Math.max clamp above would otherwise
  // pile their hits onto one instant, making the first bar unplayable).
  //
  // The lead is adaptive: when the output pipeline only just started running
  // (first-ever play, and the play click itself was the unlocking gesture),
  // macOS Core Audio drops the first fraction of a second of DAC output while
  // the device spins up — the context clock advances but nothing is audible,
  // so a 100 ms lead lands the opening notes inside the drop window ("playhead
  // moves, no sound"). Give a cold output a longer runway; warm starts (the
  // usual case — init()'s first-gesture unlock resumed the context long before
  // play, and the keep-alive node holds the device open) keep the snappy 0.1 s.
  if (!state._outputRunningSince && state.audioCtx.state === "running") {
    state._outputRunningSince = performance.now();
  }
  const outputAgeMs = performance.now() - (state._outputRunningSince ?? performance.now());
  const lead = outputAgeMs < 1500 ? 0.5 : 0.1;
  // Where bar 1 beat 1 lands on the audio clock. A euclid-shaped LFO hangs its
  // ring off this so the rhythm it plays is the same rhythm the sequencer is
  // (see euclidOrigin in lfo.js) — a sine drifting against the beat is a
  // texture, a gate pattern drifting against it is a mistake.
  state._transportStartTime = state.audioCtx.currentTime + lead;
  Tone.getTransport().start(`+${lead}`, 0);
  state.playing = true;
  document.body.classList.add("sq-playing");
  refreshNoiseBeds();                                // vinyl crackle follows the transport
  btn.textContent = "stop";
  btn.classList.add("is-playing");
  window.dispatchEvent(new CustomEvent("seqbaby:transport"));   // the views' play buttons follow
  syncWakeLock();
  setStatus("playing");
}

/** The play button's own action: whichever of the two applies right now. */
export async function togglePlay() {
  if (state.playing) return stopPlayback();
  return startPlayback();
}

/**
 * The effective MIDI note a step will play (respecting drum-kit defaults).
 * @param {Track} t @param {number} idx
 * @param {number} [fallback] @param {Record<string, any[]>} [from] the pattern to read, a weave's when it has one
 * @returns {number}
 */
export function noteForStep(t, idx, fallback, from = t) {
  const dflt = fallback ?? engineByKey(t.engineKey)?.defaultNote ?? 60;
  const raw = from.notes[idx];
  let n;
  if (typeof raw === "number" && Number.isFinite(raw)) n = raw;
  else if (typeof raw === "string") { const m = nameToMidi(raw); n = m != null ? m : dflt; }
  else n = dflt;
  // Deck B of a mix (mix.js) plays in its own song's scale, not the session's.
  return applyScale(n, t._deck ? (deckOf(t)?.scale || undefined) : undefined);
}

// ---- prompting ---------------------------------------------------------


// ---- screen wake lock ----------------------------------------------------
// A phone dims and sleeps after its timeout whatever is playing, and asleep
// the audio stops. While the transport runs the screen is held on with the
// Screen Wake Lock API; stopping lets it go. The browser drops a lock on its
// own when the page is hidden, so it is asked for again on coming back.
// Unsupported browsers, or a refusal (low battery mode), just sleep as before.
let wakeLock = null;
let wakeWatch = false;
function syncWakeLock() {
  if (!("wakeLock" in navigator)) return;
  if (!wakeWatch) {
    wakeWatch = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") syncWakeLock();
    });
  }
  if (state.playing && document.visibilityState === "visible") {
    if (wakeLock && !wakeLock.released) return;
    navigator.wakeLock.request("screen").then((lock) => {
      if (!state.playing) { lock.release().catch(() => {}); return; }
      wakeLock = lock;
    }).catch(() => {});
  } else if (!state.playing && wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }
}
