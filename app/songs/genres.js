// The compose panel's genre picker: search or browse a genre, press build,
// and the compose turn writes a whole song in it. A genre is a name, a
// family, a usual tempo range and the aliases search knows it by: what it
// sounds like is the planner's (mcp/planner.mjs) to know, so nothing here
// describes one.
//
// No imports: pure, so test/genres.test.js pins the table and the search.

/** @typedef {{ id: string, name: string, family: string, bpm: [number, number], tags?: string[] }} Genre */

/** The filter chips, in the order they are drawn. */
export const GENRE_FAMILIES = [
  { id: "house", name: "house" },
  { id: "techno", name: "techno" },
  { id: "trance", name: "trance & hard" },
  { id: "bass", name: "bass music" },
  { id: "breaks", name: "breaks & dnb" },
  { id: "hiphop", name: "hip hop" },
  { id: "pop", name: "pop & r&b" },
  { id: "rock", name: "rock & metal" },
  { id: "soul", name: "jazz, funk & soul" },
  { id: "world", name: "latin & world" },
  { id: "reggae", name: "reggae & dub" },
  { id: "retro", name: "synth & retro" },
  { id: "ambient", name: "ambient & experimental" },
];

const G = (id, name, family, lo, hi, tags) => ({ id, name, family, bpm: [lo, hi], ...(tags ? { tags } : {}) });

/** @type {Genre[]} */
export const GENRES = [
  // house
  G("house", "house", "house", 120, 126),
  G("deep-house", "deep house", "house", 118, 124),
  G("tech-house", "tech house", "house", 124, 128),
  G("acid", "acid house", "house", 122, 130, ["303","acid"]),
  G("chicago", "chicago house", "house", 118, 126),
  G("garage-house", "garage house", "house", 118, 124),
  G("progressive-house", "progressive house", "house", 122, 128),
  G("afro-house", "afro house", "house", 118, 124),
  G("french-house", "french house", "house", 120, 126),
  G("lofi-house", "lo-fi house", "house", 116, 124),
  G("minimal", "minimal", "house", 122, 128, ["microhouse","minimal techno"]),
  // techno
  G("techno", "techno", "techno", 126, 134),
  G("detroit", "detroit techno", "techno", 124, 132),
  G("berlin", "berlin techno", "techno", 130, 138, ["warehouse"]),
  G("dub-techno", "dub techno", "techno", 118, 126),
  G("uk-techno", "uk techno", "techno", 130, 140, ["uk bass","bass techno","breakbeat techno","broken techno"]),
  G("hard-techno", "hard techno", "techno", 145, 155),
  G("industrial-techno", "industrial techno", "techno", 128, 140),
  G("birmingham-techno", "birmingham techno", "techno", 132, 142, ["regis","brum techno","loop techno"]),
  G("dark-techno", "dark techno", "techno", 124, 134, ["dungeon techno","hypnotic dark techno"]),
  G("rhythmic-noise", "rhythmic noise", "techno", 140, 160, ["power noise"]),
  G("industrial-hardcore", "industrial hardcore", "techno", 160, 190, ["industrial hardcore techno"]),
  G("new-beat", "new beat", "techno", 100, 115, ["belgian new beat"]),
  G("ritual-techno", "ritual techno", "techno", 124, 134, ["tribal industrial","occult techno"]),
  G("noise-techno", "noise techno", "techno", 124, 134, ["pete swanson","blown-out techno","outsider techno","distorted techno"]),
  G("melodic-techno", "melodic techno", "techno", 120, 126),
  G("electro", "electro", "techno", 120, 132),
  G("ebm", "ebm", "techno", 115, 130, ["body music"]),
  // trance
  G("trance", "trance", "trance", 134, 140),
  G("psytrance", "psytrance", "trance", 138, 146),
  G("goa", "goa trance", "trance", 135, 145),
  G("hardstyle", "hardstyle", "trance", 148, 155),
  G("gabber", "gabber", "trance", 160, 190, ["hardcore"]),
  G("happy-hardcore", "happy hardcore", "trance", 165, 180),
  G("eurodance", "eurodance", "trance", 130, 142),
  G("hands-up", "hands up", "trance", 138, 145),
  // bass
  G("dubstep", "dubstep", "bass", 138, 142),
  G("brostep", "brostep", "bass", 140, 150),
  G("riddim", "riddim", "bass", 140, 150),
  G("future-bass", "future bass", "bass", 140, 160),
  G("garage", "uk garage", "bass", 130, 136, ["ukg"]),
  G("2-step", "2-step", "bass", 130, 136, ["2 step","2step","two step","two-step garage","uk garage"]),
  G("future-garage", "future garage", "bass", 128, 140, ["post-dubstep","post dubstep","night bus"]),
  G("euphoric-garage", "euphoric garage", "bass", 128, 136, ["fred again","voice memo house","emotional garage","euphoric house"]),
  G("rave-breaks", "rave breaks", "bass", 128, 136, ["overmono","uk breaks","breakbeat garage","emotional breaks"]),
  G("folktronica", "folktronica", "bass", 116, 130, ["four tet","organic house","glitch folk"]),
  G("speed-garage", "speed garage", "bass", 132, 138),
  G("bassline", "bassline", "bass", 136, 142),
  G("grime", "grime", "bass", 138, 142),
  G("uk-funky", "uk funky", "bass", 128, 132),
  G("halftime", "halftime", "bass", 160, 175),
  G("wave", "wave", "bass", 130, 150),
  // breaks
  G("dnb", "drum & bass", "breaks", 170, 176, ["dnb","drum and bass"]),
  G("liquid", "liquid dnb", "breaks", 170, 176, ["liquid funk"]),
  G("neurofunk", "neurofunk", "breaks", 172, 178),
  G("jungle", "jungle", "breaks", 160, 172),
  G("jump-up", "jump up", "breaks", 172, 176),
  G("breakbeat", "breakbeat", "breaks", 125, 140, ["nu skool breaks"]),
  G("florida-breaks", "florida breaks", "breaks", 128, 136, ["miami breaks","funky breaks","florida"]),
  G("big-beat", "big beat", "breaks", 120, 140),
  G("footwork", "footwork", "breaks", 155, 165, ["juke"]),
  G("breakcore", "breakcore", "breaks", 160, 200),
  // hiphop
  G("hiphop", "boom bap", "hiphop", 86, 96, ["hip hop","90s"]),
  G("lofi", "lo-fi hip hop", "hiphop", 70, 88, ["lofi","chillhop"]),
  G("miami-bass", "miami bass", "hiphop", 125, 140, ["booty bass","miami","bass music"]),
  G("trap", "trap", "hiphop", 130, 150),
  G("drill", "drill", "hiphop", 138, 146, ["uk drill"]),
  G("phonk", "phonk", "hiphop", 130, 145),
  G("memphis", "memphis rap", "hiphop", 65, 80),
  G("cloud-rap", "cloud rap", "hiphop", 60, 80),
  G("west-coast", "g-funk", "hiphop", 88, 98, ["west coast"]),
  G("jazz-rap", "jazz rap", "hiphop", 85, 95),
  G("abstract", "abstract hip hop", "hiphop", 75, 95),
  // pop
  G("pop", "pop", "pop", 100, 128),
  G("synthpop", "synthpop", "pop", 110, 128),
  G("electropop", "electropop", "pop", 115, 130),
  G("rnb", "r&b", "pop", 65, 95, ["rnb"]),
  G("new-jack-swing", "new jack swing", "pop", 98, 112, ["new jack","njs","jack swing","swingbeat"]),
  G("neo-soul", "neo soul", "pop", 75, 95),
  G("hyperpop", "hyperpop", "pop", 140, 170),
  G("kpop", "k-pop", "pop", 110, 130, ["kpop"]),
  G("dream-pop", "dream pop", "pop", 80, 110),
  G("indie-dance", "indie dance", "pop", 115, 125),
  // rock
  G("rock", "rock", "rock", 100, 140),
  G("punk", "punk", "rock", 160, 200),
  G("post-punk", "post-punk", "rock", 120, 150),
  G("psych-rock", "psychedelic rock", "rock", 100, 130, ["psych","psychedelia","60s psych"]),
  G("acid-rock", "acid rock", "rock", 110, 140),
  G("stoner-rock", "stoner rock", "rock", 70, 110, ["stoner","desert rock"]),
  G("space-rock", "space rock", "rock", 100, 140, ["cosmic rock"]),
  G("neo-psych", "neo-psychedelia", "rock", 90, 125, ["modern psych"]),
  G("psych-folk", "psych folk", "rock", 70, 110, ["freak folk","acid folk"]),
  G("garage-psych", "garage psych", "rock", 120, 160, ["60s garage"]),
  G("heavy-psych", "heavy psych", "rock", 80, 120, ["proto metal"]),
  G("shoegaze", "shoegaze", "rock", 90, 130),
  G("metal", "metal", "rock", 100, 180),
  G("doom", "doom metal", "rock", 50, 75, ["sludge"]),
  G("drone-metal", "drone metal", "rock", 40, 60, ["drone doom"]),
  G("surf", "surf rock", "rock", 140, 170),
  G("blues", "blues", "rock", 70, 120),
  G("indie", "indie rock", "rock", 110, 140),
  G("math-rock", "math rock", "rock", 110, 160),
  // soul
  G("funk", "funk", "soul", 95, 115),
  G("disco", "disco", "soul", 112, 122),
  G("nu-disco", "nu disco", "soul", 110, 122),
  G("jazz", "jazz", "soul", 100, 180),
  G("bebop", "bebop", "soul", 180, 240, ["bop"]),
  G("hard-bop", "hard bop", "soul", 140, 200),
  G("cool-jazz", "cool jazz", "soul", 110, 150),
  G("modal-jazz", "modal jazz", "soul", 120, 160),
  G("swing-big-band", "swing", "soul", 140, 200, ["big band","swing era"]),
  G("gypsy-jazz", "gypsy jazz", "soul", 180, 240, ["manouche","django"]),
  G("latin-jazz", "latin jazz", "soul", 160, 220, ["afro-cuban jazz"]),
  G("jazz-fusion", "jazz fusion", "soul", 100, 140, ["fusion"]),
  G("smooth-jazz", "smooth jazz", "soul", 85, 105),
  G("jazz-ballad", "jazz ballad", "soul", 55, 75),
  G("spiritual-jazz", "spiritual jazz", "soul", 70, 120, ["cosmic jazz"]),
  G("free-jazz", "free jazz", "soul", 80, 240),
  G("nu-jazz", "nu jazz", "soul", 100, 125, ["electro jazz"]),
  G("jazz-waltz", "jazz waltz", "soul", 120, 180),
  G("dixieland", "dixieland", "soul", 180, 240, ["trad jazz","new orleans"]),
  G("ragtime", "ragtime", "soul", 90, 120),
  G("acid-jazz", "acid jazz", "soul", 95, 115),
  G("soul", "soul", "soul", 70, 110),
  G("gospel", "gospel", "soul", 70, 130),
  G("motown", "motown", "soul", 110, 130),
  // world
  G("reggaeton", "reggaeton", "world", 88, 98),
  G("dembow", "dembow", "world", 115, 125),
  G("baile-funk", "baile funk", "world", 128, 135, ["funk carioca"]),
  G("afrobeats", "afrobeats", "world", 98, 115),
  G("amapiano", "amapiano", "world", 110, 116),
  G("afrobeat", "afrobeat", "world", 100, 120),
  G("bossa", "bossa nova", "world", 120, 140),
  G("samba", "samba", "world", 95, 105),
  G("salsa", "salsa", "world", 160, 210),
  G("cumbia", "cumbia", "world", 85, 110),
  G("flamenco", "flamenco", "world", 90, 150),
  G("bhangra", "bhangra", "world", 90, 110),
  G("arabic", "arabic pop", "world", 90, 110),
  G("balkan", "balkan beat", "world", 120, 150),
  G("kpop-trot", "city pop", "world", 100, 120, ["citypop"]),
  // reggae
  G("reggae", "reggae", "reggae", 70, 90),
  G("dub", "dub", "reggae", 65, 85),
  G("dancehall", "dancehall", "reggae", 90, 105),
  G("ska", "ska", "reggae", 140, 180),
  G("steppers", "steppers", "reggae", 70, 80),
  // retro
  G("synthwave", "synthwave", "retro", 96, 118, ["outrun","retrowave"]),
  G("darksynth", "darksynth", "retro", 100, 130),
  G("italo", "italo disco", "retro", 115, 125),
  G("new-wave", "new wave", "retro", 120, 150),
  G("chiptune", "chiptune", "retro", 120, 180, ["8-bit","8bit"]),
  G("vaporwave", "vaporwave", "retro", 60, 90),
  G("krautrock", "krautrock", "retro", 110, 140),
  G("electro-funk", "electro funk", "retro", 100, 120),
  G("berlin-school", "berlin school", "retro", 100, 130),
  // ambient
  G("ambient", "ambient", "ambient", 60, 84),
  G("drone", "drone", "ambient", 50, 80),
  G("idm", "idm", "ambient", 90, 140, ["intelligent dance music"]),
  G("drill-n-bass", "drill 'n' bass", "ambient", 160, 190, ["drill and bass","squarepusher"]),
  G("ambient-techno", "ambient techno", "ambient", 115, 128, ["chill-out techno","the black dog"]),
  G("hazy-electronica", "hazy electronica", "ambient", 80, 100, ["hauntology","tape electronica","boards of canada"]),
  G("algorithmic-idm", "algorithmic idm", "ambient", 80, 130, ["autechre","generative idm"]),
  G("braindance", "braindance", "ambient", 120, 145, ["rephlex","acid idm"]),
  G("glitch", "glitch", "ambient", 90, 130),
  G("downtempo", "downtempo", "ambient", 80, 100, ["chillout","trip-hop"]),
  G("trip-hop", "trip hop", "ambient", 70, 95),
  G("cinematic", "cinematic", "ambient", 60, 100),
  G("dark-ambient", "dark ambient", "ambient", 50, 80),
  G("new-age", "new age", "ambient", 60, 90),
  G("musique", "experimental", "ambient", 60, 160),
];

/** A genre by id, or undefined. @param {string} id */
export function genreById(id) {
  return GENRES.find((g) => g.id === id);
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9&]+/g, " ").trim();

/**
 * Genres matching a search, best first, within a family when one is picked.
 * Ranked: the name starts with the query, then a word of the name or an
 * alias does, then the query is anywhere in the name, an alias or the family.
 * An empty query lists the family (or everything) in
 * table order.
 * @param {string} query
 * @param {string} [family] a GENRE_FAMILIES id, or "" for all
 */
export function searchGenres(query, family = "") {
  const pool = family ? GENRES.filter((g) => g.family === family) : GENRES;
  const q = norm(query);
  if (!q) return pool.slice();
  const scored = [];
  for (const g of pool) {
    const name = norm(g.name);
    const words = [name, ...(g.tags || []).map(norm)];
    const fam = norm(GENRE_FAMILIES.find((f) => f.id === g.family)?.name);
    let score = 0;
    if (name.startsWith(q)) score = 4;
    else if (words.some((w) => w.startsWith(q) || w.split(" ").some((p) => p.startsWith(q)))) score = 3;
    else if (words.some((w) => w.includes(q)) || fam.includes(q)) score = 2;
    if (score) scored.push({ g, score });
  }
  scored.sort((a, b) => b.score - a.score || a.g.name.localeCompare(b.g.name));
  return scored.map((s) => s.g);
}

/**
 * The genre tab's request: the genre's name and nothing else, with every
 * choice (tempo, key, form, instruments, parts) left to the planner
 * (mcp/planner.mjs), which brings its own knowledge of the genre.
 */
export function genreAsk(g, extra = "") {
  const more = String(extra || "").trim();
  return [
    `Build a complete ${g.name} song from scratch, replacing the tracks that are here.`,
    "Decide the tempo, key, form, instruments and every part yourself, and make it a song of its own rather than the most typical one.",
    ...(more ? [`Also: ${more}`] : []),
  ].join("\n");
}
