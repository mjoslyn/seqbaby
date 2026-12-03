/* SPDX-License-Identifier: MPL-2.0
 * The wire between seqbaby (public/js/fm1Proto.js) and this firmware. The two
 * files must agree; test/fm1Proto.test.js reads the numbers out of this one.
 *
 * FM-1 -> seqbaby: plain MIDI, channel 1 (fm1-ctrl's map, so that firmware
 * drives seqbaby too, one way):
 *   keys      note SQ_KEY_NOTE0 + k (k 0..26, F3..G5), velocity from the key
 *   encoders  CC SQ_ENC_CC0 + e, relative: 64 + detents (split at +-63)
 *   buttons   CC SQ_BTN_CC0 + b, 127 down / 0 up
 *   MASTER    CC SQ_MASTER_CC, 0..127
 *
 * seqbaby -> FM-1: SysEx, F0 7D 53 51 <cmd> <body> F7 (7D: the non-commercial
 * id; 53 51: "SQ"). Every body byte is 7-bit.
 *   HELLO  (none)               a heartbeat, once a second; answered with HELLO_ACK
 *   LEDS   13 bytes             lit buttons (3), lit keys (4), dim buttons (2), dim keys (4);
 *                               7 bits a byte, low bits first. Lit button bit 14 is PLAY's green LED
 *   TEXT   slot, colour, text   a line of the screen (ASCII, SQ_TEXT_MAX at most; none clears it)
 *   KNOBS  7 bytes              the bar under each encoder, 0..100; SQ_KNOB_NONE: no knob there
 *   STEPS  count, head, page, count x state   the step picture: count 0..64, head the playing
 *                               step (SQ_NONE: none), page the first of the 16 steps on the keys
 *                               (SQ_NONE: not shown), state SQ_STEP_*
 *   PATCH  SQ_PATCH_BYTES       the voice in the FM-1 (dsp/hexop.c): a hexop's panel. Algorithm
 *                               (0..31), lfo wave, lfo key sync, fixed-ratio bits, then every
 *                               number as 14 bits across its range, low 7 first (fm1Proto.js's
 *                               PATCH_GLOBALS, then PATCH_OPS for each of the six operators)
 * and plain MIDI, any channel: a note on / off plays the voice; CC 123 lets every note go.
 * FM-1 -> seqbaby, SysEx:
 *   HELLO_ACK  proto, major, minor, cpu, xruns, voices   what this firmware speaks, and how the
 *                               voice is doing: the audio load in percent, late blocks since
 *                               power-on (127 at most), voices sounding
 */
#pragma once

#define SQ_PROTO      1u
#define SQ_FW_MAJOR   0u
#define SQ_FW_MINOR   2u

#define SQ_ID0        0x7Du
#define SQ_ID1        0x53u
#define SQ_ID2        0x51u

#define SQ_CMD_HELLO      0x00u
#define SQ_CMD_HELLO_ACK  0x01u
#define SQ_CMD_LEDS       0x02u
#define SQ_CMD_TEXT       0x03u
#define SQ_CMD_KNOBS      0x04u
#define SQ_CMD_STEPS      0x05u
#define SQ_CMD_PATCH      0x06u

#define SQ_LEDS_BYTES 13u
#define SQ_PATCH_BYTES 124u
#define SQ_ALL_OFF_CC  123u

#define SQ_KEY_NOTE0  53u
#define SQ_ENC_CC0    20u
#define SQ_BTN_CC0    40u
#define SQ_MASTER_CC  27u

/* the screen's lines */
#define SQ_SLOT_TITLE   0u      /* top left, big: the track */
#define SQ_SLOT_INFO    1u      /* top right: pattern and tempo */
#define SQ_SLOT_MODE    2u      /* second line, left: what the keys do */
#define SQ_SLOT_STATE   3u      /* second line, right: playing, recording */
#define SQ_SLOT_NAME0   4u      /* 4..10: the seven encoders' names */
#define SQ_SLOT_VALUE0  11u     /* 11..17: their values */
#define SQ_SLOT_FOOT    18u     /* the bottom line: a message */
#define SQ_SLOT_ENGINE  19u     /* top, small, after the track: its engine */
#define SQ_NSLOT        20u
#define SQ_TEXT_MAX     20u

/* a line's colour */
#define SQ_COL_DIM    0u
#define SQ_COL_GRAY   1u
#define SQ_COL_AMB    2u
#define SQ_COL_HI     3u
#define SQ_COL_WHITE  4u
#define SQ_NCOL       5u

#define SQ_KNOB_NONE  127u
#define SQ_NONE       127u
#define SQ_STEPS_MAX  64u
#define SQ_STEP_OFF     0u
#define SQ_STEP_ON      1u
#define SQ_STEP_ACCENT  2u
#define SQ_STEP_TIE     3u

/* no HELLO for this long: seqbaby has gone, the panel shows itself again */
#define SQ_HOST_TIMEOUT_MS 3000u
