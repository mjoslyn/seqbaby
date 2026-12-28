# Sessions on a running engine

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: liveSet / mergeSet and the audition, jam, undo / redo, recorded live sets, bounce.

## A session onto a RUNNING engine (`liveSet.js`) — and the audition

`applySet` is how a song arrives: it stops the transport, tears down every
track and voice, and builds the whole session again. That is right for opening
a song and wrong for every case where the session you are holding is *nearly*
the one that is playing — an undo, and the compose panel asking for a bassline
while you are listening to the drums. Writing a turn straight in with
`applySet` is what used to silence the track you were playing.

```
mergeSet(s)   validate  ->  globals  ->  tracks gone  ->  tracks made / kept
              (first,       (each        (removeTrack)    (loadTrackFromData,
               nothing       guarded                       or updated in place)
               torn down     on having
               on a throw)   moved)      ->  the sends and sidechains  ->  order
```

- **Three pieces, and two of them were already written.**
  `applyGlobalsInPlace` and `applyTrackInPlace` are history.js's in-place
  restore, moved here: an undo and an audition want the identical thing, and a
  second copy is how the two would come to disagree about what putting a track
  back means. history.js still owns *when* a session is written; this owns
  *how*. `mergeSet` is the new part — the tracks that appeared, the ones that
  went, and the ones whose engine changed under them.
- **Undo goes through it too.** Stepping back across an added track used to
  fall back to `applySet` and stop the transport; it doesn't now. The old split
  was never about undo, it was about not having a merge (see the undo section).
- **A track that needs its voice rebuilt is removed and re-made**, through
  `loadTrackFromData` — session.js's own per-track reader, the one `applySet`
  uses, exported for this. Rebuilding a voice in place would be a third loader.
  `MERGE_REBUILD_KEYS` is `TRACK_REBUILD_KEYS` minus `outIndex` /
  `compSourceIndex`: history falls back to `applySet` for a re-routed send
  because the track it now points at may itself be being rebuilt, but a merge
  resolves every send in a pass of its own, and `routeTrackOutput` re-points a
  live output under a fade. Re-pointing is not rebuilding.
- **Which live track an incoming track IS, is `alignTracks`.** Identity is
  `engineKey` plus `name` — what the compose tools address a track by and what
  a person reads down the left of the studio — matched in three passes: same
  slot, then anywhere, then whatever is left in order. The first pass is the
  case that matters: a session that went to the model and came back with a
  track appended matches straight down the line, so **nothing that was already
  playing is touched at all** (measured: the other six tracks keep the same
  `voice` and `fxRack` objects). The third is what makes a rename or an engine
  change an edit to a track rather than one track going and another arriving.
- **Three passes over the tracks, and the order is forced.** Nothing can be
  updated in place until every track exists, because a sidechain source is an
  INDEX into the incoming session and may name a track made a moment ago; the
  sends are resolved after that for the same reason; and only once every
  cross-track reference is an id may the list be reordered (`setTrackOrder`,
  then `placeBusesLast`). Exactly `applySet`'s rule.
- **The transport is not in the format, and neither is the view.** `applySet`
  stops the transport as a consequence of tearing down, never as a decision, so
  a merge simply doesn't. `activePattern` is left alone too, the call history.js
  already makes: moving the playhead to another pattern mid-bar is not a change
  to the song.
- **A pattern slot past the end of an incoming track's list is empty**
  (`applyTrackInPlace`), as `applySet` would leave it: a sparse song writes
  only the slots it uses, and a slot the live track had filled used to keep
  its notes through the merge.
- **A blob's own fields win over its `baseSound`**, and both loaders now say so
  — `recallLoadedPatternSound` (patternSound.js) is the one call they share.
  Only a LOCKED pattern's sound is recalled on a load; an unlocked one shares
  the track's, and the track-level fields the blob just wrote ARE that sound.
  `applySet` used to re-apply `baseSound` over them, which for every session
  this app writes is a no-op (`serializeSet` flushes, so the two agree) and for
  a blob assembled another way silently undid it. The song builder writes
  `t.params` and has never heard of `baseSound`, so that was every sound edit
  the compose panel made: measured, asking it to open the filter moved
  `t.filter.cutoff` to 700 and the load put it back to 1.
- A track that appears joins on the step everyone else is on — `createTrack`
  has set `trackTick` from `state.tick` since long before this, for exactly
  this case. Measured: merging a track into a playing session leaves `playing`
  true and the tick monotonic throughout, and the new track's meter comes up at
  the level its steps deserve.
- Exposed as `window.seqbaby.mergeSet` (appApi.js), beside `applySet`.

### The compose panel's audition (`app/ComposeChat.tsx`)

A turn that changed the song no longer lands in the studio. It lands in a
**review bar** between the log and the input, with three buttons:

```
audition   merge it into what is playing, keeping the session it replaced
stop       write that session back — the changes are still on offer
keep       they are the song now — and a version of it is saved
discard    throw them away (putting back the pre-audition session first)
```

- **Both directions are one call.** Auditioning merges the turn's session;
  stopping merges the one captured on the way in. `before` on the proposal is
  that session, and `null` means the changes are not in the engine at all yet.
- **Keeping mid-audition writes nothing.** The engine is already playing them,
  hand edits since included — which is the right answer to "keep what I am
  hearing". Stopping takes those hand edits back with it; undo reaches them,
  which is why it is a button and not a confirm dialog.
- **Nothing had to be told about undo.** history.js watches the events an
  interaction ends in, so the click on `audition` banks the merge as one
  labelled step (the label comes off the button's own text) — and `keep`
  mid-audition changes nothing, so it leaves no second entry. Undoing across it
  does fall back to `applySet` and stops the transport, which is what the
  `stop` button is for.
- **Keeping autosaves a version**, because nobody presses the top bar's `save`
  in the middle of a conversation — a kept turn used to live only in the tab it
  was asked for in, one reload from being a transcript about a song that never
  got the changes it describes. The rule is the top bar's exactly (`saveSong`,
  the open song, branching off `openSong.versionId`), so a conversation started
  from an older version still branches rather than burying it, and the store is
  moved on to the version just written so the next save — from here or the top
  bar — hangs off it. What is saved is the ENGINE's session, not the turn's:
  mid-audition that is the changes plus anything moved by hand since, which is
  the same thing `keep` means. The version is labelled `compose` (`label` on
  `saveSong`), so the tree says which saves nobody pressed. Deliberately NOT
  with what was asked for: that copied the transcript into `song_versions`,
  a second table its privacy then depended on.
  **Nothing is saved when there is no song to save into** — signed out, a
  session nobody has named, or a template, whose first save MAKES a song and is
  therefore a decision with a name attached. Inventing one here would put a row
  in somebody's list under a name they never saw, so the line where the review
  bar was says `press save to keep it for good` instead. It says what happened
  either way: a `keep` that kept nothing anywhere is the thing worth knowing.
- **A new song written over the open one asks where it is saved.** A
  proposal is `newSong` when the genre tab built it, or when nothing the
  session had written survives in what came back (`replacesAll`, by engine +
  name). With a song of the account's open, the review card then has two
  keeps: `keep + save new song` (`autosaveKept({title, tags})`: `saveSong`
  with no id, `titleGenerated`, the turn's name or `suggestNewSongName`, the
  open-song slot moved onto it, the transcript adopted by it) and `keep +
  save as its next version` (the ordinary autosave). An ordinary edit keeps
  its one `keep + save`.
- **A genre build asks about unsaved changes first** (`buildGroove`,
  `pendingBuild`): with a song of the account's open and
  `hasUnsavedChanges()`, a card in the drawer (not an engine dialog, which
  would sit under the drawer) offers `save, then build` (the open song's
  next version), `build without saving` or `cancel`. Only the genre tab:
  a typed ask is not known to be a new song until it comes back.
- **Sending the next message settles the last proposal.** The session being
  serialized is what the model is being asked about, so whatever is in the
  engine — an audition included — is what that turn builds on, and there is
  nothing left to put back to.
- **A closed drawer hides the bar but not the audition**, so the `compose`
  button carries a dot and says which state it is in. An extra track playing
  with nothing on screen explaining it would be a bug report.
- **Every write is at once**: audition, stop, keep and discard each merge
  their session the moment they are pressed. There used to be a picker for
  landing them on a bar line with a sweep, a fade or a written bridge
  (`transition.js`); it was taken out.
- `new`, and opening a different song, drop the proposal: `before` describes a
  session that is no longer there, and putting it back would undo the `new`.
- `applySet` is still the fallback in `writeLive`, for an engine cached from
  before `mergeSet` shipped. It costs the transport, which is the thing the
  merge exists to avoid, but it is never silence.

## Jam — several studios, one song (`jam.js` + `jamSync.js` + `app/JamPanel.tsx`)

A jam is a room whose members all hold the same session and hear about each
other's edits as they happen. Anyone with the link (`?jam=<id>`) can join, no
account needed — the same trust model as a share link, because the point of
the link is to send it to someone.

```
studio A ──edit──▶ jam.js ──diff──▶ JamPanel ──▶ WebSocket ──▶ JamRoom (Durable Object)
                     ▲                                                     │
studio B ◀──mergeSet── jam.js ◀──patch── JamPanel ◀── WebSocket ◀──────────┘   (presence: who is here)
```

- **Nothing is instrumented, for history.js's reason.** The engine half
  watches the same interaction events the undo stack does, waits the same
  420ms, and asks `serializeSet` whether the session changed. Whatever changed
  it is sent — the step grid, a knob, a generator, a compose turn kept, an
  undo. A feature added later reaches the room without knowing jam.js exists.
- **Opening a different song, or pressing `new`, leaves the jam instead of
  broadcasting it** (`onSessionArrived`, on `seqbaby:setapplied` /
  `seqbaby:newset`): a whole session arriving locally is a different song, not
  an edit to the one the room is on, and handing everyone else in the room a
  song they never asked for is not what "open" means here. The song stays open
  on this screen exactly as pressing `leave` promises — jam.js just calls the
  `leave` it was handed by `startJam` instead of scheduling a flush. The one
  exception is still the room's own session landing (`applying`, e.g. a
  newcomer's first sync or a resync): that is what the room already knows, so
  there is nothing to leave over.
- **What goes on the wire is a diff** (`diffSession`, jamSync.js) against the
  session the room last agreed on: per key for objects, per index for arrays
  of objects, whole replacement for a step lane. A knob turn is a few hundred
  bytes (measured: 363 for a step toggle on a 397KB session); a sample is sent
  once, when it arrives, never on the knob turns after it. Concurrent edits to
  different subtrees compose without a conflict to resolve; two people on one
  knob is a race the later message wins.
- **A peer's patch lands through `mergeSet`**, so nothing that was playing
  stops (measured: the transport stays running under incoming edits). A
  newcomer's first session is the one exception: `applySet`, because a song
  arriving whole is what a teardown is for.
- **Two guards, then a resync.** A patch carries the track count it was made
  from and the identity (engine + name) of every track it touches. A receiver
  whose copy disagrees — a track removed under it — refuses the patch
  (`ok: false`) and the shell asks that peer for the whole session
  (`need-state`). A refused patch costs one full sync; a misapplied one would
  land on the wrong track. One outstanding ask at a time.
- **A peer's edit is an undo step here**, in their name
  (`markExternalEdit`, coalesced per peer), because left OUT of the stack the
  next local edit's entry would carry it, and undoing that would take theirs
  back silently. On the stack it is a step with a name on it; undoing it is an
  edit like any other and goes back out. There is one song.
- **A peer's edit also draws a colour-coded border** (`jamActivity.js`) — on
  the track, the specific knob, and the pattern slot their patch reached
  into — so player 2 turning up the fuzz wet is a purple ring around that
  exact knob, not just a number that moved. The colour is player 2's own,
  recomputed from their id with the identical hash JamPanel.tsx's presence
  dots use (`peerColor`), so nothing has to be threaded through the wire to
  agree on it. It reads the same diff `mergeSet` just applied — which track,
  which field — rather than diffing before/after DOM. **The ring stays**: it
  answers "who last changed this", not "something just changed", so it holds
  the colour until either another peer's patch reaches the same control or
  this screen changes that exact control by hand, which takes it back off —
  a peer's write never dispatches `input`/`change` (it assigns `.value`
  straight through knob.js's shadowed accessor), so the same listener that
  clears a local edit never fires from one. Track and pattern borders have no
  one control to tie an edit to, so those hold the last peer's colour until
  another peer's patch touches them again. A whole-tracks-array replace (a
  track added or removed under a patch) has no fine-grained path to read a
  border from and is left alone; the track list repainting is activity
  enough to see.
- **Joining takes the room's session.** A newcomer asks the longest-present
  member (`hello`, by presence `joinedAt`) and sends nothing until it arrives;
  nobody answering within 8s leaves them with what they have, which then IS
  the room's song. Whoever started the jam is only the first member: the room
  outlives them. `DefaultTemplate` skips a `?jam=` load for `?s=`'s reason.
- **Play and stop stay each person's own decision; where a start LANDS is
  shared.** Pressing play while in a jam calls `jamTogglePlay()` (jam.js)
  instead of `togglePlay()` — nobody else's screen is asked to do anything —
  but a start no longer always begins at step 0. `phase` is a virtual beat
  that keeps going whether or not anyone is actually playing: the wall-clock
  instant (`originMs`) that would be its step 0, at the bpm it was set at.
  Pressing play computes the step that beat is on right now
  (`currentPhaseTick`), starts there, and re-broadcasts the same origin
  unchanged (`{type:"playhead", originMs, bpm}`) so a later joiner still
  lands on the beat rather than on whenever they last heard about it. The
  first press in a room has no `phase` yet and starts at step 0 like solo
  play always has, which is what seeds it for everyone after. `startPlayback`
  / `stopPlayback` (transport.js) are the two idempotent halves `togglePlay`
  used to do as one toggle, and `startPlayback` now takes an optional `tick`
  to start counting from instead of 0 — a track's own `trackTick` lands at
  `tick * speed`, so a 2x track still starts at its own equivalent position.
  There is still no shared clock: each browser renders the sequence on its
  own AudioContext from the moment IT presses play, at its own sample
  rate — this lines up which STEP plays, never the audio samples, and two
  browsers across a network sharing a sample clock is exactly as impossible
  as it always was. A `phase` that's gone stale (the room went quiet an hour
  ago) still answers "which step" — that's fine, the point is that two
  presses land in the same place in the pattern, not that a press summons a
  beat nobody asked for. Nothing here touches the euclid ring's or a synced
  LFO's own phase (`_transportStartTime`, `euclidOrigin` in lfo.js) — those
  still start fresh from whatever moment this screen pressed play, exactly as
  solo play always has; only the pattern's own step count (`state.tick`,
  `t.trackTick`) is aligned.
- **Not shared**: the view (`activePattern` is stripped, as history.js strips
  it). Automated fields are pinned as history pins them (`pinAutomated`,
  exported for this), so a lane rewriting the cutoff every step is not
  traffic.
- **The engine knows nothing about the transport, the panel nothing about
  sessions.** jam.js takes a `send` and is handed what comes back
  (`window.seqbaby.jam`); JamPanel.tsx owns the socket, presence, the invite
  link, and the message envelope. Cutting a message into parts a frame will
  carry is `lib/jamWire.js` — the shell's, not the engine's, because
  public/js is kept out of the Next graph. A dropped socket keeps the room
  and reconnects with backoff (1s doubling to 15s), keeping `leave` on offer.
- **The room is a relay with a guest list** (`workers/jamRoom.ts`): one
  Durable Object per room id (`idFromName`), reached at `/api/jam/<room>`,
  which `worker.ts` routes before Next sees it (a route handler cannot hand
  on an upgrade). A member's first frame is `{t: "join", id, name, color,
  joinedAt}`, kept as the socket's attachment (hibernation-safe); every
  `{t: "msg", part}` goes to every other member as is; the object sends
  `{t: "presence", peers}` to everyone whenever the list changes (a join, a
  rename, a socket closing). The same member id connecting again replaces
  the older socket. `ping` is answered without waking the object. At most 32
  members, 256KB a frame.

## Undo / redo (`history.js` + `historyStore.js`)

A stack of whole-session snapshots, not a log of inverse commands, and nothing
had to be instrumented to fill it.

```
edit ──▶ (420ms of quiet) ──▶ serializeSet() ──▶ fold onto the last snapshot
                                                        │
                            identical? ─ yes ─▶ no entry, nothing changed
                                       └─ no ──▶ push it (sharing everything
                                                  that did not move)
```

- **The stack is fed by watching, not by being told.** The alternative was a
  `markEdit()` call at every mutation site — the step grid, the roll, both
  generators, the dice, clear, every track button, the pattern bar, all 1063
  parameter controls — and the first one anybody forgot would be an edit you
  cannot undo. Instead one delegated capture-phase listener watches the events a
  human interaction ends in (`pointerup` / `keyup` / `change` / `input` /
  `drop`), waits for the gesture to settle, and asks the session whether it
  changed. Whatever produced the change is undoable without knowing history.js
  exists. Capture phase because the step grid and the roll stop their events
  from bubbling.
- **`serializeSet` is the snapshot**, which is what makes "cannot be forgotten"
  true: a field it missed would already be a field a *save* loses. 4ms on a full
  six-track, 32-pattern session (389KB), taken once per settled gesture.
- **Structural sharing is what makes it affordable** (`shareStructure`). Each new
  snapshot is walked against the previous one and every subtree that did not
  change is replaced by the OLD one's object, so toggling a step costs one
  pattern object and the other 191 in the session are shared with every earlier
  entry. Memory is proportional to what changed, not to the depth of the stack.
  The same pass answers three questions at once: what to store, **whether
  anything changed at all** (`shareStructure(last, fresh) === last`), and — since
  adjacent snapshots are then `===` everywhere they agree — what the restore has
  to touch.
- **Restoring never stops the transport.** A snapshot goes back through
  **`mergeSet`** (liveSet.js) — the session format written onto a running
  engine, tracks appearing and going included — so stepping back across an
  added track, an engine change or a re-routed send costs what stepping back
  across a step toggle costs. history.js decides WHEN a session is written;
  liveSet.js is the whole of HOW, shared with the compose panel's audition,
  which needs the same thing for the same reason.
  It used to split — an in-place diff for the cheap cases, `applySet` wholesale
  for anything needing a voice or the graph rebuilt — and the split was never
  about undo, it was about not having a merge. `applySet` survives as the last
  resort if one ever throws partway: the merge writes as it goes, so a throw
  leaves a session that is half of each, and a rebuild from nothing is the only
  way back to a state anybody can name. An undo that half lands is worse than
  one that costs a beat.
  Measured: every field of the format mutated one at a time, written and then
  stepped back, comes back byte for byte — with `playing` true and the tick
  monotonic throughout, a track added and a track removed included.
- **A parameter under an automation lane is pinned** (`pinAutomated`). While the
  transport runs, an enabled lane rewrites the field it automates on every step
  (`t.filter.cutoff`, `t.params[k]` for a voice with no AudioParam behind
  that key, and the fx stage's config field, `fxLanePath` in constants.js,
  which the rack reads to decide whether a stage is wired in), and that is not
  a value anybody can hold — the lane overwrites it a sixteenth later. Left
  alone it would fill the stack with entries nobody made and hand an undo back
  whatever the lane happened to be at. So those fields are pinned to the
  previous snapshot's, in `baseSound` and the locked pattern's `sound` as well,
  because `serializeSet` flushes the live sound into those on its way out. For
  as long as the lane is on, playing or not: stopping leaves each field where
  its lane last put it, and pinned only while playing, the stop click itself
  was an undo entry and the song read as unsaved.
- **Which pattern you are LOOKING at is not in the history.** Chain mode advances
  it from inside the transport's scheduler and a queued switch commits a bar
  after the click asking for it — neither is an edit, and both would otherwise
  leave an entry whose undo, having nothing else to put back, did visibly
  nothing. An undo changes the song, never the view.
- **A drag is one entry.** `input` and `change` events coalesce by their control
  element inside a 1.2s window, so a knob dragged in three goes steps back in
  one. A step painted across eight cells is one gesture and therefore one entry
  already. An edit made after an undo never coalesces — it is a new branch, and
  the redo in front of it is dropped.
- **A whole session arriving is one step, not an edit inside one.**
  `applySet` and `newSet` announce themselves (`seqbaby:setapplied` /
  `seqbaby:newset`) rather than calling in, so session.js knows nothing about the
  stack. The first to land before anything has been edited *replaces* the
  baseline — a `?s=` share link loads a beat after boot, and undoing back to the
  starter tracks nobody asked for would be nonsense — and after that it is a step
  like any other, which is what makes an accidental `new` recoverable.
- Ctrl/⌘-Z and ⌘-shift-Z (and ctrl-Y), plus the two buttons in the transport.
  Text fields keep the browser's own undo: retyping a track name is the field's
  history, not the song's.
- `historyStore.js` has **no imports**, for `chanceGen.js`'s reason: the stack
  and the fold are pure functions over plain objects, so `node --test` exercises
  them (`test/history.test.js`) — including the sharing claim, measured by
  counting distinct pattern objects across a 200-entry stack.
- The stack is **in memory and per page**, capped at 100 states. `new` still
  confirms before it blanks a session with work in it: undo can bring it back,
  but only until the tab goes.
- **It also knows what is unsaved** (`hasUnsavedChanges`, `markSaved`). A save
  point is a snapshot: the session as it arrived (boot, a song opened, a share
  link, `new`) or as it was last saved, shared or exported, compared with the
  stack's own `live` by `sameTree`, so an edit undone back counts as none and a
  lane rewriting a knob counts as nothing. The shell marks its saves
  (SaveButton, SongsMenu, the compose autosave) with the blob it sent, so an
  edit made while a save was in flight is still unsaved. `hasUnsavedWork`
  (session.js) adds "and there are notes in it", and that is what asks:
  `new`, the logo (`onLeaveStudio`), opening a song, version or remix over
  this one (`window.seqbaby.confirmDiscard`, via app/songs/confirmDiscard.ts),
  and the browser's own `beforeunload` prompt for a reload, a closed tab or any
  other link (`installLeaveGuard`, skipped under `?embed`).

## Live sets (`setRecorder.js` + `setFormat.js` + `app/set/[id]`)

The transport's `set` button records a performance: from play (or now, if
armed while playing) to stop. A set is a starting picture of the studio (the
song, every mix deck's song, the mix runtime, which clip each track is on,
every transport counter) plus a timeline of events stamped with the STEP they
were in place for and a `frac` of the step before. `setFormat.js` says what the
events are.

- **The clock is the step.** The transport calls one hook at the top of every
  step (`setStepHook`, transport.js). Recording samples the performance state
  there and diffs it (`perf`: clip slots, stopped / frozen / queued, mute,
  solo, scene, queue, mode, view, the fill button, the mix runtime and every deck,
  `captureMixRuntime`); replaying writes those diffs back at the same step.
  Sampling instead of logging means every way of launching a clip or moving
  the crossfader is caught without instrumenting it.
- **Logged**: `ctl` (a control's own input / change event, located by track
  ref `deck:n` plus its most specific class, replayed through the same event),
  `patch` (the song or a deck's song as jamSync's diff, on the interactions an
  edit ends in, written with `mergeSet` / `mergeDeckB`), `macro` (a havoc pad
  gesture, `onMacroGesture` / `playMacroGesture` in macro.js), `deck` /
  `eject` / `mix` (from `onMixEvent` in mix.js, emitted from the outermost
  call only). A replayed deck asks for the id it had (`loadDeckB`'s
  `info.id`), so refs and ids line up without a map.
- **Replay** (`window.seqbaby.sets`): `load` restores the start
  (`restoreStart`, transport stopped), `play`, `pause` (stops the transport,
  keeps the counters for the next play: `pendingCounters`), `seek` (restore,
  then the events up to a step with only each control's last value),
  `forkPoint` (the studio as it stands, as a new start).
- **Fork is an overdub.** `forkPoint()` is the studio as it stands plus
  `rest`: the events the set has not laid down yet (numbered as they were,
  with the set's own tick in the counters), its length and its sampled state.
  The player puts it in IndexedDB (`app/set/forkStore.ts`, it is megabytes
  with samples) and opens `/studio?fork=1`; `app/SetRecordPanel.tsx` takes
  it and calls `openFork`, which restores the studio, arms the recorder and,
  when there is a `rest`, makes a replay flagged `overdub`. The transport's
  own play press starts both (`onTransport`); each step runs the set's step
  and then the recorder's (`step`), so the sample holds whoever moved it,
  and every logged event the set plays is logged again in the new recording
  (`carryOver`: a control, pad or deck move pushed where it landed, an edit
  taken as the diff against the recorder's own base). The set's writes are
  diffs, so a clip launched or a knob turned on top stays until the set
  moves the same thing. One take: stop ends both, and when the set runs out
  the transport and the recorder go on alone. The saved set carries
  `forked_from` / `fork_step` and plays back as both. A fork from the end of
  a set has no `rest` and is a plain fork.
- **The player's frame is open while it plays** (scroll, views, panels):
  what is touched there is the frame's alone, the replay goes on over it and
  a seek puts the set back. It is covered only while the studio is set up.
- **Storage**: a `sets` row (0003_sets.sql) for the lists, the recording in R2
  at `sets/<id>/set.json`, at most `SET_MAX_BYTES` (48MB of JSON) each and
  `SET_MAX_PER_ACCOUNT` (200) an account (lib/setRecording.js; the route
  refuses an oversized body before parsing it). `lib/data/sets.js`, its rules in
  `test/data.test.js`; routes `app/api/sets` (bodies are megabytes). The
  server's reading of the format is `lib/setRecording.js`, held to the
  engine's by `test/setFormat.test.js`, since public/js stays out of the Next
  graph. Sets show on the owner's profile (private ones to the owner only) and in settings (`app/settings/SetManager.tsx`: play, rename, publish, delete).
- **The player** (`/set/<id>`) is the real studio in a visible same-origin
  frame on `/studio?embed`, as tall as the window leaves.
- Known limits: computer-keyboard notes are not recorded; a step edit lands
  on the interaction that ends it (a long paint arrives at pointerup); the
  crossfader by hand is sampled per step.

## Bounce (`bounce.js` + `offline.js` + `workers/bounceJob.ts`)

A bounce is RENDERED, not recorded: faster than real time, lossless, exact to
the bar, with stems, and the studio is not touched (it can go on playing).

```
bounce.js ─▶ a hidden frame on /studio?embed&offline=<seconds>&sr=&ch=
              (a second engine, on an OfflineAudioContext)
           ─▶ frame.seqbaby.renderOffline(session, {seconds, tail, pattern, stems})
           ─▶ an AudioBuffer: channels 1/2 the master, a pair per stem ─▶ WAV / zip
```

- **Nothing is rebuilt for offline.** The engine is not a graph that can be
  handed to Tone.Offline: the transport schedules a lookahead at a time, the
  setter LFOs, lanes and granular voices run on timers and animation frames,
  and the worklets take notes as messages a few steps ahead. So `?offline=`
  boots the ordinary engine with an OfflineAudioContext where the studio has
  an AudioContext (`makeOfflineContext`, called from `init()`; Tone is bound
  to a `Tone.Context` with `clockSource: "offline"`, so its ticker is off),
  and `renderOffline` drives it a slice at a time: render 512 frames,
  `suspend`, move a VIRTUAL CLOCK to the audio time, run what came due, emit
  Tone's `tick` so the transport schedules its next lookahead, `resume`.
- **The virtual clock** (`installClock`, installed when the render starts):
  `setTimeout` / `setInterval` / `requestAnimationFrame` /
  `requestIdleCallback` and `performance.now()` are replaced by ones on audio
  time, so a 250ms timer fires 250ms of AUDIO later however fast the audio is
  made. Virtual ids sit above `0x40000000`; clearing a real id falls through.
  Each slice also yields one real macrotask (a MessageChannel, since a nested
  `setTimeout(0)` is clamped to 4ms) for promises and worklet messages.
- **The render waits for loads** (`watchLoads`: `fetch` and the context's
  `decodeAudioData` are counted from init; quiet for 250ms) and imports the
  guitar's and bass's amp captures first, or the opening bars would play the
  stand-in.
- **Where bar 1 lands** is read off the transport (`scheduleOnce` at 0) and
  the result is trimmed to it. At the end the transport is stopped with
  `transport.stop(time)`, not `stopPlayback` (which cuts the master), so what
  is ringing rings into the tail.
- **Stems**: the destination has 2 + 2N channels (32 at most, so 15 stems a
  pass; more stems are more passes, a frame each). Each stem is a tap of a
  track's `fxRack.output`, folded to stereo and split into its pair
  (cue.js's `multi` wiring). The stems are the tracks that go straight to the
  master (`outIndex` unset), buses included, so they sum to the mix before
  the master chain; a track routed into a bus is in that bus's stem. A stem
  that made no sound is left out. With stems the download is one zip, stored
  not compressed (`zipStore`).
- **`planBounce(mode, pattern)`** is what plays and for how long: `pattern`
  holds the scene's pattern (the one on screen; it used to render pattern 1)
  for its longest part rounded up to bars of its meter; `song` is the chain
  of non-empty patterns at their repeat counts and meters from the first
  non-empty one, or the arrangement in arrange mode.
- **`ring out`** (the dialog's box, on for a song): up to 4s after the last
  bar, cut where it falls under -60dB. Off, the file is exactly the bars with
  a 3ms fade: a loop.
- **What is rendered is the SONG** (`serializeSet`): not a mix deck, the
  master fx bus or the cue, which are the desk's. Mutes and solos are the
  song's and are heard.
- **The fallback** is the old real-time recording (`bounceRealtime`:
  MediaRecorder, opus, decoded back to WAV), used where
  `OfflineAudioContext.suspend` is missing (Firefox) or when the render
  throws.
- `window.seqbaby.bounce(mode, {stems, tail, stem, pattern})` returns the
  files without the dialog; `renderOffline` exists only on an offline engine
  and can run once (the context is used up).
- Measured in headless Chromium: a one-bar pattern in 2.5s and an 8.7s song
  with four stems in 4.3s, most of it the frame's load. Not compared sample
  for sample against the real-time path.

### On the server, for a link (`workers/bounceJob.ts`, `lib/bounceJobs.js`)

The dialog's `get a link` runs the same render in the Worker's own browser
(Browser Run, the `BROWSER` binding the compose listen uses) and keeps the
file in R2 for a day behind a link, which is also mailed to the account.

```
POST /api/bounce {session, mode, pattern, stems, tail, name}  (signed in)
  ─▶ R2 bounces/<id>/input.json, BounceJob.start ─▶ {id, token}
alarm: puppeteer opens <origin>/studio?embed, fetches the song
  (/api/bounce/status?...&input=1), applySet, seqbaby.bounce,
  PUT /api/bounce/upload/<id>?t=<uploadToken>   (worker.ts, streamed into R2)
GET /api/bounce/status?id&t   ─▶ {status, url}   (the studio polls)
GET /api/bounce/file/<id>?t   ─▶ the file          (worker.ts, streamed out)
```

- One `BounceJob` Durable Object per job (migration tag `v2`); the object
  named `u:<account>` is that account's allowance (`BOUNCE_PER_HOUR`, 10).
- The progress dialog can be closed (`onDismiss`): the poll goes on, the bounce
  button comes back, and the link dialog opens when the file is ready.
- Two tokens: the one in the link (poll and download), and an upload token
  that never leaves the server, so a link's holder cannot replace the file.
- The upload and download are in `worker.ts`, not Next routes, because both
  are streams of up to `BOUNCE_MAX_FILE_BYTES`. So, like jam and compose,
  the server render needs `npm run preview` or a deploy; under `next dev`
  the dialog says the deploy cannot render on the server.
- Limits: a song of at most `BOUNCE_MAX_SECONDS` (8 minutes), a session of
  48MB. A second alarm deletes the file and the job after `BOUNCE_KEEP_MS`.
- **Not run on a deploy**: the in-page half is the client render, which is
  tested; Browser Run, the upload and the mail are untested from here.
  `test/bounceJobs.test.js` holds the helpers.
