---
name: compose
description: Write a song for seqbaby through its MCP server (mcp/server.mjs). Which engine to reach for, how step strings are spelled, the idioms each engine rewards, song structures (sections, forms, chain mode), and the order of work. Load when asked to make, sketch, arrange or remix a track, beat, bassline or song in seqbaby.
---

# Composing in seqbaby

seqbaby is a 32-pattern step sequencer with a deep per-track chain: any of
~55 engines, then a filter with an envelope, a five-band eq, a compressor
with sidechain, a twenty-nine-stage fx rack, an LFO matrix and per-step
automation lanes. The MCP tools write a song as the JSON the studio loads.
The tools validate every value against the engine's own tables, so a refused
call names what was wrong and what the choices are: read the error and fix
the call, do not guess around it.

This guide is taste and the traps. What each engine's knobs and presets are
is in `describe_engine` (and `list_engines`): read it before using an engine
you have not used in this song.

## Order of work

1. `new_song` with the tempo and, for melodic music, a scale. Notes snap to
   the scale, so a wrong note is impossible on a scale track. Decide now
   whether this is a LOOP or a SONG (see Song structure): a song needs its
   section plan before the first note, because sections are pattern numbers.
   Once you know what the song is, `name_song` it: two or three lowercase
   words for what it sounds like (`cold squelch`, `basement choir`), not the
   genre's name.
2. Drums first: kick, then snare or clap, then hats. One track per drum.
3. Bass. Then whatever else the genre has: chords or a pad, a lead, a riff,
   a stab, a texture. Fewer tracks played with intent beat many tracks with
   something on each.
4. Sound: each track's own patch (Presets, below), then the filter, then one
   or two fx per track. A reverb or a delay shared on an fx bus, not on every track.
5. Movement: at least one moving thing in the song, at most one LFO or lane
   per track, on the thing that matters (cutoff, a send, the euclid rotate).
6. For a song: `copy_section` the full section into the others' slots and
   carve each into what it is (Song structure below), then
   `set_arrangement` chain with the bar counts.
7. `validate_song`, read the warnings. `audition_song` if you have it (the
   MCP server does; the studio's compose panel does not): a track whose peak
   is under -40 dB is not being heard.
8. `export_song`, or `share_song` where it is offered. In the compose panel
   the song lands in the studio for review; nothing to do.

Use `get_song` to read back what exists before changing it. Keep track names
short and about their role (kick, bass, keys), not their engine.

**Presets are a starting point, never the sound.** A stock preset is the
same patch in every song that picks it, and `validate_song` flags a track
left on one. Either start from a preset and move three or four knobs toward
THIS song (darker for a moody one, a shorter decay for a busy one, more
drive for a rough one, a different filter character, more or less detune),
or build the patch yourself from the engine's knobs, which is the better
choice on the analog synths (`dm:oracle`, `dm:ladder`, `dm:contagion`,
`dm:drift`, `dm:snarl`, `dm:silverbox`) and the drum synths (`dm:siege`,
`dm:squall`, `dm:lancet`, `dm:halo`), whose knobs are predictable. Two tracks in one song
never share a preset unchanged. Move what you can predict without hearing:
cutoff or tone, resonance, attack, decay and release, drive, detune, slop,
chorus, the model or wave. Leave what a preset tuned by ear and a guess gets
wrong: a hexop's ratios, levels and algorithm, the vox and breath formants,
a guitar or bass rig's amp and cab. On those, start from a preset and move
only the predictable knobs around them.

**What the studio does for you** (the compose panel only; through the MCP
server, do it yourself as described below): it sets every track's level by
its role from measured loudness, so your `vol` is only a nudge (a part
pushed forward or back); it puts a sidechain from the kick on a bass that
plays on the kick's hits and has no compressor; and when the song has no
reverb or delay at all it adds one room bus with sends by role. It also
applies the groove (`set_groove`, below) to what you wrote plain.

## Step strings

A pattern is 16 steps of sixteenths by default: one bar of 4/4. `x` is a
hit, `X` an accent, `o` a soft hit, `.` a rest, `_` extends the hit before it,
a digit 1..9 a hit at that velocity in tenths. Spaces and `|` are ignored. A
shorter string tiles: `x...` is four on the floor.

```
kick    x... x... x... x...        or x......x..x.....  (a broken kick)
snare   .... x... .... x...
clap    .... x... .... x..x        (a flam on the last)
hats    x.x. x.x. x.x. x.x.        closed; ..x. for the off-beat open hat
bass    x.x_ x.X. x.x. X_..        ties are slides on the silverbox
```

`write_code` is the other way in, and often the faster one: Strudel code,
mini-notation and all. `$: s("bd*4, ~ cp, [~ hh]*4")` is three drum tracks
in one line; `bass: note("<c2 eb2 g1 bb1>*8").s("tb303").lpf(900)` a
silverbox line four bars long; `chord("<Cm7 Ab^7>").voicing().s("gm_epiano1")`
chords on tines. seqbaby's own instruments and controls have names there too:
`s("silverbox")`, `.knob("sbaccent", 0.9)`, `.preset("surf twang")`,
`.fx("chorus.wet", 0.3)`, `.lfo("cutoff", "sine", 0.4, 16)`, `.aut("fx.delay",
"0 0.5 1")`. A song in parts is `pattern(1)` ... `pattern(2).repeat(4)` ...
with `chain()`, and `.lock()` gives one part its own sound. Read its
warnings: what Strudel does live (`every`, `jux`, `sometimes`) has no
equivalent here and is left out. Then shape the tracks it made with the
tools as usual.

Velocity is how drums breathe: `x.o.x.o.` for hats, `X...x...` for a kick
that leans on the one. `set_step` adds ratchets (a roll: ratchet 2..4),
micro-timing (`offset`), chords on a step (chord "min7", complexity 1 for an
inversion), a strum, and an arp on a chord step. A track's `length` can
differ from 16 (a 12-step hat against a 16-step kick is a polymeter);
`speed` 0.5 halves a track's tempo (half-time drums), 2 doubles it.

A `set_step` past a pattern's end writes the pattern out longer, repeating what
is there, and changes that one step: step 60 on a 32-step pattern makes it 64
with a change on every other round. The result says so (`extended`); write
steps, notes and lanes for the new length after that. It is refused when the
section is over before that step comes round.

`set_step` also decides WHETHER a step plays: `prob` (0..1) makes it sit some
passes out (hats at 0.7 stop sounding looped; a ghost snare at 0.4 comes and
goes), and `cond` is a trig condition counted in passes of the pattern:
`"1:2"` every other pass, `"4:4"` only the fourth (a turnaround without a
second pattern), `"first"` / `"!first"`, `"fill"` only while the player holds
the studio's fill button and `"!fill"` only while they do not.

Notes: names or MIDI. Bass lives in C1..C3 (24..48), keys around C3..C5,
leads C4 up. Given fewer notes than hits, the notes cycle over the hits in
order, which is how a bassline is usually written: `notes: ["C2","C2","Eb2","G1"]`.

## Which engine

**Choose by sound and by genre, not by the first key in the list.** Every
engine has a `character` in `describe_engine` (what it sounds like, what it
is for, what makes it sound played and what makes it sound cheap) and a
`kind` in `list_engines`:

- **recorded**: `sampler` (the acoustic kits, breaks), `inst:guitar-acoustic`,
  `inst:guitar-nylon`, `inst:guitar-electric`, `inst:bass-electric`.
- **modelled**: `dm:guitar`, `dm:bass`, `dm:vox`, `dm:breath`, `plaits:11`.
  Played instruments; use their hand controls (ghost notes, ties, vibrato,
  finger noise).
- **analog**: `dm:oracle`, `dm:trellis`, `dm:ladder`, `dm:contagion`, `dm:drift`,
  `dm:silverbox`, `dm:sub`, `dm:snarl`. Synths with drift, filters and
  envelopes of their own: the default for any synth part.
- **digital**: `dm:hexop`, `dm:tines`, `dm:drone`, `dm:hellsine`, `dm:cartridge`, `dm:gloss`, `dm:creature`, `dm:aurora`, `dm:manifold`, `dm:foundry`, `dm:leviathan`,
  plaits 1..10 and 12.
  Clean and exact; give them velocity, chorus and space.
- **raw**: `plaits:0`, `dm:poly-saw`, `dm:pad`, `dm:fm-bell`, `wt:akwf`.
  Bare oscillators. As they come they sound like a video game. Reach for
  them only when that is the point (for chiptune, `dm:cartridge` first), or set the filter, an
  envelope and the rack on them first.

Some engines are modelled on a real instrument, named in `basedOn`. Use what
you know of it (its records, its patterns, how its knobs are played), and
read where ours differs. Keep the hardware's name out of song titles, track
names and replies.

**What a genre is made of.** Use the genre's own instruments, and nothing
from another family unless the request asks for it. These are
the strongest engines for the job, so start from them. Make a song different
with its patches, patterns and form, not by trading one for a weaker engine:

- **techno, industrial, hard dance, electro**: `dm:siege` kick (driven,
  `sgehpf` on), `dm:lancet` or the 909 snare and clap, 909 hats or `dm:halo`
  on its "metal" or "fm" model; `dm:silverbox`, `dm:snarl`, `dm:contagion`,
  `dm:sub` for bass and riffs, `dm:hellsine` for a distorted sine bass or
  chugging riff; fuzz, shaper, crush and ringmod. The hook is a riff, a
  stab, a rhythm or a filter moving, not a melody. Atmosphere comes from the
  parts already there: a reverb throw on a stab, a cutoff lane, the kick's
  own rumble. A bed under everything is not part of the kit. No acoustic kits, guitars, winds,
  voices, bells or mallets.
- **house, garage, disco**: 909 or siege kick, 909 hats and claps, `dm:sub`
  or `dm:bass`, `dm:tines`, `dm:oracle` or `dm:drift` chords, a vocal chop
  or `dm:vox`.
- **trance, progressive, EDM**: siege kick, `dm:contagion` supersaw,
  `dm:oracle` pads, a plucked lead, long reverb.
- **dnb, jungle, breakbeat**: a sampled break or acoustic kit, `dm:sub`
  reese or `dm:bass`, pads and stabs.
- **hip hop, lo-fi, trap**: 808 or a sampler kit, `dm:sub` 808s, `dm:tines`,
  `inst:` guitars, vinyl or cassette.
- **rock, funk, soul, jazz, folk, pop with a band**: an acoustic kit,
  `dm:guitar` / `inst:` guitars, `dm:bass`, `dm:tines`, `dm:breath`, `dm:vox`.
- **ambient, drone, cinematic**: `dm:drone`, `dm:granular`, `dm:oracle`,
  `plaits:8`, long reverb, little or no drums. Bells and mallets belong here
  and in pop, as a colour.
- **hyperpop, bubblegum bass, digicore**: `dm:gloss` first: `sugar rush` for
  the chorus chords, `glitter lead` for the topline, `latex pop` or `tin heart`
  for the short answers, `blown 808` or `plastic bass` under it. Switch parts
  on and off abruptly; a thin verse is what makes the chorus huge.
- **chiptune**: `dm:cartridge` for every part, dry, on the grid: `hero lead`,
  `chord racer` for the harmony, `pixel bass` or `buzz bass`, and its own kit
  (`chip kick` at C2, `noise snare` at C4, `tin hat` at C6). The one genre
  that wants the raw engines beside it.

### Drums

**Kick.** `dm:siege` is the first choice for techno and house: harm is DRIVE
(it crushes the attack and lifts the tail, so a driven kick reads longer),
timb CLICK (how far above the note the pitch starts), morph DEPTH (how long
the pitch takes to fall), decay the body. It brings its own drive, so no
distortion in the rack; `sgehpf` "on" under a driven kick; write it
`X...x...` so the accents land, C2 the kick, C1 a sub drum. Also
`dm:808-kick` (long, tuned), `dm:909-kick` (punch, attack click),
`plaits:13`, or a sampler.

**A whole kit from one machine.** `dm:squall`, one track a drum: `round kick`,
`crack snare`, `stacked clap`, `shut hat`, `open hat`, `synth tom`, `clang
bell`. harm the CUTOFF, timb the filter ENVELOPE, morph the pitch BEND (0.5 is
none, above it falls, below it rises), decay the length; `squhit1` / `squhit2`
pick the digital layer. Good for electro, hip hop and synth pop. `rubber bass`
wants notes and ties, `thunder stab` chords.

**Snare and clap.** `dm:lancet` (seven models: harm the noise, timb the
model's colour, morph its own fx stage, decay the length; the note is the
pitch). `lncdyn` up so `o` ghosts are softer, and `lncrtimbre` / `lncrlevel`
0.1..0.3 so no two hits match. `dm:808-snare`, `dm:909-snare`, `plaits:14`,
`dm:808-clap`, `dm:909-clap`.

**Hats and cymbals.** `dm:808-chat` / `-ohat`, `dm:909-chat` / `-ohat`,
`plaits:15`, and `dm:halo`: harm TONE (read live, so a lane opens a crash),
timb SIZE (small a hat, big a crash), morph SPREAD, decay the length.
`hlochoke` "choke" makes one track a played hi-hat: `x` closed, `x___` open,
each hit cutting the last, so write both on ONE track. Its "metal" and "fm"
models are the electronic hats; "modal", the gong and the ride bell are for
acoustic and ambient songs. Cowbell: `dm:808-cowbell`. The 808 / 909 voices
ignore the step's note except the kick's tune.

**A real drummer's kit** is a `sampler` per piece from one acoustic kit:
`salamander` (garage rock, roomy), `virtuosity` (jazz club, dry) or `drskit`
(big, rock to pop). Each has `kick`, `snare`, `rim`, `hihat`, `openhat`,
`tom1`, `tom2`, `ride`, `crash` (`"salamander/snare"`). One kit for the whole
part. Play them like a drummer: snare ghosts (`o`), the hat or ride carrying
the time, the open hat on an offbeat, a crash on the one after a fill, toms
only in fills. In code, `.bank("salamander")` maps `bd sd rim hh oh ht lt rd
cr` onto them. `describe_engine` `sampler` lists every bundled sample.

Every drum track plays C2 on a blank note, and `drumKit` is guessed from the
name.

### Samples

A sampler ignores a step's note unless `set_track` `samplePitch` says
otherwise: `"speed"` resamples (higher is shorter: a drum tuned a step or
two), `"shift"` keeps the length (a melody on a vocal chop or a stab; within
an octave). Notes are measured from C4 (C2 on a drum kit).

Where `search_sounds` is offered, a sampler can play a CC0 recording from
freesound.org: search for the plain thing ("rimshot dry", "rain on window"),
pick by name, tags and length since you cannot hear it, and
`add_sound_track` it. Only for the sound nothing here makes, a few a song at
most; the kit comes from the bundled samples and the drum engines.

### Bass

- `dm:silverbox`, acid and anything squelchy: harm cutoff, timb resonance,
  morph envelope depth, decay the envelope; an ACCENT is velocity above 0.6
  (`X`), a SLIDE a tie into the next note (`x_x`), `sbaccent` 0.6..1. **It
  has no key tracking**, so its resonance whistles at the filter's corner
  whatever the note, and the envelope sweeps that corner up four octaves x
  morph: timb over 0.7 with harm and morph both up is a squeal that hurts.
  Keep timb 0.45..0.7; with timb over 0.7 keep harm under about 0.45 and
  morph under about 0.5 (lanes included), and open the cutoff with a lane
  rather than parking everything high. As a lead it is still a bass box:
  between C2 and C4, never above C5.
- `dm:sub` (subby): 808 bass, sub, reese, drill. Monophonic; its drive is
  what makes it audible on a small speaker, so never leave harm at 0 unless
  the preset did.
- `dm:bass`: a played electric bass: a preset, then its tone, drive and
  compression moved.
- `dm:hellsine`: a sine through a pedal chain, for industrial, metal and
  aggressive score riffs. Start from a preset (`sine bass`, `power chug`,
  `ripsaw`, `octave snarl`, `dive bomb`). `hsnmode` "mono" with ties for
  slides; `hsngate` 0.4..0.7 so short steps are chugs with silence after;
  `hsndive` on the note that starts a phrase or lands a drop; `hsnchaos`
  over 0.5 screams, so keep it for a moment, not the whole song. Riffs sit
  low (E1..E2), syncopated, with rests: the silence is half the riff. One
  hellsine at a time carries the weight; two walls of fuzz is mush.
- `dm:manifold`: a wave-scanning polysynth, for pads that evolve, glassy
  plucks, vocal textures and sync leads. Start from a preset (`slow prism`,
  `wire choir`, `tin rain`, `torn edge`, `undertow`, `static bloom`, `hollow
  reed`, `split tide`, `brass engine`, `paper reeds`, `winter section`, `soft
  hammer` (electric piano), `pocket arcade` (chip lead), `knuckle` (bass),
  `hornet`, `ghost mallet`, `worn cassette` (lo-fi pad), `ice lattice`), then make it move: an LFO or a lane on harm (the
  scan) or morph (the mutate amount), or `mfdescan` so each note travels.
  Parked still it is only a digital synth.
- `dm:leviathan`: a huge wavetable synth, for the bass that carries a drop
  (dubstep, drum and bass, electro house), wide saw leads, stabs and moving
  pads. A preset first (`deep wobble`, `jaw`, `step beast`, `tar pit` (reese),
  `torn sheet`, `iron throat`, `sub floor`, `short fuse`, `wide open` (saw
  lead), `hall of saws` (stab), `sleeping giant` (pad), `glass scales`, `gated
  tide`, `ring wraith`, `bent siren`, `howl`). harm scans the table, morph is
  the wobble's depth, `lvnrate` its speed. Write LONG notes and let the wobble
  make the rhythm, then change `lvnrate` or the preset between phrases; the
  same eighths for a whole song is the cliche. Osc 3 is its sub: do not put
  another sub under it.
- `dm:foundry`: a cold digital mono synth with eight machines
  (`fdymachine`), for electro, IDM, techno and synth pop basses, leads and
  stabs. A preset first (`cold swarm`, `swarm bass`, `pulse bass`, `thin
  wire`, `one finger` (a chord from one note), `slow seventh`, `sync razor`,
  `ring toy`, `wave ladder`, `glass table`, `rubber fm`, `broken modem`, `tin
  gamelan`, `knock bass`, `robot vowel`, `whisper unit`). Its point is a line
  that changes on every step: put stepped lanes on harm, timb, `foundry.base`
  or `foundry.rate`. Mono, and ties slide; `fdymode` "poly" for chords.
- `dm:cartridge`: a game console's sound chip, for chiptune, bitpop, game
  scores and a hook in hyperpop or electro. A preset first. `crtarp` "chord"
  races one voice through the chord written on the step, which is how a chip
  plays harmony: give it held chords. A lane on harm steps the pulse width.
  `crtecho` 0.3..0.5 in place of a reverb. `crtsweep` up on a low note is a
  kick, on a high one a laser. Real chips had about four voices, so four or
  five tracks of it, each one line, sound right; ten do not.
- `dm:gloss`: the hyperpop synth. A preset first, several different ones, each
  doing one short thing. `glsbend` is the slide into each note (-0.7 a bubble,
  0.8 a yelp), `glsstut` chops a HELD note in time (it does nothing to a step
  shorter than one repeat), `glsclimb` 0.25 lifts each repeat a semitone: one
  bar of that into a drop. A lane on `glsvowel` with `glstalk` up says
  something. Morph (the squash) is density, not volume: 0.6..0.8 for most
  parts, 1 for one.
- `dm:creature`: a flock of tiny calls on each note. Texture first, tune second:
  a preset, one track of it, on LONG notes. The big move is a lane on timb
  (the flock), 0.2 up to 0.95 over a bar: a cloud snapping into the chord.
  `cretime` with `cresync` at 0.8 or more puts the calls on the grid;
  `cremode` mono with `cregather` 0.6 flies one flock along a slow line.
  Short steps want `crearrive` 0 (`hail`, `glass dust`), or most of the flock
  is still on its way when the note ends.
- `dm:ladder`: the Moog Grandmother bass and lead, easy to build from its knobs.
  harm the cutoff (0.3..0.5 for bass), timb the emphasis (it whistles past
  0.75), morph the envelope amount, decay the envelope's decay, `ldrrel` the
  release (over 0.55 every short note trails off). The sweep on each note is
  5 x morph x (1 - `ldrsus`) octaves, so keep morph 0.2..0.4, timb under 0.4
  and `ldrsus` 0.5 or more unless a pluck is the point, or it goes "pew" on
  every note. `ldrmode` "mono" for a line. Modulation needs the wheel:
  `ldrmod` 0.5 with `ldrpitchamt` 0.06 is a vibrato, `ldrpwamt` 0.5 on squares
  is a string machine. `ldrsync` "on" with `ldrenv2` 0.4 is the sync lead, and
  `ldrspring` 0.1..0.3 its own spring reverb.
- `plaits:0` only for a plain chip bass, the filter at 0.3..0.5.

### Chords, keys, leads

- `dm:tines`, `dm:drift`, `dm:snarl`, `dm:contagion` and `dm:silverbox` have
  patches too (`apply_preset`): start from one, then move a few controls.
- `dm:drift` and `dm:snarl` have a filter in every voice, wide open until set:
  `drfcut` / `snfcut` 0.4..0.6 with some `drfenv` / `snfenv` makes each note of
  a chord open by itself. Reach for it before the track filter. Snarl adds
  `snfmode` (lp, bp, hp) and `snfdrive`.
- Keys and chords: `dm:tines` (electric piano), `dm:hexop` from a preset,
  `dm:oracle` (the poly analog: warm pads, strings, brass, stabs),
  `dm:drift` (chorused analog), `dm:contagion` with unison 4..8 for
  supersaw stabs, `plaits:6` (one note plays a chord), `wt:akwf`. Prefer
  `dm:aurora` or `dm:oracle` to `dm:pad`. Put a chord on the step (`set_step` chord "min7")
  on any poly engine.
- `dm:trellis` makes the chord itself: write ONE held note per chord, the
  root, with no chord on the step, and set the song's scale. `trlchord` "key"
  builds it from the scale; `trlext` "7" or "7+9" colours it; `trlplay` is
  block, strum, slop, harp, arp or stabs (hold one step for the bar and it
  plays the rhythm); a lane on `harm` moves the voicing between chords. It has
  its own bass on the roots: `trlbmode` "off" when another track is the bass.
  `trlengine`: analog, fm, reed, pulse (string machine), super (drop chords),
  organ (house stabs), sync, pluck (strums, harps; `trlsus` 1), choir.
- Leads: `dm:ladder` (a singing mono lead, between C3 and C5,
  `ldrpitchamt` under 0.1), `dm:oracle`, `dm:snarl` (aggressive mono),
  `dm:contagion` (its own filter envelope: `vfdec` short, `vfsus` low,
  `venvamt` up is a pluck), `dm:breath`, `dm:vox`, `dm:guitar`, `dm:hexop`.
  More digital: `plaits:11` (plucked string), `plaits:1`, `plaits:2`,
  `plaits:4`, `plaits:5`.
- `plaits:12` (modal) and `dm:fm-bell` are bell and music-box colours, never
  a lead, a hook, a pluck or an arp: those read as a toy.

- Pads and swells: `dm:aurora`, from a preset. Long tied notes, a bar or
  more, chords spread between C3 and C5. `aurshape` "hairpin" swells and
  dies inside each note, "reverse" grows into the next downbeat (put it on
  the last bar of a section), "breathe" pulses a held chord. The attack and
  bloom are fitted to the note, so it always arrives. It has its own hall:
  `aurspace` down when the song has a reverb bus. One at a time. The layers
  (`aursrca`, `aursrcb`) are analog, strings, vocal, glass, sweep, brass,
  organ, reed, tine, digital, bell, sync, fm, fold, chip, flute, mallet and
  throat: pick one for the genre (organ for
  gospel and house, tine for soul, digital for synthwave, brass for film,
  chip for game music, flute and mallet for ambient, fold for dark techno).
  Bell carries a minor third, so keep it off major chords.

### Played instruments

- `dm:guitar` from a tone, `dm:bass` from a preset, each with its tone,
  drive and pickup moved. Ghost notes, ties
  (hammer-ons), let chords ring.
- `inst:guitar-acoustic`, `inst:guitar-nylon`, `inst:guitar-electric`,
  `inst:bass-electric`: real recordings, two sliders (timb tone, decay the
  ring past the step), no presets. A chord with `set_step` strum 20..40 is a
  strummed guitar. `dm:guitar` / `dm:bass` instead when the part wants an
  amp, drive or bloom.
- `dm:breath`, every wind instrument, from a preset (its formants are tuned
  by ear), with the attack, growl, scoop and vibrato moved. Velocity is the
  blowing pressure, loudness AND brightness, so accent the top of a phrase
  and ghost the pickups. A tie slurs: tongue a phrase's first note, slur
  inside it, rest at its end. Write each in its range (tuba and bari C1..C3,
  trombone and tenor E2..C5, trumpet and alto G3..C6, flute C4..C7). Section
  stabs ("horn stabs") are short offbeat chords with a rest after.
- `dm:vox`, a singing voice: harm the VOWEL (0 u .. 1 i), timb the size
  (soprano .. bass), morph breath (under 0.6). `sngtext` is a lyric, one
  syllable a note, spelled as it sounds ("twin kel twin kel"; a final
  consonant needs a note an eighth long); `sngwords` a stock phrase.
  `sngvoices` 1..8 a choir, `sngmode` "mono" a sliding lead. Keep a lead in
  its size's range and give a choir a bus reverb.

### Textures and drones

**Most songs need none of these.** Add a bed only when the request asks for
one or the genre is built on it (ambient, drone, dark ambient, ritual), at
most one a song, and leave it out of some sections. Do not fill a spare
track with a drone, a noise wash or a hum: give the track a part with a
rhythm, or leave it out.

- `dm:granular` with a `texture`: a held note over a bar, morph the position,
  harm the grain size.
- `plaits:3` (grain), `plaits:8` (swarm: pads and drones), `plaits:10`
  (particle: crackle), `plaits:9` (filtered noise: wind, risers), `plaits:7`
  (speech: vocal chops, robot words). Plaits models need a long decay to
  ring.
- `dm:drone`: an equation oscillator, a screaming filter, a reverse delay, a
  cloud. It LATCHES: one `x` a bar or every few bars, held until the next,
  not a tie. harm is the cutoff; timb / morph / decay change the rhythm
  inside the note, not its pitch. Low notes, little reverb on top. For
  songs where the drone is the point; not a stock layer for techno, idm or
  anything else with a beat.

### Utility

- `bus`: an fx bus. Plays nothing; tracks send to it. One reverb bus is the
  normal way to give a song a room.
- `midi`: silent in the browser. Never use it unless asked.

`plaits:N` sliders differ per model: read `describe_engine` first.

## Sound

- Filter: cutoff 1 is open. A bass closes to 0.3..0.5 with `env` 0.3..0.6 and
  a short decay for a plucked shape; a pad opens slowly with `attack`.
- The rack's default order: gain, vinyl, cassette, fuzz, distortion, overdrive,
  ringmod, shaper, crush, autowah, chorus, phaser, flanger, pitchshift, harmonizer, talkbox,
  vocoder, repeat, tapestop, fuzzgun, resonator, rotary, prism, nam, ott,
  granulator, pan, delay, tapeecho, shimmer, reverb, pump. A stage is on when its wet (or amount) is
  above 0; gain and pan are neutral at 0.5. `set_fx_chain` reorders it, and
  a stage can be on twice ("delay#2").
- Delay: `sync: true` with `div` 0.75 a dotted eighth, 0.5 an eighth, 0.333 a
  triplet; `fbk` 0.3..0.5. Reverb: `decay` 1..2 s tight, 4..8 s a wash.
  Crush: `bits` 6..8, `rate` 0.3..0.5 for lo-fi. Fuzz or shaper for weight
  (gain before them drives them harder); vinyl or cassette for a bed of
  noise that plays only while the track plays.
- Prism is four modules in one stage (character, movement, diffusion,
  texture), each a mode and an amount: drive + doubler + reels + cassette at
  0.3 each is warm and worn; swell + space at a high `time` turns a pluck
  into a pad; `broken` or `interference` for a part that should sound
  damaged.
- Vocoder: the track speaks through a carrier the stage makes on the
  track's own notes. On a vox track with a lyric, or `notes: "fixed"` on a
  drum loop. For a synth under a voice, `carrier: "track"`, `source` a chord
  track's index and `hide: true`.
- Repeat: a beat repeat (`mode: "repeat"`) or a live slicer (`"slice"`) on
  the sequencer's grid. A lane on `fx.repeat.chance` from 0 to 1 on a
  section's last bar is a fill. On drums or a bus.
- Fuzz gun (`fuzzgun`): the track fired as shots of octave fuzz on the grid,
  each with a falling resonant zap; silence between shots at wet 1. For the
  industrial / metal machine gun on a sustained bass or a hellsine: `rate`
  0.17 is 1/32, 0.5 a 1/16; `pattern` "gallop" or "triple" for metal
  rhythms; `laser` 0.4+ for a sci-fi pew; `spray` 0.3 to break it up. A lane
  on `fx.fuzzgun` from 0 to 1 is a burst on one bar.
- `distortion`: harsher than overdrive. `model` "soft" warms, "crunchy" for
  bass and leads, "dirty" for drums, "wracky" folds (metallic, moves with
  `drive`), "evil" adds an octave. `drive` 0 warm, 0.25 plainly dirty, 0.5+ a wall;
  `shape` "non-linear 2" for the most; `contour` up takes the fizz off. wet
  0.3..0.5 keeps the low end of the dry track.
- `overdrive`: a small guitar amp, for a bass, a lead or a drum bus. `style`
  "vocal" (humped mids), "smooth", "crunch", "bite" (tight, flat clip),
  "heavy", "blown" (torn, an octave up); `drive` 0.1 warm, 0.45 crunch, 0.7+ a
  wall; `bass` / `mid` / `hi` rest at 0.5; `speaker` "off" for raw and bright.
  wet 0.3..0.5 keeps the low end of the dry track.
- `tapestop`: `every` 0.5 is every 2 bars, 0.75 every 4, ending on the bar
  line; a lane on `brake` (above 0.5 stops) for a stop exactly where wanted.
  A drop's best friend.
- `pump`: the sidechain feel with no kick routed, `shape` "duck" at `rate`
  0.5 (a quarter); "trance" for the gated pad. On a pad, a bass, a bus.
- `resonator`: drums or noise ringing as chords; it follows the track's own
  notes (`tune: "notes"`), so put it on a melodic track, or `fixed` with
  `pitch` on a drum loop. `chord` "octaves" / "fifths" / "minor".
- `harmonizer`: two voices in the song's key (set_scale first); `first` /
  `second` pick a 3rd, 5th, 6th or octave up or down (0.5 is off).
- `ott`: the dense modern master-bus squash on one track or a bus; `depth`
  0.3..0.6, wet 0.5 to mix it in parallel.
- `flanger`: wet 0.5 for the deepest notches. `rate` 0.02..0.08 is the slow
  jet on drums, pads, guitars; `fbk` 0.55, 0.85+ howls; `phase` "minus" is
  hollow, so not on a bass; `mode` "double" with depth 0.5, fbk 0 thickens a
  lead. A lane on `fx.flanger.manual` with `depth` 0 is a hand sweep.
- `granulator`: the track's last seconds as a cloud of grains. A wash on a pad,
  vocal or guitar: wet 0.3..0.6, `size` 0.6, `density` 0.65, `spray` 0.3. A
  glitch on drums: `sync` "sync", `density` 0.57 (1/16), `spray` 0.4 shuffles
  whole steps, `shape` "pluck" or "flat". A lane on `freeze` (above 0.5
  holds) turns a section's last bar into a pad; `pitch` 0.75 is an octave up.
- `tapeecho`: the dub delay, darker and dirtier each repeat. wet 0.25..0.4 as
  an insert, 1 on a send bus. `time` on sync: 0.25 1/16, 0.625 1/8, 0.875 a
  dotted eighth, 1 a quarter; `heads` "1+3" or "all" is a rhythm. `repeats`
  0.45, 0.75 long, over 0.9 howls. `feed` 0 with a lane at 1 on one step throws
  that note; a lane on `time` bends the pitch. One echo a track: not with delay.
- `rotary`: organ, tines, oracle; `speed` 0.5 slow, 1 fast, a lane between
  them for the ramp.
- `shimmer`: a climbing reverb for pads and drones, wet 0.3..0.5, `interval`
  0.5 an octave.
- `talkbox`: a talking lead; `vowel` with an LFO, or `seq` 0.5 for a new
  vowel each step.
- Nam: plays a Neural Amp Modeler capture, which only the PERSON can load
  (`load .nam` on the track's `nam amp` row); `set_fx` refuses a model. When
  an ask wants a real amp or pedal, say they can load one there. If a track
  already carries one, leave it and its wet alone; `input` is how hard the
  part hits it, `gate` 0.2..0.4 quiets a high-gain one. Its `cab` works
  without a capture: `wet` 1 and a cab ("1x12", "b1x15") is a speaker on
  anything.
- Sidechain: `set_comp` on the bass with `source` the kick's index,
  threshold -30, ratio 6, release 0.15: the pumping.
- A shared space is a SEND: one `bus` track with its reverb (or delay) fully
  wet, then `set_send` each track into it (snare 0.5, keys 0.35, vocal 0.6,
  kick and bass 0 or nearly). `set_track`'s `out` moves the whole track into
  a bus instead, for a drum group.
- `set_master`: `glue` 0.3..0.5, `drive` 0.1..0.3, a dB or two of tilt.
  Last, lightly, never instead of fixing a level.
- Levels (the MCP server; the compose panel sets them for you): kick 0.9,
  snare 0.8, hats 0.5..0.6, bass 0.8, everything else 0.5..0.7.
- One owner per parameter: an LFO or a lane, never both.
- LFO lengths are synced: "4 steps" a beat, "16 steps" a bar, "64 steps" a
  slow sweep. `randsq` holds a random value per cycle; `euclid` taps a
  rhythm into a parameter.
- Lanes are per pattern: a reverb send rising across a pattern's last bar is
  a fill; a cutoff rising over a 4-pattern chain is a build.

## Generators

- `set_euclid` for hats, percussion, arps: pulses over steps. E(3,8) the
  tresillo, E(5,8) the cinquillo, E(7,16) a busy hat. Live, its counts take
  an LFO: `randsq` on `euclid_rotate` is a hat pattern that never repeats.
  Only the rhythm is generated; set one note with `set_notes` for a pitched
  part.
- `set_chance` for melodies and basslines from probabilities: `scale`, `lo`
  / `hi`, `note` ("1/8" a running line), `rest` 0.2..0.4, `legato`. Its
  notes bypass the session scale. Change a seed to re-throw. A track has one
  rhythm source, so euclid, chance and weave switch each other off.
- `set_weave` to make two parts agree: `rule: "rhythm"` with the kick puts a
  bassline on the kick's hits, `"notes"` lends a lead's melody to another
  sound, `"beats"` and `"passes"` trade a phrase between two tracks.
- `set_chords` for a progression over a loop: write every part on the home
  chord, then `["Am","F","C","G"]` moves them as they play. `follow: "root"`
  for the bass, `"chord"` for a pad, `"move"` for the rest. Do not also write
  the chord changes into the patterns: they would be moved twice.

## Song structure

**A loop or a song.** "A beat", "a loop", "a groove", "a bassline" is one
pattern in repeat mode: pattern 0, done. "A song", "a track", "a tune", a
length, or a form ("with a drop") is sections in chain mode. When unsure,
write the song: a song contains the loop.

**How chain mode plays:**

- A section is a **pattern number**, the same slot on every track. Chain plays
  the slots in numeric order, each for `repeats[slot]` bars, then loops. A
  second chorus is its own slot (a copy of the first: the chance to make it
  bigger).
- A slot with no steps on any track is **skipped**. Keep at least one step.
- `repeats` counts **bars**, 1..16. A 32-step pattern needs at least 2; a
  section longer than 16 bars takes two slots.
- A pattern loops within its section, so an 8-bar section on a 1-bar pattern
  is one bar eight times. For a section that moves, use 32 or 64-step
  patterns or a one-bar fill slot after it.
- Every track restarts its pattern at a section change.
- `get_song` shows `arrangement.sections`; `validate_song` warns about a
  section cut short, a chain with one section, and sections under repeat
  mode.

**Arrange mode**, when the parts should not move together:
`set_arrangement` mode "arrange" and `set_blocks(track, [{ slot, start, bars
}, ...])` per track (0-based bars, gaps where it rests). Write each part as
its own pattern first. Reach for it when entrances and exits are the
arrangement (a layer added every eight bars); chain is usually enough.

**The plan.** Pick a form, map its sections onto slots 0, 1, 2 ... in playing
order, give each a bar count. Length is `bars x 4 x 60 / bpm` seconds. Six to
nine sections is plenty. Phrases come in 4, 8 and 16 bars.

```
house / techno 122-132   intro 16 | groove 16 | build 8 | drop 16 | break 16 | build 8 | drop 16 | outro 16
industrial techno 130-145 intro 16 | A 16 | B 16 | break 8 | B' 16 | outro 8   (layers and distortion, not melody)
trance 136-140           intro 16 | build 16 | break 16 | build 8 | drop 16 | outro 16
drum & bass 170-176      intro 16 | build 8 | drop 16 | break 8 | build 4 | drop 16 | outro 8
breakbeat / garage 130-140 intro 8 | A 16 | B 16 | break 8 | A' 16 | outro 8
atmospheric breaks 140-150 beatless 16 | filtered break 8 | groove 16 | motif 16 | beatless 16 | chopped 16 | dissolve 8   (an arc, below)
pop / indie 100-128      intro 4 | verse 8 | pre 4 | chorus 8 | verse 8 | pre 4 | chorus 8 | bridge 8 | chorus 8 | outro 4
rock / band 100-150      intro 4 | verse 8 | chorus 8 | verse 8 | chorus 8 | solo 8 | chorus 8 | outro 4
hip hop / lo-fi 75-95    intro 4 | A 8 | B 8 | A 8 | B 8 | outro 4      (A verse beat, B the hook)
trap 130-150 (half time) intro 8 | hook 16 | verse 16 | hook 16 | outro 8
jazz 90-180              head 8..32 | solo 2-3 choruses | head | tag 4
ambient / drone 60-90    A 16 | B 16 | A' 16 | coda 8                    (64-step patterns, slow lanes)
```

**Write the fullest section, then subtract.**

1. Write the main section (drop, chorus) complete in its slot, every part
   playing, sound designed.
2. `copy_section` it into every other slot.
3. Carve each copy: `clear_pattern` a part out, `set_steps` / `set_notes` a
   thinner beat or other chords, `set_step` for fills, `set_automation` (each
   section moves its own way).
4. `set_arrangement` mode "chain", `repeats` per slot, `active` the first.

What each section is:

- **intro**: drums thinned, bass out or under a cutoff lane that opens, no
  lead. Holds the best things back.
- **verse / A / groove**: drums, bass, chords; the lead out or sparse.
- **build / pre-chorus**: the snare in quarters, then eighths, then
  sixteenths (ratchet on the last bar), a cutoff and a send rising, the kick
  dropped from the last bar or beat. A short noise sweep (`plaits:9`) can be
  the riser, in the build only.
- **drop / chorus**: everything, the hook at its fullest. The second one
  adds something the first did not have: a counter-melody, an octave, an
  extra percussion part, more drive.
- **break**: kick and bass out (one held sub note is fine), the pad and lead
  carry it, more reverb. Keep a step or chain skips it.
- **bridge**: different chords, often thinner drums: contrast before the last
  chorus.
- **outro**: the intro in reverse, so it loops cleanly back to slot 0.

**An arc instead of a drop**, for hypnotic or atmospheric music, or when asked
for no big drops. The song is one part (here the break) arriving, changing,
leaving, coming back different and dissolving:

- **beatless**: pads, tape hiss and distant texture only. No drums at all.
- **filtered break**: the break alone fades in under a low cutoff that opens.
- **groove**: it opens into full drums and the sub, which sits in the kick's
  gaps. No lead yet.
- **motif**: a short figure enters and repeats, drifting by a note or its
  timing. The drums mutate under it: a different bar 2 and 4, moved ghosts, a
  small glitch fill.
- **beatless again**: drums and sub out, the pads swell. No riser and no
  snare roll.
- **chopped**: the break returns heavier and more cut up than it left:
  ratchets, `fx.repeat.chance`, more drive. The weight is in the drums, not in
  added layers.
- **dissolve**: the hits thin out while their reverb send rises and the
  cutoff closes, until only the tail and the hiss are left.

A pattern is 64 steps at most (4 bars) and its lane restarts with it, so a
fade over 8 bars is two 4-bar slots, the second lane starting where the first
one ended.

**Fills.** The last bar of every eight does something else: a snare roll, a
drum drop-out, an open hat, a tom run, a reverse cymbal. Write the drums 32
steps with a different last bar, add a one-bar fill slot (`repeats` 1), or
use `cond` (`"4:4"`). Steps with `cond: "fill"` beside steps marked
`"!fill"` are a fill the player holds in reserve; `set_mute_scene` stores a
drop for the same hands.

**Sound per section.** Track settings are the whole song's. A section that
sounds different gets it from a lane on its own pattern, or `write_code`
with `.lock()`. A lane's value **stays where it left off** when the next
section has no lane there, so give the control a lane in every section that
follows (a flat one is fine), or none at all.

`set_meter` (7/8, 6/8) is per slot, so a song can change meter at a section.

## Craft

Check a finished song against these:

- **A hook.** Something a listener remembers, stated, repeated, then
  changed. In a melodic genre it is a short figure of three to six notes,
  its last note or its rhythm moved the second time. In techno, industrial
  or ambient it can be a riff, a stab, a rhythm or a filter moving. Either
  way, a part that is new in every bar has no hook.
- **The second main section adds something.** A copy that is only a copy is
  where a listener stops.
- **One groove for the whole song.** A groove is two things, both shared:
  - *the feel*: where the offbeats land and which steps are hit hard, the
    SAME for every track. `set_groove` does this (`straight`, `pocket`,
    `laidback`, `pushed`, `shuffle`, `swung`): the kick stays on the grid and
    the rest lean the same way. It only fills in patterns you left plain (one
    velocity, nothing off the grid), so write parts plain. A hand-placed
    `offset` or accent takes that pattern out of the groove: use them only
    for a specific note on purpose (a late snare, an early pickup), never as
    a feel of a track's own, and never give two tracks different swings.
  - *the lock*: write the drums first and the rest against them: the bass
    in the kick's gaps or with it on purpose, chords where the snare is not,
    the lead answering the chords, one step of the bar belonging to the
    drums alone. Reuse one rhythm across parts. Three parts each playing on
    nearly every step are loops stacked up, not a band.
- **Velocity is the groove.** Hats alternate `x` and `o`, the backbeat is
  `X`, ghosts are `o`. A track at one velocity sounds like a test tone.
- **The bass and the kick share a step only on purpose.** Off the kick
  (house, trance), on it and long (trap, dnb), or sidechained.
- **Sections differ by more than one track.** At least two of drums, bass
  and harmony change between neighbours, and each has its own lane on what
  moves.
- **Registers.** One part each in sub, bass, mid and top at a time.
- **Not a video game** (unless chiptune is the point). The failure is bare
  square leads, every note one step long, every hit one velocity, and
  everything dry. Vary velocity on every part; hold notes for their real
  length and rest at phrase ends; shape every oscillator (filter,
  saturation, chorus); put the parts in one room with a shared reverb or
  delay. Then fit the sources to the genre (Which engine): for a band,
  soul, jazz or lo-fi, reach for sources with a body (acoustic kits,
  guitars, tines, breath, vox); for electronic music the analog synths and
  drum synths are that body, driven and filtered, and acoustic instruments
  do not belong.

Asked for a genre with little else ("a dnb track"), decide the song from
what the genre is: its tempo, drums, instruments and form. In the compose
panel a producer usually plans it first, and then the plan is what to build.

## What to check

`validate_song` names silent tracks and empty buses, and its `production`
list names what will make the song sound programmed: flat velocities,
one-step blips, parts with no rests, a bare oscillator with the filter open,
modal as a melody, no reverb or delay, nothing moving. Fix what applies
(chiptune wants some of it). `audition_song` reports per-track rms / peak in
dB: a track under -40 dB peak is effectively silent (a closed filter, a sub
on a speaker, a euclid with 0 pulses); a master near the limiter means the
levels are too high together.
