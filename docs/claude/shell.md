# The shell: accounts, data and pages

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the server surface, Cloudflare (D1, R2, Durable Objects, auth), admin and plans, the homepage and explorers, the song player, previews, the patch bay, likes, avatars, the share card, installing, song versions, tags, templates, song names.

## Server / data surface

| surface | what |
|---|---|
| `POST/GET app/api/share/route.ts` | anonymous `?s=<slug>` share links (public `songs` rows, then `lib/data/shares.js`) |
| `POST app/api/compose/route.ts` | starts one compose turn → `{jobId, jobToken}`; the turn runs in a `ComposeJob` Durable Object (`workers/composeJob.ts`) |
| `GET app/api/compose/status/route.ts` | what the browser polls while one runs — activity, then the song |
| `POST app/api/bounce/route.ts`, `GET app/api/bounce/status` | a song rendered on the server (`BounceJob`): start one, poll it. Signed in only |
| `PUT /api/bounce/upload/<id>`, `GET /api/bounce/file/<id>` | the render's file, streamed into and out of R2 by `worker.ts` |
| `/api/jam/<room>` (WebSocket) | a jam room, routed by `worker.ts` to its `JamRoom` Durable Object before Next sees it |
| `GET/POST app/api/bay`, `GET/DELETE app/api/bay/[id]` | the studio's patch bay (`app/patches/bay.ts`) |
| `GET app/api/me` | who is signed in (`{id, handle}`), for islands on cached pages |
| `app/api/auth/[...all]` | Better Auth: email verification, magic link, reset links land here |
| `app/songs/actions.ts` | `saveSong` / `saveNamedSong` (both append a version), `listSongs`, `loadSong`, `remixSong`, `listVersions`, `loadVersion`, `labelVersion`, `deleteVersion`, `setSongTemplate`, `setDefaultTemplate`, `getDefaultTemplate`, `setLike`, `likedSongIds` |
| `app/patches/actions.ts` | `savePatchToBay`, `setPatchPublic`, `listMyPatches`, `deletePatch`, `setPatchLike`, `likedPatchIds`, `patchesInMyBay` |
| `app/profile/actions.ts` | `getMyProfile`, `updateProfile`, `getPublicProfile` (+ that user's public songs/patches) |
| `app/auth/actions.ts` | `signIn`, `signUp`, `signInWithMagicLink`, `requestPasswordReset`, `setNewPassword`, `signOut` |
| `app/account/actions.ts` | `updateEmail`, `updatePassword`, `deleteAccount` (R2 by prefix, then the user row, which cascades) |

Every action is a thin wrapper: resolve the caller (`currentUserId()`), get
the bindings (`cfEnv()`), call `lib/data/*.js`. The rules live in lib/data.

`/u/<username>` is the public profile page with remix buttons. The engine side
of save/share lives in `session.js` (`serializeSet`/`applySet`) and is bridged
through `window.seqbaby`.

## Cloudflare: D1, R2, Durable Objects, Better Auth

The shell moved off Supabase and Netlify. What each piece is now:

| was | is |
|---|---|
| Postgres + RLS (24 migrations) | D1, one schema (`db/migrations/0001_init.sql`); the rules are WHERE clauses in `lib/data/*.js` |
| computed fields (`preview`, `engines`, `likes`, `from_template`, `data->bpm`) | `preview` / `engines` / `bpm` are columns written with the song (`songColumns`); `likes` and `from_template` are subqueries |
| `profile_cards` (attribution view) | `profileCards()` and the feeds select `username, display_name, avatar_grid` only, never `bio` |
| Supabase Auth | Better Auth (`lib/auth/`), its tables in the same D1 |
| Supabase Realtime (jam) | `JamRoom` Durable Object, hibernating WebSockets |
| Netlify background function + Blobs (compose) | `ComposeJob` Durable Object running the turn in its alarm; `ComposeLimits` per usage bucket |
| Netlify Blobs (quick shares) | `shares` table + R2 `shares/<id>.json` |
| `song_samples` table | R2 `songs/<songId>/samples/<sha256>` |
| `netlify.toml` headers | `public/_headers` |

- **No Row Level Security, so no query is safe by default.** Every read of a
  song, version, chat or patch says whose it may be (`owner_id = ?` or
  `is_public = 1`), and every write says `owner_id = ?`. A new query that
  forgets is a data leak, not a denied request. `test/data.test.js` is where
  each rule the old RLS tests checked is held; a new table or reader needs a
  case there.
- **D1's limits shape the code.** A row is at most 2MB, so `packJson`
  (`lib/data/blob.js`) puts any JSON value over `INLINE_MAX` (1M chars) in R2
  and leaves `{"$r2": key}` in the column, and `unpackJson` reads it back;
  every reader of `songs.data`, `song_versions.data`, `patches.config` and
  `song_chats.messages` must go through `unpackJson`. A query takes at most
  100 bound parameters, so a list is ONE parameter, a JSON array unpacked
  with `json_each` (`idList`). Booleans come back 0 / 1 (`bool`).
- **R2 is laid out by owner object**: everything of a song's under
  `songs/<id>/`, of a patch's under `patches/<id>/`, so deleting one is
  `dropPrefix`. D1's cascades do not reach R2: `deleteSong`, `deletePatch`
  and `deleteAccount` drop the prefixes themselves.
- **`updated_at` triggers fire on `update of` every other column**, so a
  write of `updated_at` alone (the importer putting an old date back) sticks.
- **Bindings come from `cfEnv()`** (`lib/cf.ts`, `getCloudflareContext({async:
  true})`), which also answers during a build-time prerender (from wrangler's
  local stand-ins, empty: a prerendered feed is empty until it revalidates).
- **`worker.ts` is the entry**, wrapping `.open-next/worker.js`: it routes
  `/api/jam/<room>` upgrades to the room's object and exports the Durable
  Object classes (OpenNext's `DOQueueHandler` included). The objects are
  bundled by wrangler, outside Next, so they import plain JS only; the
  compose guide comes in as text (wrangler's `Text` rule, `setComposeGuide`).
- **Auth** (`lib/auth/config.js`): email + password with required
  confirmation, magic link, reset, email change confirmed from the old
  address, 6-character minimum (Supabase's). Ids are uuids. A user's profile
  is made by a database hook on create (`createProfile`, the username from
  the email the way Supabase's `name_base` made it). The base URL is
  `BETTER_AUTH_URL`, else the request's own `Host` (so previews and localhost
  each work), never `X-Forwarded-Host`, which a client can set and which would
  put its host in reset and sign-in links. Sessions last 60 days, extended by use; the cookie cache
  saves a D1 read per page for five minutes. A bcrypt hash (an account
  brought over from Supabase) is verified as such; new ones are scrypt.
- **Email** goes through Cloudflare Email Service (`send_email` binding
  `EMAIL`); the domain has to be onboarded. Locally wrangler simulates it.
- **The move from Supabase** is `scripts/migrate-from-supabase.mjs`: reads
  Postgres directly (the password hashes are only there) and posts each kind
  of row, in foreign-key order, to `/api/admin/import`, which writes them with
  `lib/data/importer.js` (idempotent; samples and big values to R2; list
  columns computed). The endpoint is off unless the `MIGRATION_TOKEN` secret
  is set; delete it after.

### A page that outlives a deploy (`app/StaleDeploy.tsx`)

Every build names its server actions afresh: an action's id is a hash salted
with the build's encryption key (`serverReferenceHashSalt`), and the key is
random per build unless `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` is set in the
build's environment. So a studio loaded before a deploy, which an installed
app is for days, calls actions the new Worker does not have. Next answers 409
with `x-nextjs-action-not-found` and the call REJECTS in the caller. Awaited
bare, that was a tap that did nothing: found as "tapping a song in the songs
menu does not open it", on a phone that had the app open across three pushes
to `main` (the Worker's log showed the 409s on `POST /studio`).

- `doLoad` (SongsMenu.tsx) catches the rejection and goes to
  `/studio?open=<id>`, a fresh page on the new build that opens the song.
- `StaleDeploy` listens for an unhandled `UnrecognizedActionError`
  (`unstable_isUnrecognizedActionError`) and says the page is old, with a
  reload button. It does not reload by itself: the song may not be saved.
- Saves already answered `{error}` on a rejection (`trySave`).
- A new call site should not await an action bare where a silent failure
  would look like a dead button.

Setting `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (a base64 AES key, 32 bytes) as
a build variable in Workers Builds keeps the ids the same from one deploy to
the next, so an old page keeps working unless an action was renamed or moved.

## Admin, plans and suspensions (`app/admin`, `lib/plans.js`, `lib/data/admin.js`)

`/admin` lists every account (search, filter by plan or suspension, 50 a
page) with its songs, compose turns in the last 30 days and last session,
and lets an admin change its plan, suspend it, sign it out everywhere or
delete it. Every change goes in `admin_log` (migration 0007), shown on the
page.

- **Admins are the emails on `ADMIN_EMAILS`**, a secret, never a column:
  nothing on any page can make someone one. Anyone else gets a 404 at
  `/admin`, and every server action in `app/admin/actions.ts` checks again.
  `lib/data/admin.js` checks nothing itself (it reads across accounts) and
  refuses to suspend or delete the acting admin's own account.
- **A plan is `profiles.plan` (+ `plan_until`)**, a name from `PLANS` in
  `lib/plans.js` (free, pro), validated in code so a new level needs no
  migration. `effectivePlan` lapses a plan past its `plan_until` back to free.
  No payment flow yet: plans are granted by hand. What a plan unlocks is its
  entry in `PLANS`: `free` is `turns: 50` a rolling 30 days (`PLAN_WINDOW_MS`)
  on `model: HAIKU`, counted in the account's own `ComposeLimits` object
  (`users/<id>`, `takeFree`, beside its in-flight record) by the compose
  route, which answers `pro: true` when they run out; `pro` has no monthly cap
  and adds sonnet, opus and fable to the compose menu (passed to `allowedModels` as
  an unlock does). The panel shows a free account its turns left with a link
  to `/pro`. Admins and accounts on `COMPOSE_MODEL_PICKERS` are exempt from a
  plan's model and allowance and get every model on `COMPOSE_MODELS`. A
  visitor with no account is not a plan: lib/freeCompose.js, 10 a month.
- **Asking for pro** (`/pro`, `app/pro/`, `lib/data/proRequests.js`,
  migration 0008): a signed-in free account sends one optional line about
  what it makes; at most one request waits per account (a partial unique
  index). The admins on `ADMIN_EMAILS` are emailed (best effort). `/admin`
  lists the waiting requests: approve (pro until a date, or for good, through
  `setPlan`) or decline (logged as `pro declined`), each emailing the
  account. An account reads only its own request; the list is the admin's.
- **Suspended** (`profiles.suspended`) deletes the account's sessions, and
  the auth config's `session.create.before` hook refuses a new one
  (`isSuspended`, lib/data/admin.js). A cookie-cached session lasts at most
  the cache's five minutes. A plan or a suspension on an account whose
  profile was never made makes it first (`createProfile`,
  lib/auth/profile.js), or the write would do nothing.
- Deleting from `/admin` is `deleteUserData` (lib/data/accounts.js), the
  same routine as an account deleting itself, R2 prefixes first.
- **What compose costs, per account**: every turn's tokens (in, out, cache
  read, cache write, the planner's included) and its price in dollars are on
  its `compose_turns` row (migration 0009), priced when it ends by
  `lib/composePricing.js` (`PRICES`, first-party rates; update it when prices
  change, old rows are never repriced). A turn that fails partway still
  records what it spent: the job hands `runComposeTurn` the `usage` object.
  `/admin` shows the 30-day cost per account (sortable, `?sort=cost`) and in
  total, with the signed-out share; `composeReport` sums it by model, genre
  or kind.
- Tests: `test/admin.test.js`, and the readers' rules in `test/data.test.js`.

## The homepage (`/`) and the studio (`/studio`)

The studio used to be `/`. It is `/studio` now, and `/` is a homepage: a toy
sequencer (raw Web Audio, not the engine: a front door should not boot 1.7MB
to say hello), the songs people have published, and who made them.

- **Every old link still works.** `next.config.mjs` redirects `/` carrying
  `?s=`, `?open=` or `?jam=` to `/studio` with the query intact, so share
  links, deep links and jam invites already sent out land on the song they
  named. The homescreen app's WebView (`SeqbabyApp/` in the user agent) is
  sent to the studio from a bare `/` too, and the manifest's `start_url` is
  `/studio`.
- **Everything that writes a studio URL names `/studio`**: the save UIs'
  share links, the profile page's open and remix links, the MCP server's
  `share_song`, sign in / sign up / sign out, the email confirm fallback.
  The engine's own URLs (`onShareSet`, the jam invite, `syncSongUrl`) are
  built from `location.pathname`, so they needed nothing.
- **The homepage is cached** (`revalidate = 60`, OpenNext's R2 incremental
  cache). `app/home/feed.ts` reads published songs and their owners without
  reading the session, because reading cookies makes a page dynamic and
  everything it reads is public anyway. It selects the `bpm` column, never
  `data`: a song's data is the whole session. It never throws: no database
  or a dead network is an empty feed with a joke in it.
- **The people are every public profile with at least one public song**:
  the list starts from the owners of the newest 1000 public songs, so an
  account with nothing to hear never appears, then reads their `profiles`
  filtered on `is_public`. Busiest first, then whoever published most
  recently. `bio` is read only for public profiles; attribution elsewhere
  never selects it.
- **Who is looking is a client island** (`Who.tsx`): one `/api/me` request,
  which reads the session cookie. A cached page cannot know.
- **Four of each**: songs, people, patches (`FEED_SIZE` / `HOME_PATCHES` in
  feed.ts); /songs, /people and /patches hold the rest.
- **Patches are laid out like the songs** (`app/home/PatchCard.tsx`): the
  newest four in the public gallery, each with a play button on the same
  hidden engine the song cards use. A patch is a sound with no notes, so
  `patchPreview.js` (pure, tested) writes it a phrase by what the engine is
  for: a drum voice a rhythm that suits the drum (from the engine key, or a
  sampler's sample id and the patch name), a bass engine a line with accents
  and a slide, a pad held chords, anything else a melody. The card draws that
  same phrase (`app/home/PatchRoll.tsx`, no playhead), and so does a patch
  row on a profile page, with the same play button and heart. Patches are
  ranked like the songs (see "Likes" below). The player's key for
  a patch is `patch:<id>` (`patchKey`, in patchPreview.js so a server
  component can call it); its session is fetched from `/api/patch/<id>` only when
  pressed (the id in the path, never `?id=`: the response is CDN-cached, and
  a cache keyed on the path alone once served one patch to every card),
  because the feed never selects `config` (a sampler patch carries
  its sample as base64), only the few fields inside it the picture needs. A
  legacy custom-Tone patch is drawn without a play button (`canPreview`): the
  studio plays one only as a `saved:` engine from the patch bay.
- **The disk beside a patch's heart** (`app/SavePatchButton.tsx`, homepage
  card and profile row) saves it into your patch bay: `savePatchToBay`, a
  private copy in your account with `saved_from` naming the original, so a
  second save finds the first. Whether a card's patch is already yours is one
  batched request per page (`patchesInMyBay`), LikeButton's trick. See the patch bay section.
- **The remix beside a song's heart** (`app/RemixButton.tsx`, the studio byline
  and profile rows) is `remixSong`: a private copy in your songs. On a profile
  that is all, and it turns into a link to open the remix. In the studio (the
  byline, the songs menu, the version tree) the studio moves onto the remix
  (`app/songs/adoptRemix.ts`): the open-song slot and `?open=` name it, so the
  next save is its v2. The engine keeps what it holds when that is what was
  remixed (hand edits included), and loads the remix otherwise.
- **A card's step picture is the song's own** (see "Song previews" below).
  `fingerprint` (hashed from the id) is only the fallback for a song with no
  preview.
- `mcp/audition.mjs` points a bare site URL at `/studio` (`studioUrl`), so
  `SEQBABY_URL=http://localhost:3000` keeps working.

## The songs explorer (`/songs`)

Every published song, searchable by title, person and instrument, sortable
(on repeat / newest / most liked / slowest / fastest / a to z) and filtered by
a bpm range and by the instruments it is made of. Linked from the homepage's
nav, footer and the `on repeat` heading.

- **Loaded once, filtered in the browser.** `exploreFeed.ts` reads the newest
  `EXPLORE_WINDOW` (600) public songs the homepage's way (no session read,
  cached, `revalidate = 60`, never throws), each with `bpm`, `likes`,
  `preview` and `engines`, never `data`. `explore.js` (pure, tested in
  `test/explore.test.js`) does the rest: a search, a sort or a chip is a
  re-render, not a request. `on repeat` is rank.js's order, the homepage's own.
- **`engines` is a column written with the song** (`songEngines` in
  lib/data/songs.js), like `preview`: the distinct engine keys in the
  session, buses left out, as a JSON array. The raw keys, not names: `instrumentOf`
  (explore.js) folds them into what a person would say (every 808 voice is
  `808`, every Plaits model `plaits`, `dm:303` is `silverbox`). Its copy of
  the emulator rename is held to `LEGACY_ENGINE_KEYS` (sessionFormat.js,
  exported for this) by the test.
- **Picked instruments must ALL be in a song**, and each chip's count is how
  many songs picking it too would leave, so a chip at 0 is disabled (unless it
  is already picked, so it can be unpicked). A bpm bound leaves out a song
  with no bpm; the bpm sorts put those last either way.
- **The query is in the URL** (`?q=&sort=&bpm=120-135&with=silverbox,808&page=2`),
  read after mount and written with `replaceState`, so a filtered view is a
  link. Not read on the server: that would make the cached page dynamic.
- **Paged, 24 a page** (`PAGE_SIZE`, `paginate`, `pageNumbers` in
  explore.js): first, last, and the current page with a neighbour either
  side. Any change but a page turn goes back to page 1, and a page past the
  end (an old link to a list that has since shrunk) shows the last one.
- **The cards are the homepage's** (`app/home/SongCard.tsx`, pulled out of
  page.tsx), with the instruments as tags. `ago()` takes the server's `now`,
  because the list renders on the server and again in the browser and two
  clocks would draw two different cards.

## The people explorer (`/people`)

The songs explorer with people in it: everyone with a public page who has
published a song or a patch, searchable by handle, bio and instrument,
sorted (busiest / recently active / most liked / a to z), filtered by the
tempo they work at, the instruments they use and what they make (songs,
patches). Linked from the homepage's nav, footer and the `people making
noise` heading, and from /songs.

- **Built from the published work, not the profiles** (`peopleFeed.ts`), for
  the homepage people list's reason: an account with nothing to hear never
  appears. The newest `PEOPLE_WINDOW` (1000) public songs and public patches,
  never `data` or `config` (only the `bpm`, `engines` and `engine_key`
  columns and the like counts), then `profiles` filtered on `is_public`. No
  session read, cached, `revalidate = 60`, never throws, like every other
  feed.
- **`people.js` is pure and tested** (`test/people.test.js`), explore.js's
  twin: `gatherPeople` folds the rows into one record per person (counts,
  hearts across songs and patches, last published, instruments through
  explore.js's `instrumentOf`), `matches` / `explorePeople` /
  `instrumentCounts` / `parseQuery` / `queryString` as on /songs. The tempo
  bands and `paginate` are explore.js's own, re-exported.
- **A person's tempo is the median bpm of their songs** (`medianBpm`), so one
  174bpm experiment does not move a house producer. Nobody with no bpm'd song
  passes a tempo filter.
- **The query is in the URL** (`?q=&sort=&bpm=&with=&makes=&page=`), read
  after mount, as on /songs. The pager is `app/songs/Pager.tsx`, shared.

## Playing a song where it is listed (`app/enginePlayer.ts` + `app/PlayButton.tsx`)

Homepage cards and profile rows carry a play button that plays the song with
the real engine. The engine is DEFERRED, not bundled: the pages ship none of
it, and it loads on its own once they have.

- **One hidden, same-origin frame** on `/studio?embed`, driven through
  `window.seqbaby` (`applySet`, `play`, `stop`, `unlock`) the way
  `mcp/audition.mjs` drives it. The next song is an `applySet` into the same
  engine, not a second one. A frame rather than the engine in the page's own
  document because the engine owns its document (keyboard, undo, ~1000
  controls).
- **`scheduleWarm`** loads the frame after the page's `load` event, in an idle
  callback, so a press usually finds it ready (measured: 309ms from click to
  sound with the session prefetched). Skipped on Save-Data and 2g, where the
  first press loads it instead. The session is prefetched when the pointer
  reaches a button or it gets focus.
- **`?embed`** drops the account bar, `OpenSongOnLoad` and `DefaultTemplate`
  (the template would race the song the page hands in), and main.js skips
  the audio gate dialog.
- **Audio unlock.** The click calls the warm engine's `unlock` synchronously,
  inside the gesture, which is what Safari needs. If the press beat the
  warm-up, Chrome still lets a same-origin frame start audio after the parent
  was clicked; Safari does not, so if the context is not running 2.5s after
  `play`, the button says `tap` and the next press unlocks inside that. `play`
  is raced, never awaited: Tone.start's resume does not settle without a
  gesture.

## Song previews (`preview`)

Every song card (homepage feed, a profile page, the studio's songs menu)
draws the song's own steps: one row per track, one cell per step of the
pattern it was saved on.

- **Computed when the song is written** (`previewFromSession`, called by
  `songColumns` in lib/data/songs.js; a line-for-line port of the Postgres
  function it used to be), and kept in the `preview` column as a few hundred
  bytes of JSON. `data` is the whole session, so pulling it out to draw a
  thumbnail would move megabytes to throw away. The Supabase import computes
  it for every song it brings over.
- **The shape**: `{p, t: [{s: "9..5-.."}, {n, g: {...}}, {n, c: {...}}]}`.
  Written steps are a string (1-9 a hit's velocity, `-` held by the hit
  before, `.` a rest); a live euclid track sends its settings and the client
  expands them with Bjorklund (`app/songs/songPreview.js`, tested against
  euclid.js's own function lifted out of its source); a live chance track
  sends only its window, since its notes come from a generator the page does
  not run. Buses are skipped, at most 8 tracks, the active pattern unless it
  is empty.
- **Drawn by `app/SongPreview.tsx`**, no hooks, so server pages and the
  songs menu share it. Shorter tracks are tiled across the longest, because
  that is what they play.

## The patch bay — saved patches in the account

Saved patches live in `patches`, one row each, private until published, and
nowhere else: the browser keeps none. Publishing flips `is_public` on the row
(`setPatchPublic`); unpublishing keeps it.

- **The engine holds the list in memory** (catalog.js) and reaches the
  account through a backend the shell hands it: `setPatchBackend(backend,
  list)` from `app/PatchBay.tsx`, mounted in the signed-in account bar only.
  No backend means signed out: the list is empty, the track's save button
  says to sign in, and the load picker says why it is empty.
- **The list carries no track-patch configs.** A sampler patch carries its
  sample as base64, so `getPatchConfig(name)` fetches one when it is loaded
  (`backend.fetch`) and caches it. A legacy custom-Tone patch is an ENGINE
  (`saved:<name>`), built synchronously, so its (small) config comes with the
  list.
- **Reads and writes go through `/api/bay`** (`app/patches/bay.ts` in the
  browser, `lib/data/patches.js` behind it), routes rather than server
  actions because a sampler patch's body can be megabytes. Saving is by name,
  as it always was: the patch of that name is replaced. The few fields a card
  or the bay index needs (`engine_key`, `kind`, `drum`, `sample`) are columns
  written beside `config`, so a list never pulls a config.
- **What a patch holds is the saver's choice** (`showPatchSaveDialog`,
  dialogs.js: the name and two boxes; `serializeTrackPatch(t, {sound,
  pattern})` and `patchHas`, session.js). `sound`, ticked to start, is the
  patch as it always was (engine, knobs, filter, eq, comp, fx chain, mods,
  the sample) plus the automation lanes of the pattern the track is on
  (`automation`): a lane is part of how a sound moves. `pattern` alone is
  that pattern's notes (`pattern`: every per-step array, probability and
  condition included, no lanes, no p-lock) and no sound. Both is the sound
  and that one pattern with its lanes, never the track's other patterns.
  Neither is refused (the save button greys). The dialog says in a line what
  the ticked boxes will do on load.
- **Loading follows what is in it** (`applyTrackPatch`). A sound replaces the
  track's sound, and its lanes replace the current pattern's, tiled to that
  pattern's length and kept only where the engine can play them
  (`applyPatchLanes`); the notes are left alone. A pattern goes through
  `writePatternOnto` (the track head's paste), so the track keeps its sound
  and its p-lock. Both does one then the other. A patch saved before the
  boxes has no `has` and no `automation`: it is a sound, and leaves the
  lanes alone. A patch card's preview plays the sound only
  (`patchSession` drops `has` / `automation` / `pattern`); a pattern-only
  patch still writes `engineKey`, so the bay's list and a card know what the
  part was written for.
- The list is re-read when the tab comes back into view (`setPatchList`), so
  a patch saved from a card elsewhere shows up.
- **Off localStorage**: `migrateLocalPatches()` (bay.ts), run by the studio
  and the settings page for a signed-in account, moves `seqbaby.patches.v1`
  into the account once and removes it. Same name and same patch is skipped;
  same name and a different patch is saved beside it as `name 2`. Whatever
  fails to upload stays for next time.
- Settings (`app/settings/PatchManager.tsx`) lists the bay with publish /
  unpublish / delete.

## Likes, and the homepage's order

- **`song_likes`** is one row per (song, person), a table of its own because
  every write to `songs` bumps `updated_at`, which is what freshness reads.
  The count is a subquery wherever a list shows one; who liked what is only
  ever read for the caller (`likedSongs`). Only a public song can be liked:
  the insert selects from `songs where is_public = 1` (`setLike`), and
  test/data.test.js covers it.
- **`patch_likes`** is the same thing for patches (`setPatchLike`).
- **The heart** is `app/LikeButton.tsx`, on homepage cards, profile rows and
  the studio byline. The count comes from the server; "did I" is one batched
  request per page and per kind (`likedSongIds` / `likedPatchIds`; the
  homepage is cached), writes go through `setLike` (app/songs/actions.ts) or,
  with `kind="patch"`, `setPatchLike` (app/patches/actions.ts).
- **The order** is `app/home/rank.js` (pure, tested): `(likes + 1) /
  (days since updated_at + 1) ^ 1.5` over the newest 200 public songs, then
  the cards are fetched for the winners only. Patches go through the same
  `rankSongs`, with `created_at` as their freshness (the clock their card's
  age reads).
- **The studio byline** (`app/SongByline.tsx`): a `?s=` / `?open=` link to
  someone else's song shows "title by @owner" and a heart at the left of the
  top bar, resolved server-side by `linkedSongCard` (the same cached lookup
  as the tab title). It hides on `new`, when the open-song slot gets an id
  (your own song opened or saved), or when a second session arrives
  (`window.__seqbabySetsApplied`, counted in `applySet`, because the byline
  streams in behind Suspense and may miss the first).
- **Your own open song is named in the same place** (`app/OpenSongLabel.tsx`):
  its title and version (`cold squelch v4`), read from the open-song slot, so
  it follows a load, a save, a remix and a version switch. The number is
  looked up from the version id (`getVersionSeq`), since that is what most
  writers of the slot hold. It shows only once the slot has an id, which is
  exactly when the byline goes, so the two never share the bar.

## One name, and a step grid for a face

- **The username is the name.** It used to be a display name (set at
  signup from the email) plus a username (the `/u/` URL, set only in
  settings), and most accounts never set the second, so they had no page and
  never appeared in the homepage's people list. Every profile has a
  username, made at signup from the email (`createProfile` in
  lib/auth/config.js with `nameBase`: lowercased, accents folded, `-2` on a
  clash, retried on the unique index), and `display_name` is kept equal to it
  for any reader still on that column. Settings has one `name` field.
- **An avatar is a 16x16 step grid** in the studio's own colours
  (`app/profile/avatarGrid.js`, `profiles.avatar_grid`): 256 characters, one
  per cell, `0` unlit, `1`..`d` a `PALETTE` entry (every colour is one the
  stylesheets already use; a test checks). A CHECK constraint in the D1
  schema holds the same rule as `AVATAR_GRID_RE`, as a length and a GLOB
  (another test holds the two together).
- **Nobody is without one**: null means "the one my name makes"
  (`defaultGrid`, the generator seeded by the name), which follows a rename.
  The generator is the arcade method: a mirrored 7x7 silhouette doubled to
  14x14, an outline in a second colour half the time, eyes where they fit.
- **The editor** (`app/settings/AvatarEditor.tsx`): draw / fill / erase,
  the palette, twelve drawn shapes plus computed ones (wave, arp, ring),
  shift / mirror / invert / clear, generate, and play: rows are pitches,
  the playhead walks the columns.
- `app/Avatar.tsx` draws one anywhere; under 40px the gaps between cells go.
- **The songs menu's eye** (`IconEye`, SongsMenu.tsx) says and sets whether
  a song is public: on your page, in the homepage feed, reachable by its
  link. It replaced the dot before the title; the link button still
  publishes AND copies.
- Attribution reads (`profileCards`, the feeds' `owners`) carry
  `avatar_grid`, a display field like the handle. `avatar_url` stays unused.

## The share card (`app/shareCard.ts` + `app/shareCopy.js`)

A share link points at the studio with the song in the query, so the link
preview was the studio's own card however specific the thing being shared —
twelve people posting twelve songs all got "seqbaby". A URL that names a
song (`?s=<slug>` or `?open=<id>`) now gets a card that says who shared
what — `mike has shared "cold squelch" with you` — and a jam invite
(`?jam=<room>`) gets the same shape: `mike has shared a jam with you`.

- **One card, built in one place.** og/twitter metadata does NOT inherit field
  by field between segments: a page that sets `openGraph` replaces the
  layout's whole object, so the image, the url and the type would have gone
  missing from the song card if it were written out separately.
  `shareCard(title, desc)` returns both blocks; layout.tsx passes the site's
  own title, studio/page.tsx the sentence. The sentences themselves are
  `songShareTitle` / `jamShareTitle` in `shareCopy.js` — pure, no imports,
  for songName.js's reason: `node --test` pins them
  (`test/shareCopy.test.js`), and they are on the metadata path, where a
  throw is a page that fails to render. Nobody to name reads as `Someone`.
- **The lookup only happens when the URL carries one.** Metadata is resolved
  before the document flushes, so a database round trip on every visit would
  hold back the engine's preload hints for everyone — the same reason the
  account bar sits behind `<Suspense>`. A plain `/studio` does no work in
  `generateMetadata` at all; a `?s=` visit is already waiting on a fetch of
  the session itself.
- **`linkedSong`** (`app/songs/linkedSongTitle.ts`) is the song lookup, and it
  is deliberately not a server action — nothing on the client should be able
  to ask the server to resolve arbitrary slugs to titles. `?s=` filters
  `is_public` exactly as the share route does; `?open=` reads a public song,
  or the caller's own, so a crawler sees only published songs while the
  owner following their own link gets the real title in the tab. The owner's
  name is a second read, of the attribution fields only (so a public song by
  someone whose page is private is still theirs), and a failure there costs
  the name, not the card: the title is enough for one.
- **A jam has no owner anywhere to look up.** A room is a Durable Object
  holding WebSockets and nothing else, so the invite link carries the sharer's handle
  (`&by=<handle>`, written by `JamPanel.tsx` for a signed-in member — whoever
  copies the link, not whoever started the room). Anyone can type a URL, so
  `jamHostName` puts a handle on a card only once it has been found among
  the profiles; a made-up one names nobody and the card says `Someone`. A
  guest's typed name is never put on the link for the same reason. `leave`
  strips `by` with the room. Written to both the invite link's `copy link`
  button and the address bar itself (`writeRoomToUrl`) — a room that only the
  button attributed still lost the sharer's name the moment someone grabbed
  the link from the address bar or a native share sheet instead.
- **The studio's own quick `share` button is anonymous, and still gets a
  title and (when signed in) an owner.** It's the top-bar `share`
  (`onShareSet`, session.js), not the account-side publish flow
  (SaveButton/SongsMenu) — no account needed, nothing typed, a bare session
  in R2 (`shares/<id>.json`, `lib/data/shares.js`), never a row in `songs`.
  `putShare` tags it anyway, in a `shares` row: a title from
  `generateSongName` (songName.js, already pure and deterministic for exactly
  this reuse) always, and the signed-in sharer's id when `POST /api/share`
  resolved one. `linkedSong` falls back to it (`getShareMeta`) only once the
  `songs` table has no published row for the slug, and reads the row only — a
  link preview must not pull down a whole session, base64 samples included,
  to learn its name. The owner id resolves to a name the same way a published
  song's does (`ownerName`), so both paths share one function.
- **The card's picture is the song's own steps** (`app/api/og/route.tsx`,
  a PNG through `next/og`'s ImageResponse, since link-preview crawlers do
  not render SVG). `generateMetadata` points `og:image` at `/api/og` with the
  same `s` / `open` / `jam` + `by` the page URL carries, on the host that
  served the page (so a deploy preview's card is that deploy's). A published
  song's steps are its `preview` column; a quick anonymous share never was
  in the songs table, so its preview is computed from the session in R2 by
  `previewFromSession` (songPreview.js), the same function the `preview`
  column is written with. A jam has no song to look up, so its card is the
  host's grid avatar over four euclid rings seeded by the room. Responses
  are cached an hour.
- **The homepage has a card of its own** (`app/api/og/home/route.tsx`): the
  hero line over the three latest published songs, each drawn from its
  `preview` with its owner, read through the homepage's own `loadFeed`. An
  empty feed (nothing published, no env) draws a beat of its own instead.
  `app/page.tsx` pins `og:image` to `SITE_URL` rather than the request's host,
  because reading headers would make the cached homepage dynamic. The drawing
  parts both og routes share are `app/api/og/parts.tsx` (a route file may
  export only its handlers).
- **`/superbugs` has a card of its own** (`app/api/og/superbugs/route.tsx`):
  a pixel bug over the riff the page's toy plays (`app/superbugs/riff.ts`,
  shared by both), the melody as a piano roll above the drum lanes. Static,
  no reads. It passes its own `og:url` (`shareCard`'s fourth argument, the
  site root by default), since a crawler that follows og:url would otherwise
  draw the homepage's card.
- **`untitled` counts as no title**, along with an unreadable song and no
  database to ask. Every one of those falls back to the site card rather
  than failing the page: a link preview is not worth a 500.

## Installing it (`public/sw.js` + `app/InstallApp.tsx` + `app/installApp.ts`)

seqbaby installs as an app from the browser (its own window and icon, the
studio as its start page) and, once it has loaded on a device, starts there
without a network.

- **The manifest** (`public/manifest.webmanifest`) is what makes it
  installable: `id` and `start_url` `/studio`, standalone, the PNG icons, two
  shortcuts. Chrome and Edge offer the install from the address bar on their
  own; Safari on a Mac has `Add to Dock`, iOS `Add to Home Screen`.
- **The offer in the app is the help menu's `install app`** (`HelpMenu.tsx`),
  shown only when there is something to do: `installApp.ts` holds the
  browser's `beforeinstallprompt` (fired once, early, so it is a module store
  and not a component's state) and raises it on the click; on iOS, which has
  no dialog, the item opens a line saying which two taps to make; running as
  the installed app, or in a browser with no install, there is no item.
- **The service worker is three rules** (`sw.js`): cache first for what is
  addressed by deploy or by content (`/e/<sha>/`, `/_next/static/`), the
  cached copy now and a refresh behind it for the other static files
  (samples, wavetables, icons, the bare engine paths), and the NETWORK for
  `/studio` and `/`, with the last plain copy of the page as the fallback
  when there is none. Everything else is not touched: `/api/`, POSTs (server
  actions), RSC payloads (`?_rsc`), range requests, other origins. So nothing
  about an account or a song is ever answered from a cache while online, and
  a link that names a song (`?s=`, `?open=`, `?jam=`) is never what is kept.
- **The page tells the worker what it loaded** (`warm`, from `InstallApp`
  three seconds after `load`): on a first visit the worker arrives after the
  engine did, and without this the app would work offline only from its
  second visit. The same message names this deploy's `/e/<sha>` prefix, and
  the engines of earlier deploys are dropped (plus a cap of 700 entries).
- **Production only.** In dev the worker would hand the edit-and-reload loop
  a cached module, so `InstallApp` registers nothing there and unregisters
  one a production build left on localhost. `/sw.js` is served `no-cache`
  (`public/_headers`), or a browser would keep an old app.
- **A new deploy while the app is open** (`app/updateNotice.ts`): the
  installed app and the mobile app stay open for days with no reload button,
  so on returning to the screen (at most once a minute) they read
  `/engine-version.json`, which `stamp-engine-assets.mjs` writes, and offer a
  reload when it is not the version the page loaded. Never by itself, and
  unsaved work is asked about (`window.seqbaby.leaveStudio`). A browser tab
  gets no notice.
- Offline, the studio is the engine and whatever is in this browser: saving
  to the account, opening a cloud song, compose, jam and share need the
  network and fail as any request does. Sample and instrument files are kept
  as they are used, not ahead of time.

## Song versions — a tree, not a blob (`song_versions`)

Saving an existing song used to overwrite `songs.data`, so the state before that
save was gone. Every save now also appends a row to `song_versions`, pointing at
the version it was saved FROM — which is what makes the history a tree rather
than a list:

```
v1 ──▶ v2 ──▶ v3 ──▶ v5      (kept editing)
        └───▶ v4              (opened v2, saved: a branch)
```

- **`songs.data` is untouched by all this** and still holds the song's current
  state. Share links, `/u/<username>`, `loadSong` and the anonymous `?s=` route
  read it and none of them learned anything about versions. It mirrors whatever
  `songs.current_version_id` names.
- **The parent is the client's**, not the server's: `saveSong` /
  `saveNamedSong` take `parentVersionId`, defaulting to the song's tip. Open v2
  and the next save names v2, so it branches instead of burying it. That is the
  entire mechanism.
- **The top-bar `save` asks nothing** (`app/SaveButton.tsx`). With a song of
  your own open it saves the next version by id (`saveSong`, off
  `openSong.versionId`) and says so on the button (`saved v5`). A session with
  no song yet, or a template, becomes a new private song at once
  (`saveFirst`): the name is `suggestSongName`'s, always `titleGenerated`, the
  tags a kept compose turn's, and the button says the name. It used to open a
  name + public box. `data-sq-said` is how it went, for the FM-1's screen.
  **`save new` sits beside it** while a song of yours is open: a name field
  (a freshly generated name, selected, never the open song's:
  `suggestNewSongName`, which draws the name again until it differs) and `saveSong` with no id and no parent,
  always `titleGenerated`, so the name goes through `freeTitle` and keeping
  it gives `cold squelch 2` rather than landing on the song it came from
  (the songs menu's `new` does the same). The new song is what the studio
  holds afterwards, so the next save is its v2. Renaming and publishing are
  the songs menu's.
- **Which version is open is shared module state** (`app/songs/openSong.ts`),
  because two islands need the same answer — the songs menu opens versions and
  the top-bar save is what people press afterwards. Both are mounted separately
  by a server component, so there is no React parent to hang a context on.
- **A save identical to its parent returns the parent.** These blobs are whole
  sessions, base64 sample payloads included; pressing save twice must not put a
  duplicate copy in the tree.
- **`seq` is the version's name** (`v4`), unique per song, and stable when a
  sibling branch appears later. `max()+1` is not atomic, so the writer retries on
  the unique violation the way `publishSong` retries a slug.
- **No public read, deliberately** — every version read in lib/data/songs.js
  says `owner_id = ?`, where song reads also allow `is_public = 1`. Publishing
  a song publishes the state you chose to publish, not every draft behind it.
  `test/data.test.js` asserts it, because letting versions "match" songs is
  exactly the plausible-looking mistake.
- **Deleting a version is refused for the tip and for any version with children**
  — `parent_id` cascades, so pruning a version with a branch under it would take
  the branch too, and undo does not reach the server. Deleting the SONG still takes its
  whole history (`song_id` cascades).
- **A remix starts a fresh tree** rooted at the copied state. The source's history
  belongs to the source's owner and isn't readable anyway; `songs.forked_from`
  still records the ancestry between songs. `remix` in the version tree is the
  same thing from one version — a way to turn a branch into its own song, and it
  is deliberately spelled the same as the songs-menu and profile buttons because
  it is the same operation with a different starting point. `branch` stays the
  word for the in-tree move (saving from an older version); `remix` always means
  leaving the tree.
- **Uploaded samples are stored once per song, not once per version**
  (in R2, `songs/<songId>/samples/<sha-256>`). A session carries a sample as base64 on
  its track, and every save writes the session twice (`songs.data` and a new
  version), so thirty saves of a song with a 3MB sample was 90MB of it. The
  save actions lift each payload out (`extractSamples`,
  `app/songs/sampleStore.js`, pure and tested) and leave `@sample:<sha-256>`
  in its place; every read of stored song data puts it back (`withSamples`,
  `lib/data/blob.js`): `loadSong`, `loadVersion`, `getDefaultTemplate`,
  `remixSong` and the share route's GET. **A new reader of `songs.data` or
  `song_versions.data` has to call `unpackJson` and then `withSamples`**, or
  its sampler tracks load empty. The engine and the session format know
  nothing about it. Keyed by song, so samples go with their song and are
  readable exactly when it is; a remix gets copies.

## Song tags (`songs.tags`, `lib/songTags.js`, `app/TagInput.tsx`)

A song carries tags: a genre from the compose panel's list, or anything its
owner types. They are the song's, not a version's.

- **Stored as a JSON array on the row** (`songs.tags`, default `[]`), like
  `engines`, and read with the lists (`LIST_COLS`), never from `data`.
- **One spelling per tag** (`normalizeTag`, pure and tested): lowercase,
  single spaces, no `#` or comma, 32 characters; a list is distinct, in the
  order given, at most eight (`normalizeTags`). The data layer normalizes on
  every write, so nothing a client sends is stored as sent.
- **Who writes them** (lib/data/songs.js, owner only, held by
  `test/data.test.js`): a first save (`saveSong` / `saveNamedSong` take
  `tags`), `setSongTags` (replace: the songs menu) and `addSongTags` (merge,
  never removing: a kept compose turn). **A save that names no tags leaves
  them alone**: the quick save and the compose autosave send none, and
  `tags: []` is the only way a save clears them. A remix copies its source's.
- **The field is `TagInput`**: chips and an input whose suggestions are the
  184 genre names (a native `datalist`, so no popup inside a popup). Enter
  or a comma ends a tag, backspace in an empty field takes the last back,
  and what is typed when the field loses focus becomes a tag. In the save
  box (`save new`'s), and under a songs-menu row
  behind its `#` button, where each change is written at once.
- **A composed song tags itself.** A turn's genre is the picker's own when
  the genre tab built the prompt (`meta.genre`), else what the model said:
  `name_song` takes an optional `genre`, resolved to the picker's name for
  it when it is a listed genre (`genreTag`, tools.mjs) and handed back as
  the job's `genre`. It rides on the review bar's proposal (`tags`) and
  lands on `keep`: added to the open song's tags when one of the account's
  own is open, else kept for the first save to carry (`addComposedTags` /
  `suggestSongTags`, suggestName.ts, cleared when another session arrives).
  A turn on a mix deck tags nothing.
- **The songs explorer searches, shows and filters by them**
  (`exploreFeed.ts` selects the column; `matches` adds them to the haystack;
  a card draws them dashed, before its instruments). A `tagged` chip row
  works as the instruments' does (`tagCounts`, explore.js): every picked tag
  must be on a song, a chip's count is what picking it too would leave, and
  the picks are in the URL (`?tag=dub+techno,acid`, `Query.tagged`). Tags
  are free text, so only the commonest `TAG_CHIPS` (30) are offered, a
  picked one always among them. The homepage feed and profile rows do not
  show tags.

## Templates — a song you start from (`songs.is_template`)

A template is an ordinary song with a flag on it. What the flag changes is one
thing: **the first save while a template is open makes a NEW song** instead of
another version of the template. So a starting point stays a starting point,
and the twelve songs written from it are twelve songs.

```
techno starter  (template, default)
      │  open it, write something, save
      ▼
cold squelch  v1 ──▶ v2 ──▶ v3     its own song, its own tree
```

- **Two booleans, no new table**. `is_template`, and
  `is_default_template` for the one a new session starts from. Templates are
  listed apart in the songs menu, but everything else you can do to a song you
  can still do to one — publish it, remix it, walk its version tree.
- **Where a save goes is the writer's rule, not the database's.** The schema
  does not stop a version being appended to a template; opening one, unmarking
  it and saving is a perfectly reasonable way to *edit* the template. What
  detaches the save is the studio saying it is holding one.
- **`openSong.isTemplate` is that saying**, and it is cleared by the save that
  used it, so only the FIRST save detaches and everything after it is an
  ordinary new version of the song just made. It lives in the shared store
  (`app/songs/openSong.ts`) for the reason `versionId` does — both save UIs have
  to agree — and because the studio can hold a template nobody opened, since
  `new` starts from the default one.
- **`saveNamedSong` upserts BY TITLE, so dropping the id is not enough**: a save
  under the template's own name would land on the template. On the template path
  that lookup is skipped entirely, the title always goes through `freeTitle`
  (two songs sharing a title would leave the *next* save upserting onto whichever
  sorted first), and both save UIs offer a generated name rather than the
  template's — "techno starter 2" is a poor name for a song and a confusing
  neighbour for the template in the list.
- **`forked_from` records where it came from**, the same column a remix uses, and
  the new song's first version is labelled `from template`. A song made from a
  template is never itself one.
- **At most one default per account, enforced by a partial unique index**
  (`songs_one_default_template`), because `setDefaultTemplate` clears then sets
  and a second tab racing it would otherwise leave an account with two defaults
  and no way to say which is meant. A CHECK keeps a default a template: the
  toggle is only drawn on templates, and a default that was not one would be
  invisible and still be what `new` loads.
- **The engine learns nothing.** `newSet()` still means the five starter tracks;
  `app/DefaultTemplate.tsx` applies a session over the top afterwards. So the
  legacy static server, a signed-out visitor and an account with no default all
  get the blank editor they always did. It answers to `seqbaby:newset` (the top
  bar's `new`) and to a fresh load of `/studio` — skipped when the URL
  carries `?s=` or `?open=`, which load asynchronously too and would otherwise
  race it. The fetch is caught, not just awaited: a failed lookup must not
  take the studio with it.

## Naming a song nobody named (`app/songs/songName.js`)

Saving with the name field blank used to produce `untitled`, and an account's
songs menu is unscannable once four rows say it. A counter would not help --
`untitled 12` is as anonymous as `untitled`. So a blank field gets a name
derived from the session itself: `<adjective> <noun>`, e.g. `basement squelch`,
`soft vapour`, `feral fretwork`.

- **Both halves mean something.** The adjective comes from the tempo band (five,
  `drift` .. `rush`) crossed with the scale's mood (bright / dark, or -- with no
  scale switched on, which is most sessions -- a seeded pick, since there is
  nothing to read). The noun comes from the engine the song is mostly made of:
  engine key -> family -> a word pool -- or, a third of the time, from the
  song's second family (`nounFamily`), so an account of silverbox songs over
  hexop chords is not an account of "squelch", "acid" and "ladder". Drums are
  never that runner-up. Two songs with different names really are different
  songs.
- **The pools are wide, and every word in them is reachable.** Fourteen
  adjectives a mood and twelve nouns a family, about a thousand names per tempo
  band and pair of families; with six and five, forty songs on one account were
  already numbering themselves. The picks go through Murmur3's finalizer
  (`mix32`): the low bits of an FNV hash are a function of the low bits of its
  input alone, so `% list.length` straight off it moved the adjective, the noun
  and the family pick together and stranded half the names (measured: 504 of
  1008 reachable before, all 1008 after). `SONG_NAME_WORDS` exports the tables
  for the tests.
- **Drums lose ties.** Nearly every session has a kit in it, so the kit is the
  least distinguishing thing about any of them; it names the song only when it is
  all there is. A bus is never what a song is named for, and a session with
  nothing written in it gets told so (`shadow blank`).
- **Deterministic on the session's content and a salt.** The studio's saves draw
  a random salt per session (`nameSession`, suggestName.ts; a new one on
  `seqbaby:newset` / `setapplied`), since without it every blank new song had
  the same name (`disco sketch`, then `disco sketch 2`). Quick shares pass none,
  so sharing one session twice names it the same. The seed is a digest of tempo, swing, scale and each track's
  engine key, name, length and written steps (note, length and velocity per
  hit, not the mask alone: every song written over one template's drums seeded
  the same name) -- deliberately NOT a hash of the whole blob, which carries
  base64 sample payloads and would rename a song for re-uploading the same
  drum hit.
- **The top-bar save uses it unasked**, and says it on the button; the songs
  menu renames. **Where there is a name box it is offered in it**: the songs
  menu and `save new` prefill theirs when they open (`app/songs/suggestName.ts`), so the generated name is
  something you read and edit before pressing save. Once per opening, tracked by
  a ref rather than by depending on the field's value -- re-offering the moment
  it goes empty would make it unclearable. A name typed over the offer is the
  user's own and upserts by title like any other; the offer left as it stood, or
  an empty field, is what counts as generated.
- **Only when nothing else names it.** A song already open keeps its name even if
  the field was cleared: clearing it means "save this again", not "rename it".
  `new` clears the open song, and the top-bar field clears with it
  -- otherwise the next save files a blank session under the old song's name.
- **The server disambiguates, because only it knows the account.** Two different
  sessions can still land on the same two common words, and `saveNamedSong`
  upserts by title -- right for a name you typed, silent data loss for one the
  app picked. Hence `titleGenerated` on both save actions and `freeTitle`
  (`cold squelch`, `cold squelch 2`), and both return the final `title` so the
  save UI can show what the song actually got called.
- No imports, for `versionTree.js`'s reason: pure, so `node --test` exercises it
  (`test/songName.test.js`) without a browser or a React renderer. Never throws
  and never returns empty -- it is on the save path, and losing work to a name
  generator choking on a hand-edited blob would be absurd.
