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

export const CMD = { HELLO: 0x00, HELLO_ACK: 0x01, LEDS: 0x02, TEXT: 0x03, KNOBS: 0x04, STEPS: 0x05, PATCH: 0x06 };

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

export const SLOT = { TITLE: 0, INFO: 1, MODE: 2, STATE: 3, NAME0: 4, VALUE0: 11, FOOT: 18, ENGINE: 19 };
export const NSLOT = 20;
export const TEXT_MAX = 20;
export const COL = { DIM: 0, GRAY: 1, AMB: 2, HI: 3, WHITE: 4 };

export const KNOB_NONE = 127;
export const NONE = 127;
export const STEPS_MAX = 64;
export const STEP = { OFF: 0, ON: 1, ACCENT: 2, TIE: 3 };
export const LEDS_BYTES = 13;
export const HOST_TIMEOUT_MS = 3000;

const frame = (cmd, body = []) => [0xF0, ...SYSEX_ID, cmd, ...body, 0xF7];

/** `n` bytes of 7 bits, low bits first. */
function bits7(v, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.floor(v / 2 ** (7 * i)) & 0x7F);
  return out;
}

/** Text as the firmware can show it: printable ASCII, TEXT_MAX at most. */
export function plainText(text) {
  return String(text ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, "?")
    .slice(0, TEXT_MAX);
}

export function helloFrame() { return frame(CMD.HELLO); }

/**
 * The lights: bit b of a button mask is BUTTONS[b] (lit bit 14: PLAY's green),
 * bit k of a key mask is key k.
 * @param {{btn?: number, keys?: number, dimBtn?: number, dimKeys?: number}} l
 */
export function ledsFrame({ btn = 0, keys = 0, dimBtn = 0, dimKeys = 0 } = {}) {
  return frame(CMD.LEDS, [...bits7(btn & 0x7FFF, 3), ...bits7(keys & 0x7FFFFFF, 4), ...bits7(dimBtn & 0x3FFF, 2), ...bits7(dimKeys & 0x7FFFFFF, 4)]);
}

/** A line of the screen. An empty text clears the slot. */
export function textFrame(slot, colour, text) {
  const t = plainText(text);
  return frame(CMD.TEXT, [slot & 0x7F, colour & 0x7F, ...Array.from(t, c => c.charCodeAt(0))]);
}

/** The bar under each encoder: seven of 0..1, or null for no knob there. */
export function knobsFrame(units) {
  const body = [];
  for (let i = 0; i < ENCODERS.length; i++) {
    const u = units?.[i];
    body.push(u == null || !Number.isFinite(u) ? KNOB_NONE : Math.round(Math.max(0, Math.min(1, u)) * 100));
  }
  return frame(CMD.KNOBS, body);
}

/**
 * The step picture. `states` are STEP.* (STEPS_MAX at most), `head` the step
 * being heard and `page` the first of the sixteen on the keys (null: none).
 */
export function stepsFrame(states, head = null, page = null) {
  const s = Array.from(states || []).slice(0, STEPS_MAX).map(v => v & 3);
  const idx = (v) => (v == null || v < 0 || v >= STEPS_MAX ? NONE : v | 0);
  return frame(CMD.STEPS, [s.length, idx(head), idx(page), ...s]);
}

// ---- the voice in the FM-1: a hexop patch ------------------------------------
// The firmware carries a port of the hexop (firmware/fm1/app/dsp/hexop.c) and
// plays the notes it is sent. A patch is the hexop's panel as bytes: four
// settings, then every number as 14 bits across its own range, low 7 first.
// [track param key, min, max, default]: the four sliders and the globals, then
// each operator's eight (the key is "d" + operator + name).

export const PATCH_GLOBALS = [
  ["harm", 0, 1, 0.5], ["timb", 0, 1, 0.25], ["morph", 0, 1, 0.5], ["decay", 0, 1, 0.4],
  ["dks", 0, 1, 0.35], ["dvs", 0, 1, 0.5], ["dpeg", -1, 1, 0], ["dpegr", 0, 1, 0.3],
  ["dlfor", 0, 1, 0.35], ["dlfod", 0, 1, 0], ["dpmd", 0, 1, 0], ["damd", 0, 1, 0],
];
export const PATCH_OPS = [
  ["lvl", 0, 1, 0], ["rat", 0, 31, 1], ["fin", 0, 0.99, 0], ["det", -7, 7, 0],
  ["atk", 0, 1, 0.01], ["dec", 0, 1, 0.4], ["sus", 0, 1, 0.7], ["rel", 0, 1, 0.3],
];
export const PATCH_LFO_WAVES = ["tri", "sawdn", "sawup", "square", "sine", "sh"];
export const PATCH_NOPS = 6;
export const PATCH_BYTES = 4 + 2 * (PATCH_GLOBALS.length + PATCH_NOPS * PATCH_OPS.length);
export const NOTE_ALL_OFF_CC = 123;

/** A hexop track's params (t.params) as the patch's bytes. */
export function patchBody(params) {
  const p = params || {};
  const num = (key, lo, hi, def) => {
    let v = Number(p[key]);
    if (p[key] == null || p[key] === "" || !Number.isFinite(v)) v = def;
    const u = Math.round((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 16383);
    return [u & 0x7F, u >> 7];
  };
  const wave = PATCH_LFO_WAVES.indexOf(p.dlfow);
  let fixed = 0;
  for (let i = 1; i <= PATCH_NOPS; i++) if (p[`d${i}fix`] === "fixed") fixed |= 1 << (i - 1);
  const body = [
    Math.max(0, Math.min(31, (Math.round(Number(p.dalg)) || 1) - 1)),
    wave < 0 ? 0 : wave,
    p.dlfok === "off" ? 0 : 1,
    fixed,
  ];
  for (const [k, lo, hi, def] of PATCH_GLOBALS) body.push(...num(k, lo, hi, def));
  for (let i = 1; i <= PATCH_NOPS; i++) for (const [k, lo, hi, def] of PATCH_OPS) body.push(...num(`d${i}${k}`, lo, hi, def));
  return body;
}

export function patchFrame(params) { return frame(CMD.PATCH, patchBody(params)); }

/**
 * One MIDI message from the FM-1, read.
 * @param {ArrayLike<number>} d
 * @returns {{type: "key", key: number, down: boolean, vel: number}
 *   | {type: "enc", enc: number, delta: number}
 *   | {type: "btn", btn: number, down: boolean}
 *   | {type: "master", unit: number}
 *   | {type: "hello", proto: number, major: number, minor: number, voice: {cpu: number, xruns: number, voices: number}|null}
 *   | null}
 */
export function parseMessage(d) {
  if (!d || !d.length) return null;
  const st = d[0];
  if (st === 0xF0) {
    if (d.length < 9 || d[1] !== SYSEX_ID[0] || d[2] !== SYSEX_ID[1] || d[3] !== SYSEX_ID[2]) return null;
    if (d[4] !== CMD.HELLO_ACK) return null;
    // From firmware 0.2 the answer also says how the voice is doing: the audio
    // load in percent, late blocks since power-on (capped), voices sounding.
    const voice = d.length >= 12 ? { cpu: d[8], xruns: d[9], voices: d[10] } : null;
    return { type: "hello", proto: d[5], major: d[6], minor: d[7], voice };
  }
  if (d.length < 3) return null;
  const kind = st & 0xF0, d1 = d[1] & 0x7F, d2 = d[2] & 0x7F;
  if (kind === 0x90 || kind === 0x80) {
    const key = d1 - KEY_NOTE0;
    if (key < 0 || key >= NKEYS) return null;
    const down = kind === 0x90 && d2 > 0;
    return { type: "key", key, down, vel: down ? d2 / 127 : 0 };
  }
  if (kind !== 0xB0) return null;
  if (d1 >= ENC_CC0 && d1 < ENC_CC0 + ENCODERS.length) {
    return d2 === 64 ? null : { type: "enc", enc: d1 - ENC_CC0, delta: d2 - 64 };
  }
  if (d1 === MASTER_CC) return { type: "master", unit: d2 / 127 };
  if (d1 >= BTN_CC0 && d1 < BTN_CC0 + BUTTONS.length) return { type: "btn", btn: d1 - BTN_CC0, down: d2 >= 64 };
  return null;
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
