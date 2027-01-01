import { speakersOff, speakersOn } from "./cue.js";
import { PATTERN_COUNT } from "./constants.js";
import { arrangementBars } from "./arrangement.js";
import { patternMeter, stepsPerBarForMeter, transportMeter } from "./meter.js";
import { setStatus } from "./dom.js";
import { currentBpm } from "./lfo.js";
import { serializeSet, suggestSetName } from "./session.js";
import { isPatternNonEmpty, state, switchPattern } from "./state.js";
import { setPatternMode } from "./patternBar.js";
import { ensureAudio, togglePlay } from "./transport.js";
import { OFFLINE_MAX_CHANNELS, canRenderOffline } from "./offline.js";

// ---- the offline render (offline.js) ---------------------------------------
// A bounce is rendered, not recorded: a second engine in a hidden frame on an
// OfflineAudioContext plays the SONG (the serialized session, so not a mix
// deck or the master fx bus, which are the desk's) faster than real time, and
// what comes back is the PCM itself. The studio is not touched: it can go on
// playing. The real-time recording below is the fallback.

const TAIL_SECONDS = 4;           // how long a ring-out may last before it is cut
const STEMS_PER_PASS = (OFFLINE_MAX_CHANNELS - 2) / 2;

/**
 * What a bounce plays and for how long: the session to hand the render, the
 * pattern it holds (pattern mode) or starts on, and the seconds the transport
 * runs. `mode` "pattern" is the scene's pattern, once round; "song" the chain
 * of non-empty patterns, or the arrangement in arrange mode.
 */
export function planBounce(mode = "pattern", pattern = null) {
  const session = serializeSet();
  const bpm = Number(session.bpm) || currentBpm();
  const stepSec = 60 / bpm / 4;
  if (mode !== "song") {
    const slot = Number.isInteger(pattern) && pattern >= 0 && pattern < PATTERN_COUNT ? pattern : state.activePattern;
    const perBar = stepsPerBarForMeter(patternMeter(slot));
    let steps = perBar;
    for (const t of session.tracks || []) {
      if (t.engineKey === "bus") continue;
      const p = t.patterns?.[slot];
      const live = t.euclid?.on || t.chance?.on || t.weave?.on;
      if (!p || !(live || p.steps?.some(Boolean))) continue;
      steps = Math.max(steps, (p.steps?.length || perBar) / (t.speed > 0 ? t.speed : 1));
    }
    const bars = Math.max(1, Math.ceil(steps / perBar - 1e-9));
    return { session: { ...session, patternMode: "repeat" }, pattern: slot, bars, seconds: bars * perBar * stepSec, bpm };
  }
  if (session.patternMode === "arrange") {
    const bars = Math.max(1, arrangementBars(state.tracks));
    return { session, pattern: null, bars, seconds: bars * stepsPerBarForMeter(transportMeter()) * stepSec, bpm };
  }
  let bars = 0, steps = 0, first = null;
  for (let i = 0; i < PATTERN_COUNT; i++) {
    if (!isPatternNonEmpty(i)) continue;
    if (first == null) first = i;
    const n = Math.max(1, state.patternRepeats?.[i] ?? 1);
    bars += n;
    steps += n * stepsPerBarForMeter(patternMeter(i));
  }
  if (first == null) { first = state.activePattern; bars = 1; steps = stepsPerBarForMeter(patternMeter(first)); }
  return { session: { ...session, patternMode: "chain" }, pattern: first, bars, seconds: steps * stepSec, bpm };
}

/** The tracks that go straight to the master: the stems that sum to the mix. */
function stemTracks(session) {
  const out = [];
  (session.tracks || []).forEach((t, i) => { if (!(Number.isInteger(t.outIndex) && t.outIndex >= 0)) out.push(i); });
  return out;
}

function offlineFrame(seconds, channels, sampleRate) {
  return new Promise((resolve, reject) => {
    const f = document.createElement("iframe");
    f.src = `${location.pathname}?embed&offline=${seconds.toFixed(3)}&sr=${sampleRate}&ch=${channels}`;
    f.title = "audio render";
    f.tabIndex = -1;
    f.setAttribute("aria-hidden", "true");
    // off screen but laid out at a desktop size (app/enginePlayer.ts)
    Object.assign(f.style, { position: "fixed", left: "-10000px", top: "0", width: "1024px", height: "768px", border: "0", opacity: "0", pointerEvents: "none" });
    const t0 = Date.now();
    const poll = setInterval(() => {
      let api = null;
      try { api = f.contentWindow?.seqbaby; } catch {}
      if (api?.renderOffline && api.state?.offline && api.state.tracks?.length) { clearInterval(poll); resolve({ frame: f, api }); }
      else if (Date.now() - t0 > 60000) { clearInterval(poll); f.remove(); reject(new Error("the render engine did not load")); }
    }, 100);
    document.body.appendChild(f);
  });
}

/**
 * Render a plan offline. One pass gives the master and up to fifteen stems;
 * more stems are more passes.
 * @returns {Promise<{ sampleRate: number, frames: number, master: Float32Array[], stems: { index: number, name: string, data: Float32Array[] }[] }>}
 */
export async function renderPlan(plan, { stems = false, tail = 0, onProgress } = {}) {
  if (!canRenderOffline()) throw new Error("this browser cannot render offline");
  const sampleRate = state.audioCtx?.sampleRate || 48000;
  const want = stems ? stemTracks(plan.session) : [];
  const passes = [];
  for (let i = 0; i === 0 || i < want.length; i += STEMS_PER_PASS) passes.push(want.slice(i, i + STEMS_PER_PASS));
  const out = { sampleRate, frames: 0, master: null, stems: [] };
  for (let pi = 0; pi < passes.length; pi++) {
    const idx = passes[pi];
    const { frame, api } = await offlineFrame(plan.seconds + tail + 1.5, 2 + idx.length * 2, sampleRate);
    try {
      const r = await api.renderOffline(plan.session, {
        seconds: plan.seconds, tail, pattern: plan.pattern, stems: idx,
        onProgress: (d) => onProgress?.((pi + d) / passes.length),
      });
      if (!r || r.error) throw new Error(r?.error || "the render failed");
      // copied out of the frame's buffer: the frame goes when this returns
      const take = (c) => r.buffer.getChannelData(c).slice(r.start, r.start + r.frames);
      if (!out.master) { out.master = [take(0), take(1)]; out.frames = r.frames; }
      r.stems.forEach((ti, k) => out.stems.push({ index: ti, name: plan.session.tracks[ti]?.name || `track ${ti + 1}`, data: [take(2 + k * 2), take(3 + k * 2)] }));
    } finally {
      frame.remove();
    }
  }
  return out;
}

/** Where a ring-out has died away: the last frame over -60dB, plus a breath. */
function ringEnd(chans, from, sr) {
  let last = from;
  for (const d of chans) for (let i = d.length - 1; i > last; i--) if (d[i] > 1e-3 || d[i] < -1e-3) { last = i; break; }
  return Math.min(chans[0].length, last + Math.round(sr * 0.05));
}

/** 16-bit PCM WAV from channel arrays, the first `frames` of them, the end faded. */
export function wavFromChannels(chans, sr, frames = chans[0].length, fadeMs = 3) {
  const ch = chans.length;
  const n = Math.min(frames, chans[0].length);
  const ab = new ArrayBuffer(44 + n * ch * 2);
  const dv = new DataView(ab);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  str(0, "RIFF"); dv.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE"); str(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  str(36, "data"); dv.setUint32(40, n * ch * 2, true);
  const fade = Math.min(n, Math.round(sr * fadeMs / 1000));
  let off = 44;
  for (let i = 0; i < n; i++) {
    const g = i >= n - fade ? (n - 1 - i) / fade : 1;
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i] * g));
      dv.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7FFF, true);
      off += 2;
    }
  }
  return new Uint8Array(ab);
}

// A zip with nothing compressed (WAVs barely compress): enough to hand a
// mix and its stems over as one download.
let crcTable = null;
function crc32(u8) {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true);
    head.setUint32(14, crc, true); head.setUint32(18, f.data.length, true); head.setUint32(22, f.data.length, true);
    head.setUint16(26, name.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, f.data.length, true); cen.setUint32(24, f.data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), name, f.data);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

const safeName = (s) => String(s || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim().slice(0, 60) || "track";

/**
 * A plan rendered to files: the mix, and with `stems` each stem that made a
 * sound. `tail` lets the last notes ring out (cut where they have died away);
 * without it the file is exactly the bars, which is what a loop wants.
 * @returns {Promise<{ files: { name: string, data: Uint8Array }[], seconds: number }>}
 */
export async function renderFiles(plan, { stems = false, tail = false, stem = "bounce", onProgress } = {}) {
  const r = await renderPlan(plan, { stems, tail: tail ? TAIL_SECONDS : 0, onProgress });
  const body = Math.min(r.frames, Math.round(plan.seconds * r.sampleRate));
  const all = [r.master, ...r.stems.map((s) => s.data)];
  const frames = tail ? ringEnd(all.flat(), body, r.sampleRate) : body;
  const files = [{ name: `${stem}.wav`, data: wavFromChannels(r.master, r.sampleRate, frames, tail ? 30 : 3) }];
  const used = new Set();
  for (const s of r.stems) {
    let peak = 0;
    for (const d of s.data) for (let i = 0; i < frames; i += 7) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    if (peak < 1e-4) continue;                      // a track that made no sound is not a stem
    let name = `${String(s.index + 1).padStart(2, "0")} ${safeName(s.name)}`;
    while (used.has(name)) name += " 2";
    used.add(name);
    files.push({ name: `${stem} stems/${name}.wav`, data: wavFromChannels(s.data, r.sampleRate, frames, tail ? 30 : 3) });
  }
  return { files, seconds: frames / r.sampleRate };
}

export async function bounceAudio({ mode = "pattern", bars = 1, format = "wav", chainWhole = false, filename = null, fileStem = "bounce", stems = false, tail = false } = {}) {
  const name = ((filename && filename.trim()) || `seqbaby-${fileStem}-${Date.now()}`).replace(/\.(wav|webm|mp4|zip)$/i, "");
  if (canRenderOffline()) {
    const plan = planBounce(mode);
    const progress = openBounceProgressDialog({ bars: plan.bars, format: stems ? "wav + stems" : "wav" });
    try {
      const { files } = await renderFiles(plan, { stems, tail, stem: name, onProgress: (d) => progress.setProgress(d) });
      progress.close();
      if (files.length === 1) downloadBlob(new Blob([files[0].data], { type: "audio/wav" }), files[0].name);
      else downloadBlob(zipStore(files), `${name}.zip`);
      return;
    } catch (err) {
      // the recording below is slower and lossier, and still a file
      console.warn("offline render failed, recording instead:", err);
      progress.close();
    }
  }
  return bounceRealtime({ bars, format, chainWhole, filename, fileStem });
}

// ---- rendered on the server, for a link (workers/bounceJob.ts) -------------
// The same render in the Worker's own browser: the file is kept a day behind
// a link, and mailed to the account. Signed in only.
export async function bounceOnServer({ mode = "pattern", filename = null, stems = false, tail = false, onDismiss } = {}) {
  const plan = planBounce(mode);
  // Closing it leaves the render going: the link still comes up when it is done.
  const progress = openBounceProgressDialog({ bars: plan.bars, format: "a link", onDismiss: () => onDismiss?.() });
  progress.setStatus("sending the song…", 0.05);
  try {
    const res = await fetch("/api/bounce", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ session: serializeSet(), mode, pattern: plan.pattern ?? state.activePattern, stems, tail, name: filename || suggestBounceFilename() }),
    });
    const job = await res.json().catch(() => ({}));
    if (!res.ok || !job.id) throw new Error(job.error || `the server said ${res.status}`);
    progress.setStatus("rendering on the server: this can be closed, the link is mailed to you too", 0.15);
    const t0 = Date.now();
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000));
      if (Date.now() - t0 > 12 * 60 * 1000) throw new Error("the render is taking too long");
      const st = await fetch(`/api/bounce/status?id=${job.id}&t=${job.token}`).then((r) => r.json()).catch(() => null);
      if (!st) continue;
      if (st.status === "error") throw new Error(st.error || "the render failed");
      if (st.status === "done" && st.url) { progress.close(); return showBounceLink(new URL(st.url, location.origin).toString(), st); }
      progress.setStatus("rendering on the server: this can be closed, the link is mailed to you too", Math.min(0.9, 0.15 + (Date.now() - t0) / 240000));
    }
  } catch (err) {
    progress.close();
    throw err;
  }
}

function showBounceLink(url, st) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const mb = st.size ? ` · ${(st.size / 1048576).toFixed(1)}MB` : "";
    overlay.innerHTML = `
      <div class="sq-modal" role="dialog" aria-modal="true">
        <div class="sq-modal__title">rendered: ${esc(st.name || "your file")}${mb}</div>
        <div class="sq-bounce__opts"><input class="b-link" type="text" readonly value="${esc(url)}" /></div>
        <div class="sq-bounce__note">anyone with this link can download the file. It works for a day${st.mailed ? ", and it is in your email too" : ""}.</div>
        <div class="sq-modal__actions">
          <button class="modal-cancel sq-btn--ghost">done</button>
          <a class="sq-btn--ghost b-open" href="${esc(url)}" download>download</a>
          <button class="sq-modal__ok">copy link</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const input = overlay.querySelector(".b-link");
    input.addEventListener("focus", () => input.select());
    const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); resolve(url); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    overlay.querySelector(".sq-modal__ok").addEventListener("click", async (e) => {
      try { await navigator.clipboard.writeText(url); e.target.textContent = "copied"; } catch { input.focus(); input.select(); }
    });
    overlay.querySelector(".modal-cancel").addEventListener("click", close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  });
}

// ---- the real-time recording: the fallback ---------------------------------
async function bounceRealtime({ bars = 1, format = "wav", chainWhole = false, filename = null, fileStem = "bounce" } = {}) {
  await ensureAudio();
  const ctx = state.audioCtx;
  const recDest = ctx.createMediaStreamDestination();
  // Tap the post-limiter node (the one feeding destination) so the bounce
  // captures the same limited signal the user hears.
  const masterOut = state.masterLimiter || state.masterGain;
  masterOut.connect(recDest);
  // Silent render: temporarily disconnect from ctx.destination so the
  // user doesn't hear the bounce; the recorder still gets the signal via recDest.
  speakersOff();
  const mimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
  const mime = mimeCandidates.find(m => MediaRecorder.isTypeSupported?.(m)) || "";
  const rec = new MediaRecorder(recDest.stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const stopped = new Promise((r) => { rec.onstop = r; });

  // Reset transport to the top of pattern 1 and start fresh.
  if (state.playing) await togglePlay();
  if (state.activePattern !== 0) switchPattern(0);

  const bpm = currentBpm();
  // A whole-song render of an arrangement plays the arrangement, in bars of
  // its ruler; otherwise the chain, in 4/4 bars as it always was.
  const arranged = chainWhole && state.patternMode === "arrange";
  const durSec = arranged
    ? bars * stepsPerBarForMeter(transportMeter()) * (60 / bpm / 4)
    : bars * 4 * (60 / bpm);

  const prevMode = state.patternMode;
  if (chainWhole && !arranged) setPatternMode("chain");

  // Progress dialog — ticks once per animation frame until total elapsed matches
  // the render duration + tail. Auto-closes when the render completes.
  const totalSec = durSec + 0.4;
  const progress = openBounceProgressDialog({ totalSec, bars, format });

  rec.start();
  await togglePlay();                    // start playback
  // wait for the requested duration + a small tail so reverbs + releases finish
  await new Promise(r => setTimeout(r, totalSec * 1000));
  if (state.playing) await togglePlay(); // stop
  rec.stop();
  await stopped;
  try { masterOut.disconnect(recDest); } catch {}
  speakersOn();

  if (chainWhole && !arranged) setPatternMode(prevMode);

  progress.setStatus("encoding…");
  const raw = new Blob(chunks, { type: mime || "audio/webm" });
  let out, ext;
  if (format === "wav") {
    try {
      const buf = await ctx.decodeAudioData(await raw.arrayBuffer());
      out = audioBufferToWav(buf);
      ext = "wav";
    } catch (err) {
      console.warn("wav encode failed, falling back to raw recording:", err);
      out = raw;
      ext = mime.includes("mp4") ? "mp4" : "webm";
    }
  } else {
    out = raw;
    ext = mime.includes("mp4") ? "mp4" : "webm";
  }
  progress.close();
  const stem = (filename && filename.trim()) || `seqbaby-${fileStem}-${Date.now()}`;
  const finalName = /\.(wav|webm|mp4)$/i.test(stem) ? stem : `${stem}.${ext}`;
  downloadBlob(out, finalName);
}

// A modal that shows a progress bar + label while a bounce is running. With
// `onDismiss` it can be closed (button, Escape, the backdrop) while the work
// goes on; without, only the caller closes it. Returns { setStatus(text), close() }. Drives the bar via rAF so it
// reads the wall-clock elapsed time rather than audio-thread state.
export function openBounceProgressDialog({ totalSec = 0, bars, format, onDismiss = null }) {
  const overlay = document.createElement("div");
  overlay.className = "sq-modal-overlay";
  overlay.innerHTML = `
    <div class="sq-modal" role="dialog" aria-modal="true">
      <div class="sq-modal__title">rendering audio</div>
      <div class="sq-bounce__progress-label">${bars} bar${bars === 1 ? "" : "s"} → ${format}</div>
      <div class="sq-bounce__progress-bar"><div class="sq-bounce__progress-fill"></div></div>
      <div class="sq-bounce__progress-status">${totalSec ? "capturing…" : "rendering…"}</div>
      ${onDismiss ? `<div class="sq-modal__actions"><button class="modal-cancel sq-btn--ghost">close</button></div>` : ""}
    </div>
  `;
  document.body.appendChild(overlay);
  const fill = overlay.querySelector(".sq-bounce__progress-fill");
  const statusEl = overlay.querySelector(".sq-bounce__progress-status");
  const startedAt = performance.now();
  let closed = false;
  const close = () => { closed = true; overlay.remove(); document.removeEventListener("keydown", onKey); };
  const dismiss = () => { if (!closed) { close(); onDismiss(); } };
  const onKey = (e) => { if (e.key === "Escape") dismiss(); };
  if (onDismiss) {
    document.addEventListener("keydown", onKey);
    overlay.querySelector(".modal-cancel").addEventListener("click", dismiss);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) dismiss(); });
  }
  const tick = () => {
    if (closed) return;
    const elapsed = (performance.now() - startedAt) / 1000;
    const pct = Math.max(0, Math.min(100, (elapsed / totalSec) * 100));
    fill.style.width = pct.toFixed(1) + "%";
    if (pct < 100) requestAnimationFrame(tick);
  };
  // an offline render reports how far it is; a recording goes by the clock
  if (totalSec) requestAnimationFrame(tick);
  return {
    setProgress: (d) => { fill.style.width = (Math.max(0, Math.min(1, d)) * 100).toFixed(1) + "%"; },
    setStatus: (msg, at = 1) => { statusEl.textContent = msg; fill.style.width = (at * 100).toFixed(1) + "%"; },
    close,
  };
}

// Total bars across every non-empty pattern (respecting per-pattern repeat
// counts), or the arrangement's length in arrange mode.
export function trackTotalBars() {
  if (state.patternMode === "arrange") return arrangementBars(state.tracks);
  let bars = 0;
  for (let i = 0; i < PATTERN_COUNT; i++) {
    if (!isPatternNonEmpty(i)) continue;
    bars += Math.max(1, state.patternRepeats?.[i] ?? 1);
  }
  return Math.max(1, bars);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Encode a mono/stereo AudioBuffer to a 16-bit PCM WAV blob.
export function audioBufferToWav(buffer) {
  const ch = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const len = buffer.length;
  const blockAlign = ch * 2;
  const dataSize = len * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const dv = new DataView(ab);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  dv.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * blockAlign, true);
  dv.setUint16(32, blockAlign, true);
  dv.setUint16(34, 16, true);
  writeStr(36, "data");
  dv.setUint32(40, dataSize, true);
  const channels = [];
  for (let c = 0; c < ch; c++) channels.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

export function showBounceDialog({ mode = "pattern" } = {}) {
  const isTrack = mode === "track";
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "sq-modal-overlay";
    const offline = canRenderOffline();
    const bars = offline ? planBounce(isTrack ? "song" : "pattern").bars : isTrack ? trackTotalBars() : Math.max(1, Math.ceil((state.tracks[0]?.length ?? 16) / 16));
    const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const suggested = suggestBounceFilename(mode);
    const note = isTrack
      ? `${state.patternMode === "arrange" ? "the arrangement" : "every non-empty pattern in turn"} (${bars} bar${bars === 1 ? "" : "s"}) at ${currentBpm()} bpm.`
      : `pattern ${state.activePattern + 1} (${bars} bar${bars === 1 ? "" : "s"}) at ${currentBpm()} bpm.`;
    overlay.innerHTML = `
      <div class="sq-modal" role="dialog" aria-modal="true">
        <div class="sq-modal__title">${isTrack ? "download session as audio" : "download pattern as audio"}</div>
        <div class="sq-bounce__opts">
          <label>file name <input class="b-name" type="text" value="${esc(suggested)}" /></label>
          ${offline ? `<label title="each track that goes to the master as a file of its own, with the mix, in one zip"><input class="b-stems" type="checkbox" /> stems</label>
          <label title="let the last notes and the reverb ring out after the last bar. Off, the file is exactly the bars: a loop"><input class="b-tail" type="checkbox" ${isTrack ? "checked" : ""} /> ring out</label>` : ""}
        </div>
        <div class="sq-bounce__note">${note}</div>
        <div class="sq-modal__actions">
          <button class="modal-cancel sq-btn--ghost">cancel</button>
          ${offline ? `<button class="b-server sq-btn--ghost" title="render it on the server instead and get a link to the file: to send to someone, or when this device should not do the work. The link works for a day. Needs an account">get a link</button>` : ""}
          <button class="sq-modal__ok">${isTrack ? "download session" : "download pattern"}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const nameInput = overlay.querySelector(".b-name");
    setTimeout(() => { try { nameInput.focus(); nameInput.select(); } catch {} }, 0);
    const close = (v) => { overlay.remove(); resolve(v); };
    const answer = (server) => {
      const filename = (nameInput.value || suggested).trim();
      close({ bars, format: "wav", filename, server, stems: !!overlay.querySelector(".b-stems")?.checked, tail: !!overlay.querySelector(".b-tail")?.checked });
    };
    overlay.querySelector(".sq-modal__ok").addEventListener("click", () => answer(false));
    overlay.querySelector(".b-server")?.addEventListener("click", () => answer(true));
    overlay.querySelector(".modal-cancel").addEventListener("click", () => close(null));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(null); });
  });
}

// Named for the song that is open, as the top bar names it ("cold squelch
// v4"), which the shell hands over (setSongName). Without one, the name of a
// locally saved session as it stands. suggestSetName is only the last resort:
// it bumps the version, which is right for the NEXT save and wrong for a
// render of the one you are holding.
export function suggestBounceFilename() {
  const name = (state.songName || state.currentSetName || "").trim();
  return name || suggestSetName();
}

// iOS Safari only honors AudioContext.resume() and BufferSource.start() when
// they're invoked synchronously inside a user-gesture task. Awaiting anything
// before the call drops you off the gesture stack and resume() silently
// fails. Call this *first thing* in any handler that needs audio, before
// any `await`. Three nudges, in order, address three distinct iOS quirks:
//   1. ctx.resume() (sync, no await) — authorizes the suspended→running
//      transition inside the gesture frame.
//   2. silent BufferSource through ctx.destination — Safari leaves the
//      pipeline muted until something actually plays.
//   3. play() on a hidden <audio> element with a real (silent) src — flips
//      the iOS audio session from "ambient" (ringer-controlled, muted by
//      the side silent switch) to "playback", so output ignores the silent
//      switch.
// Up-front audio permission gate. Mobile browsers (iOS especially) require a
// user gesture before any AudioContext can produce sound. Rather than relying
// on the play button — where any await before the unlock can cost gesture
// authority — show a blocking overlay on page load. One tap runs the full
// unlock dance synchronously inside the gesture.
