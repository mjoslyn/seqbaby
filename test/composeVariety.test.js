// Variety (mcp/variety.mjs): the song memory and the random starting ideas a
// new whole song is written with.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as sb from "../public/js/songBuilder.js";
import { ENGINE_CHARACTER } from "../public/js/engineData.js";
import { HOUSE_SHARE, HOUSE_SPARKS, SPARKS, drawVariety, drawSparks, habits, mergeMemory, rememberSong, startsFresh, varietyText } from "../mcp/variety.mjs";
import { REFERENCES, HOUSE_MORE, HOUSE_MOST, drawReference, genreOf } from "../mcp/references.mjs";
import { GENRES, genreAsk, genreById } from "../app/songs/genres.js";
import { catalogText, planBrief } from "../mcp/planner.mjs";
import { runComposeTurn } from "../mcp/composeTurn.mjs";

const gid = (m) => genreOf(m)?.id ?? null;
const blob = (song) => JSON.parse(JSON.stringify(song));
const kindOf = (s) => Object.keys(SPARKS).find((k) => SPARKS[k].includes(s));

test("two sparks of two kinds, every one of them reachable", () => {
  const seen = new Set();
  for (let i = 0; i < 4000; i++) {
    const two = drawSparks();
    assert.equal(two.length, 2);
    assert.notEqual(kindOf(two[0]), kindOf(two[1]));
    two.forEach((s) => seen.add(s));
  }
  assert.equal(seen.size, Object.values(SPARKS).flat().length);
  assert.equal(drawSparks(2, () => 1).length, 2);
});

test("a song is remembered by its engines, presets, key and tempo, buses left out", () => {
  const song = sb.newSong({ bpm: 133, scale: { root: "F#", mode: "phrygian" } });
  sb.addTrack(song, { engine: "dm:siege", name: "kick" });
  const preset = sb.describeEngine("dm:siege").presets[2].name;
  sb.applyPreset(song, 0, preset);
  sb.addTrack(song, { engine: "dm:silverbox", name: "acid" });
  sb.addTrack(song, { engine: "bus", name: "room" });
  assert.deepEqual(rememberSong(blob(song), { title: "cold\nsquelch <x>", genre: "acid" }), {
    title: "cold squelch x", genre: "acid", bpm: 133, key: "F# phrygian", engines: [`dm:siege/${preset}`, "dm:silverbox"],
  });
});

const S = (title, engines, key = "F phrygian") => ({ title, genre: "techno", bpm: 138, key, engines });

test("built songs come first, a saved copy of one is not counted twice", () => {
  const got = mergeMemory([S("rust piston", ["dm:siege/909"])], [S("Rust Piston 2", ["dm:siege"]), S("fog", ["dm:sub"]), S("blank", [])]);
  assert.deepEqual(got.map((s) => s.title), ["rust piston", "fog"]);
  assert.equal(mergeMemory(Array.from({ length: 30 }, (_, i) => S(`${"abcdefghijklmnopqrstuvwxyzABCD"[i]}q${i}q`, ["dm:sub"])), null).length, 10);
  assert.deepEqual(mergeMemory(null, undefined), []);
});

test("a habit is an engine or mode in half the songs, once there are three", () => {
  const three = [S("a", ["dm:siege/909", "dm:sub"]), S("b", ["dm:siege", "dm:bass"], "C phrygian"), S("c", ["dm:halo"], "D dorian")];
  assert.deepEqual(habits(three), { engines: ["dm:siege"], modes: ["phrygian"] });
  assert.deepEqual(habits(three.slice(0, 2)), { engines: [], modes: [] });
  const text = varietyText({ recent: three, sparks: ["x marks it"] });
  assert.match(text, /at least half of them: dm:siege\./);
  assert.match(text, /phrygian: use another mode/);
  assert.match(text, /x marks it/);
  assert.match(text, /The request always wins/);
  assert.equal(varietyText({}), "");
});

test("only a request that starts a song is fresh", () => {
  const song = sb.newSong();
  assert.ok(startsFresh("write me a song", blob(song)));
  sb.addTrack(song, { engine: "dm:siege", name: "kick" });
  sb.setSteps(song, 0, { steps: "x..." });
  assert.ok(!startsFresh("turn this into a whole song", blob(song)));
  assert.ok(startsFresh("Build a complete techno song from scratch", blob(song)));
});

const scripted = (seen) => ({ messages: { stream: (p) => {
  seen.push(JSON.stringify(p.messages));
  return { finalMessage: async () => ({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: "ok" }] }) };
} } });

test("the turn: a new song is told, planned or not; an edit is not", async () => {
  const variety = { recent: [S("rust piston", ["dm:siege"])], sparks: ["x marks it"] };
  const run = async (message, extra = {}) => {
    const seen = [];
    const out = await runComposeTurn({ client: scripted(seen), message, session: blob(sb.newSong()), variety, ...extra });
    return { seen, out };
  };
  const plain = await run("build a complete techno song from scratch");
  assert.match(plain.seen[0], /x marks it/);
  assert.match(plain.seen[0], /rust piston/);
  assert.equal(plain.out.fresh, true);
  assert.deepEqual(plain.out.review.variety, variety);
  const planned = await run("build a complete techno song from scratch", { planner: "claude-opus-5-6" });
  assert.match(planned.seen[0], /<request>[\s\S]*x marks it/);
  const edit = await run("add a hat");
  assert.ok(edit.seen.every((m) => !/x marks it/.test(m)));
  assert.equal(edit.out.fresh, false);
  assert.equal(edit.out.review.variety, null);
  assert.ok(!/x marks it/.test(planBrief("a song", null)));
});

test("basedOn reaches the planner's catalog and describe_engine", () => {
  assert.match(catalogText(), /dm:silverbox .*based on: Roland TB-303/);
  assert.match(sb.describeEngine("dm:hexop").character.basedOn, /DX7/);
  for (const c of Object.values(ENGINE_CHARACTER)) assert.ok(c.basedOn === undefined || (typeof c.basedOn === "string" && c.basedOn));
});

test("the job hands a turn its variety, and remembers what it built", () => {
  const src = readFileSync(new URL("../workers/composeJob.ts", import.meta.url), "utf8");
  assert.match(src, /drawVariety\(\{ message: job\.message, recent \}\)/);
  assert.match(src, /if \(out\.fresh && out\.changed\) await this\.remember\(out, variety\.reference\?\.name\)/);
});

test("references: known genres, at least five distinct each, and every genre tab request finds its own", () => {
  for (const g of GENRES) assert.ok(REFERENCES[g.id], `${g.id} has no list`);
  for (const [id, list] of Object.entries(REFERENCES)) {
    assert.ok(GENRES.some((g) => g.id === id), id);
    assert.ok(list.length >= 5, id);
    assert.equal(new Set(list.map((r) => r.name)).size, list.length, id);
    assert.ok(list.every((r) => r.how), id);
    assert.equal(gid(genreAsk(genreById(id))), id);
  }
  assert.equal(gid(genreAsk(genreById("acid"), "a rhythmic noise snare")), "acid");
  // a longer genre name is not read as a shorter one inside it
  assert.equal(gid("build a drone metal song"), "drone-metal");
  // an everyday word is a genre only when it is the song
  assert.equal(gid("something slow with a drone and some swing"), null);
  assert.equal(gid("a techno song with a drone"), "techno");
  assert.equal(gid("make a drone piece"), "drone");
  assert.equal(drawReference("something sad and slow"), null);
});

test("a reference is not one the last songs had, until they are all used", () => {
  const names = REFERENCES.acid.map((r) => r.name);
  const ask = "write me an acid house song";
  for (let i = 0; i < 50; i++) assert.equal(drawReference(ask, names.slice(1).map((ref) => ({ ref }))).name, names[0]);
  assert.ok(names.includes(drawReference(ask, names.map((ref) => ({ ref }))).name));
  assert.equal(rememberSong(blob(sb.newSong()), { ref: names[0] }).ref, names[0]);
  const text = varietyText({ reference: REFERENCES.acid[0] });
  assert.match(text, /Phuture/);
  assert.match(text, /never a melody/);
});

test("the house style: three songs in four, a lean on the reference, techno's own line only for techno", () => {
  const all = new Set(Object.values(REFERENCES).flat().map((r) => r.name));
  for (const n of [...HOUSE_MOST, ...HOUSE_MORE]) assert.ok(all.has(n), `${n} is in no list`);
  for (const n of HOUSE_MOST) assert.ok(!HOUSE_MORE.has(n), n);
  const message = genreAsk(genreById("industrial-techno"));
  const drawn = Array.from({ length: 8000 }, () => drawVariety({ message }));
  const inHouse = drawn.filter((v) => v.style.length);
  assert.ok(Math.abs(inHouse.length / drawn.length - HOUSE_SHARE) < 0.03);
  assert.ok(inHouse.every((v) => HOUSE_SPARKS.includes(v.sparks[0]) && v.sparks.length === 2 && /raw, funny/.test(v.style.at(-1))));
  assert.ok(drawn.filter((v) => !v.style.length).every((v) => v.sparks.every((s) => kindOf(s))));
  const share = (vs, n) => vs.filter((v) => v.reference.name === n).length / vs.length;
  // Container is 3 of 13 in the house style, 1 of 7 out of it
  assert.ok(Math.abs(share(inHouse, "Container") - 3 / 13) < 0.03);
  assert.ok(Math.abs(share(drawn.filter((v) => !v.style.length), "Container") - 1 / 7) < 0.04);
  const bossa = Array.from({ length: 50 }, () => drawVariety({ message: genreAsk(genreById("bossa")) }));
  assert.ok(bossa.every((v) => !v.style.some((s) => /Techno/.test(s))));
});
