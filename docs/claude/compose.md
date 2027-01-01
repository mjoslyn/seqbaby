# Compose

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the compose panel, jobs, limits, models, the planner, polish, the listen, the record, the genre picker.

## Compose chat — and whose key it runs on

The same tools the MCP server hands an external agent, offered in the studio as
a panel: say what you want, and the song open in front of you changes. The
song's state is never kept here — the studio's session is the truth and each
message resends it, so an edit made by hand between messages is what the next
one edits. The reply is not written back on its own: a turn that changed the
song lands in a review bar, to be auditioned into what is playing or kept (see
the audition section below).

```
panel ──▶ POST /api/compose ──▶ ComposeLimits.take ──▶ ComposeJob.start(input, apiKey?)
   │                              (one object per        (one object per job; the
   │                               usage bucket)          turn runs in its alarm)
   └── polls /api/compose/status?id=&t= ◀── ComposeJob.progress() ◀── runComposeTurn
```

- **A turn is a job, not a request.** Writing a whole song is dozens of model
  rounds over minutes, longer than a request may run. So the route starts a
  `ComposeJob` Durable Object (`workers/composeJob.ts`, one per job) and
  answers immediately, and the browser polls. The object runs the turn in its
  ALARM, which may run for fifteen minutes with nobody waiting on it; the
  session going in and the song coming out are in R2 (`compose/<id>/`), since
  a session can be bigger than a Durable Object value, and an hour after the
  turn a second alarm deletes all of it. An alarm that is retried after the
  turn began reports an interruption rather than spending the tokens twice.
  Locally it needs `npm run preview`: `next dev` has no Durable Objects.
- **A turn runs on the deploy's key and needs an account** (the spend is
  the site's). The bring-your-own-key path is gone: the panel has no key
  field, the route refuses a turn without a signed-in account (401) or with
  no `ANTHROPIC_API_KEY` on the deploy, and a key an earlier version left in
  localStorage (`seqbaby.anthropicKey.v1`) is cleared on the next visit.
  `compose` sends a signed-out visitor to the sign-up tab
  (`signupHref`, lib/safeNext.js, `next` the studio URL, which the
  confirmation email carries back). `ComposeJob.start` still takes an
  optional key and `lib/composeKey.js` its shape check; nothing passes one.
- **An unlock code lets a visitor compose without an account** (`lib/unlock.js`,
  the `COMPOSE_UNLOCK_CODE` secret). The link is `/studio?unlock=<code>` (or
  `/?unlock=`): next.config.mjs redirects it to `/api/unlock`, which checks
  the code, sets the `sq_unlock` cookie (httpOnly, a year) and lands on
  `/studio` with the code out of the address bar; a wrong code just lands.
  The cookie never holds the code: it is a random visitor id and an HMAC of
  it keyed by the code (`mintUnlock` / `readUnlock`), so each unlocked visitor
  has limits of their own (`bucketFor`'s `unlock/<id>`) and **rotating the
  secret cuts off every link and cookie at once**. The compose route accepts
  an account or a valid cookie; the studio page reads the same cookie to
  enable the panel. An unlock also gets a model menu of the deploy's model
  plus sonnet and opus (`allowedModels`, composeModels.js; an account on
  `COMPOSE_MODEL_PICKERS` still gets every model), and the route honours a
  pick only from that list. Signed out there is no song to save into, so a
  kept turn says to press save. `test/unlock.test.js`.
- **Free compose: a few turns with no account** (`lib/freeCompose.js`, on
  wherever a signing secret AND `TURNSTILE_SECRET_KEY` exist, since without
  the robot check a new visitor cookie is free for the asking;
  `COMPOSE_FREE_NO_CHECK=1` runs it without one for local dev;
  `COMPOSE_FREE_TURNS=0` turns it off). A
  signed-out visitor without an unlock gets `COMPOSE_FREE_TURNS` (5) turns per
  `COMPOSE_FREE_WINDOW_DAYS` (30), always on `FREE_MODEL` (Haiku), whatever
  the browser asks for. Three limits, each a `ComposeLimits` object, taken in
  order and given back if a later one refuses: the visitor (`free/<id>`, a
  signed cookie `sq_free` minted by the compose route, after Turnstile when
  `TURNSTILE_SECRET_KEY` is set: `lib/turnstile.js`, `app/turnstile.ts`), the
  address (`freeip/<hmac of the IP>`, an IPv6 address counted as its /64 by
  `ipNetwork`, `COMPOSE_FREE_IP_PER_DAY`), and the site
  (`free-site`, `COMPOSE_FREE_SITE_PER_DAY`), which bounds the worst case. A
  refusal answers `signup: true`; the panel's `FreeStrip` says how many are
  left and links to sign up. `test/freeCompose.test.js`.
- **The view token is how a browser proves a job is its own** to poll: a job
  holds somebody's song. An account still reaches its own jobs without one. The
  status route tries the token first and only then resolves a session: this
  is polled every couple of seconds for as long as a whole song takes. Only
  the route can reach a job object, so there is no worker token any more.
- **The limits ration the WORKER, not the bill.** `MAX_IN_FLIGHT` /
  `MAX_PER_HOUR` are per account (`users/<id>`), because a turn holds a
  15-minute alarm.
  A bucket is a `ComposeLimits` Durable Object, single-threaded, so ten
  requests sent together are taken one at a time and only as many as the
  limit get a slot (`takeSlot` / `releaseSlot`, lib/composeJobs.js).
- **The model is the deploy's, unless the account may pick**
  (`lib/composeModels.js`). A turn runs on `ANTHROPIC_MODEL`, else
  `DEFAULT_COMPOSE_MODEL`, because the site is billed. An account whose email
  is on `COMPOSE_MODEL_PICKERS` (a secret, comma or space separated, so no
  address is committed) gets a model menu in the compose panel, over both its
  tabs (`COMPOSE_MODELS`, `app/composeModelPref.ts`, remembered per browser as
  `seqbaby.composeModel.v1`),
  and the route honours the `model` it sends only after checking the same
  list (`canPickModel`, `pickedModel`); anything else runs on the deploy's.
  The job carries it in its input (`ComposeJobInput.model`).
  `test/composeModels.test.js`.
- **Other models, through OpenRouter** (`lib/openRouter.js`, the
  `OPENROUTER_API_KEY` secret). Compose reaches a model through one call
  shape, the Anthropic SDK's `client.messages.stream(params).finalMessage()`
  (the turn, the planner). `openRouterClient` is a client of that
  shape that posts to OpenRouter's chat completions endpoint (streamed) and
  hands the reply back as an Anthropic message: system and messages
  translated (`toChatRequest`: a `tool_use` block is a `tool_calls` entry, a
  `tool_result` a `tool` message, the effort is `reasoning.effort`, the cache
  breakpoints are dropped), the stream folded back (`takeLine`, `fromChat`:
  `length` is `max_tokens`, so the cut-off handling works; a reply's
  `reasoning_details` are kept as an `openrouter_reasoning` block and sent
  back with the next request, since some models refuse a tool result without
  them). **Which side a request goes to is its model id's**: one with a
  vendor in front of a slash (`openai/gpt-5`) is OpenRouter's
  (`isOpenRouterModel`), and `routedClient` picks per request, so
  `ANTHROPIC_MODEL`, `COMPOSE_PLANNER` and
  `compose:eval --model / --planner` can each name either kind. A planner
  whose side has no key is done without (`reach`, composeTurn.mjs: no plan). `COMPOSE_OPENROUTER_MODELS` (ids,
  comma or space separated) adds models to the menu of the pickers and
  admins only (`allowedModels`'s `openRouter`); a pick from it does the WHOLE
  turn itself, with no plan (the route sends `planner: off`), since it was
  picked to see what it does. Cost: OpenRouter reports each request's price
  (`usage.cost`), summed as `usage.usd` and used by `turnCost` for a model
  with no entry in `PRICES`. Its errors start `OpenRouter`
  (`isOpenRouterError`), and one for want of credit does not set the site's
  out-of-budget flag. Either key is enough to run compose. **Not run against
  the live API**: `test/openRouter.test.js` holds the translation and a whole
  turn against a scripted endpoint.
- **One model choice.** The menu's pick is the only one: it plans a whole
  song and does an edit or a question itself, and `PLAN_BUILDER` (haiku)
  builds from the plan. Admins used to get a `plan` / `build` / `review`
  row under the compose head (`stepModels`); it is gone, and the job stores
  no `builder`. `runComposeTurn` still takes `builder`, for the tests and
  `compose:eval`.
- **The site's key running dry switches compose off.** A turn on the deploy's
  key that fails for want of credit (or the console's spend limit) sets a flag
  in D1's `site_flags` (`markSiteOutOfBudget`, lib/composeJobs.js); the studio
  reads it when drawing the bar, and the route refuses site-key turns while it
  holds. The compose button is disabled while it holds, titled `SITE_OUT_OF_BUDGET`
  (lib/composeKey.js), which is also the error that turn reports. The flag
  expires after 30 minutes (`COMPOSE_BUDGET_RETRY_MS`), because topping up
  happens on Anthropic's console where nothing here can see it; the next turn
  after that either succeeds and clears it or sets it again.
- **A turn names a song that has none** (`name_song`). The panel sends
  `unnamed` when no song of the account's is open (or a template is, whose
  first save makes a song), the turn's message asks for a name, and the name
  comes back as the job's `title`. A planned turn takes the plan's `title`
  and genre instead, and the builder is not asked. The planner is told to
  name the song specifically, never by its genre; a title made only of the
  genre's words and generic ones (song, track, beat, untitled...) is dropped
  (`specificTitle`, planner.mjs) and the builder names it. It rides on the review bar's proposal and
  is handed to `setComposedTitle` (app/songs/suggestName.ts) on `keep` (at
  once when the turn changed nothing else), and `suggestSongName` offers it
  before the generated name (the first save takes it; the songs menu's box offers it). A session arriving (opened,
  shared, `new`) clears it, so it never names another song.
- **The conversation follows the song** (`song_chats`). **A transcript is its author's alone.** `song_chats` is owner-only
  both ways with no public read (held by `test/data.test.js`), `loadSongChat`
  filters on `owner_id` as well, and the panel is keyed by the signed-in
  account in `AccountBar` (`key={userId}`): sign out is a soft navigation back
  to `/studio`, which used to leave the last person's conversation on screen
  and send it as history on the next person's turn.

### What a turn gets besides the model: checks, polish, a listen, a record

The model writes blind and from a description, so the things around it are
code. In the order a turn meets them (`runComposeTurn`, when the model stops
calling tools):

```
model stops ─▶ unfinished? ─▶ polish ─▶ production check ─▶ listen ─▶ rebalance ─▶ (fix-up) ─▶ listen ─▶ polish ─▶ done
               (nudge, ≤3)    (code)    (once, advisory)    (the job's  (code)        (only what    (to check)          └▶ compose_turns
                                                            browser)                  code cannot fix)
```

- **Levels are code's, from a measured table** (`mcp/loudness.mjs`,
  `mcp/loudnessData.mjs`). A fader position means nothing by itself (at 0.8 a
  909 kick reads -6dB and a closed hat -31), and the listen found a level
  problem in nearly every turn. `scripts/make-loudness.mjs` plays every
  engine, preset and bundled sample in the real studio (Playwright, a running
  studio, `--url`, `--only`) with one phrase at the default fader and writes
  `LOUDNESS` (`[loud, peak]` per sound, `loud` the 90th percentile of
  per-window RMS). `tableVol(t)` is the fader that puts a track at its role's
  level (`ROLE_TARGET`, kick -13 down to texture -30, reasoned), corrected for
  chords, with a `vol` the model set read as a half-size trim (-5..+2dB)
  around it, since the model was guessing at an absolute. `presetOf(t)`
  (songBuilder.js) names the preset a track is still mostly on. A sound the
  table lacks falls back to `ROLE_LEVEL`. **Rerun make-loudness after adding
  an engine or preset, or changing one's level**; the test holds every engine
  key to the table. Not yet measured (their files were unreachable where the
  table was made): the Tone.js CDN kits and the granular textures; a sampler
  kit borrows the same piece of the measured kits.
- **The polish also wires what a mix needs and the model forgets**
  (`polishSong`, on what the turn added or wrote): a sidechain from the kick
  on a bass that plays on its hits and has no compressor of its own
  (`kickClashes`, `DUCK`), and one `room` reverb bus with sends by role
  (`ROOM_SEND`) when the turn added two or more tracks and nothing in the
  song has reverb or delay (not for a mechanical request, or one that says
  dry). Each once per song per turn (`DONE`).
- **The listen is off** unless the deploy sets `COMPOSE_LISTEN=on`
  (workers/composeJob.ts): songs came back well mixed from the loudness
  table and the polish alone, and each listen cost most of a minute plus,
  often, a revision round. With it off no `listen` is handed to the turn,
  the system prompt says nothing about a playback, and the record's
  `hear_why` is `off`. What follows is how it works when it is on.
- **The listen runs in the job's own browser, twice.** `ComposeJob.listen`
  tries `listenServer` first: Cloudflare Browser Run (`BROWSER` binding,
  `@cloudflare/puppeteer`) opens `<origin>/studio?embed` (the origin the
  compose route was called on, never localhost), clicks once for the
  AudioContext and calls `window.seqbaby.measure`. One browser a turn, kept
  for the second listen, closed when the turn ends. The visitor's panel is
  the fallback when it cannot (`canHear`). The report says who (`by`).
  **The server listen has not been run on a deploy**: the same sequence was
  checked in a local headless Chromium only.
- **A listen is acted on in code first** (`balanceFromReport`): each part the
  turn levelled is moved toward its role's place by what its meter read (the
  median deviation is the reference, 3dB deadband, 12dB at most), and a
  master past the limiter brings them all down together. The model is told
  only what a fader cannot fix. The song is played once more
  (`MAX_LISTENS` 2) only when code moved a fader on the first listen
  (`faderMoved`); a revision the model made from the notes alone is not
  played back again, since each listen is most of a minute.
- **The meters read the spectrum** (`measure.js`: `loudDb` and six `bands`
  per track and for the master, cut at `BAND_EDGES` 60 / 200 / 500 / 2k / 6k,
  each the share of power in dB). `hearingNotes` adds: boxy (over half the
  power in 200-500Hz), harsh, dull in every full section, a thin bottom under
  a kick or bass, and a bass or sub with nothing above 200Hz.
- **Every turn runs at medium effort**, whatever the model (`effortFor`).
  A whole song (`wantsSong`: the genre picker's prompt, a song asked for
  whole or by sections, or a description with a `Structure:` heading) ran at high for a while, which doubled a Haiku
  build's output tokens and took it from ~3.5 to as long as 9 minutes.
  `ANTHROPIC_EFFORT` sets the ordinary level, `COMPOSE_SONG_EFFORT` a whole
  song's (`high` puts that back).
- **A settings call is taken key by key when it is refused** (`lenient`,
  mcp/tools.mjs: `set_params`, `set_filter`, `set_eq`, `set_comp`,
  `set_fx`): a number past its range goes to the nearest end, a key that
  cannot be set is skipped, and the result says which (`adjusted`,
  `skipped`). Only a call where nothing could be set is an error. An unknown
  tool name is answered with the near ones.
- Tests: `test/composeEars.test.js`.

- **A reply cut off at the length limit is not the turn finishing.** A reply
  has a ceiling (`MAX_REPLY_TOKENS`, 32000, `COMPOSE_MAX_REPLY_TOKENS`), and
  one that reaches it stops mid-block with `stop_reason: "max_tokens"`. At
  8192, Haiku asked for a whole song called `new_song` and then spent the
  next reply before its first tool call; the loop read no tool calls as done
  and handed back a song with no tracks. Now the cut block is dropped (a tool
  call cut in half is answered with an error, not run), the model is told
  and goes again (`MAX_CUTOFFS` 3, `stats.cutoffs`). `unfinished` also sends
  back a make-request whose song has no tracks (`leftEmpty`), and a turn that
  still ends that way hands back the song it was given, unchanged, and says
  so. `test/composeTurn.test.js` runs the loop on a scripted client
  (`runComposeTurn`'s `client`).
- **The production check is `productionNotes`** (songBuilder.js, also
  `validate().production` for an MCP agent). Besides the per-track habits
  (flat velocity, one-step notes, no rests, a bare oscillator, a toy register)
  it reads the song as a mix and an arrangement: a bass on the kick's steps
  with no sidechain from it (`mixNotes`), subby with no drive, notes the
  session scale will snap, chained sections that are identical or all have the
  same parts playing, and no fill at any section's end (`arrangementNotes`).
  Two more read the song for sameness inside a section: nothing moving (no
  lane and no LFO on any track of four or more) and every pattern one bar
  with no step that plays only some passes (a `cond` or a `prob` under 1),
  which stands in for the fill note and counts as a fill once there is one.
  Advice, sent back once. `trackRole(t)` (kick, snare, hat, cymbal, perc,
  bass, sub, pad, keys, lead, vox, texture, part) is the one reading of what a
  track is, from its engine and name, shared with the two below.
- **The polish pass** (`mcp/polish.mjs`, `polishSong(song, before, {feel,
  groove})`) fills in what the turn left unset on what the turn wrote, and
  nothing else: a level on a track it ADDED (from the loudness table, above;
  `ROLE_LEVEL` only for a sound the table lacks), and the song's groove
  (below). A request that reads as
  mechanical (`wantsMechanical`: chiptune, 8-bit, robotic...) gets levels
  only, unless the turn called `set_groove` itself. Each rule switches itself
  off once applied, so the second pass at the end of the turn only touches
  what was written after the listen. The system prompt tells the model it
  happens.
- **Groove is one map every part shares** (`mcp/groove.mjs`). Songs sounded
  patched together because each track was humanised on its own (a hash per
  track), so no two leaned the same way. A feel (`GROOVES`: straight, pocket,
  laidback, pushed, shuffle, swung) is a table by place in the beat (the
  beat, e, and, a): how late it lands in 24ths of a sixteenth for the
  timekeepers (`keep`), the backbeat (`back`), the bass (`low`) and
  everything above (`top`), how far its velocity falls (`acc`), and the
  song swing it wants. `grooveOffset` / `grooveFall` are functions of the
  POSITION and the role, never the track, and the small unevenness on top is
  a hash of the position too, so every track is soft on the same sixteenth.
  The kick is the clock and never moves; live generators are left alone; a
  track at another speed is read at its sixteenth (offsets in its own
  steps). Fill-only: timing on a pattern with nothing off the grid, accents
  on one written at a single velocity (not a two-hit backbeat; ghost notes
  and the 0.6 accent line kept). `set_groove(feel, amount)` (tools.mjs)
  records the choice on the ctx; in a compose turn (`ctx.deferGroove`) the
  polish puts it on what the turn wrote, and on the stdio server, which has
  no polish, `grooveSong` puts it on the whole song at once. A swung feel
  sets the song's swing only when it has none. With no choice the polish
  uses `DEFAULT_GROOVE` (pocket, 0.6). A planned song names its groove in
  the plan; the guide's "one groove for the whole song" says the same for
  an ordinary ask. `productionNotes` adds one note: three pitched
  parts that each play on three quarters of a pattern's steps are loops
  stacked up. Reasoned feels, not measurements of any machine. Tests in
  `test/composePolish.test.js`.
- **A silverbox that would hurt is taken down** (`silverboxWhistle`,
  songBuilder.js; `tameSilverbox`, polish.mjs). The acid box has no key
  tracking, so its resonance whistles at the filter's corner whatever the
  note, and the envelope sweeps that corner up 4.2 octaves x env mod
  (`silverboxPeakHz`, silverbox.js's own formula): timb high with harm and
  morph both up is a squeal at 5-12kHz. `productionNotes` says so (resonance
  over `SILVERBOX_MAX_RESO` 0.82, or `SILVERBOX_SAFE_RESO` 0.7 and up over a
  sweep past `SILVERBOX_SAFE_HZ` 4kHz, a lane's top counted; and a line above
  C5), and the polish pass, on a silverbox the turn added or wrote, caps the
  resonance, pulls the env mod (then the cutoff) back until the sweep tops
  out at 4kHz, lanes included, and brings the patterns it wrote down by
  octaves until the top note is C5 or under. It is the one thing the polish
  takes down instead of filling in; an in-range line is left as written
  (tested). The guide and the turn's prompt give the same ranges.
- **The planner** (`mcp/planner.mjs`). A whole-song turn (`wantsSong`) is
  planned on one model before the loop starts, then built on `PLAN_BUILDER`
  (haiku). A plan that fails leaves the
  song to the turn's own model. **Who gets what** (`lib/composeModels.js`,
  `lib/plans.js`): without a menu (free accounts, free visitors) sonnet plans
  (`FREE_PLANNER`),
  the deploy's `COMPOSE_PLANNER` able to override it (`off`, or a model id;
  `plannerSetting`). `COMPOSE_PLANNER=off` is the site's switch: nobody's
  song is planned, menu or not.
  A turn's `ms` starts before the plan, and `stats.planMs` is the plan's
  share (in the kept run, not a column): measured once on fable at high
  effort, the plan took 290s of a 539s song. With a menu (pro: haiku, sonnet, opus, fable; the
  pickers; an unlock) there is ONE choice, the select at the right of the
  compose head: the pick plans a whole song, and does an edit or a
  question itself. Opus to start (`menuDefault`, studio/page.tsx); haiku
  picked plans nothing. One request,
  no tools: the compose guide, the engine catalog and the request in, a JSON
  plan out (title, tempo, scale, groove, hook, harmony, each track's engine,
  preset and sound in knob terms, each section's pattern, bars and every
  part). `checkPlan` holds it to the engine's tables (engines, presets,
  slots, part names) and a plan with errors goes back once; one that still
  fails, or a failed request, leaves the turn unplanned. **A part is not
  prose**: it is `{steps, notes, detail}`, a step string and a note list read
  by the builder's own `parseSteps` / `toMidi` (a string that does not fit
  the section's length, or a note that is not one, is an error), or `"same
  as <earlier section>"`. The builder is shown each part as the tool call to
  make (`set_steps track 1 pattern 2 steps "..." notes [...]`, or
  `copy_pattern`), so it pastes rather than translates. The plan is sent
  inside the request (`plannedMessage`), `planGaps` sends the builder back
  (twice at most, `planChecks`) for planned tracks or sections it left out,
  and for written parts whose steps or notes are not the plan's. **Code writes
  what the plan spells out** (`scaffoldPlan`): the tempo, the scale, each
  track with its engine and preset, every part's steps and notes ("same as"
  written out), each section's length and the chain, before the builder's
  first request. The builder is then asked only for the sounds and each
  part's `detail` (`scaffoldedMessage`), and a `new_song` from it is refused.
  Before, it typed all of that in: one measured build was 238 tool calls, 15
  failed, sent back twice. Only for a song that starts with no notes or a
  request that replaces it (`REPLACES`: the genre tab's "from scratch"); a
  plan that builds on the open song is typed in by the model as before
  (`plannedMessage`). A track code cannot make (a sampler or granular track:
  the plan names no sample) is left for the model, listed with its parts as
  tool calls. The plan's groove is set on the ctx. `stats.scaffolded`;
  `COMPOSE_PLAN_SCAFFOLD=off` or `runComposeTurn`'s `scaffold: false` puts
  the old build back. **Not measured on a real turn yet.** A turn
  already on the planner's model gets no plan. **Made fresh every turn, never
  cached**: a plan is the song, not the genre. Its tokens are
  `usage.planner`, priced at its own model (`turnSpend`'s `plannerUsd`);
  `composeReport(db, {by: "planner"})` compares composer / planner pairs and
  `compose:eval --planner on` runs a set with it. `COMPOSE_PLANNER_EFFORT`
  (medium; it was high, and one plan took 290s). `test/composePlanner.test.js`.
- **Variety is decided in code** (`mcp/variety.mjs`, `test/composeVariety.test.js`).
  Each turn starts from nothing, so the same ask gave nearly the same song
  (measured on 51 techno songs: the lancet on 94%, the halo 86%, the siege
  84%, the drone 69%). A whole song started fresh (`wantsSong` and
  `startsFresh`) is sent up to three things after its request, in the planner's
  brief or in the turn's own message when unplanned: MEMORY, the last five
  songs (title, genre, tempo and key; never their engines), to write a
  different title, root, riff, kick pattern and form from; one SPARK, an idea
  about the hook, the rhythm or the form (`SPARKS`), to take or leave; and one
  REFERENCE from the genre's list (`mcp/references.mjs`: all 184 genres, five
  or more artists, labels or scenes each, with what to take from them), drawn
  at random, not one the remembered songs had while there is another. An
  approach, never a tune, and the name stays out of what is written. Three
  draws in four weight the house's favourites (`HOUSE_MOST` 3, `HOUSE_MORE`
  2), except in the broad genres (`BROAD`: plain techno, house, jazz ...),
  which should come back as themselves. **None of it may argue with the genre's instruments or harmony.** The
  first version named the engines used most as habits to leave out, asked for
  other modes and for drums out of character, and added a house style: the
  next three techno songs had 0, 1 and 2 of the guide's techno engines where
  the ones before had 6 to 9, and were plainly worse. Vary what is written,
  not the kit.  is made, never which genre. The request wins over all of it. The memory is `built` in the bucket's `ComposeLimits` object
  (every song a turn built, kept or not, so building again differs; free and
  unlocked visitors have one too), then the account's saved songs
  (`recentSongFacts`, owner only, no presets). The run record keeps what a
  turn was sent (`review.variety`). `compose:eval --vary` does the same.
- **`basedOn`** (`ENGINE_CHARACTER`, engineData.js) names the instrument an
  engine is modelled on and where ours differs, for the planner's catalog,
  `list_engines` and `describe_engine`. Only engines with a real source have
  one. The hardware's names stay out of titles, track names and replies.
- **There is no review step.** A second model call used to read the
  finished song against the request and send notes back (`mcp/critic.mjs`,
  the admin row's `review`); it was taken out. The `critic`, `critic_notes`,
  `critic_model` and `critic_usd` columns of `compose_turns` stay for the
  turns that had one and are null on new rows.
- **The panel's listen** (the fallback, `ComposeJob.listenPanel`). The panel
  sends `canHear` (`app/composeHear.ts`: not on a phone, not on Save-Data).
  When the job's own browser could not listen, the job puts the song at
  `compose/<id>/hear.json`, sets `progress.hear = seq` and WAITS in its alarm
  (75s at most) on a promise that `heard(seq, report)` resolves; a Durable
  Object takes other calls while one awaits. The panel's poll sees `hear`,
  fetches the song once (`status?hear=<seq>`), plays it in the hidden engine
  with the output disconnected (`measureInFrame` in enginePlayer.ts,
  `measureSet` in public/js/measure.js: each chained section looping on its
  own, 2-5s each, six at most) and posts the meters to `/api/compose/heard`.
  The report is untrusted input: `sanitizeReport` keeps numbers only, clamped,
  with indices checked against the song, and `hearingNotes` turns it into
  sentences (a part with notes that made no sound, one 12dB over the middle of
  the mix or 22 under it, a master well into the limiter). Anything found is
  one more user message with the readings; nothing found, or nobody able to
  listen, and the turn ends. The frame is removed afterwards (a second engine
  is not left in memory), and the studio's lookahead is stretched while the
  frame builds the song if the studio is playing. Safari may refuse to start
  the frame's audio without a gesture; that is a null report, not an error.
- **The record** (`compose_turns`, `lib/data/composeTurns.js`). The job writes
  a row when a turn ends: model, the genre picker's id and seed when it built
  the prompt (`meta`, cut down by `turnMeta`), time, rounds, tool calls and
  errors, nudges, production notes at first stop and at the end, whether it
  was heard and how many things that found, what the polish did. Two more say why (0010): `hear_why`
  is how the listen went, a short code (`ok`; `phone` / `savedata` /
  `noaudio` from the browser's `hearOff()`, sent with the turn; `unreached`
  when the turn never asked; `timeout` when nothing came back in the job's
  75s; `fetch` / `engine` / `locked` / `empty` / `error` posted by
  `hearForJob` with its null report, `:hidden` after it when the tab was in
  the background; `bad` for a report that did not fit the song), and
  `tool_fails` is a JSON object of tool name to failed calls (`cutoff`,
  `unknown`), names and counts only. 0011 adds `effort`, `critic_model`,
  `critic_usd` (the critic's share of `cost_usd`, which like the token
  columns now includes it), `listens`, `hear_left` (what the second listen
  still found), `balanced` (parts code moved) and `hear_by` (`server` or
  `panel`); `hear_why` may carry two codes when both listeners came to
  nothing (`server:error+timeout`). `composeDiagnostics(db)` groups both by
  model. The panel
  answers it through `/api/compose/outcome` when the review bar is
  (`reportOutcome`: kept, discarded, superseded by the next ask, dropped when
  another song arrived; a decision replaces the absence of one, then stands).
  Only the turn's starter may: the row's account, or the job's view token (its
  hash is on the row). **Never the words of a turn**, for `song_chats`'s
  reason: those are in the run record below, admin-only and for 30 days. Nothing serves it to a browser; `composeReport(db, {by})` is the
  query, and so is `wrangler d1 execute seqbaby --remote --command "select
  model, count(*), avg(outcome = 'kept') from compose_turns group by 1"`.
- **The run kept whole for review** (`lib/data/composeRuns.js`). Beside
  the record's numbers, the job writes each turn to R2 at
  `compose-runs/<YYYY-MM-DD>/<turn id>.json` (`keepRun`, composeJob.ts): the
  request and the history sent, the plan, the production notes at first stop
  and at the end, what the polish did, every tool call
  with its input (`review.trace`, each input cut at 2KB, 600 calls at most),
  the activity events, the reply, the stats and usage, and the song before
  and after; a failed turn keeps its error. Kept `RETENTION_DAYS` (30): each
  write prunes the days past it. Read only by admins, through
  `GET /api/admin/compose-runs` (the list, newest first, `?days=&limit=`) and
  `GET /api/admin/compose-runs/<id>` (`?song=0` without the two songs); 404
  for anyone else. This is the one place a turn's words are kept outside
  `song_chats`, and there is no opt-in: it is a personal project for now.
  `COMPOSE_RECORD=off` stops it. `test/composeRuns.test.js`.
- **`npm run compose:eval`** (`scripts/compose-eval.mjs`) runs a fixed set of
  turns (fifteen genres with pinned seeds, four asks) through the same loop
  from an empty song and prints what the code can score: seconds, rounds,
  production notes before and after, and with `--audition` which tracks are
  silent. Real tokens; run it before and after a change to the guide, a plan
  or the model.

### The drawer: what was asked, and what came back (`app/ComposeChat.tsx`)

The drawer is laid out around the turn's RESULT, not around a chat log:

- **A reply is a result block**, the width of the drawer: the model's words
  at reading size, then **what changed** (`app/songs/sessionDiff.js`, pure,
  `test/sessionDiff.test.js`: the session sent against the one that came
  back, tracks matched by engine + name as the merge matches them, `+` added,
  `−` removed, `~` changed with which patterns were written / edited /
  cleared and whether the sound, filter, eq, fx, modulation, lanes or routing
  moved, plus the tempo, scale, mode and pattern count), then the turn's
  warnings as a block of their own, then a foot: model, how long, and `N
  steps` opening the work log. The diff is stored on the message
  (`changes`), so a transcript read back a week later still says what each
  turn did. Key order is ignored (`canon`): the builder and the engine write
  the same object in different orders.
- **The work log is every tool call** (`log: {t, ok}[]`, from the job's
  events), runs of the same call folded (`set params ×6`), a failed call
  (one the model then retried) marked. `activity: string[]` is what a
  transcript saved before it carries, and still reads.
- **A turn in flight is the same block**, with a clock, a step count and the
  last seven calls, and a line saying it carries on with the drawer shut and
  that hand edits made meanwhile are not in what comes back.
- **A finished turn is scrolled to its top**, not its last line.
- **Nothing in the log shrinks** (`.chatLog > * { flex-shrink: 0 }`): the log
  is a flex column that scrolls, and the ask bubble scrolls too (a genre's
  brief is capped at 9.5em), so it had no minimum height and a full log
  squeezed it to a sliver.
- **The review card** (pinned under the log) is headed by its state
  (`changes ready` / `auditioning`), the name
  the turn gave the song and the diff's headline (`diffHeadline`), over the
  buttons. `keep` reads `keep + save` when it will save a version.
- **The box** is five lines to start and grows to a third of the window;
  under it `for: this song | deck B` (desktop, while the mix API is there)
  and `send`. An empty conversation offers starters (`STARTERS`) that fill
  the box rather than send.
- None of this changes what a turn is SENT: the history is still the plain
  text of each side.

### Groove — a whole song from a genre (`app/GroovePicker.tsx` + `app/songs/genres.js`)

Groove is a TAB of the compose drawer (`ask | genre` in its head; the tab
says `genre` because `groove` is already the name of the track-list view), not a
button of its own. The tab holds the picker: a search box with autocomplete
over 184 genres (by name, alias, then family: `searchGenres`), family filter
chips (`GENRE_FAMILIES`), the picked genre's name and usual tempo, an
optional "anything else" box, `surprise me` and `build`.

- **A genre is a name, nothing more**: `{id, name, family, bpm, tags}`.
  Nothing sent to the model describes one. The list shows a short line under
  each name (`GENRE_BLURBS` / `genreBlurb`, genres.js), for the eye only: the
  request never carries it and the search does not read it; the test holds
  one to every genre. `genreAsk` sends "build a complete <genre>
  song from scratch", that the tempo, key, form, instruments and parts are
  the model's to decide, and the note as `Also: ...`. The planner
  (mcp/planner.mjs) then decides the song from its own knowledge of the
  genre. The log shows `build a <genre> song` (`shown`) in place of the
  request. (There used to be a brief per genre, a plan per genre and dice
  that rolled each build; all gone, with the MCP's `list_genres` and
  `genre_brief`.)
- **Building does not call the route itself**: `GroovePicker` hands the
  request to ComposeChat (`onBuild`), which switches back to the `ask` tab
  and sends it as an ordinary turn, so the model, the limits, the transcript
  and the review bar are compose's. The picker is mounted only while its tab
  is up and keeps its state in localStorage (`seqbaby.groove.v1`: the
  search, the family, the pick, the note, and a `recent` row of the last
  eight builds, genre and note, one tap putting both back). The review bar
  shows under either tab. The picker's foot (the pick, the note, `surprise
  me` and `build <genre>`) is pinned and the LIST scrolls (`.grooveBody` /
  `.grooveFoot`).
- `test/genres.test.js` holds the table (ids unique, families known, tempos
  sane), the search, and the request.

## Saved prompts (`app/prompts/`, `lib/data/prompts.js`)

Words said to compose again and again ("intricate breakbeats"), kept in the
account (signed in only; 100 of them). `PromptChips` sits over both boxes, ask's
and the genre tab's note: a chip adds its line to the box or takes it out
(`promptText.js`, tested), and the dashed button saves what the box says, or
forgets it when that is a saved one, which is the only way to delete one. A
prompt has no name: its text is the key. **A saved prompt adds to the song that
is open** (`addsToSong`, the turn's `add`), from the panel or the FM-1: no plan
and no fresh start whatever its words say, and `new_song`, `load_song` and
`remove_track` are refused (`TAKES_AWAY`, composeTurn.mjs; the tools stay in
the list, which is cached). Words typed beside it that ask for a new song win,
a song with no notes has nothing to add to, and a genre build is a new song
with the prompt as its note. `savedPrompts.ts` is the one list on
the page, and the FM-1's MY PROMPTS reads it through `seqbaby.fm1.composer`.
