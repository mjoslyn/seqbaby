// The wire between the studio and seqbaby's firmware on an M-VAVE FM-1
// (firmware/fm1/app/proto.h, which this file must agree with:
// test/fm1Proto.test.js reads the numbers out of the header).
//
// No imports, for chanceGen.js's reasons: frames out and messages in are pure
// functions over bytes, so `node --test` runs them.
//
// FM-1 -> studio: plain MIDI (notes, CCs), fm1-ctrl's map. Studio -> FM-1:
// SysEx, F0 7D 53 51 <cmd> <body> F7, every body byte 7-bit.

export const PROTO = 1;
export const SYSEX_ID = [0x7D, 0x53, 0x51];          // non-commercial, "SQ"

/** The grid of every track's steps: its rows at most, and a cell (the velocity 0..7 in it x VEL). */
export const GRID_MAX = 8;
export const CELL = { OFF: 0, END: 1, TIE: 2, ON: 3, VEL: 4 };
export const CMD = { HELLO: 0x00, HELLO_ACK: 0x01, LEDS: 0x02, TEXT: 0x03, KNOBS: 0x04, STEPS: 0x05, COLOUR: 0x06, LIST: 0x07, MIDI_IN: 0x08, LIST_MORE: 0x09, ACK: 0x0A, GRID: 0x0B, GRID_ROW: 0x0C, GRID_HEADS: 0x0D };

/** What the panel is on, as its hello says (firmware 0.3 on). */
export const LINK = { USB: 0, BLE: 1 };
/** Over Bluetooth, the USB-MIDI packets (three bytes each) of frames that may be unanswered at once. */
export const BLE_WINDOW = 48;

export const NKEYS = 27;                             // F3 .. G5
export const KEY_NOTE0 = 53;
export const ENC_CC0 = 20;
export const BTN_CC0 = 40;
export const MASTER_CC = 27;

/** The fourteen buttons, in the firmware's order (bit and CC offset). */
export const BUTTONS = ["FX", "SEL", "ENV", "LFO", "EDIT", "GLO", "HOME", "SAVE", "ARP", "SEQ", "PLAY", "REC", "OCT-", "OCT+"];
export const B = Object.fromEntries(BUTTONS.map((n, i) => [n, i]));
export const LED_PLAY_GREEN = 14;                    // a lit-button bit past the fourteen
/** The seven encoders, in the firmware's order. */
export const ENCODERS = ["SELECT", "ALGO", "PRESET", "K1", "K2", "K3", "K4"];

/** Key k by colour, left to right: the 16 white keys and the 11 black ones. */
export const WHITE_KEYS = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 24, 26];
export const BLACK_KEYS = [1, 3, 5, 8, 10, 13, 15, 17, 20, 22, 25];

export const SLOT = { TITLE: 0, INFO: 1, MODE: 2, STATE: 3, NAME0: 4, VALUE0: 11, FOOT: 18, ENGINE: 19, NAME7: 20, VALUE7: 21, PAGE: 22 };
export const NSLOT = 23;
export const TEXT_MAX = 20;
/** A line's colour. SOFT and up, and the PAGE slot, are firmware 0.5's (`hasColours`): an older one shows them gray. */
export const COL = { DIM: 0, GRAY: 1, AMB: 2, HI: 3, WHITE: 4,
  SOFT: 5, RED: 6, ORANGE: 7, YELLOW: 8, GREEN: 9, CYAN: 10, BLUE: 11, PURPLE: 12, PINK: 13, TRACK: 14 };
export const NCOL = 15;

export const KNOB_NONE = 127;
export const NONE = 127;
export const STEPS_MAX = 64;
export const STEP = { OFF: 0, ON: 1, ACCENT: 2, TIE: 3 };
/** What is drawn on a step: bits, and the velocity 0..7 above them. */
export const MARK = { TRIG: 1, LOCK: 2, RATCH: 4, VEL: 8 };
/** The list over the knobs: lines numbered for the white keys, or the buttons where they are. */
export const LIST = { NONE: 0, KEYS: 1, BUTTONS: 2 };
export const LIST_MAX = 16;
export const LIST_TEXT = 14;
export const LEDS_BYTES = 13;
export const LEDS_MID_BYTES = 6;
export const HOST_TIMEOUT_MS = 3000;

const frame = (cmd, body = []) => [0xF0, ...SYSEX_ID, cmd, ...body, 0xF7];

/** `n` bytes of 7 bits, low bits first. */
function bits7(v, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.floor(v / 2 ** (7 * i)) & 0x7F);
  return out;
}

/** Text as the firmware can show it: printable ASCII, TEXT_MAX at most. */
export function plainText(text, max = TEXT_MAX) {
  return String(text ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, "?")
    .slice(0, max);
}

export function helloFrame() { return frame(CMD.HELLO); }

/**
 * The lights: bit b of a button mask is BUTTONS[b] (lit bit 14: PLAY's green),
 * bit k of a key mask is key k. `mid` is the level between dim and lit, which
 * firmware 0.1 has not got (it ignores those bytes, so a caller that minds
 * falls back: see litFor in fm1.js).
 * @param {{btn?: number, keys?: number, dimBtn?: number, dimKeys?: number, midBtn?: number, midKeys?: number}} l
 */
export function ledsFrame({ btn = 0, keys = 0, dimBtn = 0, dimKeys = 0, midBtn = 0, midKeys = 0 } = {}) {
  return frame(CMD.LEDS, [...bits7(btn & 0x7FFF, 3), ...bits7(keys & 0x7FFFFFF, 4), ...bits7(dimBtn & 0x3FFF, 2), ...bits7(dimKeys & 0x7FFFFFF, 4),
    ...bits7(midBtn & 0x3FFF, 2), ...bits7(midKeys & 0x7FFFFFF, 4)]);
}

/** A line of the screen. An empty text clears the slot. */
export function textFrame(slot, colour, text) {
  const t = plainText(text);
  return frame(CMD.TEXT, [slot & 0x7F, colour & 0x7F, ...Array.from(t, c => c.charCodeAt(0))]);
}

/**
 * The bar under each encoder and then MASTER's: eight of 0..1, or null for no
 * knob there. `heat` (firmware 0.5): which of them are drawn as a gradient,
 * because more of them is more.
 */
export function knobsFrame(units, heat = null) {
  const body = [];
  for (let i = 0; i < ENCODERS.length + 1; i++) {
    const u = units?.[i];
    body.push(u == null || !Number.isFinite(u) ? KNOB_NONE : Math.round(Math.max(0, Math.min(1, u)) * 100));
  }
  if (heat) body.push(...bits7(heat.reduce((m, on, i) => m | (on ? 1 << i : 0), 0), 2));
  return frame(CMD.KNOBS, body);
}

/**
 * The step picture. `states` are STEP.* (STEPS_MAX at most), `head` the step
 * being heard and `page` the first of the sixteen on the keys (null: none).
 * `marks` are MARK bits a step, its velocity 0..7 in them x MARK.VEL.
 */
export function stepsFrame(states, head = null, page = null, marks = []) {
  const s = Array.from(states || []).slice(0, STEPS_MAX).map(v => v & 3);
  const idx = (v) => (v == null || v < 0 || v >= STEPS_MAX ? NONE : v | 0);
  return frame(CMD.STEPS, [s.length, idx(head), idx(page), ...s, ...s.map((_, i) => (marks[i] ?? 7 * MARK.VEL) & 0x7F)]);
}

/** Every track's steps, over the knobs (firmware 0.6): how many rows (0: away), and which is the keys' track. */
export function gridFrame(rows = 0, cursor = null) {
  return frame(CMD.GRID, [Math.min(rows, GRID_MAX), cursor == null || cursor < 0 ? NONE : cursor]);
}

/**
 * One of its rows: the track's hue, its name and sixteen cells, each null (past
 * the pattern's end) or {kind: CELL.*, vel: 0..1}.
 */
export function gridRowFrame(row, hue, colour, name, cells) {
  const rgb = colourFrame(...hue).slice(5, 8);
  const at = Array.from({ length: 16 }, (_, i) => { const c = cells[i]; return c ? c.kind + CELL.VEL * Math.round(Math.max(0, Math.min(1, c.vel ?? 0)) * 7) : CELL.END; });
  return frame(CMD.GRID_ROW, [row, ...rgb, colour, ...at, ...Array.from(plainText(name), c => c.charCodeAt(0))]);
}

/** Each row's playing step, 0..15, or null. */
export function gridHeadsFrame(heads) {
  return frame(CMD.GRID_HEADS, heads.slice(0, GRID_MAX).map(h => (h == null || h < 0 || h > 15 ? NONE : h)));
}

/** The track's colour, from an hsl (degrees, 0..1, 0..1). */
export function colourFrame(h, s = 0.75, l = 0.62) {
  const a = s * Math.min(l, 1 - l);
  const ch = (n) => { const k = (n + h / 30) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 127); };
  return frame(CMD.COLOUR, [ch(0), ch(8), ch(4)]);
}

/**
 * The list over the knobs and the steps, as one frame.
 * @param {number} kind  LIST.*
 * @param {Array<{text: string, colour?: number}|null>} items
 * @param {number|null} [cursor]
 */
export function listFrame(kind, items = [], cursor = null) {
  const list = items.slice(0, LIST_MAX);
  return frame(CMD.LIST, [...listHead(kind, cursor), list.length, ...list.flatMap(listLine)]);
}
const listHead = (kind, cursor) => [kind, cursor == null || cursor < 0 || cursor >= LIST_MAX ? NONE : cursor];
function listLine(it) {
  const t = plainText(it?.text, LIST_TEXT);
  return [(it?.colour ?? COL.HI) & 0x7F, t.length, ...Array.from(t, c => c.charCodeAt(0))];
}

/** The same list as short frames, for Bluetooth: the first lines, then LIST_MORE for the rest. */
export function listFrames(kind, items = [], cursor = null) {
  const list = items.slice(0, LIST_MAX), out = [];
  let at = 0;
  do {
    const lines = [], from = at;
    for (let n = 0; at < list.length; at++) {
      const line = listLine(list[at]);
      if (n + line.length > 100) break;
      lines.push(...line); n += line.length;
    }
    out.push(from ? frame(CMD.LIST_MORE, [from, at - from, ...lines]) : frame(CMD.LIST, [...listHead(kind, cursor), at, ...lines]));
  } while (at < list.length);
  return out;
}

/** How many USB-MIDI packets a frame is. */
export const packetsOf = (f) => Math.ceil(f.length / 3);

/**
 * One MIDI message from the FM-1, read.
 * @param {ArrayLike<number>} d
 * @returns {{type: "key", key: number, down: boolean, vel: number}
 *   | {type: "enc", enc: number, delta: number}
 *   | {type: "btn", btn: number, down: boolean}
 *   | {type: "master", unit: number}
 *   | {type: "press", key: number, unit: number}
 *   | {type: "jack", kind: number, channel: number, d1: number, d2: number}
 *   | {type: "hello", proto: number, major: number, minor: number, link: number}
 *   | {type: "ack", count: number}
 *   | null}
 */
export function parseMessage(d) {
  if (!d || !d.length) return null;
  const st = d[0];
  if (st === 0xF0) {
    if (d.length < 7 || d[1] !== SYSEX_ID[0] || d[2] !== SYSEX_ID[1] || d[3] !== SYSEX_ID[2]) return null;
    if (d[4] === CMD.ACK) return { type: "ack", count: d[5] & 0x7F };
    if (d.length < 9) return null;
    // the TRS jack's: its status without the top bit, which SysEx cannot carry
    if (d[4] === CMD.MIDI_IN) return { type: "jack", kind: (d[5] | 0x80) & 0xF0, channel: d[5] & 0x0F, d1: d[6] & 0x7F, d2: d[7] & 0x7F };
    if (d[4] !== CMD.HELLO_ACK) return null;
    return { type: "hello", proto: d[5], major: d[6], minor: d[7], link: d.length > 9 ? d[8] : LINK.USB };
  }
  if (d.length < 3) return null;
  const kind = st & 0xF0, d1 = d[1] & 0x7F, d2 = d[2] & 0x7F;
  if (kind === 0x90 || kind === 0x80) {
    const key = d1 - KEY_NOTE0;
    if (key < 0 || key >= NKEYS) return null;
    const down = kind === 0x90 && d2 > 0;
    return { type: "key", key, down, vel: down ? d2 / 127 : 0 };
  }
  if (kind === 0xA0) {
    const key = d1 - KEY_NOTE0;
    return key < 0 || key >= NKEYS ? null : { type: "press", key, unit: d2 / 127 };
  }
  if (kind !== 0xB0) return null;
  if (d1 >= ENC_CC0 && d1 < ENC_CC0 + ENCODERS.length) {
    return d2 === 64 ? null : { type: "enc", enc: d1 - ENC_CC0, delta: d2 - 64 };
  }
  if (d1 === MASTER_CC) return { type: "master", unit: d2 / 127 };
  if (d1 >= BTN_CC0 && d1 < BTN_CC0 + BUTTONS.length) return { type: "btn", btn: d1 - BTN_CC0, down: d2 >= 64 };
  return null;
}

/**
 * Whether this panel is heard over the link it is on: 0.3 connected over
 * Bluetooth, but its keys, knobs and buttons never left the radio.
 * @param {{major: number, minor: number, link: number} | null} fw its hello
 */
export function panelHeard(fw) {
  return !fw || fw.link !== LINK.BLE || fw.major > 0 || fw.minor >= 4;
}

/** Whether this firmware has the colours from COL.SOFT up, and the PAGE line. */
export function hasColours(fw) {
  return !!fw && (fw.major > 0 || fw.minor >= 5);
}

/** Whether this firmware draws the steps: from 0.6 its screen is all text, and the key lights are the steps. */
export function drawsSteps(fw) {
  return !!fw && fw.major === 0 && fw.minor < 6;
}

/**
 * The light a velocity is: the keys have three levels (about 3, 15 and 100%
 * of lit, which the eye takes as even steps). 0.5, a new note's, is the middle.
 * @returns {"dim" | "mid" | "lit"}
 */
export function velLight(vel) {
  const v = Number.isFinite(vel) ? vel : 0.5;
  return v < 0.4 ? "dim" : v < 0.7 ? "mid" : "lit";
}

/** Whether a Web MIDI port's name is an FM-1's (this firmware's, fm1-ctrl's, a Windows "USB-Midi" is not guessed at). */
export function isFm1Port(name) {
  return /fm-?1/i.test(String(name || ""));
}

/** Indices of the set bits of a mask, as a mask from a list: maskOf([0, 4]) is 17. */
export function maskOf(list) {
  let m = 0;
  for (const i of list) if (i >= 0 && i < 31) m += 2 ** i;
  return m;
}
