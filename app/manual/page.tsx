import type { Metadata } from "next";
import styles from "./manual.module.css";

export const metadata: Metadata = {
  title: "seqbaby manual",
  description: "How to use seqbaby: transport, patterns, tracks, engines, the piano roll, effects, saving and sharing.",
  alternates: { canonical: "/manual" },
};

const SECTIONS = [
  ["start", "Getting started"],
  ["transport", "Transport"],
  ["knobs", "Knobs"],
  ["patterns", "Patterns"],
  ["views", "Clips and the arrangement"],
  ["mix", "The mix: decks and the crossfader"],
  ["tracks", "Tracks"],
  ["steps", "The step grid"],
  ["roll", "The piano roll"],
  ["step-editor", "The step editor"],
  ["generators", "The three generators"],
  ["keyboard", "Playing from your keyboard"],
  ["vim", "Vim mode"],
  ["fm1", "The FM-1 controller"],
  ["scale", "Scale and chords"],
  ["engines", "Sound engines"],
  ["silverbox", "The silverbox"],
  ["contagion", "The contagion"],
  ["hexop", "The hexop"],
  ["guitar", "The guitar and the bass"],
  ["subby", "Subby"],
  ["vox", "Vox"],
  ["lancet", "Lancet"],
  ["halo", "Halo"],
  ["siege", "Siege"],
  ["squall", "Squall"],
  ["sampler", "Samples"],
  ["wavetable", "The wavetable editor"],
  ["shaping", "Filter, effects and dynamics"],
  ["bus", "Fx buses"],
  ["lock", "p-lock"],
  ["motion", "Modulation and automation"],
  ["macro", "Macro pads"],
  ["strudel", "Live coding with Strudel"],
  ["undo", "Undo"],
  ["jam", "Jamming with other people"],
  ["saving", "Saving, sharing and export"],
  ["compose", "Composing in the studio"],
  ["agents", "Letting an AI agent write a song"],
  ["trouble", "If something sounds wrong"],
  ["credits", "Credits and licences"],
];

export default function ManualPage() {
  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.top}>
          <a className={styles.brand} href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/favicon.svg" alt="" />
            seqbaby
          </a>
          <a className={styles.backBtn} href="/studio">back to the studio</a>
        </div>

        <h1>Manual</h1>
        <p className={styles.lede}>
          seqbaby is a step sequencer that runs in a browser tab. Each track plays
          its own instrument, you fill a grid of steps, and you pile effects and
          movement on top. Nothing to install, and nothing leaves your machine
          unless you save or share it.
        </p>

        <nav className={styles.toc}>
          <h2>Contents</h2>
          <ol>
            {SECTIONS.map(([id, title]) => (
              <li key={id}><a href={`#${id}`}>{title}</a></li>
            ))}
          </ol>
        </nav>

        <section className={styles.section} id="start">
          <h2>Getting started</h2>
          <p>
            Press <span className={styles.ui}>play</span>. Browsers keep audio muted
            until you interact with the page, so the first press only gives the
            page permission. If you hear nothing, press it again.
          </p>
          <p>
            A new session opens with a few drum tracks already running. Click any
            cell in a track&apos;s row of squares to add or remove a hit. After that:
          </p>
          <ul>
            <li>The instrument button next to a track&apos;s name changes what it sounds like: it opens a searchable picker of every engine and preset.</li>
            <li><span className={styles.ui}>+ add track</span> at the bottom gets you another instrument.</li>
            <li>The numbered buttons above the tracks are 32 pattern slots.</li>
            <li>Right-click anything you don&apos;t recognise (long-press on a touchscreen). You get what it does and whatever movement is on it.</li>
          </ul>
          <p>
            Tracks start <span className={styles.ui}>compact</span>: only one is open, and
            the rest are folded to a name, volume, solo, mute and steps. The arrow on a
            track opens it, and so does its name in the bar above the tracks.{" "}
            <span className={styles.ui}>compact</span>, at the right of that bar
            (an icon on a phone), opens them all.
          </p>
          <div className={styles.note}>
            The studio works on a phone, but it is built for a desktop or laptop.
            A big screen and a computer keyboard make it much easier to play.
          </div>
        </section>

        <section className={styles.section} id="transport">
          <h2>Transport</h2>
          <p>The bar across the top runs playback for everything.</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>play</td><td>Starts and stops the sequencer. Playback starts from the top. In arrange mode it starts from the ruler&apos;s start marker, and in a jam it lands on the room&apos;s beat.</td></tr>
                <tr><td>record</td><td>With the sequencer running, anything you play on your computer keyboard is written into the active track.</td></tr>
                <tr><td>capture</td><td>Writes the phrase you just played into the active track even though you weren&apos;t recording. It keeps the last 32 seconds, takes the run of notes since your last pause, and keeps the lengths you held.</td></tr>
                <tr><td>bpm</td><td>Tempo. Type a number, or drag the field up and down.</td></tr>
                <tr><td>swing</td><td>Pushes every second step later, from dead straight to a heavy shuffle.</td></tr>
                <tr><td>macro</td><td>Opens the XY <a href="#macro">macro pads</a>.</td></tr>
                <tr><td>undo / redo</td><td>Steps back and forward through your edits. See <a href="#undo">undo</a>.</td></tr>
                <tr><td>metronome</td><td>A click on every beat, with the downbeat accented, to play along with. Drag it up or down to set its volume. It never ends up in an export.</td></tr>
                <tr><td>meter</td><td>Output level, over on the right. If it sits pinned at the top, turn some tracks down.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            The second row is the keyboard strip: scale, octave, chord and arp,
            covered under <a href="#keyboard">playing from your keyboard</a>. The
            status line at its right end reports what just happened.
          </p>
          <p>
            Above the transport sit <span className={styles.ui}>new</span>,{" "}
            <span className={styles.ui}>share</span>, and, once you are signed in,{" "}
            <span className={styles.ui}>save</span> and{" "}
            <span className={styles.ui}>songs</span>. See{" "}
            <a href="#saving">saving and sharing</a>.
          </p>
        </section>

        <section className={styles.section} id="knobs">
          <h2>Knobs</h2>
          <p>
            Nearly every parameter is a knob, and they all behave the same way.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Gesture</th><th>Result</th></tr>
              </thead>
              <tbody>
                <tr><td>Drag</td><td>Grab anywhere on the knob. The value moves with the pointer from where it already was, so it doesn&apos;t jump to your click.</td></tr>
                <tr><td>Drag out sideways</td><td>Fine trim. The further your pointer moves from the knob, the smaller each pixel gets, so one gesture can sweep and then trim. Shift forces fine mode.</td></tr>
                <tr><td>Wheel</td><td>Nudges the value a step at a time.</td></tr>
                <tr><td>Double-click</td><td>Back to the default. A control drawn as a vertical slider goes to the place you double-clicked instead. On a touchscreen it is <span className={styles.ui}>reset to default</span> in the long-press menu instead, so two quick taps never throw away a setting.</td></tr>
                <tr><td>Right-click, or long press</td><td>Opens the <a href="#motion">parameter menu</a>: what the control does, and any modulation on it.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            On a phone the same controls draw as vertical sliders and the thumb
            follows your finger. Two rows stay sliders everywhere: the wavetable
            editor&apos;s harmonic bars and the chance generator&apos;s pitch faders.
          </p>
        </section>

        <section className={styles.section} id="patterns">
          <h2>Patterns</h2>
          <p>
            Every session has 32 pattern slots. Click a number to switch to it. The
            one you are editing is outlined. Empty slots are blank, so you can give
            each section of a song its own slot.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>repeat / chain / arrange</td><td>Repeat loops the current pattern. Chain plays your non-empty patterns in order, like a song. Arrange plays each track&apos;s own timeline of pattern blocks, drawn in the <a href="#views">arrangement view</a>.</td></tr>
                <tr><td>immediate / finish</td><td>Whether clicking another pattern switches straight away or waits out the current bar.</td></tr>
                <tr><td>dup</td><td>Copies this pattern into the next free slot. The usual way to start a variation.</td></tr>
                <tr><td>drag a number</td><td>Drops a copy of that pattern onto any other slot and takes you there. In finish mode while playing, it waits for the bar like any other switch.</td></tr>
                <tr><td>sig</td><td>Time signature for this pattern, from 4/4 through 5/4, 7/8 and the compound meters.</td></tr>
                <tr><td>rep</td><td>In chain mode, how many bars this pattern gets before the next one.</td></tr>
                <tr><td>pattern / song</td><td>Render audio and download a WAV. See <a href="#saving">export</a>.</td></tr>
              </tbody>
            </table>
          </div>
          <div className={styles.note}>
            Patterns hold notes. Instruments, effects and mixer settings belong to
            the track, so switching patterns leaves them where they were. To give a
            track a sound of its own in <em>this</em> pattern, use its{" "}
            <span className={styles.ui}>p-lock</span> button. See <a href="#lock">p-lock</a>.
          </div>
        </section>

        <section className={styles.section} id="views">
          <h2>Clips and the arrangement</h2>
          <p>
            The studio shows one song in five views. The switcher in the transport
            (or <span className={styles.key}>tab</span>, with nothing focused) moves
            between them:
          </p>
          <ul>
            <li>The <span className={styles.ui}>groove</span> view is the step grids you know.</li>
            <li>The <span className={styles.ui}>clips</span> view lays out every track&apos;s 32 patterns as clips you launch one track at a time.</li>
            <li>The <span className={styles.ui}>arrange</span> view is a timeline of pattern blocks for each track.</li>
            <li>The <span className={styles.ui}>piano</span> view is the <a href="#roll">piano roll</a> on one track, every pattern end to end.</li>
            <li>The <span className={styles.ui}>mix</span> view is a <a href="#mix">mixing desk</a>, with room for other songs on decks beside this one.</li>
          </ul>
          <p>
            Play plays what the open view shows: the arrangement in the arrange view,
            the clips in the clips view, and whatever the pattern bar says in the
            groove view. If you switch views while playing, the change takes effect at
            the next bar line. The clips, arrange, piano and mix views are desktop only for now.
          </p>
          <h3>Clips</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>a cell</td><td>Click a cell to queue that pattern on that track alone. The track switches when the pattern it is playing comes round. Double-click a cell to play it now. With the transport stopped, a click switches at once. The other tracks keep playing what they were. The lit cell is the pattern the track is on, and a dot marks a p-locked one. Each different clip on a track has its own shade of the track&apos;s colour, so copies of one pattern match and a pattern that differs stands out. The knob beside each track&apos;s name is that track&apos;s volume.</td></tr>
                <tr><td>the detail</td><td>Under the grid you get the selected track&apos;s instrument, its effects and modulation, and the step grid of the clip it is on, as in the groove view. Clicking a cell selects its track. Clicking a track&apos;s name selects it without launching anything. The pattern bar is hidden in this view and in the arrangement, and the scene row and the toolbar do its jobs there.</td></tr>
                <tr><td>the scene row</td><td>The numbers along the top launch a whole column, moving every track to that pattern, as the pattern bar does. Double-click one to play it now, whatever the switch setting. That starts the transport if it is stopped. A track launched away from the scene shows a <span className={styles.ui}>p5</span> badge beside its length in the groove view. Click the badge to bring the track back.</td></tr>
                <tr><td>a cell&apos;s right edge</td><td>Drag it across the cells beside it, in either direction. When you let go, the clip is copied into each of those slots on this track, like a spreadsheet&apos;s fill handle. The cells it will fill light up while you drag. A slot that already has a sound locked to it keeps that sound. Hold <span className={styles.key}>shift</span> and the same drag changes the clip&apos;s length instead, a bar at a time. Longer repeats what is there (as the track head&apos;s <span className={styles.ui}>x2</span> does), and shorter cuts the end off. A clip longer than a bar shows its bar count in the corner.</td></tr>
                <tr><td>■ / ▶</td><td>Stops that track&apos;s clip. The track plays nothing until you launch a clip or a scene. While it is stopped, the same button plays its clip again.</td></tr>
                <tr><td>drag a cell</td><td>Copies the pattern onto another cell, on the same track or another (lanes the other engine cannot play are dropped, as paste does).</td></tr>
                <tr><td>play, repeat / chain, now / finish</td><td>The transport&apos;s play button, the pattern mode and the switch setting, repeated here because the pattern bar is hidden in this view. <em>repeat</em> loops the scene, and <em>chain</em> plays the non-empty patterns in order with every track together. <em>finish</em> makes every launch wait for the bar line, and <em>now</em> lands it at once.</td></tr>
                <tr><td>load a song…</td><td>Loads another song beside this one. Its tracks and clips show under your song&apos;s rows, below a header with its name. Nothing of it plays until you launch a clip. Its clips launch, stop and copy like your own. The header has ▶ to play the whole song on its current pattern, ■ to stop all its clips, a × to remove the song, and its own row of pattern numbers. Your own song has a × too. It removes your song&apos;s tracks, and the first loaded song becomes your song. The others move up one. One undo step brings the old song back. You can load as many songs as you like. These songs belong to the clip view: the <a href="#mix">mix view</a> does not show them, and the clip view does not show the decks you load in the mix view.</td></tr>
                <tr><td>● rec</td><td>Records what you launch into the arrangement, bar by bar. Press play, launch clips for a while, then stop, and the recording lands in the arrangement view. With rec armed, play plays the clips whichever view you are in. If an arrangement already exists, you choose whether the recording replaces it, goes on after it, or is thrown away.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>The arrangement</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>play</td><td>The transport&apos;s play plays what the open view shows. In the arrangement view it plays the arrangement (switching to arrange mode), and in the clip view it plays the clips (back to repeat or chain). The groove view plays whatever the pattern bar&apos;s mode says. If you switch to the arrangement or clip view while playing, the same happens at the next bar line, so the arrangement takes over from the clips without a stop. Every track follows its blocks bar by bar. The song loops at the last block on any track, and a gap is silence for that track.</td></tr>
                <tr><td>the ruler</td><td>Click a bar to put the start marker there, and play starts the arrangement from it. While the arrangement plays, a click jumps there at the next bar line.</td></tr>
                <tr><td>drag on empty lane</td><td>Draws a block of the pattern the track is on, as many bars as you drag.</td></tr>
                <tr><td>drag a block</td><td>Moves it, snapped to the bar. Drag its right edge to resize it. Hold <span className={styles.key}>alt</span> to drag out a copy. A block dropped on another cuts it.</td></tr>
                <tr><td>the number on a block</td><td>Picks which pattern it plays.</td></tr>
                <tr><td>delete / backspace</td><td>Removes the selected block. Every edit is one undo step.</td></tr>
                <tr><td>from chain</td><td>Lays the chain out as blocks on every track: the non-empty patterns in order, each for its <span className={styles.ui}>rep</span> count. A starting point to pull apart.</td></tr>
                <tr><td>− / +</td><td>Zoom.</td></tr>
                <tr><td>the detail</td><td>Under the timeline, as in the clip view, you get the selected track&apos;s instrument, effects, modulation and the step grid of the clip it is on. Clicking a block or a track&apos;s name selects the track.</td></tr>
              </tbody>
            </table>
          </div>
          <div className={styles.note}>
            The ruler counts bars of pattern 1&apos;s meter. A pattern with a
            time signature of its own still loops its own length inside a block.
            Only the block&apos;s edges fall on the ruler. In code the arrangement
            is <span className={styles.ui}>arrangement()</span> and{" "}
            <span className={styles.ui}>.blocks([[pattern, fromBar, bars], ...])</span>{" "}
            on a track&apos;s part.
          </div>
        </section>

        <section className={styles.section} id="mix">
          <h2>The mix: decks and the crossfader</h2>
          <p>
            The <span className={styles.ui}>mix</span> view is a mixing desk for the
            song. Each track has a strip with a fader, a pan knob, mute, solo and a
            level meter. Each fx bus has a strip too. Select a strip and that
            track&apos;s own card opens underneath, with its instrument, effects and
            step grid. The mix view is desktop only.
          </p>
          <p>
            You can also load other songs beside the open one. Each loaded song goes
            on a deck of its own, and all the decks play in time on one clock. Your
            open song is deck A. The songs you load are decks B, C, D and so on.
            There is no limit on the number of decks. The decks sit two to a
            row, with deck A first. A long row of strips scrolls sideways.
          </p>
          <h3>Loading a deck</h3>
          <p>
            Press <span className={styles.ui}>load a deck…</span>, or the{" "}
            <span className={styles.ui}>+ deck</span> card after the last deck. The
            picker lists your own songs first, then songs other people published.
            Type to search titles and names. You can also paste a share link, or
            load a song from a file. Signed out, the picker has the link and the
            file only.
          </p>
          <p>
            A deck loads stopped. Its tracks do not play until you start the deck.
            Nothing on a deck is part of your song: a save, undo and a jam see deck
            A only.
          </p>
          <h3>A deck&apos;s controls</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>▶ / ■</td><td>Starts or stops the deck. With the transport stopped, a started deck is armed and starts with the transport. With the transport playing, the deck waits for the <span className={styles.ui}>start</span> setting in the bar across the top. Click ■ on a playing deck and it stops when its pattern ends. The button shows <span className={styles.ui}>■…</span> while it waits, and a second click lets the deck play on. Double-click ■ to stop the deck now. Deck A has the same button while another deck is loaded. It stops and starts your own song, and the other decks play on.</td></tr>
                <tr><td>start: next bar / next pattern</td><td>When a started deck comes in. <em>next bar</em> is the next bar line. <em>next pattern</em> waits until deck A&apos;s pattern comes round, so the phrases of the two songs line up. The automatic fade buttons wait for the same setting.</td></tr>
                <tr><td>the pattern numbers</td><td>The patterns the deck has notes in. Click a number to queue it. The deck switches when the pattern that is playing comes round. Double-click a number to switch at once. With the transport stopped, a click switches at once.</td></tr>
                <tr><td>×1 … ×16</td><td>Under each pattern number: the number of bars the deck plays that pattern before the next one. This applies when <span className={styles.ui}>chain</span> is on.</td></tr>
                <tr><td>chain</td><td>On, the deck plays through its patterns in order. Off, it repeats the pattern it is on. While a chained deck plays, a readout beside the box shows the bar it is on, for example <span className={styles.ui}>3 of 8</span>.</td></tr>
                <tr><td>= bpm</td><td>Sets the deck&apos;s tempo to the tempo that is playing now. After that, the tempo slider does not pull back towards the tempo the song was saved at.</td></tr>
                <tr><td>× on a strip</td><td>Ejects that one track. On a deck, the track goes and the rest of the deck plays on. You cannot undo this. If you eject the last track of a deck, the deck goes too. On deck A, the same button removes the track from your song. It asks first, and undo brings the track back.</td></tr>
                <tr><td>eject</td><td>Takes the deck off. The other decks play on. Deck A has an eject too: your song&apos;s tracks go, deck B becomes deck A and your song, and every other deck moves back a letter. The levels stay as they were. One undo step brings the old song back.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>The crossfader and the tempo</h3>
          <p>
            The crossfader has a left side and a right side. Deck A starts on the
            left and every loaded deck starts on the right. Move the crossfader to
            the right to bring the loaded decks in and take deck A out.
          </p>
          <ul>
            <li>The crossfader is in the bar across the top. Each side has a chip for every deck. Click a chip to attach that deck to that side. Click a lit chip to take the deck off the crossfader, so it plays at its own fader.</li>
            <li>The <span className={styles.ui}>xfade</span> box turns the crossfader off. Then every deck plays at its own fader. The sides and the slider stay as they are for when you turn it on again.</li>
            <li>When you eject deck A, the crossfader follows the shift. The deck that becomes deck A goes to the left side, and the crossfader moves to keep every level as it was. A deck you have not started stays on the right, ready to bring in.</li>
            <li><span className={styles.ui}>blend</span> is a smooth fade. In the middle both sides are a little quieter, so the level stays even. <span className={styles.ui}>cut</span> keeps both sides at full level across the middle and cuts each side at its far end.</li>
            <li>The two arrow buttons fade to one side over 1, 2, 4, 8 or 16 bars. A click queues the fade: it starts on the next bar or the next pattern, as the <span className={styles.ui}>start</span> setting says. Double-click an arrow to start the fade now.</li>
          </ul>
          <p>
            The tempo slider runs from deck A&apos;s tempo to one deck&apos;s tempo.
            With two or more loaded decks, a picker beside the slider chooses that
            deck. <span className={styles.ui}>follow fader</span> ties the tempo to
            the crossfader. Only the tempo of playback moves. Synced delays and LFOs
            stay on deck A&apos;s tempo until the mix ends.
          </p>
          <h3>A track&apos;s clips, and freezing one</h3>
          <p>
            When you select a strip, that track&apos;s clips show above its card. A
            clip is one of the track&apos;s patterns. Click a clip and the track
            plays it and freezes on it. A frozen track stays on its clip while the
            rest of its deck changes pattern. The strip shows a ❄. Click the frozen
            clip again, or the <span className={styles.ui}>unfreeze</span> button,
            and the track goes back to the pattern its deck is on.
          </p>
          <h3>Faders</h3>
          <p>
            Drag a fader to move it from where it is. Double-click a fader to put
            it where you clicked. Click anywhere on the crossfader or the tempo
            slider to send it there.
          </p>
          <h3>Ending a mix</h3>
          <ul>
            <li><span className={styles.ui}>eject</span> every deck, and your song is as it was.</li>
            <li><span className={styles.ui}>eject</span> deck A to move over to the song on deck B.</li>
            <li><span className={styles.ui}>keep both</span> (or <span className={styles.ui}>keep all</span>) makes one song from every deck. Each deck becomes an fx bus with its tracks sent to it, and the balance of the crossfader goes into the bus faders. The buses each song already had take the deck&apos;s letter, for example <span className={styles.ui}>room a</span> and <span className={styles.ui}>room b</span>.</li>
          </ul>
          <p>
            With no deck loaded, the desk is a grid. Tracks that go straight to the
            master come first. Then each bus has a block of its own, with the tracks
            that feed it beside it.
          </p>
          <div className={styles.note}>
            All the decks share deck A&apos;s bar line and swing. A deck in another
            time signature loops at its own length. Each deck keeps its own scale.
            A deck plays its patterns, not its arrangement.
          </div>
        </section>

        <section className={styles.section} id="tracks">
          <h2>Tracks</h2>
          <p>
            A track is one instrument plus its pattern. The header row has its name,
            its engine, the pattern length and the mixer controls.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Control</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>len</td><td>How many steps this track loops over in the pattern you&apos;re on. Each pattern keeps its own length, so a bass can be 16 steps in the verse and 32 in the chorus. Tracks don&apos;t have to match each other either: a 12-step track against a 16-step one drifts in and out of phase. When chain mode or a queued switch moves to the next pattern on the bar line, every track starts it from step one.</td></tr>
                <tr><td>+1 x2 x4 /2 /4</td><td>Grow or shrink the pattern. Growing copies what is already there.</td></tr>
                <tr><td>spd</td><td>Runs this track faster or slower than the rest, from 1/16 up to 16 times.</td></tr>
                <tr><td>out</td><td>Where the track goes: straight to the master, or into an fx bus. It only appears once a bus exists. See <a href="#bus">fx buses</a>.</td></tr>
                <tr><td>vol</td><td>Track volume, with its level meter behind the knob.</td></tr>
                <tr><td>the four knobs</td><td>The instrument&apos;s main tone controls. Their names and what they do change with the engine. <span className={styles.ui}>rand</span> beside them rolls all four.</td></tr>
                <tr><td>wave / save / load icons</td><td>Open the sample or wavetable editor for this engine, save this sound as a patch, or load a saved patch.</td></tr>
                <tr><td>solo / mute</td><td>Hear only this track, or silence it.</td></tr>
                <tr><td>p-lock</td><td>Gives this track a sound of its own on the pattern you are on. See <a href="#lock">p-lock</a>.</td></tr>
                <tr><td>clear</td><td>Empties this pattern on this track.</td></tr>
                <tr><td>dice</td><td>Rolls a new pattern. Keep pressing until you like one. Drag it up or down to set how full the rolls come out, left or right for shorter or longer notes. See <a href="#generators">the three generators</a>.</td></tr>
                <tr><td>ring</td><td>Euclidean rhythms. See <a href="#generators">the three generators</a>.</td></tr>
                <tr><td>die</td><td>Chance: a whole part, rhythm and pitches, from probabilities. See <a href="#generators">the three generators</a>.</td></tr>
                <tr><td>dup / remove</td><td>Copy the whole track, sound and all, or delete it.</td></tr>
                <tr><td>oct / semi</td><td>Transposes everything in the pattern up or down.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            The last row of buttons (<span className={styles.ui}>roll</span>,{" "}
            <span className={styles.ui}>filter</span>, <span className={styles.ui}>env</span>,{" "}
            <span className={styles.ui}>fx</span>, <span className={styles.ui}>eq</span>,{" "}
            <span className={styles.ui}>comp</span>, <span className={styles.ui}>mod</span>,{" "}
            <span className={styles.ui}>aut</span>) opens the panels described under{" "}
            <a href="#shaping">filter, effects and dynamics</a> and{" "}
            <a href="#motion">modulation and automation</a>.
          </p>
          <p>
            When something inside a panel is switched on, its button shows a dot with
            a count, and hovering over it names what is on. Whatever is on also shows
            on the track itself: engaged effects, enabled LFO rows, a filter you have
            closed, an eq band you have moved. Open the panel to see all of its
            controls again.
          </p>
        </section>

        <section className={styles.section} id="steps">
          <h2>The step grid</h2>
          <p>
            The row of squares is the pattern. A filled square is a note, and every
            fourth one is marked so you can find the beat.
          </p>
          <ul>
            <li><strong>Click</strong> an empty square to add a note, or a filled one to take it away.</li>
            <li><strong>Drag right</strong> from a note to make it longer.</li>
            <li><strong>Drag up or down</strong> on a note to change its pitch. On a phone that scrolls the page; long-press the step instead.</li>
            <li><strong>Double-click</strong> to set a note to full velocity.</li>
            <li><strong>Right-click</strong>, or press and hold on a touchscreen, for the step editor.</li>
          </ul>
          <p>
            On drum tracks the pitch hardly matters, so the grid is usually all you
            need. Melodies are easier in the piano roll.
          </p>
        </section>

        <section className={styles.section} id="roll">
          <h2>The piano roll</h2>
          <p>
            <span className={styles.ui}>roll</span> opens the piano roll for that
            track, on the pattern it is playing. It has a keyboard up the side and
            bars across, and you draw, drag, stretch and paint the notes. It is the
            same editor as the piano view, so everything below is true there too. It
            also works with a finger on a phone. The roll is the best place to write a
            melody, and the only place to stack notes into a chord you voice by hand.
          </p>
          <p>
            The tools along the top decide what a drag does: <span className={styles.ui}>pan</span>{" "}
            scrolls, <span className={styles.ui}>draw</span> places and moves notes,{" "}
            <span className={styles.ui}>paint</span> lays a note every length as you sweep,{" "}
            <span className={styles.ui}>erase</span> deletes what you sweep over and{" "}
            <span className={styles.ui}>select</span> boxes notes to move or delete
            together. <span className={styles.ui}>snap</span> is the grid notes land on.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Gesture</th><th>Result</th></tr>
              </thead>
              <tbody>
                <tr><td>Click empty space (draw)</td><td>Adds a note of the last length you used. Keep dragging to put it where you want it.</td></tr>
                <tr><td>Drag a note&apos;s middle</td><td>Moves the whole note in time and pitch. Shift-drag copies it.</td></tr>
                <tr><td>Drag a note&apos;s right edge</td><td>Resizes it. On a phone the edge is a finger wide.</td></tr>
                <tr><td>Double-click a note</td><td>Deletes it.</td></tr>
                <tr><td>Draw on a row above a note</td><td>Stacks another pitch onto that step, for chords you voice yourself. With chord mode on, one click draws the chord.</td></tr>
                <tr><td>Right-click, or hold a finger on a note</td><td>Opens the step editor for that note.</td></tr>
                <tr><td>Two fingers</td><td>Scroll the roll, and pinch to zoom in or out across.</td></tr>
                <tr><td>Click the keys</td><td>Plays the track at that pitch, so you can find a note before you draw it.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            The lane underneath is velocity. Drag across the stalks to make steps
            harder or softer. With notes selected, the arrow keys move them (with
            shift, an octave or a bar), <span className={styles.ui}>nudge</span>{" "}
            pushes them off the grid, and <span className={styles.ui}>delete</span>{" "}
            removes them. The pattern&apos;s header above the grid makes it a bar
            shorter or longer, doubles it, or sets its time signature.{" "}
            <span className={styles.ui}>in key</span> folds the rows to the scale
            when one is on, and <span className={styles.ui}>hear</span> sounds the
            notes as you place them.
          </p>
          <div className={styles.note}>
            A track plays one note at a time per step, so a note stops where the next
            one starts. To hear pitches together, stack them on the same step or use
            a chord in the step editor.
          </div>
        </section>

        <section className={styles.section} id="step-editor">
          <h2>The step editor</h2>
          <p>
            Right-click any step for everything it can do beyond pitch and length.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Setting</th><th>What it does</th></tr>
              </thead>
              <tbody>
                <tr><td>note</td><td>The pitch, on a small keyboard.</td></tr>
                <tr><td>chord</td><td>Plays a whole chord from that root: major, minor, sevenths and the rest, plus an inversion.</td></tr>
                <tr><td>arp</td><td>The chord&apos;s notes play one after another across the length of the note instead of together. Set how fast, how many octaves, and which direction.</td></tr>
                <tr><td>ratchet</td><td>Retriggers the step up to 8 times, for drum rolls and stutters.</td></tr>
                <tr><td>vel</td><td>How hard the note hits.</td></tr>
                <tr><td>offset</td><td>Nudges the step slightly early or late for a looser feel.</td></tr>
              </tbody>
            </table>
          </div>
          <div className={styles.note}>
            An arp fills the note&apos;s length, so give it room. A one-step note at a
            1/16 arp rate has space for only one note, so the arp seems to do
            nothing. Lengthen the note or pick a faster rate.
          </div>
        </section>

        <section className={styles.section} id="generators">
          <h2>The three generators</h2>
          <p>
            Three buttons on the track row fill the grid for you. The dice rolls a
            part, the ring divides the bar evenly, and the die throws odds. All three
            can print a result into the grid as ordinary steps that you can then edit.
          </p>
          <p>
            The ring and the die can also run <strong>live</strong>. They generate as
            the track plays and write nothing, so their controls can take an LFO, an
            automation lane or a macro pad. Switch live off and the pattern is exactly
            as you left it. While live is on, the grid shows what is playing and you
            can&apos;t edit it. A track has one rhythm at a time, so turning one of
            those two on turns the other off.
          </p>

          <h3>The dice: roll a part</h3>
          <p>
            One press replaces the pattern with a new one, rhythm and pitches both.
            Keep pressing until you like one. Nothing carries over, so each roll starts
            from scratch. What lands in the grid is ordinary steps that you can edit
            afterwards.
          </p>
          <p>
            Drag the dice up or down to set how full the rolls come out, drawn as the
            fill behind the icon. All the way down is empty, all the way up is every
            step, and downbeats stay likelier than the steps between them.
          </p>
          <p>
            Drag it left or right to set how long the notes are, drawn as the line along
            the bottom. All the way left is single steps, all the way right is long notes
            tied into each other. A note still stops where the next one starts, so a full
            roll leaves little room for long ones.
          </p>
          <p>
            On a drum-kit track every hit sits on C2 and only the rhythm changes.
            Anywhere else it writes a short phrase in the session&apos;s key: a motif that
            repeats, moves or gets an answer, then settles at the end. It stays near the
            last note you used on that track. It follows the root and mode even when scale
            quantize is off. It leaves the sound alone. To roll the sound, use{" "}
            <span className={styles.ui}>rand</span> beside the four knobs.
          </p>

          <h3>The ring: euclidean rhythms</h3>
          <p>
            The ring spreads a number of hits as evenly as possible over a cycle,
            which describes a lot of the world&apos;s drumming. Set the hits, the cycle
            length and a rotation, and the cycle repeats across the track. It decides
            only <em>when</em> notes happen. The pitches stay whatever the pattern
            already had.
          </p>

          <h3>The die: chance</h3>
          <p>
            Chance decides the pitches as well. You write the odds of notes instead
            of the notes, and it plays something that fits them. It has two sections,
            each with its own dice.
          </p>
          <p>
            <strong>Rhythm.</strong> <span className={styles.ui}>note value</span> is
            the base rhythm, from 1/1 down to 1/32 by way of the triplets, and nothing
            random happens to it on its own.{" "}
            <span className={styles.ui}>variation</span> is off in the middle. Turn it
            left for longer note values or right for shorter ones. The further you
            turn it, the more often another value turns up and the further it strays
            from the base.{" "}
            <span className={styles.ui}>legato</span> is how likely a note is to be
            tied to the one before instead of starting again. All the way up, you get
            a single held note. <span className={styles.ui}>rest</span> is how likely a
            note is to be dropped. Two checkboxes let variation reach the triplets and
            the 1/32s, which are off to start with.
          </p>
          <p>
            <strong>Melody.</strong> The twelve faders set the probability of each
            semitone. A fader at half height turns up half as often as one at full,
            and a single raised fader is certain wherever it sits. That is how you
            write a scale here, or a scale with a bias. Until you move a fader, they
            match the session&apos;s scale when one is switched on, and follow it when
            you change key. With no scale on, they are a minor pentatonic.{" "}
            <span className={styles.ui}>from scale</span> writes the active scale into
            them as faders of the track&apos;s own, so a later key change leaves the
            part where it is. Generated notes are not snapped to the session
            scale, because these faders <em>are</em> the scale.{" "}
            <span className={styles.ui}>low note</span> and{" "}
            <span className={styles.ui}>high note</span> set the range, up to five
            octaves. A semitone raised outside it can&apos;t play, and its label greys
            out to show that.
          </p>
          <p>
            <strong>The dice.</strong> Each section&apos;s{" "}
            <span className={styles.ui}>roll</span> takes a new throw. A throw is
            held, so the part repeats and you can play against it. The{" "}
            <span className={styles.ui}>new throw</span> dropdown beside each roll
            says how long for: <span className={styles.ui}>hold</span> keeps it
            until you roll again, <span className={styles.ui}>every pass</span> takes
            a fresh throw every time the window comes round, so that section never
            repeats, and <span className={styles.ui}>every 4 passes</span> lets a
            phrase play four times and then move on.
          </p>
          <p>
            <span className={styles.ui}>‹</span> and{" "}
            <span className={styles.ui}>›</span> go back and forward through the
            throws a section has played, the ones you rolled and the ones it moved on
            to by itself. Heard a good one go past? Press{" "}
            <span className={styles.ui}>‹</span> and it comes back note for note, and
            stays: the section goes to <span className={styles.ui}>hold</span>. The
            last 32 of each kind are saved with the song.
          </p>
          <p>
            Rolling a section always changes something. If a throw can&apos;t change
            anything, the button says which knob to turn instead.
          </p>
          <p>
            <strong>The window</strong> is the first and last step it generates over,
            and it repeats across the track like the ring&apos;s cycle. Until you turn{" "}
            <span className={styles.ui}>last step</span> it is the whole track, so a
            32-step track gets a 32-step window. Moving{" "}
            <span className={styles.ui}>first step</span> slides the window without
            changing its length.
          </p>
          <p>
            Six controls can be modulated while live is on: the four rhythm knobs and
            the two range knobs. An LFO on <span className={styles.ui}>rest</span>{" "}
            makes the part thin out and fill in. A lane on{" "}
            <span className={styles.ui}>low note</span> walks it up the register over
            a bar. The picture at the top of the panel is the part it is playing now.
            Height is pitch and width is how long a note is held. A note in the
            second colour is struck more than once, which is how the triplets and the
            1/32s fit a grid of sixteenths.
          </p>
          <div className={styles.note}>
            Chance is modelled on Vermona&apos;s meloDICER, a eurorack module that
            generates a part from probabilities rather than storing one. The panel
            keeps its layout: a rhythm section of note value, variation, legato and
            rest, twelve semitone probability faders for the melody, and a range
            either side of them. Two things here are not on the module. Each knob gets
            its own stream of dice, so turning{" "}
            <span className={styles.ui}>rest</span> up only drops notes and leaves the
            rest of the part alone. And a throw is a held seed, so a saved song replays
            the part it was written with.
          </div>
        </section>

        <section className={styles.section} id="keyboard">
          <h2>Playing from your keyboard</h2>
          <p>
            On a desktop machine your computer keyboard always plays the active
            track, which is the last one you clicked and the one with the outline.
            Typing in a text box is safe: note keys only fire when no text field has
            focus.
          </p>
          <p>
            The layout is a piano on the top two rows: the letter row is the white
            keys, the number row above it the black keys. That leaves the home row
            free for moving around in vim mode.
          </p>
          <ul>
            <li>
              White keys: <span className={styles.key}>q</span> <span className={styles.key}>w</span> <span className={styles.key}>e</span> <span className={styles.key}>r</span> <span className={styles.key}>t</span> <span className={styles.key}>y</span> <span className={styles.key}>u</span> <span className={styles.key}>i</span> <span className={styles.key}>o</span> <span className={styles.key}>p</span> <span className={styles.key}>[</span> <span className={styles.key}>]</span>
            </li>
            <li>
              Black keys: <span className={styles.key}>2</span> <span className={styles.key}>3</span> <span className={styles.key}>5</span> <span className={styles.key}>6</span> <span className={styles.key}>7</span> <span className={styles.key}>9</span> <span className={styles.key}>0</span> <span className={styles.key}>=</span>
            </li>
            <li>
              <span className={styles.key}>z</span> and <span className={styles.key}>x</span> drop and raise the octave.
            </li>
          </ul>
          <p>Two ways to get what you play into a pattern.</p>
          <ul>
            <li>
              <strong>Record.</strong> Switch on <span className={styles.ui}>record</span>,
              start playback, and notes land on whichever step is passing underneath.
            </li>
            <li>
              <strong>Capture.</strong> Play freely, stopped or running, then press{" "}
              <span className={styles.ui}>capture</span>. Your last phrase is written
              into the track with its timing and note lengths, and the pattern is
              sized to fit it.
            </li>
          </ul>
          <p>
            To move around, edit and turn knobs from the keyboard too, switch on{" "}
            <a href="#vim">vim mode</a>.
          </p>
        </section>

        <section className={styles.section} id="vim">
          <h2>Vim mode</h2>
          <p>
            Vim mode turns the whole studio into something you can drive without
            the mouse, in the manner of the vim text editor. Press <span className={styles.key}>`</span> (the
            backquote key, top left) to switch it on, and the same again to switch it off. Your
            browser remembers the choice. With it off, the keyboard is just the
            piano described above.
          </p>
          <p>
            In vim mode the letters stop playing notes and become commands, until
            you ask to play. A box in the bottom corner says which mode you are
            in, and a cursor on the active track&apos;s step grid shows where the
            next edit lands.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Mode</th><th>What the keys do</th></tr>
              </thead>
              <tbody>
                <tr><td>NORMAL</td><td>Letters are commands: move around, add and delete notes, pick knobs. <span className={styles.key}>Esc</span> always comes back here.</td></tr>
                <tr><td>INSERT <span className={styles.key}>i</span></td><td>The piano keys write notes. When stopped, each note lands on the cursor and the cursor moves on. When playing, notes land on the playhead, as with record.</td></tr>
                <tr><td>PLAY <span className={styles.key}>a</span></td><td>The piano keys only sound. Nothing is written, so this is the one for jamming along.</td></tr>
                <tr><td>VISUAL <span className={styles.key}>v</span></td><td>Select a run of steps, then copy, delete, paste over or transpose them.</td></tr>
                <tr><td>COMMAND <span className={styles.key}>:</span></td><td>A line at the bottom for commands like <span className={styles.ui}>:bpm 128</span>. <span className={styles.key}>Enter</span> runs it.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>Moving around</h3>
          <p>
            Most moves take a count typed first: <span className={styles.key}>4</span><span className={styles.key}>l</span> moves four steps,
            which is one beat.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Keys</th><th>Moves</th></tr>
              </thead>
              <tbody>
                <tr><td><span className={styles.key}>h</span> <span className={styles.key}>l</span></td><td>The cursor one step left or right.</td></tr>
                <tr><td><span className={styles.key}>j</span> <span className={styles.key}>k</span></td><td>Down or up a track. The piano keys follow, as if you had clicked it.</td></tr>
                <tr><td><span className={styles.key}>w</span> <span className={styles.key}>b</span></td><td>To the next or previous note.</td></tr>
                <tr><td><span className={styles.key}>0</span> <span className={styles.key}>$</span></td><td>To the first or last step.</td></tr>
                <tr><td><span className={styles.ui}>5</span><span className={styles.key}>|</span></td><td>To step 5, or whichever number you type.</td></tr>
                <tr><td><span className={styles.key}>g</span><span className={styles.key}>g</span> <span className={styles.key}>G</span></td><td>To the first or last track. A number before <span className={styles.key}>G</span> picks that track.</td></tr>
                <tr><td><span className={styles.key}>Space</span></td><td>Play and stop, in every mode but the command line.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>Editing</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Keys</th><th>Does</th></tr>
              </thead>
              <tbody>
                <tr><td><span className={styles.key}>o</span> <span className={styles.key}>x</span></td><td>Adds a note on the cursor / deletes the note under it.</td></tr>
                <tr><td><span className={styles.key}>r</span> then a piano key</td><td>Sets the note under the cursor to that pitch, or writes one there.</td></tr>
                <tr><td><span className={styles.key}>&gt;</span> <span className={styles.key}>&lt;</span></td><td>Moves the note up or down a step of the scale (a semitone with no scale on).</td></tr>
                <tr><td><span className={styles.key}>+</span> <span className={styles.key}>-</span></td><td>Velocity up or down.</td></tr>
                <tr><td><span className={styles.key}>[</span> <span className={styles.key}>]</span></td><td>Nudges the note a microstep (1/24 of a step) earlier or later, up to half a step either way. A count moves it further: <span className={styles.ui}>3</span><span className={styles.key}>]</span> is three. A nudged note shows a tick where it lands. A tick in the middle of the cell is on the grid.</td></tr>
                <tr><td><span className={styles.key}>d</span><span className={styles.key}>d</span> <span className={styles.key}>y</span><span className={styles.key}>y</span> <span className={styles.key}>p</span></td><td>Clears the track&apos;s pattern / copies it / pastes what you copied at the cursor.</td></tr>
                <tr><td><span className={styles.key}>.</span></td><td>Does the last edit again, here.</td></tr>
                <tr><td><span className={styles.key}>u</span> <span className={styles.key}>U</span></td><td>Undo and redo. <span className={styles.key}>Ctrl</span> <span className={styles.key}>r</span> also redoes.</td></tr>
                <tr><td><span className={styles.key}>m</span> <span className={styles.key}>s</span></td><td>Mutes or solos the track.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            Every command is its own undo step, however fast you type. A whole
            stretch in insert mode undoes as one, the way it does in vim.
          </p>
          <p>
            In insert mode with the sequencer stopped, <span className={styles.key}>h</span> and <span className={styles.key}>l</span> (or <span className={styles.key}>&larr;</span> and <span className={styles.key}>&rarr;</span>) move
            the cursor. Press <span className={styles.key}>l</span> while you hold a note to make that note a step
            longer. <span className={styles.key}>Enter</span> switches the cursor&apos;s step on or off with the
            track&apos;s usual note (C2 on a drum track), and <span className={styles.key}>Backspace</span> clears the
            step behind the cursor. <span className={styles.key}>j</span> and <span className={styles.key}>k</span> change track, playing or
            stopped, so you can record one part and move straight on to the next.
          </p>
          <p>
            Visual mode selects steps on one track: move with the same keys, then
            press <span className={styles.key}>y</span> to copy, <span className={styles.key}>d</span> to delete (which copies too), <span className={styles.key}>p</span> to
            paste over the selection, <span className={styles.key}>&gt;</span> <span className={styles.key}>&lt;</span> to transpose it, or <span className={styles.key}>[</span> <span className={styles.key}>]</span> to nudge it. A copy
            carries everything on a step: chords, arps, ratchets, sample regions.
          </p>
          <h3>Knobs</h3>
          <p>
            One knob at a time can be <em>picked</em>, which draws a bright outline
            round it. Scroll on the trackpad to turn it (hold shift for finer
            steps), or press <span className={styles.key}>-</span> and <span className={styles.key}>=</span> to move it 1% at a time, with a
            count for bigger jumps: <span className={styles.key}>1</span><span className={styles.key}>0</span><span className={styles.key}>=</span> is 10%. <span className={styles.key}>h</span><span className={styles.key}>j</span><span className={styles.key}>k</span><span className={styles.key}>l</span> move to
            the knob next to it, as drawn on screen, and <span className={styles.key}>Esc</span> lets go.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>To pick</th><th>Type</th></tr>
              </thead>
              <tbody>
                <tr><td>The fx picker</td><td><span className={styles.key}>f</span> opens the effect picker: pick a stage to put it on the track. To turn one of its knobs, name it: <span className={styles.ui}>:k delay time</span>.</td></tr>
                <tr><td>The filter</td><td><span className={styles.key}>c</span>. It opens on cutoff.</td></tr>
                <tr><td>Any knob by name</td><td><span className={styles.ui}>:k</span> and its name: <span className={styles.ui}>:k morph</span>, <span className={styles.ui}>:k reverb decay</span>, <span className={styles.ui}>:k fx.delay.time</span>. Part of a name is enough. A knob in a closed panel opens that panel.</td></tr>
                <tr><td>Set it at once</td><td>Add a value from 0 to 1: <span className={styles.ui}>:k cutoff .3</span>.</td></tr>
              </tbody>
            </table>
          </div>
          <div className={styles.note}>
            <span className={styles.ui}>:k</span> takes the first knob with that name
            on the track. On a silverbox, <span className={styles.ui}>cutoff</span> is the
            synth&apos;s own. Type <span className={styles.ui}>:k filter cut</span> or press <span className={styles.key}>c</span> for
            the filter panel&apos;s.
          </div>
          <h3>Commands</h3>
          <p>
            The command line lists what could come next as you type: every command
            on an empty line, the effects after <span className={styles.ui}>:fx</span>,
            and the active track&apos;s knobs after <span className={styles.ui}>:k</span>,
            each with its current value. <span className={styles.key}>Tab</span> takes
            the next match into the line and <span className={styles.key}>shift</span>{" "}
            <span className={styles.key}>Tab</span> the one before (the arrow keys do
            the same), or click one. <span className={styles.key}>Enter</span> runs
            whatever the line says.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Command</th><th>Does</th></tr>
              </thead>
              <tbody>
                <tr><td><span className={styles.ui}>:bpm 128</span></td><td>Sets the tempo.</td></tr>
                <tr><td><span className={styles.ui}>:p 3</span></td><td>Switches to pattern 3.</td></tr>
                <tr><td><span className={styles.ui}>:len 32</span></td><td>Sets the track&apos;s length in steps.</td></tr>
                <tr><td><span className={styles.ui}>:cut .4</span> <span className={styles.ui}>:res .6</span></td><td>Sets the track&apos;s filter cutoff and resonance, 0 to 1.</td></tr>
                <tr><td><span className={styles.ui}>:fx reverb .5</span></td><td>Sets an effect&apos;s level on the track, 0 to 1.</td></tr>
                <tr><td><span className={styles.ui}>:k name</span></td><td>Picks a knob, as above.</td></tr>
                <tr><td><span className={styles.ui}>:nudge 3</span></td><td>Puts the note under the cursor 3/24 of a step late (negative is early, <span className={styles.ui}>:nudge 0</span> back on the grid).</td></tr>
                <tr><td><span className={styles.ui}>:view clips</span></td><td>Opens the clips, arrange or groove view (<span className={styles.key}>tab</span> cycles them).</td></tr>
                <tr><td><span className={styles.ui}>:12</span></td><td>Moves the cursor to step 12.</td></tr>
                <tr><td><span className={styles.ui}>:w</span></td><td>Saves. With a song of yours open it saves the next version. Otherwise it saves a new song, named for you. You need to be signed in.</td></tr>
                <tr><td><span className={styles.ui}>:h</span></td><td>Lists every vim key.</td></tr>
                <tr><td><span className={styles.ui}>:q</span></td><td>Switches vim mode off.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.section} id="fm1">
          <h2>The FM-1 controller</h2>
          <p>
            An M-VAVE FM-1 running seqbaby&apos;s firmware is a controller for the
            studio: its keys, buttons and knobs play and edit the open song, and
            its screen and lights show it.
          </p>
          <p>
            <a href="https://github.com/mjoslyn/seqbaby/releases/latest" target="_blank" rel="noopener">Download the latest firmware release</a>{" "}
            (the <span className={styles.ui}>.fwsc</span> file), then follow{" "}
            <a href="https://github.com/mjoslyn/seqbaby/tree/main/firmware/fm1#flash" target="_blank" rel="noopener">how to flash it</a>.
          </p>
          <div className={styles.note}>
            Read the flashing steps and take a backup first. An FM-1 has no safe
            recovery of its own, so an interrupted write can leave it unable to
            start.
          </div>
          <p>
            Plug it in over USB, or connect it in your computer&apos;s Bluetooth MIDI
            settings, and open the studio in Chrome or Edge. Press{" "}
            <span className={styles.ui}>fm-1</span> on the note row and allow MIDI. It
            reconnects by itself after that.
          </p>
          <p>
            Hold a button on the FM-1 to see what it reaches. The{" "}
            <a href="/fm1/index.html" target="_blank" rel="noopener">emulator</a> has the
            full map of the controls, and works as the controller if you do not have
            an FM-1.
          </p>
        </section>

        <section className={styles.section} id="scale">
          <h2>Scale and chords</h2>
          <p>
            Tick <span className={styles.ui}>scale</span>, pick a root and a mode, and
            your playing is locked to that key. The white keys all belong to the scale
            and the black keys go quiet, so there are no wrong notes. There are major
            and minor modes, pentatonics, blues, some exotic scales and a few
            microtonal tunings.
          </p>
          <p>
            The palette button next to it colours notes by pitch across the roll and
            the grid, which makes repeated shapes jump out.
          </p>
          <h3>Chord mode</h3>
          <p>
            With <span className={styles.ui}>chord</span> on, each key plays a whole
            chord instead of a single note. Pick the chord type and a voicing. If a
            scale is active, the choice is only on or off, because the scale builds
            the chord: each degree gets the quality it should have, and every chord
            stays in key.
          </p>
          <p>
            Chords you record or capture are stored as chords rather than loose notes,
            so the roll shows one labelled note you can retune or move in a single go.
          </p>
          <h3>Arp</h3>
          <p>
            The <span className={styles.ui}>arp</span> box sits next to the chord
            picker. Switch it on and a held key arpeggiates as you play, at the rate,
            octave range and direction you choose. Anything you then record or capture
            carries those arp settings into the pattern.
          </p>
        </section>

        <section className={styles.section} id="engines">
          <h2>Sound engines</h2>
          <p>
            The instrument button beside a track&apos;s name picks its instrument, from a
            searchable picker. They come in groups:
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Group</th><th>What is in it</th></tr>
              </thead>
              <tbody>
                <tr><td>plaits</td><td>Sixteen synthesis models from the Mutable Instruments Plaits oscillator: virtual analogue, FM, wavetable, granular, noise and physical models.</td></tr>
                <tr><td>drum / synth</td><td>An 808 and 909 kit, a poly saw, an FM bell and a pad.</td></tr>
                <tr><td>Emulators</td><td>The <a href="#silverbox">silverbox</a>, the <a href="#contagion">contagion</a>, the <a href="#hexop">hexop</a>, an <a href="#guitar">electric guitar and bass</a>, <a href="#subby">subby</a>, <a href="#vox">vox</a>, a singing voice, <a href="#siege">siege</a>, a bass drum synth, and <a href="#lancet">lancet</a>, a snare synthesizer, <a href="#halo">halo</a>, a cymbal synthesizer, the <a href="#ladder">ladder</a>, the transistor-ladder monosynth, <a href="#breath">breath</a>, the wind instruments, the oracle, the poly analog (two morphing VCOs with slop, a drive on the summed voices, a chorus), <a href="#hellsine">hellsine</a>, a sine torn through a pedal chain, <a href="#cartridge">cartridge</a>, a game console's sound chip, <a href="#gloss">gloss</a>, a hyperpop synth, <a href="#creature">creature</a>, a flock of tiny sounds, <a href="#leviathan">leviathan</a>, a wavetable bass synth, <a href="#foundry">foundry</a>, eight synths behind one filter, <a href="#manifold">manifold</a>, a wave-scanning polysynth, and <a href="#trellis">trellis</a>, a chord synth. All of these are models, with no samples. There are also three voices in the spirit of classic hardware: snarl, drift and tines.</td></tr>
                <tr><td>texture</td><td>A granular engine that plays a sample as a cloud of tiny grains. Load your own, or pick from the bundled library of pads and drones.</td></tr>
                <tr><td>wavetable</td><td>A wavetable synth with its own <a href="#wavetable">editor</a>.</td></tr>
                <tr><td>instruments</td><td>Recorded instruments, a real note every few semitones: acoustic guitar, nylon guitar, sampled electric guitar and sampled electric bass. See <a href="#sampler">samples</a>.</td></tr>
                <tr><td>sampler</td><td>Your own audio, or one of the bundled kits. See <a href="#sampler">samples</a>.</td></tr>
                <tr><td>saved patches</td><td>Sounds you have saved yourself.</td></tr>
                <tr><td>midi</td><td>Sends notes to external hardware or software instead of making a sound itself.</td></tr>
                <tr><td>fx bus</td><td>Not an instrument. See <a href="#bus">fx buses</a>.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            The four knobs under the name are that instrument&apos;s main tone
            controls: <span className={styles.ui}>harm</span>,{" "}
            <span className={styles.ui}>timb</span>,{" "}
            <span className={styles.ui}>morph</span> and{" "}
            <span className={styles.ui}>decay</span> on a Plaits model, and other
            controls on other engines. The labels change with the engine, and hovering one
            says what it does on the instrument you have loaded.
          </p>
        </section>

        <section className={styles.section} id="silverbox">
          <h2>The silverbox</h2>
          <p>
            An acid box modelled from its circuits, so it answers a pattern the way
            the original does. Its four knobs are the panel:{" "}
            <span className={styles.ui}>cutoff</span>,{" "}
            <span className={styles.ui}>reso</span>,{" "}
            <span className={styles.ui}>env mod</span> and{" "}
            <span className={styles.ui}>decay</span>. Next to them are the waveform
            switch, the accent depth and tuning.
          </p>
          <p>You play it through three behaviours:</p>
          <ul>
            <li>
              <strong>Accent comes from step velocity.</strong> Push a step past about
              two-thirds and it accents: louder, brighter, filter decay forced short.
              With the resonance up, consecutive accents stack into a rising squelch
              instead of resetting. That pile-up is the sound of an acid line.
            </li>
            <li>
              <strong>Slide comes from note length.</strong> Draw a step longer than
              one cell and the note after it slides out of it: the pitch glides across
              and the envelopes never retrigger.
            </li>
            <li>
              <strong>Plain steps get clipped short</strong>, a little over half the
              step, which is what makes a silverbox part drive instead of running
              together. Lengthen a note if you want it to hold.
            </li>
          </ul>
          <p>
            The filter thins out as you wind the resonance up, same as the real one.
            That is why acid records run a silverbox into a distortion pedal, and you
            can do the same from the track&apos;s <span className={styles.ui}>fx</span>{" "}
            panel.
          </p>
        </section>

        <section className={styles.section} id="contagion">
          <h2>The contagion</h2>
          <p>
            Start from the <span className={styles.ui}>patch</span> menu: trance saws,
            supersaw pluck, reese, neuro growl, sync lead, warm brass, night pad,
            rubber pluck, ring bell, broken radio. The silverbox, snarl, drift and tines
            have patches of their own too, in the same menu or on the instrument
            picker.
          </p>
          <p>
            Snarl and drift have a filter inside every voice, beside the{" "}
            <span className={styles.ui}>patch</span> menu:{" "}
            <span className={styles.ui}>cutoff</span>, <span className={styles.ui}>reso</span>{" "}
            and an envelope that <span className={styles.ui}>env</span> sets the depth of,
            so each note of a chord opens and closes by itself. All the way open it does
            nothing. Snarl&apos;s has a lowpass, bandpass and highpass mode and
            a <span className={styles.ui}>drive</span> that gets rougher as the resonance goes up.
          </p>
          <p>
            A big polyphonic synth built for movement. Its four knobs are{" "}
            <span className={styles.ui}>cutoff</span>,{" "}
            <span className={styles.ui}>reso</span>,{" "}
            <span className={styles.ui}>shape</span> and{" "}
            <span className={styles.ui}>decay</span>. The four beside them are the
            levels of osc 1, osc 2, the sub and the noise. Everything else lives in
            the rows underneath.
          </p>
          <ul>
            <li>
              <strong>Shape</strong> is one continuous morph from sine through
              triangle and saw to pulse, and at the top the pulse width knob takes
              over. Sweep it and the character of the tone changes, as well as its brightness.
              It is osc 1&apos;s. Osc 2 has its own,{" "}
              <span className={styles.ui}>shape 2</span> and{" "}
              <span className={styles.ui}>pw 2</span>.
            </li>
            <li>
              <strong>Unison</strong> is the supersaw. Each note plays up to eight
              detuned copies of the whole oscillator section, spread across the stereo
              field. Two or three thicken the sound. Eight with the detune wound on
              is the wide trance sound.
            </li>
            <li>
              <strong>Two filters.</strong> Each can be a low pass, high
              pass, band pass or notch, and you choose how they connect: in series, in
              parallel, or split so filter 1 plays the left ear and filter 2 the right.
              A low pass into a high pass gives you a band pass you can sweep from both
              ends. Filter 1 takes the <span className={styles.ui}>reso</span> knob and
              filter 2 has its own, <span className={styles.ui}>reso 2</span>. The
              last tenth of either makes the filter whistle on its own.
            </li>
            <li>
              <strong>Saturation sits between them</strong>, so filter 2 gets to tidy
              up whatever the saturator did. It runs from a gentle warmth through hard
              clipping to a bit reducer and a rate reducer, plus a one-pole low pass
              and high pass. The <em>follow</em> versions track the note you play.
            </li>
          </ul>
          <p>
            With sync on, osc 2 is forced to osc 1&apos;s pitch, so dragging or
            automating the{" "}
            <span className={styles.ui}>semi</span> knob gives you the classic tearing
            sync lead. <span className={styles.ui}>fm</span> works the same way round:
            osc 1 modulates osc 2.
          </p>
          <p>
            The amp and the filter each have an envelope. The track&apos;s{" "}
            <span className={styles.ui}>decay</span> knob is the amp&apos;s. The
            filter&apos;s has its own attack, decay, sustain and release, so a short
            filter decay over a long amp sustain is a pluck that keeps ringing.{" "}
            <span className={styles.ui}>env amt</span> is how far it moves the
            cutoff. Each envelope also has a <span className={styles.ui}>slope</span>:
            in the middle the sustain holds, to the right it fades while you hold the
            note, to the left it swells.
          </p>
        </section>

        <section className={styles.section} id="hexop">
          <h2>The hexop</h2>
          <p>
            Six sine waves make up the whole instrument. There is no filter and no
            sub oscillator. What comes out depends on which sines are wired
            into which, and how hard. The panel is the same six rows whatever you are
            building, one per operator, each with its level, its frequency as a ratio
            of the note, and its own envelope.
          </p>
          <ul>
            <li>
              <strong>The algorithm is the wiring.</strong> There are 32 of them and
              you can&apos;t make your own. The dropdown draws each one, so{" "}
              <span className={styles.ui}>1&larr;2</span> means operator 2 modulates
              operator 1. The panel marks the{" "}
              <em>carriers</em>, the operators that reach your ears, whose level is
              volume. Everything else is a modulator, and its level is how hard it
              bends the operator below it.
            </li>
            <li>
              <strong>Level is exponential.</strong> A modulator at half its knob is a
              sixteenth of full scale, so nearly all the useful range lives in the top
              quarter. You program it mostly by nudging modulator levels.
            </li>
            <li>
              <strong>Every operator has its own envelope</strong>, so the timbre has
              an envelope. A modulator that decays fast under a carrier that
              doesn&apos;t is a struck sound. An FM electric piano works this
              way.
            </li>
            <li>
              <strong>Feedback</strong> is the only source of harmonics here that
              isn&apos;t another operator. Wind <span className={styles.ui}>fbk</span>{" "}
              up and it stops being a tone and turns into noise, which is where the
              breaths and cymbals come from. Which operator carries it depends on the
              algorithm, and the panel says which.
            </li>
          </ul>
          <p>
            The four track knobs ride all six operators at once.{" "}
            <span className={styles.ui}>bright</span> raises every modulator&apos;s
            level together, which is the fastest way to hear what a patch can do.{" "}
            <span className={styles.ui}>fbk</span> is the feedback,{" "}
            <span className={styles.ui}>mod dec</span> scales how fast the timbre
            falls away, and <span className={styles.ui}>decay</span> how fast the note
            does.
          </p>
          <p>
            Start from the <span className={styles.ui}>voice</span> dropdown rather
            than from silence: an electric piano, a bass, a bell, brass, a marimba, an
            organ and a pad. Load one and change a single operator level.{" "}
            <span className={styles.ui}>vel</span> makes playing harder raise the
            modulation index, so hard notes come out brighter as well as louder,
            and <span className={styles.ui}>key scale</span> pulls the modulators back
            as you play up the keyboard. Without it the top octave
            screams.
          </p>
        </section>

        <section className={styles.section} id="guitar">
          <h2>The guitar and the bass</h2>
          <p>
            Each models the whole chain a real one goes through: the string, the
            pickup reading it, the amp it runs into and the speaker in front of the
            mic.
          </p>
          <p>
            Both start from a <span className={styles.ui}>tone</span> dropdown of
            famous rigs. Load the nearest one, then move one control at a time to
            hear what it does. Loading a tone replaces everything including the four track knobs.
          </p>
          <h3>The guitar</h3>
          <p>
            The string has the losses of a real one: the highs die before the
            fundamental does, so a note gets duller as it rings, as well as
            quieter. Where you pick notches harmonics out of the string: near the
            bridge it sounds thin and cutting, over the neck round and full. The
            pickup notches it again on the way out. Choosing a pickup is choosing where its resonance sits. A
            single coil peaks high and glassy, a humbucker low and fat.
          </p>
          <p>
            The four knobs are <span className={styles.ui}>drive</span> (how hard the
            amp is hit, on a log taper like the real pot),{" "}
            <span className={styles.ui}>tone</span> (the knob on the guitar itself,
            not the amp. Roll it down with a neck humbucker for the darkest sound the
            instrument has), <span className={styles.ui}>bloom</span> and{" "}
            <span className={styles.ui}>sustain</span>.
          </p>
          <p>
            <span className={styles.ui}>bloom</span> is feedback. The speaker is
            coupled back into the strings, so past a certain point the energy coming
            back beats the string&apos;s own losses and the note stops decaying and
            starts growing. It needs volume: a clean amp barely blooms, a cranked one
            sings. It stops when the note ends, the same way taking your hand off the
            string does. Hold a long step on a high setting and listen to it climb.
          </p>
          <h3>The bass</h3>
          <p>
            Same string, wound and stiffer. Its harmonics sit noticeably sharp of
            where the arithmetic says they should, and that disagreement between the
            pitch and the clank is most of what a bass sounds like. Flatwounds take it
            away along with the high end, which is why records made before about 1970
            sound the way they do. That is the{" "}
            <span className={styles.ui}>roundwound / flatwound</span> select.
          </p>
          <p>
            <span className={styles.ui}>fret</span> is how hard the string is allowed
            to clatter against the fretboard. Wind it up with the hand control at the
            top and that clatter is slap.{" "}
            <span className={styles.ui}>grind</span> is distortion, but only above the{" "}
            <span className={styles.ui}>xover</span> frequency, with the clean low end
            put back underneath. Distort a bass whole and the bottom vanishes, which
            is why good bass overdrives work this way.
          </p>
          <p>
            The knobs are <span className={styles.ui}>drive</span>,{" "}
            <span className={styles.ui}>tone</span>,{" "}
            <span className={styles.ui}>comp</span> and{" "}
            <span className={styles.ui}>sustain</span>. Wind{" "}
            <span className={styles.ui}>comp</span> up and the part sits perfectly
            still under everything else.
          </p>
        </section>

        <section className={styles.section} id="subby">
          <h2>Subby</h2>
          <p>
            A monosynth for the bottom two octaves only. It is mono because two
            notes a third apart at 40Hz beat at a rate you feel as lumpiness rather than hear
            as harmony. Last note wins, and{" "}
            <span className={styles.ui}>glide</span> slides into it, either always or
            only when a note arrives while another is still sounding, which is the 808
            slide.
          </p>
          <p>
            Most people cannot hear a 35Hz sine. A phone speaker starts around 500Hz
            and a laptop around 180Hz. The fix is harmonics: generate them and the ear
            rebuilds the fundamental it cannot hear.{" "}
            <span className={styles.ui}>drive</span> controls that harmonics path. At zero you get a
            genuinely pure sine, which is the right choice when something else in the
            mix is already carrying the note.
          </p>
          <ul>
            <li>
              <strong>The shaping is parallel and high-passed.</strong>{" "}
              <span className={styles.ui}>xover</span> is where it starts. Nothing
              below it is ever distorted, so the bottom stays clean however hard you
              drive.
            </li>
            <li>
              <strong><span className={styles.ui}>edge</span></strong> biases the
              signal before the drive, which makes the clipped pulse uneven, and an
              uneven pulse adds even harmonics. Four shapers: tube, fold, fuzz and
              rect.
            </li>
            <li>
              <strong><span className={styles.ui}>drop</span></strong> is the pitch
              envelope, the 808 beater. It spans 40 semitones and lands exactly on the
              note. <span className={styles.ui}>click</span> adds the band of noise
              that is often the only part of the note a small speaker reproduces.
            </li>
            <li>
              <strong><span className={styles.ui}>reso</span></strong> hangs the
              silverbox&apos;s ladder filter above the crossover, with its own envelope
              and its own accent. The acid never reaches the fundamental. At zero the
              whole stage is bypassed.
            </li>
          </ul>
          <p>
            The four knobs are <span className={styles.ui}>drive</span>,{" "}
            <span className={styles.ui}>tone</span>,{" "}
            <span className={styles.ui}>shape</span> and{" "}
            <span className={styles.ui}>decay</span>. The{" "}
            <span className={styles.ui}>tone</span> dropdown loads a complete patch:
            the trap 808, a distorted one, a pure sine, a reese, an acid sub and a dub
            sub.
          </p>
        </section>

        <section className={styles.section} id="breath">
          <h2>Breath</h2>
          <p>
            The wind instruments: saxes, clarinets, oboes and bassoons, trumpets,
            trombones, horns and tubas, flutes and pipes. Pick one from the
            instrument dropdown and play it; everything below is for changing it.
          </p>
          <p>
            A wind instrument is a breath, something the breath sets vibrating,
            and a tube. The <strong>exciter</strong> select is the second of
            those: a <em>reed</em> (saxes, clarinets, double reeds),{" "}
            <em>lips</em> (all the brass) or a <em>jet</em> of air over an edge
            (flutes). The body row is the tube: <em>bore</em> is a cylinder at the
            bottom, which has no even harmonics low down and is the hollow sound
            of a clarinet or a pan pipe, and a cone at the top; the two{" "}
            <em>formants</em> are peaks that stay put while the notes move, and
            where they sit is which instrument it is (230Hz a tuba, 500Hz a
            trombone, 650Hz an alto sax, 1.2kHz a trumpet); <em>mute</em> is a
            brass mute.
          </p>
          <p>
            <strong>Velocity is how hard you blow</strong>, so it is loudness and
            brightness together: a soft note is round and breathy, a hard one is
            brilliant. <em>dynamics</em> sets how much. The four sliders are the{" "}
            <em>tone</em>, the <em>air</em> you hear beside the note, the{" "}
            <em>vibrato</em> depth and the <em>release</em>. In the breath row,{" "}
            <em>tongue</em> is the difference between a ha and a ta,{" "}
            <em>swell</em> lets a held note fall away or grow, <em>growl</em>{" "}
            roughens it and <em>flutter</em> is a flutter tongue.
          </p>
          <p>
            The pitch row is what a player does to a note: vibrato that arrives
            late, a <em>scoop</em> up into the note, a <em>fall</em> off the end
            of it. <strong>Tie a note into the next one and it is slurred</strong>:
            no new attack, the pitch slides there. Set the mode to mono for a solo
            line. <em>players</em> puts up to four on every note, a few cents and
            a few milliseconds apart and spread across the stereo field: a horn
            section from one track.
          </p>
        </section>

        <section className={styles.section} id="vox">
          <h2>Vox</h2>
          <p>
            A singing voice, built the way a voice works: the vocal folds make a
            train of pulses, and the throat and mouth are resonances (formants)
            that the pulses ring. The pulses set the pitch and the effort, and the
            resonances set the vowel. A note can start with a consonant, and a
            choir of up to eight can sing each note.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>vowel</span> (u, o, a, e, i across the
              knob), <span className={styles.ui}>size</span> (soprano at the
              bottom, then alto, tenor, bass), <span className={styles.ui}>breath</span>{" "}
              (air in the voice, fading to a whisper in the top quarter) and{" "}
              <span className={styles.ui}>release</span>. An automation lane on the
              vowel sings a different vowel on each step.
            </li>
            <li>
              <strong><span className={styles.ui}>sings</span></strong> picks a
              phrase (doo wop, la la, shoo bee, hallelujah ...): every note sings
              the next syllable, a chord on one step shares one, and the phrase
              starts over when you press stop. With the phrase off, every note
              starts with the consonant beside it. The consonant goes before the
              step, so the vowel lands on the beat, the way a singer places a
              word. <span className={styles.ui}>bite</span> is how loud the
              consonants are. Or type your own lyric in the field beside it,
              one syllable a note:{" "}
              <span className={styles.ui}>twin kel twin kel lit tel star</span>. A
              syllable is a consonant, a vowel and a consonant, and the last
              consonant is sung as the note ends. Two vowels glide from one to the other (
              <span className={styles.ui}>ai</span> for &quot;eye&quot;,{" "}
              <span className={styles.ui}>ow</span> for &quot;now&quot;),{" "}
              <span className={styles.ui}>oo</span> is u, <span className={styles.ui}>ee</span>{" "}
              is i, and <span className={styles.ui}>mmm</span> is a hum. Spell it as it
              sounds: one consonant each side of the vowel. Or tick{" "}
              <span className={styles.ui}>phonetic</span> and type plain English.
              Vox looks each word up in a pronouncing dictionary and splits it into
              syllables, one a note. The line under the row shows what it will sing
              (<span className={styles.ui}>the night is young</span> is sung{" "}
              <span className={styles.ui}>da nait iz yan</span>). The dictionary
              loads the first time you tick the box, and Vox guesses any word it does
              not know from its letters.
            </li>
            <li>
              <strong>The vibrato comes in late</strong>, after{" "}
              <span className={styles.ui}>delay</span>, and fades in.{" "}
              <span className={styles.ui}>drift</span> is the wander in pitch and the
              scoop up into each note that make it sound like a person. At zero it
              sings like a machine. <span className={styles.ui}>growl</span> is the rasp of a
              pushed or chanting voice.
            </li>
            <li>
              <strong><span className={styles.ui}>voices</span></strong> is the
              choir: copies of the voice per note, detuned and spread across the
              stereo field.{" "}
              <span className={styles.ui}>mono</span> is a lead singer instead: last
              note wins, and a note arriving while another sounds slides into it.
            </li>
          </ul>
          <p>
            The <span className={styles.ui}>voice</span> dropdown loads a complete
            setup: a choir on aah, angels on ooh, a basso, a soul lead, doo wop
            backing, a robot choir, a monk chant, a whisper and a hallelujah.
          </p>
        </section>

        <section className={styles.section} id="lancet">
          <h2>Lancet</h2>
          <p>
            A snare drum synthesizer with seven ways of making a snare, picked
            with the <span className={styles.ui}>model</span> dropdown: analog
            (sine shells and noise, the early drum machines), slap (sines through
            a waveshaper under a bright clipped noise), modal (a drum head&apos;s
            own partials plus noise), physical (an exciter through resonant delay
            lines, with wires), fm (a carrier under two modulators and noise),
            granular (a snare under a cloud of grains from a rattle, a chain,
            paper, a coin or sand) and blend (layered high and body layers, through
            an old sampler).
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>timbre</span>,{" "}
              <span className={styles.ui}>color</span>,{" "}
              <span className={styles.ui}>fx</span> and{" "}
              <span className={styles.ui}>decay</span>. What timbre and color do
              changes with the model (the status line says, when you pick one):
              on most, timbre is the noise and color the body. fx is each
              model&apos;s own effect, clean at the bottom: a clipper, a
              multiband drive, a fold, a compressor, a lo-fi sampler. The step&apos;s
              note is the pitch, C2 the middle of a two-octave range, and{" "}
              <span className={styles.ui}>tune</span> trims it.
            </li>
            <li>
              <strong><span className={styles.ui}>velocity</span></strong> is how
              much a step&apos;s velocity does: the level, and a little of the
              brightness and the length with it, so a ghost note is a ghost note.
            </li>
            <li>
              <strong>The random row</strong> throws a knob on every hit: decay,
              timbre, color, pitch, fx, level, and the chance of a different model.
              A little on timbre and level sounds like a drummer. Model at half gives
              a different snare on every hit.
            </li>
          </ul>
          <p>
            The <span className={styles.ui}>strike</span> dropdown loads a complete
            setup: a tight or fat analog snare, a slap crack, a wood or piccolo
            modal, a tin head, an fm clap, a metal fm, coins on the head, boom bap,
            dusty funk, and one that rolls the dice.
          </p>
        </section>

        <section className={styles.section} id="halo">
          <h2>Halo</h2>
          <p>
            A cymbal synthesizer: hats, rides, crashes, chinas, splashes and a
            gong from one instrument, four ways, picked with the{" "}
            <span className={styles.ui}>model</span> dropdown: metal (the
            808&apos;s six square waves through two bandpasses, the drum machine
            hat), fm (inharmonic carrier and modulator pairs, the digital
            cymbal), modal (forty partials on a plate&apos;s series, each dying
            faster the higher it sits, the acoustic one) and noise (two bands of
            noise, a shaker or a trashy splash).
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>tone</span>,{" "}
              <span className={styles.ui}>size</span>,{" "}
              <span className={styles.ui}>spread</span> and{" "}
              <span className={styles.ui}>decay</span>. Tone is dark to bright, and
              it is read while a cymbal rings, so a lane on it opens a crash that
              is already sounding. Size scales every partial together: small is a
              hat, big a crash, the bottom a gong. Spread is each model&apos;s own
              character (the status line says, when you pick one). The step&apos;s
              note is the pitch, and <span className={styles.ui}>tune</span> trims it.
            </li>
            <li>
              <strong><span className={styles.ui}>trig</span> or{" "}
              <span className={styles.ui}>choke</span></strong>. Trig lets hits ring
              over each other, as crashes do. Choke makes it a hi-hat. A hit stops
              when its step ends, and the next hit cuts off the one before. So on one
              track, a short step is a closed hat and a tied step is an open one.
            </li>
            <li>
              <strong><span className={styles.ui}>stick</span></strong> is the tick
              of the strike, <span className={styles.ui}>bloom</span> the swell a
              crash makes after the hit (all the way up, a cymbal that rises into
              the beat), <span className={styles.ui}>width</span> the stereo spread
              (it still sums to the cymbal on a mono speaker) and{" "}
              <span className={styles.ui}>vary</span> how much every hit differs, so
              a ride pattern is not one sample eight times.
            </li>
          </ul>
          <p>
            The <span className={styles.ui}>cymbal</span> dropdown loads a complete
            setup: 808 closed and open hats, a pedal hat, an fm hat, a ride and its
            bell, a crash, a china, a splash, a gong, an fm crash, a shaker, trash,
            and a reverse swell.
          </p>
        </section>

        <section className={styles.section} id="siege">
          <h2>Siege</h2>
          <p>
            A bass drum synth, a siege engine for the low end. It is a sine under a
            pitch envelope and an amplitude envelope, with a drive that comes after
            the envelope. That order makes the sound. A drive in front of an
            envelope distorts the whole note by the same amount. Behind it, the
            drive crushes the loud start and leaves the quiet tail a clean sub. It
            also lifts that tail up to twelve times, so a driven kick sounds longer
            and a long one turns into a rumble.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>drive</span>,{" "}
              <span className={styles.ui}>click</span> (how far above the note the
              pitch starts, up to six octaves),{" "}
              <span className={styles.ui}>depth</span> (how long it takes to fall
              onto the note: a millisecond is a tick, a quarter second is the
              909&apos;s sweep) and <span className={styles.ui}>decay</span> (the
              body, 50ms to four seconds).
            </li>
            <li>
              <strong>Two drives.</strong>{" "}
              <span className={styles.ui}>fold</span> is a two-stage wavefolder:
              it reflects the wave instead of flattening it, so it keeps making new
              harmonics as it is driven. Then a soft knee squashes the peaks, so it
              acts more like compression than distortion.{" "}
              <span className={styles.ui}>clip</span> is a clipper. It makes odd
              harmonics and turns into a square almost at once: the harshest and
              loudest of the two.
            </li>
            <li>
              <strong>The note is the pitch</strong>, an octave either way with{" "}
              <span className={styles.ui}>tune</span>.{" "}
              <span className={styles.ui}>lock</span> keeps the tuning you set and
              lets a note only move the kick by whole octaves, so a sequence that
              wanders never detunes the drum.
            </li>
            <li>
              <strong><span className={styles.ui}>trig</span> ignores the
              step&apos;s length</strong>, as a drum does.{" "}
              <span className={styles.ui}>gate</span> holds the body for as long as
              the step is held and lets it decay when the step ends. Write notes,
              ties and a little glide, and it becomes a bassline.
            </li>
            <li>
              <strong><span className={styles.ui}>low cut</span></strong> is a
              third-order 30Hz filter that takes the infrasound a driven sub makes
              and leaves a C1 alone. <span className={styles.ui}>floor</span> is the
              level a step at velocity 0 plays at. A full-velocity step always plays
              at full level.
            </li>
          </ul>
          <p>
            The <span className={styles.ui}>kick</span> dropdown loads a complete
            setup: an 808, a 909,
            a techno kick, a rumble, a tick, a gabber kick, a sub drum, a hard
            trance kick and a bassline.
          </p>
        </section>

        <section className={styles.section} id="squall">
          <h2>Squall</h2>
          <p>
            One synth voice you can patch into any drum: two oscillators, two
            digital hits, a filter that can feed back into itself, and a drive and
            a compressor at the end. Load a patch, then build a kit from several
            squall tracks. It plays basses and stabs too.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are <span className={styles.ui}>cutoff</span>, <span className={styles.ui}>env</span> (how far
              the filter opens at the hit), <span className={styles.ui}>bend</span> and <span className={styles.ui}>decay</span>. The middle
              of <span className={styles.ui}>bend</span> does nothing. To the right the pitch falls onto the
              note, to the left it rises.
            </li>
            <li>
              <strong>The hits</strong> are noise, metal, grit, wires, clap, stick,
              skin, bell, shaker and zap. The oscillators and the hits each have
              their own <span className={styles.ui}>decay</span>, so a snare can be a short tone under long
              wires.
            </li>
            <li>
              <strong><span className={styles.ui}>mono</span> or <span className={styles.ui}>poly</span>.</strong> In mono each hit cuts the
              last. In poly up to six ring over each other, and chords play.
            </li>
            <li>
              <strong><span className={styles.ui}>trig</span> or <span className={styles.ui}>gate</span>.</strong> Trig ignores the
              step&apos;s length. Gate holds the sound for as long as the step does,
              for basses and open hats.
            </li>
            <li>
              <strong><span className={styles.ui}>feedback</span></strong> adds weight when it is low and howls
              when it is high. It dies with the hit.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="trellis">
          <h2>Trellis</h2>
          <p>
            A chord synth: write one note and it plays the whole chord, with a bass
            under it. Put a root on a step, hold it for as long as the chord should
            last, and pick how it is played. The idea comes from the Orchid ORC-1;
            the sounds are our own.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>voicing</span> (root position in the
              middle, inverted down to the left and up to the right),{" "}
              <span className={styles.ui}>tone</span>,{" "}
              <span className={styles.ui}>ensemble</span> (a stereo chorus) and{" "}
              <span className={styles.ui}>decay</span>. A lane on voicing moves each
              chord to a new inversion.
            </li>
            <li>
              <strong>The chord.</strong> <span className={styles.ui}>in key</span>{" "}
              builds it from the song&apos;s scale, or from C major when no scale is on.
              You can also ask for major, minor, sus or dim, and add a 6, 7 or 9. A
              step that has a chord of its own keeps it.
            </li>
            <li>
              <strong>Playing it.</strong> At once, strummed, loosely, raked like a
              harp, as an arp, or as stabs in a 3-3-2 rhythm. The last two run for as
              long as the step is held.
            </li>
            <li>
              <strong>The bass</strong> follows the root: held, pulsing, on its own, or
              off.
            </li>
            <li>
              <strong>Nine engines:</strong> analog, fm, a reed piano, wandering
              pulses, a wall of detuned saws, a drawbar organ, hard sync, a plucked
              string and a choir. <span className={styles.ui}>tone</span> means
              something different on each: on the organ it pulls out drawbars, on the
              choir it moves the vowel.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="hellsine">
          <h2>Hellsine</h2>
          <p>
            A sine wave torn through a pedal chain: the industrial and metal synth
            sound, where the source is nothing but a sine and everything that makes
            it huge is what it goes through. Clean, it is the purest sound in the
            studio. Every harmonic you hear comes from the chain.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>drive</span> (up to 44dB, with the level
              held roughly steady, so it changes the character and not the volume),{" "}
              <span className={styles.ui}>tone</span> (a lowpass after the drive),{" "}
              <span className={styles.ui}>fold</span> (each voice wrapped back on
              itself before the drive) and <span className={styles.ui}>decay</span>.
              The mixer row is the sine, a sine an octave under, a sine an octave
              over, and noise.
            </li>
            <li>
              <strong>Three drive stages.</strong>{" "}
              <span className={styles.ui}>fuzz</span> is two asymmetric fuzzes
              stacked, thick and compressed; <span className={styles.ui}>bias</span>{" "}
              starves it into a sputter. <span className={styles.ui}>clip</span> is a
              hard clipper. <span className={styles.ui}>rectify</span> is an octave
              fuzz: the note doubles an octave up and spits.
            </li>
            <li>
              <strong>The chain</strong>: <span className={styles.ui}>crush</span>{" "}
              (sample rate and bits down together),{" "}
              <span className={styles.ui}>chaos</span> (feedback around the drive;
              past half it screams, and it stops when the notes do),{" "}
              <span className={styles.ui}>gate</span> (a noise gate keyed on the
              sine before the drive, so a riff of short steps is chugs with dead air
              between them) and <span className={styles.ui}>width</span>{" "}
              (mono-safe).
            </li>
            <li>
              <strong>The dive</strong> starts each new note up to two octaves above
              and drops it into place, over 5ms to a second.{" "}
              <span className={styles.ui}>mono</span> plays one voice that slides
              between held notes (the track&apos;s glide) without a new dive or
              envelope.
            </li>
            <li>
              <strong>Patches</strong>: sine bass, power chug, ripsaw, octave snarl,
              dive bomb, glitch grind, feedback howl, clean sub.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="cartridge">
          <h2>Cartridge</h2>
          <p>
            The chiptune voice: a game console&apos;s sound chip, and the tricks
            people used to get whole songs out of one. Eight voices, each with a
            chip of its own, or one.
          </p>
          <ul>
            <li>
              <strong>Four channels</strong> on the mixer row: two pulse waves, a
              wave drawn in 32 steps of 4 bits (triangle, saw, sine, organ, bell,
              growl) and noise. <span className={styles.ui}>shape</span> sets the
              first pulse&apos;s width in eight steps; the second has its own width,
              an interval and a detune. <span className={styles.ui}>walk</span>{" "}
              steps through the widths by itself.
            </li>
            <li>
              <strong>The arp.</strong> On <span className={styles.ui}>chord</span>,
              write a chord on a step and one voice races through its notes. The
              others (octave, major, minor and so on) do it from a single note.
            </li>
            <li>
              <strong>Pitch</strong>: <span className={styles.ui}>sweep</span>{" "}
              starts a note up to four octaves above or below and runs to it, which
              is a kick on a low note and a laser on a high one.{" "}
              <span className={styles.ui}>vibrato</span> comes in after{" "}
              <span className={styles.ui}>vib wait</span>.
            </li>
            <li>
              <strong>Noise</strong> follows the note: low is a rumble, high is
              hiss. On <span className={styles.ui}>short</span> it is a metallic tone
              at the note.
            </li>
            <li>
              <strong>Patches</strong>: hero lead, chord racer, power up, pixel bass,
              buzz bass, final boss, title screen, ice cave, coin, laser, and a drum
              kit of chip kick (play it around C2), noise snare (C4) and tin hat (C6).
            </li>
          </ul>
        </section>

        <section className={styles.section} id="gloss">
          <h2>Gloss</h2>
          <p>
            The hyperpop synth: bright, elastic and too loud on purpose. Eight
            voices, or one that slides.
          </p>
          <ul>
            <li>
              <strong>Four sources</strong> on the mixer row: a swarm of five saws,
              the plastic (one sine bending another, from rubber to metal), a sub
              and noise. <span className={styles.ui}>swarm</span> spreads the saws, <span className={styles.ui}>bright</span> opens the
              filter on everything but the plastic.
            </li>
            <li>
              <strong><span className={styles.ui}>squash</span></strong> levels three bands and clips them. It
              makes the sound denser, not louder.
            </li>
            <li>
              <strong><span className={styles.ui}>slide in</span></strong> starts each note up to two octaves off
              and runs it into tune. From below it is a bubble, from above a squeak.
            </li>
            <li>
              <strong>Stutter</strong> chops a held note into repeats in time with the
              song, and <span className={styles.ui}>climb</span> moves each one up or down. It needs a note longer
              than one repeat.
            </li>
            <li>
              <strong><span className={styles.ui}>talk</span></strong> puts the sound through a mouth, and{" "}
              <span className={styles.ui}>vowel</span> moves it through ah, eh, ee, oh and oo.
            </li>
            <li>
              <strong>Patches</strong>: sugar rush, glitter lead, latex pop, plastic
              bass, blown 808, tin heart, sticker bells, chop shop, zip line, squeak
              toy, cloud nine, meltdown.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="creature">
          <h2>Creature</h2>
          <p>
            A note here is a crowd: up to forty-eight creatures, each making a short
            call over and over. Six notes at once, a flock each, or one flock that
            flies between them.
          </p>
          <ul>
            <li>
              <strong>Four kinds of call</strong> on the mixer row: pings, chirps,
              wings and drops. The levels are how common each one is.
            </li>
            <li>
              <strong><span className={styles.ui}>flock</span></strong> is how near the note they sit, from two
              octaves either way to in tune. Draw a lane on it and a cloud snaps into a
              chord. <span className={styles.ui}>count</span> is how many, <span className={styles.ui}>chatter</span> how often each one calls
              and <span className={styles.ui}>length</span> how long a call is.
            </li>
            <li>
              <strong><span className={styles.ui}>gather</span></strong> is how long they take to reach the note.
              With one flock, it is how slowly they fly to the next.
            </li>
            <li>
              <strong><span className={styles.ui}>sync</span></strong> makes them listen to each other, like
              fireflies, until they call together. The menu beside it puts them in time
              with the song.
            </li>
            <li>
              <strong><span className={styles.ui}>panic</span></strong> startles them now and then. They scatter and
              come back.
            </li>
            <li>
              <strong>Patches</strong>: into focus, first rain, fireflies, night meadow,
              hive, starlings, glass dust, murmur, tree frogs, hail, low hum, startled.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="foundry">
          <h2>Foundry</h2>
          <p>
            A cold, digital mono synth with eight machines in it. Pick a machine and
            it decides what <span className={styles.ui}>shape</span>, <span className={styles.ui}>edge</span> and <span className={styles.ui}>body</span> do.
            The filter and the amp behind it stay the same. It is at its best when
            something changes on every step, so draw lanes on those three knobs.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Machine</th><th>What the knobs do</th></tr>
              </thead>
              <tbody>
                <tr><td>swarm</td><td>Seven saws. shape detunes them, edge brings up the six at the sides, body adds a sub.</td></tr>
                <tr><td>pulse</td><td>A pulse. shape is its width, edge adds a second one and detunes it, body adds a sub.</td></tr>
                <tr><td>stack</td><td>Four oscillators on one note. shape picks the chord, edge goes from saw to pulse, body detunes.</td></tr>
                <tr><td>chip</td><td>One synced oscillator. shape goes triangle, saw, square, sliver, edge sweeps the sync, body rings it.</td></tr>
                <tr><td>table</td><td>Sixteen digital waves. shape scans them, edge bends the cycle, body adds the octave below.</td></tr>
                <tr><td>fm</td><td>Two sines. shape picks the ratio, edge is how much, body is feedback.</td></tr>
                <tr><td>strike</td><td>A struck sine with two modulators that die first. shape tunes them, edge is how hard, body how long they ring.</td></tr>
                <tr><td>throat</td><td>A buzz through four formants. shape is the vowel, edge the size of the throat, body the breath.</td></tr>
              </tbody>
            </table>
          </div>
          <ul>
            <li>
              <strong>The filter is a window.</strong> <span className={styles.ui}>base</span> is its bottom
              and <span className={styles.ui}>width</span> is how far up it reaches, so moving the base
              slides the whole window through the sound.
            </li>
            <li>
              <strong>The amp</strong> stays full for the <span className={styles.ui}>hold</span>, then falls
              over the <span className={styles.ui}>decay</span>. With decay all the way up a note lasts as
              long as its step.
            </li>
            <li>
              <strong><span className={styles.ui}>mono</span></strong> slides between overlapping notes.
               <strong><span className={styles.ui}>poly</span></strong> plays up to six at once.
            </li>
            <li>
              <strong><span className={styles.ui}>rate</span></strong> lowers the sample rate, for grit and
              ringing. At zero it does nothing.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="leviathan">
          <h2>Leviathan</h2>
          <p>
            A big wavetable synth, made for basses that move in time. Hold a long
            note and the <span className={styles.ui}>wobble</span> plays the rhythm. It does wide leads,
            stabs and pads too.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are <span className={styles.ui}>position</span> (where the
              oscillators sit in their wavetables), <span className={styles.ui}>cutoff</span>, <span className={styles.ui}>wobble</span>
              (how deep it goes) and <span className={styles.ui}>decay</span>.
            </li>
            <li>
              <strong>The wobble</strong> follows the tempo and starts with each
              note. It only closes the filter, so set the cutoff where you want it
              fully open. Choose <span className={styles.ui}>steps</span> to draw it with the eight step knobs.
            </li>
            <li>
              <strong>Oscillator 3 is the low end.</strong> It stays in the middle
              however many <span className={styles.ui}>voices</span> you stack on the other two, so the bass
              holds together.
            </li>
            <li>
              <strong>Two filters</strong> run one after the other, or side by side
              in <span className={styles.ui}>parallel</span>. <span className={styles.ui}>feedback</span> sends them back into
              themselves, from thick to howling.
            </li>
            <li>
              <strong><span className={styles.ui}>mono</span></strong> slides between overlapping notes.
              <strong> <span className={styles.ui}>poly</span></strong> plays up to six at once.
            </li>
          </ul>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Wavetable</th><th>Turning position up</th></tr>
              </thead>
              <tbody>
                <tr><td>plain</td><td>Sine, triangle, saw, square, thin pulse.</td></tr>
                <tr><td>growl</td><td>Phase modulation, deeper all the way: a throat opening.</td></tr>
                <tr><td>talk</td><td>Two formants passing each other: vowels.</td></tr>
                <tr><td>rip</td><td>A hard sync sweep: tearing.</td></tr>
                <tr><td>grind</td><td>A triangle folded over and over: metal and grit.</td></tr>
                <tr><td>shard</td><td>A sine in fewer and fewer steps: digital edges.</td></tr>
                <tr><td>reed</td><td>One bump a cycle, narrowing: soft to buzzing.</td></tr>
                <tr><td>hive</td><td>A comb moving over a bright wave: phasing.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.section} id="manifold">
          <h2>Manifold</h2>
          <p>
            A polysynth whose oscillators move. Each one scans through a row of
            eight waves, melting from one to the next, and is then bent by two
            mutators in a chain. Two filters come after. Eight voices, or one that
            glides.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are{" "}
              <span className={styles.ui}>scan</span> (where oscillator 1 is in its
              bank), <span className={styles.ui}>cutoff</span>,{" "}
              <span className={styles.ui}>mutate</span> (all four mutators at once:
              none at the bottom, as you set them in the middle, double at the top)
              and <span className={styles.ui}>decay</span>. Put an LFO on scan or
              mutate and the sound keeps changing.
            </li>
            <li>
              <strong>The banks</strong>: analog, drawbar, glass, vowel, shard
              (jagged), sweep (a resonance climbing), brass, reed (clarinet to
              oboe to squeezebox), strings, tine (electric piano) and chip (a
              sine in fewer and fewer steps).
            </li>
            <li>
              <strong>The mutators</strong>: three kinds of fm, fm from oscillator
              3, <span className={styles.ui}>stack</span> (five detuned copies),{" "}
              <span className={styles.ui}>phase</span> (hollow),{" "}
              <span className={styles.ui}>sync</span> (tearing),{" "}
              <span className={styles.ui}>width</span>,{" "}
              <span className={styles.ui}>squeeze</span> (thin, nasal) and{" "}
              <span className={styles.ui}>mirror</span>. The second one on each
              oscillator works on what the first one made, so the order matters.
            </li>
            <li>
              <strong>Two filters</strong>. The first is a ladder, or{" "}
              <span className={styles.ui}>vowel</span>, where the cutoff speaks: u,
              o, a, e, i. The second morphs from lowpass to highpass. Run them in
              series, in parallel, or split, with an oscillator in each.
            </li>
            <li>
              <strong>The filter envelope</strong> can also move the scan and the
              mutate amount, so every note travels through the waves on its own.
            </li>
          </ul>
        </section>
        <section className={styles.section} id="ladder">
          <h2>Ladder</h2>
          <p>
            A two-oscillator semi-modular, after the Moog Grandmother. The
            oscillators and noise go into a mixer, the mixer feeds the four-pole
            ladder filter, and the filter feeds the amplifier, a highpass and a
            spring reverb. One envelope works both the filter and the volume.
            The filter thins out as the resonance climbs, and past about three
            quarters of the knob it whistles on its own.
          </p>
          <ul>
            <li>
              <strong>The four knobs</strong> are the filter&apos;s:{" "}
              <span className={styles.ui}>cutoff</span>,{" "}
              <span className={styles.ui}>reso</span> (the resonance),{" "}
              <span className={styles.ui}>env amt</span> (how far the
              envelope moves the filter, up to five octaves) and{" "}
              <span className={styles.ui}>decay</span> (the envelope&apos;s
              decay). The rest of the front plate is in the panel.
            </li>
            <li>
              <strong>The oscillators.</strong> Each has an octave switch and
              four waves: triangle, saw, square and a narrow pulse. Osc 2 tunes
              smoothly up to seven semitones either way, and a few hundredths of
              a semitone gives you the detune.
            </li>
            <li>
              <strong>Sync</strong> restarts osc 2 every time osc 1 comes round,
              so its tuning becomes a tone colour, and reaches three times as
              far. Turn up{" "}
              <span className={styles.ui}>env&gt;osc2</span> for the tearing
              sync lead. <span className={styles.ui}>fm</span> sends osc 1 into
              osc 2, for bells and clang.
            </li>
            <li>
              <strong>The mixer is the overdrive.</strong> Push both oscillators
              past half and it starts to saturate.
            </li>
            <li>
              <strong>The envelope</strong> has its attack, sustain and release
              in the panel. With <span className={styles.ui}>vca kb rls</span>, the
              note holds flat while it lasts and the envelope works only the
              filter. <span className={styles.ui}>env -</span> makes it shut the
              filter rather than open it.
            </li>
            <li>
              <strong>Drone</strong>, <span className={styles.ui}>vca drone</span>,
              leaves the volume open. The first note starts it and it sounds
              until you stop or mute the track, or reach a section where the
              track has no notes. Each new note moves the pitch, at the
              track&apos;s glide, and works the filter. It always plays one note.
            </li>
            <li>
              <strong>Modulation</strong> goes through the{" "}
              <span className={styles.ui}>wheel</span>. The{" "}
              <span className={styles.ui}>pitch</span>,{" "}
              <span className={styles.ui}>cutoff</span> and{" "}
              <span className={styles.ui}>width</span> knobs set how far each one
              goes with the wheel all the way up. The rate runs from a
              fifteen-second sweep into the audio range, and the waves include
              sample and hold.
            </li>
            <li>
              <strong>Spring</strong> is the reverb, dry at the left and all
              spring at the right. It rings on after the note.
            </li>
            <li>
              <strong>Mono plays like the machine.</strong> The last note wins,
              or the lowest or highest if you choose, and the track&apos;s glide
              is the glide knob. Poly plays six notes at once, for chords.
            </li>
            <li>
              <strong>Fifteen patches</strong> in the panel&apos;s dropdown,
              from a bass and a sync lead to the filter whistling by itself.
            </li>
          </ul>
          <p>
            Songs made with the older ladder, which had three oscillators and two
            envelopes, open with the nearest settings this one has.
          </p>
        </section>

        <section className={styles.section} id="sampler">
          <h2>Samples</h2>
          <p>
            Choose <span className={styles.ui}>sampler</span> as a track&apos;s engine
            and it asks for a source: a file from your machine, or one of the bundled
            drum kits. After that the waveform button in the track header opens the
            sample editor.
          </p>
          <p>
            Three of the kits are real drums, recorded with real mics: Salamander (a
            punchy garage rock kit), Virtuosity (a dry jazz club kit) and DRS (a big
            multi-mic rock kit). Each has a kick, snare, rim, closed and open hat, a
            high and a floor tom, a ride and a crash. Put each piece on its own track,
            and keep the whole part on one kit so it sounds like one room.
          </p>
          <p>
            For a real guitar or bass, pick one of the{" "}
            <span className={styles.ui}>instruments</span> instead: acoustic guitar, nylon
            guitar, sampled electric guitar and sampled electric bass. Each has a
            recording every few notes, so no note is stretched far from a real one. <span className={styles.ui}>tone</span> darkens
            it and <span className={styles.ui}>release</span> sets how long a note rings
            after its step. The electric guitar engine is something else: a model of a
            whole rig that you can drive and shape.
          </p>
          <ul>
            <li>Trim the start and end, and fade either edge.</li>
            <li>Slice a loop and play the slices from the grid, one per note.</li>
            <li>Fit a loop to the tempo, or leave it at its natural speed.</li>
            <li>Keep pitch locked so a tempo-fitted loop stays in tune, or unlock it and play the sample melodically.</li>
          </ul>
          <p>
            Files you load stay in your browser. They only go anywhere if you save the
            session to an account or make a share link.
          </p>
        </section>

        <section className={styles.section} id="wavetable">
          <h2>The wavetable editor</h2>
          <p>
            With the wavetable engine selected, the waveform button opens an editor
            where you draw the sound. A wavetable is a series of frames, each a single
            cycle of a waveform, and the wave knob sweeps between them.
          </p>
          <ul>
            <li><strong>Draw</strong> straight onto the canvas, or build the shape with the harmonic sliders underneath.</li>
            <li><strong>Load</strong> a starting point: basic shapes, or any of the bundled waveforms.</li>
            <li><strong>Add frames</strong> and the wave knob morphs smoothly between them.</li>
            <li><strong>Unison</strong> stacks up to 7 copies of the voice per note, spread apart by the track&apos;s detune knob.</li>
            <li><strong>Wave scan</strong> sweeps through the frames on its own. Set the speed (free, or in time with the tempo), the direction, and how much of the table it covers. Retrigger restarts the sweep on every note.</li>
          </ul>
        </section>

        <section className={styles.section} id="shaping">
          <h2>Filter, effects and dynamics</h2>
          <p>Each track has its own chain, opened from the buttons under its name.</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Panel</th><th>What it holds</th></tr>
              </thead>
              <tbody>
                <tr><td>filter</td><td>A low-pass filter with cutoff and resonance. The classic way to open and close a sound.</td></tr>
                <tr><td>env</td><td>An envelope that sweeps the filter on every note: how far it moves, and how it attacks, decays, sustains and releases.</td></tr>
                <tr><td>fx</td><td>The effects chain, below.</td></tr>
                <tr><td>eq</td><td>Five bands (low, lo mid, mid, hi mid and high) for sitting a track in the mix.</td></tr>
                <tr><td>comp</td><td>Compression, either on the track itself or ducked by another track, which is how you get a bass pumping under a kick.</td></tr>
              </tbody>
            </table>
          </div>
          <h3>The effects chain</h3>
          <p>
            Effects run in the order they appear in the panel, starting with{" "}
            <span className={styles.ui}>amp</span>.{" "}
            <span className={styles.ui}>drive</span> pushes the signal into everything
            that follows, so fuzz, the wave shaper, tape saturation and the crusher
            all bite harder, and <span className={styles.ui}>out</span> trims the
            level back afterwards. Both sit at unity in the middle.
          </p>
          <p>
            Then come vinyl and cassette (wear, warble and noise), fuzz, ring
            modulation, a wave shaper, a bit crusher, auto-wah, chorus, phaser,
            flanger, pitch shift, delay and reverb. Each has a wet or amount control
            that does nothing at zero, so you can poke around the panel safely. The
            vinyl crackle and cassette hiss only sound while the track is playing, so
            a muted or stopped track is silent.
          </p>
          <p>
            The bit crusher has a <span className={styles.ui}>rate</span> as well as{" "}
            <span className={styles.ui}>bits</span>: the sample rate it runs at, from
            48k down to 250Hz. Bits alone only adds a noise floor under the sound. The
            sampler grit comes from rate, because anything above half of it folds back
            down out of tune with the track.
          </p>
          <p>
            <span className={styles.ui}>prism</span> is four effects in one stage:
            character (a drive or a fuzz), movement (a doubler, a phaser, a tremolo),
            diffusion (echoes and a reverb) and texture (tape, a filter, dropouts).
            Each has a type and an amount, and an amount of zero takes that effect
            out. <span className={styles.ui}>route</span> sets how the four are
            wired. On <span className={styles.ui}>split</span>, each effect works on
            the dry sound alone and the results add up. On{" "}
            <span className={styles.ui}>chain</span>, each effect feeds the next,
            so the echo repeats the fuzz. A song saved before the route control
            opens on <span className={styles.ui}>chain</span> and sounds as it did.
          </p>
          <p>
            <span className={styles.ui}>fuzz gun</span> fires the track as shots on the
            sequencer's grid. <span className={styles.ui}>rate</span> is how long a shot
            is, from 1/64 to a quarter, and <span className={styles.ui}>gate</span> is how
            much of it is open. Each shot goes through an octave fuzz, and a resonant
            filter falls on every one (<span className={styles.ui}>zap</span>,{" "}
            <span className={styles.ui}>sweep</span>), with a ring modulator falling with
            it (<span className={styles.ui}>laser</span>). The{" "}
            <span className={styles.ui}>pattern</span> picks which shots fire (gallop,
            bursts), and <span className={styles.ui}>spray</span> skips a few, the same
            ones every time. Turned all the way up, the gaps between shots are silence.
            Put it on a long sustained note for the machine gun of industrial and metal
            records. With the transport stopped it keeps firing at the last tempo.
          </p>
          <p>
            <span className={styles.ui}>distortion</span> is after the one sequencers
            came with in the early 2000s. <span className={styles.ui}>model</span>{" "}
            picks one of five circuits, from soft to evil, and{" "}
            <span className={styles.ui}>drive</span> is how much.{" "}
            <span className={styles.ui}>shape</span> pulls the quiet parts up into the
            dirt, and <span className={styles.ui}>contour</span> takes the fizz off.
          </p>
          <p>
            <span className={styles.ui}>overdrive</span> is a small guitar amp, from
            the same days.{" "}
            <span className={styles.ui}>style</span> picks one of six amps and{" "}
            <span className={styles.ui}>drive</span> pushes it while the level stays
            about put. <span className={styles.ui}>bass</span>,{" "}
            <span className={styles.ui}>mid</span> and{" "}
            <span className={styles.ui}>hi</span> shape what comes out. Turn{" "}
            <span className={styles.ui}>speaker</span> off for the bare amp, brighter
            and rawer.
          </p>
          <p>
            The <span className={styles.ui}>flanger</span> is a model of a rack unit
            from 1980, two analog delay lines swept against the track.{" "}
            <span className={styles.ui}>manual</span> sets where the delay sits and{" "}
            <span className={styles.ui}>depth</span> how far it sweeps from there, so
            with depth down you can sweep it by hand.{" "}
            <span className={styles.ui}>fbk</span> feeds it back on itself, up to a howl.{" "}
            <span className={styles.ui}>width</span> sweeps the two sides apart, and{" "}
            <span className={styles.ui}>follow</span> lets louder notes push the sweep.
            Set <span className={styles.ui}>delay</span> to double for a longer delay
            that thickens instead of whooshing. A wet of about half cuts the deepest
            notches.
          </p>
          <p>
            Nine more stages sit in the same rack.{" "}
            <span className={styles.ui}>tape stop</span> slows the track to a halt and
            spins it back up, every few bars on the bar line or when you pull{" "}
            <span className={styles.ui}>brake</span>.{" "}
            <span className={styles.ui}>pump</span> shapes the level on the beat, a
            sidechain duck without a kick or a trance gate.{" "}
            <span className={styles.ui}>resonator</span> rings tuned strings from the
            track, on its own notes, so drums become chords.{" "}
            <span className={styles.ui}>harmonizer</span> adds two pitched voices in the
            song's key. <span className={styles.ui}>ott</span> squashes three bands up
            and down at once. <span className={styles.ui}>rotary</span> is a spinning
            speaker; turn <span className={styles.ui}>speed</span> and the rotors take
            their time to get there. <span className={styles.ui}>shimmer</span> is a
            reverb whose tail climbs in pitch.{" "}
            <span className={styles.ui}>talk box</span> puts the track through a mouth,
            and can say a new vowel on every step.
          </p>
          <p>
            The <span className={styles.ui}>granulator</span> keeps the last few
            seconds of the track and plays them back as a cloud of short grains.{" "}
            <span className={styles.ui}>size</span> and{" "}
            <span className={styles.ui}>density</span> go from a crackle to a smear,{" "}
            <span className={styles.ui}>position</span> and{" "}
            <span className={styles.ui}>spray</span> choose where in the past the
            grains come from, and <span className={styles.ui}>pitch</span>,{" "}
            <span className={styles.ui}>scatter</span> and{" "}
            <span className={styles.ui}>reverse</span> change how each one plays. Pull{" "}
            <span className={styles.ui}>freeze</span> past halfway to hold the sound and
            turn it into a pad. Set <span className={styles.ui}>timing</span> to sync
            and the grains land on the sequencer&apos;s grid, where{" "}
            <span className={styles.ui}>spray</span> shuffles the beat by whole steps.
          </p>
          <p>
            The <span className={styles.ui}>tape echo</span> is a loop of tape with
            three playback heads. <span className={styles.ui}>time</span> sets how far
            off the first one is, as a note value or, on free, in milliseconds; the
            other two are twice and three times as far, and{" "}
            <span className={styles.ui}>heads</span> picks which are on. Turn the time
            while it plays and the echoes bend in pitch. Each repeat loses some top (
            <span className={styles.ui}>tone</span>), loses some bottom (
            <span className={styles.ui}>low cut</span>) and picks up some dirt (
            <span className={styles.ui}>drive</span>). Push{" "}
            <span className={styles.ui}>repeats</span> past ninety percent and it runs
            away, until the track has been quiet for a few seconds. To throw single notes
            into it, set <span className={styles.ui}>feed</span> to zero and open it on
            a step with a lane.
          </p>
          <p>
            <span className={styles.ui}>glide</span> lives here too. It slides the
            pitch between notes instead of jumping, for portamento leads and basses.
          </p>
        </section>

        <section className={styles.section} id="bus">
          <h2>Fx buses</h2>
          <p>
            Everything in the panels above belongs to one track. So does the mod
            matrix, and so do the automation lanes. An{" "}
            <span className={styles.ui}>fx bus</span> lets several tracks share
            them. It is a track with no instrument, and other tracks pass through it
            on the way to the master.
          </p>
          <p>
            Press <span className={styles.ui}>+ add fx bus</span> under the tracks, or
            pick <span className={styles.ui}>fx bus</span> from any track&apos;s engine
            dropdown. An <span className={styles.ui}>out</span> control then appears on
            every track: point it at the bus and that track arrives there with its own
            sound intact, like an output assignment on a mixer.
          </p>
          <p>
            In every other respect the bus is an ordinary track. Its filter, effects,
            eq and compressor act on everything feeding it at once. Its{" "}
            <span className={styles.ui}>mod</span> panel sweeps the whole group with
            one LFO, its <span className={styles.ui}>aut</span> lanes draw per-step
            movement across all of it, and it can be <a href="#lock">p-locked</a>, so
            the group is drenched in one pattern and dry in the next. A bus can feed
            another bus. Sends that would loop back on themselves are refused.
          </p>
          <p>
            A bus plays no notes, so its step grid and roll are gone.{" "}
            <span className={styles.ui}>mute</span> on a bus cuts the audio passing
            through it, and <span className={styles.ui}>solo</span> on a bus keeps
            whatever feeds it.
          </p>
        </section>

        <section className={styles.section} id="lock">
          <h2>p-lock</h2>
          <p>
            A track normally has one sound and 32 patterns of notes. Move its filter
            and it moves everywhere, because the sound belongs to the track and only
            the notes belong to the pattern.
          </p>
          <p>
            The <span className={styles.ui}>p-lock</span> button changes that for the
            pattern you are on. A locked pattern keeps a sound of its own. Every
            pattern you leave unlocked still shares the track&apos;s sound. So the bass
            can be bright and drenched in delay for the chorus while the verse and the
            middle eight are left alone, and those two still move together when you
            tweak them.
          </p>
          <p>
            It is per pattern, so the button changes as you move around, lighting up
            on the patterns you have locked. In chain mode the sound changes arrive
            with the arrangement, on the bar.
          </p>
          <p>Everything about the sound comes along:</p>
          <ul>
            <li>the engine&apos;s own controls, meaning the four knobs and whatever panel it has</li>
            <li>the filter and its envelope</li>
            <li>the effects rack, the eq and the compressor</li>
            <li>the modulation assignments in the mod panel</li>
          </ul>
          <p>
            The instrument stays put: the engine, and any sample loaded into
            it. A locked pattern plays the same instrument with a different sound. Routing, macro pads and the generator settings stay put too.
          </p>
          <div className={styles.note}>
            Editing on an unlocked pattern edits the shared track sound, so every
            other unlocked pattern follows along. Editing on a locked one only changes
            that pattern. Unlocking hands a pattern back to the shared sound but keeps
            what it had, so locking it again brings it straight back.
          </div>
        </section>

        <section className={styles.section} id="motion">
          <h2>Modulation and automation</h2>
          <p>
            There are two ways to make a sound move, and both work per track.
          </p>
          <h3>mod: continuous</h3>
          <p>
            Assign an LFO to a parameter and it sweeps on its own. Pick the target, a
            shape, an <span className={styles.ui}>amount</span>, and either a free
            speed in hertz or, with <span className={styles.ui}>sync</span> on, a{" "}
            <span className={styles.ui}>length</span>: how long one cycle takes in
            sequencer steps, from half a step up to 64. Filter cutoff is the obvious
            target, but effect amounts and the instrument&apos;s own tone controls work
            just as well.
          </p>
          <p>
            The <span className={styles.ui}>&plusmn;</span> switch beside the amount
            says where that movement sits. On, the modulation swings either side of
            wherever the knob is. Off, it only lifts the parameter above the knob and
            lets it fall back: the same amount of movement, all on one side. Use that
            for anything that should idle where you left it and only open up.
          </p>
          <p>
            <span className={styles.ui}>phase</span> is where in the cycle the shape
            starts. A quarter turn between two LFOs at the same rate gives you a
            circular pan.
          </p>
          <p>
            Two of the six shapes are not waveforms.{" "}
            <span className={styles.ui}>rnd square</span> holds a fresh random value
            for a whole cycle and then jumps to another, which is sample and hold.{" "}
            <span className={styles.ui}>euclid</span> taps the parameter in a
            euclidean rhythm instead of sweeping it. Its length is the{" "}
            <em>step</em> length, so &ldquo;1 step&rdquo; means one ring step per
            sixteenth, and you set the pulses, the cycle length and a rotation the way
            you would on a track. <span className={styles.ui}>decay</span> at zero
            holds each tap for its whole step, like a gate. Turn it up and each tap
            falls away, like a pluck. It locks to the transport, so the rhythm it
            plays is the rhythm the sequencer is playing. Put it on a filter for a
            gated sweep, on reverb for throws that land on the offbeats, or on a live
            euclid track&apos;s <span className={styles.ui}>rotate</span> and have one
            euclidean pattern turn another.
          </p>
          <h3>aut: per step</h3>
          <p>
            Automation draws a value for each step of the pattern instead. Choose a
            parameter and you get a lane under the grid where every step holds its own
            value: a filter that opens over 16 steps, a delay that only shows up on
            the last beat. Lanes belong to the pattern, so each pattern can move
            differently.
          </p>
          <h3>Right-click any parameter</h3>
          <p>
            To see what is moving one control, right-click the knob, the switch or
            its label. It works anywhere: the instrument row, the filter, effects, eq
            and comp panels, the sample and wavetable editors. You get a small window
            for that one parameter, holding what it does, whatever LFO or automation is
            on it, its macro assignment, and a button to add any of them.
          </p>
          <p>
            A parameter with something on it wears a dot next to its label: green
            for an LFO, blue for an automation lane, grey for a lane you have switched
            off.
          </p>
          <p>
            A knob being driven grows a second needle in that same colour, at
            wherever the LFO or the lane has pushed the parameter right now, while the
            knob itself stays where you left it. The two needles
            together tell you how far it is travelling and where it comes back to.
          </p>
          <div className={styles.note}>
            A parameter takes an LFO, an automation lane or a macro axis, never two.
            Two things writing the same value fight each other, and what you hear is
            one of them dropping out at random. The window offers whichever side is
            free, and says what is holding the parameter. Controls that
            are a setting rather than a value, like a waveform or a filter mode, open
            the same window with the explanation and nothing to add.
          </div>
        </section>

        <section className={styles.section} id="macro">
          <h2>Macro pads</h2>
          <p>
            <span className={styles.ui}>macro</span> in the transport opens a set of
            XY pads. Each axis drives a list of parameters, and that list can span
            tracks. One thumb can open the bass filter while it turns down the
            lead&apos;s reverb.
          </p>
          <p>Two ways to assign a parameter to an axis:</p>
          <ul>
            <li>
              <strong>Learn.</strong> Press <span className={styles.ui}>learn</span> on
              an axis, then touch any control anywhere in the app. The panel gets out
              of the way while an axis is armed.
            </li>
            <li>
              <strong>The parameter menu.</strong> Right-click a control and assign it
              there, next to its LFO and its lane.
            </li>
          </ul>
          <p>
            Each assignment has a <span className={styles.ui}>from</span> and a{" "}
            <span className={styles.ui}>to</span>, so one axis can open one filter
            across its whole range while barely moving another, and{" "}
            <span className={styles.ui}>flip</span> reverses it.
          </p>
          <p>
            The assigned knobs move as you play the pad. By default the move is
            momentary: when you let go, everything ramps back to where it was and
            nothing is kept.{" "}
            <span className={styles.ui}>latch</span> leaves the parameters where you
            put them, as if you had moved the knobs yourself, so they go into the
            patch and into a save.
          </p>
          <p>
            Pads belong to the whole session, not to one track, and they
            don&apos;t follow p-lock. A save keeps them.
          </p>
        </section>

        <section className={styles.section} id="strudel">
          <h2>Live coding with Strudel</h2>
          <p>
            <span className={styles.ui}>code</span> in the transport opens a drawer
            under the tracks with your song written as{" "}
            <a href="https://strudel.cc" target="_blank" rel="noopener">Strudel</a>{" "}
            code. Change it and press <span className={styles.key}>Ctrl</span>/<span className={styles.key}>&#8984;</span>{" "}
            <span className={styles.key}>Enter</span>: the song takes the change
            and keeps playing. <span className={styles.key}>Ctrl</span>/<span className={styles.key}>&#8984;</span>{" "}
            <span className={styles.key}>.</span> stops. While it plays, the words
            in the code that wrote the sounding notes light up.
          </p>
          <div className={styles.pre}>{`setcpm(124/4)

$: s("bd*4, ~ cp, [~ hh]*4").bank("RolandTR909")

bass: note("<c2 c2 eb2 g1>*8").s("silverbox")
  .lpf(sine.range(300, 2400).slow(4)).lpq(6)
  .knob("sbaccent", 0.9)

keys: chord("<Cm7 Ab^7 Fm7 G7>").voicing().s("tines").room(0.5)`}</div>
          <p>
            The code makes ordinary tracks. The grid shows them, you can turn
            their knobs by hand, and a save keeps them. The code is not a separate
            copy of the song. While the drawer is open it follows the song: change
            a step, a knob or anything else in the studio, and the drawer writes
            the code again to match. Once you type in it, the drawer leaves your
            code alone, and{" "}
            <span className={styles.ui}>from song</span> shows a dot when the song
            has moved on. The bar also has{" "}
            <span className={styles.ui}>examples</span>,{" "}
            <span className={styles.ui}>from song</span> (write the song out again),{" "}
            <span className={styles.ui}>copy</span>, and{" "}
            <span className={styles.ui}>strudel.cc</span>, which opens the code on
            the Strudel site.
          </p>

          <h3>How code becomes tracks</h3>
          <ul>
            <li>
              <strong>Each sound is a track.</strong> A seqbaby track is one
              instrument, so <span className={styles.ui}>$: s(&quot;bd*4, ~ cp, hh*8&quot;)</span>{" "}
              is three tracks: bd, cp and hh.
            </li>
            <li>
              <strong>A track is named by its label.</strong>{" "}
              <span className={styles.ui}>bass:</span> is the track called bass. An
              unlabelled <span className={styles.ui}>$:</span> takes the sound&apos;s
              name, and <span className={styles.ui}>.p(&quot;my name&quot;)</span> names
              it outright. A label playing several sounds makes several tracks
              (<span className={styles.ui}>drums bd</span>,{" "}
              <span className={styles.ui}>drums sd</span>). If a track of that name is
              already in the song, the code takes it over.
            </li>
            <li>
              <strong>One cycle is one bar.</strong> A pattern gets as many bars as
              its part takes to come round again, so{" "}
              <span className={styles.ui}>&lt;c2 eb2 g2&gt;</span> is three bars. Each
              pattern keeps its own length, so the same track can be one bar in one
              section and four in the next.
            </li>
            <li>
              <strong>Sixteen steps a bar</strong>, doubled up to 64 when notes are
              closer together than a sixteenth. A note between steps (a triplet) is
              written as a nudge on the nearest step, so it lands exactly where the
              code puts it.
            </li>
            <li>
              <strong>Notes at the same moment are one step</strong> with the extras
              stacked on it, and a chord symbol from{" "}
              <span className={styles.ui}>chord()</span> becomes a root and a chord
              type.
            </li>
            <li>
              <strong>Running again updates what is there.</strong>{" "}
              Tracks you didn&apos;t touch keep playing. Delete a line and run, and
              its track goes. Delete a setting and run, and it goes back to its
              default. A knob you turned by hand that the code never mentions stays
              where you left it. Each run is one undo step, and in a jam everyone
              hears it.
            </li>
          </ul>

          <h3>The notation</h3>
          <p>All of Strudel&apos;s mini-notation works inside the quotes:</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Write</th><th>Means</th></tr>
              </thead>
              <tbody>
                <tr><td>bd sd</td><td>a sequence: each word a step of the bar</td></tr>
                <tr><td>~  or  -</td><td>a rest</td></tr>
                <tr><td>[bd sd]</td><td>squeeze a group into one step</td></tr>
                <tr><td>&lt;c e g&gt;</td><td>one per bar, taking turns</td></tr>
                <tr><td>bd, hh*8</td><td>layers played together</td></tr>
                <tr><td>bd*2  bd/2</td><td>faster, slower (the number can itself be a pattern: <span className={styles.ui}>hh*&lt;2 4&gt;</span>)</td></tr>
                <tr><td>bd!3  bd@3  bd _ _</td><td>repeat, stretch, hold</td></tr>
                <tr><td>bd(3,8,2)</td><td>euclidean: 3 hits over 8 steps, turned by 2</td></tr>
                <tr><td>bd?  bd?0.3</td><td>drop at random</td></tr>
                <tr><td>a | b</td><td>pick one at random each bar</td></tr>
                <tr><td>{`{a b c}%4`}</td><td>polymeter: three steps read four to a bar</td></tr>
                <tr><td>0 .. 7</td><td>a run of numbers</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            And these functions: <span className={styles.ui}>s</span>,{" "}
            <span className={styles.ui}>sound</span>, <span className={styles.ui}>note</span>,{" "}
            <span className={styles.ui}>n</span>, <span className={styles.ui}>chord</span>{" "}
            with <span className={styles.ui}>.voicing()</span>,{" "}
            <span className={styles.ui}>.scale(&quot;C4:minor&quot;)</span>,{" "}
            <span className={styles.ui}>stack</span>, <span className={styles.ui}>cat</span>,{" "}
            <span className={styles.ui}>seq</span>, <span className={styles.ui}>arrange</span>,{" "}
            <span className={styles.ui}>fast</span>, <span className={styles.ui}>slow</span>,{" "}
            <span className={styles.ui}>rev</span>, <span className={styles.ui}>ply</span>,{" "}
            <span className={styles.ui}>euclid</span>, <span className={styles.ui}>degradeBy</span>,{" "}
            <span className={styles.ui}>struct</span>, <span className={styles.ui}>mask</span>,{" "}
            <span className={styles.ui}>off</span>, <span className={styles.ui}>superimpose</span>,{" "}
            <span className={styles.ui}>add</span> / <span className={styles.ui}>transpose</span>,{" "}
            <span className={styles.ui}>early</span> / <span className={styles.ui}>late</span>,{" "}
            <span className={styles.ui}>segment</span>, the signals{" "}
            <span className={styles.ui}>sine saw tri square cosine rand perlin</span> with{" "}
            <span className={styles.ui}>.range()</span>, <span className={styles.ui}>const</span>{" "}
            variables, and <span className={styles.ui}>setcpm</span> /{" "}
            <span className={styles.ui}>setcps</span> for the tempo.
          </p>

          <h3>How sounds map</h3>
          <p>
            Most of these names have no sample library behind them in seqbaby. Each
            one plays on the nearest seqbaby instrument.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Sound</th><th>Plays on</th></tr>
              </thead>
              <tbody>
                <tr><td>bd, sd, hh, oh, cp</td><td>the 808 kick, snare, closed hat, open hat, clap. With <span className={styles.ui}>.bank(&quot;RolandTR909&quot;)</span>, the 909&apos;s</td></tr>
                <tr><td>cb, rim, perc</td><td>the 808 cowbell</td></tr>
                <tr><td>lt, mt, ht</td><td>the techno kit&apos;s tom (sampler)</td></tr>
                <tr><td>cr, rd</td><td>the open hat</td></tr>
                <tr><td>bank CR78, R8, techno, breakbeat, acoustic</td><td>that bundled kit on the sampler (kick, snare, hat)</td></tr>
                <tr><td>bank salamander, virtuosity, drskit</td><td>that acoustic kit, every piece: bd, sd, rim, hh, oh, ht (high tom), lt (floor tom), rd, cr</td></tr>
                <tr><td>sawtooth</td><td>poly saw</td></tr>
                <tr><td>supersaw</td><td>contagion</td></tr>
                <tr><td>square, pulse</td><td>snarl</td></tr>
                <tr><td>tb303, acid</td><td>silverbox</td></tr>
                <tr><td>sine</td><td>subby under C3, Plaits virtual analog above</td></tr>
                <tr><td>siege</td><td>siege, the bass drum synth</td></tr>
                <tr><td>squall</td><td>squall, the drum machine voice</td></tr>
                <tr><td>sine or triangle with .fm()</td><td>hexop</td></tr>
                <tr><td>triangle (the default for note())</td><td>Plaits virtual analog</td></tr>
                <tr><td>piano, epiano, rhodes, wurli</td><td>tines</td></tr>
                <tr><td>synth_bass, moog</td><td>ladder</td></tr>
                <tr><td>anything else with bass in it</td><td>electric bass</td></tr>
                <tr><td>gm_acoustic_guitar_nylon, nylon</td><td>the sampled nylon guitar</td></tr>
                <tr><td>gm_acoustic_guitar_steel, acoustic_guitar</td><td>the sampled acoustic guitar</td></tr>
                <tr><td>gm_electric_guitar_jazz, gm_electric_bass_pick</td><td>the sampled electric guitar and bass</td></tr>
                <tr><td>guitar, pluck</td><td>electric guitar</td></tr>
                <tr><td>sax, trumpet, trombone, tuba, horn, brass, clarinet, oboe, bassoon, flute, piccolo, recorder (and their gm_ names)</td><td>breath, with that instrument loaded</td></tr>
                <tr><td>organ, strings, violin, choir</td><td>oracle</td></tr>
                <tr><td>bell, glockenspiel, marimba, vibraphone, kalimba</td><td>fm bell</td></tr>
                <tr><td>pad</td><td>pad</td></tr>
                <tr><td>lead</td><td>drift</td></tr>
                <tr><td>white, pink, noise</td><td>Plaits noise</td></tr>
                <tr><td>any other name</td><td>Plaits virtual analog, and the run says so</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            General MIDI names (<span className={styles.ui}>gm_epiano1</span>,{" "}
            <span className={styles.ui}>gm_electric_bass_finger</span> and so on) go
            through the same rules. To pick a seqbaby instrument exactly, use its
            name as the engine menu shows it, with underscores for spaces:{" "}
            <span className={styles.ui}>s(&quot;silverbox&quot;)</span>,{" "}
            <span className={styles.ui}>s(&quot;subby&quot;)</span>,{" "}
            <span className={styles.ui}>s(&quot;electric_guitar&quot;)</span>,{" "}
            <span className={styles.ui}>s(&quot;plaits:virtual_analog&quot;)</span>. Or
            use its key, <span className={styles.ui}>s(&quot;dm:contagion&quot;)</span>.
          </p>

          <h3>How controls and effects map</h3>
          <p>
            A value that is the same on every note sets the knob. One that changes
            from note to note becomes an automation lane. A signal such as{" "}
            <span className={styles.ui}>sine.range(300, 2000).slow(4)</span> becomes
            an LFO, synced to the bar, with the knob parked in the middle of the
            range.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Strudel</th><th>seqbaby</th><th>Lane / LFO</th></tr>
              </thead>
              <tbody>
                <tr><td>lpf / cutoff</td><td>filter cutoff, in Hz</td><td>both</td></tr>
                <tr><td>hpf, bpf</td><td>the filter as highpass or bandpass</td><td>both</td></tr>
                <tr><td>lpq / resonance</td><td>filter resonance (Strudel&apos;s 0..20 onto the knob)</td><td>both</td></tr>
                <tr><td>lpenv</td><td>filter envelope amount</td><td>no</td></tr>
                <tr><td>room, size</td><td>reverb wet, reverb decay in seconds</td><td>room</td></tr>
                <tr><td>delay, delaytime, delayfeedback</td><td>delay wet, time, feedback</td><td>delay</td></tr>
                <tr><td>crush, coarse</td><td>the bitcrusher&apos;s bits and its clock</td><td>no</td></tr>
                <tr><td>shape</td><td>the wave shaper</td><td>both</td></tr>
                <tr><td>distort</td><td>fuzz</td><td>both</td></tr>
                <tr><td>phaser</td><td>phaser, at that rate</td><td>no</td></tr>
                <tr><td>gain</td><td>the same on every note: the track fader. Varying: note velocities</td><td>LFO</td></tr>
                <tr><td>velocity</td><td>note velocities</td><td>-</td></tr>
                <tr><td>legato, clip</td><td>how long each note holds</td><td>-</td></tr>
              </tbody>
            </table>
          </div>
          <p>For everything Strudel has no name for, seqbaby adds its own methods:</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Method</th><th>Sets</th></tr>
              </thead>
              <tbody>
                <tr><td>.knob(&quot;sbaccent&quot;, 0.9)</td><td>any slider or panel control of the instrument</td></tr>
                <tr><td>.preset(&quot;surf twang&quot;)</td><td>a guitar, bass or subby tone, a hexop voice, a drone patch, a vox voice or a siege kick</td></tr>
                <tr><td>.fx(&quot;chorus.wet&quot;, 0.4)</td><td>any control in the effects rack, as stage.control</td></tr>
                <tr><td>.filter(&quot;type&quot;, &quot;squelch&quot;)</td><td>any filter field: type (including the eight analog models), cutoff, reson, env, attack, decay, sustain, release</td></tr>
                <tr><td>.eq(&quot;low&quot;, -3)</td><td>an eq band, in dB</td></tr>
                <tr><td>.comp(&quot;threshold&quot;, -24)</td><td>the compressor. <span className={styles.ui}>.comp(&quot;source&quot;, &quot;kick&quot;)</span> sidechains it from the kick track</td></tr>
                <tr><td>.lfo(&quot;cutoff&quot;, &quot;sine&quot;, 0.4, 16)</td><td>an LFO on any target: shape, amount, then length in beats or <span className={styles.ui}>&quot;2hz&quot;</span>. Shape <span className={styles.ui}>&quot;euclid(3,8)&quot;</span> for the ring</td></tr>
                <tr><td>.aut(&quot;fx.delay&quot;, &quot;0 0.5 1&quot;)</td><td>an automation lane on any target, one value per step, 0 to 1</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            Every name and value is checked against the instrument&apos;s own
            controls. A typo comes back as a note under the code, and the track
            still plays.
          </p>

          <h3>Patterns and the arrangement</h3>
          <p>
            A song that uses more than one pattern is written in sections.{" "}
            <span className={styles.ui}>pattern(2)</span> starts one, and the lines
            after it write pattern 2. <span className={styles.ui}>.repeat(4)</span>{" "}
            is how many bars it plays in chain mode. Leave it off and the pattern
            plays as long as its longest part.{" "}
            <span className={styles.ui}>.meter(&quot;7/8&quot;)</span> sets its time
            signature, and <span className={styles.ui}>chain()</span> at the top turns
            chain mode on.
          </p>
          <div className={styles.pre}>{`chain()
pattern(1).repeat(2)
kick: s("bd*4")
bass: note("c2*8").s("sawtooth").lpf(400)

pattern(2).repeat(4)
kick: s("bd(3,8)")
bass: note("<eb2 g2>*8").s("sawtooth").lpf(2000).lock()`}</div>
          <ul>
            <li>
              A track shares one sound across its patterns, as it does in the
              studio. <span className={styles.ui}>.lock()</span> gives that
              pattern a sound of its own (p-lock).
            </li>
            <li>
              Code with no <span className={styles.ui}>pattern()</span> writes the
              pattern the drawer was opened on, shown in the bar as{" "}
              <span className={styles.ui}>pattern 1</span>. If you are looking at
              another one it says <span className={styles.ui}>writes pattern 1
              (showing 3)</span>. Until you edit the code, it follows you from
              pattern to pattern.
            </li>
            <li>
              Strudel&apos;s own <span className={styles.ui}>arrange([4, a], [8, b])</span>{" "}
              fills patterns 1, 2 and so on, each playing that many bars, in chain
              mode.
            </li>
            <li>
              Take a section out of the code and run, and that pattern is cleared
              for the code&apos;s tracks. Patterns the code never mentions are left
              alone.
            </li>
          </ul>

          <h3>Opening it on strudel.cc</h3>
          <p>
            <span className={styles.ui}>strudel.cc</span> opens the code on the
            Strudel site. strudel.cc doesn&apos;t know seqbaby&apos;s own names, so
            code that uses them opens as a version Strudel can play. That version
            swaps seqbaby&apos;s instruments for the nearest stock sounds, keeps only
            the effects Strudel has, writes a chained song as{" "}
            <span className={styles.ui}>arrange()</span>, and lists what was left
            out.
          </p>

          <h3>What doesn&apos;t translate</h3>
          <ul>
            <li>
              <strong>Things that change the pattern while it plays:</strong>{" "}
              <span className={styles.ui}>every</span>,{" "}
              <span className={styles.ui}>sometimes</span>,{" "}
              <span className={styles.ui}>often</span>,{" "}
              <span className={styles.ui}>rarely</span>,{" "}
              <span className={styles.ui}>jux</span>,{" "}
              <span className={styles.ui}>firstOf</span>,{" "}
              <span className={styles.ui}>lastOf</span>. seqbaby plays a written
              pattern, so the pattern plays unchanged and the run says it left them
              out.
            </li>
            <li>
              <strong>Randomness is frozen.</strong>{" "}
              <span className={styles.ui}>?</span>,{" "}
              <span className={styles.ui}>|</span>,{" "}
              <span className={styles.ui}>degradeBy</span> and{" "}
              <span className={styles.ui}>rand</span> are rolled once when you run,
              and a pattern that never repeats is written as its first four bars,
              looped. Run again for a new roll.
            </li>
            <li>
              <strong>Samples.</strong> There is no sample library behind the
              names, so <span className={styles.ui}>samples()</span> is ignored,{" "}
              <span className={styles.ui}>bd:3</span> plays the same as{" "}
              <span className={styles.ui}>bd</span>, and{" "}
              <span className={styles.ui}>n</span> on a drum doesn&apos;t choose a
              sample. Sampler and granular tracks need their sample picked in the
              studio, so code can&apos;t make one.
            </li>
            <li>
              <strong>Controls with no seqbaby equivalent:</strong>{" "}
              <span className={styles.ui}>pan</span>,{" "}
              <span className={styles.ui}>vowel</span>,{" "}
              <span className={styles.ui}>speed</span>,{" "}
              <span className={styles.ui}>begin</span> /{" "}
              <span className={styles.ui}>end</span>,{" "}
              <span className={styles.ui}>orbit</span>, the amplitude envelope (
              <span className={styles.ui}>attack</span>,{" "}
              <span className={styles.ui}>release</span> and the rest. Use{" "}
              <span className={styles.ui}>.knob()</span> on the instrument&apos;s own
              envelope instead) and <span className={styles.ui}>hpq</span> /{" "}
              <span className={styles.ui}>bpq</span>.
            </li>
            <li>
              <strong>Size.</strong> A track holds up to 64 steps. A pattern that
              only comes round every 8 bars gets a coarser grid to fit, and one past
              16 bars is cut short. Each pattern has its own length, but the grid
              (steps per bar) is the track&apos;s, so a track that needs 32nds in
              one section has them in all of them.
            </li>
            <li>
              <strong>One filter a track.</strong> Use{" "}
              <span className={styles.ui}>lpf</span>,{" "}
              <span className={styles.ui}>hpf</span> or{" "}
              <span className={styles.ui}>bpf</span>, not two of them.
            </li>
            <li>
              <strong>One instrument a track.</strong> A track that plays a
              different sound in another pattern keeps the first.
            </li>
            <li>
              <strong>Chord symbols</strong> fold to the chords a step can hold
              (maj, min, sus2, sus4, dim, aug, maj7, min7, dom7, m7b5, add9): a
              C9 plays as a C7.
            </li>
            <li>
              <strong>A number that changes each bar</strong> in{" "}
              <span className={styles.ui}>.fast(&quot;&lt;1 2&gt;&quot;)</span>,{" "}
              <span className={styles.ui}>.ply()</span> and the like takes its first
              value.
            </li>
            <li>
              <strong>A sidechain</strong> belongs to the track, not to one pattern,
              so a locked pattern can&apos;t have its own.
            </li>
            <li>
              <strong>Tracks the code can&apos;t hold stay as they are.</strong> A
              track with arps, chord inversions, nudged steps or sample regions,
              and a sample, granular, MIDI, fx bus or live euclid / chance track,
              appears as a comment. Running the code leaves it exactly as it was.
              Edit it in the studio.
            </li>
            <li>
              <strong>Only Strudel.</strong> TidalCycles&apos; Haskell isn&apos;t
              read.
            </li>
            <li>
              <strong>The code runs here, not in Strudel.</strong> seqbaby reads
              the code and never executes it, so only the functions above exist.
              Anything else is left out with a note.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="undo">
          <h2>Undo</h2>
          <p>
            Ctrl/&#8984; Z steps back, Ctrl/&#8984; shift Z steps forward, and the two
            arrows in the transport do the same. It covers the whole session:
            notes, knobs, tracks added and removed, generator settings,
            a pattern you cleared, a session you loaded by accident.
          </p>
          <p>
            A drag counts as one step, so a knob moved in three goes comes back in
            one. Which pattern you are looking at is not part of it, so an undo
            changes the song and never the view. Text fields keep the
            browser&apos;s own undo: retyping a track name is the field&apos;s history,
            not the song&apos;s.
          </p>
          <div className={styles.note}>
            The stack lives in memory and holds the last 100 states. Reloading the tab
            starts a fresh one.
          </div>
        </section>

        <section className={styles.section} id="jam">
          <h2>Jamming with other people</h2>
          <p>
            <span className={styles.ui}>jam</span> in the top bar starts a room from
            the song that is open and gives you a link. Everyone who opens it edits
            the same song with you, live: steps, knobs, tracks added and removed,
            generators, undo. Nobody needs an account, only the link. Opening a
            different song, or pressing <span className={styles.ui}>new</span>,
            leaves the jam, and the song you open stays yours.
          </p>
          <p>
            Each of you plays it on your own machine, so press play wherever you
            are. Play and stop are yours alone, but a start lands on the room&apos;s
            beat, so two people pressing play hear the same step. Which pattern you
            are looking at is not shared. Everything else is one song. Undo steps back over the
            others&apos; edits as well as your own, and an undo goes out to the room
            like any other edit.
          </p>
          <div className={styles.note}>
            Two people on the same knob at once is a race the later one wins.
            When you leave, the song stays as it is on your screen. The room carries
            on without you, and whoever is left holds the song for the next person to
            arrive.
          </div>
        </section>

        <section className={styles.section} id="saving">
          <h2>Saving, sharing and export</h2>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Action</th><th>What happens</th></tr>
              </thead>
              <tbody>
                <tr><td>new</td><td>Blanks the session. Undo brings it back, until the tab goes. If your account has a default template, a new session starts from that instead of from the starter tracks.</td></tr>
                <tr><td>save</td><td>Stores the song in your account. Saving a song you already have keeps the older one: each save is a new version.</td></tr>
                <tr><td>save new</td><td>Next to save while a song of yours is open. Saves what you hear as a separate song with its own history, and leaves the one you opened as it was. If the name is taken it gets a number, so keeping the name gives <em>cold squelch 2</em>. The new song is the one open afterwards.</td></tr>
                <tr><td>songs</td><td>Your library. Click a title to load it. The row icons are version history, remix, public link, delete, and the two template toggles.</td></tr>
                <tr><td>history</td><td>A song&apos;s versions, drawn as the tree they are. Open any version to hear it again. If you save after that, the new version branches off the one you opened. <span className={styles.ui}>name</span> labels a version, <span className={styles.ui}>remix</span> copies one into a song of its own.</td></tr>
                <tr><td>template</td><td>Marks a song as a starting point. The first save from an open template makes a new song instead of another version of the template. The second icon makes one the default, which is what <span className={styles.ui}>new</span> loads.</td></tr>
                <tr><td>share</td><td>Makes a link anyone can open. They get a playable copy and your original is untouched.</td></tr>
                <tr><td>public link</td><td>Publishes a song to your profile at <span className={styles.ui}>/u/yourname</span>, where anyone can remix it.</td></tr>
                <tr><td>patch</td><td>The save icon in a track header stores that instrument&apos;s sound, which then shows up under saved patches for any track. Signed in, you can publish patches to the gallery.</td></tr>
                <tr><td>pattern / song</td><td>Renders audio and downloads a WAV, either the current pattern or the whole song (its chain, or its arrangement in arrange mode). Recording happens in real time, so a long song takes as long as it plays.</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            The first save of a new song names it after what is in it,
            something like <em>basement squelch</em> or <em>soft vapour</em>. The
            adjective comes from the tempo and the key, the noun from whichever engine
            the song is mostly made of. With{" "}
            <span className={styles.ui}>save new</span>, the name appears in the field, so
            you can read it and type over it.
          </p>
          <p>
            A saved song is a tree of versions, and a save never overwrites one.
            Every save hangs off the version you are working from. While you keep
            going forward, the history is a straight line. When you open an older
            version and carry on from it, the history branches. Remixing leaves the tree and starts a new song. Sharing a song
            shares the state you saved, never the versions behind it.
          </p>
          <p>
            Without an account, everything lives in the tab, and a reload or clearing
            the site data loses it. Sign in to keep your work.
          </p>
        </section>

        <section className={styles.section} id="compose">
          <h2>Composing in the studio</h2>
          <p>
            The <span className={styles.ui}>compose</span> button in the top bar
            opens a panel where you ask for music in words. You need an account to
            use it. The <span className={styles.ui}>ask</span> tab takes any
            request: a new bassline, busier hats, a whole song. The{" "}
            <span className={styles.ui}>genre</span> tab builds a complete song in
            one of 150 genres.
          </p>
          <p>
            A turn never changes your song directly. Its changes go to a review
            bar with four buttons:
          </p>
          <ul>
            <li><span className={styles.ui}>audition</span> plays the changes in place of what is playing, straight away. The transport does not stop.</li>
            <li><span className={styles.ui}>stop</span> puts back what was playing. The changes stay on offer.</li>
            <li><span className={styles.ui}>keep</span> makes the changes your song. If a song of yours is open, a new version is saved.</li>
            <li><span className={styles.ui}>discard</span> throws the changes away.</li>
          </ul>
          <h3>Composing for a deck</h3>
          <p>
            The <span className={styles.ui}>for:</span> select sends a turn to a
            deck in the <a href="#mix">mix view</a> and leaves your open song
            alone. With a deck loaded, the turn edits the song on that deck. With
            no deck loaded, the turn writes a new song at the tempo of your song,
            and <span className={styles.ui}>load to B</span> puts it on a deck.
          </p>
        </section>

        <section className={styles.section} id="agents">
          <h2>Letting an AI agent write a song</h2>
          <p>
            seqbaby comes with an MCP server. MCP is how an AI agent such as Claude
            connects to a tool. Once connected, the agent can start a song, add
            tracks, write their rhythms and notes, shape their sound, put movement
            on them, and hand you a share link. It writes the same session the
            studio saves, so whatever it makes opens here like any other song, and
            you carry on by hand from there.
          </p>
          <p>
            The agent works in the same vocabulary as this manual. A rhythm is a
            step string, so <span className={styles.ui}>x..x..x.</span> is a hit on
            steps 1, 4 and 7. <span className={styles.ui}>X</span> is an accent and{" "}
            <span className={styles.ui}>_</span> a tie, and a string shorter than the
            pattern repeats across it. Notes are names like{" "}
            <span className={styles.ui}>C2</span>. The agent gets every engine,
            every panel control with its range, every preset and every modulation
            target as reference. The server checks each value it sends against the
            engine&apos;s own tables, so a wrong engine name or a control outside
            its range comes back as a correction, and no track goes silent. A
            guide tells the agent which engine suits which job and how each one
            likes to be played. For example, a silverbox accent is a hard hit and
            a slide is a tie, subby needs drive to be heard on a phone, and a
            reverb belongs on a bus.
          </p>
          <h3>Connecting it</h3>
          <p>
            In Claude Code, register the server once. It runs straight from the
            repository. The first start installs it, and later starts are instant.
          </p>
          <div className={styles.pre}>{`claude mcp add -s user seqbaby -- npx -y github:mjoslyn/seqbaby`}</div>
          <p>
            Claude Desktop and other MCP clients take the same command in their
            configuration file:
          </p>
          <div className={styles.pre}>{`{ "mcpServers": { "seqbaby": { "command": "npx", "args": ["-y", "github:mjoslyn/seqbaby"] } } }`}</div>
          <p>
            If you work inside a checkout of the repository, you don&apos;t need
            to register anything. Claude Code finds the server and the composing
            guide in the project.
          </p>
          <h3>Asking for a song</h3>
          <p>Say what you want in plain words, and ask for a link at the end:</p>
          <div className={styles.pre}>{`Read seqbaby://guide, then make a 124 bpm techno loop: 909 drums, an acid
bassline on the silverbox, a hexop e.piano stab on the off-beats, one reverb
bus. Share it when it validates.`}</div>
          <p>
            The reply is a link that opens the song here. Keep talking to change
            it: busier hats, a different bass preset, a filter sweep across four
            bars. Each request edits the same song and each share is a fresh link.
            If you would rather nothing was published, ask for the song as a file
            instead and load it from the session menu&apos;s import.
          </p>
          <div className={styles.note}>
            An agent can also listen. If it has a browser, the{" "}
            <span className={styles.ui}>audition</span> tool plays the song through
            the real engine and reports how loud each track came out. That is how
            the agent notices a track that made no sound or a mix that is too hot.
            The server&apos;s README in the repository has the full tool list and
            the setup for audition.
          </div>
        </section>

        <section className={styles.section} id="trouble">
          <h2>If something sounds wrong</h2>
          <ul>
            <li>
              <strong>No sound at all.</strong> Press{" "}
              <span className={styles.ui}>play</span> once more, since browsers hold
              audio back until you interact with the page. Then check that nothing
              else is soloed and that the track&apos;s volume is up.
            </li>
            <li>
              <strong>One track is silent.</strong> Look for a soloed track elsewhere,
              a muted one here, or a filter cutoff closed all the way down.
            </li>
            <li>
              <strong>Playback stutters.</strong> Reverb, granular and pitch shift
              use the most processing, and many of them at once on a slow machine
              can cause it. Closing other tabs helps more than you would think.
            </li>
            <li>
              <strong>The playhead looks out of time with what you hear.</strong>{" "}
              Safari can&apos;t report its audio delay, so the display works from an
              estimate. Add <span className={styles.ui}>?vlat=0.2</span> to the address
              to tune it.
            </li>
            <li>
              <strong>An arp isn&apos;t audible.</strong> The note is probably too
              short to fit more than one arp note in. Lengthen it, or choose a faster
              arp rate.
            </li>
            <li>
              <strong>A knob moves but nothing happens.</strong> Check whether an LFO
              or an automation lane owns it. A driven knob is the base the movement
              swings around, and a lane rewrites it every step.
            </li>
            <li>
              <strong>Sound cut out after switching apps.</strong> Click anywhere on
              the page. The audio engine reconnects on your next interaction.
            </li>
          </ul>
        </section>

        <section className={styles.section} id="credits">
          <h2>Credits and licences</h2>
          <p>
            seqbaby is built on other people&apos;s work. Thank you to everyone below.
            If you use the sounds in something you release, these licences travel
            with them.
          </p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Project</th><th>Used for</th><th>Licence</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><a href="https://tonejs.github.io/" target="_blank" rel="noopener">Tone.js</a></td>
                  <td>Transport and scheduling, and the synth voices behind the drum and analog-mono engines</td>
                  <td>MIT</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/vectorsize/woscillators" target="_blank" rel="noopener">woscillators</a></td>
                  <td>A WebAssembly port of Mutable Instruments&apos; <a href="https://github.com/pichenettes/eurorack" target="_blank" rel="noopener">Plaits</a>, which is the plaits engine group</td>
                  <td>MIT (Plaits: MIT)</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/asb2m10/dexed" target="_blank" rel="noopener">Dexed</a></td>
                  <td>The 32-algorithm table the hexop decodes its operator routings from</td>
                  <td>Apache-2.0</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/KristofferKarlAxelEkstrand/AKWF-FREE" target="_blank" rel="noopener">AKWF (Adventure Kid Waveforms)</a> by Kristoffer Ekstrand</td>
                  <td>The single-cycle waveforms in the wavetable engine and its editor</td>
                  <td>CC0</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/callimero/Lemondrop_Pack" target="_blank" rel="noopener">Lemondrop Pack</a> by callimero</td>
                  <td>The texture library offered to the granular engine</td>
                  <td>GPL-3.0</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/cmusphinx/cmudict" target="_blank" rel="noopener">CMU Pronouncing Dictionary</a> by Carnegie Mellon University</td>
                  <td>How the vox&apos;s phonetic box pronounces a typed lyric</td>
                  <td>BSD 2-clause</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/Tonejs/audio" target="_blank" rel="noopener">Tone.js audio samples</a></td>
                  <td>The bundled drum kits in the sampler (techno, CR-78, breakbeat, acoustic, R8)</td>
                  <td>MIT</td>
                </tr>
                <tr>
                  <td><a href="https://archive.org/details/SalamanderDrumkit" target="_blank" rel="noopener">Salamander Drumkit</a> by Alexander Holm</td>
                  <td>The salamander kit in the sampler (one hit per piece, trimmed)</td>
                  <td>CC BY-SA 3.0</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/sfzinstruments/virtuosity_drums" target="_blank" rel="noopener">Virtuosity Drums</a> by Versilian Studios</td>
                  <td>The virtuosity kit in the sampler (one hit per piece, mics mixed down)</td>
                  <td>CC0</td>
                </tr>
                <tr>
                  <td><a href="https://drumgizmo.org/wiki/doku.php?id=kits:drskit" target="_blank" rel="noopener">DRSKit</a> by DrumGizmo and DRSDrums</td>
                  <td>The drs kit in the sampler (one hit per piece, mics mixed down)</td>
                  <td>CC BY 4.0</td>
                </tr>
                <tr>
                  <td><a href="https://github.com/nbrosowsky/tonejs-instruments" target="_blank" rel="noopener">tonejs-instruments</a> by Nicholaus P. Brosowsky</td>
                  <td>The four sampled instruments (acoustic, nylon and electric guitar, electric bass), edited from the libraries below and re-encoded smaller</td>
                  <td>MIT</td>
                </tr>
                <tr>
                  <td><a href="https://theremin.music.uiowa.edu/MIS.html" target="_blank" rel="noopener">Musical Instrument Samples</a> by the University of Iowa Electronic Music Studios</td>
                  <td>The acoustic guitar</td>
                  <td>Free for any use</td>
                </tr>
                <tr>
                  <td><a href="https://freesound.org/people/quartertone/packs/11573/" target="_blank" rel="noopener">classicalguitar multisampled</a> by quartertone, on Freesound</td>
                  <td>The nylon guitar</td>
                  <td>CC BY</td>
                </tr>
                <tr>
                  <td><a href="https://www.karoryfer.com/karoryfer-samples" target="_blank" rel="noopener">Karoryfer Samples</a></td>
                  <td>The sampled electric guitar and electric bass</td>
                  <td>CC0</td>
                </tr>
                <tr>
                  <td><a href="https://strudel.cc" target="_blank" rel="noopener">Strudel</a> and <a href="https://tidalcycles.org" target="_blank" rel="noopener">TidalCycles</a></td>
                  <td>The mini-notation and the pattern ideas the code drawer reads. seqbaby has its own reader, and no Strudel code ships with it</td>
                  <td>-</td>
                </tr>
                <tr>
                  <td><a href="https://nextjs.org/" target="_blank" rel="noopener">Next.js</a>, <a href="https://opennext.js.org/cloudflare" target="_blank" rel="noopener">OpenNext</a> and <a href="https://www.better-auth.com/" target="_blank" rel="noopener">Better Auth</a></td>
                  <td>The shell around the studio, run on Cloudflare Workers: accounts, saved songs, the patch gallery and share links</td>
                  <td>MIT</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            The emulator engines are original models of those instruments rather than
            recordings of them, and the trademarks belong to their owners.
          </p>
        </section>

        <div className={styles.footer}>
          <a href="/studio">Back to the studio</a>
          {" · "}
          <a href="/superbugs">Report a superbug</a>
        </div>
      </div>
    </div>
  );
}
