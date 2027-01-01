# Knobs, modulation and routing

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the knob layer, LFOs / automation / macro pads, fx buses and sends, the master chain, p-lock.

## Knobs (`knob.js`) — a skin over the range inputs

Every parameter is a native `<input type=range>` — ~180 in the markup, and
`#track-template` is cloned per track, so a six-track session has **1063** of
them live. They were wired in a hundred places, read back by class, resolved
from the DOM by the right-click menu, and written to directly with no event. So
they stay. `upgradeKnobs(root)` wraps each one, hides it, and draws a knob over
it; the input is still the value, the focus target and the pointer target.

- **Nothing else knows.** `setParam` / `setFilter` / `setEQ` and the fx
  `applyX()` closures still hear their own `input` events (the knob dispatches
  one, the `attachBpmDrag` idiom); `targetsForControl` still matches the
  input's class; `refreshParamIndicators` still finds the same `.sq-field`
  wrapper; the parameter menu still walks from a right-click down to the input.
- **The `value` accessor is shadowed per element**, and that is the
  load-bearing bit. `syncTrackSoundUI`, `refreshFxPanelUI`, the hexop / guitar /
  bass panel syncs, `applyPatternSound` and `applySet` all assign straight to
  `.value` without dispatching, because until now nothing was listening.
  Shadowing means none of those call sites changed and none can be forgotten.
- **The drag is what makes it playable**, not the shape: grab anywhere on the
  body, the value doesn't move until the pointer does (a native range jumps to
  your click — fatal on a control you play), travel is unbounded at 140px for
  the full range, and resolution falls off with horizontal distance so one
  gesture does both the sweep and the trim. No modifier needed, so fine mode
  works on touch too; Shift also forces it.
- Wheel, double-click-to-default, and — on touch — **long-press opens the
  parameter menu**, re-raised as a `contextmenu` event so `paramMenu.js` does
  the work unchanged. That is the only route to LFO / automation / macro
  assignment on a phone.
- **A finger is not a small mouse**, and three things are decided by which is
  driving (`drag.touchLike`). All three are why a phone knob used to hand back
  the value it had before you touched it:
  - **The value stays still inside the long-press slop on touch.** A finger
    resting on a control is never still, and the phone skin puts the whole
    range in 72px, so two pixels of hold were already a couple of steps — a
    press meant as a long press had retuned the parameter by the time the menu
    opened. The drag re-anchors on the crossing, so nothing jumps when it comes
    alive and the whole range is still reachable.
  - **Double-tap-to-default is a mouse gesture only.** Two brief taps on a 44px
    control in a dense panel are something that happens to you on a phone, and
    what it did was discard whatever you had just dialled in. The reset lives in
    the long-press parameter menu instead (`reset to default`, paramMenu.js),
    written through the control's own `input` event so it is indistinguishable
    from turning the knob back by hand — undo included. The mouse path also
    checks whether the gesture WROTE anything (`drag.changed`), not just whether
    it travelled: a sub-slop drag that moved the value is an adjustment, never
    half a double-click.
  - **One pointer drives a knob at a time.** A second finger landing mid-drag
    used to replace the drag outright, after which the first finger's release
    was ignored (wrong pointerId) and the second's, having moved nowhere, read
    as the second of two taps.
- **JS writes two custom properties and knows nothing about circles**:
  `--knob-v` (0..1) and `--knob-a` (the same as an angle). All the shape is in
  `style.css`, so a rack that reads badly as dials becomes bars by overriding
  one selector. Paints are rAF-batched through a dirty set, so a macro pad
  sweeping twenty parameters costs one frame, not twenty. All four are
  **registered with `@property`**, and written to the dial as well as the
  wrapper: the arc is a stop in a cached background-image and the pointer is a
  pseudo-element inheriting from its ancestor, which are the two cases WebKit
  does not re-resolve when an untyped custom property changes — on iOS the
  value moved and the dial went on drawing where the parameter used to be.
- **`setKnobMotion` writes two more** — `--knob-m` / `--knob-ma` plus a
  `data-moving` flag — for the second needle a driven parameter gets
  (modMotion.js). It paints from `--motion-dot`, the same property the dot
  beside the label reads, so the needle and the dot can't disagree about which
  of the two is driving the control. The needle is `.sq-knob`'s own `::after`
  rather than a third element: a span each, hidden or not, is a thousand nodes
  bought to draw a handful of needles.
- **Sizing is `--knob-size` per context** (44px volume, 36px timbre, 26px in the
  hexop operator grid), and `--knob-hit` guarantees a **≥44px target wherever the
  layout has gone mobile** even when the dial is drawn smaller — keyed on
  `(any-pointer: coarse), (max-width: 768px)`, because a touchscreen laptop and
  a phone-width layout both need fingers' room.
- **On a phone every knob is a dial, as on desktop**, the track's vol and
  the transport's bpm (`#bpm-dial`, phone only, mirroring the hidden `#bpm`
  field through a shadowed value accessor in main.js) and swing included.
  They were vertical sliders while the knobs were packed into the track card;
  with the sound panels in modals there is room for a dial, whose 140px of
  drag travel is finer than a 72px bar's. Only the mix view's faders are
  drawn as bars, and `travelFor` takes a taller-than-wide dial's height as its
  travel for them.
- `KNOB_EXCLUDE` keeps the wavetable's 16 harmonic bars as sliders: side by side
  they *are* the waveform, and a row of little dials would say nothing.
- Called from `renderTrack`, from every modal that builds controls
  (`stepEditor.js`, `wavetableEditor.js`), from `buildLfoRow`, and once over the
  document in `init()`. Idempotent.

## Modulation: LFO vs automation vs macro (three systems)

- **LFO** (`lfo.js`, mod panel): audio-rate, targets real `AudioParam`s /
  Tone Signals via `getModTarget(t, key)`. `LFO_KEYS` covers voice params,
  cutoff/reson, and every FX wet + sub-param; FX sub-params without an
  AudioParam handle are driven by a rAF setter loop (`SETTER_LFO_KEYS`).
  **Three of those setter keys still have a real AudioParam** —
  `CURVED_LFO_KEYS` (constants.js): cutoff, ring_freq, shaper_preamp. Their
  knob maps to the param through an exponential curve (`cutoffToHz` and
  its two siblings, duplicated as `CURVED_LFO_CURVES` since constants.js
  has to stay Node-importable), so a fixed native-unit swing summed onto the
  param can't be made to reach the knob's ceiling from an arbitrary base —
  the same 3kHz sweep is most of the dial at 200Hz and a nudge at 15k. The
  setter loop computes a target KNOB position exactly like any other setter
  key (base + depth-scaled shape, so depth 100% + base 50% reaches both 0
  and 1), then `applySetterLfoValue` runs both that and the current base
  through the curve and sums only the DIFFERENCE onto a persistent
  `Tone.Signal` (built once in `syncLFO`'s curved branch, which has to run
  and return before the generic `SETTER_LFO_KEYS` branch, since that one
  unconditionally tears down whatever's sitting in `t.lfos[key]`). Same
  `connectMod` summation every other AudioParam LFO uses — only the source
  and the value computation differ — traded for frame-rate rather than
  audio-rate resolution. `canModulate(t, key)` gates the picker per engine.
  Shapes are sine /
  triangle / saw / square, **rnd square** and **euclid**. The last two aren't
  waveforms — they hold a value for a whole step and then jump, so neither is a
  Tone.LFO oscillator type and both take the scheduled-signal path
  (`isSteppedShape`, `makeStepGate`, `scheduleSteppedTaps`); what differs
  between them is only where step *n*'s value comes from, the ring or the hash.
  See the euclid section, and:
  - **rnd square** is sample-and-hold: a fresh random value each cycle, held
    flat until the next. Step *n*'s value is a **hash** of (track id, target,
    *n*) rather than a draw from a running generator, because three paths have
    to agree on it — the taps scheduled into the graph, the rAF setter loop and
    the needle on the knob — and a hash gives all three the same answer from
    the step index alone, with no shared state and nothing extra in the saved
    song. The track id is in the seed so two tracks with a random square on the
    same parameter don't move together; ids are handed out afresh on load, so a
    song replays with a different sequence than it was written with (a random
    modulation that came back identical every time would be a sequence).
  - The row's **phase** knob (`cfg.phase`, 0..1 turns, read through `lfoPhase`,
    shown in degrees) is where in its cycle a shape starts — a quarter turn
    between two LFOs at the same rate is a circular pan. It's applied in one
    place for the value paths (`evalLfoShape` adds it, so the setter loop and
    modMotion's needle get it for free), as degrees on the oscillator for a
    Tone.LFO, and as a shift of the ring's origin for the scheduled shapes,
    which is the only way a scheduled edge can express it. On the euclid ring
    the cycle is one ring STEP — that's what its rate counts — so the knob
    nudges taps off the grid where `rotate` moves whole steps.
    Written lazily, like the euclid fields and for the same reason.
  - The row's two numbers are **amount** and **length**. Amount is the
    peak-to-peak; the **± switch** beside it (`cfg.bipolar`, `lfoBipolar`)
    decides where that hangs — half either side of the slider, or all of it
    above. Unset means the shape's default (a waveform swings, a euclid ring
    taps upward), which is what both did before the switch existed, so no
    saved song changes; it's written only when the switch is touched, for the
    same reason the euclid fields are. One formula covers all three paths
    (Tone.LFO min/max, the scheduled euclid gate, the rAF setter loop):
    normalize the shape to a 0..1 lift, then `(u - 0.5) * amt` or `u * amt`.
  - **Length** is a knob indexing `LFO_DIVS` (constants.js) — the synced
    `cfg.div` in beats, named directly in beats (1/8 beat … 64 beats),
    shortest first so a rightward turn lengthens the cycle. The knob rounds
    an off-list value (a hand-edited song) to the nearest entry but nothing
    snaps `cfg.div`, so `lfoDivLabel` prints the true beat count rather than
    the nearest name.
    `lfoRateLabel` is the one place the reading beside it is written — the bpm
    field repaints it too. Unsynced, the same slot shows the hz knob and the
    field's label says "rate"; `setKnobReadout` (knob.js) is what makes the
    length knob's drag bubble say "16 steps" instead of "5".
  - **Retrigger** (`cfg.retrig`, the row's `retrig` switch, written only when
    on): every note on the track starts the cycle again from the phase.
    `retriggerLFOs(t, at)` is called once per step that plays (not per
    ratchet or arp note, as the filter envelope) and per live key, with the
    note's audio time, and keeps the times in `t._lfoTrigs` (`lfoTrig.js`,
    pure). A waveform then is not a Tone.LFO, which cannot restart on a sample,
    but a looped one-cycle buffer, started afresh at the note
    (`makeRetrigWave`). The stepped shapes count from the newest note, and
    rnd square folds the note's time into its seed, or every note would draw
    the same values. The setter loop and the needle count from the last note
    heard, so those land on a frame. An fx bus has no notes: it runs free.
- **Automation** (`automation.js`, aut panel): per-step value lanes stored in
  the pattern (`automation` field), applied at step time via `setParam`-style
  setters. `canAutomate` is broader than `canModulate` since it doesn't need
  an AudioParam. A lane writes the stored field it automates (the cutoff, a
  voice param with no AudioParam, an fx stage's config, which the rack reads to
  decide whether a stage is wired in) and leaves the knob's slider alone, so
  the slider is the base: `serializeTrack` writes the slider's value for a
  lane-owned field while playing (`laneBases`), and `stopPlayback` puts the
  field back on it (`restoreLaneBases`). Before, the lane's last value was what
  a save kept.
- **Recording knob moves** (`knobRecord.js`): record armed (the transport's
  record button or vim insert) with the transport playing, turning any knob
  writes that track's lane for the parameter on the current pattern, creating
  and enabling it (a new lane is filled with where the knob was at
  pointerdown). "Touch" mode: while a knob is held, `t._autRec[key]` holds its
  0..1 value and `runAutomationForStep` writes it into each step it passes
  instead of playing the lane, so holding still overwrites too; letting go
  (pointerup, or 300ms idle for the wheel / vim keys) hands the lane back.
  It listens to the `input` event every control already sends, capture phase,
  so nothing about the knobs changed. A parameter with an LFO or a havoc pad
  on it is refused with a status line (one owner per parameter). The step
  written is the one being scheduled, so a recording lands about one lookahead
  early. Desktop only, like the record button.
- **Macro pads** (`macro.js`): an XY surface you play, driving a list of
  parameters per axis that may span tracks. See the macro-pads section below.

**One owner per parameter.** A parameter takes an LFO, an automation lane or a
macro axis — never two — because they write the same `AudioParam` from
different schedules and whichever ran last wins until it lets go, which reads
as one of them randomly dropping out. The namespaces don't share a spelling
(the delay wet slider is `delay` to the LFO and `fx.delay` to automation and
the macro), so the pairing lives in `paramTargets.js` (`CONTROL_TARGETS` →
derived `AUTO_FOR_LFO` / `LFO_FOR_AUTO` / `CLASS_FOR_AUTO`, plus `autoOwns` /
`modOwns` / `hasMacroOn`). Every picker filters on it, and the parameter menu
says which side holds the control.

**The knob shows where the modulation has got to** (`modMotion.js`). An LFO and
a lane both write around the slider and leave it as the base, which is right —
but it also meant a parameter being swept four times a bar drew exactly the same
knob as one sitting still. One rAF loop resolves each driven parameter's current
value and hands it to `setKnobMotion`, which draws a second needle in the same
colour as the label's dot. Nothing here writes a value: the slider, the stored
sound and a save are all untouched, and a macro pad is left out because a pad
moves the real knob already. `liveUnit(el)` is the same value for a second
screen: the FM-1's knob bars.

- **The list of what to draw is built by `refreshParamIndicators`**
  (`t._motionCtls`), not by modMotion: that walk already resolves every
  control's owner and works out which side is driving it, and everything that
  changes the answer already calls it.
- **Automation and the setter-driven LFOs are exact.** `runAutomationForStep`
  records the segment it just scheduled (`t._autoLive`) and the loop
  interpolates it at the audio time being heard, so the needle steps with the
  part rather than with the scheduler's lookahead; the setter LFO loop records
  the value it wrote (`t._modLive`), already in the slider's own 0..1.
- **AudioParam LFOs are computed from the shape** (`lfoLiftNow` in lfo.js),
  because a Tone.LFO free-runs inside the graph with nothing to read back — a
  param with a signal connected still reports only its intrinsic value. Rate,
  depth and shape are right; the phase is the display's own.
- **A depth is in the TARGET's units, a needle is in the knob's.** For most
  keys those are the same — every hexop / guitar / bass / contagion control,
  and every linear fx sub-param (fuzz tone, delay time, chorus/phaser/flanger
  rate, ...), has `LFO_AMP_SCALE` set to its knob's own full range, so depth
  100% is peak-to-peak of the whole knob and its own min..max is the divisor.
  `PARAM_SPAN` in modMotion.js holds the two that still differ — a silverbox
  tune knob reading cents into a param in semitones, a vinyl warmth swing that
  turns the top DOWN instead of up. The three whose knob is exponential
  (cutoff, ring_freq, shaper_preamp — `CURVED_LFO_KEYS`) don't reach this
  needle code at all any more: they're setter-driven now (see the LFO
  paragraph above), so `_modLive` already holds their knob-space value
  exactly, the same way every other setter key's needle does.

**What is on shows on the track** (`refreshPanelBadges`, paramTargets.js).
Every sound-shaping panel opens as a modal, so a track with a delay on it, an
LFO on the cutoff and a sidechain ducking it used to look exactly like one with
nothing on it until all seven buttons had been pressed in turn. Now each panel
button carries a dot (`data-on`, a count, in the panel's own colour) and a
tooltip naming what is on, and the panel itself is shown INLINE on the track
with only the rows that are on: the rack's engaged stages (by the same level the
rack wires a stage into the chain on, `FX_STAGE_LEVEL_KEY` in constants.js), the
enabled LFO rows, the filter row once it has been closed at all or given
resonance, the env row above zero, the eq when a band moved, the compressor when
its switch is on. Nothing is moved or copied — the panel stays where the markup
put it with `is-live` on it and on its rows, and style.css hides the rest scoped
to `.sq-track`, so the same element opened as a modal is the whole panel again
and every `panel.querySelector` in the app keeps finding its controls. The
lanes stay a badge only: a per-step grid is not a row of knobs. Called from
`refreshParamIndicators` (which already runs after anything that touches the
matrix or the lanes), from `syncTrackSoundUI` (session load, patch load, p-lock
recall), from the value panels' own `input`/`change` events, and from
`openPanelAsModal`'s close, which is what puts the inline view back.

**A rack stage is taken off the track by saying so, not by reaching zero**
(`fxShown` in paramTargets.js, the `×` built in `wireFxPanel`). The stage's
level decides whether it is ON — the badge count, the tooltip, and whether the
rack wires it into the chain, all still `FX_STAGE_LEVEL_KEY` — but it no longer
decides whether its row is SHOWN, because a wet knob passes through 0 in the
middle of a gesture and the row vanishing there took the knob being dragged with
it. So a stage stays on the track once it has been engaged, at whatever level,
until the `×` at the end of its row says otherwise. That button zeroes the level
through the control's own `input` event — indistinguishable from dragging it
there, so the rack, the p-lock snapshot, a save and undo all see it — and drops
the stage from the shown set in the same move. The set is live UI state and is
never serialized: `syncTrackSoundUI` clears it, so a sound arriving from a
session, a patch or a p-lock recall brings its own answer rather than inheriting
the last one's. The `×` is inline-only (style.css). glide and amp rows get one
too: they have no level, so theirs puts them back to neutral (glide 0, amp
unity), and they show on the track once they are off neutral.

**The fx button opens a picker, not the rack** (`openFxAsModal`,
stepEditor.js). Every stage by name, alphabetical, the ones on the track lit in
their own colour (read off the row title's colour) with a `×N` when there is
more than one. No controls in it: picking a stage puts its row on the track at
the END of the chain, at whatever level it has (nothing is engaged; a stage at
0 stays bypassed until its wet is turned up there); picking it again adds
another copy. glide and amp are not in the chain and toggle. Both are
`fxStageAdd` / `fxStageOff` (render.js).

**The fx chain is the track's** (`fxConfig.order`, constants.js
`fxChainOrder`). It runs in the order stages were put on the track, and a
stage's ‹ › buttons or a drag of its name rearrange it (`fxStageMove` /
`fxStageMoveTo`); the rows are drawn in that order. A stage added again is an
INSTANCE, `"<stage>#<n>"` (n from 2), with a config of the stage's shape under
that key in `fxConfig`, its own row (the stage's markup cloned from
`#track-template` with its classes renamed `fxi-`, so nothing that finds a
control by class finds it; `fxRowFields` reads and writes it off those
classes) and its own sub-rack: a whole `FXRack` built with `{sub: true}` and
spliced into the parent's chain (`_extra`, `syncChain`, `applyInstance`), of
which only that stage is ever engaged. Both live in `fxConfig`, so a save,
undo, p-lock, a patch and a jam carry them with no plumbing of their own;
`applyPatternSound` is where a sound without them takes them away again. An
`order` that is absent plays `FX_STAGE_KEYS` order, so every older song sounds
as it did; it is written the first time something is added or moved.

**A copy takes every target its stage does**, spelled as the stage's own key
with the copy's number after a `#`: LFO `delay_time#2` / `verb#2`, lane and
pad `fx.delay.time#2`. One rule for both namespaces (`splitFxInstanceKey`,
`baseModKey`, `fxStageOfModKey`, constants.js), so no table grows per copy:
every gate (`canModulate`, `canAutomate`, which also need the copy on the
track), label (`lfoLabel`, `autoLabel`: "delay wet (2)") and pairing
(`autoForLfo` / `lfoForAuto`) asks the stage's key, and every lookup that
reaches the graph (`getModTarget`, `setterLfoBase`, `applySetterLfoValue`,
`applyAutomationAtStep`) is handed a VIEW of the track whose `fxRack` is the
copy's sub-rack (`fxCopyView`, lfo.js), so the stage's own code finds the
copy's nodes. A copy's controls resolve through `targetsForControl` (an
`fxi-` class plus its row's `data-fx-id`) and `controlForKey`, which is what
the right-click menu, the dots, knob recording, the pads, the needle and vim
use. `trackLfoKeys` / `fxInstanceAutoKeys` add a track's copies to the
pickers. The sub-rack is held wired at a level of 0 by whatever holds the
copy (its `isStageHeld` asks the parent's for the copy's id). Taking a copy
off takes its LFOs, its lanes in every pattern and its pad assignments with
it (`dropFxCopyMods`). vim names one `:fx delay2`; code writes
`.fx('delay#2.wet', 0.6)` (naming a copy makes it; a run that stops naming
it removes it) and `.fxchain('gain delay#2 reverb')`; the song builder's
`setFx(song, i, "delay#2", {...})` / `setFx(..., null)` and `setFxChain`
(MCP `set_fx`, `set_fx_chain`). The rack panel itself never leaves the track, so its badge entry
has no `modal` and the inline view follows each pick behind the overlay. Vim's
`:k` on a stage that is not shown adds it to the shown set (without engaging it)
and picks the knob on the track; `f` opens the picker.

**The inline panels share one wrapper** (`.sq-track__live`, studioMarkup.ts:
filter, env, eq, comp, the rack, then the mod panel) and on desktop it is a
grid of cards, three across at most (`auto-fill` with a minimum of a third of
the wrapper, 250px at least). The rack's panel goes `display: contents` so each
engaged STAGE is a card beside the filter's, name and `×` on the card's top
line with the knobs wrapping under; the mod panel spans the row, since an LFO
row is an eight-column grid too wide for a third of a track. The wrapper is
invisible to everything else: `gap: inherit` keeps the track's own spacing, it
hides itself when nothing in it is live, and the modals reparent a panel
through an anchor at its own position. Below 768px the six sound panels are
not inline at all: each is a modal from its button (see the phone section),
and neither generator's card shows on the track.

**Right-click a parameter** opens `paramMenu.js`: what the control does, its
LFO row, its automation lane and its macro assignment — the same widgets the panels use
(`buildLfoRow` / `buildAutomationLane` in render.js), over the same track state
— plus a way to attach whichever side is free. One delegated `contextmenu`
listener installed from `init()` covers every track; it resolves the control
with `controlFromEventTarget` and the owning track with `trackForControl`
(both in paramTargets.js, shared with the macro pads' learn mode so the two
agree on what counts as touching a parameter), walking up to a
`data-track-id` (stamped on the track node, every
panel, every synth group, and the granular / wavetable / sample modals — panels
get reparented into modals, so track ancestry isn't reliable).

Which controls get it: any range/select/checkbox that's either in
`CONTROL_TARGETS` or inside `PARAM_SCOPE_SELECTOR` — the synth groups, the
filter/env/fx/eq/comp panels, and the engine modals' own control rows. That
whitelist keeps it off the sequencer's widgets (step editor, piano roll, the
mod/aut rows themselves) and off text/number fields, which keep the browser's
own menu. A control with no target still opens the menu as a **setting** — one
line saying so, plus the description, because "what does this do" is worth a
right-click on its own.

**The dot beside a label** — `refreshParamIndicators(t)` (paramTargets.js)
stamps `data-motion="mod" | "aut" | "off"` on each control's field wrapper, and
style.css paints a dot from it (accent / accent-2 / dim). It walks the DOM under
every `[data-track-id]` root rather than a fixed control list, so a parameter
that appears twice (the granular row and the wav modal both have speed) lights
up in both. Call it after anything that changes `lfoConfig` or `automation` —
renderTrack, both panels' add/remove/toggle paths, the parameter menu's `draw`,
and `switchPattern` (lanes belong to the pattern, so the dots change with it).

Adding a control to the menu: a `CONTROL_TARGETS` entry keyed by the class the
markup already uses (or nothing at all, if it's inside a scope and has no
target), plus `PARAM_DESCRIPTIONS` / `CONTROL_LABELS` lines where the DOM has
nothing to read. Lookup order for both is class entry → markup `title` →
target-key entry, so the per-engine tooltips (rewritten by
`updatePlaitsControlsVisibility`) win over anything generic.

## Fx buses (`bus` engine — `BusVoice` in voices.js, routing in signal.js)

Everything that shapes a sound in this app belongs to one track: the rack and
the mod matrix are the track's, the automation lanes are the track's pattern's.
An **fx bus** is how several tracks come to share them — a track with no
instrument in it, that other tracks are routed through on the way to the master.

```
bass  ─┐
lead  ─┼─▶ BusVoice.input ─▶ filter ─▶ eq ─▶ comp ─▶ fxRack ─▶ masterGain
drums ─┘   (fader, vol)      one filter, one rack, one mod matrix, one set of lanes
```

- **It is an engine, not a fourth kind of node**, and that is the whole design:
  the summing gain is the only new part, and everything downstream of it is the
  ordinary per-track chain. p-lock, the mod panel, the automation lanes, the
  macro pads, the meter, save/load and the parameter menu all work on a bus
  without knowing it exists.
- **The tap is `fxRack.output`** — a track keeps its own sound on the way to the
  bus, exactly as a mixer's output assignment works. `routeTrackOutput(t)`
  points it at `outputTargetFor(t)`; `refreshAllTrackOutputs()` re-points every
  track, and has to run after anything that rebuilds a voice (a bus's summing
  gain is a new node, and the feeders are still on the old one): `ensureAudio`,
  `setEngineKey`, `applySet`, `applyTrackPatch`, create/duplicate/remove track.
- **`t.out` is `"master"` or a bus track's id**, and it is deliberately outside
  the p-lock snapshot — a send that rewired itself at every pattern switch would
  be a trap. Serialized as `outIndex`, a track INDEX, because `createTrack`
  hands out fresh ids on every load (same reason the macro pads store indices).
- **Cycles are refused.** `wouldFeedback(t, busId)` walks the send chain;
  `setTrackOutput` leaves the track on the master and says so, the dropdowns
  never offer a bus that would loop, and `applySet` drops any loop a
  hand-edited song describes. Web Audio would build that graph quite happily.
- **What a bus can modulate falls out of the existing gates.** `canModulate`
  already answers true for `vol` / `cutoff` / `reson` / every fx key and false
  for the voice params of an unknown engine type; `voiceAutoKeysForEngine`
  already returns `["vol"]` by default. 39 mod targets and 39 lanes, no voice
  keys, without a line of bus-specific gating. `vol` is a real AudioParam on the
  summing gain, so the fader is modulatable too.
- **Mute cuts the audio** (`BusVoice.setMuted`, via `applyBusMute`). Everywhere
  else mute is the transport withholding triggers, and a bus has none — the
  literal reading would do nothing at all. Hence two gains: `input` carries the
  fader (the modulation target), `muteGain` the mute.
- **Solo follows the chain.** `soloAudibleTracks()` (signal.js) keeps whatever
  feeds a soloed bus, because a bus makes no sound of its own and the literal
  reading would leave the session silent.
- The transport skips a bus after `runAutomationForStep` — mute/solo can't gate
  it there (its lanes have to keep running for the tracks feeding it), and
  everything below that line fires a note.
- **A bus always sits at the bottom of the track list** (`placeBusesLast` in
  render.js, which moves `state.tracks` and the DOM together): it is the end of
  a chain, so the tracks feeding it read as a group above it. Called from
  `createTrack`, `duplicateTrack`, `setEngineKey` and `applyTrackPatch` (a patch
  carries an engine, so a track can become one), and once at the end of
  `applySet`. Once, at the end — not per track — because every cross-track
  reference in a song is an INDEX INTO THE SERIALIZED ORDER (`outIndex`,
  `compSourceIndex`, the macro pads' `track`), so `applySet` resolves those
  against the order it created the tracks in (`made`, and `applyMacroPads`'s
  second argument) and reorders only once they are ids.
- UI: `+ add fx bus` under the track list, an `out` select per track (hidden
  until a bus exists), a `◂ what feeds me` line on the bus, and `is-bus` on the
  track node, which style.css uses to hide the step grid, the roll, the dice,
  the octave shifts, the patch buttons and the envelope — a bus plays no notes.

### Sends — a share of a track into a bus, beside its output

`t.out` MOVES a track into a bus. A send copies some of it there and leaves
the track where it was, which is what a shared reverb is: three tracks at
three amounts into one tank, dry signals untouched.

- **`t.sends = [{bus: <bus track id>, amt: 0..1}]`**, live. The tap is the
  one the output uses (`fxRack.output`, so after the fader), through a gain
  per send into the bus's summing input. The level is squared (`sendGain`):
  the top of the knob is unity, half is 12dB down.
- **`syncTrackSends(t)` makes the graph agree**, called at the top of
  `routeTrackOutput` (so after anything that rebuilds a voice or a rack, and
  on every merge). A send appearing starts at gain 0 and rises; one going
  falls and is disconnected after. The records are on the track
  (`_sendRecs`, keyed by bus id, with the node each was connected FROM and
  TO): a rebuilt rack (`_sendRack`) or a rebuilt bus input drops and remakes
  them. `routeTrackOutput`'s re-point does `output.disconnect()`, which takes
  the sends off too, so it reconnects them in the same task.
- **Serialized as `sends: [{busIndex, amt}]`**, a track INDEX for `outIndex`'s
  reason, written only when a track has one (`serializeSends`), so a song
  without sends is byte for byte what it was. Resolved wherever `outIndex`
  is: `applySet`, `mergeSet`'s third pass (for kept and fresh tracks alike,
  so an undo puts a send back with no branch in `applyTrackInPlace`), a mix
  deck's `finishLoad` (`refs`), and `duplicateTrack` copies them by id.
- **A loop is refused through either kind of edge.** `wouldFeedback` is a
  search over every way out of a track (its `out` and each send), not a walk
  down one chain; `setTrackSend` refuses and says so, `dropFeedbackSends`
  cleans a hand-edited song, and the builder's `reaches` is the same search.
- **Solo follows sends too** (`feedsOf`): soloing a shared reverb keeps what
  is sent to it, as soloing a bus keeps what is routed into it.
- **Outside p-lock**, like `out`.
- **A send amount takes an LFO, a lane and a macro pad**, as `send1`..`send4`
  (one key in both namespaces, like `mfx`): the first four buses of the
  track's deck, in the order they sit in (`deckBuses`, `busOrdinal`,
  `SEND_MOD_MAX`). Fixed names, so `LFO_KEYS`, `AUTOMATION_TARGETS` and
  `CONTROL_TARGETS` just list them; the knob carries `p-send<n>` beside
  `p-send`. Gated on the track having that bus to send to (`sendOrdinals`,
  the `live.sends` of `canModulateKey` / `canAutomateKey`), so the song
  builder never offers them. A fifth bus's send takes no modulation.
  **The knob's squared law is in the graph**: a send is a ConstantSource in
  the knob's own 0..1 (`rec.amt`) through a waveshaper that clamps and
  squares it (`sendShaper`) into the send gain's `gain`, so an LFO or a lane
  sums onto the amount in knob travel and can never push the gain past unity
  or under zero. `sendParam(t, key)` is that offset, made on demand. **A send
  at zero with an LFO or a lane on it stays wired** (`sendHeld`,
  `syncTrackSends`): that is a reverb throw. A lane writes nothing stored and
  is handed back to the knob when it stops (`releaseSendLane`, through
  automation.js's `_eqLanes`, as an eq band and `mfx` are). Removing a bus by
  hand renumbers the buses after it, and their send LFOs, lanes and pad
  assignments move with them (`shiftSendModsFor`, from the remove button
  only: an undo puts the whole session back). Reordering buses among
  themselves does not remap.
- UI: a small knob per bus a track could send to, in `.sq-track__sends`
  beside the `out` select (both after vol in `.sq-track__volrow`, one unit
  of the head so the three wrap together; `display: contents` on a phone), built by `paintSendKnobs` from
  `refreshOutputSelects` (which also prunes a send whose bus has gone). The
  row is rebuilt only when the list of buses or a name moved, since that
  function runs after every merge and a knob under the pointer must not be
  replaced. Not offered for the bus the track's whole output is already on.
  On a phone the knobs are not in the head: they are in the track's "more"
  menu, in its routing section beside `out` (`openTrackMenu`). The bus's `◂` line
  lists senders with their amounts.
- Builder: `setSend(song, track, bus, amount)` (MCP `set_send`),
  `summarizeTrack().sends`, `validate` counting a send as something reaching
  a bus.

## The master chain (`master.js`)

```
masterGain ─▶ [EQ low · mid · high] ─▶ [GLUE + trim] ─▶ [DRIVE] ─▶ masterLimiter ─▶ out
```

The master was a gain into a safety limiter, so every song left the app as
the bare sum of its tracks. This is the stage a mix bus has, opened from the
transport's `master` button (lit while anything is on).

- **`state.master = {low, mid, high, glue, drive}`** (`MASTER_DEFAULTS`,
  soundDefaults.js): three bands in dB (±12: a shelf at 120Hz, a bell at 1kHz
  Q 0.7, a shelf at 6kHz), glue and drive 0..1. All zero is neutral.
- **A neutral stage is out of the circuit, not set to do nothing.** A
  DynamicsCompressorNode delays its signal by its lookahead and adds makeup
  gain whatever its ratio, and an oversampled waveshaper filters, so a "glue
  0" left in the path would have changed every old song. `wire()` connects
  only the stages that are on, in one task: the links that come are made
  before the links that go are taken away. Crossing zero on glue or drive is
  therefore a few milliseconds of path change; inside the range every write
  is a `setTargetAtTime`.
- **Glue** (`glueSettings`): threshold −4 to −18dB, ratio 1.5 to 3, a 30ms
  attack that lets drums through, knee 10. The node's own makeup (0.6 of
  what it takes off full scale, in dB) is far more than a bus compressor
  should add, so a trim after it takes that back and leaves 0.6 of the cut a
  −6dBFS peak gets. The panel reads the node's `reduction` live.
- **Drive** (`driveSettings`, `driveCurve`): a fixed tanh curve, 4x
  oversampled, between an input gain that walks the signal up it and an
  output gain that takes most of the level back (a small signal keeps its
  level within a quarter dB at the bottom and gains under 3dB at the top).
- **Saved as `master`, only when something is on** (`serializeMaster`), so it
  is undoable, shared in a jam and versioned like any global;
  `applySet` / `applyGlobalsInPlace` write it through `setMaster`. Outside
  p-lock. A song with no `master` loads neutral, so a landed mix deck brings
  its own.
- **Not a mod target**, and the analyser that feeds the master meter and the
  clip indicator still taps `masterGain`, before the chain. Bounce and the
  compose panel's listen take the limiter's output, so both hear it.
- **Reasoned, not measured** against any hardware: the ranges are what a mix
  bus usually wants. The limiter after it is still the plain safety
  compressor, not a lookahead limiter. `test/master.test.js` pins the
  arithmetic; the nodes are the browser's.
- Builder: `setMaster(song, {...})` (MCP `set_master`), `summarize().master`.

## Macro pads (`macro.js`) — a Kaoss pad for the whole session

Several XY pads, each axis driving a list of parameters that **may span
tracks**. That crossing is the point: one thumb opening the bass filter while
ducking the lead's reverb is a move neither the mod matrix nor the automation
lanes can make, because both of those belong to a single track.

```
pad "sweep"   X -> bass · filter cutoff      Y -> lead · reverb wet
                   drums · crush                  pad  · delay fbk
```

- **Assignments speak the automation namespace** (`AUTOMATION_TARGETS`), which
  is the superset — `canAutomate` is broader than `canModulate` because it
  doesn't need an AudioParam — and `applyAutomationAtStep` already knows how to
  write every one of those keys with a short ramp, which is exactly what a pad
  wants. A pad move is one call per assignment into code that already existed.
- **The knobs move.** An LFO deliberately writes around the slider and leaves it
  as the base, because you aren't looking at an LFO. A pad is a control you
  stare at while playing it, so the assigned knobs sweep — the pad writes
  `input.value` (repainting via the knob's shadowed accessor) without
  dispatching, so a momentary move never reaches the stored sound.
- **Momentary is non-destructive by snapshot, not by avoidance.** Rather than
  route around the branches of `applyAutomationAtStep` that write `t.params` /
  `t.filter`, the pad records where every assigned parameter was on
  `pointerdown` and ramps back on release. **Latch** instead commits, by
  dispatching each control's ordinary `input` event — which is precisely "as if
  you had moved the knobs", so the patch, the p-lock snapshot and a save all
  see it.
- **Two ways to assign**: the right-click parameter menu (a third section
  beside the LFO and the lane), and **learn** — arm an axis, then touch any
  control. Learn puts `is-learning` on the overlay so the backdrop stops eating
  pointers and the panel drops out of the middle of the screen; without that
  there is no way to reach the control you're assigning.
- **Persistence**: `state.macroPads`, serialized beside `bpm` / `scale` /
  `patternMeters`. Assignments are stored **by track index**, not `t.id` —
  `createTrack` hands out fresh ids on every load, so ids don't survive. Live
  state keeps the id, so removing a track can't silently repoint an assignment.
- **Dice** (`diceMacroPad`) replaces the open pad's assignments with 2-3
  random parameters per axis and a random range each: tracks dealt
  round-robin from a shuffle so picks spread across the session, half from the
  instrument/filter and half from the rack (thirteen wets would crowd it
  otherwise). Muted tracks, `vol`, knobs owned by an LFO or lane, and an fx
  stage's sub-controls while the stage is bypassed are skipped.
- **`+ random`** beside it is the same deal without the clearing
  (`diceMacroPad(pad, {add: true})`): one more random parameter onto each
  axis, keeping what is there, so a pad can be grown a pick at a time.
- **A pad holds an fx stage wired in** (`stageHeldByMacro`, signal.js), as an
  LFO does: a momentary pad writes the wet without the control's handler, so a
  bypassed stage would otherwise move its knob and nothing you can hear.
- Pads are **global and not p-locked** on purpose: a performance macro that
  rearranged itself at every pattern switch would be unplayable.
- `CLASS_FOR_AUTO` (paramTargets.js) is the automation key → control class map
  the pad uses to find the slider behind a parameter, both to read the base it
  returns to and to move the knob. All 191 automation keys resolve.

## p-lock — a sound per pattern (`patternSound.js`)

Normally a track has one sound and 32 patterns of notes: move the cutoff and it
moves in all of them. **p-lock is per track AND per pattern** — the button lives
on the track, its state lives on the pattern you're on. So the bass can have its
own sound in the chorus while the verse and the middle eight go on sharing the
track's.

```
bass   pattern 1  unlocked -> t.baseSound   \ these two move together
       pattern 3  unlocked -> t.baseSound   /
       pattern 2  LOCKED   -> t.patterns[1].sound
```

- **Two stores, one live state.** `t.params` / `t.filter` / `t.eq` / `t.comp` /
  `t.fxConfig` / `t.lfoConfig` stay the one truth every other module reads.
  `switchPattern` writes the live sound back to whichever store owns the pattern
  being left (`p.sound` if `p.soundLocked`, else `t.baseSound`) and reads
  whichever owns the one being entered. Editing on an unlocked pattern is
  therefore editing the shared sound — that's what makes them move together.
- **The recall is diffed, and that's load-bearing.** Chain mode advances patterns
  at bar boundaries *inside the transport's scheduler callback*. Applying every
  parameter each time would re-register ~130 LFOs and regenerate the reverb IR
  every bar. Only what differs is touched: measured at +0.2ms over the unlocked
  baseline when two patterns share a sound, +2.5ms when they differ. The reverb
  decay only reaches `applyReverb` when it really moved (it rebuilds the IR).
- **Only enabled LFO entries are stored.** The mod matrix has an entry per target
  whether used or not; keeping all of them made a snapshot 12.9KB, so 32 patterns
  of one track was 0.4MB of a session that has to fit in a share link. Pruned
  it's 2.3KB. A key absent from a snapshot means *not modulated*, so
  `applyPatternSound` walks the **live** matrix and falls back to
  `defaultLFOConfig()` — otherwise an LFO from the outgoing pattern would keep
  running under the incoming one.
- **The toggle round-trips.** Locking keeps the sound you can hear, or restores
  what this pattern had if it was locked before. Unlocking hands the pattern back
  to `baseSound` but *keeps* its snapshot. Neither direction destroys anything,
  so a lock flipped by accident costs nothing even without reaching for undo.
- **The button state belongs to the pattern**, so it changes under you on a
  switch — `switchPattern` calls `refreshAllPatternLockUI()`.
- `serializeSet` calls `flushAllPatternSounds()` first: a sound is only written
  back when you *leave* a pattern, so without the flush the sound you can
  currently hear is the one thing a save would miss.
- **Loading recalls a LOCKED pattern's sound and nothing else**
  (`recallLoadedPatternSound`, the one call `applySet` and `mergeSet` share).
  The flush above is what makes that right: it leaves the track-level fields
  and `baseSound` agreeing, so re-applying `baseSound` on the way back in is a
  no-op for every session this app writes — and for a blob assembled some other
  way it silently undoes what the blob said. It did: the song builder writes
  `t.params` and has never heard of `baseSound`, so a sound edit from the
  compose panel was discarded on the active pattern (measured: cutoff 700 asked
  for, 1 loaded). On a pattern SWITCH the unlocked branch is still the whole
  point, so `recallPatternSound` keeps it.
- `clonePattern` copies `soundLocked` and deep-copies `sound`, so duplicating a
  locked pattern (button or drag) gives a locked duplicate that sounds the same
  and then diverges.
