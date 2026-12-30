# The studio on a phone

Part of seqbaby's engineering notes (see CLAUDE.md for the index). Covers: the mobile layout, the phone clip launcher, the account bar on a phone.

## The studio on a phone (the mobile block in `style.css`)

Three media queries decide what "a phone" means here, and they are deliberately
different tests:

- **`(max-width: 768px), (max-height: 500px) and (pointer: coarse)`** — the
  layout (`PHONE_QUERY`, dom.js). The track head's rows, the track menu, the
  session menu, the step grid's tall cells. The second clause is a phone on its
  side: wide, but with 390px of height the desktop's pinned bars filled the
  screen. Every "768px" below means this query; its complement in the
  stylesheets is `(min-width: 769px) and (min-height: 501px), (min-width:
  769px) and (not (pointer: coarse))`. The step grid's column count
  (`stepGridCols`) is still by width, so landscape gets sixteen across.
- **`(pointer: coarse), (max-width: 768px)`** — the knobs drawn as vertical
  sliders (see the Knobs section). The PRIMARY pointer, so a touchscreen laptop
  keeps its dials.
- **`(any-pointer: coarse), (max-width: 768px)`** — `--knob-hit`, the 44px
  target under a knob drawn smaller. A touchscreen laptop wants the room even
  though it kept the dial.
- **`(pointer: coarse) and (min-width: 769px)`** — a touch device too wide for
  the phone layout, which is what a phone in landscape is (844px). It keeps the
  desktop arrangement, which is right — every pattern slot and every track
  control on screen at once — but it was also keeping the desktop's 24-30px
  buttons under a finger while the knobs beside them already had their 44px. A
  34px floor only: 44 everywhere would wrap the transport onto four lines.

**The clip launcher** (`clipPad.js`, the icon row's `clips` button,
`#clip-pad-btn`). The clip view is a desktop picture (32 columns, a strip of
controls a row, the track's card under a split), so on a phone a clip could
not be launched at all. This is the launcher alone, as a full-screen sheet:
tracks ACROSS, patterns DOWN (only the ones with notes, and the scene's),
every cell a thumb wide (64px by 56px at least), the first row and column
sticky while the rest scrolls both ways. A cell is `requestClipLaunch` (now
or at the bar line, by the header's now / finish switch, which clicks the
pattern bar's own button), a pattern number is `requestPatternSwitch` (and
starts the transport when stopped), `■` under a name is `stopClip`, `m`
clicks the track's own mute. No state of its own: rebuilt whole from engine
state on the clip view's events while open, scroll kept. The song's tracks
only: no mix decks, no recording, no copying of clips. The icon row is eight
across now (`clamp(32px, (100vw - 58px) / 8, 50px)`).

**Icon buttons name themselves.** A `title` is a hover and a finger cannot
hover, so the dice, the ring, the die, the sample editor, `clear`, `roll` and
the "more" toggle were seven unlabelled glyphs in a row with no way to find out
what any of them did — and the generators behind three of them are most of what
the app can do. Each carries its name under its icon, from `data-label` on the
button (studioMarkup.ts, plus render.js for the two it builds and main.js for
the session menu's mode / switch pair, whose captions track their state). Under
rather than beside: a caption beside the glyph doubles the button's width and
six of those do not fit across a phone, where icon-over-caption is 44px wide —
which is the target size they needed anyway. `clear` and `roll` already carried
a `.sq-btn__label` span for their desktop text, so they use that instead of a
second attribute. The `::after` that prints it is inside the 768px block, so
desktop is untouched. The six on that line (clear, dice, euclid, chance, roll,
more) are the quick row's square exactly (56px tall, `flex: 1 1 44px`, the
head's 4px gap), so a track's three lines of buttons are one grid. `remove`
(in the "more" menu on a phone) asks first through `showConfirmDialog`
everywhere: undo brings a track back, but one tap is not where to learn that.

**`.sq-track__head::before` is a line break.** A flex container's own
pseudo-element IS a flex item, so a zero-height one with a 100% basis breaks the
line — which is the only way to put a break at a chosen point in a wrapping row
without adding a wrapper to the markup, and the track head's children are
queried from a dozen places by their position in it. `order` places it, and the
head's children carry explicit orders around it: name / engine / len, then vol
beside solo / mute / p-lock and speed, then the synth row, then the generator
buttons.
When `out` shows (the song has a bus) or a sampler's `sample` button is live,
len, speed and out take a line of their own between those two: beside them, a
393px phone left the name and the instrument 35px each. That is a `:has()` on
the head which moves the break to order 5, and the last field's basis fills
the line so vol starts the next. A disabled `sample` button is not drawn, and
a bus's `in` text sits under its name.
Vol used to hold a line of its own — one 44px control centred in 374px of
nothing — with those three buttons pushed underneath it.

**Panels drill down, they do not stack.** The sound-shaping buttons are
physically moved into the track menu (`openTrackMenu`), which is itself a modal,
so a panel opened from there landed on top of it with two `done` buttons on
screen. `bindModalOpen` closes the track menu first — before `openFn`, because
closing it moves that very button back into the track head, which is where the
panel's own close looks for it to unpress it.

**The fx rack is fifteen stages deep**, and each one was a name on a line of its
own with its controls tucked under the left end: ~120px of height carrying
~140px of controls across a 374px row, so reaching the reverb was a 1900px
scroll that was mostly empty. The name sits on the stage's own line now, in a
fixed column the eye runs down, with the controls in the space they were
leaving. Measured, the panel went from ~2400px to ~1200px.

**What the keyboard cluster leaves behind.** `#kbd-octave` is hidden outright
with `#kbd-label` / `#kbd-record` / `#kbd-capture` / `#kbd-icon`: it reads the
base octave that `z` and `x` shift, and with the keys gone it was a bare "C4" in
the middle of the transport that nothing on a phone could change or act on. It
is the opposite case to the chord cluster beside it (see "Chord mode is not only
a keyboard feature" above), which had to be rehomed rather than hidden because
it decides what a tapped step writes — hence that one's hide rule is scoped
`.sq-transport` and this one's is not. `#kbd-octave` is a sibling of
`#kbd-chord` rather than inside it, so `openChordMenu` does not carry it into
the modal and the flat rule is safe.

**The track card on a phone is the head, a quick row and the step grid.**
The instrument's controls (the synth row), the rack's engaged stages and the
mod matrix's enabled rows are inline on the track on desktop (the live
panels, above) and NOT on a phone: a track with a contagion panel, three
stages and two LFOs was a screen and a half between one step grid and the
next. Each is a modal there, opened from the quick row `applyQuickRow`
(render.js) builds under the head: `inst` (`openInstrumentAsModal`,
stepEditor.js: the synth row MOVED into a modal through `openPanelAsModal`,
titled with the track and its engine, so every listener and
`updatePlaitsControlsVisibility`'s stashed group refs keep working), `fx`
(`openFxAsModal`'s phone branch: the rack panel moved into a modal, filtered
to the stages on the track exactly as the inline view is, × and ‹ › included,
with the picker behind an `+ add an effect` button opened over it), `filter`,
`eq`, `mod` and `aut` (their own modals; eq, mod and aut moved here from the
"more" menu, which keeps env / comp). It is one joined line of six segments,
44px tall. The pattern's semi / shift / +1 / /2 buttons were a second line of
it; they are in the "more" menu with the rest of the oct and len-extend
clusters, so the step grid starts a row higher. The speed field stays in the head, on the vol
line after p-lock at a fixed width, so that line never wraps. The
`inst` button is the one node the row makes itself, since it has no desktop
home. The quick row's buttons
carry the `data-on` dot with `::before`, because on a phone `::after` is the
caption. What is hidden is decided by the stylesheet's mobile block (the
head's synth row, and the whole of `.sq-track__live`: the six sound panels
and the two generators' cards, whose lit buttons open them), and
what is opened by `isPhoneLayout()` (dom.js, the same `(max-width: 768px)`
query, `PHONE_MQ`), so the two cannot disagree about what a phone is. Any
write that reaches a control by class rather than through a stashed element
goes through `trackControl(t, sel)` (paramTargets.js), which looks in the
track and then in anything reparented out of it, so a p-lock recall or a
session load lands while the instrument modal is open. `openPanelAsModal`
puts a panel's `hidden` back as it found it, not `true`: the synth row is
never hidden on the track.

**An instrument's panel is cards that flow** (`.sq-panel` in style.css, on
desktop and on a phone). A panel group with sections is `display: contents`:
each section `<div>` (a `__lbl`, then `__f` fields and selects) is its own
card in the instrument's colour, in the synth row with the four sliders and
the mixer, wrapping where the width runs out. As one box with a line per
section, half the track's width stood empty (ladder 469px tall, now 180). On a
phone a card asks for what its controls want (48px a knob, 96px a select) and
grows to fill its line, its name out of the flow in the top padding. One
section per `<div>`; there is no CSS per engine but its `border-color`.

**The track bar ends in a heavy rule and a shadow** on a phone, not the 1px
border the other pinned rows have: its chips and the track cards sliding under
it are the same boxes on the same grey.

**Compact is the phone's default too** (trackBar.js, `body.sq-compact`; see
performance.md for the desktop half). Every card but the open one is a line
of fold, name, vol, solo, mute with the step grid under it: 126px against
384px, so a five-track song is 1270px of page where it was 2310. The grid
keeps its eight columns at 32px a row rather than going to one row of
sixteen, which would be 21px a step under a finger. `compact` sits at the
right end of the track bar, outside the scrolling chips, as a 40px icon with
no caption (the bar is too short for one, and the word took a chip's room). The open card's
fold button is absolute over a margin on the name, so it is in the same
corner open or folded. Folding the card above moves the one you tapped by
most of a screen: `holdInPlace` scrolls it back, and `#tracks` is
`overflow-anchor: none` so Chrome does not do it a second time (Safari never
does).

**A swipe that starts on a step is a scroll, not an edit.** The grid is
`touch-action: pan-y` here, so the browser takes a vertical swipe and sends
`pointercancel`, but the finger going down has already written a note, or a
few px of drag has moved one's pitch. stepGrid.js copies the pattern's step
arrays on a touch `pointerdown` (`snapshotSteps`) and puts them back on the
cancel (`restoreSteps`, both in rollNotes.js); `test/stepSwipe.test.js`.
So there is no pitch drag on a phone: the tips and the manual say long-press.

**Copy that names a gesture has to name the right one.** The mod panel's hint
goes through `isMobileDevice()` (`long-press` / `right-click`); the preloader's
tips and `HELP_TIPS` are already scoped `any` / `touch` / `desktop` for the same
reason, and a new one belongs in whichever of those three it is true for.

## The account bar on a phone (`AccountBar.tsx` + `ui.module.css`)

The bar is one right-aligned row that does not wrap, so on a 390px phone the
items past the left edge were not squeezed — they were gone, with no way to
scroll to them, `sign out` and `settings` first. Below 768px it collapses:
the help menu (a `?` icon, `app/HelpMenu.tsx`: the manual and `report a bug`
→ `/superbugs`, both in a new tab; last in the row so at the far right on
desktop, moved to the left edge by `order` on a phone) stays in the bar, everything else moves behind one `menu` button and opens as a
sheet under it.

- **The items are rendered ONCE and moved by CSS**, not duplicated into a
  separate mobile menu. `SaveButton` and `SongsMenu` each hold their own open
  state, the name they have offered and a list fetched from the server; two
  live copies of that are two answers to "what is this song called".
- **A tap in the sheet closes it, except on `save` and `songs`**, whose whole
  job is to open a panel of their own. Both are `songsWrap` wrappers, so one
  `closest()` on the way up covers them and neither has to be told the sheet
  exists.
- **The dropdown panels stop being dropdowns.** A 300px panel hung off a button
  near the right edge is cut off by the viewport whatever the bar does, so
  under 768px `.panel` is a fixed sheet at the bottom of the screen — which is
  also where a thumb is. `fixed` is against the viewport, so it lands in the
  same place whether the button is in the bar or in the menu sheet.
- **The songs panel closes on the tap that opens a song**, not when the
  song has arrived (`doLoad`): the round trip and the load are seconds, and
  a sheet still showing its list reads as a tap that was ignored. A failure
  puts the panel back with the reason. Opening an older version from the
  tree closes it too.
- **A question asked from the sheet goes over it.** Opening a song with
  unsaved changes asks first (`confirmDiscard`, an engine dialog at z-index
  200), and with the bar raised to 250 the dialog was under the songs sheet:
  not visible, not clickable, so tapping a song did nothing. The engine's
  question dialogs (`showConfirmDialog`, `showChoiceDialog`) carry
  `sq-modal-overlay--ask`, z-index 400, over the raised bar and the compose
  drawer alike.
- **The bar is raised to 250 while the sheet is open** (`topBarMenuOpen`), over
  an engine modal (z-index 200) — the sheet is what the tap is aimed at, so for
  as long as one is open it wins. It only raises the z-index: overriding
  `position` here would unpin the bar (see the pinning section below) for
  exactly as long as the menu was up. Inside that stacking context the backdrop
  is a positioned child, so the manual and the `menu` button need a layer of
  their own or the backdrop swallows the tap that closes the sheet.
- **Your avatar and name are the way into settings** (the grid avatar at
  20px, then the name, one link to `/settings`); there is no separate
  `settings` button, and your public page is a link from settings.
- **The transport's master meter and beat dial sit beside `menu`**
  (`beatSlot`), so both stay in view in the pinned bar however far down the
  tracks you are. They are the engine's own `.sq-meter--master` and
  `#beat-indicator` MOVED there by an effect in `AccountBar.tsx` (meters.js
  finds the meter by class and beat.js the dial by id, so each paints wherever
  it is), not copies, and they go back to the transport when the layout widens
  past 768px and when the bar unmounts, before React removes the slot with
  them.
- Rows are 44px minimum, and above phone width (481px+) the sheet and the
  panels cap at 340 / 420px and hang off the right — a 700px-wide row of seven
  buttons reads as a mistake.

### The bar is pinned, and so is the transport under it

Both are `position: sticky`, and they are siblings in the document — the bar is
rendered by `studio/page.tsx` ahead of the engine's markup, the transport is inside it
— so there is no one element to pin. The bar takes `top: 0` and the transport
takes the bar's height as its own offset, `--sq-topbar-h`. Without that they
would both stick at 0 and pile onto the same line the moment the page scrolled.

- **The height is measured, not written down.** A ResizeObserver in
  `AccountBar.tsx` writes `--sq-topbar-h` onto `<html>`; the fallback in
  `public/style.css` is `0px`, which is what the legacy static server and any
  page with no bar want. A constant that was a pixel out would show as a seam
  or a clipped border for every visitor, and the bar's height is whatever 12px
  monospace and a row of bordered buttons come out at.
- **The bar's permanent z-index is 50**: above the studio's ordinary content,
  below an engine modal (200), which is where a pinned bar belongs. Under the
  preloader the point is moot — `html.sq-preloading` sets `overflow: hidden`,
  which suspends sticky along with the scrolling it exists for.
- **A z-index makes the bar a stacking context**, and the compose drawer is a
  child of it that is meant to sit OVER a modal (z-index 300). Clamped to the
  bar's 50 it would have gone under one. So `.topBar:has(.chatPanel)` lifts the
  bar to 300 for as long as the drawer is open — the same bargain
  `topBarMenuOpen` strikes on a phone, with `:has()` meaning the drawer does
  not have to tell the bar anything.
