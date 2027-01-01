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
 *   pressure  poly aftertouch on the key's note, while it is held (how much harder than it rests)
 * The TRS jack's MIDI goes on to the computer: as it is with no seqbaby there, else as MIDI_IN frames,
 * so a keyboard in the jack is never taken for the panel's own keys.
 *
 * seqbaby -> FM-1: SysEx, F0 7D 53 51 <cmd> <body> F7 (7D: the non-commercial
 * id; 53 51: "SQ"). Every body byte is 7-bit.
 *   HELLO  (none)               a heartbeat, once a second; answered with HELLO_ACK
 *   LEDS   13 bytes             lit buttons (3), lit keys (4), dim buttons (2), dim keys (4);
 *                               7 bits a byte, low bits first. Lit button bit 14 is PLAY's green LED.
 *                               Then, from 0.2, 6 more: buttons (2) and keys (4) at a level between dim and lit
 *   TEXT   slot, colour, text   a line of the screen (ASCII, SQ_TEXT_MAX at most; none clears it)
 *   KNOBS  7 bytes              the bar under each encoder, 0..100; SQ_KNOB_NONE: no knob there.
 *                               An eighth, from 0.2: MASTER's. Then, from 0.5, 2 bytes: a bit a knob, in the
 *                               same order, for the ones where more is more: drawn as a gradient, dim to red
 *   STEPS  count, head, page, count x state   the step picture (up to 0.5): count 0..64, head the playing
 *                               step (SQ_NONE: none), page the first of the 16 steps on the keys
 *                               (SQ_NONE: not shown), state SQ_STEP_*.
 *                               Then, from 0.2, count x mark: SQ_MARK_* bits, and the velocity 0..7 above them
 *   COLOUR r, g, b (0..127)     the track's colour, for its name and its steps (0.2)
 *   LIST   kind, cursor, count, then count x (colour, length, text)   over the knobs and the steps (0.2):
 *                               SQ_LIST_NONE takes it away, SQ_LIST_KEYS numbers the lines 1..16 for the
 *                               white keys, SQ_LIST_BUTTONS names the fourteen buttons where they are on
 *                               the panel (two more items: lines of text). cursor SQ_NONE: none
 *   GRID   count, cursor        every track's steps, over the knobs (0.6): count rows 0..8 (0: away), cursor the
 *                               keys' track (SQ_NONE: none)
 *   GRID_ROW   row, r, g, b, colour, 16 x cell, text   a row: its colour, its name (in SQ_COL_*) and its sixteen
 *                               steps, SQ_CELL_* and the velocity 0..7 above it
 *   GRID_HEADS count x head     each row's playing step 0..15 (SQ_NONE: none in sight)
 *   LIST_MORE  first, count, then count x (colour, length, text)   the lines of a list from `first` on (0.3),
 *                               for a link that takes no long frames
 * FM-1 -> seqbaby, SysEx:
 *   HELLO_ACK  proto, major, minor   what this firmware speaks. Then, from 0.3, the link: SQ_LINK_USB or _BLE
 *   MIDI_IN    status - 128, data 1, data 2   a message from the TRS jack (0.2)
 *
 *   ACK        count            over Bluetooth only (0.3): that many more frames were read
 *
 * Over Bluetooth (0.3) the radio's queue holds 64 USB-MIDI packets, three bytes each, and drops what does not
 * fit. So seqbaby keeps at most SQ_BLE_WINDOW packets of frames unanswered, and sends again what no ACK came
 * for. USB wins: with seqbaby on the cable, frames over Bluetooth are not read.
 *
 * 0.4 speaks as 0.3 does. 0.3 mislabelled its keys, encoders and buttons for the radio, which sent none of them.
 *
 * 0.5 has more colours (SQ_COL_SOFT and up; an older one shows those gray, so the studio sends it the first five) and
 * the page's name as a line of its own (SQ_SLOT_PAGE).
 *
 * 0.6 has bigger text and no step picture: the key lights are the steps, so it passes STEPS over and the studio sends
 * it none. Every track's steps are a screen of their own, GRID.
 *
 * 0.7 has the page's name over all eight knobs, not between the two rows.
 *
 * What 0.2, 0.3 and 0.5 added is added at the end of a frame or as a new command, both of which an older one passes over, so
 * the protocol number is the same and the studio drives any of them.
 */
#pragma once

#define SQ_PROTO      1u
#define SQ_FW_MAJOR   0u
#define SQ_FW_MINOR   7u

#define SQ_ID0        0x7Du
#define SQ_ID1        0x53u
#define SQ_ID2        0x51u

#define SQ_CMD_HELLO      0x00u
#define SQ_CMD_HELLO_ACK  0x01u
#define SQ_CMD_LEDS       0x02u
#define SQ_CMD_TEXT       0x03u
#define SQ_CMD_KNOBS      0x04u
#define SQ_CMD_STEPS      0x05u
#define SQ_CMD_COLOUR     0x06u
#define SQ_CMD_LIST       0x07u
#define SQ_CMD_MIDI_IN    0x08u
#define SQ_CMD_LIST_MORE  0x09u
#define SQ_CMD_ACK        0x0Au
#define SQ_CMD_GRID       0x0Bu
#define SQ_CMD_GRID_ROW   0x0Cu
#define SQ_CMD_GRID_HEADS 0x0Du

#define SQ_LINK_USB   0u
#define SQ_LINK_BLE   1u
#define SQ_BLE_WINDOW 48u

#define SQ_LEDS_BYTES 13u
#define SQ_LEDS_MID_BYTES 6u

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
#define SQ_SLOT_NAME7   20u     /* MASTER's name and value */
#define SQ_SLOT_VALUE7  21u
#define SQ_SLOT_PAGE    22u     /* the page of knobs, over them all (0.5); its colour is the page's */
#define SQ_NSLOT        23u
#define SQ_TEXT_MAX     20u

/* a line's colour */
#define SQ_COL_DIM    0u
#define SQ_COL_GRAY   1u
#define SQ_COL_AMB    2u
#define SQ_COL_HI     3u
#define SQ_COL_WHITE  4u
/* from 0.5. SQ_SLOT_MODE and SQ_SLOT_STATE in one of these are a tag: black on the colour */
#define SQ_COL_SOFT   5u
#define SQ_COL_RED    6u
#define SQ_COL_ORANGE 7u
#define SQ_COL_YELLOW 8u
#define SQ_COL_GREEN  9u
#define SQ_COL_CYAN   10u
#define SQ_COL_BLUE   11u
#define SQ_COL_PURPLE 12u
#define SQ_COL_PINK   13u
#define SQ_COL_TRACK  14u     /* the track's own (SQ_CMD_COLOUR) */
#define SQ_NCOL       15u

#define SQ_KNOB_NONE  127u
#define SQ_NONE       127u
#define SQ_STEPS_MAX  64u
#define SQ_STEP_OFF     0u
#define SQ_STEP_ON      1u
#define SQ_STEP_ACCENT  2u
#define SQ_STEP_TIE     3u
#define SQ_MARK_TRIG    1u      /* a chance or a condition */
#define SQ_MARK_LOCK    2u      /* an automation value of its own */
#define SQ_MARK_RATCH   4u      /* a ratchet, a chord's strum */
#define SQ_MARK_VEL     8u      /* x 0..7: the velocity */

#define SQ_GRID_MAX     8u
#define SQ_CELL_OFF     0u
#define SQ_CELL_END     1u      /* past the pattern's last step */
#define SQ_CELL_TIE     2u
#define SQ_CELL_ON      3u
#define SQ_CELL_VEL     4u      /* x 0..7: the velocity */

#define SQ_LIST_NONE    0u
#define SQ_LIST_KEYS    1u
#define SQ_LIST_BUTTONS 2u
#define SQ_LIST_MAX     16u
#define SQ_LIST_TEXT    14u

/* no HELLO for this long: seqbaby has gone, the panel shows itself again */
#define SQ_HOST_TIMEOUT_MS 3000u
