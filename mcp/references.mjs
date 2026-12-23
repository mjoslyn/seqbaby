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
// A genre with no list goes without.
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
    R("Container", "a drum machine and a tape deck overdriven into one snarling riff, short and frantic, noise-rock energy, blunt cuts instead of builds"),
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
  "house": [
    R("Kerri Chandler", "a kick with real weight, warm organ chords, a bass you feel more than hear"),
    R("Masters at Work", "live-feeling percussion, jazz chords, a proper song shape"),
    R("Moodymann", "a dusty looped fragment, loose drums, long moody teasing"),
    R("Nu Groove Records", "quirky New York basics, one odd synth line, dreamy pads"),
    R("DJ Koze", "warm strange little details, a melody that wanders in sideways"),
  ],
  "deep-house": [
    R("Larry Heard", "suspended chords and a tender bass, nothing in a hurry"),
    R("Theo Parrish", "rough heavy drums off the grid, a loop filtered by hand"),
    R("Prescription Records", "lush pads over tough drums, mystical and patient"),
    R("Smallville in Hamburg", "soft rounded sounds, melancholy, a slow rolling groove"),
    R("Glenn Underground", "jazz keys soloing over a disco-rooted bass"),
  ],
  "tech-house": [
    R("Mr. G", "fat low end, tiny loop, dubby stabs, endless head-nod"),
    R("Terry Francis and Wiggle", "late 90s London: deep wobbling bass, tricky percussion, trippy bleeps"),
    R("Circoloco terraces", "dry swinging drums, a talking bass, humour"),
    R("Green Velvet", "a deadpan spoken hook, one rude synth noise"),
    R("Eddie Richards", "warm and understated, bleep techno parts at house pace"),
  ],
  "garage-house": [
    R("Paradise Garage", "gospel feeling, live bass, long percussion breaks"),
    R("Todd Edwards", "vocal cut-ups as melody, sunlit chords"),
    R("Kerri Chandler", "organ, swing and heavy low end"),
    R("Blaze", "soul songwriting, rich chords, gentle drums"),
    R("MK's dubs", "a chopped voice turned into the lead riff over bright organ stabs"),
  ],
  "progressive-house": [
    R("Sasha and Digweed in the 90s", "long blended tension, breakbeats under pads, a late release"),
    R("Leftfield", "dub bass, tribal drums, cinematic scale"),
    R("Guerilla Records", "chugging bass line, trancey arpeggio, tribal percussion"),
    R("Guy J", "delicate melody, deep rolling groove, details everywhere"),
    R("Eric Prydz", "one enormous simple chord riff filtered open for minutes"),
  ],
  "afro-house": [
    R("Black Coffee", "spare drums, a mournful voice or piano, elegance"),
    R("Osunlade", "hand percussion ritual, deep bass, chant as anchor"),
    R("Culoe De Song", "sweeping drama, tribal drums, big synth swells"),
    R("Boddhi Satva", "dense heavy percussion, raw and soulful"),
    R("Rampa and Keinemusik", "a bright simple hook, dry drums, easy swing"),
  ],
  "french-house": [
    R("Daft Punk's first album", "raw drum machines, compressed filtered loops, stubborn repetition"),
    R("Thomas Bangalter's Roule", "one disco loop pumped and filtered until it becomes euphoric"),
    R("Motorbass", "hazy sampled funk, deep and stoned"),
    R("Cassius", "hip hop chops, punchy drums, playful switches"),
    R("Etienne de Crecy", "a clean dry groove, one funny hook, tight filter work"),
  ],
  "lofi-house": [
    R("DJ Seinfeld", "tape-worn breaks, a heartbroken voice, distorted hats"),
    R("Ross From Friends", "wobbly 80s melody, soft saturation, a slow build"),
    R("Mall Grab", "punchy crushed drums, hip hop attitude"),
    R("DJ Boring", "misty pads, simple drums, one spoken fragment"),
    R("L.I.E.S. Records", "harsher and uglier, hardware jams with hiss"),
  ],
  "minimal": [
    R("Ricardo Villalobos", "live tangled percussion for minutes, tiny events, wood and skin"),
    R("Robert Hood", "one riff, a drum machine, exact accents"),
    R("Perlon", "dry funky clicks, a rubber bass, dry wit"),
    R("Akufen", "the melody made of tiny cut-up slivers"),
    R("Rhadoo and the Romanian scene", "very deep soft kick, shuffling micro percussion, hypnosis"),
  ],
  "techno": [
    R("Jeff Mills", "fast precise drum machine drama, one short alarm-like riff"),
    R("Plastikman", "drum rolls and acid in a huge empty room"),
    R("Joey Beltram", "a snarling synth riff, big and simple, menacing drums"),
    R("Donato Dozzy", "liquid hypnosis, soft edges, slow psychedelic drift"),
    R("Speedy J", "industrial scale and funk, distortion shaped with care"),
  ],
  "uk-techno": [
    R("Surgeon", "off-centre percussion and bleeps with funk in them"),
    R("Warp's bleep years", "sub bass, simple test-tone melody, sparse breaks"),
    R("Livity Sound", "syncopated drums with no straight kick, dub space"),
    R("Karenn", "two people jamming on machines, rough, swinging and alive"),
    R("Luke Slater", "deep driving loops, crisp and widescreen"),
  ],
  "industrial-hardcore": [
    R("The Outside Agency", "crushed kicks in broken patterns, bleak film atmosphere"),
    R("Ophidian", "melancholy strings against brutal drums"),
    R("PCP and Marc Acardipane", "slow doom hoover, a vast echoing kick"),
    R("Manu Le Malin", "dark French severity, long tension, acid scraps"),
    R("Somniac One", "raw kick texture, groove kept inside the noise"),
  ],
  "noise-techno": [
    R("Container", "overdriven drum machine riff, frantic and short"),
    R("Prurient's techno records", "cold synth sadness under feedback"),
    R("Vatican Shadow", "grim looping drums, military tape haze"),
    R("Powell", "dry post-punk samples, awkward gaps, sarcasm"),
    R("Pete Swanson", "a techno pulse buried and fighting out of distortion"),
  ],
  "melodic-techno": [
    R("Innervisions", "warm arpeggio, patient house pulse, one emotional lead"),
    R("Tale of Us", "big minor-key drama, long breaks, a vast lead sound"),
    R("Stephan Bodzin", "a hand-turned monosynth line that sings and growls"),
    R("Border Community", "homemade, wonky and pastoral, melody in soft distortion"),
    R("Max Cooper", "tiny intricate detail, broken rhythms, awe"),
  ],
  "electro": [
    R("Drexciya", "aquatic arpeggio, 808, strange warm tune"),
    R("Kraftwerk", "perfect simple parts, each one a hook"),
    R("Dopplereffekt", "cold scientific minimalism, one stark synth line"),
    R("Bunker Records", "dirty, squatty acid electro, tape grime"),
    R("Egyptian Lover", "party 808, vocoder-like hook, handclaps"),
  ],
  "ebm": [
    R("DAF", "one sweating sequencer bass, live hard drums, nothing else"),
    R("Front 242", "martial layered percussion, sampled shouts, sci-fi tension"),
    R("Nitzer Ebb", "a chant, a bass sequence, metal hits"),
    R("Liaisons Dangereuses", "crooked sequences, dry funk, menace"),
    R("Youth Code", "hardcore punk aggression, distorted drums, short song"),
  ],
  "trance": [
    R("early Eye Q and Sven Vath", "long hypnotic journey, tribal percussion, mystic pads"),
    R("Jam & Spoon", "a gentle guitar-like pluck, huge patience"),
    R("Paul van Dyk in the 90s", "clean uplifting riffs over rolling bass"),
    R("Anjunabeats' early years", "a driving bass, gorgeous chords, one soaring lead"),
    R("Dutch trance around 1999", "a big plucked melody, a proper break, tough drums"),
  ],
  "psytrance": [
    R("Astral Projection", "layered oriental melodies, full-moon scale"),
    R("Shpongle", "dub psychedelia, world instruments, constant surprise"),
    R("Infected Mushroom", "classical melody, sudden left turns, rock drama"),
    R("Dark forest producers", "fast creaking textures, no melody, humid and eerie"),
    R("X-Dream", "slower, darker, techno-minded, mechanical groove"),
  ],
  "gabber": [
    R("Rotterdam Records", "hoover, shouted hook, drum machine through a mixer"),
    R("Neophyte", "distorted kick melody, football-terrace energy"),
    R("Euromasters", "crude, fast and funny"),
    R("Mokum Records", "breaks and rave stabs mixed into the pounding"),
    R("Casual Gabberz", "modern collage, pop fragments, hard cuts"),
  ],
  "dubstep": [
    R("Digital Mystikz", "sub bass meditation, dub echo, dread and space"),
    R("Burial", "crackle, broken shuffle, ghost voices"),
    R("Skream around 2006", "a memorable synth tune over deep bass"),
    R("Loefah", "half-time drums, almost nothing else, sheer weight"),
    R("Kode9 and Hyperdub", "sour synths, uneasy space, future dread"),
  ],
  "garage": [
    R("MJ Cole", "jazz-tinged chords, polish, swinging drums"),
    R("El-B", "dark skeletal drums, subby bass, mystery"),
    R("Wookie", "strings and heavy funk bass, soul song shape"),
    R("Todd Edwards", "vocal slivers as melody"),
    R("Zed Bias", "playful bass lines, ragga energy, tight shuffle"),
  ],
  "2-step": [
    R("Artful Dodger", "plucked string hook, crisp skipping drums, pop sense"),
    R("MJ Cole", "rich keys, delicate swing"),
    R("Horsepower Productions", "film samples, deep dub space, percussive detail"),
    R("Dem 2", "glitchy cut voices, jerky robot funk"),
    R("Steve Gurley", "crunchy intricate drums, dark bass, no waste"),
  ],
  "folktronica": [
    R("Four Tet", "harp and bells looped over jazzy sampled drums"),
    R("Caribou", "sixties melody, sunburst build, live drums"),
    R("Tunng", "creaky acoustic guitar with clicks and odd noises"),
    R("Bibio", "worn tape guitar, birdsong warmth, gentle hip hop beat"),
    R("The Books", "found speech and plucked strings as rhythm"),
  ],
  "grime": [
    R("Wiley's eskibeat", "icy square bass, huge gaps, no kick where you want one"),
    R("Dizzee Rascal's debut", "jagged, lopsided, alarm-like sounds"),
    R("Ruff Sqwad", "distorted sweeping melody, raw emotion"),
    R("Terror Danjah", "gritty bass, neat detail, r&b chords inside aggression"),
    R("Slackk and Boxed", "drumless-leaning, melodic, chilly east Asian scales"),
  ],
  "uk-funky": [
    R("Roska", "bare syncopated percussion, one bass note, a chant"),
    R("Crazy Cousinz", "sweet vocal house over broken soca drums"),
    R("Donae'o", "party call and answer, tough drums"),
    R("Ill Blu", "big rolling toms, dramatic strings"),
    R("Funkystepz", "bouncing marimba-like hook, quick fills"),
  ],
  "dnb": [
    R("Photek", "jazz drums cut with a razor, silence, tension"),
    R("Goldie's Metalheadz", "dramatic strings, metallic breaks, long form"),
    R("Andy C and Ram", "a huge simple drop, tight rolling drums"),
    R("dBridge and Exit", "half-empty, soulful, breaks implied more than played"),
    R("Krust and Full Cycle", "live jazz bass, rolling hypnotic breaks"),
  ],
  "liquid": [
    R("LTJ Bukem", "floating pads, endless breaks, underwater calm"),
    R("Calibre", "understated piano, warm sub, rainy mood"),
    R("High Contrast", "soul samples and joy, a big singalong"),
    R("Marcus Intalex", "deep, dubby, techno-minded restraint"),
    R("Hospital Records", "bright keys, bouncing bass, summery"),
  ],
  "neurofunk": [
    R("Ed Rush & Optical", "a filtered bass that talks, dark funk, stripped drums"),
    R("Noisia", "surgical sound design, a new bass sound each phrase"),
    R("Black Sun Empire", "slow-turning menace, driving techstep pulse"),
    R("Phace", "dry, mechanical, twitchy detail"),
    R("Konflict", "cold relentless riff, sci-fi dread"),
  ],
  "jungle": [
    R("Remarc", "breaks chopped to splinters, ragga shouts"),
    R("Foul Play", "sweet melody and tearing breaks together"),
    R("Omni Trio", "piano rush, sunrise strings, tidy breaks"),
    R("Congo Natty", "roots reggae bass and samples, conscious energy"),
    R("Source Direct", "cold atmosphere, intricate drums, long suspense"),
  ],
  "breakbeat": [
    R("Adam Freeland", "tough electro bass, crisp breaks, late-night edge"),
    R("Plump DJs", "squelching funk, bright party riffs"),
    R("Hybrid", "orchestra and trance scale over breaks"),
    R("Stanton Warriors", "garage swing, bouncing bass, chopped voices"),
    R("Shut Up and Dance", "raw fast hip hop breaks, no polish"),
  ],
  "florida-breaks": [
    R("DJ Icey", "funky electro bass, neat 808, party cuts"),
    R("Rabbit in the Moon", "psychedelic long-form drama, tribal and acid"),
    R("Jackal & Hyde", "electro toughness, vocoder-like hook"),
    R("Baby Anne", "bass-heavy, fast fills, acid riffs"),
    R("Friction & Spice", "bright rave chords over rolling breaks"),
  ],
  "big-beat": [
    R("The Chemical Brothers", "huge distorted drums, siren riffs, a psychedelic break"),
    R("Fatboy Slim", "two samples and a grin, constant fills"),
    R("Propellerheads", "spy-film bass and organ, live funk drums"),
    R("The Crystal Method", "gritty synth riff, desert-road drive"),
    R("Bentley Rhythm Ace", "junk-shop samples, clowning, clattering breaks"),
  ],
  "footwork": [
    R("RP Boo", "rough off-kilter voices, sparse drums, tension"),
    R("DJ Rashad", "soul chords, chopped voice, racing toms, tenderness"),
    R("Jlin", "no samples, sharp dark percussion as the whole piece"),
    R("Traxman", "dusty loops from anywhere, humour"),
    R("DJ Spinn", "rolling 808 patterns, a smooth r&b feel"),
  ],
  "breakcore": [
    R("Venetian Snares", "odd meters, orchestral strings, shredded breaks"),
    R("Igorrr", "baroque and metal collisions, sudden silence"),
    R("Bong-Ra", "doom and ragga weight, brutal breaks"),
    R("Shitmat", "absurd pop samples, hectic jokes"),
    R("Machine Girl", "rave and hardcore punk speed, bright chaos"),
  ],
  "hiphop": [
    R("DJ Premier", "two chopped notes and a hard snare, scratched hook"),
    R("Pete Rock", "horn swells, filtered bass, warm swing"),
    R("J Dilla", "drums that lean late, a loop flipped strangely"),
    R("RZA", "detuned strings and piano, grime, empty space"),
    R("Marley Marl", "a crunching drum break and one blast of funk"),
  ],
  "lofi": [
    R("Nujabes", "jazz piano, flowing melody, graceful drums"),
    R("J Dilla's Donuts", "short restless loops, soul fragments"),
    R("Madlib", "smoky jazz dust, uneven edges"),
    R("Knxwledge", "r&b slivers, tape speed shifts, brevity"),
    R("Fat Jon", "calm electric keys, crisp drums, space"),
  ],
  "trap": [
    R("Lex Luger", "orchestral menace, brass stabs, rapid hats"),
    R("Zaytoven", "church piano and organ, loose played melody"),
    R("Metro Boomin", "dark minor loop, clean mix, careful gaps"),
    R("Shawty Redd", "horror-film synth, slow heavy 808"),
    R("Pi'erre Bourne", "bright video-game synths, floating chords, light drums"),
  ],
  "drill": [
    R("Young Chop", "tolling bells, militant snares, bleak"),
    R("808Melo", "sliding bass as the lead, ghostly voice samples"),
    R("AXL Beats", "skittering offset hats, grand strings"),
    R("67 and early UK drill", "cold sparse melody, murky slides"),
    R("M1onthebeat", "elegant plucked melody, hard syncopation"),
  ],
  "memphis": [
    R("Gangsta Pat", "live-feeling funk bass, whining lead, slow swagger"),
    R("Three 6 Mafia", "horror keys, chant hook, distorted 808"),
    R("DJ Squeeky", "cowbell melody, rattling hats, tape hiss"),
    R("DJ Zirk", "eerie one-finger tune, raw loops"),
    R("Tommy Wright III", "fast hats, crude recording, menace"),
  ],
  "abstract": [
    R("Company Flow", "broken dense drums, sci-fi murk"),
    R("Flying Lotus", "clouds of harps and sidechained dust, drunk rhythm"),
    R("DJ Krush", "sparse smoky drums, a lone breathy melody"),
    R("cLOUDDEAD", "drifting organ haze, drums that come and go"),
    R("Madvillain", "short odd loops, comic-book oddness"),
  ],
  "synthpop": [
    R("early Depeche Mode", "several tiny interlocking synth lines, no chords"),
    R("Yazoo", "a cold sequence against a warm soulful tune"),
    R("The Human League around 1981", "big plain hooks, drum machine drama"),
    R("Pet Shop Boys", "disco pulse, wistful chords, dry wit"),
    R("Yellow Magic Orchestra", "exotic clean melodies, precise funk"),
  ],
  "neo-soul": [
    R("D'Angelo's Voodoo", "drums dragging behind the bass, everything low and close"),
    R("Erykah Badu", "jazz chords, a lazy loop, plenty of air"),
    R("Jill Scott and A Touch of Jazz", "electric piano, live crisp drums, warmth"),
    R("Hiatus Kaiyote", "shifting meters, twisting chords, sudden turns"),
    R("Slum Village", "a filtered bass and a claps-behind-the-beat loop"),
  ],
  "dream-pop": [
    R("Cocteau Twins", "chorused shimmering guitars, a drum machine, bliss"),
    R("Beach House", "slow organ arpeggio, simple drum box, ache"),
    R("Slowdive", "washes that hide the tune inside"),
    R("Mazzy Star", "sleepy acoustic strum, slide guitar, near stillness"),
    R("A.R. Kane", "dub space, feedback and sweetness"),
  ],
  "psych-rock": [
    R("early Pink Floyd", "organ swirl, echoing slide, a long free middle"),
    R("13th Floor Elevators", "garage drive with a bubbling odd noise running through"),
    R("Can", "a circular drum groove, everyone else drifting over it"),
    R("Jimi Hendrix's studio side", "backwards guitar, panning, liquid lead"),
    R("The Zombies", "baroque keys, minor-key elegance"),
  ],
  "neo-psych": [
    R("Tame Impala", "compressed huge drums, phased synths, a sweet tune"),
    R("Spacemen 3", "one chord, tremolo and drone organ, rising slowly"),
    R("The Brian Jonestown Massacre", "jangling layers, tambourine, a lazy loop"),
    R("Animal Collective", "overlapping loops, watery noise, joy"),
    R("Broadcast", "library-music keys, crisp jazz drums, eerie calm"),
  ],
  "heavy-psych": [
    R("Blue Cheer", "blown amps, crude blues riff, no subtlety"),
    R("Earthless", "endless soloing over a galloping rhythm section"),
    R("Boris", "slab riffs into bright noise, extremes of level"),
    R("Hawkwind", "a motor riff with electronic swoops over it"),
    R("Colour Haze", "warm clean passages blooming into fuzz"),
  ],
  "shoegaze": [
    R("My Bloody Valentine", "chords bent out of tune, buried tune, soft drums"),
    R("Ride", "jangle and rush, active live drums"),
    R("Slowdive", "slow oceanic reverb, sorrow"),
    R("Swirlies", "lo-fi noise, odd stops, tape fragments"),
    R("Lush", "bright chiming chords, pop shape"),
  ],
  "krautrock": [
    R("Neu!", "one steady motorik beat, open chords, horizon"),
    R("Can", "hypnotic funk drums, sparse bass, strange events"),
    R("Cluster", "gentle malfunctioning electronics, pastoral loops"),
    R("Harmonia", "drum box, guitar and keys weaving, sunny haze"),
    R("Faust", "abrupt collage, humour, noise beside folk song"),
  ],
  "funk": [
    R("James Brown's band", "everything on the one, guitar scratch, horn punctuation"),
    R("The Meters", "dry syncopated drums, lean organ and guitar, gaps"),
    R("Parliament", "fat synth bass, layered chants, party sprawl"),
    R("Sly Stone's drum machine record", "murky, muted, intimate, lazy pulse"),
    R("Zapp", "vocoder-like lead, handclaps, thick synth bass"),
  ],
  "disco": [
    R("Chic", "chopping clean guitar, a singing bass, strings in short phrases"),
    R("Giorgio Moroder", "a pulsing sequenced bass, hypnotic length"),
    R("Larry Levan's mixes", "dubbed-out breakdowns, percussion, tease"),
    R("Philadelphia International", "lush strings, galloping hats, a real song"),
    R("Arthur Russell", "loose, strange, playful, cello and echo"),
  ],
  "bebop": [
    R("Charlie Parker", "racing angular head, blues underneath"),
    R("Thelonious Monk", "wrong-sounding right notes, silence, crooked rhythm"),
    R("Dizzy Gillespie", "Latin rhythm under a bold unison tune"),
    R("Bud Powell", "right-hand torrents, spare left-hand stabs"),
    R("Max Roach", "melodic drums, conversation with the soloist"),
  ],
  "modal-jazz": [
    R("Miles Davis around 1959", "two chords, space, a cool short theme"),
    R("John Coltrane's quartet", "rolling triplet drums, a drone, intensity rising"),
    R("Herbie Hancock's Blue Note years", "floating suspended chords, sea-like motion"),
    R("McCoy Tyner", "open fifths and fourths, pentatonic power"),
    R("Wayne Shorter", "riddling melody, uneasy sweet harmony"),
  ],
  "jazz-fusion": [
    R("Weather Report", "a singing bass lead, synth colours, no clear soloist"),
    R("Herbie Hancock's Headhunters", "clavinet-like funk riff, long groove"),
    R("Mahavishnu Orchestra", "odd meters at full speed, unison lines"),
    R("Return to Forever", "bright Latin keys, quick turns"),
    R("Miles Davis's electric bands", "murky two-chord vamp, stabs from the dark"),
  ],
  "dub": [
    R("King Tubby", "drum and bass alone, sudden echo throws, filter sweeps"),
    R("Lee Perry", "swampy layers, odd noises, thick phasing"),
    R("Scientist", "clean crisp drums, playful effects, deep space"),
    R("Augustus Pablo", "a lonely melodica-like tune in a minor key"),
    R("On-U Sound", "industrial percussion, heavy treatment, collage"),
  ],
  "afrobeat": [
    R("Fela Kuti", "interlocking guitars, long horn theme, a slow build"),
    R("Tony Allen", "the drums lead: restless, light, conversational"),
    R("Antibalas", "tight horns, tough modern drive"),
    R("Ebo Taylor", "highlife sweetness, guitar melody, warm horns"),
    R("William Onyeabor", "homemade synth lines over steady funk"),
  ],
  "amapiano": [
    R("Kabza De Small", "rolling log-drum melody, jazz keys, patience"),
    R("DJ Maphorisa", "a big hook, polished percussion"),
    R("Vigro Deep", "darker, heavier log drum, sparse chords"),
    R("Kelvin Momo", "slow private-school soul, deep chords, softness"),
    R("MFR Souls", "shaker groove, wistful pads, simple tune"),
  ],
  "synthwave": [
    R("Kavinsky", "slow night-drive riff, big gated drums"),
    R("Com Truise", "crunchy woozy chords, chopped slow funk"),
    R("Perturbator", "aggressive distorted bass, horror and speed"),
    R("Timecop1983", "soft romantic pads, gentle arpeggio"),
    R("John Carpenter", "a stark repeated pattern, pulse and dread"),
  ],
  "italo": [
    R("Giorgio Moroder", "galloping bass sequence, sleek tension"),
    R("Alexander Robotnick", "dry, wry, one rude acid-like bass"),
    R("Klein + M.B.O.", "bare drum machine groove, one bright riff"),
    R("Mr. Flagio", "vocoder-like hook, spacey sequence"),
    R("Casco", "dreamy bells, heroic lead, wide-eyed"),
  ],
  "ambient": [
    R("Brian Eno", "a few loops of different lengths drifting past each other"),
    R("Hiroshi Yoshimura", "clear small notes, water, daylight"),
    R("Stars of the Lid", "swells with no attack, orchestral hush"),
    R("Aphex Twin's ambient side", "dark tones and one half-heard tune"),
    R("Gas", "a forest of strings with a muffled pulse far below"),
  ],
  "ambient-techno": [
    R("The Orb", "dub bass, found voices, sprawling humour"),
    R("Global Communication", "slow soulful pads, clean soft drums, tenderness"),
    R("The Black Dog", "odd meters, eastern scales, quiet intricacy"),
    R("Biosphere", "cold air, sparse sequence, distant pulse"),
    R("Pete Namlook", "long analog drift, one sequence evolving"),
  ],
  "hazy-electronica": [
    R("Boards of Canada", "detuned chords, dusty drums, childhood unease"),
    R("Tycho", "clean plucked melody, sunlit guitar, steady lift"),
    R("Casino Versus Japan", "fogged warm loops, simple beats"),
    R("Ghost Box Records", "library-music tunes, eerie public-information cheer"),
    R("Ulrich Schnauss", "dense shimmering layers, big yearning chords"),
  ],
  "algorithmic-idm": [
    R("Autechre", "patterns rewriting themselves, tactile metal, hidden groove"),
    R("Mark Fell", "a stuttering chord and clap, timing as the subject"),
    R("Gescom", "dirty electro broken into pieces"),
    R("Richard Devine", "hyper-detailed tiny events, constant motion"),
    R("Curtis Roads", "clouds of particles forming gestures"),
  ],
  "glitch": [
    R("Oval", "skipping-disc loops turned into soft chords"),
    R("Alva Noto", "sine tones, clicks, exact grid, black and white"),
    R("Fennesz", "a melody inside sheets of digital noise"),
    R("Jan Jelinek", "jazz crumbs looped into warm haze"),
    R("Pole", "crackle as percussion over slow dub bass"),
  ],
  "trip-hop": [
    R("Massive Attack", "slow heavy bass, sparse dread, space for a voice"),
    R("Portishead", "spy-film minor chords, scratchy drums, theremin-like lead"),
    R("Tricky", "claustrophobic loops, mutter, wrong-sounding layers"),
    R("DJ Shadow", "epic drum break collage, mournful piano"),
    R("Smith & Mighty", "dub weight, soul fragments, bare breaks"),
  ],
  "dark-ambient": [
    R("Lustmord", "immense low rumble, cavern space, no rhythm"),
    R("Thomas Koner", "frozen muffled tones, near silence"),
    R("Coil", "ritual electronics, sour melody, occult humour"),
    R("Deathprod", "worn, scratched, grieving noise loops"),
    R("Raime", "slow funeral drums, bowed metal, emptiness"),
  ],
};

const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim()} `;

/** The genre a request names, by its longest name, when it has a list. The
 *  genre tab's own request names it in its first line, and a genre in the note
 *  after it ("Also: a hard techno kick") is not the song's. */
export function referencedGenre(message) {
  const tab = /^Build a complete (.+?) song from scratch/i.exec(String(message || ""));
  const m = norm(tab ? tab[1] : message);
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
