// The mobile app's Web MIDI (mobile/lib/bridge.dart): the script the app
// injects into the studio, run here against a fake of the Flutter side, and
// used the way fm1.js and the engine's MIDI out use Web MIDI.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const dart = readFileSync(new URL("../mobile/lib/bridge.dart", import.meta.url), "utf8");
const script = dart.match(/const String bridgeScript = r'''([\s\S]*?)''';/)[1];

/** A page with the bridge in it, and what it asked of Flutter. */
function page({ devices = [], ios = false } = {}) {
  const calls = [];
  const window = new EventTarget();
  const navigator = { userAgent: "SeqbabyApp/1" };
  const timers = [];
  Object.assign(window, {
    window, navigator, console, Map, Promise, Uint8Array, Array, Object, Math, String,
    Event, EventTarget, DOMException, performance, Blob,
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    HTMLAnchorElement: { prototype: { click() {} } },
    document: { addEventListener() {}, visibilityState: "visible", title: "seqbaby" },
    setInterval: (f) => { timers.push(f); return timers.length; },
    flutter_inappwebview: {
      callHandler: (name, ...args) => {
        calls.push([name, ...args]);
        return Promise.resolve(name === "midiOpen" ? devices : null);
      },
    },
  });
  if (ios) window.__seqbabyBluetoothMidi = true;
  vm.runInContext(script, vm.createContext(window));
  window.dispatchEvent(new Event("flutterInAppWebViewPlatformReady"));
  return { window, navigator, calls };
}

const FM1 = { id: "17", name: "seqbaby FM-1", input: true, output: true };
const tick = () => new Promise(r => setTimeout(r, 0));

test("requestMIDIAccess answers with the devices Flutter has", async () => {
  const { navigator, calls } = page({ devices: [FM1, { id: "9", name: "keys", input: true, output: false }] });
  const access = await navigator.requestMIDIAccess({ sysex: true });
  assert.equal(access.sysexEnabled, true);
  assert.deepEqual([...access.inputs.values()].map(p => p.name), ["seqbaby FM-1", "keys"]);
  assert.deepEqual([...access.outputs.values()].map(p => p.name), ["seqbaby FM-1"]);
  const out = access.outputs.get("17");
  assert.equal(out.state, "connected");
  assert.equal(out.type, "output");
  // Asked for twice (fm1.js and the engine's MIDI out): one access, one open.
  assert.equal(await navigator.requestMIDIAccess({ sysex: false }), access);
  assert.equal(calls.filter(c => c[0] === "midiOpen").length, 1);
});

test("a message from a device reaches onmidimessage and listeners, as bytes", async () => {
  const { window, navigator } = page({ devices: [FM1] });
  const access = await navigator.requestMIDIAccess({ sysex: true });
  const input = access.inputs.get("17");
  const got = [];
  input.onmidimessage = (e) => got.push(["on", e.data]);
  input.addEventListener("midimessage", (e) => got.push(["listener", e.data]));
  window.__seqbabyMidi.rx("17", [0xF0, 0x7D, 1, 2, 0xF7]);
  window.__seqbabyMidi.rx("nobody", [0x90, 60, 100]);
  assert.equal(got.length, 2);
  for (const [, data] of got) {
    assert.ok(data instanceof Uint8Array);
    assert.deepEqual([...data], [0xF0, 0x7D, 1, 2, 0xF7]);
  }
});

test("send hands Flutter the bytes, and the wait for a timestamp", async () => {
  const { navigator, calls } = page({ devices: [FM1] });
  const access = await navigator.requestMIDIAccess({ sysex: true });
  const out = access.outputs.get("17");
  out.send(new Uint8Array([0xF0, 0x7D, 5, 0xF7]));
  out.send([0x90, 60, 100], performance.now() + 250);
  await tick();
  const sends = calls.filter(c => c[0] === "midiSend");
  assert.deepEqual(sends[0].slice(1), ["17", [0xF0, 0x7D, 5, 0xF7], 0]);
  assert.deepEqual(sends[1].slice(1, 3), ["17", [0x90, 60, 100]]);
  assert.ok(sends[1][3] > 200 && sends[1][3] <= 250, `waits ${sends[1][3]}ms`);
});

test("a device unplugged and plugged back is a statechange each way", async () => {
  const { window, navigator } = page({ devices: [FM1] });
  const access = await navigator.requestMIDIAccess({ sysex: true });
  const seen = [];
  access.onstatechange = (e) => seen.push(`${e.port.type} ${e.port.state}`);
  const old = access.outputs.get("17");
  window.__seqbabyMidi.devices([]);
  assert.equal(access.inputs.size, 0);
  assert.equal(access.outputs.size, 0);
  assert.equal(old.state, "disconnected");
  assert.throws(() => old.send([0x90, 1, 1]));
  window.__seqbabyMidi.devices([FM1]);
  assert.equal(access.inputs.get("17").state, "connected");
  // The same list again changes nothing.
  window.__seqbabyMidi.devices([FM1]);
  assert.deepEqual(seen, ["input disconnected", "output disconnected", "input connected", "output connected"]);
});

test("the midi permission reads as granted, so the fm-1 reconnects at load", async () => {
  const { navigator } = page();
  const p = await navigator.permissions.query({ name: "midi", sysex: true });
  assert.equal(p.state, "granted");
  await assert.rejects(navigator.permissions.query({ name: "camera" }));
});

test("the Bluetooth MIDI screen is offered on iOS alone", async () => {
  assert.equal(page().window.seqbabyApp, undefined);
  const { window, calls } = page({ ios: true });
  await window.seqbabyApp.bluetoothMidi();
  assert.deepEqual(calls.at(-1), ["midiBluetooth"]);
});
