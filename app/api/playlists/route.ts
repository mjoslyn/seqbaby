import { NextResponse } from "next/server";
import { cfEnv } from "@/lib/cf";
import { currentUserId } from "@/lib/auth/session";
import { deletePlaylist, listPlaylists, putPlaylist } from "@/lib/data/playlists.js";

export const dynamic = "force-dynamic";

// The account's saved playlists (lib/data/playlists.js), for the mix view's
// automix (app/PlaylistBay.tsx hands them to public/js/automix.js).
//
// GET    /api/playlists                  -> { playlists: {name: data} }  (401 signed out)
// POST   /api/playlists { name, data }   -> { ok }   save by name
// DELETE /api/playlists?name=            -> { ok }

export async function GET() {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  return NextResponse.json({ playlists: await listPlaylists(env, userId) });
}

export async function POST(req: Request) {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "sign in to save playlists" }, { status: 401 });
  let body: { name?: unknown; data?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const res = await putPlaylist(env, userId, String(body.name ?? ""), body.data);
  return NextResponse.json(res, { status: res.error ? 400 : 200 });
}

export async function DELETE(req: Request) {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const name = new URL(req.url).searchParams.get("name") ?? "";
  return NextResponse.json(await deletePlaylist(env, userId, name));
}
