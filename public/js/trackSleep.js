// ---- a silent track sleeps -------------------------------------------------
//
// A track that is making no sound still costs: its worklet voice runs, and the
// zeros it writes are not flagged silent, so its filter, eq, compressor and
// every engaged fx stage run in full. Twenty tracks with nothing playing
// measured 43% of the audio thread, and the audio thread running out is what
// a stutter is.
//
// So a track that has been silent for a while is taken out of the graph: its
// rack's chain is cut just before `switchGain` (FXRack.setAsleep), and Web
// Audio does not run what the destination cannot reach. The next note puts it
// back, a lookahead before that note sounds. What is downstream of the cut
// (gate, output, meter, sends, cue) stays wired and carries silence.
//
// The rule is that it must never be heard, so a track sleeps only when:
//   - every note it was given is over, and no sample source is still running
//     (a long recording can have a silence in it);
//   - it has measured as silence, with no gap in the listening, for longer
//     than the longest gap between two echoes (HOLD_FX_S with fx engaged: the
//     tape echo reaches 6.2s);
//   - no noise bed is open and nothing is latched;
//   - and, for a bus, every track that feeds it is asleep.
//
// Its LFOs keep running (connectMod's sink, lfo.js), so a synced one is still in
// step with the bar when the track comes back.
//
// No imports: signal.js hands in what it needs, and test/trackSleep.test.js
// runs the decisions in Node.

/** Below this nothing is there: -100dB. */
export const SILENT = 1e-5;
export const HOLD_S = 2;
export const HOLD_FX_S = 7;
// The biggest an analyser holds, so few looks a second still hear everything.
const WINDOW = 32768;
/** What a note held on a key is given; the voices use the same 30s. */
const HELD_S = 30;

let deps = null;   // { tracks(), now(), fedBy(t) }
const buf = new Float32Array(WINDOW);

/** A track's rack, back in the graph, with every bus it feeds. */
export function wakeTrack(t, until = 0) {
  if (!t) return;
  if (until > (t._soundUntil || 0)) t._soundUntil = until;
  t._silentFrom = null;
  if (!t.fxRack?._asleep) return;
  t.fxRack.setAsleep(false);
  for (const b of deps?.fedBy(t) || []) wakeTrack(b);
}

/**
 * Make a voice wake its track when it is played. Done to the voice rather than
 * at each place that plays one (the transport, the keyboard, the auditions):
 * a caller that forgot would be a silent track.
 */
export function wakeOnPlay(t, voice) {
  if (!voice || voice._wakes) return;
  voice._wakes = true;
  const { hit, noteOn } = voice;
  if (hit) voice.hit = function (note, time, dur, ...rest) {
    wakeTrack(t, (Number(time) || 0) + Math.max(0, Number(dur) || 0));
    return hit.call(this, note, time, dur, ...rest);
  };
  if (noteOn) voice.noteOn = function (note, time, ...rest) {
    wakeTrack(t, (Number(time) || 0) + HELD_S);
    return noteOn.call(this, note, time, ...rest);
  };
}

/** Whether a track may sleep at all right now, whatever it measures. */
export function maySleep(t, now, fedBy, tracks) {
  const rack = t.fxRack, v = t.voice;
  if (!rack || !v) return false;
  if ((t._soundUntil || 0) > now) return false;
  if (v.active?.size || v._shifted?.size) return false;
  if (v.built?.latches?.()) return false;
  if (rack.noiseBedOpen?.()) return false;
  if (v.type === "bus") {
    for (const x of tracks) if (x !== t && x.fxRack && !x.fxRack._asleep && fedBy(x).includes(t)) return false;
  }
  return true;
}

function heardSilence(tap) {
  tap.getFloatTimeDomainData(buf);
  for (let i = 0; i < WINDOW; i++) if (buf[i] > SILENT || buf[i] < -SILENT) return false;
  return true;
}

/** One look at every track. `windowS` is how much sound a look covers. */
export function sleepTick(windowS) {
  const now = deps.now(), tracks = deps.tracks();
  for (const t of tracks) {
    const rack = t.fxRack, ear = rack?._sleep;
    if (!ear) continue;
    const may = maySleep(t, now, deps.fedBy, tracks);
    if (rack._asleep) { if (!may) wakeTrack(t); continue; }
    if (!may) { ear.listen(false); t._silentFrom = null; continue; }
    // What the tap holds from before it was wired in says nothing.
    if (!ear.listen(true) || t._sleepEar !== ear) { t._sleepEar = ear; t._heardFrom = now; t._silentFrom = null; continue; }
    if (!ear.silent()) { t._silentFrom = null; continue; }
    // A late look (a hidden tab's slow timers) missed some of what was
    // played, so the count starts over from what this one did hear.
    if (t._silentFrom == null || now - t._silentAt > windowS) t._silentFrom = Math.max(t._heardFrom, now - windowS);
    t._silentAt = now;
    if (now - t._silentFrom >= (rack.fxEngaged() ? HOLD_FX_S : HOLD_S)) { ear.listen(false); rack.setAsleep(true); }
  }
}

/** Hand in the studio, without starting the clock (the tests do only this). */
export function setSleepDeps(d) { deps = d; }

/** Start watching. Not for an offline render, which has time to spare. */
export function startTrackSleep(d, sampleRate) {
  setSleepDeps(d);
  const windowS = WINDOW / sampleRate;
  setInterval(() => { try { sleepTick(windowS); } catch (e) { console.warn("track sleep", e); } }, windowS * 700);
}

const quiet = new WeakMap();
/**
 * What a rack needs to sleep: a tap to listen with, wired only between notes
 * (`listen`), and a source of zeros put on `node` while its chain is cut
 * (`hold`), so it never loses its last input. Chrome switches a node off when
 * that happens and now and then leaves it off (see routeVoiceToRack).
 * The panner is so a left and right that cancel are not heard as silence: an
 * analyser sums its channels, and panned they do not sum to zero.
 */
export function makeSleepTap(ctx, node) {
  let zero = quiet.get(ctx);
  if (!zero) {
    zero = ctx.createConstantSource();
    zero.offset.value = 0;
    zero.start();
    quiet.set(ctx, zero);
  }
  let pan = null, tap = null, on = false;
  return {
    /** Start or stop listening. True if it was already listening. */
    listen(want) {
      const was = on;
      if (want === on) return was;
      on = want;
      if (!tap) {
        pan = ctx.createStereoPanner();
        pan.pan.value = 0.3;
        tap = ctx.createAnalyser();
        tap.fftSize = WINDOW;
        pan.connect(tap);
      }
      try { if (on) node.connect(pan); else node.disconnect(pan); } catch {}
      return was;
    },
    silent: () => heardSilence(tap),
    hold(held) { try { if (held) zero.connect(node); else zero.disconnect(node); } catch {} },
    dispose() {
      try { zero.disconnect(node); } catch {}
      try { node.disconnect(pan); } catch {}
      try { pan?.disconnect(); } catch {}
    },
  };
}
