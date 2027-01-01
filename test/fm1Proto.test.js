// The wire between the studio and seqbaby's FM-1 firmware: fm1Proto.js held to
// the firmware's own header, and the frames and the reader to each other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../public/js/fm1Proto.js";

const header = readFileSync(new URL("../firmware/fm1/app/proto.h", import.meta.url), "utf8");
const def = (name) => {
  const m = header.match(new RegExp(`^#define\\s+${name}\\s+(0x[0-9A-Fa-f]+|\\d+)u?\\b`, "m"));
  assert.ok(m, `proto.h defines ${name}`);
  return Number(m[1]);
};

test("the numbers are the firmware's", () => {
  assert.equal(P.PROTO, def("SQ_PROTO"));
  assert.deepEqual(P.SYSEX_ID, [def("SQ_ID0"), def("SQ_ID1"), def("SQ_ID2")]);
  for (const [k, v] of Object.entries(P.CMD)) assert.equal(v, def(`SQ_CMD_${k}`), k);
  assert.equal(P.KEY_NOTE0, def("SQ_KEY_NOTE0"));
  assert.equal(P.ENC_CC0, def("SQ_ENC_CC0"));
  assert.equal(P.BTN_CC0, def("SQ_BTN_CC0"));
  assert.equal(P.MASTER_CC, def("SQ_MASTER_CC"));
  assert.equal(P.SLOT.TITLE, def("SQ_SLOT_TITLE"));
  assert.equal(P.SLOT.INFO, def("SQ_SLOT_INFO"));
  assert.equal(P.SLOT.MODE, def("SQ_SLOT_MODE"));
  assert.equal(P.SLOT.STATE, def("SQ_SLOT_STATE"));
  assert.equal(P.SLOT.NAME0, def("SQ_SLOT_NAME0"));
  assert.equal(P.SLOT.VALUE0, def("SQ_SLOT_VALUE0"));
  assert.equal(P.SLOT.FOOT, def("SQ_SLOT_FOOT"));
  assert.equal(P.SLOT.ENGINE, def("SQ_SLOT_ENGINE"));
  assert.equal(P.NSLOT, def("SQ_NSLOT"));
  assert.equal(P.TEXT_MAX, def("SQ_TEXT_MAX"));
  for (const [k, v] of Object.entries(P.COL)) assert.equal(v, def(`SQ_COL_${k}`), k);
  assert.equal(P.KNOB_NONE, def("SQ_KNOB_NONE"));
  assert.equal(P.NONE, def("SQ_NONE"));
  assert.equal(P.STEPS_MAX, def("SQ_STEPS_MAX"));
  for (const [k, v] of Object.entries(P.STEP)) assert.equal(v, def(`SQ_STEP_${k}`), k);
  assert.equal(P.SLOT.NAME7, def("SQ_SLOT_NAME7"));
  assert.equal(P.SLOT.VALUE7, def("SQ_SLOT_VALUE7"));
  assert.equal(P.SLOT.PAGE, def("SQ_SLOT_PAGE"));
  assert.equal(P.NCOL, def("SQ_NCOL"));
  for (const [k, v] of Object.entries(P.MARK)) assert.equal(v, def(`SQ_MARK_${k}`), k);
  for (const [k, v] of Object.entries(P.LIST)) assert.equal(v, def(`SQ_LIST_${k}`), k);
  assert.equal(P.LIST_MAX, def("SQ_LIST_MAX"));
  assert.equal(P.LIST_TEXT, def("SQ_LIST_TEXT"));
  assert.equal(P.LEDS_BYTES, def("SQ_LEDS_BYTES"));
  assert.equal(P.LEDS_MID_BYTES, def("SQ_LEDS_MID_BYTES"));
  for (const [k, v] of Object.entries(P.LINK)) assert.equal(v, def(`SQ_LINK_${k}`), k);
  assert.equal(P.BLE_WINDOW, def("SQ_BLE_WINDOW"));
  assert.equal(P.HOST_TIMEOUT_MS, def("SQ_HOST_TIMEOUT_MS"));
});

test("the panel's shape", () => {
  assert.equal(P.BUTTONS.length, 14);
  assert.equal(P.ENCODERS.length, 7);
  assert.equal(P.WHITE_KEYS.length, 16);
  assert.equal(P.BLACK_KEYS.length, 11);
  assert.deepEqual([...P.WHITE_KEYS, ...P.BLACK_KEYS].sort((a, b) => a - b), Array.from({ length: P.NKEYS }, (_, i) => i));
  // F3 is a white key, F#3 a black one: the colours are the piano's
  const black = new Set([1, 3, 6, 8, 10]);
  for (let k = 0; k < P.NKEYS; k++) assert.equal(P.BLACK_KEYS.includes(k), black.has((P.KEY_NOTE0 + k) % 12), `key ${k}`);
  // the slots do not overlap
  assert.equal(P.SLOT.VALUE0, P.SLOT.NAME0 + P.ENCODERS.length);
  assert.equal(P.SLOT.FOOT, P.SLOT.VALUE0 + P.ENCODERS.length);
  assert.equal(P.SLOT.NAME7, P.SLOT.ENGINE + 1);
  assert.equal(P.SLOT.PAGE, P.SLOT.VALUE7 + 1);
  assert.equal(P.NSLOT, P.SLOT.PAGE + 1);
});

test("the colours are firmware 0.5's: an older one gets the first five", () => {
  const fw = (major, minor) => P.hasColours({ major, minor, link: 0 });
  assert.deepEqual([P.hasColours(null), fw(0, 1), fw(0, 4), fw(0, 5), fw(1, 0)], [false, false, false, true, true]);
  assert.equal(Math.max(...Object.values(P.COL)), P.NCOL - 1);
});

test("firmware 0.6 draws no steps: the key lights are the steps", () => {
  const fw = (major, minor) => P.drawsSteps({ major, minor, link: 0 });
  assert.deepEqual([P.drawsSteps(null), fw(0, 1), fw(0, 5), fw(0, 6), fw(1, 0)], [false, true, true, false, false]);
});

test("a velocity is a light: soft dim, a new note's the middle, loud lit", () => {
  assert.deepEqual([0, 0.39, 0.4, 0.5, 0.69, 0.7, 1, undefined, NaN].map(P.velLight),
    ["dim", "dim", "mid", "mid", "mid", "lit", "lit", "mid", "mid"]);
});

test("the knobs' gradient is two bytes after the eight bars, and only when asked for", () => {
  const plain = P.knobsFrame([0, 0.5, 1]), heat = P.knobsFrame([0, 0.5, 1], [false, true, false, false, false, false, false, true]);
  assert.equal(heat.length, plain.length + 2);
  assert.deepEqual(heat.slice(0, -3), plain.slice(0, -1));
  assert.deepEqual(heat.slice(-3, -1), [0b10, 1]);
});

const sevenBit = (f) => f.slice(1, -1).every(b => b >= 0 && b < 0x80);
const framed = (f) => f[0] === 0xF0 && f[f.length - 1] === 0xF7 && f[1] === 0x7D && f[2] === 0x53 && f[3] === 0x51;

test("every frame is a 7-bit SysEx of ours", () => {
  const frames = [
    P.helloFrame(),
    P.ledsFrame({ btn: 0x7FFF, keys: 0x7FFFFFF, dimBtn: 0x3FFF, dimKeys: 0x7FFFFFF }),
    P.textFrame(P.SLOT.TITLE, P.COL.WHITE, "açid bäss ☃ with a very long name indeed"),
    P.knobsFrame([0, 0.5, 1, null, 2, -1, NaN]),
    P.stepsFrame(Array.from({ length: 80 }, (_, i) => i % 4), 5, 16, new Array(80).fill(255)),
    P.colourFrame(0), P.colourFrame(359.9, 1, 0.5), P.colourFrame(200),
    P.listFrame(P.LIST.KEYS, Array.from({ length: 20 }, () => ({ text: "é a very long name indeed" })), 3),
  ];
  for (const f of frames) { assert.ok(framed(f)); assert.ok(sevenBit(f), f.join(" ")); }
});

test("the lights frame is the one the firmware's test sends", () => {
  // firmware/fm1/app/tests/panel.txt: SEQ and PLAY's green lit, keys 0 and 4 lit, key 2 dim
  const f = P.ledsFrame({ btn: P.maskOf([P.B.SEQ, P.LED_PLAY_GREEN]), keys: P.maskOf([0, 4]), dimKeys: P.maskOf([2]) });
  assert.deepEqual(f, [0xF0, 0x7D, 0x53, 0x51, 0x02, 0x00, 0x04, 0x01, 0x11, 0, 0, 0, 0, 0, 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xF7]);
  assert.equal(f.length - 6, P.LEDS_BYTES + P.LEDS_MID_BYTES);
  // the top key and the top button survive the packing
  const top = P.ledsFrame({ keys: P.maskOf([26]), dimBtn: P.maskOf([13]) });
  assert.equal(top[5 + 3 + 3], 1 << (26 - 21));
  assert.equal(top[5 + 7 + 1], 1 << (13 - 7));
});

test("text is cut to what the screen holds and kept printable", () => {
  const f = P.textFrame(3, 2, "été — ok");
  assert.equal(String.fromCharCode(...f.slice(7, -1)), "ete ? ok");
  assert.equal(P.textFrame(0, 0, "x".repeat(50)).length, 7 + P.TEXT_MAX + 1);
  assert.deepEqual(P.textFrame(5, 1, ""), [0xF0, 0x7D, 0x53, 0x51, 0x03, 5, 1, 0xF7]);
});

test("knobs and steps", () => {
  assert.deepEqual(P.knobsFrame([0, 0.5, 1, null, 2, -1]).slice(5, -1), [0, 50, 100, 127, 100, 0, 127, 127]);
  const s = P.stepsFrame([1, 0, 2, 3], 2, null);
  assert.deepEqual(s.slice(5, -1), [4, 2, 127, 1, 0, 2, 3, 56, 56, 56, 56]);
  assert.equal(P.stepsFrame(new Array(100).fill(1))[5], P.STEPS_MAX);
  assert.equal(P.stepsFrame([], 70, 64).slice(5, -1).join(), "0,127,127");
});

test("what firmware 0.1 reads of a frame is where it was", () => {
  // 0.2's bytes come after 0.1's, or as commands it passes over
  assert.deepEqual(P.stepsFrame([1, 0], 0, 0, [P.MARK.LOCK, 0]).slice(5, -1), [2, 0, 0, 1, 0, 2, 0]);
  const l = P.ledsFrame({ btn: 1, midBtn: P.maskOf([13]), midKeys: P.maskOf([26]) }).slice(5, -1);
  assert.deepEqual(l.slice(0, P.LEDS_BYTES), P.ledsFrame({ btn: 1 }).slice(5, 5 + P.LEDS_BYTES));
  assert.deepEqual(l.slice(P.LEDS_BYTES), [0, 1 << 6, 0, 0, 0, 1 << 5]);
});

test("a list goes in one frame the firmware can take", () => {
  const f = P.listFrame(P.LIST.KEYS, [{ text: "DELAY" }, null, { text: "x", colour: P.COL.DIM }], 2);
  assert.deepEqual(f.slice(5, -1), [1, 2, 3, 3, 5, 68, 69, 76, 65, 89, 3, 0, 0, 1, 120]);
  assert.deepEqual(P.listFrame(P.LIST.NONE).slice(5, -1), [0, 127, 0]);
  const full = P.listFrame(P.LIST.KEYS, Array.from({ length: 30 }, () => ({ text: "w".repeat(40) })));
  assert.equal(full[7], P.LIST_MAX);
  assert.ok(full.length - 2 < 640);                     // fm1-base's SysEx limit
});

test("what the panel sends is read back", () => {
  assert.deepEqual(P.parseMessage([0x90, 53, 100]), { type: "key", key: 0, down: true, vel: 100 / 127 });
  assert.deepEqual(P.parseMessage([0x80, 79, 0]), { type: "key", key: 26, down: false, vel: 0 });
  assert.deepEqual(P.parseMessage([0x90, 60, 0]), { type: "key", key: 7, down: false, vel: 0 });   // a note on at 0 is a note off
  assert.equal(P.parseMessage([0x90, 52, 100]), null);
  assert.equal(P.parseMessage([0x90, 80, 100]), null);
  assert.deepEqual(P.parseMessage([0xB0, 20, 67]), { type: "enc", enc: 0, delta: 3 });
  assert.deepEqual(P.parseMessage([0xB0, 26, 62]), { type: "enc", enc: 6, delta: -2 });
  assert.equal(P.parseMessage([0xB0, 22, 64]), null);
  assert.deepEqual(P.parseMessage([0xB0, 40, 127]), { type: "btn", btn: P.B.FX, down: true });
  assert.deepEqual(P.parseMessage([0xB0, 53, 0]), { type: "btn", btn: P.B["OCT+"], down: false });
  assert.deepEqual(P.parseMessage([0xB0, 27, 127]), { type: "master", unit: 1 });
  assert.deepEqual(P.parseMessage([0xA0, 60, 127]), { type: "press", key: 7, unit: 1 });
  assert.equal(P.parseMessage([0xA0, 20, 127]), null);
  assert.deepEqual(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 0x08, 0x12, 60, 100, 0xF7]), { type: "jack", kind: 0x90, channel: 2, d1: 60, d2: 100 });
  assert.equal(P.parseMessage([0xB0, 7, 100]), null);           // fm1-ctrl's 14-bit pair is not ours
  assert.deepEqual(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 0x01, 1, 0, 1, 0xF7]), { type: "hello", proto: 1, major: 0, minor: 1, link: 0 });
  assert.equal(P.parseMessage([0xF0, 0x7D, 0x4C, 0x53, 0x01, 1, 0, 1, 0xF7]), null);
  assert.equal(P.parseMessage([0xF8]), null);
  assert.equal(P.parseMessage(new Uint8Array(0)), null);
});

test("an FM-1's port by name", () => {
  for (const n of ["FM-1 seqbaby", "FM-1 Midi", "FM-1 CTRL", "fm1 something"]) assert.ok(P.isFm1Port(n), n);
  for (const n of ["USB-Midi", "IAC Driver Bus 1", "", null]) assert.ok(!P.isFm1Port(n), String(n));
});

test("a list for Bluetooth: short frames that carry the whole list, in order", () => {
  const items = Array.from({ length: 16 }, (_, i) => ({ text: `LINE NUMBER ${i}` }));
  const frames = P.listFrames(P.LIST.KEYS, items, 3);
  assert.ok(frames.length > 1);
  let n = 0;
  frames.forEach((f, i) => {
    assert.ok(P.packetsOf(f) <= P.BLE_WINDOW);
    assert.equal(f[4], i ? P.CMD.LIST_MORE : P.CMD.LIST);
    if (i) { assert.equal(f[5], n); n += f[6]; } else n = f[7];
  });
  assert.equal(n, 16);
  assert.deepEqual(P.listFrames(P.LIST.KEYS, items.slice(0, 2), 1), [P.listFrame(P.LIST.KEYS, items.slice(0, 2), 1)]);
  assert.deepEqual(P.listFrames(P.LIST.NONE), [P.listFrame(P.LIST.NONE)]);
  // the longest picture fits the window too
  assert.ok(P.packetsOf(P.stepsFrame(Array(64).fill(1))) <= P.BLE_WINDOW);
});

test("hello says the link, and an ack counts", () => {
  assert.equal(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 1, 1, 0, 2, 0xF7]).link, P.LINK.USB);
  assert.equal(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 1, 1, 0, 3, 1, 0xF7]).link, P.LINK.BLE);
  const fw = (minor, link) => P.panelHeard(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 1, 1, 0, minor, link, 0xF7]));
  assert.deepEqual([fw(3, P.LINK.BLE), fw(3, P.LINK.USB), fw(4, P.LINK.BLE), P.panelHeard(null)], [false, true, true, true]);
  assert.deepEqual(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 0x0A, 3, 0xF7]), { type: "ack", count: 3 });
});
