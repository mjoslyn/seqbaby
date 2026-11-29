import { NextResponse } from "next/server";
import { cfEnv } from "@/lib/cf";
import { currentUserId } from "@/lib/auth/session";
import { listMySets, saveSet } from "@/lib/data/sets.js";
import { SET_MAX_BYTES } from "@/lib/setRecording.js";

export const dynamic = "force-dynamic";

// Recorded live sets (public/js/setRecorder.js). Routes rather than server
// actions for the patch bay's reason: a recording holds whole sessions, a
// deck's song for every deck loaded and their samples, and a server action's
// body has a limit of its own.
//
// GET  /api/sets                                   -> { sets }  yours, newest first
// POST /api/sets { title, recording, songId?, forkedFrom?, forkStep?, isPublic? } -> { id, title }

export async function GET() {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  return NextResponse.json(await listMySets(env, userId));
}

export async function POST(req: Request) {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  if (!userId) return NextResponse.json({ error: "sign in to save a set" }, { status: 401 });
  // Refuse an oversized body before reading it: a recording past the limit
  // would only be refused after it had been parsed. The envelope (title and
  // ids) is allowed a little on top of the recording.
  const tooBig = { error: `that set is too big to keep (the limit is ${SET_MAX_BYTES / 1048576}MB)` };
  if (Number(req.headers.get("content-length")) > SET_MAX_BYTES + 65536) return NextResponse.json(tooBig, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > SET_MAX_BYTES + 65536) return NextResponse.json(tooBig, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const res = await saveSet(env, userId, {
    title: String(body.title ?? ""),
    recording: body.recording,
    songId: typeof body.songId === "string" ? body.songId : null,
    forkedFrom: typeof body.forkedFrom === "string" ? body.forkedFrom : null,
    forkStep: Number.isInteger(body.forkStep) ? (body.forkStep as number) : null,
    isPublic: body.isPublic === true,
  });
  return NextResponse.json(res, { status: "error" in res ? 400 : 200 });
}
