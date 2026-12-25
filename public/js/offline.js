// The engine on an OfflineAudioContext: a render faster than real time.
//
// A bounce used to be a recording of the studio playing (MediaRecorder, an
// opus stream decoded back to PCM): as long as the song, lossy, and with the
// codec's padding on the front. Rendering offline was ruled out because the
// engine is not a graph that can be handed to Tone.Offline: the transport
// schedules a lookahead at a time, the setter LFOs, the lanes and the granular
// voices run on timers and animation frames, and the worklets take their notes
// as messages a few steps ahead.
//
// So nothing is rebuilt. A SECOND engine is booted in a hidden frame
// (`/studio?embed&offline=<seconds>`, bounce.js) with an OfflineAudioContext
// where the studio has an AudioContext, and it is driven a slice at a time:
//
//   render 512 frames ─▶ suspend ─▶ move the virtual clock to the audio time,
//   run the timers and animation frames that came due, tick Tone's clock so
//   the transport schedules the next lookahead ─▶ resume ─▶ ...
//
// Every timer the engine sets (setTimeout, setInterval, requestAnimationFrame,
// requestIdleCallback) and performance.now() are replaced, for the length of
// the render, by ones that run on AUDIO time. The engine cannot tell: a 250ms
// timer fires 250ms of audio later, however fast the audio is being made.
//
// The destination has a pair of channels for the master and a pair for each
// stem asked for, so one pass gives the mix and its stems.
//
// Needs OfflineAudioContext.suspend (Chrome, Edge, Safari). Where it is
// missing, or when anything here fails, bounce.js records in real time as it
// always did.
import { state, switchPattern } from "./state.js";

const STEP_FRAMES = 512;          // a slice: 10.7ms at 48k, well inside the lookahead
const LEAD = 0.1;                 // the transport's warm start lead (transport.js)
export const OFFLINE_MAX_CHANNELS = 32;

/** What `?offline=` asks for, or null in an ordinary studio. */
export function offlineSpec() {
  let q;
  try { q = new URLSearchParams(location.search); } catch { return null; }
  if (!q.has("offline")) return null;
  const seconds = Math.max(1, Math.min(3600, Number(q.get("offline")) || 0));
  const sampleRate = Math.max(22050, Math.min(96000, Number(q.get("sr")) || 48000));
  const channels = Math.max(2, Math.min(OFFLINE_MAX_CHANNELS, Math.floor(Number(q.get("ch")) || 2)));
  return { seconds, sampleRate, channels };
}

export function canRenderOffline() {
  return typeof OfflineAudioContext !== "undefined" && typeof OfflineAudioContext.prototype.suspend === "function";
}

// Loads still in flight: a sample fetched or decoded after the render began
// would arrive at no particular audio time, so the render waits for quiet.
let pending = 0;
let lastLoad = 0;
function watchLoads(ctx) {
  const realFetch = window.fetch.bind(window);
  const settle = (p) => { pending++; const done = () => { pending--; lastLoad = Date.now(); }; p.then(done, done); return p; };
  window.fetch = (...a) => settle(realFetch(...a));
  const realDecode = ctx.decodeAudioData.bind(ctx);
  ctx.decodeAudioData = (...a) => {
    const p = realDecode(...a);
    return p && typeof p.then === "function" ? settle(p) : p;
  };
}

/**
 * Make the offline context and bind Tone to it. Called from init() in place
 * of `new AudioContext`. Tone's own clock is switched off ("offline"): the
 * render loop below ticks it.
 */
export function makeOfflineContext(spec) {
  const length = Math.ceil(spec.seconds * spec.sampleRate);
  const raw = new OfflineAudioContext({ numberOfChannels: spec.channels, length, sampleRate: spec.sampleRate });
  state.offline = spec;
  watchLoads(raw);
  const wrapped = new Tone.Context({ context: raw, clockSource: "offline", lookAhead: 0.15 });
  Tone.setContext(wrapped, true);
  return raw;
}

// ---- the virtual clock ----------------------------------------------------
const real = {};
let vnow = 0;                     // ms, what performance.now() answers
let vbase = 0;
let seq = 0;
const VID = 0x40000000;           // virtual ids sit above any real timer id
const timers = new Map();         // id -> { at, fn, every }
let frames = new Map();           // id -> fn, the animation frames waiting
let nextFrameAt = 0;

function installClock() {
  real.setTimeout = window.setTimeout.bind(window);
  real.clearTimeout = window.clearTimeout.bind(window);
  real.setInterval = window.setInterval.bind(window);
  real.clearInterval = window.clearInterval.bind(window);
  real.raf = window.requestAnimationFrame.bind(window);
  real.caf = window.cancelAnimationFrame.bind(window);
  vbase = performance.now();
  vnow = vbase;
  nextFrameAt = vnow;
  const add = (fn, ms, every, args) => {
    if (typeof fn !== "function") return 0;
    const id = VID + (++seq);
    const d = Math.max(0, Number(ms) || 0);
    timers.set(id, { at: vnow + d, fn: args.length ? () => fn(...args) : fn, every: every ? Math.max(1, d) : 0, n: seq });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, false, args);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, true, args);
  const clear = (realClear) => (id) => { if (id >= VID) timers.delete(id); else realClear(id); };
  window.clearTimeout = clear(real.clearTimeout);
  window.clearInterval = clear(real.clearInterval);
  window.requestAnimationFrame = (fn) => { const id = VID + (++seq); frames.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { if (id >= VID) frames.delete(id); else real.caf(id); };
  window.requestIdleCallback = (fn) => add(() => fn({ didTimeout: false, timeRemaining: () => 5 }), 1, false, []);
  window.cancelIdleCallback = (id) => timers.delete(id);
  try { Object.defineProperty(performance, "now", { configurable: true, value: () => vnow }); } catch {}
}

const guard = (fn, a) => { try { fn(a); } catch (e) { console.warn("offline timer", e); } };

/** Move the clock to an audio time, running what came due on the way, in order. */
function advance(audioTime) {
  const target = vbase + audioTime * 1000;
  for (let laps = 0; laps < 20000; laps++) {
    let due = null, dueId = 0;
    for (const [id, t] of timers) if (t.at <= target && (!due || t.at < due.at || (t.at === due.at && t.n < due.n))) { due = t; dueId = id; }
    const frameDue = frames.size && nextFrameAt <= target;
    if (!due && !frameDue) break;
    if (frameDue && (!due || nextFrameAt <= due.at)) {
      vnow = Math.max(vnow, nextFrameAt);
      nextFrameAt += 1000 / 60;
      const batch = frames; frames = new Map();
      for (const fn of batch.values()) guard(fn, vnow);
      continue;
    }
    vnow = Math.max(vnow, due.at);
    if (due.every) due.at += due.every; else timers.delete(dueId);
    guard(due.fn);
  }
  if (!frames.size && nextFrameAt < target) nextFrameAt = target;
  vnow = target;
}

// A turn of the real event loop: promise continuations, messages from the
// worklets, a load landing. A MessageChannel, since a real setTimeout(0)
// is clamped to 4ms once nested and there are thousands of these.
const chan = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
let chanWaiter = null;
if (chan) chan.port1.onmessage = () => { const r = chanWaiter; chanWaiter = null; r?.(); };
const breathe = () => new Promise((r) => { if (!chan) return Promise.resolve().then(r); chanWaiter = r; chan.port2.postMessage(0); });
const realSleep = (ms) => new Promise((r) => (real.setTimeout || window.setTimeout)(r, ms));

async function loadsQuiet(maxMs = 20000) {
  const t0 = Date.now();
  await realSleep(60);
  while (Date.now() - t0 < maxMs) {
    if (pending <= 0 && Date.now() - lastLoad > 250) return true;
    await realSleep(50);
  }
  return false;
}

/**
 * Render a session. Runs in the offline frame only: it replaces the engine's
 * session and uses up its context.
 *
 * @param {object} session a serialized song
 * @param {{ seconds: number, tail?: number, pattern?: number|null, stems?: number[], onProgress?: (done: number) => void }} opts
 *   `seconds` is how long the transport runs; `tail` how much longer the
 *   render goes on after the last step (releases, reverb); `pattern` a slot
 *   to hold (the session's mode is left as it comes otherwise); `stems` the
 *   session's track indices to give a channel pair each.
 * @returns {Promise<{ buffer: AudioBuffer, start: number, frames: number, stems: number[] } | { error: string }>}
 */
export async function renderOffline(session, opts = {}) {
  const spec = state.offline;
  const raw = state.audioCtx;
  if (!spec || !raw) return { error: "not an offline engine" };
  if (state._offlineUsed) return { error: "this engine has rendered already" };
  state._offlineUsed = true;
  try {
    const [{ applySet }, { ensureAudio, startPlayback }, { speakersOff }, { liveTracks }] = await Promise.all([
      import("./session.js"), import("./transport.js"), import("./cue.js"), import("./measure.js"),
    ]);
    applySet(session);
    if (Number.isInteger(opts.pattern)) switchPattern(opts.pattern);
    await ensureAudio();
    // A guitar's or a bass's amp captures arrive by a dynamic import: have
    // them in before the first note, or the opening bars play the stand-in.
    if ((session.tracks || []).some((t) => t?.engineKey === "dm:guitar")) { try { await import("./namAmps.js"); } catch {} }
    if ((session.tracks || []).some((t) => t?.engineKey === "dm:bass")) { try { await import("./namBassAmps.js"); } catch {} }
    await loadsQuiet();
    await realSleep(150);

    // The master on channels 1/2 and each stem on a pair of its own. A
    // splitter reads its input as discrete channels, so everything is folded
    // to stereo first (cue.js's `multi` wiring, for its reason).
    speakersOff();
    const dest = raw.destination;
    const chans = spec.channels;
    dest.channelCount = chans; dest.channelCountMode = "explicit"; dest.channelInterpretation = "discrete";
    const merger = raw.createChannelMerger(chans);
    merger.connect(dest);
    const pair = (node, at) => {
      const st = raw.createGain();
      st.channelCount = 2; st.channelCountMode = "explicit"; st.channelInterpretation = "speakers";
      const sp = raw.createChannelSplitter(2);
      node.connect(st); st.connect(sp);
      sp.connect(merger, 0, at); sp.connect(merger, 1, at + 1);
    };
    pair(state.masterLimiter || state.masterGain, 0);
    const live = liveTracks(session);
    const stems = [];
    for (const i of opts.stems || []) {
      const out = live[i]?.fxRack?.output;
      if (!out || 2 + stems.length * 2 + 2 > chans) continue;
      // Tone nodes and native ones both: Tone.connect takes either.
      const tap = raw.createGain();
      Tone.connect(out, tap);
      pair(tap, 2 + stems.length * 2);
      stems.push(i);
    }

    const sr = raw.sampleRate;
    const seconds = Math.max(0.1, Number(opts.seconds) || 1);
    const tail = Math.max(0, Number(opts.tail) || 0);
    const total = raw.length / sr;

    installClock();
    state._outputRunningSince = -1e12;            // a warm output: the short start lead
    await startPlayback();
    if (!state.playing) return { error: "it would not play" };
    // Where bar 1 beat 1 lands, as the transport's own clock has it.
    const tctx = Tone.getContext();
    const transport = Tone.getTransport();
    let start = null;
    transport.scheduleOnce((t) => { if (start == null) start = t; }, 0);
    tctx.emit("tick");
    if (start == null) start = tctx.lookAhead + LEAD;
    const end = start + seconds;
    // The last step has played: the transport stops, and nothing is cut, so
    // what is ringing rings into the tail.
    transport.stop(end - 0.0005);
    if (end + tail > total) return { error: "the render is longer than its context" };

    const step = STEP_FRAMES / sr;
    const last = end + tail;
    let at = step;
    let failed = null;
    let laps = 0;
    const onSlice = async () => {
      try {
        advance(raw.currentTime);
        tctx.emit("tick");
        await breathe();
        if ((++laps & 31) === 0) { try { opts.onProgress?.(Math.min(1, raw.currentTime / last)); } catch {} }
      } catch (e) { failed = e; }
      at += step;
      // past the tail nothing more needs driving: the rest renders through
      if (at < last + step && at < total - step) raw.suspend(at).then(onSlice);
      raw.resume();
    };
    raw.suspend(at).then(onSlice);
    const buffer = await raw.startRendering();
    if (failed) return { error: String(failed?.message || failed) };
    const startFrame = Math.max(0, Math.round(start * sr));
    const frameCount = Math.min(buffer.length - startFrame, Math.round((seconds + tail) * sr));
    return { buffer, start: startFrame, frames: frameCount, stems };
  } catch (e) {
    console.error("offline render failed", e);
    return { error: String(e?.message || e) };
  }
}
