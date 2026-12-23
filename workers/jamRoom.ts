// A jam room: one Durable Object per `?jam=<room>`, holding a WebSocket per
// studio in it. It replaces the Supabase Realtime channel the room used to
// be, and does the same two jobs:
//
//   broadcast   a message from one member goes to every other member, as is
//               (the shell's envelope, cut into parts by lib/jamWire.js; the
//               room never looks inside one)
//   presence    who is here, sent to everyone whenever it changes
//
// The engine and app/JamPanel.tsx decide everything else (who hands a
// newcomer the song, what a patch is). The room is a relay with a guest list.
//
// Hibernation: the sockets are accepted through the state's WebSocket API, so
// a quiet room costs nothing between messages, and each member's presence is
// the socket's attachment rather than an in-memory map that would not survive
// the object being evicted.

import { DurableObject } from "cloudflare:workers";

export const JAM_ROOM_PATH = "/api/jam/";
const ROOM_RE = /^[A-Za-z0-9_-]{6,64}$/;

/** The room id from `/api/jam/<room>`, or null for one that cannot be a room. */
export function jamRoomName(pathname: string): string | null {
  const room = pathname.slice(JAM_ROOM_PATH.length);
  return ROOM_RE.test(room) ? room : null;
}

export type JamPresence = { id: string; name: string; color: string; joinedAt: number };

/** What a socket carries (its hibernation-safe attachment): a member's
 *  presence and the key that owns their id, or the time it was accepted while
 *  it has not joined yet. The key is never sent to anyone. */
type Attachment = (JamPresence & { key: string }) | { pending: number };

/** What a member sends. `joinedAt` is accepted for older clients and
 *  ignored: the room stamps its own, or a member could claim to be the
 *  longest present and hand every newcomer the song. */
type Incoming =
  | { t: "join"; id: string; key?: string; name?: string; color?: string; joinedAt?: number }
  | { t: "track"; name?: string; color?: string; joinedAt?: number }
  | { t: "msg"; part: unknown };

/** One part is a slice of a message (lib/jamWire.js cuts at 60k characters);
 *  this is the most the room relays in one frame, with room for the envelope. */
const MAX_FRAME = 256 * 1024;
const MAX_MEMBERS = 32;
/** A socket that has not joined this long after it was accepted is closed
 *  when the room needs its place. */
const JOIN_GRACE_MS = 10_000;
/** Frames a socket may send: a burst (a whole session is ~170 parts of 60k)
 *  and a steady rate after it. */
const BURST = 400;
const PER_SECOND = 40;

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");

/** A colour the panel can paint a dot with, and nothing else: the dot is a
 *  CSS background on every member's screen, so `url(...)` would be a beacon. */
const COLOR_RE = /^(#[0-9a-f]{3,8}|hsla?\(\s*[\d.]+(deg)?(\s*,?\s*[\d.]+%){2}(\s*[,/]\s*[\d.]+%?)?\s*\))$/i;
export const safeColor = (c: unknown) => (typeof c === "string" && c.length <= 40 && COLOR_RE.test(c) ? c : "");

const isMember = (a: Attachment | null): a is JamPresence & { key: string } => !!a && "id" in a;

export class JamRoom extends DurableObject<CloudflareEnv> {
  /** Frame budgets, per socket. In memory: an evicted object starts everyone full. */
  private buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();

  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    // Answered without waking the object: the client's keepalive.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    let sockets = this.ctx.getWebSockets();
    if (sockets.length >= MAX_MEMBERS) {
      // Sockets that connected and never joined give their places up first.
      const now = Date.now();
      for (const s of sockets) {
        const a = s.deserializeAttachment() as Attachment | null;
        if (!isMember(a) && now - ((a as { pending?: number } | null)?.pending ?? 0) > JOIN_GRACE_MS) {
          try { s.close(4002, "never joined"); } catch { /* closing */ }
        }
      }
      sockets = this.ctx.getWebSockets().filter((s) => {
        const a = s.deserializeAttachment() as Attachment | null;
        return isMember(a) || now - ((a as { pending?: number } | null)?.pending ?? 0) <= JOIN_GRACE_MS;
      });
      if (sockets.length >= MAX_MEMBERS) return new Response("this jam is full", { status: 503 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pending: Date.now() } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** One frame from `ws`, if its budget allows. */
  private spend(ws: WebSocket): boolean {
    const now = Date.now();
    const b = this.buckets.get(ws) ?? { tokens: BURST, at: now };
    b.tokens = Math.min(BURST, b.tokens + ((now - b.at) / 1000) * PER_SECOND);
    b.at = now;
    this.buckets.set(ws, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > MAX_FRAME) return;
    if (!this.spend(ws)) return;
    let msg: Incoming;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const mine = ws.deserializeAttachment() as Attachment | null;
    const me = isMember(mine) ? mine : null;

    if (msg.t === "join") {
      const id = clip(msg.id, 32);
      const key = clip(msg.key, 64);
      if (!id) return;
      // A join on a socket that already joined is a rename: same id only.
      if (me) {
        if (me.id !== id) return;
        ws.serializeAttachment({ ...me, ...this.presenceOf(id, msg, me.joinedAt) });
        this.sendPresence();
        return;
      }
      // The same member arriving again (a reconnect that beat the old socket's
      // close) replaces themselves rather than appearing twice, keeping their
      // place. Only with the key that id joined with: ids are in every
      // presence message, so without it anyone could knock a member out and
      // speak as them.
      let joinedAt = Date.now();
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const p = other.deserializeAttachment() as Attachment | null;
        if (!isMember(p) || p.id !== id) continue;
        if (!key || p.key !== key) {
          ws.close(4001, "that id is taken");
          return;
        }
        joinedAt = p.joinedAt;
        other.close(4000, "replaced");
      }
      ws.serializeAttachment({ ...this.presenceOf(id, msg, joinedAt), key } satisfies Attachment);
      this.sendPresence();
      return;
    }
    if (!me) return; // nothing before a join
    if (msg.t === "track") {
      ws.serializeAttachment({ ...me, ...this.presenceOf(me.id, msg, me.joinedAt) });
      this.sendPresence();
      return;
    }
    if (msg.t === "msg") {
      // `from` is who the room knows sent it: the panel holds a message's own
      // `from` to it, so nobody can speak as somebody else.
      const out = JSON.stringify({ t: "msg", from: me.id, part: msg.part });
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws || !isMember(other.deserializeAttachment() as Attachment | null)) continue;
        try {
          other.send(out);
        } catch {
          /* a socket closing under us; its close handler updates presence */
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    // Code 1005/1006 cannot be sent back; anything else is echoed as asked.
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      /* already closed */
    }
    this.sendPresence(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.sendPresence(ws);
  }

  private presenceOf(id: string, m: { name?: string; color?: string }, joinedAt: number): JamPresence {
    return { id, name: clip(m.name, 40) || "guest", color: safeColor(m.color), joinedAt };
  }

  /** Everyone here, to everyone here. `gone` is a socket on its way out. */
  private sendPresence(gone?: WebSocket) {
    const sockets = this.ctx.getWebSockets().filter((s) => s !== gone);
    const peers = sockets
      .map((s) => s.deserializeAttachment() as Attachment | null)
      .filter(isMember)
      .map(({ id, name, color, joinedAt }) => ({ id, name, color, joinedAt }))
      .sort((a, b) => a.joinedAt - b.joinedAt);
    const out = JSON.stringify({ t: "presence", peers });
    for (const s of sockets) {
      try {
        s.send(out);
      } catch {
        /* closing */
      }
    }
  }
}
