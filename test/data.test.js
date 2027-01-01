// The data layer's access rules, over the real schema (db/migrations) on
// node:sqlite and an in-memory R2. These replace supabase/tests/rls_test.sql:
// with D1 there is no Row Level Security, so every rule it held is a WHERE
// clause in lib/data/*.js, and this file is what says each one is there.

import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./helpers/cf.js";
import { createProfile } from "../lib/auth/config.js";
import * as songs from "../lib/data/songs.js";
import * as patches from "../lib/data/patches.js";
import * as profiles from "../lib/data/profiles.js";
import { INLINE_MAX } from "../lib/data/blob.js";
import * as turns from "../lib/data/composeTurns.js";
import * as sets from "../lib/data/sets.js";
import { SET_MAX_BYTES, SET_MAX_PER_ACCOUNT } from "../lib/setRecording.js";
import * as admin from "../lib/data/admin.js";
import * as proRequests from "../lib/data/proRequests.js";
import * as playlists from "../lib/data/playlists.js";
import * as prompts from "../lib/data/prompts.js";

async function user(env, id, email) {
  env.DB.sqlite
    .prepare(`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt) values (?, '', ?, 1, '2026-01-01', '2026-01-01')`)
    .run(id, email);
  await createProfile(env.DB, { id, email });
  return id;
}

const session = (n = 1) => ({
  _version: 3,
  bpm: 120 + n,
  activePattern: 0,
  tracks: [
    {
      engineKey: "dm:silverbox",
      name: "acid",
      length: 16,
      patterns: [{ steps: Array.from({ length: 16 }, (_, i) => i % 4 === 0), velocities: [], lengths: [] }],
    },
    { engineKey: "bus", name: "fx", length: 16, patterns: [] },
  ],
});

async function world() {
  const env = makeEnv();
  const alice = await user(env, "00000000-0000-4000-8000-00000000000a", "alice@example.com");
  const bob = await user(env, "00000000-0000-4000-8000-00000000000b", "bob@example.com");
  return { env, alice, bob };
}

test("a new account gets a profile named from its email, unique case-insensitively", async () => {
  const env = makeEnv();
  await user(env, "00000000-0000-4000-8000-000000000001", "Mike@example.com");
  await user(env, "00000000-0000-4000-8000-000000000002", "mike@other.com");
  const rows = env.DB.sqlite.prepare("select username from profiles order by created_at, username").all();
  assert.deepEqual(rows.map((r) => r.username).sort(), ["mike", "mike-2"]);
});

test("a song is its owner's: nobody else reads a private one, writes it, or sees its versions", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "mine", data: session() });
  assert.ok(saved.id && saved.versionId, JSON.stringify(saved));

  assert.equal((await songs.loadSong(env, bob, saved.id)).error, "song not found");
  assert.equal((await songs.loadSong(env, null, saved.id)).error, "song not found");
  assert.equal((await songs.loadSong(env, alice, saved.id)).owned, true);

  // Another account naming the id gets nothing written.
  assert.equal((await songs.saveSong(env, bob, { id: saved.id, title: "taken", data: session(2) })).error, "song not found");
  assert.equal((await songs.renameSong(env, bob, saved.id, "x")).error, "song not found");
  assert.equal((await songs.deleteSong(env, bob, saved.id)).error, "song not found");
  assert.equal((await songs.publishSong(env, bob, saved.id)).error, "song not found");
  assert.equal((await songs.loadSong(env, alice, saved.id)).title, "mine");

  assert.deepEqual((await songs.listVersions(env, bob, saved.id)).versions, []);
  assert.equal((await songs.loadVersion(env, bob, saved.versionId)).error, "version not found");
  assert.equal((await songs.labelVersion(env, bob, saved.versionId, "x")).error, "version not found");
});

test("publishing makes a song readable by anyone, and never its versions", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "out", data: session() });
  const { slug } = await songs.publishSong(env, alice, saved.id);
  assert.ok(slug);
  const seen = await songs.loadSong(env, null, saved.id);
  assert.equal(seen.owned, false);
  assert.equal(seen.data.bpm, 121);
  assert.deepEqual((await songs.listVersions(env, bob, saved.id)).versions, []);
  assert.equal((await songs.loadVersion(env, null, saved.versionId)).error, "not signed in");

  await songs.unpublishSong(env, alice, saved.id);
  assert.equal((await songs.loadSong(env, bob, saved.id)).error, "song not found");
});

test("saving appends a version off its parent, so loading an old one and saving branches", async () => {
  const { env, alice } = await world();
  const v1 = await songs.saveSong(env, alice, { title: "tree", data: session(1) });
  const v2 = await songs.saveSong(env, alice, { id: v1.id, title: "tree", data: session(2) });
  const v3 = await songs.saveSong(env, alice, { id: v1.id, title: "tree", data: session(3), parentVersionId: v1.versionId });
  assert.deepEqual([v1.versionSeq, v2.versionSeq, v3.versionSeq], [1, 2, 3]);
  const { versions, currentId } = await songs.listVersions(env, alice, v1.id);
  assert.equal(currentId, v3.versionId);
  assert.equal(versions.find((v) => v.id === v3.versionId).parent_id, v1.versionId, "a branch off v1");

  // The same data as its parent is the parent, not a new row.
  const again = await songs.saveSong(env, alice, { id: v1.id, title: "tree", data: session(3) });
  assert.equal(again.unchanged, true);
  assert.equal(again.versionId, v3.versionId);

  // The tip and a version with children cannot be deleted; a leaf can.
  assert.equal((await songs.deleteVersion(env, alice, v3.versionId)).error, "that is the current version");
  assert.equal((await songs.deleteVersion(env, alice, v1.versionId)).error, "delete the branches off it first");
  assert.equal((await songs.deleteVersion(env, alice, v2.versionId)).ok, true);
});

test("a song's key is a column, written with it and gone when the scale is off", async () => {
  const { env, alice } = await world();
  const { scaleLabel } = await import("../public/js/mixPlan.js");
  for (const sc of [{ active: true, root: 6, mode: "minor" }, { active: true, root: -1, mode: "dorian" }, { active: false, root: 3, mode: "major" }, null]) {
    assert.equal(songs.songKey({ scale: sc }) ?? "", scaleLabel(sc), "the two spellings agree");
  }
  const data = { ...session(1), scale: { active: true, root: 6, mode: "minor" } };
  const saved = await songs.saveSong(env, alice, { title: "keyed", data });
  let mine = (await songs.listSongs(env, alice)).songs.find((x) => x.id === saved.id);
  assert.equal(mine.key, "F# minor");
  await songs.saveSong(env, alice, { id: saved.id, data: { ...data, scale: { active: false, root: 6, mode: "minor" } } });
  mine = (await songs.listSongs(env, alice)).songs.find((x) => x.id === saved.id);
  assert.equal(mine.key, null);
});

test("the lists' columns are written with the song", async () => {
  const { env, alice } = await world();
  const saved = await songs.saveSong(env, alice, { title: "cols", data: session(7) });
  const row = env.DB.sqlite.prepare("select bpm, preview, engines from songs where id = ?").get(saved.id);
  assert.equal(row.bpm, 127);
  assert.deepEqual(JSON.parse(row.engines), ["dm:silverbox"], "buses left out");
  assert.ok(JSON.parse(row.preview).t.length >= 1);
});

test("samples are lifted into R2 once per song, and put back on every read", async () => {
  const { env, alice, bob } = await world();
  const data = session();
  const audio = "UklGR".padEnd(4000, "A");
  data.tracks[0].uploadAudio = audio;
  const saved = await songs.saveSong(env, alice, { title: "sampled", data });
  const stored = JSON.parse(env.DB.sqlite.prepare("select data from songs where id = ?").get(saved.id).data);
  assert.match(stored.tracks[0].uploadAudio, /^@sample:[0-9a-f]{64}$/);
  const keys = [...env.BLOBS.objects.keys()].filter((k) => k.includes("/samples/"));
  assert.equal(keys.length, 1);
  assert.equal((await songs.loadSong(env, alice, saved.id)).data.tracks[0].uploadAudio, audio);

  // A remix gets its own copies, under its own song.
  await songs.publishSong(env, alice, saved.id);
  const remix = await songs.remixSong(env, bob, saved.id);
  assert.ok(remix.id);
  assert.equal((await songs.loadSong(env, bob, remix.id)).data.tracks[0].uploadAudio, audio);
  // Deleting the source leaves the remix's samples where they are.
  await songs.deleteSong(env, alice, saved.id);
  assert.equal([...env.BLOBS.objects.keys()].some((k) => k.startsWith(`songs/${saved.id}/`)), false);
  assert.equal((await songs.loadSong(env, bob, remix.id)).data.tracks[0].uploadAudio, audio);
});

test("a session too big for a D1 row goes to R2 and comes back whole", async () => {
  const { env, alice } = await world();
  const data = session();
  data.tracks[0].notes = "x".repeat(INLINE_MAX + 10);
  const saved = await songs.saveSong(env, alice, { title: "big", data });
  const col = env.DB.sqlite.prepare("select data from songs where id = ?").get(saved.id).data;
  assert.ok(col.length < 200 && col.includes("$r2"), col.slice(0, 80));
  assert.equal((await songs.loadSong(env, alice, saved.id)).data.tracks[0].notes.length, INLINE_MAX + 10);
});

test("only a public song can be liked, and a like is your own", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "likes", data: session() });
  assert.equal((await songs.setLike(env, bob, saved.id, true)).error, "song not found", "private");
  await songs.publishSong(env, alice, saved.id);
  assert.equal((await songs.setLike(env, bob, saved.id, true)).likes, 1);
  assert.equal((await songs.setLike(env, bob, saved.id, true)).likes, 1, "idempotent");
  assert.equal((await songs.setLike(env, null, saved.id, true)).error, "not signed in");
  assert.deepEqual(await songs.likedSongs(env, bob, [saved.id]), [saved.id]);
  assert.deepEqual(await songs.likedSongs(env, alice, [saved.id]), []);
  assert.equal((await songs.setLike(env, bob, saved.id, false)).likes, 0);
});

test("a compose chat is its author's alone, both ways", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "chat", data: session() });
  await songs.publishSong(env, alice, saved.id);
  await songs.saveSongChat(env, alice, saved.id, [{ role: "user", text: "make it faster" }]);
  assert.equal((await songs.loadSongChat(env, alice, saved.id)).messages.length, 1);
  assert.deepEqual((await songs.loadSongChat(env, bob, saved.id)).messages, [], "a public song's chat stays private");
  assert.equal((await songs.saveSongChat(env, bob, saved.id, [])).error, "song not found");
  assert.equal((await songs.loadSongChat(env, alice, saved.id)).messages[0].text, "make it faster");
});

test("templates: at most one default, and the first save off one makes a new song", async () => {
  const { env, alice } = await world();
  const a = await songs.saveSong(env, alice, { title: "a", data: session(1) });
  const b = await songs.saveSong(env, alice, { title: "b", data: session(2) });
  await songs.setDefaultTemplate(env, alice, a.id);
  await songs.setDefaultTemplate(env, alice, b.id);
  const n = env.DB.sqlite.prepare("select count(*) as n from songs where is_default_template = 1").get().n;
  assert.equal(n, 1);
  assert.equal((await songs.getDefaultTemplate(env, alice)).template.id, b.id);

  const made = await songs.saveSong(env, alice, { id: b.id, title: "b", data: session(3), fromTemplateId: b.id, titleGenerated: true });
  assert.notEqual(made.id, b.id);
  assert.equal(made.title, "b 2", "never the template's own name");
  const row = env.DB.sqlite.prepare("select forked_from, is_template from songs where id = ?").get(made.id);
  assert.equal(row.forked_from, b.id);
  assert.equal(row.is_template, 0);
});

test("a patch is its owner's; a public one can be copied, liked, and played by anyone", async () => {
  const { env, alice, bob } = await world();
  const { id } = await patches.putPatch(env, alice, "bass", { _kind: "track-patch", engineKey: "dm:sub", isDrumKit: false });
  assert.equal((await patches.patchConfig(env, bob, id)).error, "patch not found");
  assert.equal((await patches.savePatchToBay(env, bob, id)).error, "patch not found");
  assert.equal((await patches.setPatchLike(env, bob, id, true)).error, "patch not found");
  assert.equal((await patches.deletePatch(env, bob, id)).error, "patch not found");
  assert.equal((await patches.setPatchPublic(env, bob, id, true)).error, "patch not found");

  await patches.setPatchPublic(env, alice, id, true);
  assert.equal((await patches.patchConfig(env, null, id)).config.engineKey, "dm:sub");
  const copy = await patches.savePatchToBay(env, bob, id);
  assert.ok(copy.id && copy.id !== id);
  assert.equal((await patches.savePatchToBay(env, bob, id)).already, true, "a second save finds the first");
  assert.deepEqual((await patches.savedFrom(env, bob, [id])).sort(), [id]);
  assert.equal((await patches.setPatchLike(env, bob, id, true)).likes, 1);

  const row = env.DB.sqlite.prepare("select engine_key, kind, drum from patches where id = ?").get(id);
  assert.deepEqual({ ...row }, { engine_key: "dm:sub", kind: "track-patch", drum: "false" });
});

test("saving a patch by name replaces the one of that name, and the bay lists one per name", async () => {
  const { env, alice } = await world();
  const a = await patches.putPatch(env, alice, "lead", { _kind: "track-patch", engineKey: "dm:hexop" });
  const b = await patches.putPatch(env, alice, "lead", { _kind: "track-patch", engineKey: "dm:oracle" });
  assert.equal(a.id, b.id);
  const bay = await patches.bayIndex(env, alice);
  assert.equal(bay.length, 1);
  assert.equal(bay[0].engineKey, "dm:oracle");
  assert.equal(bay[0].config, undefined, "a track patch's config is fetched when loaded");

  const moved = await patches.importPatches(env, alice, {
    lead: { _kind: "track-patch", engineKey: "dm:oracle" },
    pad: { type: "PolySynth" },
  });
  assert.deepEqual(moved.moved.sort(), ["lead", "pad"]);
  assert.equal((await patches.bayIndex(env, alice)).length, 2, "the identical one was not copied");
});

test("a private profile shows only to its owner, and never hides attribution", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "credited", data: session() });
  await songs.publishSong(env, alice, saved.id);
  await profiles.updateProfile(env, alice, { bio: "secret bio", is_public: false });

  const asBob = await profiles.getPublicProfile(env, bob, "ALICE");
  assert.deepEqual(asBob, { private: true, username: "alice" });
  const asAlice = await profiles.getPublicProfile(env, alice, "alice");
  assert.equal(asAlice.profile.bio, "secret bio");
  assert.equal(asAlice.songs.length, 1);

  const cards = await profiles.profileCards(env, [alice]);
  assert.equal(cards[0].username, "alice");
  assert.equal("bio" in cards[0], false, "attribution never carries the bio");

  assert.deepEqual(await profiles.getPublicProfile(env, bob, "a_ice"), { notFound: true }, "no LIKE wildcards");
});

test("profile edits are checked, and names stay unique ignoring case", async () => {
  const { env, alice, bob } = await world();
  assert.equal((await profiles.updateProfile(env, bob, { username: "ALICE" })).error, "that name is taken");
  assert.match((await profiles.updateProfile(env, bob, { username: "a b" })).error, /name/);
  assert.match((await profiles.updateProfile(env, bob, { avatar_url: "http://x/y.png" })).error, /https/);
  assert.match((await profiles.updateProfile(env, bob, { avatar_grid: "z".repeat(256) })).error, /grid/);
  assert.equal((await profiles.updateProfile(env, bob, { avatar_grid: "1".repeat(256) })).ok, true);
  assert.equal((await profiles.updateProfile(env, null, { bio: "x" })).error, "not signed in");
  assert.equal((await profiles.getMyProfile(env, alice)).username, "alice");
});

test("deleting a user takes everything of theirs with it", async () => {
  const { env, alice, bob } = await world();
  const saved = await songs.saveSong(env, alice, { title: "gone", data: session() });
  await songs.publishSong(env, alice, saved.id);
  await songs.setLike(env, bob, saved.id, true);
  await patches.putPatch(env, alice, "p", { engineKey: "dm:sub" });
  env.DB.sqlite.prepare('delete from "user" where id = ?').run(alice);
  for (const t of ["profiles", "songs", "song_versions", "song_likes", "patches"]) {
    const n = env.DB.sqlite.prepare(`select count(*) as n from ${t} where ${t === "profiles" ? "id" : t === "song_likes" ? "song_id" : "owner_id"} = ?`).get(t === "song_likes" ? saved.id : alice).n;
    assert.equal(n, 0, t);
  }
  assert.ok(await profiles.getMyProfile(env, bob), "nobody else's");
});

test("a compose turn's outcome is set by its starter only, and holds no words", async () => {
  const { env, alice, bob } = await world();
  const stats = { rounds: 12, toolCalls: 30, toolErrors: 1, nudges: 1, lintFirst: 4, lintLast: 1, heard: true, hearNotes: 2, critic: true, criticNotes: 3, polished: 3, tracks: 6, sections: 4, hearWhy: "ok", toolFails: { set_steps: 2, set_params: 1, "DROP TABLE": 3, set_fx: "words" } };
  await turns.recordTurn(env.DB, { id: "job-alice-0001", userId: alice, viewToken: "tok-a", status: "done", changed: true, model: "m1", ms: 90000, messageLen: 40, meta: { kind: "genre", genre: "acid-house", seed: 7 }, stats });
  await turns.recordTurn(env.DB, { id: "job-guest-0001", userId: null, viewToken: "tok-g", status: "done", changed: true, model: "m1", ms: 50000, messageLen: 12, meta: { genre: "DROP TABLE", seed: 1 }, stats });
  // a second record of the same job changes nothing
  await turns.recordTurn(env.DB, { id: "job-alice-0001", userId: bob, viewToken: "x", status: "error" });

  const row = (id) => env.DB.sqlite.prepare("select * from compose_turns where id = ?").get(id);
  assert.equal(row("job-alice-0001").user_id, alice);
  assert.equal(row("job-alice-0001").genre, "acid-house");
  assert.equal(row("job-alice-0001").heard, 1);
  assert.equal(row("job-alice-0001").critic, 1);
  assert.equal(row("job-alice-0001").critic_notes, 3);
  // why the listen went as it did, and which tools failed: codes and counts
  assert.equal(row("job-alice-0001").hear_why, "ok");
  assert.deepEqual(JSON.parse(row("job-alice-0001").tool_fails), { set_steps: 2, set_params: 1 });
  assert.equal(turns.hearWhy("engine:hidden"), "engine:hidden");
  assert.equal(turns.hearWhy("could not, sorry"), null);
  // a genre that is not an id is not kept, and neither is the token itself
  assert.equal(row("job-guest-0001").genre, null);
  assert.equal(row("job-guest-0001").kind, "ask");
  assert.notEqual(row("job-guest-0001").token_hash, "tok-g");
  assert.ok(!Object.keys(row("job-alice-0001")).some((k) => /message$|prompt|text/.test(k)), "no column holds what was asked");

  // somebody else, a wrong token, and a made-up outcome all write nothing
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: bob }, { outcome: "kept" }), false);
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", token: "tok-g" }, { outcome: "kept" }), false);
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: null, token: "" }, { outcome: "kept" }), false);
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: alice }, { outcome: "loved" }), false);
  assert.equal(row("job-alice-0001").outcome, null);

  // the account, or the token's holder
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: alice }, { outcome: "superseded", auditioned: true }), true);
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-guest-0001", token: "tok-g" }, { outcome: "discarded" }), true);
  // a decision replaces the absence of one, and then stands
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: alice }, { outcome: "kept" }), true);
  assert.equal(await turns.setTurnOutcome(env.DB, { id: "job-alice-0001", userId: alice }, { outcome: "discarded" }), false);
  assert.equal(row("job-alice-0001").outcome, "kept");
  assert.equal(row("job-alice-0001").auditioned, 1);

  const report = await turns.composeReport(env.DB, { by: "model" });
  assert.equal(report.length, 1);
  assert.equal(report[0].turns, 2);
  assert.equal(report[0].kept, 1);
  assert.equal(report[0].keep_rate, 0.5);

  await turns.recordTurn(env.DB, { id: "job-alice-0002", userId: alice, viewToken: "tok-b", status: "done", model: "m1", stats: { hearWhy: "phone", toolFails: { set_steps: 1 } } });
  const diag = await turns.composeDiagnostics(env.DB);
  assert.deepEqual(diag.hearing.map((r) => [r.why, r.turns]).sort(), [["ok", 2], ["phone", 1]]);
  assert.deepEqual(diag.fails[0], { model: "m1", tool: "set_steps", fails: 5, turns: 3 });

  // deleting the account keeps the numbers and lets go of whose they were
  env.DB.sqlite.prepare(`delete from "user" where id = ?`).run(alice);
  assert.equal(row("job-alice-0001").user_id, null);
});

const recording = (n = 1) => ({
  _set: 1,
  bpm: 120,
  steps: 64 * n,
  seconds: 8 * n,
  marks: [[0, 0], [64 * n, 8 * n]],
  start: { session: session(n), decks: [], mix: null, perf: { tick: 0 }, view: "groove" },
  events: [[0, 0, "perf", { scene: 0 }], [4, 0.5, "ctl", { t: "a:0", s: ".p-cutoff", i: 0, v: "0.4", e: "input" }]],
});

test("a set is its owner's until it is public, and only its owner writes it", async () => {
  const { env, alice, bob } = await world();
  const song = await songs.saveSong(env, alice, { title: "s", data: session() });
  const theirs = await songs.saveSong(env, bob, { title: "b", data: session() });
  const saved = await sets.saveSet(env, alice, { title: "  live at home ", recording: recording(), songId: song.id });
  assert.ok(saved.id, JSON.stringify(saved));
  assert.equal(saved.title, "live at home");
  // a song id that is not the caller's is dropped
  const other = await sets.saveSet(env, alice, { title: "x", recording: recording(), songId: theirs.id });
  assert.equal((await sets.setMeta(env, alice, other.id)).songId, null);
  assert.equal((await sets.setMeta(env, alice, saved.id)).songId, song.id);

  assert.equal(await sets.setMeta(env, bob, saved.id), null);
  assert.equal((await sets.loadSet(env, null, saved.id)).error, "set not found");
  const mine = await sets.loadSet(env, alice, saved.id);
  assert.equal(mine.recording.events.length, 2);
  assert.equal(mine.set.steps, 64);
  assert.equal(mine.set.owned, true);

  assert.equal((await sets.setSetPublic(env, bob, saved.id, true)).error, "set not found");
  assert.equal((await sets.renameSet(env, bob, saved.id, "mine now")).error, "set not found");
  assert.equal((await sets.deleteSet(env, bob, saved.id)).error, "set not found");
  assert.deepEqual(await sets.listPublicSets(env, alice), []);

  assert.ok((await sets.setSetPublic(env, alice, saved.id, true)).ok);
  const seen = await sets.loadSet(env, bob, saved.id);
  assert.equal(seen.set.owned, false);
  assert.equal(seen.recording.steps, 64);
  assert.equal((await sets.listPublicSets(env, alice)).length, 1);
  assert.equal((await sets.listMySets(env, bob)).sets.length, 0);
  assert.equal((await sets.listMySets(env, alice)).sets.length, 2);

  assert.ok((await sets.deleteSet(env, alice, saved.id)).ok);
  assert.equal((await sets.loadSet(env, alice, saved.id)).error, "set not found");
  assert.equal(await env.BLOBS.get(`sets/${saved.id}/set.json`), null);
});

test("a fork names a set the caller could read, and a bad recording is refused", async () => {
  const { env, alice, bob } = await world();
  const a = await sets.saveSet(env, alice, { title: "private", recording: recording() });
  const forkPrivate = await sets.saveSet(env, bob, { title: "f", recording: recording(), forkedFrom: a.id, forkStep: 16 });
  assert.equal((await sets.setMeta(env, bob, forkPrivate.id)).forkedFrom, null);
  await sets.setSetPublic(env, alice, a.id, true);
  const fork = await sets.saveSet(env, bob, { title: "f", recording: recording(), forkedFrom: a.id, forkStep: 16 });
  const m = await sets.setMeta(env, bob, fork.id);
  assert.equal(m.forkedFrom, a.id);
  assert.equal(m.forkStep, 16);

  assert.match((await sets.saveSet(env, alice, { recording: { _set: 1 } })).error, /not a readable set/);
  assert.match((await sets.saveSet(env, alice, { recording: { ...recording(), events: [[5, 0, "perf", {}], [2, 0, "perf", {}]] } })).error, /out of order/);
  assert.equal((await sets.saveSet(env, null, { recording: recording() })).error, "sign in to save a set");
  // a recording past the size limit, and an account past its count, are refused
  const huge = { ...recording(), pad: "x".repeat(SET_MAX_BYTES + 1) };
  assert.match((await sets.saveSet(env, alice, { recording: huge })).error, /too big/);
  const have = env.DB.sqlite.prepare("select count(*) as n from sets where owner_id = ?").get(alice).n;
  const ins = env.DB.sqlite.prepare("insert into sets (id, owner_id, title) values (?, ?, 'pad')");
  for (let i = have; i < SET_MAX_PER_ACCOUNT; i++) ins.run(`pad-${i}`, alice);
  assert.match((await sets.saveSet(env, alice, { recording: recording() })).error, /delete one/);
  // deleting the account takes its sets
  env.DB.sqlite.prepare('delete from "user" where id = ?').run(alice);
  assert.equal(env.DB.sqlite.prepare("select count(*) as n from sets where owner_id = ?").get(alice).n, 0);
  assert.equal((await sets.setMeta(env, bob, fork.id)).forkedFrom, null);
});

test("a song's tags are its owner's to set, normalized, and travel with a remix", async () => {
  const { env, alice, bob } = await world();
  const made = await songs.saveSong(env, alice, { title: "tagged", data: { bpm: 120, tracks: [] }, tags: ["Dub Techno", "#late night", "dub  techno", ""] });
  const list = async (who) => (await songs.listSongs(env, who)).songs;
  assert.deepEqual((await list(alice))[0].tags, ["dub techno", "late night"]);

  // a save that names no tags (the quick save) keeps them; one that does replaces them
  await songs.saveSong(env, alice, { id: made.id, title: "tagged", data: { bpm: 121, tracks: [] } });
  assert.deepEqual((await list(alice))[0].tags, ["dub techno", "late night"]);
  await songs.saveSong(env, alice, { id: made.id, title: "tagged", data: { bpm: 122, tracks: [] }, tags: ["acid"] });
  assert.deepEqual((await list(alice))[0].tags, ["acid"]);

  // adding (a kept compose turn) never removes; setting replaces
  assert.deepEqual((await songs.addSongTags(env, alice, made.id, ["Acid", "techno"])).tags, ["acid", "techno"]);
  assert.deepEqual((await songs.setSongTags(env, alice, made.id, ["one", "two"])).tags, ["one", "two"]);

  // nobody else, and nobody signed out
  assert.ok((await songs.setSongTags(env, bob, made.id, ["mine now"])).error);
  assert.ok((await songs.addSongTags(env, bob, made.id, ["mine now"])).error);
  assert.ok((await songs.setSongTags(env, null, made.id, ["x"])).error);
  assert.deepEqual((await list(alice))[0].tags, ["one", "two"]);

  // saving by name with tags, and a remix of a public song keeps what it is
  await songs.saveNamedSong(env, alice, { title: "named", data: { bpm: 90, tracks: [] }, isPublic: true, tags: ["lo-fi"] });
  const named = (await list(alice)).find((s) => s.title === "named");
  assert.deepEqual(named.tags, ["lo-fi"]);
  const remix = await songs.remixSong(env, bob, named.id);
  assert.deepEqual((await list(bob)).find((s) => s.id === remix.id).tags, ["lo-fi"]);
});

// The admin readers read across every account, so the rule is the caller's
// (ADMIN_EMAILS, app/admin): these hold what each one reveals and refuses.
test("admin: the account list never carries a password or a session token", async () => {
  const { env, alice } = await world();
  const { users } = await admin.listUsers(env, {});
  assert.equal(users.length, 2);
  for (const u of users) {
    assert.deepEqual(
      Object.keys(u).sort(),
      ["avatar_grid", "cost_30d", "created_at", "effective_plan", "email", "id", "last_seen", "plan", "plan_until", "songs", "suspended", "turns_30d", "username", "verified"],
    );
  }
  assert.ok(users.some((u) => u.id === alice));
});

test("admin: an admin's writes refuse their own account, and every write is logged", async () => {
  const { env, alice, bob } = await world();
  assert.ok((await admin.setSuspended(env, alice, alice, true)).error);
  assert.ok((await admin.deleteUser(env, alice, alice)).error);
  assert.ok((await admin.setPlan(env, alice, bob, "pro")).ok);
  assert.ok((await admin.setSuspended(env, alice, bob, true)).ok);
  assert.equal(await admin.isSuspended(env.DB, bob), true);
  assert.equal(await admin.isSuspended(env.DB, alice), false);
  assert.deepEqual((await admin.adminLog(env)).map((l) => l.action), ["suspend", "plan"]);
});

test("pro requests: an account reads only its own request", async () => {
  const { env, alice, bob } = await world();
  await proRequests.requestPro(env, alice, "mine");
  assert.equal((await proRequests.myProRequest(env, alice)).message, "mine");
  assert.equal(await proRequests.myProRequest(env, bob), null);
  assert.equal(await proRequests.myProRequest(env, null), null);
  assert.equal((await proRequests.requestPro(env, null, "x")).error, "sign in first");
});

test("a playlist is its owner's alone: saved by name, read and deleted only by them", async () => {
  const { env, alice, bob } = await world();
  const data = { items: [{ kind: "account", id: "s1", title: "one", bpm: 120, session: { big: 1 } }, { kind: "file", id: "x" }], loop: true, fade: "end", length: "song", tempo: "hold" };
  assert.deepEqual(await playlists.putPlaylist(env, alice, "friday", data), { ok: true });
  const mine = await playlists.listPlaylists(env, alice);
  assert.deepEqual(Object.keys(mine), ["friday"]);
  assert.equal(mine.friday.items.length, 1, "a file entry is not kept");
  assert.equal(mine.friday.items[0].session, undefined, "a song's session is never stored");
  assert.equal(mine.friday.tempo, "hold");
  assert.deepEqual(await playlists.listPlaylists(env, bob), {}, "bob sees none of alice's");
  await playlists.putPlaylist(env, bob, "friday", { items: [] });
  await playlists.putPlaylist(env, alice, "friday", { items: [] });
  assert.equal((await playlists.listPlaylists(env, alice)).friday.items.length, 0, "saving again replaces");
  await playlists.deletePlaylist(env, bob, "friday");
  assert.ok((await playlists.listPlaylists(env, alice)).friday, "bob's delete does not reach alice's");
  await playlists.deletePlaylist(env, alice, "friday");
  assert.deepEqual(await playlists.listPlaylists(env, alice), {});
  assert.ok((await playlists.putPlaylist(env, null, "x", { items: [] })).error);
  assert.ok((await playlists.putPlaylist(env, alice, " ", { items: [] })).error);
});

test("saved prompts are their owner's alone, one of each, newest first", async () => {
  const { env, alice, bob } = await world();
  assert.deepEqual(await prompts.addPrompt(env, alice, " intricate breakbeats "), { ok: true });
  assert.deepEqual(await prompts.addPrompt(env, alice, "dub chords"), { ok: true });
  assert.deepEqual(await prompts.addPrompt(env, alice, "dub chords"), { ok: true }, "twice is once");
  assert.deepEqual(await prompts.listPrompts(env, alice), ["dub chords", "intricate breakbeats"]);
  assert.deepEqual(await prompts.listPrompts(env, bob), []);
  assert.deepEqual(await prompts.listPrompts(env, null), []);
  await prompts.removePrompt(env, bob, "dub chords");
  assert.equal((await prompts.listPrompts(env, alice)).length, 2, "bob's delete does not reach alice's");
  await prompts.removePrompt(env, alice, "dub chords");
  assert.deepEqual(await prompts.listPrompts(env, alice), ["intricate breakbeats"]);
  for (const [who, text] of [[null, "x"], [alice, "  "], [alice, "x".repeat(prompts.PROMPT_MAX_CHARS + 1)]]) assert.ok((await prompts.addPrompt(env, who, text)).error);
  for (let i = 1; i < prompts.PROMPT_MAX_PER_ACCOUNT; i++) assert.ok((await prompts.addPrompt(env, alice, `p${i}`)).ok);
  assert.ok((await prompts.addPrompt(env, alice, "one more")).error);
  assert.ok((await prompts.addPrompt(env, alice, "p1")).ok, "one it has is not one more");
});

test("a shared playlist is read by its share id and nothing else", async () => {
  const { env, alice, bob } = await world();
  const data = { items: [{ kind: "account", id: "s1", title: "one" }, { kind: "local", id: "mine", title: "here" }, { kind: "share", id: "abc", title: "two" }], loop: true };
  await playlists.putPlaylist(env, alice, "friday", data);
  assert.equal(await playlists.getSharedPlaylist(env, "0123456789abcd"), null, "not shared yet");
  assert.ok((await playlists.sharePlaylist(env, bob, "friday")).error, "bob cannot share alice's");
  assert.ok((await playlists.sharePlaylist(env, null, "friday")).error);
  assert.ok((await playlists.sharePlaylist(env, alice, "nope")).error, "an unsaved one cannot be shared");
  const { id } = await playlists.sharePlaylist(env, alice, "friday");
  assert.match(id, /^[0-9a-f]{14}$/);
  assert.equal((await playlists.sharePlaylist(env, alice, "friday")).id, id, "the link is stable");
  const got = await playlists.getSharedPlaylist(env, id);
  assert.equal(got.name, "friday");
  assert.deepEqual(got.data.items.map((x) => x.id), ["s1", "abc"], "this browser's songs are left out");
  assert.equal(got.data.loop, true);
  assert.equal(await playlists.getSharedPlaylist(env, id + "0"), null);
  assert.equal(await playlists.getSharedPlaylist(env, "' or 1=1 --"), null);
  assert.equal(await playlists.getSharedPlaylist(env, null), null);
  assert.deepEqual(await playlists.listPlaylists(env, bob), {}, "sharing puts it in nobody's list");
  // saved again, the link shows the new list
  await playlists.putPlaylist(env, alice, "friday", { items: [{ kind: "share", id: "zzz" }] });
  assert.deepEqual((await playlists.getSharedPlaylist(env, id)).data.items.map((x) => x.id), ["zzz"]);
  await playlists.unsharePlaylist(env, bob, "friday");
  assert.ok(await playlists.getSharedPlaylist(env, id), "bob cannot unshare alice's");
  await playlists.unsharePlaylist(env, alice, "friday");
  assert.equal(await playlists.getSharedPlaylist(env, id), null, "unshared, the link is dead");
  const again = await playlists.sharePlaylist(env, alice, "friday");
  await playlists.deletePlaylist(env, alice, "friday");
  assert.equal(await playlists.getSharedPlaylist(env, again.id), null, "deleted, the link is dead");
});

test("a stored value can never point at an R2 object outside its own row", async () => {
  const { env, alice } = await world();
  await env.BLOBS.put("compose-runs/2026-12-01/secret.json", JSON.stringify({ secret: "someone's prompt" }));
  const forged = { $r2: "compose-runs/2026-12-01/secret.json" };
  await assert.rejects(songs.saveSong(env, alice, { title: "x", data: forged }), "a song cannot be saved as a pointer");
  await assert.rejects(patches.putPatch(env, alice, "x", forged), "nor can a patch");
  // A row written before the check (or by hand) is not followed either.
  const saved = await songs.saveSong(env, alice, { title: "y", data: session() });
  env.DB.sqlite.prepare("update songs set data = ? where id = ?").run(JSON.stringify(forged), saved.id);
  await assert.rejects(songs.loadSong(env, alice, saved.id));
});

test("a compose turn's memory reads the caller's own songs, never anyone else's, public or not", async () => {
  const { env, alice, bob } = await world();
  await songs.saveNamedSong(env, alice, { title: "mine", data: session(1), isPublic: false, tags: ["acid"] });
  await songs.saveNamedSong(env, bob, { title: "his", data: session(2), isPublic: true });
  const got = await songs.recentSongFacts(env, alice);
  assert.deepEqual(got, [{ title: "mine", genre: "acid", bpm: 121, key: null, engines: ["dm:silverbox"] }]);
  assert.deepEqual(await songs.recentSongFacts(env, null), []);
});
