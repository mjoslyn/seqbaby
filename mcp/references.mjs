// References: who a genre can be heard through.
//
// A genre's name alone brings back its average record. Naming one way into it
// (an artist, a label, a scene, a year) brings back a particular one, and a
// different one each time: one is drawn at random for each new song
// (drawReference), the last songs' own left out while there are others.
//
// A list is for the spread, not for the best five: each entry should pull the
// genre somewhere the others do not. `how` says what to take from it, so what
// is borrowed is an approach (drums, space, form, sound) and never a tune.
// Only the genres built most have a list; the rest go without.
//
// Pure, and tested in test/composeVariety.test.js.

import { GENRES } from "../app/songs/genres.js";

const R = (name, how) => ({ name, how });

/** @type {Record<string, {name: string, how: string}[]>} by genre id (app/songs/genres.js) */
export const REFERENCES = {
  "industrial-techno": [
    R("Perc Trax", "blunt distorted drums, dry and close, with one abrasive riff and a lot of empty space around it"),
    R("Ancient Methods", "slow heavy swing, layered percussion that sounds played on metal, a dramatic arc"),
    R("early Blawan", "rough, off-balance drums with humour in them, a groove that stumbles and recovers"),
    R("Orphx", "modular pulses locked in polyrhythm, tension built by small changes instead of drops"),
    R("Regis and Downwards", "stripped loops, a hard syncopated kick pattern, post-punk coldness"),
  ],
  "berlin": [
    R("Basic Channel", "chords dissolved in filter and echo, almost no events, the mix itself moving"),
    R("Ostgut Ton around 2008", "a dry rolling low end, patient eight-minute shapes, one eerie melodic line"),
    R("Tresor in the early 90s", "raw drum machine workouts, fast and bright, riffs played by hand"),
    R("Marcel Dettmann", "a short dark loop with grit on it, percussion doing the storytelling"),
    R("Ben Klock", "a wide, hypnotic groove, tight hats, one vocal or bell fragment used as rhythm"),
  ],
  "acid": [
    R("Phuture", "one machine line and a drum kit, the filter as the whole arrangement"),
    R("Armando", "tough jacking drums up front, a short stubborn riff, sudden mutes"),
    R("Adonis", "a bass line that walks and sings, sparse and moody, very dry"),
    R("the UK in 1988", "piano or string stabs over the squelch, breakbeat hats, euphoria"),
    R("Tin Man", "slow, sad and melodic, the acid line as a voice over soft chords"),
  ],
  "idm": [
    R("Plaid", "bright interlocking melodies in odd lengths, playful and exact"),
    R("Boards of Canada", "detuned faded chords, slow hip hop drums, tape wobble"),
    R("Autechre in the mid 90s", "cold metallic percussion as melody, patterns that mutate each pass"),
    R("Aphex Twin's ambient side", "one very simple tune, warm and slightly wrong, over quiet busy drums"),
    R("Mouse on Mars", "wet, comic, organic noises that turn out to be the groove"),
  ],
  "hard-techno": [
    R("Schranz in Frankfurt around 2000", "compressed loops, relentless filtered percussion, no melody at all"),
    R("Chris Liebing", "a wall of rolling hats and toms, tension by filter alone"),
    R("Glenn Wilson and the UK hard scene", "funky looped percussion at speed, disco energy under distortion"),
    R("the current warehouse sound", "a rave stab or trance lead over a distorted rumble kick, big breaks"),
    R("DJ Rush", "chanted energy, jacking swing, drums that almost trip over themselves"),
  ],
  "detroit": [
    R("Juan Atkins and Model 500", "electro drums, a synth bass conversation, clean science fiction"),
    R("Derrick May", "strings against furious syncopated percussion, restless and romantic"),
    R("Underground Resistance", "militant drive with a jazz chord or a string line soaring over it"),
    R("Robert Hood", "the minimum: one riff and a drum machine, everything in the accents"),
    R("Drexciya", "aquatic electro, a nervous arpeggio, a warm odd melody underneath"),
  ],
  "dub-techno": [
    R("Basic Channel", "a single chord stab and what the echo does to it, for the whole song"),
    R("Rhythm & Sound", "real dub weight: slow, huge bass, almost no hats, long silences"),
    R("Deepchord", "field-recording haze, the kick heard through a wall, endless shimmer"),
    R("Monolake", "precise clicks and glassy percussion, cool and three-dimensional"),
    R("Vladislav Delay", "the grid coming apart, drums smeared and late, chords in fragments"),
  ],
  "birmingham-techno": [
    R("Regis", "tight mean loops, shifting accents, no decoration"),
    R("Surgeon", "polyrhythmic bleeps and off-centre percussion, funk inside the noise"),
    R("Female", "rolling tribal drums, a bass that is more pressure than note"),
    R("British Murder Boys", "distortion as arrangement, abrupt cuts, a menacing half-sung hook sound"),
    R("Sandwell District", "the same hardness gone deep and melancholy, with room around it"),
  ],
  "braindance": [
    R("Ceephax Acid Crew", "cheerful 80s chords and silly fast acid, video-game speed with warmth"),
    R("Bogdan Raczynski", "childlike tunes over drums that will not sit still"),
    R("Aphex Twin's Analord records", "several acid lines talking to each other, melancholy and dry"),
    R("Luke Vibert", "squelch with hip hop swing, funky, lazy, a daft hook"),
    R("DMX Krew", "electro-pop tunefulness, neat drum machines, straight-faced romance"),
  ],
  "future-bass": [
    R("Rustie", "maximal bright synth brass, sudden stops, video-game euphoria"),
    R("Flume", "chords gated and wobbling off the grid, one broken texture as the hook"),
    R("Cashmere Cat", "delicate bells and air, drops that shrink instead of grow"),
    R("Lido", "gospel harmony, live-sounding drums, big dynamic drops in level"),
    R("early Hudson Mohawke", "lopsided drums, brassy riffs, chords stacked too high on purpose"),
  ],
  "future-garage": [
    R("Burial", "crackle, a shuffled skeleton of a beat, a pitched voice as the only light"),
    R("Mount Kimbie", "small found sounds as drums, a tune half finished on purpose"),
    R("Sepalcure", "warm house chords inside broken drums, a little sunlight"),
    R("Joy Orbison", "a rush of filtered chords and vocal chops, a joyful drop"),
    R("Synkro", "slow glassy pads, deep soft sub, nearly ambient"),
  ],
  "chicago": [
    R("Trax Records", "cheap machines pushed hard, a bass riff and a clap, rough edges left in"),
    R("Larry Heard", "deep suspended chords, a tender bass line, space"),
    R("Dance Mania", "fast raw ghetto house, two or three parts, a chant as rhythm"),
    R("Frankie Knuckles", "piano, strings and patience, a long emotional build"),
    R("Relief and Green Velvet", "one strange noise riff and tough drums, dark humour"),
  ],
  "dark-techno": [
    R("Shed", "broken drums under wide sad chords, ravey memory gone grey"),
    R("Silent Servant", "post-punk bass pulse, cold drum machine, a slow stalking pace"),
    R("Rrose", "hypnosis: one evolving tone pattern that seems to rise forever"),
    R("Terrence Dixon", "crooked minimal loops that never quite line up, lonely and small"),
    R("Oscar Mulero", "deep, bleak and precise, layers sliding against each other"),
  ],
  "euphoric-garage": [
    R("Overmono", "chopped vocal hook, tough breaky drums, one huge wistful chord change"),
    R("Bicep", "a rolling arpeggio, breakbeat, a melody that opens over minutes"),
    R("Jamie xx", "steel-drum brightness, empty space, a drop made of silence"),
    R("Four Tet's club records", "a tiny looped vocal and harp-like plucks over a plain swinging beat"),
    R("Sunday-scene UK garage around 1998", "organ bass, skipping hats, sweet chords and swing above all"),
  ],
  "hardstyle": [
    R("early Showtek", "the reverse bass groove, a dry sneering lead, simple and heavy"),
    R("Headhunterz", "a wide heroic melody, the kick tuned to follow its notes"),
    R("the early 2000s Italian scene", "hard trance leads, bouncing offbeat bass, a cheeky riff"),
    R("rawstyle", "distorted kick rolls as the hook, dissonant screeches, little melody"),
    R("Technoboy", "disco and electro touches, funk in the bass, a wink"),
  ],
  "jump-up": [
    R("DJ Hazard", "a rude simple bass riff, call and answer, drums kept plain"),
    R("Aphrodite in the 90s", "rolling warped hip hop bass, breaks with swing, a dub feel"),
    R("True Playaz", "bouncing two-note bass, tight funk drums, hip hop attitude"),
    R("Macky Gee", "a foghorn of a bass sound and very little else"),
    R("Serum", "old jungle breaks and a warm heavy bass, rough and musical"),
  ],
  "post-punk": [
    R("Joy Division", "the bass plays the tune high up, drums stiff and echoing, guitar in splinters"),
    R("Gang of Four", "dry funk, guitar as percussion, holes left everywhere"),
    R("Public Image Ltd", "dub bass over a relentless beat, metallic guitar arpeggios"),
    R("Siouxsie and the Banshees", "tom-heavy drums, flanged circling guitar, drama"),
    R("ESG", "just bass, drums and a hook, minimal and danceable"),
  ],
  "rave-breaks": [
    R("early Prodigy", "fast cut-up breaks, a cartoon riff, switches every eight bars"),
    R("Shut Up and Dance", "raw hip hop breaks sped up, heavy bass, no polish"),
    R("4hero and Reinforced", "dark stabs, pitched-up strings, breaks beginning to fragment"),
    R("Altern-8", "hoover and piano, bleeps, pure rush"),
    R("Special Request", "the same materials with modern weight, tougher and darker"),
  ],
  "rhythmic-noise": [
    R("Esplendor Geometrico", "one mechanical loop repeated until it turns tribal"),
    R("Winterkaelte", "crisp distorted drum patterns, fast and strict, noise as a snare"),
    R("Converter", "saturated massive beats with a buried mournful tone"),
    R("Pan Sonic", "pure electrical tones, sub pulses and crackle, extreme space"),
    R("Hands Productions", "danceable distortion, a clear groove, layered metal percussion"),
  ],
  "speed-garage": [
    R("Armand Van Helden", "a warped time-stretched bass drop, tough house drums, a long tease"),
    R("Tuff Jam", "smooth US garage chords and organ with a rolling bass"),
    R("187 Lockdown", "a film-sized hook, sirens and gun-finger bass"),
    R("Double 99", "chopped ragga energy, a bass that bends down, ravey rush"),
    R("Todd Edwards", "tiny vocal cut-ups woven into a melody, sunlit chords"),
  ],
};

const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim()} `;

/** The genre a request names, by its longest name, when it has a list. */
export function referencedGenre(message) {
  const m = norm(message);
  // Every genre is looked for, not only those with a list: "acid techno" must
  // not be read as some shorter name inside it.
  const hit = GENRES.filter((g) => m.includes(norm(g.name))).sort((a, b) => b.name.length - a.name.length)[0];
  return hit && REFERENCES[hit.id] ? hit.id : null;
}

/** One way into the genre asked for, or null: at random, and not one a
 *  remembered song had while there is another. */
export function drawReference(message, recent = [], random = Math.random) {
  const list = REFERENCES[referencedGenre(message)];
  if (!list) return null;
  const used = new Set((recent || []).map((s) => s?.ref).filter(Boolean));
  const left = list.filter((r) => !used.has(r.name));
  const from = left.length ? left : list;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
}
