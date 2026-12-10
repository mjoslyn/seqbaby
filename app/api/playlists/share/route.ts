import { NextResponse } from "next/server";
import { cfEnv } from "@/lib/cf";
import { currentUserId } from "@/lib/auth/session";
import { getSharedPlaylist, sharePlaylist, unsharePlaylist } from "@/lib/data/playlists.js";

export const dynamic = "force-dynamic";

// A saved playlist shared by a link, /studio?pl=<id> (lib/data/playlists.js).
//
// GET    /api/playlists/share?id=          -> { name, by, data }   public: the id is the key
// POST   /api/playlists/share { name }     -> { id }               the caller's own, signed in
// DELETE /api/playlists/share?name=        -> { ok }               stop sharing it

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const got = await getSharedPlaylist(await cfEnv(), id);
  if (!got) return NextResponse.json({ error: "no such playlist" }, { status: 404 });
  return NextResponse.json(got);
}

export async function POST(req: Request) {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "sign in to share playlists" }, { status: 401 });
  let body: { name?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const res = await sharePlaylist(env, userId, String(body.name ?? ""));
  return NextResponse.json(res, { status: "error" in res ? 400 : 200 });
}

export async function DELETE(req: Request) {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const name = new URL(req.url).searchParams.get("name") ?? "";
  return NextResponse.json(await unsharePlaylist(env, userId, name));
}
