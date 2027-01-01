# seqbaby on an M-VAVE FM-1

Custom firmware that turns the FM-1 pocket synth into seqbaby's controller,
over USB or Bluetooth. The firmware is a thin panel: every key, button and encoder is sent
as its own MIDI event, and the studio sends back what the 41 LEDs and the
240x240 screen show. What a control means is decided in the studio
(`public/js/fm1.js`), so a new mode needs no new firmware.

Built on [fm1-base](https://github.com/charlesvestal/fm1-base) (MPL-2.0),
after [fm1-ctrl](https://github.com/johnskiller/fm1-ctrl). The files in `app/`
are MPL-2.0.

**Status: runs in fm1-base's host simulator; not yet run on an FM-1.**

## What it does

One rule covers the page buttons: **tap one and it goes there; hold it and the
screen lists everything it reaches, numbered, and a white key goes straight to
one.** Turning any knob shows its full name and value large.

| held | the screen, and the keys |
| --- | --- |
| HOME | every page of knobs (OCT- / OCT+ for more than sixteen). Turn a knob while holding it: back to its default |
| FX | a menu of effects: the ones on the track, to edit, then the others with a `+`, to add. A white key picks one, or turn any knob and let go of FX on it (back past the first: none). OCT- / OCT+ for more |
| SAVE | save, save and start a new song, start a new song without saving, or LOAD SONG (below), picked as in the FX menu. Then GENRE SONG, the compose panel's genres (see below). Over changes that are not saved, NEW SONG has to be picked twice. Undo brings the old song back until the studio is reloaded |
| EDIT | the generators, then tools for the pattern the track is on: x2, x4 (longer, repeating what is there), up or down an octave or a semitone, a step later or earlier. Picked as in the FX menu; the tools keep the menu up, so press a key again to do it again |
| PLAY | the song's pattern modes: loop the pattern or chain them all, and switch to a picked pattern now or wait for the end of the bar. Green is what is set. The menu stays up, so both can be set in one hold. A tap plays or stops when it is let go |
| ENV, ARP, LFO | the filter and eq pages; ARP, CHORD, SONG CHORDS, SCALE; the track's running lfos |
| GLO | a mixer: KNOB 1 level, KNOB 2 pan, KNOB 3 and 4 the first two sends, PRESETS the track. Black keys mute their track |
| SEQ | the other key mode while held (steps from keys, keys from steps). KNOB 1 the pattern's length, KNOB 2 shifts it, KNOB 3 to the right copies it to the next empty pattern and goes there, KNOB 4 the song's swing |
| SEL | what every button does with SEL |
| a step (steps mode) | its own values, after half a second or as soon as a knob turns: KNOB 1 velocity, 2 length, 3 chance, 4 pitch, ALGO nudge, PRESETS ratchet (strum on a chord), SELECT when it plays. Press a later step to stretch the note to it. OCT- / OCT+ shift the pattern. HOME, ENV or FX: the knobs are that page's and write to this step alone (an automation lane); EDIT: back to the step's own |

| control | in the studio |
| --- | --- |
| 27 keys | notes on the keyboard's track, with velocity; recorded when record is armed, each for as long as it is held. Lean on a key and the knob turned last follows the pressure (the cutoff, or the timbre while the cutoff is open, until one has been turned), only while it is leaned on: nothing is saved |
| SEQ | steps mode: the 16 white keys are 16 steps of the track (on or off when the key is let go), the black keys pick a track |
| SEL + FX | throws: effects while a key is held. White keys 1 to 8 throw the drums, 9 to 16 everything else: stutter 1/4, 1/8, 1/16, 1/32, chop, sweep down, sweep up, mute; leaning on a sweep takes it further. Black keys: the fill. SEQ, or SEL + FX, leaves. None of it is the song's |
| TRS MIDI in | a keyboard on the jack plays the track too, pressure included |
| SEL (held) | shift: white keys pick pattern 1..16, black keys a track |
| SELECT | the pager: two clicks a page, stopping at the first and the last. The screen's first cell says which page. On the ARP, CHORD or SCALE page a turn closes it |
| the other 6 encoders | a page of knobs. SOUND: ALGO switches the track's instrument (the screen lists them while it turns; it loads when the turning stops; a sampler or granular track comes with the first sample of its list; one undo step), PRESETS steps through the tracks (two detents a track; the instrument's own presets, voices, tones, kicks, are SEL + PRESETS), and the engine's four sliders are on KNOB 1 to 4. ALGO is the instrument, and PRESETS the track, on the instrument's own pages too, wherever a page leaves them free. The track's volume is MASTER, and the cutoff and resonance are always on the FILTER page |
| FX | the effects: the first stage on the track, again the next of its pages or the next stage, then ADD FX. SELECT turns through every page in this order: SOUND, the instrument's own panel, a page per row of it, with dropdowns and switches turned a choice a click; then FILTER (cutoff, resonance, type, envelope amount), FILTER ENV and the eq (EQ the five gains, EQ FREQ, EQ Q); then the fx stages on the track, each stage's knobs six a page (KNOB 1 to 4 first, then the top row) and its dropdowns and switches on a page after them (a vocoder's carrier and the track it comes from, a prism's characters), then ADD FX |
| ADD FX page | ALGO picks a stage, a turn of PRESET to the right puts it on the track |
| DICE, EUCLID, CHANCE, WEAVE pages | after ADD FX. DICE: density on KNOB 1, a turn of KNOB 2 to the right rolls, note length on KNOB 3. EUCLID: pulses, steps, rotate, live on KNOB 1 to 4, gate on ALGO, then accent and write on EUCLID b. CHANCE: note value, variation, legato, rest, then live and the two rolls; CHANCE b: range, window, how long each throw is held, write. WEAVE crosses this pattern with another: which track on KNOB 1, which of its patterns on KNOB 2, what it takes on KNOB 3 (their hits with my notes, my hits with their notes, or turns; the bottom line says which), live on KNOB 4, write on ALGO. A button is pressed by a turn to the right |
| ROUTE page | once the song has an fx bus: the track's output, and a send to each bus |
| CUE page | while a cue output is on (the studio's cue panel picks it): KNOB 1 cue level, KNOB 2 cue / mix, KNOB 3 this track in or out of the cue, KNOB 4 to the right clears every cue. The FM-1 can be that output: it shows on the computer as a sound card, so pick it in the cue panel (`device`, `find devices`) and the cue plays in its headphones, as sent, whatever MASTER says. A real FM-1 only, not the emulator |
| SAMPLE page | on a sampler or granular track, after SOUND: ALGO steps through the bundled samples (or textures), PRESET jumps a kit at a time |
| ADD TRACK page | ALGO picks an fx bus or an instrument (a sampler and a granular track come with the first sample of their list), a turn of PRESET to the right adds it and goes to it. A bus is a track on the panel like any other (its fader, filter and fx pages) |
| MASTER | the track's volume; with SEL, the studio's output volume. It takes hold once it passes the value, so nothing jumps |
| SEL + SELECT / ALGO / PRESET | pan, pattern, the instrument's presets. SEL + another encoder: fine |
| PLAY, REC | play / stop (with SEL: cue the track, heard in the cue output alone; its name on the screen starts `(c)`), record |
| EDIT | jump to the generators: DICE, again EUCLID, again CHANCE, again WEAVE (not on a bus). SEL + EDIT, held: fill |
| ENV | jump to FILTER, again FILTER ENV (the envelope), again EQ. SEL + ENV: mute scene 1 (again: back) |
| GLO | the SCALE page (the studio's scale on / off on KNOB 1, root on KNOB 2, mode on KNOB 3, fits song on KNOB 4); GLO again, or FX, closes it. With the scale on, the white keys play its degrees in order, the root on middle C's key, the keys that play the root lit dim, and the black keys are silent; the screen names the scale. SEL + GLO: mute scene 2. Scenes are stored in the studio |
| LFO | the MOD page of the knob turned last (LFO again, or FX, leaves it): ALGO the shape, with off as the stop before the first shape, PRESET amount, K1 length (rate when free), K2 phase, K3 timing (free or synced, `TRG`: every note restarts it), K4 polarity; SEL: fine. On a knob with an automation lane: ALGO the lane on / off, PRESET to the left removes it. SEL + LFO: the grid, every track's steps (below) |
| HOME | back to the SOUND page (SEL + HOME: undo) |
| SAVE | saves the song, as the studio's save button does: the next version of the open song, or a new song with a name made for it, which the screen shows (SEL + SAVE: redo) |
| ARP | the ARP page: chord on KNOB 1, arp on / off, rate, range on KNOB 2 to 4, direction and voicing on ALGO and PRESET (strum is on the CHORD page). It plays chord mode, so pick a chord first. ARP again: the CHORD page (chord mode on / off on KNOB 1, which remembers the chord, then type, voicing, strum; the keys play chords while it is on, and the screen names the chord). ARP again: the song's chords, a progression the melodic tracks follow. KNOB 1 picks a chord (past the last: `ADD >`), KNOB 2 its root, KNOB 3 its kind, KNOB 4 its beats (under one: `< REMOVE`), ALGO switches the chords on, PRESETS says what this track does (moves with them, chord notes, root, off). The white keys are the key's own chords: hold one to play it over the progression, or with REC lit write it there. ARP again, or FX, closes it. SEL + ARP: mute the track. SEL + SEQ: solo it |
| OCT-, OCT+ | the keys' octave; in steps mode, which sixteen steps. SEL + one: the tempo down / up a bpm |

A knob's name starts with `^` while an lfo is on it (`~` on firmware 0.5 and
older) and `*` while an automation lane is. Its bar moves with the lfo or the
lane, and the number stays what the knob is set to; while you turn it, the bar
is the setting too. VOLUME's bar does the same, and on the LFO page the bar
under MOD is the knob being moved. With REC on and the transport playing, turning a knob
records its lane.

SAVE held, then LOAD SONG, lists the account's songs, the last saved first and
the open one in cyan. A white key (or any knob) picks one and shows its whole
name, and the same key again loads it. OCT- and OCT+ page a long list, any page
button leaves. Over changes that are not saved it asks first: save and load,
just load, or cancel.

SAVE held, then GENRE SONG, has the studio's compose panel write a song: a
white key (or SELECT) picks a family, a white key (or any other knob) a genre,
and the same key again builds it. OCT- and OCT+ page a long family, a black key
picks one at random, any page button leaves. It takes a few minutes and a
compose turn of the account's, with the keys free meanwhile and the time on the
bottom line. When it says READY, hold SAVE to audition it, keep it or discard
it: until it is kept, the song is the one that was there. MY PROMPTS, under
GENRE SONG, has the prompts saved in the compose panel: a key picks one, and
the same key again asks for it. A saved prompt adds to the open song: the tracks
there stay.

The screen shows the track in its colour, its engine, pattern and tempo, then
MASTER and the seven encoders under the names printed on them, each with what
it does now and its value.

**The grid** (SEL + LFO, firmware 0.6) is a screen of every track's steps: a
row a track, a bar a note, as high as it is loud, each row with its own
playhead. Eight rows around the keys' track, each the sixteen being heard (in
steps mode, the keys' track is the sixteen on the keys). The keys and knobs go
on as they were. SEL + LFO again, or any page's button, brings the knobs back.

From firmware 0.5 a colour is the button a thing belongs to, on its page, its
knobs, its menu and its tag on the second line:

| colour | what |
| --- | --- |
| cyan | the sound (HOME), and the keys |
| orange | the filter and eq (ENV) |
| seqbaby's pink | the generators (EDIT), and steps (SEQ) |
| green | the effects (FX) |
| purple | arp, chords and scale (ARP) |
| blue | lfos and lanes (LFO) |
| yellow | levels, routing and the mixer (GLO) |
| red | recording, throws, and a new song over one that is not saved |

A knob where more is more (a drive, a level) has a bar that goes from dim to
red, and its number warms near the top.

The page's name has its own line over the knobs (over KNOB 1 to 4 on 0.5 and
0.6). From 0.6 all the text is
bigger, and the steps are on the key lights instead of a picture under the
knobs. Older firmware keeps the picture, and 0.4 and before show the same
things in white and amber.

The lights have three levels: lit is where you are or what is on, half is
something is there, dim can be pressed. Where they are notes, the level is the
velocity: dim is soft (under 40%), half is the middle, lit is loud (70% and
up).

- In steps mode the white keys are the steps, and the playhead runs along them.
  Step 1 is always lit, so the start of the pattern is easy to find. Hold a
  step to see how long its note is. With more than sixteen steps the top line
  says which sixteen is playing (`PLAY 3/4`).
- In keys mode the same steps and playhead show while the song plays, and the
  keys still play notes. They follow the sixteen being played. Stopped, the Cs
  are dim (with the scale on, its root).

MASTER is sent as CC 27.

Without the studio the panel is a plain MIDI controller (fm1-ctrl's map: notes
53..79 with poly pressure, encoders CC 20..26 relative, buttons CC 40..53), and
the TRS jack's input is passed to USB.

## The mapping

![what each control does in the studio, drawn on the emulator's panel](mapping.png)

White: the control alone. Blue: with SEL held. The picture is the emulator
with its `Mapping` switch on (`emu-help.html`); the emulator's page has the
same map as tables, and how to connect it.

## Use it

**Alpha.** The USB path is on (`REAL_DEVICE` in `public/js/fm1.js`); an
emulator already open is taken first (see "The emulator" below).

1. Flash the firmware (below).
2. Plug the FM-1 in over USB, or connect it over Bluetooth (below), and open
   the studio in Chrome or Edge.
3. Press `fm-1` on the studio's note row and allow MIDI with SysEx. It
   reconnects by itself after that.

### Bluetooth

The panel shows `BLUETOOTH READY` and appears as a Bluetooth MIDI device
called `FM-1` and four characters. On a Mac, connect it in Audio MIDI Setup
(Window, Show MIDI Studio, the Bluetooth button); Chrome then sees it as it
does a cable. On an iPhone or iPad use the seqbaby app, not the browser: its
`fm-1` button opens the system's Bluetooth MIDI list. Other systems need Bluetooth MIDI support of their own, and have
not been tried. With the cable in too, the cable is used.

- There is no pairing: any computer nearby can connect to it.
- The screen is a little slower than over the cable.
- The cue in the FM-1's headphones needs the cable.

## Build

```sh
./setup.sh      # fm1-base at the pinned commit, into ./platform
./test.sh       # the host simulator's tests: no hardware, no JieLi toolchain
```

The device build needs JieLi's Linux x86-64 toolchain:

```sh
(cd platform && tools/setup_toolchain.sh --only jieli,ac79-sdk)
python3 platform/tools/build.py app          # app/build/seqbaby.fwsc
```

The `fm-1 firmware` GitHub Action does the same on a push that touches this
directory and keeps the package as an artifact.

## Release

Raise `SQ_FW_MINOR` (or `MAJOR`) in `app/proto.h`, and the version the tests
expect. When that reaches `main`, the `fm-1 release` action releases it. It can
also be run by hand, on `main`: Actions, `fm-1 release`, Run workflow.

It runs the tests, builds the package with that version, and publishes it as
the release `fm1-vX.Y` with its SHA-256 and the firmware's commits since the
last one. A firmware change that keeps a version already released is not
released, and the run warns of it. Every firmware push, on any branch, tries the
release build.

## Flash

Read this first: an FM-1 has no safe recovery of its own. A write that is
interrupted can leave it unable to start, and bringing it back then needs the
chip's USB download mode (a dongle).

- Take a full backup with [m-flasher](https://github.com/jvitkauskas/m-flasher)
  before the first custom install.
- Charge the battery and use a good cable.
- Custom firmware expects stock V15 as the starting point.

Install `seqbaby-X.Y.fwsc` from the [latest release](https://github.com/mjoslyn/seqbaby/releases/latest)
(or your own `app/build/seqbaby.fwsc`) with fm1-base's installer
(`python3 platform/tools/fm1_install.py`, or its web installer page). The same
tools put stock firmware back.

## The wire

`app/proto.h` is the protocol and `public/js/fm1Proto.js` its other end;
`test/fm1Proto.test.js` holds the two together.

## The emulator

`./emu.sh` builds the same `app.c` as a browser emulator (fm1-base's
`build.py --web`, which needs Zig: `platform/tools/setup_toolchain.sh`, or `ZIG`
pointing at one) and publishes it into the site at
`public/fm1/`, so it is served at `/fm1/index.html`. Run it after changing
`app/` and commit the result: deploys do not build it.

Right-click `fm-1` in the studio: it opens the emulator in a window of
its own (a plain click takes one already open). Press `Switch on` there and the two connect. The two pages talk over a BroadcastChannel (fm1-base's
`port` part), so they must be on the same site and in the same browser; no
MIDI permission is asked. With `REAL_DEVICE` on, a real FM-1 on USB wins when
both are there, and the emulator then mirrors it: the same screen, lights
and knob names (switch `Mapping` on), with its own controls working too. A
second emulator window mirrors the first in the same way.
