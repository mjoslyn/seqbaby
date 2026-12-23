// The compose panel's genre picker: search or browse a genre, press build,
// and the compose turn writes a whole song in it. A genre is a name, a
// family, a usual tempo range and the aliases search knows it by: what it
// sounds like is the planner's (mcp/planner.mjs) to know, so nothing sent
// to it describes one (GENRE_BLURBS is a line for the picker's list only).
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
  G("outsider-house", "outsider house", "house", 110, 125, ["raw house","outsider"]),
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
  G("noise-techno", "noise techno", "techno", 124, 134, ["pete swanson","blown-out techno","distorted techno"]),
  G("left-field-techno", "left-field techno", "techno", 112, 130, ["leftfield techno","left field techno","outsider techno","experimental techno","abstract techno"]),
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
  G("wonky", "wonky", "bass", 80, 105, ["aquacrunk","purple sound","glitch hop"]),
  G("wave", "wave", "bass", 130, 150),
  G("witch-house", "witch house", "bass", 60, 75, ["drag","haunted house"]),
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
  G("beat-scene", "beat scene", "hiphop", 75, 100, ["la beats","los angeles beats","instrumental beats"]),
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
  G("alternative-rnb", "alternative r&b", "pop", 60, 110, ["alt r&b","alt rnb","pbr&b"]),
  G("new-jack-swing", "new jack swing", "pop", 98, 112, ["new jack","njs","jack swing","swingbeat"]),
  G("neo-soul", "neo soul", "pop", 75, 95),
  G("hyperpop", "hyperpop", "pop", 140, 170),
  G("kpop", "k-pop", "pop", 110, 130, ["kpop"]),
  G("dream-pop", "dream pop", "pop", 80, 110),
  G("indie-dance", "indie dance", "pop", 115, 125),
  G("dance-punk", "dance-punk", "pop", 115, 140, ["disco punk","dance punk","punk funk"]),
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
  G("motorik-psych", "motorik psych", "rock", 120, 165, ["motorik","kosmische rock"]),
  G("anatolian-psych", "anatolian psych", "rock", 95, 130, ["global psych","turkish psych","psych folk rock"]),
  G("heavy-psych", "heavy psych", "rock", 80, 120, ["proto metal"]),
  G("shoegaze", "shoegaze", "rock", 90, 130),
  G("noise-rock", "noise rock", "rock", 100, 170, ["noise punk"]),
  G("metal", "metal", "rock", 100, 180),
  G("doom", "doom metal", "rock", 50, 75, ["sludge"]),
  G("drone-metal", "drone metal", "rock", 40, 60, ["drone doom"]),
  G("surf", "surf rock", "rock", 140, 170),
  G("blues", "blues", "rock", 70, 120),
  G("indie", "indie rock", "rock", 110, 140),
  G("math-rock", "math rock", "rock", 110, 160),
  // soul
  G("funk", "funk", "soul", 95, 115),
  G("cinematic-soul", "cinematic soul", "soul", 70, 105, ["instrumental soul","soundtrack funk","library funk"]),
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
  G("london-jazz", "london jazz", "soul", 90, 130, ["broken beat","bruk","uk jazz"]),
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
  G("chillwave", "chillwave", "retro", 85, 115, ["glo-fi","hypnagogic pop"]),
  G("darksynth", "darksynth", "retro", 100, 130),
  G("italo", "italo disco", "retro", 115, 125),
  G("new-wave", "new wave", "retro", 120, 150),
  G("coldwave", "coldwave", "retro", 105, 135, ["minimal synth","minimal wave","darkwave"]),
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

/**
 * A line under each genre's name in the picker, for somebody who does not
 * know the name. For the eye only: the request (genreAsk) never carries it,
 * and the search does not read it.
 * @type {Record<string, string>}
 */
export const GENRE_BLURBS = {
  // house
  "house": "four on the floor, warm chords, steady",
  "deep-house": "mellow and soulful, soft pads, round bass",
  "tech-house": "stripped drums, bouncing bass, few notes",
  "acid": "a squelching 303 line over a drum machine",
  "chicago": "raw drum machines, piano stabs, jacking",
  "garage-house": "swung, gospel chords, organ bass",
  "progressive-house": "long builds, layered melodies, slow change",
  "afro-house": "hand percussion, chants, a rolling low end",
  "french-house": "filtered disco loops, pumping compression",
  "lofi-house": "dusty, saturated, hazy chords, tape hiss",
  "outsider-house": "rough, foggy, homemade house",
  "minimal": "few sounds, tiny changes, clicks and space",
  // techno
  "techno": "driving kick, machine loops, hypnotic",
  "detroit": "strings and chords over 909s, futurist soul",
  "berlin": "hard, dark, relentless, built for big rooms",
  "dub-techno": "echoing chord stabs, deep sub, lots of space",
  "uk-techno": "broken kicks, heavy sub, bass music's swing",
  "hard-techno": "fast, distorted kicks, rave stabs",
  "industrial-techno": "metallic hits, noise, a pounding kick",
  "birmingham-techno": "tight grinding loops, fast and funky",
  "dark-techno": "low drones, ominous tones, slow tension",
  "rhythmic-noise": "distorted beats as the whole track, harsh",
  "industrial-hardcore": "very fast, overdriven kicks, bleak",
  "new-beat": "slow, heavy, cold synths, belgian",
  "ritual-techno": "tribal drums, chants, ceremonial dread",
  "noise-techno": "blown-out techno through a fuzz box",
  "left-field-techno": "techno bent out of shape, foggy and odd",
  "melodic-techno": "big arpeggios, emotional leads, a slow build",
  "electro": "808 breaks, robotic funk, vocoders",
  "ebm": "marching bass sequences, shouted, body music",
  // trance & hard
  "trance": "soaring leads, long breakdowns, euphoric",
  "psytrance": "fast rolling bass, twisting acid lines",
  "goa": "swirling eastern melodies over a fast pulse",
  "hardstyle": "distorted pitched kicks, anthem leads",
  "gabber": "very fast, crushed kicks, aggressive",
  "happy-hardcore": "fast breaks, piano, sugary melodies",
  "eurodance": "big synth hooks, bouncy bass, 90s pop rave",
  "hands-up": "bright supersaw hooks, offbeat bass, fast",
  // bass music
  "dubstep": "half-time drums, a huge wobbling sub",
  "brostep": "screaming mid-range bass, big drops",
  "riddim": "sparse, repetitive, chopped bass stabs",
  "future-bass": "swelling detuned chords, bright and bouncy",
  "garage": "shuffling drums, skipping hats, warm bass",
  "2-step": "skipping kicks, syncopated, light",
  "future-garage": "ghostly vocals, crackle, soft garage drums",
  "euphoric-garage": "garage drums under big uplifting chords",
  "rave-breaks": "breakbeats, hoover stabs, piano, early 90s",
  "folktronica": "acoustic sounds cut up over soft beats",
  "speed-garage": "four on the floor, warped bass, time-stretch",
  "bassline": "fast, bouncy, a rubbery lead bass",
  "grime": "cold square-wave bass, sparse 140 beats",
  "uk-funky": "syncopated house drums, soca and afro feel",
  "halftime": "drum & bass tempo at half speed, heavy",
  "wonky": "lopsided drums, huge squelchy neon synths",
  "wave": "icy pads, trap drums, melancholy",
  "witch-house": "slow trap drums, haunted synths, haze",
  // breaks & dnb
  "dnb": "fast breakbeats over a deep rolling bass",
  "liquid": "smooth chords and soul over fast breaks",
  "neurofunk": "twisted, technical bass, tight dark drums",
  "jungle": "chopped amen breaks, reggae bass, ragga",
  "jump-up": "simple, bouncy, cheeky bass hooks",
  "breakbeat": "funky broken drums and a big bass",
  "florida-breaks": "booming 808 bass under electro breaks",
  "big-beat": "loud rock-sized breaks, distorted hooks",
  "footwork": "160 bpm, stuttering toms, chopped samples",
  "breakcore": "breaks shredded at extreme speed, chaotic",
  // hip hop
  "hiphop": "dusty drum breaks, chopped samples, head-nod",
  "lofi": "jazzy chords, slow swung drums, crackle",
  "beat-scene": "drunk hip hop drums, cosmic colour",
  "miami-bass": "fast 808s, booming sub, party electro",
  "trap": "808 sub, rattling hi-hats, dark melodies",
  "drill": "sliding 808s, skittering hats, menacing",
  "phonk": "cowbell melodies, distorted 808s, gritty",
  "memphis": "lo-fi, eerie loops, heavy slow 808s",
  "cloud-rap": "dreamy washed-out pads, slow drums",
  "west-coast": "whining synth leads, funk bass, laid back",
  "jazz-rap": "upright bass, horns, swung boom bap",
  "abstract": "off-kilter beats, odd textures, leftfield",
  // pop & r&b
  "pop": "a clear hook, verse and chorus, polished",
  "synthpop": "bright synth hooks, drum machines, 80s",
  "electropop": "glossy synths, punchy drums, modern",
  "rnb": "smooth chords, slow groove, soulful",
  "alternative-rnb": "sparse beats, deep bass, floating chords",
  "new-jack-swing": "swung drum machines, stabs, late 80s r&b",
  "neo-soul": "warm keys, loose drums, jazzy harmony",
  "hyperpop": "pitched up, glitchy, maximal and sugary",
  "kpop": "sharp production, section changes, big hooks",
  "dream-pop": "hazy guitars, reverb, soft and floating",
  "indie-dance": "guitars and bass over a dance beat",
  "dance-punk": "live drums, wiry bass, cowbell",
  // rock & metal
  "rock": "guitars, bass, drums, riffs, a backbeat",
  "punk": "fast, loud, three chords, raw",
  "post-punk": "wiry guitars, a driving bass, cold",
  "psych-rock": "swirling guitars, organ, trippy jams",
  "acid-rock": "long fuzzy guitar solos, loose and loud",
  "stoner-rock": "slow heavy riffs, thick fuzz, desert groove",
  "space-rock": "repeating riffs, synth swirls, cosmic",
  "neo-psych": "modern psychedelia, phasers, dreamy hooks",
  "psych-folk": "acoustic, strange, pastoral and hazy",
  "garage-psych": "raw fuzz guitar, farfisa organ, 60s",
  "motorik-psych": "one beat that never stops, fuzz and organ",
  "anatolian-psych": "turkish melodies, fuzz guitar, funky drums",
  "heavy-psych": "loud bluesy riffs, wah, extended jams",
  "shoegaze": "walls of distorted guitar, buried melody",
  "noise-rock": "ugly riffs, pounding drums, feedback",
  "metal": "heavy palm-muted riffs, double kick",
  "doom": "very slow, crushing riffs, gloomy",
  "drone-metal": "sustained distorted chords, almost no beat",
  "surf": "twangy reverb guitar, fast picking, 60s",
  "blues": "twelve bars, bent notes, a shuffle",
  "indie": "jangly guitars, melodic, a little rough",
  "math-rock": "odd meters, tapping guitars, intricate",
  // jazz, funk & soul
  "funk": "syncopated bass, tight drums, on the one",
  "cinematic-soul": "dry drums, moody guitar, film strings",
  "disco": "four on the floor, octave bass, strings",
  "nu-disco": "disco with modern synths and a slower pulse",
  "jazz": "swing, walking bass, improvised lines",
  "bebop": "fast, complex chord changes, virtuosic",
  "hard-bop": "bluesy, driving, gospel-tinged jazz",
  "cool-jazz": "relaxed, soft tones, understated",
  "modal-jazz": "few chords, long open solos, spacious",
  "swing-big-band": "big band horns, a swung dance beat",
  "gypsy-jazz": "fast acoustic guitar, bouncing rhythm",
  "latin-jazz": "clave rhythms, congas, jazz harmony",
  "jazz-fusion": "electric, funky, fast and complex",
  "smooth-jazz": "polished, mellow, easy grooves",
  "jazz-ballad": "slow, tender, brushes and piano",
  "spiritual-jazz": "long modal vamps, searching, intense",
  "free-jazz": "no fixed chords or meter, wild",
  "nu-jazz": "jazz harmony over electronic beats",
  "london-jazz": "broken beats, dub weight, keys and horns",
  "jazz-waltz": "swing in three, lilting",
  "dixieland": "early new orleans jazz, horns all at once",
  "ragtime": "syncopated piano, jaunty, old-time",
  "acid-jazz": "funky breaks, jazz chords, organ and horns",
  "soul": "warm, heartfelt, horns and a backbeat",
  "gospel": "big chords, organ, call and response",
  "motown": "tambourine backbeat, melodic bass, 60s",
  // latin & world
  "reggaeton": "the dembow beat, sub bass, catchy hooks",
  "dembow": "fast, raw, looped dominican riddims",
  "baile-funk": "the tamborzão beat, shouted, brazilian",
  "afrobeats": "bouncy drums, bright west african pop",
  "amapiano": "log drum bass, shakers, slow-burning piano",
  "afrobeat": "long funk grooves, horns, woven guitars",
  "bossa": "soft nylon guitar, gentle syncopation",
  "samba": "fast brazilian percussion, carnival",
  "salsa": "clave, piano montunos, horns, dance",
  "cumbia": "a loping colombian shuffle, accordion",
  "flamenco": "spanish guitar, handclaps, intense",
  "bhangra": "dhol drum, punjabi melodies, energetic",
  "arabic": "maqam melodies, darbuka, strings",
  "balkan": "brass, odd meters, fast and wild",
  "kpop-trot": "80s japanese pop, funky bass, glossy chords",
  // reggae & dub
  "reggae": "offbeat guitar, deep bass, laid back",
  "dub": "stripped to bass and drums, echo, reverb",
  "dancehall": "digital riddims, a hard syncopated beat",
  "ska": "fast offbeat guitar, horns, upbeat",
  "steppers": "kick on every beat, militant deep bass",
  // synth & retro
  "synthwave": "80s film synths, gated drums, neon",
  "chillwave": "faded summer synths, tape blur, easy beat",
  "darksynth": "heavy distorted synth bass, horror mood",
  "italo": "catchy synths, drum machines, cosmic 80s",
  "new-wave": "angular guitars and synths, early 80s pop",
  "coldwave": "cold drum machines, thin synths, lonely bass",
  "chiptune": "8-bit game console sounds, fast arpeggios",
  "vaporwave": "slowed, pitched-down 80s loops, dreamy",
  "krautrock": "the motorik beat, repeating, hypnotic",
  "electro-funk": "talk box, slap bass, drum machines, 80s",
  "berlin-school": "long sequencer arpeggios, slow evolving",
  // ambient & experimental
  "ambient": "slow soft pads, no beat, atmosphere",
  "drone": "one long sustained tone, changing slowly",
  "idm": "intricate beats, odd melodies, for listening",
  "drill-n-bass": "frantic chopped breaks, playful and precise",
  "ambient-techno": "soft pads over a gentle techno pulse",
  "hazy-electronica": "wobbly tape synths, nostalgic, soft beats",
  "algorithmic-idm": "shifting generated rhythms, cold, abstract",
  "braindance": "acid lines, melodic, wonky breakbeats",
  "glitch": "clicks, cuts and digital errors as rhythm",
  "downtempo": "slow, mellow beats, warm and relaxed",
  "trip-hop": "slow breaks, smoky, dark and cinematic",
  "cinematic": "orchestral swells, tension, film score",
  "dark-ambient": "ominous drones, no beat, unsettling",
  "new-age": "gentle, bright pads, calm and meditative",
  "musique": "no rules, sound and texture first",
};

/** The picker's line for a genre, or "". @param {string} id */
export function genreBlurb(id) {
  return GENRE_BLURBS[id] || "";
}
