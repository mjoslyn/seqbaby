// The groove picker's genres: the table, the search, the dice and the brief
// they send, with every plan held to the engine's own tables.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as genres from "../app/songs/genres.js";
import { FAMILY_PLANS, GENRES, GENRE_FAMILIES, KITS, genreById, genrePrompt, parseForm, parseVoice, rollGenre, rollSummary, searchGenres } from "../app/songs/genres.js";
import * as sb from "../public/js/songBuilder.js";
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
    assert.ok(g.brief.length > 40, `${g.id}: a brief`);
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

test("the prompt asks for a whole song, with extras that win", () => {
  const g = genreById("acid");
  const p = genrePrompt(g, " in F minor ", 3);
  assert.match(p, /complete acid house song from scratch/);
  assert.match(p, /wins over anything above: in F minor$/);
  assert.doesNotMatch(genrePrompt(g, "", 3), /Also,/);
});

test("a roll is the seed's: the same again, and a different song from another", () => {
  for (const g of GENRES) {
    assert.deepEqual(rollGenre(g, 41), rollGenre(g, 41), g.id);
    const r = rollGenre(g, 41);
    assert.ok(r.bpm >= g.bpm[0] && r.bpm <= g.bpm[1] && Number.isInteger(r.bpm), `${g.id}: bpm ${r.bpm}`);
    assert.ok(r.form, `${g.id}: a form`);
    assert.match(genrePrompt(g, "", 41), new RegExp(`- ${r.bpm} bpm`));
    assert.ok(rollSummary(r).includes(`${r.bpm} bpm`));
  }
  // Across seeds a planned genre reaches every pool it has.
  const g = genreById("house");
  const seen = { bpm: new Set(), root: new Set(), form: new Set(), kit: new Set(), drums: new Set(), harmony: new Set(), bass: new Set(), roles: new Set(), prompt: new Set() };
  for (let seed = 1; seed <= 300; seed++) {
    const r = rollGenre(g, seed);
    seen.bpm.add(r.bpm); seen.root.add(r.root); seen.form.add(r.form); seen.kit.add(r.kit);
    seen.drums.add(JSON.stringify(r.drums)); seen.harmony.add(r.harmony);
    seen.bass.add(r.voices[0].engine + r.voices[0].how); seen.roles.add(r.voices.map((v) => v.role).join());
    seen.prompt.add(genrePrompt(g, "", seed));
    const [lo, hi] = g.plan.extras;
    const extras = r.voices.length - Object.keys(g.plan.core).length;
    assert.ok(extras >= lo && extras <= hi, `extras ${extras}`);
    assert.equal(r.moves.length, 2);
    assert.ok(r.swing >= g.plan.swing[0] && r.swing <= g.plan.swing[1]);
  }
  assert.equal(seen.bpm.size, g.bpm[1] - g.bpm[0] + 1);
  assert.equal(seen.root.size, 12);
  assert.equal(seen.form.size, FAMILY_PLANS.house.forms.length);
  assert.equal(seen.kit.size, g.plan.kits.length);
  assert.ok(seen.drums.size > g.plan.drums.length, "the bars are mixed, not only picked");
  assert.equal(seen.harmony.size, g.plan.harmony.length);
  assert.ok(seen.bass.size > 6 && seen.roles.size > 4);
  assert.ok(seen.prompt.size > 295, `distinct prompts: ${seen.prompt.size}`);
});

test("every family has forms chain mode can play", () => {
  const check = (form, where) => {
    const secs = parseForm(form);
    assert.ok(secs.length >= 3 && secs.length <= 12, `${where}: ${secs.length} sections`);
    for (const s of secs) {
      assert.ok(s.name, `${where}: a section name in ${form}`);
      assert.ok([1, 2, 4, 8, 12, 16].includes(s.bars), `${where}: ${s.name} ${s.bars} bars`);
    }
  };
  for (const f of GENRE_FAMILIES) {
    const plan = FAMILY_PLANS[f.id];
    assert.ok(plan && plan.forms.length >= 2, `${f.id}: forms`);
    plan.forms.forEach((form) => check(form, f.id));
  }
  for (const g of GENRES) (g.plan?.forms || []).forEach((form) => check(form, g.id));
});

test("a plan names only engines, presets, scales, kits and step strings that exist", () => {
  const planned = GENRES.filter((g) => g.plan);
  assert.ok(planned.length >= 80, `rewritten genres: ${planned.length}`);
  for (const f of GENRE_FAMILIES) assert.ok(planned.some((g) => g.family === f.id), `${f.id} has a planned genre`);
  const panelKeys = new Set(sb.describeEngines().flatMap((e) => JSON.stringify(sb.describeEngine(e.key).panel || {}).match(/"key":"[a-z0-9]+"/g) || []).map((k) => k.slice(7, -1)));
  assert.ok(panelKeys.has("gtmute") && panelKeys.has("sbaccent"));
  const voiceOk = (spec, where) => {
    const { engine, preset } = parseVoice(spec);
    const e = sb.resolveEngine(engine);
    assert.equal(e.key, engine, `${where}: ${engine} is spelled as its key`);
    if (preset) {
      const names = sb.describeEngine(e.key).presets.map((x) => x.name);
      assert.ok(names.includes(preset), `${where}: ${engine} has no preset ${JSON.stringify(preset)} (${names.join(", ")})`);
    }
  };
  const proseOk = (text, where, steps = 16) => {
    for (const m of text.matchAll(/`([^`]+)`/g)) {
      assert.equal(sb.parseSteps(m[1]).steps.length, steps, `${where}: \`${m[1]}\` is ${steps} steps`);
    }
    for (const m of text.matchAll(/\b(?:dm|plaits|inst|wt):[\w-]+/g)) sb.resolveEngine(m[0]);
    // A panel control named in prose (sngbite, gtmute, sbaccent) is a real one.
    for (const m of text.matchAll(/\b(?:sng|sge|hlo|lnc|ldr|drn|gt|sb)[a-z0-9]{3,}\b/g)) {
      assert.ok(panelKeys.has(m[0]), `${where}: no control ${m[0]}`);
    }
  };
  const samples = new Set(sb.BUNDLED_SAMPLE_LIST.map((x) => x.label));
  const kits = new Set(sb.BUNDLED_SAMPLE_LIST.map((x) => x.kit));
  for (const [name, text] of Object.entries(KITS)) {
    proseOk(text, `kit ${name}`);
    const listed = /\(([^)]*)\)/.exec(text)?.[1].split(", ") || [];
    for (const item of listed) if (!item.includes(":")) assert.ok(samples.has(item), `kit ${name}: no sample ${item}`);
    if (/acoustic kit/.test(text)) assert.ok(kits.has(name), `kit ${name}: no such acoustic kit`);
  }
  for (const g of planned) {
    const p = g.plan;
    for (const k of p.kits || []) assert.ok(KITS[k], `${g.id}: kit ${k}`);
    // A genre may have no drums at all (ambient); one that has them has a choice.
    if (p.drums) assert.ok(p.drums.length >= 2 && p.kits?.length, `${g.id}: drum variants and a kit`);
    for (const d of p.drums || []) {
      for (const [role, str] of Object.entries(d)) {
        assert.equal(str.length, p.steps || 16, `${g.id}: ${role} ${str}`);
        assert.ok(sb.parseSteps(str).steps.some(Boolean), `${g.id}: ${role} has a hit`);
      }
    }
    const pools = { ...p.core, ...(p.optional || {}) };
    assert.equal(Object.keys(pools).length, Object.keys(p.core).length + Object.keys(p.optional || {}).length, `${g.id}: a role is core or optional`);
    for (const [role, pool] of Object.entries(pools)) {
      assert.ok(pool.length >= 1, `${g.id}: ${role}`);
      pool.forEach((spec) => voiceOk(spec, `${g.id} ${role}`));
    }
    if (p.extras) assert.ok(p.extras[0] <= p.extras[1] && p.extras[1] <= Object.keys(p.optional || {}).length, `${g.id}: extras`);
    assert.ok(p.harmony.length >= 3 && p.moves.length >= 4 && p.avoid.length >= 2, `${g.id}: pools`);
    for (const h of p.harmony) {
      const cut = h.indexOf(": ");
      assert.ok(cut > 0, `${g.id}: harmony ${h} names its scale`);
      for (const sc of h.slice(0, cut).split("/")) assert.ok(sb.SCALE_NAMES.includes(sc), `${g.id}: scale ${sc}`);
    }
    for (const text of [...(p.bass || []), ...p.harmony, ...p.moves, ...p.avoid]) proseOk(text, g.id, p.steps || 16);
    // A grid of its own: the step strings are whole bars of it, and the
    // prompt says how to set it up.
    if (p.eighths || p.meter) {
      const [num, den] = (p.meter || "4/4").split("/").map(Number);
      const bar = (num * 16) / den / (p.eighths ? 2 : 1);
      assert.ok(Number.isInteger(bar) && Number.isInteger((p.steps || 16) / bar), `${g.id}: ${p.steps || 16} steps is whole bars of ${bar}`);
      const text = genrePrompt(g, "", 5);
      if (p.eighths) assert.match(text, /speed 0\.5/, `${g.id}: the prompt sets the grid`);
      if (p.meter) { assert.match(text, new RegExp(`It is in ${p.meter}`)); sb.setMeter(sb.newSong(), 0, p.meter); }
    } else assert.equal(p.steps || 16, 16, `${g.id}: sixteen steps unless the grid says otherwise`);
    // A move tagged with a part is only drawn with it, and two are always there to draw.
    const tagged = p.moves.map((m) => /^\[([^\]]+)\] /.exec(m)?.[1]).filter(Boolean);
    for (const role of tagged) assert.ok(p.optional?.[role], `${g.id}: a move needs [${role}], which is no optional part`);
    assert.ok(p.moves.length - tagged.length >= 2, `${g.id}: two moves that need no optional part`);
    for (let seed = 1; seed <= 40; seed++) {
      const r = rollGenre(g, seed);
      assert.equal(r.moves.length, 2, `${g.id}: two moves`);
      const roles = new Set(r.voices.map((v) => v.role));
      for (const m of r.moves) {
        assert.doesNotMatch(m, /^\[/, `${g.id}: the tag is not sent`);
        const src = p.moves.find((x) => x.endsWith(m));
        const need = /^\[([^\]]+)\] /.exec(src)?.[1];
        if (need) assert.ok(roles.has(need), `${g.id}: "${m}" without ${need}`);
      }
    }
    for (const a of p.angles || []) assert.ok(a, `${g.id}: angle`);
    // What the dice say is a song the builder takes.
    for (let seed = 1; seed <= 20; seed++) {
      const r = rollGenre(g, seed);
      const song = sb.newSong({ bpm: r.bpm, swing: r.swing || 0, scale: { root: r.root, mode: r.scale } });
      r.voices.forEach((v, i) => {
        sb.addTrack(song, { engine: v.engine, name: v.role });
        if (v.preset) sb.applyPreset(song, i, v.preset);
      });
    }
  }
});

test("the genre tools list, find and roll a brief without touching the song", () => {
  const tool = (name) => TOOLS.find((t) => t.name === name).handler;
  const ctx = { song: sb.newSong({ bpm: 111 }), songName: "x" };
  const before = JSON.stringify(ctx.song);
  const all = tool("list_genres")(ctx, {});
  assert.equal(all.length, GENRES.length);
  assert.ok(all.every((g) => g.planned), "every genre has a plan");
  assert.ok(tool("list_genres")(ctx, { family: "bass" }).every((g) => g.family === "bass"));
  assert.equal(tool("list_genres")(ctx, { query: "ukg" })[0].id, "garage");
  assert.throws(() => tool("list_genres")(ctx, { family: "nope" }), /unknown family/);
  const a = tool("genre_brief")(ctx, { genre: "techno", seed: 7 });
  assert.equal(a.brief, genrePrompt(genreById("techno"), "", 7));
  assert.deepEqual(tool("genre_brief")(ctx, { genre: "techno", seed: 7 }), a);
  assert.equal(tool("genre_brief")(ctx, { genre: "drum and bass", seed: 7 }).genre, "dnb");
  assert.match(tool("genre_brief")(ctx, { genre: "acid", seed: 2, extra: "no claps" }).brief, /wins over anything above: no claps$/);
  const rolled = tool("genre_brief")(ctx, { genre: "house" });
  assert.equal(rolled.brief, genrePrompt(genreById("house"), "", rolled.seed));
  assert.throws(() => tool("genre_brief")(ctx, { genre: "zzzz" }), /no genre matches/);
  assert.equal(JSON.stringify(ctx.song), before);
});

test("a genre with no drums says so, and rolls no kit", () => {
  const g = genreById("ambient");
  for (let seed = 1; seed <= 30; seed++) {
    const r = rollGenre(g, seed);
    assert.equal(r.drums, undefined);
    assert.equal(r.kit, undefined);
    const p = genrePrompt(g, "", seed);
    assert.match(p, /No drum kit/);
    assert.doesNotMatch(p, /- Drums:/);
  }
});

test("each part of a build is moved off its preset, a low part from its own pool", () => {
  const { LOW_SHAPES, VOICE_SHAPES } = genres;
  let seen = 0;
  const used = new Set();
  for (const g of genres.GENRES) {
    for (const seed of [1, 2, 3]) {
      const roll = genres.rollGenre(g, seed);
      for (const v of roll.voices || []) {
        if (g.id === "chiptune") { assert.equal(v.shape, undefined); continue; }
        const pool = /bass|sub/.test(v.role) ? LOW_SHAPES : null;
        assert.ok((pool || [...LOW_SHAPES, ...VOICE_SHAPES]).includes(v.shape), `${g.id} ${v.role}`);
        assert.equal(genres.rollGenre(g, seed).voices.find((o) => o.role === v.role).shape, v.shape);
        used.add(v.shape); seen++;
      }
    }
  }
  assert.ok(seen > 500);
  assert.equal(used.size, LOW_SHAPES.length + VOICE_SHAPES.length, "every move is reachable");
  const g = genres.genreById("dub-techno");
  const prompt = genres.genrePrompt(g, "", 18);
  // the move is a lean on a patch built by hand, not a step off a preset
  assert.match(prompt, /a patch you build yourself/);
  assert.match(prompt, /Lean it /);
  assert.doesNotMatch(genres.genrePrompt(genres.genreById("chiptune"), "", 3), /Lean it /);
});

test("a bar keeps its backbone and takes its other lines from the pool", () => {
  for (const g of GENRES) {
    if (!g.plan?.drums?.length) continue;
    for (const seed of [1, 2, 3, 4]) {
      const r = rollGenre(g, seed);
      const base = g.plan.drums[r.drumsBase];
      for (const [role, line] of Object.entries(r.drums)) {
        if (/kick|snare|clap/.test(role)) assert.equal(line, base[role], `${g.id}: ${role} is the base bar's`);
        else assert.ok(g.plan.drums.some((d) => d[role] === line), `${g.id}: ${role} is from the pool`);
      }
      for (const role of Object.keys(base)) assert.ok(role in r.drums, `${g.id}: ${role} kept`);
      assert.ok(Object.keys(r.drums).length <= Object.keys(base).length + 1);
    }
  }
});

test("a build's tune, room and name are the roll's, and the brief's bars stay out", () => {
  let hooks = 0;
  for (const g of GENRES) {
    const r = rollGenre(g, 9);
    const p = genrePrompt(g, "", 9);
    if (!r.voices) continue;
    assert.ok(genres.ROOMS.includes(r.room));
    assert.ok(genres.EVOLVES.includes(r.evolve));
    assert.match(p, /How a section changes while it repeats, this time: /);
    assert.match(p, /name it for this build/);
    // The brief's own step strings stay out of a planned build: the roll's are its bars.
    const feel = p.split("\n").find((l) => l.startsWith("The genre, for its feel:"));
    assert.ok(feel && !feel.includes("`"), g.id);
    if (!r.hook) continue;
    hooks++;
    assert.ok(r.voices.some((v) => v.role === r.hook.role));
    if (r.hook.rhythm) {
      assert.equal(r.hook.rhythm.length, r.steps, g.id);
      assert.match(r.hook.rhythm, /^[x._]+$/);
      assert.match(r.hook.rhythm, /x/);
      // said in words: the steps themselves are never sent
      assert.ok(!p.includes(r.hook.rhythm), g.id);
      assert.match(p, /rhythm( this time)?: /, g.id);
    }
    if (r.hook.contour) assert.ok(genres.CONTOURS.includes(r.hook.contour) && genres.PHRASES.includes(r.hook.phrase));
  }
  assert.ok(hooks > 140, `hooks: ${hooks}`);
});

test("the next seed of a genre is the one least like its last builds", () => {
  const g = genreById("industrial-techno");
  let n = 1;
  const rand = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return n / 4294967296; };
  const same = (a, b) => (a.drumsBase === b.drumsBase ? 1 : 0) + (a.harmony === b.harmony ? 1 : 0) + (a.voices[0].how === b.voices[0].how ? 1 : 0);
  let fresh = 0, plain = 0;
  for (let i = 0; i < 200; i++) {
    const last = 1 + Math.floor(rand() * 1e9);
    fresh += same(rollGenre(g, genres.freshSeed(g, [last], rand)), rollGenre(g, last));
    plain += same(rollGenre(g, 1 + Math.floor(rand() * 1e9)), rollGenre(g, last));
  }
  assert.ok(fresh < plain / 4, `shared picks: ${fresh} against ${plain} by chance`);
  assert.ok(genres.freshSeed(g, [], rand) > 0);
});

test("a part's pool is widened with the kin of what its plan named", () => {
  const seen = new Set();
  for (const group of genres.KIN) {
    assert.ok(group.length > 1);
    for (const spec of group) {
      assert.ok(!seen.has(spec), `${spec} is in one group`);
      seen.add(spec);
      const { engine, preset } = parseVoice(spec);
      assert.equal(sb.resolveEngine(engine).key, engine, spec);
      if (preset) assert.ok(sb.describeEngine(engine).presets.some((x) => x.name === preset), spec);
    }
  }
  assert.deepEqual(genres.widenPool(["dm:silverbox"]), ["dm:silverbox"]);
  assert.deepEqual(genres.widenPool(["dm:tines", "dm:hexop/organ"]), ["dm:tines", "dm:hexop/organ", "dm:hexop/e.piano"]);
  // Industrial techno's bed was the drone in every build.
  const g = genreById("industrial-techno");
  const beds = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const v = rollGenre(g, seed).voices.find((x) => x.role === "bed");
    beds.add(v.engine + "/" + v.preset);
  }
  assert.ok(beds.has("dm:ladder/noise pad") && beds.has("dm:drone/bit swarm") && beds.size === 5, [...beds].join());
  // Every rolled voice is in its part's widened pool, whatever the genre.
  for (const p of GENRES) {
    const pools = { ...p.plan.core, ...(p.plan.optional || {}) };
    for (const v of rollGenre(p, 5).voices) {
      const spec = v.preset ? `${v.engine}/${v.preset}` : v.engine;
      assert.ok(genres.widenPool(pools[v.role]).includes(spec), `${p.id} ${v.role}: ${spec}`);
    }
  }
});

test("every genre's prompt, with a long note, fits what the compose route takes", async () => {
  const { MAX_MESSAGE_CHARS } = await import("../lib/composeJobs.js");
  const note = "x".repeat(2000);
  for (const g of GENRES) {
    for (let seed = 1; seed <= 25; seed++) {
      const n = genrePrompt(g, note, seed).length;
      assert.ok(n <= MAX_MESSAGE_CHARS, `${g.id} seed ${seed}: ${n} characters`);
    }
  }
});

test("no build is sent a literal pattern: rhythms go as words", () => {
  for (const g of GENRES) for (const seed of [1, 2, 3, 4, 5]) {
    const p = genrePrompt(g, "", seed);
    assert.ok(!p.includes("`"), `${g.id} #${seed}: a backticked string`);
    assert.doesNotMatch(p, /[xXo._]{8,}/, `${g.id} #${seed}: a step string`);
    const r = rollGenre(g, seed);
    if (r.drums) assert.match(p, /- Drums: .*for you to write as steps/, g.id);
  }
});

test("a rhythm is said by where it sits, not step by step", () => {
  const w = genres.rhythmWords;
  assert.equal(w("x...x...x...x..."), "on every beat");
  assert.equal(w("....x.......x..."), "on beats 2 and 4");
  assert.equal(w("........x......."), "on beat 3");
  assert.equal(w("..x...x...x...x."), "on every offbeat");
  assert.equal(w("x.x.x.x.x.x.x.x."), "in straight eighths");
  assert.equal(w("xxxxxxxxxxxxxxxx"), "on every step");
  assert.equal(w("x.........x....."), "on beat 1, and one more off the beat");
  assert.match(w("X..x.x_.X.x...x_"), /^about six hits a bar, syncopated, starting on the one, with accents and held notes$/);
  assert.match(w("..xo..xo..xo..xo"), /off the beat, the one left empty, with ghost notes/);
  // other grids: an eighth-note grid, a compound meter
  assert.equal(w("x.x.x.x.x.x.x.x.", { bar: 8, beat: 2 }), "on every beat");
  assert.equal(w("x..x..x..x..", { bar: 12, beat: 3 }), "on every beat");
  assert.equal(w("................"), "silent");
  // two different bars never share a sentence that would rebuild either
  assert.equal(w("x..x..x...x.x..."), w("x..x..x..x..x..."));
});

test("every build asks for hand-built sounds and names no preset to load", () => {
  for (const g of GENRES) for (const seed of [1, 2, 3]) {
    const r = rollGenre(g, seed), p = genrePrompt(g, "", seed);
    if (!r.voices) continue;
    assert.equal(r.patches, true, g.id);
    assert.match(p, /No presets in this build/, g.id);
    assert.match(p, /Do not call apply_preset/, g.id);
    assert.doesNotMatch(p, /, preset "/, g.id);
    assert.doesNotMatch(p, /a preset is where a sound starts/, g.id);
    assert.doesNotMatch(p, /than the preset/, g.id);
  }
});

test("the genre tab asks for the genre by name only, the rest the planner's", async () => {
  const { genreAsk, genreById } = await import("../app/songs/genres.js");
  const { wantsSong } = await import("../lib/composeModels.js");
  const g = genreById("dub-techno") || (await import("../app/songs/genres.js")).GENRES[0];
  const ask = genreAsk(g, "in D minor");
  assert.ok(wantsSong(ask), "a whole song, so it is planned");
  assert.match(ask, new RegExp(`complete ${g.name} song`));
  assert.match(ask, /Also: in D minor/);
  assert.ok(!ask.includes(g.brief.slice(0, 30)), "no brief");
});
