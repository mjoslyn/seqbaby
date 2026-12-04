# seqbaby on an M-VAVE FM-1

Custom firmware that turns the FM-1 pocket synth into seqbaby's controller,
over USB. The firmware is a thin panel: every key, button and encoder is sent
as its own MIDI event, and the studio sends back what the 41 LEDs and the
240x240 screen show. What a control means is decided in the studio
(`public/js/fm1.js`), so a new mode needs no new firmware.

Built on [fm1-base](https://github.com/charlesvestal/fm1-base) (MPL-2.0),
after [fm1-ctrl](https://github.com/johnskiller/fm1-ctrl). The files in `app/`
are MPL-2.0.

**Status: runs in fm1-base's host simulator; not yet run on an FM-1.**

## What it does

| control | in the studio |
| --- | --- |
| 27 keys | notes on the keyboard's track, with velocity; recorded when record is armed |
| SEQ | steps mode: the 16 white keys are 16 steps of the track, the black keys pick a track |
| SEL (held) | shift: white keys pick pattern 1..16, black keys a track |
| SELECT | the pager: two clicks a page, stopping at the first and the last. The screen's first cell says which page. On the ARP, CHORD or SCALE page a turn closes it |
| the other 6 encoders | a page of knobs. SOUND: ALGO switches the track's instrument (it loads when the turning stops; a sampler or granular track comes with the first sample of its list; one undo step), PRESETS steps through the tracks (two detents a track; the instrument's own presets, voices, tones, kicks, are SEL + PRESETS), and the engine's four sliders are on KNOB 1 to 4. ALGO is the instrument, and PRESETS the track, on the instrument's own pages too, wherever a page leaves them free. The track's volume is MASTER, and the cutoff and resonance are always on the FILTER page |
| FX | the effects: the first stage on the track, again the next of its pages or the next stage, then ADD FX (SEL + FX: straight to ADD FX). SELECT turns through every page in this order: SOUND, the instrument's own panel, a page per row of it, with dropdowns and switches turned a choice a click; then FILTER (cutoff, resonance, type), FILTER ENV and the eq (EQ the five gains, EQ FREQ, EQ Q); then the fx stages on the track, each stage's knobs six a page (KNOB 1 to 4 first, then the top row) and its dropdowns and switches on a page after them (a vocoder's carrier and the track it comes from, a prism's characters), then ADD FX |
| ADD FX page | ALGO picks a stage, a turn of PRESET to the right puts it on the track |
| DICE, EUCLID, CHANCE pages | after ADD FX. DICE: density on KNOB 1, a turn of KNOB 2 to the right rolls. EUCLID: pulses, steps, rotate, live on KNOB 1 to 4, gate on ALGO, then accent and write on EUCLID b. CHANCE: note value, variation, legato, rest, then live and the two rolls; CHANCE b: range, window, how long each throw is held, write. A button is pressed by a turn to the right |
| ROUTE page | once the song has an fx bus: the track's output, and a send to each bus |
| CUE page | while a cue output is on (the studio's cue panel picks it): KNOB 1 cue level, KNOB 2 cue / mix, KNOB 3 this track in or out of the cue, KNOB 4 to the right clears every cue. The FM-1 can be that output: it shows on the computer as a sound card, so pick it in the cue panel (`device`, `find devices`) and the cue plays in its headphones, as sent, whatever MASTER says. A real FM-1 only, not the emulator |
| SAMPLE page | on a sampler or granular track, after SOUND: ALGO steps through the bundled samples (or textures), PRESET jumps a kit at a time |
| ADD TRACK page | ALGO picks an fx bus or an instrument (a sampler and a granular track come with the first sample of their list), a turn of PRESET to the right adds it and goes to it. A bus is a track on the panel like any other (its fader, filter and fx pages) |
| MASTER | the track's volume; with SEL, the studio's output volume. It takes hold once it passes the value, so nothing jumps |
| SEL + SELECT / ALGO / PRESET | pan, pattern, the instrument's presets. SEL + another encoder: fine |
| PLAY, REC | play / stop (with SEL: cue the track, heard in the cue output alone; its name on the screen starts `(c)`), record |
| EDIT | jump to the generators: DICE, again EUCLID, again CHANCE (not on a bus). SEL + EDIT, held: fill |
| ENV | jump to FILTER ENV (the envelope), again FILTER, again EQ. SEL + ENV: mute scene 1 (again: back) |
| GLO | the SCALE page (the studio's scale on / off on KNOB 1, root on KNOB 2, mode on KNOB 3, fits song on KNOB 4); GLO again, or FX, closes it. With the scale on, the white keys play its degrees in order, the root on middle C's key, the keys that play the root lit dim, and the black keys are silent; the screen names the scale. SEL + GLO: mute scene 2. Scenes are stored in the studio |
| LFO | the MOD page of the knob turned last (LFO again, or FX, leaves it): ALGO the shape, with off as the stop before the first shape, PRESET amount, K1 length (rate when free), K2 phase, K3 sync, K4 polarity; SEL: fine. On a knob with an automation lane: ALGO the lane on / off, PRESET to the left removes it |
| HOME | back to the SOUND page (SEL + HOME: undo) |
| SAVE | saves the song, as the studio's save button does: the next version of the open song, or its name box when there is none yet (SEL + SAVE: redo) |
| ARP | the ARP page: chord on KNOB 1, arp on / off, rate, range on KNOB 2 to 4, direction and voicing on ALGO and PRESET (strum is on the CHORD page). It plays chord mode, so pick a chord first. ARP again: the CHORD page (chord mode on / off on KNOB 1, which remembers the chord, then type, voicing, strum; the keys play chords while it is on, and the screen names the chord). ARP again, or FX, closes it. SEL + ARP: mute the track. SEL + SEQ: solo it |
| OCT-, OCT+ | the keys' octave; in steps mode, which sixteen steps. SEL + one: the tempo down / up a bpm |

A knob's name starts with `~` while an lfo is on it and `*` while an
automation lane is. With REC on and the transport playing, turning a knob
records its lane.

The screen shows the track, its engine, pattern and tempo, the page and its six knobs with their
names and values, and the track's steps with the playhead. MASTER is sent
as CC 27.

Without the studio the panel is a plain MIDI controller (fm1-ctrl's map: notes
53..79, encoders CC 20..26 relative, buttons CC 40..53).

## The mapping

![what each control does in the studio, drawn on the emulator's panel](mapping.png)

White: the control alone. Blue: with SEL held. The picture is the emulator
with its `Mapping` switch on (`emu-help.html`); the emulator's page has the
same map as tables, and how to connect it.

## Use it

**Alpha: the studio's `fm-1 alpha` button only connects to the emulator for
now** (see "The emulator" below; `REAL_DEVICE` in `public/js/fm1.js`). The
steps here are for when the USB path is switched on.

1. Flash the firmware (below).
2. Plug the FM-1 in over USB and open the studio in Chrome or Edge.
3. Press `fm-1` on the studio's note row and allow MIDI with SysEx. It
   reconnects by itself after that.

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

## Flash

Read this first: an FM-1 has no safe recovery of its own. A write that is
interrupted can leave it unable to start, and bringing it back then needs the
chip's USB download mode (a dongle).

- Take a full backup with [m-flasher](https://github.com/jvitkauskas/m-flasher)
  before the first custom install.
- Charge the battery and use a good cable.
- Custom firmware expects stock V15 as the starting point.

Install `app/build/seqbaby.fwsc` with fm1-base's installer
(`python3 platform/tools/fm1_install.py`, or its web installer page). The same
tools put stock firmware back.

## The wire

`app/proto.h` is the protocol and `public/js/fm1Proto.js` its other end;
`test/fm1Proto.test.js` holds the two together.

## The emulator

`./emu.sh` builds the same `app.c` as a browser emulator (fm1-base's
`build.py --web`, which needs Emscripten) and publishes it into the site at
`public/fm1/`, so it is served at `/fm1/index.html`. Run it after changing
`app/` and commit the result: deploys do not build it.

Press `fm-1 alpha` in the studio: it opens the emulator in a window of its
own (or takes one already open). Press `Switch on` there and the two connect. The two pages talk over a BroadcastChannel (fm1-base's
`port` part), so they must be on the same site and in the same browser; no
MIDI permission is asked. With `REAL_DEVICE` on, a real FM-1 on USB wins when
both are there, and the emulator then mirrors it: the same screen, lights
and knob names (switch `Mapping` on), with its own controls working too. A
second emulator window mirrors the first in the same way.
