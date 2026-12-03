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
| 7 encoders | a page of knobs. SOUND: vol, cutoff, reson and the engine's four sliders |
| FX | the next knob page (SEL + FX: the one before): the instrument's own panel, a page per row of it, with dropdowns and switches turned a choice a click; then one page per fx stage on the track (its knobs on KNOB 1 to 4 first, then the top row), then ADD FX |
| ADD FX page | SELECT picks a stage, a turn of ALGO to the right puts it on the track |
| SEL + SELECT / ALGO / PRESET | track, pattern, tempo. SEL + another encoder: fine |
| PLAY, REC | play / stop, record |
| EDIT (held) | fill |
| ENV, GLO | mute scenes 1 and 2 (SEL + one: store) |
| LFO | the MOD page of the knob turned last (LFO again, or FX, leaves it): SELECT lfo on / off, ALGO shape, PRESET amount, K1 length (rate when free), K2 phase, K3 sync, K4 polarity; SEL: fine. On a knob with an automation lane: SELECT the lane on / off, ALGO to the left removes it |
| HOME, SAVE | the track before / after (SEL: undo / redo) |
| ARP | mute the track (SEL: solo) |
| OCT-, OCT+ | the keys' octave; in steps mode, which sixteen steps |

A knob's name starts with `~` while an lfo is on it and `*` while an
automation lane is. With REC on and the transport playing, turning a knob
records its lane.

The screen shows the track, its engine, pattern and tempo, the seven knobs with their
names and values, and the track's steps with the playhead. MASTER is sent
(CC 27) and is the level of the FM-1's own voice.

Without the studio the panel is a plain MIDI controller (fm1-ctrl's map: notes
53..79, encoders CC 20..26 relative, buttons CC 40..53).

## The voice in the FM-1 (prototype)

The firmware carries one of the studio's instruments: the hexop, six-operator
FM, ported to C (`app/dsp/hexop.c`, from `public/js/hexop.js`). Eight voices,
mono, to the jack and the speaker.

- **Alone**, the keys play it, PRESETS picks one of the studio's eight hexop
  voices, MASTER is its level, and the screen shows `CPU n%  VOICES n  LATE n`:
  the audio load, voices sounding, and blocks that came late since power-on.
- **With the studio**, SEL + REC (or `window.seqbaby.fm1.voice(true)`) hands
  the keyboard's track to it: every note that track plays (the sequencer, the
  computer keys, the piano roll, the FM-1's own keys) is sent as MIDI and the
  studio's voice for it is silent. A hexop track's panel is sent as a patch and
  again whenever it changes; any other track plays on the patch the FM-1 has.
  The load comes back once a second (`fm1.state().load`).
- It is the same sound: `./test.sh` plays a note of every preset in the host
  simulator and in the studio's own processor, and the waveforms must agree
  (`voice-check.mjs`, correlation over 0.999).
- `app/dsp/hexop_tables.h` (the 32 algorithms, the presets) is generated from
  the studio's tables by `node gen-hexop.mjs`; `npm test` fails while it is
  stale.

Not there: glide, the track's filter, fx rack, LFOs and lanes (those are the
studio's graph), and sample-accurate timing (notes leave the studio on a
timer, a few ms loose). **What it costs on the chip is not known yet**: the
simulator and the emulator do not measure the device's CPU (they report 0), so
the voice budget is whatever a real FM-1's screen says. On a desktop core eight
voices take about 1% of real time.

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
`test/fm1Proto.test.js` holds the two together. Besides the panel's frames:
`PATCH` (a hexop's panel, 124 bytes), plain note on / off into the FM-1 for
its voice, CC 123 for all notes off, and `HELLO_ACK` carrying the voice's load.

## The emulator

`./emu.sh` builds the same `app.c` as a browser emulator (fm1-base's
`build.py --web`, which needs Emscripten) and publishes it into the site at
`public/fm1/`, so it is served at `/fm1/index.html`. Run it after changing
`app/` and commit the result: deploys do not build it.

Press `fm-1 alpha` in the studio: it opens the emulator in a window of its
own (or takes one already open). Press `Switch on` there and the two connect. The two pages talk over a BroadcastChannel (fm1-base's
`port` part), so they must be on the same site and in the same browser; no
MIDI permission is asked. With `REAL_DEVICE` on, a real FM-1 on USB wins when
both are there.
