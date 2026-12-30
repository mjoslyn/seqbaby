# Clicks and timing

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the rules that keep the transport in time and click-free.

## Clicks and timing — the rules that keep the transport in time

Measured headless (Chromium, 6 tracks, every step on, chords, contagion + hexop
worklets, cutoff + delay lanes, a reson LFO per track) the `16n` callback runs
at ~1.5ms p50. Everything below is what was found to break that, or to click,
and the rule that now holds. `paramHold.js` (no imports) carries the two
helpers: `holdParamAt` (cancel-and-hold, so a ramp starts from the value being
HEARD, never from the previous ramp's target) and `fadeStop` (a source stopped
through a 6ms fade on its gain).

- **The reverb decay is a coefficient now, and that was the whole fix**
  (`reverb.js` — see its section below). It used to be an impulse response, and
  regenerating one was the single most expensive thing a parameter could do: an
  offline render of `decay` seconds of noise plus the convolver's FFT
  partitioning, reached from the `fx.reverb.decay` lane every step and the
  `reverb_decay` setter LFO every frame. That took the callback to 16ms and the
  main thread to 180ms frames, and needed a throttle — one render per rack per
  400ms, one in flight for the whole app, changes under 12% dropped — which
  made the knob lag and step. All of it is gone: a tail length is one write to
  one AudioParam. Measured in Chrome with six racks each running a
  reverb-decay LFO **and** a per-step decay lane, the exact case the throttle
  existed for: frames p50 16.7ms / p95 17.5ms / max 19.1ms, none over 50ms.
  600 decay writes in a row take 1ms. Modulation still goes through
  `setReverbDecayLive`, which leaves the stored knob alone. The throttle
  survives in `FXRack._requestReverb` for the **fallback** path only — the
  Tone.Reverb the rack builds if the worklet will not register.
- **`switchPattern` does only the audio half inside the transport.** Chain
  mode and a queued switch call it from the scheduler callback on the bar line
  with `{ deferUi: true }`; re-aliasing and the p-lock recall stay synchronous
  (the next step must read the new pattern), and the whole UI repaint
  (`paintPatternUI`: grids, roll, lanes, mod panel, pattern bar) goes to its
  own task straight after — a `setTimeout`, not rAF, which stops in an occluded
  window while the transport runs on. It measured 11ms empty and 23ms on a
  full session. A click paints synchronously, as it always did. **One track
  per task**: Tone's clock ticks off a worker message, which only runs between
  tasks, so the whole paint in one task held the scheduler, and on a slow CPU
  (4x throttle, eight tracks) it ran past the lookahead and the first steps of
  the new bar played up to 200ms late, a stutter on the 1 in chain mode.
  `refreshParamIndicators` was most of it: it found a track's roots with
  `document.querySelectorAll('[data-track-id=…]')`, a walk of the whole
  studio per track; `trackRoots` takes `t.el` plus the body-level overlays.
- **The history snapshot waits for idle time while playing**
  (`history.js` `settle`, `requestIdleCallback` with a 1.5s deadline). And only
  the first event of a gesture resolves a label; the sixty `input` events a
  knob drag sends after it do not walk the DOM.
- **`fireFilterEnv` never steps the cutoff.** The filter is the track's, shared
  by every note, so the previous note is usually still ringing through it when
  the next one snapped the frequency to `closed` (six octaves down at env 1,
  through a biquad at Q 20). It holds and ramps into `closed` over 3ms instead,
  writes Q only if something left it wrong and never under a reson lane, and
  leaves the frequency to the cutoff lane when there is no envelope.
- **A stolen worklet voice keeps its state.** The contagion and the hexop
  retrigger their envelopes from the current level (they integrate towards a
  target, so that is free), keep their phases and — the contagion — its filter
  state; the guitar and bass no longer zero a ringing delay line (`pluck` mixes
  over it); the silverbox no longer resets its VCA to silence on a fresh gate.
  Only a voice that has FINISHED starts from zero. Subby already did this with
  its crossfaded tail, and it is the model.
- **Graph edits go under a fade** (`FXRack.softSwitch`): engaging or bypassing a
  stage, and `routeTrackOutput` re-pointing a live output, duck a dedicated
  `switchGain` for 4ms, edit 8ms later, and come back over 6ms. Edits queued
  during the fade join it. `routeTrackOutput` does nothing when the track already goes where it
  should (`rack._routedTo` / `_routedMeter`): every merge re-points every
  track, and re-pointing ones that were not moving ducked the whole mix
  ~18ms on every undo, jam patch and code run.
- **`silence()` fades**: the sampler, the granular grains and the wavetable
  notes keep their gain on the source (`src._g`, `rec.amp`) and stop through
  `fadeStop`. The stop button already hid the hard cut behind the master ramp; a
  session load did not.
- **Plaits `hit` cancels the slot's previous events** (`noteOn` always did): a
  round-robin slot re-taken while its old gate-off was still pending had that
  gate-off land on the new note. Glide, there and in the four analog pools,
  holds and ramps rather than restarting from the old target.
- **Nothing per hit allocates a curve or a buffer.** `makeShaperCurve` /
  `makeCassetteSatCurve` / the 808 `saturator` memoise per 1/128th of their
  amount; every `noiseBurst` reads one shared 2s noise buffer at a random
  offset instead of filling its own (60,000 randoms for a 909 open hat).
- **The worklets' event queues do not allocate** (`EventQueue` in contagion.js /
  hexop.js / guitar.js / bass.js / subbass.js / drone.js, `NoteQueue` in silverbox.js).
  They were plain arrays, so every note cost two object literals, a `sort()`
  with a fresh comparator closure, and — on a stop — a `filter()` building a
  whole new array. That is garbage generated **on the audio thread**, where a
  GC pause is not a slow frame but a dropout. They are parallel typed arrays
  now, with one scratch event object reused by every `shift()` (the consumers
  copy primitives straight out of it and keep no reference), and they stay in
  order by **inserting from the back** rather than by re-sorting: the transport
  schedules ahead in time order, so the common case moves nothing and an
  out-of-order arrival walks past a handful of pending note-offs. The walk
  stops on a tie, which is what preserves the stable sort's guarantee that a
  note-on and the previous step's note-off land in the right order.
  Two things are load-bearing and were found by measuring, not by reading:
  **the fields are f64, not f32** — an f32 round trip moves a frequency by a
  part in ten million, which is inaudible alone and still enough to
  decorrelate an oscillator's phase inside a few hundred samples, so a song
  would stop rendering the same; and **the callers' `> 128` cap is soft** —
  it drops one event and then pushes two, so a burst grows by one event per
  note. That quirk is preserved deliberately, with `QCAP` a hard backstop far
  above it. Verified by rendering both versions against one message stream
  (in-order notes, chords on the same instant, out-of-order arrivals, stops
  with notes queued past them, notes posted after a stop, a 200-note
  overflow): all six engines come back **bit-identical**.
- **Granular grains are built ahead, not at trigger time** (`_enqueueGrains`):
  a long dense note is hundreds of grains × three nodes, and building them all
  inside the callback made the OTHER tracks' notes late. Slices of a quarter
  second, off a timer the note owns; `silence()` drops what is left.
- **`paintTrackNow` caches the cells** on the track (`t._stepCells`,
  invalidated by `renderStepGrid`) and toggles only what changed — it runs per
  track per step.
- **The meters and the beat pill's fill are scaled, not resized**
  (`transform: scaleX`, meters.js / beat.js): a width is a layout, and nine
  meters at 30Hz with a width transition measured ~70 layouts a second while
  playing, plus a transition event per meter per repaint for React's root
  listener to look at. The meter has no transition now.
- **The racks' vinyl and hiss beds share one buffer a context**
  (`vinylCrackleBuffer` / `tapeHissBuffer`, curves.js), each rack's loop
  started at a random offset so two tracks' beds are not the same sound.
- **`syncNamRig` returns early** unless the track owns its rig or was painted
  as owning it (`t._namRigPainted`): it runs per track on every re-route and
  panel edit, and its walk searched the whole document.
- **A rack's bypassed AudioWorklet stages cost nothing** (measured: building
  them lazily changed neither the audio thread's load nor the build time).
  Chrome force-processes a worklet node only when it has NO output
  connection; the rack's are wired to a dead-end gain. Keep that wiring.
- **A silent track is taken out of the graph** (`trackSleep.js`,
  `FXRack.setAsleep`). A worklet voice's zeros are not flagged silent, so a
  resting track's filter, eq, compressor and engaged fx ran in full: a
  20-track song used 43% of the audio thread stopped, 7-8% now. The chain is
  cut just before `switchGain` once the track's notes are over and it has
  measured as silence for 2s (7s with an fx stage engaged: the tape echo's
  heads reach 6.2s), and any `hit` / `noteOn` puts it back before the voice
  hears of the note (`wakeOnPlay`, installed by `routeVoiceToRack`). Load
  bearing: while cut, `switchGain` holds a source of zeros, since Chrome can
  leave a node that lost its last input switched off; an LFO is also wired to
  a gain of 0 into the output (`modSink`, lfo.js), or its oscillator stops
  with the track and comes back out of step (measured: 0.47 of a cycle);
  a bus sleeps only after everything that feeds it. A voice that latches says
  so with `latches()` (drone, ladder). The listening tap is wired only between
  notes. Off in an offline render.
- **A flat eq band is not in the chain** (`EQChain.engage`, signal.js). At 0dB
  a bell or shelf is exactly its input (nulls to 0.0 against the five-biquad
  chain), and five a track were 7-10% of the audio thread on that song. A band
  is wired in by a gain off 0 or by `eqParam`, which an LFO or lane goes
  through, and stays in.
- **Clock and note messages go only to stages in the chain** (`_tell`,
  fxRack.js). Every stage of every rack was told every step, 1800 messages a
  second into the audio thread on 20 tracks, 55 now. A stage switched on is
  sent the last few it missed (`_catchUp`).
- **Measured on that song** (20 tracks, chain mode, old and new side by side,
  headless Chrome): audio thread 74% to 59% of a core on a desktop viewport,
  70% to 54% on a phone one. What is left in a dense section is the voices
  themselves (aurora, a vox through the pitch shift and manifold the dearest).
  Not measured in Safari.
- **The vox and the aurora run a stage at a time across a 16-sample block**,
  state in locals, with a polynomial sine (`cosPi`) and one `Math.pow` a voice
  (`pow2n` for each copy's detune around it). Same sound: -151dB at worst
  against the old code over 120 random patches. The per-block set-up had cost
  as much as the samples. An eight-copy choir on chords, replayed from a
  song: 7.1% to 4.5% of real time in JavaScriptCore (Bun, for Safari's
  engine), 8.7% to 5.0% in V8. The aurora: 8.0% to 6.7% in V8, nothing in
  JavaScriptCore. The same rewrite of the gloss gained nothing and was not kept:
  measure in both engines before doing another. On a phone what is left is
  mostly how many voices ring: long releases hold 7 of 8 on both.
- **A phone's vox has at most four copies a note and six notes at once**
  (`voxLimits`, vox.js), the owner's choice over freezing tracks. On that
  song's choir, in JavaScriptCore: 4.7% of real time to 3.7% for the copies,
  3.1% with the notes too; fewer copies than four gain little, since the
  formants cost the same. The knob and the song keep their number, and an
  offline render has it all.
- **The output buffer is `"balanced"` on desktop, `"playback"` on a phone**
  (the AudioContext in main.js). `"interactive"`, the smallest, left no slack
  for a render spike. Desktop stops at the middle one because notes are played
  live there and the buffer is added to every one. Its effect on stutter is
  not measured: headless Chrome gives the same buffer for both hints.
- **A bpm change walks the mod rows that are drawn, not `LFO_KEYS`** (the
  `#bpm` input handler, main.js). Every key defaults to synced, so repainting
  the hz labels by key searched the whole track card per key per track:
  measured ~80ms per bpm of a drag (4x throttle, five tracks, no LFO on),
  ~3ms now. The desktop field's drag (`attachBpmDrag`) listens on the window,
  since a quick drag leaves the small field before it counts as one.
- Still on the list: `soloAudibleTracks` allocates per 16th; the keyboard arp
  and the granular sustain run on 25/50ms timers with a 120ms lookahead.
