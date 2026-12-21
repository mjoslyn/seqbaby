import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./helpers/cfWorkersLoader.mjs", import.meta.url);
// Pair objects the room's fetch makes; only the server half matters here.
globalThis.WebSocketPair = class { constructor() { return [{}, {}]; } };
globalThis.WebSocketRequestResponsePair = class {};
const { JamRoom, safeColor } = await import("../workers/jamRoom.ts");

/** A socket as the room's state hands it out: an attachment, what was sent, how it closed. */
function sock() {
  return {
    att: null, sent: [], closed: null,
    serializeAttachment(a) { this.att = structuredClone(a); },
    deserializeAttachment() { return this.att; },
    send(s) { this.sent.push(JSON.parse(s)); },
    close(code) { this.closed = code; },
  };
}

function room() {
  const sockets = [];
  const ctx = {
    getWebSockets: () => sockets.filter((s) => s.closed == null),
    acceptWebSocket: (s) => sockets.push(s),
    setWebSocketAutoResponse() {},
  };
  const r = new JamRoom(ctx, {});
  const add = () => { const s = sock(); s.att = { pending: Date.now() }; sockets.push(s); return s; };
  const say = (s, m) => r.webSocketMessage(s, JSON.stringify(m));
  return { r, add, say };
}

test("only the key an id joined with can take that id back", async () => {
  const { add, say } = room();
  const alice = add(), mallory = add();
  await say(alice, { t: "join", id: "alice1", key: "k-alice", name: "alice" });
  await say(mallory, { t: "join", id: "alice1", key: "guess", name: "alice" });
  assert.equal(mallory.closed, 4001, "a stranger is refused the id");
  assert.equal(alice.closed, null, "and alice stays");
  const again = add();
  await say(again, { t: "join", id: "alice1", key: "k-alice", name: "alice" });
  assert.equal(alice.closed, 4000, "alice's own reconnect replaces her old socket");
  assert.equal(again.att.joinedAt, alice.att.joinedAt, "keeping her place");
});

test("the room stamps joinedAt and the sender; a peer cannot claim either", async () => {
  const { add, say } = room();
  const a = add(), b = add();
  await say(a, { t: "join", id: "aaa", key: "ka" });
  await say(b, { t: "join", id: "bbb", key: "kb", joinedAt: 0 });
  assert.ok(b.att.joinedAt >= a.att.joinedAt, "joinedAt 0 is ignored");
  await say(b, { t: "msg", part: { id: "m", part: 0, parts: 1, data: JSON.stringify({ from: "aaa" }) } });
  const got = a.sent.find((f) => f.t === "msg");
  assert.equal(got.from, "bbb", "the relay says who really sent it");
});

test("a colour is a colour, never a url", async () => {
  assert.equal(safeColor("hsl(120 70% 62%)"), "hsl(120 70% 62%)");
  assert.equal(safeColor("#a0f"), "#a0f");
  assert.equal(safeColor("url(//evil.example/x)"), "");
  const { add, say } = room();
  const a = add();
  await say(a, { t: "join", id: "aaa", key: "ka", color: "url(//evil.example/x)" });
  assert.equal(a.att.color, "");
});

test("a socket that floods is cut off", async () => {
  const { add, say } = room();
  const a = add(), b = add();
  await say(a, { t: "join", id: "aaa", key: "ka" });
  await say(b, { t: "join", id: "bbb", key: "kb" });
  for (let i = 0; i < 1000; i++) await say(a, { t: "msg", part: { id: String(i), part: 0, parts: 1, data: "{}" } });
  const relayed = b.sent.filter((f) => f.t === "msg").length;
  assert.ok(relayed < 500, `relayed ${relayed}`);
});
