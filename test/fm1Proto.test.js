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
  assert.equal(P.LEDS_BYTES, def("SQ_LEDS_BYTES"));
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
  assert.equal(P.NSLOT, P.SLOT.ENGINE + 1);
});

const sevenBit = (f) => f.slice(1, -1).every(b => b >= 0 && b < 0x80);
const framed = (f) => f[0] === 0xF0 && f[f.length - 1] === 0xF7 && f[1] === 0x7D && f[2] === 0x53 && f[3] === 0x51;

test("every frame is a 7-bit SysEx of ours", () => {
  const frames = [
    P.helloFrame(),
    P.ledsFrame({ btn: 0x7FFF, keys: 0x7FFFFFF, dimBtn: 0x3FFF, dimKeys: 0x7FFFFFF }),
    P.textFrame(P.SLOT.TITLE, P.COL.WHITE, "açid bäss ☃ with a very long name indeed"),
    P.knobsFrame([0, 0.5, 1, null, 2, -1, NaN]),
    P.stepsFrame(Array.from({ length: 80 }, (_, i) => i % 4), 5, 16),
  ];
  for (const f of frames) { assert.ok(framed(f)); assert.ok(sevenBit(f), f.join(" ")); }
});

test("the lights frame is the one the firmware's test sends", () => {
  // firmware/fm1/app/tests/panel.txt: SEQ and PLAY's green lit, keys 0 and 4 lit, key 2 dim
  const f = P.ledsFrame({ btn: P.maskOf([P.B.SEQ, P.LED_PLAY_GREEN]), keys: P.maskOf([0, 4]), dimKeys: P.maskOf([2]) });
  assert.deepEqual(f, [0xF0, 0x7D, 0x53, 0x51, 0x02, 0x00, 0x04, 0x01, 0x11, 0, 0, 0, 0, 0, 0x04, 0, 0, 0, 0xF7]);
  assert.equal(f.length - 6, P.LEDS_BYTES);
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
  assert.deepEqual(P.knobsFrame([0, 0.5, 1, null, 2, -1]).slice(5, -1), [0, 50, 100, 127, 100, 0, 127]);
  const s = P.stepsFrame([1, 0, 2, 3], 2, null);
  assert.deepEqual(s.slice(5, -1), [4, 2, 127, 1, 0, 2, 3]);
  assert.equal(P.stepsFrame(new Array(100).fill(1))[5], P.STEPS_MAX);
  assert.equal(P.stepsFrame([], 70, 64).slice(5, -1).join(), "0,127,127");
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
  assert.equal(P.parseMessage([0xB0, 7, 100]), null);           // fm1-ctrl's 14-bit pair is not ours
  assert.deepEqual(P.parseMessage([0xF0, 0x7D, 0x53, 0x51, 0x01, 1, 0, 1, 0xF7]), { type: "hello", proto: 1, major: 0, minor: 1, voice: null });
  assert.equal(P.parseMessage([0xF0, 0x7D, 0x4C, 0x53, 0x01, 1, 0, 1, 0xF7]), null);
  assert.equal(P.parseMessage([0xF8]), null);
  assert.equal(P.parseMessage(new Uint8Array(0)), null);
});

test("an FM-1's port by name", () => {
  for (const n of ["FM-1 seqbaby", "FM-1 Midi", "FM-1 CTRL", "fm1 something"]) assert.ok(P.isFm1Port(n), n);
  for (const n of ["USB-Midi", "IAC Driver Bus 1", "", null]) assert.ok(!P.isFm1Port(n), String(n));
});

// ---- the voice in the FM-1 ---------------------------------------------------
import { hexopPreset, HEXOP_PRESET_NAMES, HEXOP_DEFAULTS, HEXOP_MOD_RANGE } from "../public/js/engineData.js";
import { hexopTables } from "../firmware/fm1/gen-hexop.mjs";

test("a patch is the firmware's size, 7-bit, and reads back", () => {
  assert.equal(P.PATCH_BYTES, def("SQ_PATCH_BYTES"));
  assert.equal(P.NOTE_ALL_OFF_CC, def("SQ_ALL_OFF_CC"));
  const engine = readFileSync(new URL("../firmware/fm1/app/dsp/hexop.h", import.meta.url), "utf8");
  assert.equal(Number(engine.match(/#define\s+HX_PATCH_BYTES\s+(\d+)u/)[1]), P.PATCH_BYTES);
  for (const name of HEXOP_PRESET_NAMES) {
    const p = hexopPreset(name), f = P.patchFrame(p);
    assert.ok(framed(f) && sevenBit(f), name);
    assert.equal(f[4], P.CMD.PATCH);
    const b = f.slice(5, -1);
    assert.equal(b.length, P.PATCH_BYTES);
    assert.equal(b[0], Number(p.dalg) - 1);
    // every number comes back within a 14-bit step of its range
    const at = (i, lo, hi) => lo + (b[4 + 2 * i] | b[5 + 2 * i] << 7) / 16383 * (hi - lo);
    P.PATCH_GLOBALS.forEach(([k, lo, hi], i) => assert.ok(Math.abs(at(i, lo, hi) - Number(p[k])) <= (hi - lo) / 16383, `${name} ${k}`));
    for (let o = 1; o <= P.PATCH_NOPS; o++) P.PATCH_OPS.forEach(([k, lo, hi], i) =>
      assert.ok(Math.abs(at(P.PATCH_GLOBALS.length + (o - 1) * P.PATCH_OPS.length + i, lo, hi) - Number(p[`d${o}${k}`])) <= (hi - lo) / 16383, `${name} d${o}${k}`));
  }
  // the fixed-ratio switches and the lfo's settings
  const b = P.patchBody({ ...HEXOP_DEFAULTS, d2fix: "fixed", d6fix: "fixed", dlfow: "sine", dlfok: "off" });
  assert.deepEqual(b.slice(1, 4), [4, 0, 0b100010]);
  // nothing set at all is still a whole patch
  assert.equal(P.patchBody({}).length, P.PATCH_BYTES);
});

test("the patch's ranges are the hexop panel's", () => {
  for (const [k, lo, hi] of P.PATCH_GLOBALS.slice(4)) assert.deepEqual(HEXOP_MOD_RANGE[k.slice(1)], [lo, hi], k);
  for (const [k, lo, hi] of P.PATCH_OPS) assert.deepEqual(HEXOP_MOD_RANGE[`1${k}`], [lo, hi], k);
});

test("the firmware's hexop tables are the studio's (run firmware/fm1/gen-hexop.mjs)", () => {
  assert.equal(readFileSync(new URL("../firmware/fm1/app/dsp/hexop_tables.h", import.meta.url), "utf8"), hexopTables());
});

test("the hello's answer says how the voice is doing, from firmware 0.2", () => {
  const old = P.parseMessage([0xF0, 0x7D, 0x53, 0x51, P.CMD.HELLO_ACK, 1, 0, 1, 0xF7]);
  assert.equal(old.voice, null);
  const now = P.parseMessage([0xF0, 0x7D, 0x53, 0x51, P.CMD.HELLO_ACK, 1, 0, 2, 12, 0, 3, 0xF7]);
  assert.deepEqual(now.voice, { cpu: 12, xruns: 0, voices: 3 });
});
