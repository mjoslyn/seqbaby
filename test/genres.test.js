// The genre tab's genres: the table, the search, and the request a build
// sends (the genre by name; the planner decides the rest).
import { test } from "node:test";
import assert from "node:assert/strict";
import { GENRES, GENRE_BLURBS, GENRE_FAMILIES, genreAsk, genreBlurb, genreById, searchGenres } from "../app/songs/genres.js";
import { wantsSong } from "../lib/composeModels.js";
import { TOOLS } from "../mcp/tools.mjs";

test("every genre is whole, unique and in a known family", () => {
  assert.ok(GENRES.length >= 100, `a big list: ${GENRES.length}`);
  const ids = new Set();
  const fams = new Set(GENRE_FAMILIES.map((f) => f.id));
  for (const g of GENRES) {
    assert.ok(!ids.has(g.id), `duplicate id ${g.id}`);
    ids.add(g.id);
    assert.ok(fams.has(g.family), `${g.id}: unknown family ${g.family}`);
    assert.ok(g.bpm[0] >= 40 && g.bpm[0] <= g.bpm[1] && g.bpm[1] <= 240, `${g.id}: bpm ${g.bpm}`);
    assert.equal(g.brief, undefined, `${g.id}: a genre is a name, not a description`);
  }
  for (const f of GENRE_FAMILIES) assert.ok(GENRES.some((g) => g.family === f.id), `${f.id} has genres`);
});

test("search ranks a name that starts with the query first", () => {
  assert.equal(searchGenres("tech")[0].name, "tech house");
  assert.equal(searchGenres("techno")[0].id, "techno");
  assert.ok(searchGenres("house").slice(0, 3).every((g) => g.name.includes("house")));
});

test("search finds aliases, words inside names, accents and case", () => {
  assert.equal(searchGenres("dnb")[0].id, "dnb");
  assert.equal(searchGenres("2-step")[0].id, "2-step");
  assert.equal(searchGenres("two step")[0].id, "2-step");
  assert.equal(searchGenres("ukg")[0].id, "garage");
  assert.ok(searchGenres("hop").some((g) => g.id === "lofi"));
  assert.ok(searchGenres("BOSSA").some((g) => g.id === "bossa"));
  assert.deepEqual(searchGenres("zzzz"), []);
});

test("a family filters, and an empty query lists it", () => {
  const all = searchGenres("", "bass");
  assert.ok(all.length > 5 && all.every((g) => g.family === "bass"));
  assert.ok(searchGenres("house", "techno").every((g) => g.family === "techno"));
  assert.equal(searchGenres("").length, GENRES.length);
});

test("the genre tab asks for the genre by name only, the rest the planner's", async () => {
  const g = genreById("dub-techno");
  const ask = genreAsk(g, "in D minor");
  assert.ok(wantsSong(ask), "a whole song, so it is planned");
  assert.match(ask, new RegExp(`complete ${g.name} song`));
  assert.match(ask, /Also: in D minor/);
  assert.equal(genreAsk(g).split("\n").length, 2, "the request and nothing else");
});

test("every genre's request, with a long note, fits what the compose route takes", async () => {
  const { MAX_MESSAGE_CHARS } = await import("../lib/composeJobs.js");
  const note = "x".repeat(2000);
  for (const g of GENRES) assert.ok(genreAsk(g, note).length <= MAX_MESSAGE_CHARS, g.id);
});

test("the genre tools are gone from compose and the MCP", () => {
  for (const t of ["list_genres", "genre_brief"]) assert.ok(!TOOLS.some((x) => x.name === t), t);
});

test("every genre has a short line for the picker, and the request never carries it", () => {
  const ids = new Set(GENRES.map((g) => g.id));
  for (const id of Object.keys(GENRE_BLURBS)) assert.ok(ids.has(id), `a line for no genre: ${id}`);
  for (const g of GENRES) {
    const b = genreBlurb(g.id);
    assert.ok(b.length >= 12 && b.length <= 44, `${g.id}: "${b}" (${b.length})`);
    assert.ok(!/[\u2014\u2013.]$/.test(b) && !b.includes("\u2014"), `${g.id}: plain, no full stop`);
    assert.ok(!genreAsk(g).includes(b), `${g.id}: the line is for the eye only`);
  }
  assert.equal(genreBlurb("nope"), "");
});

test("the FM-1's screen has room for every genre and family (public/js/fm1.js)", () => {
  for (const g of GENRES) assert.ok(g.name.length <= 20, g.name);
  for (const f of GENRE_FAMILIES) {
    const all = GENRES.filter((g) => g.family === f.id).map((g) => g.name.slice(0, 14));
    assert.equal(new Set(all).size, all.length, `${f.name}: two genres read the same cut to 14`);
    assert.ok(`GENRE ${f.name.split(" & ")[0]} 1/2`.length <= 20, f.name);
  }
  assert.ok(GENRE_FAMILIES.length <= 16, "a white key each");
});
