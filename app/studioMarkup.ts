// AUTO-PORTED from the original public/index.html <body> (scripts stripped).
// This is the exact static DOM skeleton the vanilla engine (public/js/main.js)
// queries by id/class at boot. Rendered server-side via dangerouslySetInnerHTML;
// the three engine <script>s are injected client-side by ScriptLoader in order.
// The hexop's operator matrix: six operators by eight controls. Written as a loop
// rather than 54 hand-copied inputs — the columns only differ by operator
// number, and a typo in one of them would be invisible until that operator
// stopped responding. The algorithm and preset dropdowns are filled at runtime
// (populateHexopSelects in render.js) so their lists live only in hexop.js.
// Ranges and defaults must match HEXOP_DEFAULTS there.
const HEXOP_OP_COLS: Array<{ k: string; min: string; max: string; step: string; head: string; title: string }> = [
  { k: "lvl", min: "0", max: "1", step: "0.01", head: "level",
    title: "the operator's output level, and the control that matters most here. It is exponential: half the slider is a sixteenth of full scale, so the useful range is all at the top. Volume for a carrier, modulation depth for a modulator" },
  { k: "rat", min: "0", max: "31", step: "1", head: "ratio",
    title: "frequency as a multiple of the note, 1 to 31. The bottom step is a half ratio, an octave down. Whole numbers stay pitched. The ratios that do not divide are where bells and mallets come from" },
  { k: "fin", min: "0", max: "0.99", step: "0.01", head: "fine",
    title: "fine ratio, up to one whole ratio above the coarse setting. A modulator at 3.5 instead of 3 is a bell instead of an organ" },
  { k: "det", min: "-7", max: "7", step: "1", head: "det",
    title: "detune, seven steps of about 1.75 cents either way. Two operators on the same ratio, detuned apart, beat against each other" },
  { k: "atk", min: "0", max: "1", step: "0.01", head: "atk",
    title: "how long this operator takes to reach full level. On a modulator it sets how long the tone takes to open up: brass swell against struck bell" },
  { k: "dec", min: "0", max: "1", step: "0.01", head: "dec",
    title: "how fast it falls from full level to its sustain. A modulator decaying under a steady carrier is how an FM electric piano works" },
  { k: "sus", min: "0", max: "1", step: "0.01", head: "sus",
    title: "the level this operator holds at while the note lasts. Zero is percussive, high is sustained" },
  { k: "rel", min: "0", max: "1", step: "0.01", head: "rel",
    title: "how long this operator takes to fade once the note ends" },
];
const HEXOP_OP_DEFAULTS: Record<string, (op: number) => string> = {
  lvl: (i) => (i === 1 ? "1" : i === 2 ? "0.72" : "0"),
  rat: () => "1", fin: () => "0", det: () => "0",
  atk: () => "0.01", dec: () => "0.45",
  sus: (i) => (i === 1 ? "0.8" : "0.4"), rel: () => "0.3",
};
// The column heads: once over the six operators, and again over the second
// three where the stylesheet sets them in two columns.
const hexopOphead = (more = "") => `
            <div class="sq-hexop__ophead${more ? " " + more : ""}">
              <span></span>
${HEXOP_OP_COLS.map(c => `              <span>${c.head}</span>`).join("\n")}
              <span></span>
            </div>`;
const hexopOpRows = (ops: number[]) => ops.map(i => `
          <div class="sq-hexop__oprow" data-op="${i}">
            <span class="sq-hexop__opn">op ${i}</span>
${HEXOP_OP_COLS.map(c => `            <label class="sq-hexop__f"><input class="p-d${i}${c.k}" type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${HEXOP_OP_DEFAULTS[c.k](i)}" title="${c.title}" /></label>`).join("\n")}
            <select class="p-d${i}fix" title="ratio mode tunes this operator to the note. Fixed mode pins it to a frequency between 1Hz and 10kHz, set by ratio and fine, whatever note you play, ignoring the pitch envelope and the lfo">
              <option value="ratio" selected>ratio</option><option value="fixed">fixed</option>
            </select>
          </div>`).join("");

const HEXOP_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--hexop" hidden>
          <div class="sq-hexop__row">
            <span class="sq-hexop__lbl">alg</span>
            <select class="p-dalg" title="which of the 32 fixed wirings the six operators run in. 1←2 means operator 2 modulates operator 1. Anything with no arrow into it is a carrier"></select>
            <span class="sq-hexop__alg"></span>
          </div>
          <div class="sq-hexop__row">
            <span class="sq-hexop__lbl">voice</span>
            <select class="sq-hexop__preset" title="load a complete voice: all six operators, the algorithm and the four sliders"></select>
          </div>
          <div class="sq-hexop__row">
            <label class="sq-hexop__f"><span>key scale</span><input class="p-dks" type="range" min="0" max="1" step="0.01" value="0.35" title="how much the modulators pull back as you play up the keyboard" /></label>
            <label class="sq-hexop__f"><span>vel</span><input class="p-dvs" type="range" min="0" max="1" step="0.01" value="0.5" title="how much playing harder raises the modulation index, so a hard note is brighter rather than louder" /></label>
            <label class="sq-hexop__f"><span>pitch env</span><input class="p-dpeg" type="range" min="-1" max="1" step="0.01" value="0" title="a pitch sweep at the start of every note, up to two octaves either way" /></label>
            <label class="sq-hexop__f"><span>rate</span><input class="p-dpegr" type="range" min="0" max="1" step="0.01" value="0.3" title="how fast that pitch sweep settles back to the note" /></label>
          </div>
          <div class="sq-hexop__row">
            <span class="sq-hexop__lbl">lfo</span>
            <select class="p-dlfow" title="lfo waveform. One lfo for the whole instrument">
              <option value="tri" selected>tri</option><option value="sine">sine</option>
              <option value="sawdn">saw dn</option><option value="sawup">saw up</option>
              <option value="square">square</option><option value="sh">s+h</option>
            </select>
            <label class="sq-hexop__f"><span>speed</span><input class="p-dlfor" type="range" min="0" max="1" step="0.01" value="0.35" title="lfo speed, from a slow drift up to 24Hz" /></label>
            <label class="sq-hexop__f"><span>delay</span><input class="p-dlfod" type="range" min="0" max="1" step="0.01" value="0" title="how long the lfo takes to fade in after a note starts" /></label>
            <label class="sq-hexop__f"><span>pitch</span><input class="p-dpmd" type="range" min="0" max="1" step="0.01" value="0" title="how far the lfo moves the pitch, up to a semitone" /></label>
            <label class="sq-hexop__f"><span>amp</span><input class="p-damd" type="range" min="0" max="1" step="0.01" value="0" title="how far the lfo moves the level" /></label>
            <select class="p-dlfok" title="key sync restarts the lfo on every note. Off leaves one free-running lfo that notes join wherever it is">
              <option value="on" selected>key sync</option><option value="off">free run</option>
            </select>
          </div>
          <div class="sq-hexop__ops">
${hexopOphead()}${hexopOpRows([1, 2, 3])}${hexopOphead("sq-hexop__ophead--2")}${hexopOpRows([4, 5, 6])}
          </div>
        </div>`;

// The electric guitar's rig: where the string is picked, which pickup reads it,
// and the amp and cab it runs into. The tone dropdown ships EMPTY and is filled
// at runtime by renderTrack from GUITAR_TONE_NAMES, so the tones live only in
// public/js/guitar.js. Ranges and defaults here must match GUITAR_NUM_CTLS
// there — that file is the source of truth for both.
const GUITAR_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--guitar" hidden>
          <div class="sq-guitar__row">
            <span class="sq-guitar__lbl">tone</span>
            <select class="sq-guitar__tone" title="load a rig: pickup, pick position, amp, drive, cab and the four track sliders"></select>
          </div>
          <div class="sq-guitar__row">
            <span class="sq-guitar__lbl">string</span>
            <label class="sq-guitar__f"><span>pick pos</span><input class="p-gtpick" type="range" min="0.02" max="0.5" step="0.01" value="0.28" title="where along the string you pick, from hard by the bridge to over the twelfth fret. Bridge is thin and cutting, neck is round" /></label>
            <label class="sq-guitar__f"><span>pick</span><input class="p-gtpnoise" type="range" min="0" max="1" step="0.01" value="0.5" title="what is striking the string: thumb at the bottom, plectrum at the top, setting how much high-frequency energy the pluck puts in" /></label>
            <label class="sq-guitar__f"><span>stiff</span><input class="p-gtstiff" type="range" min="0" max="1" step="0.01" value="0.25" title="string stiffness: how far the harmonics sit sharp of the arithmetic. A little is a wound low string, a lot goes piano-like" /></label>
            <label class="sq-guitar__f"><span>pkup pos</span><input class="p-gtpkup" type="range" min="0.02" max="0.5" step="0.01" value="0.12" title="where along the string the pickup sits: bridge at the bottom, neck at the top" /></label>
            <select class="p-gtpkupt" title="which pickup, and so where its resonance sits: a single coil peaks around 6kHz, a humbucker around 3">
              <option value="single">single coil</option><option value="hum" selected>humbucker</option><option value="p90">p90</option>
            </select>
            <label class="sq-guitar__f"><span>palm</span><input class="p-gtmute" type="range" min="0" max="1" step="0.01" value="0" title="the heel of the picking hand resting on the strings at the bridge. Shorter, darker and tighter" /></label>
          </div>
          <div class="sq-guitar__row">
            <span class="sq-guitar__lbl">hands</span>
            <label class="sq-guitar__f"><span>vibrato</span><input class="p-gtvib" type="range" min="0" max="1" step="0.01" value="0.3" title="how far the fretting finger bends a held note up and back once it has rung for a moment. Open strings and dead notes have none" /></label>
            <label class="sq-guitar__f"><span>sympathy</span><input class="p-gtsymp" type="range" min="0" max="1" step="0.01" value="0.3" title="how much the strings not being played ring along with the ones that are: the shimmer of open strings under a note" /></label>
            <label class="sq-guitar__f"><span>fingers</span><input class="p-gtfnoise" type="range" min="0" max="1" step="0.01" value="0.35" title="finger noise: the squeak of a hand moving along a wound string, and the soft thump of a finger lifting off a note" /></label>
          </div>
          <div class="sq-guitar__row" data-rig="amp">
            <span class="sq-guitar__lbl">amp</span>
            <select class="p-gtamp" title="which amp. Each is a neural capture of its own: drive is how hard the guitar hits it. A capture on the nam amp stage takes over from it. di is no amp at all: the pickup straight out, for a capture on the nam amp stage (set the cab to di as well)">
              <option value="clean">clean</option><option value="tweed">tweed</option><option value="ac">chime</option>
              <option value="brit" selected>brit</option><option value="lead">hot rod</option><option value="hi">hi-gain</option>
              <option value="jazz">jazz</option><option value="di">di (no amp)</option>
            </select>
            <label class="sq-guitar__f"><span>bass</span><input class="p-gtbass" type="range" min="0" max="1" step="0.01" value="0.5" title="the lows, after the amp" /></label>
            <label class="sq-guitar__f"><span>mid</span><input class="p-gtmid" type="range" min="0" max="1" step="0.01" value="0.5" title="the mids, after the amp" /></label>
            <label class="sq-guitar__f"><span>treble</span><input class="p-gttreb" type="range" min="0" max="1" step="0.01" value="0.5" title="the highs, after the amp" /></label>
            <label class="sq-guitar__f"><span>presence</span><input class="p-gtpres" type="range" min="0" max="1" step="0.01" value="0.4" title="the very top of the amp, above the treble control: bite" /></label>
            <label class="sq-guitar__f"><span>master</span><input class="p-gtmast" type="range" min="0" max="1" step="0.01" value="0.5" title="how hard the output stage is pushed past where the amp already has it" /></label>
            <label class="sq-guitar__f"><span>sag</span><input class="p-gtsag" type="range" min="0" max="1" step="0.01" value="0.3" title="how far the power supply droops under load. The note ducks as it is struck and swells back as it decays" /></label>
          </div>
          <div class="sq-guitar__row" data-rig="cab">
            <span class="sq-guitar__lbl">cab</span>
            <select class="p-gtcab" title="the speaker, and the biggest filter in the chain: nothing below about 90Hz or above 5kHz survives it">
              <option value="4x12" selected>4x12</option><option value="2x12">2x12</option>
              <option value="1x12">1x12</option><option value="1x8">1x8</option><option value="di">di (no cab)</option>
            </select>
            <label class="sq-guitar__f"><span>mic</span><input class="p-gtmic" type="range" min="0" max="1" step="0.01" value="0.35" title="where the mic sits in front of the speaker: off-axis at the bottom, dead centre at the top" /></label>
            <label class="sq-guitar__f"><span>trem</span><input class="p-gttrem" type="range" min="0" max="1" step="0.01" value="0" title="amp tremolo: level wobble after the power tubes" /></label>
            <label class="sq-guitar__f"><span>rate</span><input class="p-gttremr" type="range" min="0" max="1" step="0.01" value="0.4" title="tremolo speed, 1.5Hz to about 13Hz" /></label>
            <select class="p-gttremw" title="tremolo shape. A sine wobbles, a square chops">
              <option value="sine" selected>sine</option><option value="square">square</option>
            </select>
            <label class="sq-guitar__f"><span>spring</span><input class="p-gtsprg" type="range" min="0" max="1" step="0.01" value="0" title="spring reverb in the amp: clangy and dispersive where the rack's reverb is smooth" /></label>
          </div>
        </div>`;

// The electric bass's rig. Same arrangement as the guitar panel above — the
// tone dropdown ships empty and is filled at runtime from BASS_TONE_NAMES, and
// the ranges and defaults must match BASS_NUM_CTLS in public/js/bass.js.
const BASS_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--bass" hidden>
          <div class="sq-bass__row">
            <span class="sq-bass__lbl">tone</span>
            <select class="sq-bass__tone" title="load a rig: the bass, its strings, how it is played, the amp and the compression"></select>
          </div>
          <div class="sq-bass__row">
            <span class="sq-bass__lbl">hands</span>
            <label class="sq-bass__f"><span>pluck pos</span><input class="p-bspick" type="range" min="0.02" max="0.5" step="0.01" value="0.22" title="where along the string it is plucked, bridge to neck. Bridge is nasal, neck is round" /></label>
            <label class="sq-bass__f"><span>hand</span><input class="p-bsattack" type="range" min="0" max="1" step="0.01" value="0.4" title="what is hitting the string: thumb at the bottom, fingers in the middle, plectrum at the top" /></label>
            <label class="sq-bass__f"><span>fret</span><input class="p-bsfret" type="range" min="0" max="1" step="0.01" value="0.25" title="how hard the string is allowed to clatter against the frets. Wound right up, with a thumb, it is slap" /></label>
            <label class="sq-bass__f"><span>palm</span><input class="p-bsmute" type="range" min="0" max="1" step="0.01" value="0" title="the palm resting on the strings by the bridge. Shorter and darker" /></label>
            <label class="sq-bass__f"><span>fingers</span><input class="p-bsfnoise" type="range" min="0" max="1" step="0.01" value="0.35" title="finger noise: the squeak of a hand moving along the wound strings, and the thump and brief open ring of a finger lifting off a note" /></label>
          </div>
          <div class="sq-bass__row">
            <span class="sq-bass__lbl">strings</span>
            <select class="p-bspkupt" title="which pickup, and so where its resonance sits: a jazz single coil peaks high and growls, a precision's split humbucker sits low and thick, a musicman is the hi-fi one">
              <option value="j">jazz</option><option value="p" selected>precision</option><option value="mm">musicman</option>
            </select>
            <select class="p-bsstrs" title="roundwound or flatwound. Flats lose their top almost as soon as they are struck and have far less clank">
              <option value="round" selected>roundwound</option><option value="flat">flatwound</option>
            </select>
            <label class="sq-bass__f"><span>stiff</span><input class="p-bsstiff" type="range" min="0" max="1" step="0.01" value="0.45" title="string stiffness: how far the harmonics sit sharp of the arithmetic, and so the gap between the pitch and the clank" /></label>
            <label class="sq-bass__f"><span>pkup pos</span><input class="p-bspkup" type="range" min="0.02" max="0.5" step="0.01" value="0.1" title="which pickup, as a position along the string: bridge at the bottom, neck at the top" /></label>
          </div>
          <div class="sq-bass__row">
            <span class="sq-bass__lbl">dirt</span>
            <label class="sq-bass__f"><span>grind</span><input class="p-bsgrind" type="range" min="0" max="1" step="0.01" value="0" title="how much distortion is mixed in. It only works above the crossover, and the clean lows go back underneath" /></label>
            <label class="sq-bass__f"><span>xover</span><input class="p-bsxover" type="range" min="0" max="1" step="0.01" value="0.4" title="where the dirt starts, 120Hz to about 1.4kHz. Low is a fully dirty bass, high is a clean instrument with a snarl on top" /></label>
            <label class="sq-bass__f"><span>sub</span><input class="p-bssub" type="range" min="0" max="1" step="0.01" value="0" title="an octave below the note, tracked and following the string's own level" /></label>
          </div>
          <div class="sq-bass__row" data-rig="amp">
            <span class="sq-bass__lbl">amp</span>
            <select class="p-bsamp" title="which amp: no amp at all, a small valve flip-top, a big valve stack, a British guitar head, a solid-state one that grinds, or a modern overdriven preamp with its lows kept clean">
              <option value="di">di</option><option value="flip">flip-top</option>
              <option value="svt" selected>valve stack</option><option value="pig">British head</option>
              <option value="gk">solid state</option><option value="grit">modern grit</option>
            </select>
            <label class="sq-bass__f"><span>bass</span><input class="p-bsbass" type="range" min="0" max="1" step="0.01" value="0.5" title="the amp's bass control" /></label>
            <label class="sq-bass__f"><span>lo mid</span><input class="p-bslomid" type="range" min="0" max="1" step="0.01" value="0.5" title="low mids, around 250Hz. Where a bass gets its weight or its mud" /></label>
            <label class="sq-bass__f"><span>hi mid</span><input class="p-bshimid" type="range" min="0" max="1" step="0.01" value="0.5" title="high mids, around 800Hz, where the note becomes audible on a small speaker" /></label>
            <label class="sq-bass__f"><span>treble</span><input class="p-bstreb" type="range" min="0" max="1" step="0.01" value="0.5" title="the amp's treble, which on a bass is mostly the strings rather than the notes" /></label>
            <label class="sq-bass__f"><span>low cut</span><input class="p-bshpf" type="range" min="0" max="1" step="0.01" value="0.15" title="high-pass filter, 28Hz to 150Hz" /></label>
          </div>
          <div class="sq-bass__row" data-rig="cab">
            <span class="sq-bass__lbl">cab</span>
            <select class="p-bscab" title="the speaker cabinet. An 8x10 pushes air and rolls off early, a fifteen is all lows and no top, a DI is no cab at all">
              <option value="8x10" selected>8x10</option><option value="4x10">4x10</option>
              <option value="1x15">1x15</option><option value="2x12">2x12</option><option value="di">di (no cab)</option>
            </select>
            <label class="sq-bass__f"><span>mic</span><input class="p-bsmic" type="range" min="0" max="1" step="0.01" value="0.4" title="where the mic sits in front of the cab: off-axis and dark at the bottom, straight at the cone at the top" /></label>
          </div>
        </div>`;


// Subby's panel. Same arrangement as the two rig panels above — the tone
// dropdown ships empty and is filled at runtime from SUB_TONE_NAMES, and the
// ranges and defaults must match SUB_NUM_CTLS in public/js/subbass.js. The
// control classes are `p-sub*`, not `p-sb*`: that prefix is the silverbox's.
const SUB_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--sub" hidden>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">tone</span>
            <select class="sq-sub__tone" title="load a patch: oscillator, pitch drop, drive and shaping"></select>
          </div>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">osc</span>
            <label class="sq-sub__f"><span>sub oct</span><input class="p-suboct" type="range" min="0" max="1" step="0.01" value="0" title="a sine an octave below the note, there to be felt rather than heard" /></label>
            <label class="sq-sub__f"><span>detune</span><input class="p-subdetune" type="range" min="0" max="1" step="0.01" value="0" title="how far apart the stacked oscillators sit, up to 25 cents. The spread narrows as the note falls. Needs a stack of more than one" /></label>
            <select class="p-substack" title="how many oscillators. The spread hangs either side of the note, so changing this never retunes the track">
              <option value="1" selected>1 osc</option><option value="2">2 osc</option><option value="3">3 osc</option>
            </select>
            <label class="sq-sub__f"><span>phase</span><input class="p-subphase" type="range" min="0" max="1" step="0.01" value="0" title="where in its cycle the oscillator starts each note. A sine started at zero spends 6ms at 40Hz climbing to its peak, so the note is soft, while one started at the peak hits at once" /></label>
            <label class="sq-sub__f"><span>drift</span><input class="p-subdrift" type="range" min="0" max="1" step="0.01" value="0.06" title="a slow random wander in the tuning, a few cents wide" /></label>
            <select class="p-subglidem" title="when the glide applies. Always slides into every note. Legato slides only into a note arriving while another still sounds. The glide TIME is the track's own glide control">
              <option value="always" selected>glide always</option><option value="legato">glide legato</option>
            </select>
          </div>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">env</span>
            <label class="sq-sub__f"><span>drop</span><input class="p-subdrop" type="range" min="0" max="1" step="0.01" value="0.15" title="how far above the note the pitch starts before falling onto it, up to 40 semitones. The fall is the attack transient" /></label>
            <label class="sq-sub__f"><span>drop time</span><input class="p-subdroptm" type="range" min="0" max="1" step="0.01" value="0.2" title="how long that fall takes, 4ms to half a second. Short is a click on the front of the note, long is an audible fall" /></label>
            <label class="sq-sub__f"><span>attack</span><input class="p-subatk" type="range" min="0" max="1" step="0.01" value="0.02" title="how fast the note comes in. Instant at the bottom, wound up it swells in with no transient at all" /></label>
            <label class="sq-sub__f"><span>release</span><input class="p-subrel" type="range" min="0" max="1" step="0.01" value="0.15" title="how fast the note stops when its step ends. It can only shorten the decay, never extend it. At the top the note keeps ringing as though the step were still held" /></label>
            <label class="sq-sub__f"><span>click</span><input class="p-subclick" type="range" min="0" max="1" step="0.01" value="0.2" title="a short band of noise on the attack: the beater. Often the only part of the note a small speaker reproduces" /></label>
          </div>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">harm</span>
            <select class="p-subsat" title="what makes the harmonics. Tube is an asymmetric soft clip, even and odd, octave-up strongest. Fold reflects instead of clipping, so it keeps making new harmonics as it is driven. Fuzz is a hard clip: odd harmonics, hollow and loud. Rect rectifies, doubling the frequency">
              <option value="tube" selected>tube</option><option value="fold">fold</option>
              <option value="fuzz">fuzz</option><option value="rect">rectify</option>
            </select>
            <label class="sq-sub__f"><span>xover</span><input class="p-subxover" type="range" min="0" max="1" step="0.01" value="0.3" title="where the harmonics start, 60Hz to about 800Hz. Nothing below this is ever distorted" /></label>
            <label class="sq-sub__f"><span>edge</span><input class="p-subedge" type="range" min="0" max="1" step="0.01" value="0.35" title="how asymmetric the shaping is. Symmetric gives odd harmonics, hollow and growling. Asymmetric gives even ones, an octave up" /></label>
          </div>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">reso</span>
            <label class="sq-sub__f"><span>reso</span><input class="p-subreso" type="range" min="0" max="1" step="0.01" value="0" title="a 3-pole diode ladder, 18dB/oct, with the resonance feedback through a diode pair. It sits above the split at the XOVER frequency, so only what is above the crossover reaches it. At zero the stage is bypassed" /></label>
            <label class="sq-sub__f"><span>cutoff</span><input class="p-subrcut" type="range" min="0" max="1" step="0.01" value="0.5" title="where the filter sits before the envelope moves it, 100Hz to 8kHz. No key tracking, so high notes come out duller than low ones" /></label>
            <label class="sq-sub__f"><span>env</span><input class="p-subrenv" type="range" min="0" max="1" step="0.01" value="0.55" title="how far the envelope throws the cutoff above the knob, up to about four octaves. Cutoff low and env high makes every note a swoop" /></label>
            <label class="sq-sub__f"><span>decay</span><input class="p-subrdec" type="range" min="0" max="1" step="0.01" value="0.35" title="how long that sweep takes to fall back, 200ms to 2.5s. No sustain, and it keeps decaying whether or not the step is held" /></label>
            <label class="sq-sub__f"><span>accent</span><input class="p-subracc" type="range" min="0" max="1" step="0.01" value="0.35" title="how much a hard-hit step kicks the filter. Velocity above 0.6 charges a network whose time constant tracks reso, so at high resonance consecutive accents stack and a run of them climbs. Unaccented steps hear nothing from this" /></label>
          </div>
          <div class="sq-sub__row">
            <span class="sq-sub__lbl">out</span>
            <label class="sq-sub__f"><span>low cut</span><input class="p-subhpf" type="range" min="0" max="1" step="0.01" value="0.1" title="high-pass filter, 16Hz to 70Hz" /></label>
            <label class="sq-sub__f"><span>glue</span><input class="p-subglue" type="range" min="0" max="1" step="0.01" value="0.35" title="the compressor, threshold and makeup on one control" /></label>
            <label class="sq-sub__f"><span>ceiling</span><input class="p-subceil" type="range" min="0" max="1" step="0.01" value="0.85" title="the limiter's ceiling. It stays linear until the signal is near it" /></label>
          </div>
        </div>`;

// The vox's panel: the voice (the glottis and its envelope), the vibrato and
// drift that make it a person, the choir, and what it sings. Same arrangement
// as the panels above: the voice dropdown ships empty and is filled at runtime
// from VOX_TONE_NAMES, and the ranges and defaults must match VOX_NUM_CTLS in
// engineData.js; the consonant and words option VALUES are the names in
// VOX_CONSONANTS / VOX_WORDS (test/vox.test.js holds them together). Classes
// are `p-sng*`: `p-v*` is the contagion's.
// The ladder's panel: the semi-modular's front plate minus the four knobs that
// are the track sliders (cutoff / emphasis / envelope amount / decay). The
// oscillator bank keeps its old unprefixed classes (`p-osc1wave`,
// `p-osc2freq`, `p-noise`...); the rest is `p-ldr*`. The patch dropdown ships
// empty and is filled at runtime from LADDER_TONE_NAMES; the ranges and
// defaults must match LADDER_NUM_CTLS in engineData.js, the wave and range
// option VALUES are LADDER_WAVES / LADDER_RANGES, and the switch option values
// LADDER_SEL_CTLS' (test/ladder.test.js holds them to it).
const LADDER_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--ladder" hidden>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">patch</span>
            <select class="sq-ladder__tone" title="load a patch: the oscillator bank, the mixer, the panel and the four knobs"></select>
            <select class="p-ldrmode" title="poly plays every note it is given, six at once. Mono is the machine, with the track's glide between notes"><option value="poly" selected>poly</option><option value="mono">mono</option></select>
            <select class="p-ldrprio" title="mono only: which of the held notes plays"><option value="last" selected>last note</option><option value="low">low note</option><option value="high">high note</option></select>
            <select class="p-ldrtrig" title="mono only: whether a note arriving while another is held restarts the envelope (multi) or only changes the pitch (single)"><option value="single" selected>single trig</option><option value="multi">multi trig</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">osc1</span>
            <select class="p-osc1range" title="octave, in organ footages"><option value="-2">32'</option><option value="-1">16'</option><option value="0" selected>8'</option><option value="1">4'</option><option value="2">2'</option></select>
            <select class="p-osc1wave" title="waveform. Pulse is the narrow one; its width and the square's can be modulated"><option value="triangle">tri</option><option value="sawtooth" selected>saw</option><option value="square">sqr</option><option value="pulse">pulse</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">osc2</span>
            <label class="sq-ladder__freq"><span>freq</span><input class="p-osc2freq" type="range" min="-7" max="7" step="0.01" value="0" title="osc 2's tuning against osc 1, seven semitones either way, continuous: a few hundredths is the detune. With sync on it reaches three times as far and is a tone colour" /></label>
            <select class="p-osc2range" title="octave, in organ footages"><option value="-2">32'</option><option value="-1">16'</option><option value="0" selected>8'</option><option value="1">4'</option><option value="2">2'</option></select>
            <select class="p-osc2wave" title="waveform"><option value="triangle">tri</option><option value="sawtooth" selected>saw</option><option value="square">sqr</option><option value="pulse">pulse</option></select>
            <select class="p-ldrsync" title="hard sync: osc 2 starts again every time osc 1 does. Tune osc 2 up, or put the envelope on its pitch"><option value="off" selected>sync off</option><option value="on">sync on</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">mix</span>
            <label class="sq-ladder__freq"><span>noise</span><input class="p-noise" type="range" min="0" max="1" step="0.01" value="0" title="the white noise's level in the mixer. Osc 1 and osc 2 are the sliders above; both past half and the mixer starts to overload" /></label>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">env</span>
            <label class="sq-ladder__freq"><span>attack</span><input class="p-ldratk" type="range" min="0" max="1" step="0.01" value="0.05" title="the envelope's attack, 1ms to 10s" /></label>
            <label class="sq-ladder__freq"><span>sustain</span><input class="p-ldrsus" type="range" min="0" max="1" step="0.01" value="0.6" title="where the envelope settles while the note is held. Its decay is the track's decay slider" /></label>
            <label class="sq-ladder__freq"><span>release</span><input class="p-ldrrel" type="range" min="0" max="1" step="0.01" value="0.35" title="how long the envelope takes to fall once the note ends, 6ms to 12s" /></label>
            <select class="p-ldrvca" title="what works the volume. Env: the envelope. Kb rls: the note itself, flat while it is held and gone at the release time, with the envelope left to the filter. Drone: open from the first note until stop or mute, and each note only moves the pitch"><option value="env" selected>vca env</option><option value="gate">vca kb rls</option><option value="drone">vca drone</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">filter</span>
            <label class="sq-ladder__freq"><span>hpf</span><input class="p-ldrhpf" type="range" min="0" max="1" step="0.01" value="0" title="the one-pole highpass after the filter, 20Hz to 5kHz. Zero is out" /></label>
            <select class="p-ldrkbd" title="keyboard tracking: how much of the keyboard the cutoff follows. At full, a whistling filter plays in tune with the notes"><option value="off">kbd off</option><option value="1/2" selected>kbd 1:2</option><option value="full">kbd 1:1</option></select>
            <select class="p-ldrenvpol" title="which way the envelope amount moves the filter: open, or shut"><option value="+" selected>env +</option><option value="-">env -</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">mod</span>
            <label class="sq-ladder__freq"><span>wheel</span><input class="p-ldrmod" type="range" min="0" max="1" step="0.01" value="0" title="the mod wheel: how much of each amount knob gets through. Down, there is no modulation" /></label>
            <label class="sq-ladder__freq"><span>rate</span><input class="p-ldrrate" type="range" min="0" max="1" step="0.01" value="0.44" title="the modulation oscillator's rate, 0.07Hz to 1.3kHz" /></label>
            <label class="sq-ladder__freq"><span>pitch</span><input class="p-ldrpitchamt" type="range" min="0" max="1" step="0.01" value="0.05" title="pitch amount: how far the pitch goes with the wheel all the way up. The top is an octave either way, the default a vibrato" /></label>
            <label class="sq-ladder__freq"><span>cutoff</span><input class="p-ldrcutamt" type="range" min="0" max="1" step="0.01" value="0" title="cutoff amount: how far the filter goes with the wheel up, to four octaves either way" /></label>
            <label class="sq-ladder__freq"><span>width</span><input class="p-ldrpwamt" type="range" min="0" max="1" step="0.01" value="0" title="pulse width amount: how far the square and the pulse change width with the wheel up" /></label>
            <select class="p-ldrmodwave" title="the modulation oscillator's wave. S/h is a new random level each cycle"><option value="sine" selected>sine</option><option value="saw">saw</option><option value="ramp">ramp</option><option value="square">square</option><option value="s/h">s/h</option></select>
            <select class="p-ldrmoddest" title="whether the pitch amount reaches both oscillators or osc 2 alone, which is the one to pick with sync on"><option value="both" selected>to osc 1+2</option><option value="osc2">to osc 2</option></select>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">cables</span>
            <label class="sq-ladder__freq"><span>env&gt;osc2</span><input class="p-ldrenv2" type="range" min="0" max="1" step="0.01" value="0" title="a cable from the envelope to osc 2's pitch, up to three octaves. With sync on, this is the sync sweep" /></label>
            <label class="sq-ladder__freq"><span>fm</span><input class="p-ldrfm" type="range" min="0" max="1" step="0.01" value="0" title="a cable from osc 1 to osc 2's linear fm input: bells and clang. Turn osc 1 down in the mixer to hear osc 2 alone" /></label>
          </div>
          <div class="sq-ladder__osc-row">
            <span class="sq-ladder__osc-lbl">out</span>
            <label class="sq-ladder__freq"><span>spring</span><input class="p-ldrspring" type="range" min="0" max="1" step="0.01" value="0" title="the spring reverb, dry at the left and all spring at the right. It rings on after the note" /></label>
            <label class="sq-ladder__freq"><span>drift</span><input class="p-ldrdrift" type="range" min="0" max="1" step="0.01" value="0.25" title="how far each oscillator wanders on its own, a few cents at the top, and how far apart the two sit" /></label>
            <label class="sq-ladder__freq"><span>tune</span><input class="p-ldrtune" type="range" min="-1" max="1" step="0.01" value="0" title="the whole instrument's tuning, a semitone either way" /></label>
          </div>
        </div>`;

// The siege's panel: the bass drum synth's front plate minus the four knobs
// that are the track sliders (drive / click / depth / decay). The kick
// dropdown ships empty and is filled at runtime from SIEGE_TONE_NAMES; the
// ranges and defaults must match SIEGE_NUM_CTLS in engineData.js, and the
// select option VALUES are SIEGE_SEL_CTLS' (test/siege.test.js holds them to it).
// Classes are `p-sge*`.
const SIEGE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--siege" hidden>
          <div class="sq-siege__row">
            <span class="sq-siege__lbl">kick</span>
            <select class="sq-siege__tone" title="load a kick: the four knobs and the whole panel"></select>
            <select class="p-sgemode" title="which drive. Fold is a two-stage wavefolder: it reflects the wave instead of flattening it, so it keeps making new harmonics as it is driven, then a soft knee squashes the peaks. Compression more than distortion. Clip is a gain into a clipper: odd harmonics, a square almost at once, the harshest and the loudest">
              <option value="fold" selected>fold</option><option value="clip">clip</option>
            </select>
            <select class="p-sgegate" title="trig ignores the step's length, as a drum does. Gate holds the body for as long as the step is held and lets it decay when the step ends: with notes and ties this is a bassline">
              <option value="trig" selected>trig</option><option value="gate">gate</option>
            </select>
          </div>
          <div class="sq-siege__row">
            <span class="sq-siege__lbl">pitch</span>
            <label class="sq-siege__f"><span>tune</span><input class="p-sgetune" type="range" min="0" max="1" step="0.01" value="0.5" title="the tuning, an octave either way of the note" /></label>
            <select class="p-sgelock" title="pitch lock. On, the tuning you set stays and a step's note only moves the kick by whole octaves (the nearest octave of C), so a sequence that wanders never detunes the drum">
              <option value="off" selected>lock off</option><option value="on">lock on</option>
            </select>
            <select class="p-sgehpf" title="a third-order 30Hz low cut: takes the infrasound a driven sub makes and leaves a C1 alone">
              <option value="off" selected>low cut off</option><option value="on">low cut on</option>
            </select>
            <label class="sq-siege__f"><span>floor</span><input class="p-sgefloor" type="range" min="0" max="1" step="0.01" value="0.5" title="velocity to level: the level a step at velocity 0 plays at. A full-velocity step always plays at full; at 1 every step does" /></label>
          </div>
        </div>`;

// The squall's panel: the drum machine voice, in signal order. The four track
// sliders are the cutoff, the filter envelope, the bend and the decay. The
// patch dropdown ships empty and is filled at runtime from SQUALL_TONE_NAMES;
// ranges, defaults and option values must match SQUALL_NUM_CTLS / _SEL_CTLS in
// engineData.js (test/squall.test.js holds them to it). Classes are `p-squ*`.
const SQUALL_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--squall" hidden>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">patch</span>
            <select class="sq-squall__tone" title="load a patch: the four sliders and the whole panel"></select>
            <select class="p-squvoice" title="mono: each hit cuts the last one, as a drum pad does. poly: up to six ring over each other, and chords play"><option value="mono" selected>mono</option><option value="poly">poly</option></select>
            <select class="p-squgate" title="trig ignores the step's length, as a drum does. gate holds the sound for as long as the step is held: basses, stabs, open hats"><option value="trig" selected>trig</option><option value="gate">gate</option></select>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">osc 1</span>
            <select class="p-squwave1" title="osc 1's wave"><option value="tri" selected>tri</option><option value="saw">saw</option><option value="sawtri">saw + tri</option><option value="pulse">pulse</option></select>
            <label class="sq-squall__f"><span>level</span><input class="p-squlev1" type="range" min="0" max="1" step="0.01" value="0.8" title="osc 1 in the mix" /></label>
            <label class="sq-squall__f"><span>sub</span><input class="p-squsub" type="range" min="0" max="1" step="0.01" value="0" title="a square an octave under osc 1" /></label>
            <label class="sq-squall__f"><span>width</span><input class="p-squpw" type="range" min="0.05" max="0.95" step="0.01" value="0.5" title="the pulse wave's width, on both oscillators" /></label>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">osc 2</span>
            <select class="p-squwave2" title="osc 2's wave"><option value="tri">tri</option><option value="saw" selected>saw</option><option value="sawtri">saw + tri</option><option value="pulse">pulse</option></select>
            <label class="sq-squall__f"><span>level</span><input class="p-squlev2" type="range" min="0" max="1" step="0.01" value="0" title="osc 2 in the mix" /></label>
            <label class="sq-squall__f"><span>tune</span><input class="p-squtune2" type="range" min="-24" max="24" step="0.1" value="0" title="osc 2 against osc 1, two octaves either way. With sync on this changes the tone, not the pitch" /></label>
            <select class="p-squsync" title="on, osc 1 restarts osc 2 every cycle: a hard, vocal edge that osc 2's tune sweeps"><option value="off" selected>sync off</option><option value="on">sync on</option></select>
            <label class="sq-squall__f"><span>decay</span><input class="p-squtdec" type="range" min="0" max="1" step="0.01" value="1" title="how long the two oscillators last inside the hit. At the top they last as long as it does" /></label>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">hits</span>
            <select class="p-squhit1" title="hit 1: a sound made from a formula. noise, metal and grit run on for as long as the envelopes let them, the rest are struck once"><option value="off">off</option><option value="noise">noise</option><option value="metal">metal</option><option value="grit">grit</option><option value="wires">wires</option><option value="clap">clap</option><option value="stick" selected>stick</option><option value="skin">skin</option><option value="bell">bell</option><option value="shaker">shaker</option><option value="zap">zap</option></select>
            <label class="sq-squall__f"><span>level</span><input class="p-squhlev1" type="range" min="0" max="1" step="0.01" value="0.4" title="hit 1 in the mix" /></label>
            <label class="sq-squall__f"><span>tune</span><input class="p-squhtune1" type="range" min="-24" max="24" step="0.1" value="0" title="hit 1 up or down, two octaves either way. It follows the note too" /></label>
            <select class="p-squhit2" title="hit 2: a sound made from a formula. noise, metal and grit run on for as long as the envelopes let them, the rest are struck once"><option value="off" selected>off</option><option value="noise">noise</option><option value="metal">metal</option><option value="grit">grit</option><option value="wires">wires</option><option value="clap">clap</option><option value="stick">stick</option><option value="skin">skin</option><option value="bell">bell</option><option value="shaker">shaker</option><option value="zap">zap</option></select>
            <label class="sq-squall__f"><span>level</span><input class="p-squhlev2" type="range" min="0" max="1" step="0.01" value="0" title="hit 2 in the mix" /></label>
            <label class="sq-squall__f"><span>tune</span><input class="p-squhtune2" type="range" min="-24" max="24" step="0.1" value="0" title="hit 2 up or down, two octaves either way" /></label>
            <label class="sq-squall__f"><span>decay</span><input class="p-squhdec" type="range" min="0" max="1" step="0.01" value="1" title="how long the digital hits last inside the hit. At the top they last as long as it does" /></label>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">pitch</span>
            <label class="sq-squall__f"><span>tune</span><input class="p-squtune" type="range" min="-12" max="12" step="0.1" value="0" title="everything, an octave either way of the note" /></label>
            <label class="sq-squall__f"><span>bend time</span><input class="p-squbdec" type="range" min="0" max="1" step="0.01" value="0.4" title="how long the bend slider takes to land on the note, 4ms to over a second" /></label>
            <label class="sq-squall__f"><span>slop</span><input class="p-squslop" type="range" min="0" max="1" step="0.01" value="0.1" title="how much each hit differs from the last in pitch, tone and level" /></label>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">filter</span>
            <label class="sq-squall__f"><span>reso</span><input class="p-squreso" type="range" min="0" max="1" step="0.01" value="0.1" title="resonance. The top of it whistles" /></label>
            <label class="sq-squall__f"><span>decay</span><input class="p-squfdec" type="range" min="0" max="1" step="0.01" value="0.4" title="how fast the filter envelope closes" /></label>
            <label class="sq-squall__f"><span>fm</span><input class="p-squfm" type="range" min="0" max="1" step="0.01" value="0" title="osc 1 moving the cutoff at audio rate: clang and metal" /></label>
            <label class="sq-squall__f"><span>feedback</span><input class="p-squfeed" type="range" min="0" max="1" step="0.01" value="0" title="the output fed back into the filter. A little is weight, a lot is a howl that dies with the hit" /></label>
            <label class="sq-squall__f"><span>highpass</span><input class="p-squhp" type="range" min="0" max="1" step="0.01" value="0" title="a second filter that takes the lows off. All the way down it is out of the path" /></label>
          </div>
          <div class="sq-squall__row">
            <span class="sq-squall__lbl">out</span>
            <label class="sq-squall__f"><span>attack</span><input class="p-squatk" type="range" min="0" max="1" step="0.01" value="0" title="the fade in, from a click to over half a second" /></label>
            <label class="sq-squall__f"><span>velocity</span><input class="p-squvel" type="range" min="0" max="1" step="0.01" value="0.6" title="how much a soft step is quieter and darker than a hard one" /></label>
            <label class="sq-squall__f"><span>drive</span><input class="p-squdrive" type="range" min="0" max="1" step="0.01" value="0.1" title="a saturator on all the voices together" /></label>
            <label class="sq-squall__f"><span>squash</span><input class="p-squsquash" type="range" min="0" max="1" step="0.01" value="0" title="a compressor on all the voices together: a hard hit ducks what is still ringing" /></label>
          </div>
        </div>`;

// The foundry's panel: the machine synth, in signal order. The four track
// sliders are the machine's shape / edge / body and the amp's decay. The patch
// dropdown and the machine's line are filled at runtime; ranges, defaults and
// option values must match FOUNDRY_NUM_CTLS / _SEL_CTLS in engineData.js
// (test/foundry.test.js holds them to it). Classes are `p-fdy*`.
const FOUNDRY_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--foundry" hidden>
          <div class="sq-foundry__row">
            <span class="sq-foundry__lbl">patch</span>
            <select class="sq-foundry__tone" title="load a patch: the machine, the four sliders and the whole panel"></select>
            <select class="p-fdymode" title="mono: one voice, and overlapping notes slide. poly: up to six, and chords play"><option value="mono" selected>mono</option><option value="poly">poly</option></select>
          </div>
          <div class="sq-foundry__row">
            <span class="sq-foundry__lbl">machine</span>
            <select class="p-fdymachine" title="what makes the sound. Each one gives shape, edge and body its own meaning"><option value="swarm" selected>swarm</option><option value="pulse">pulse</option><option value="stack">stack</option><option value="chip">chip</option><option value="table">table</option><option value="fm">fm</option><option value="strike">strike</option><option value="throat">throat</option></select>
            <span class="sq-foundry__tip"></span>
            <label class="sq-foundry__f"><span>tune</span><input class="p-fdytune" type="range" min="-24" max="24" step="0.1" value="0" title="two octaves either way of the note" /></label>
            <label class="sq-foundry__f"><span>drive</span><input class="p-fdydist" type="range" min="0" max="1" step="0.01" value="0.1" title="a saturator between the machine and the filter" /></label>
          </div>
          <div class="sq-foundry__row">
            <span class="sq-foundry__lbl">filter</span>
            <label class="sq-foundry__f"><span>base</span><input class="p-fdybase" type="range" min="0" max="1" step="0.01" value="0" title="the bottom of the band: a highpass, 20Hz to 20kHz. Moving it moves the top as well" /></label>
            <label class="sq-foundry__f"><span>width</span><input class="p-fdywid" type="range" min="0" max="1" step="0.01" value="0.75" title="how far above the base the lowpass sits. All the way up it is open" /></label>
            <label class="sq-foundry__f"><span>base q</span><input class="p-fdyhpq" type="range" min="0" max="1" step="0.01" value="0" title="resonance at the bottom of the band" /></label>
            <label class="sq-foundry__f"><span>width q</span><input class="p-fdylpq" type="range" min="0" max="1" step="0.01" value="0.15" title="resonance at the top of the band" /></label>
            <label class="sq-foundry__f"><span>key</span><input class="p-fdykey" type="range" min="0" max="1" step="0.01" value="0.2" title="how much the band follows the note" /></label>
          </div>
          <div class="sq-foundry__row">
            <span class="sq-foundry__lbl">f env</span>
            <label class="sq-foundry__f"><span>attack</span><input class="p-fdyfatk" type="range" min="0" max="1" step="0.01" value="0" title="the filter envelope's attack, 1ms to 2s" /></label>
            <label class="sq-foundry__f"><span>decay</span><input class="p-fdyfdec" type="range" min="0" max="1" step="0.01" value="0.4" title="the filter envelope's decay, 15ms to 6s" /></label>
            <label class="sq-foundry__f"><span>&gt; base</span><input class="p-fdybofs" type="range" min="-1" max="1" step="0.01" value="0" title="how far the envelope moves the whole band, up or down" /></label>
            <label class="sq-foundry__f"><span>&gt; width</span><input class="p-fdywofs" type="range" min="-1" max="1" step="0.01" value="0.2" title="how far the envelope moves the top of the band, up or down" /></label>
          </div>
          <div class="sq-foundry__row">
            <span class="sq-foundry__lbl">amp</span>
            <label class="sq-foundry__f"><span>attack</span><input class="p-fdyatk" type="range" min="0" max="1" step="0.01" value="0" title="the fade in, from a click to 2s" /></label>
            <label class="sq-foundry__f"><span>hold</span><input class="p-fdyhold" type="range" min="0" max="1" step="0.01" value="0.2" title="how long the note stays full before it decays, up to 2s" /></label>
            <label class="sq-foundry__f"><span>release</span><input class="p-fdyrel" type="range" min="0" max="1" step="0.01" value="0.2" title="how long it takes to go once the step ends, 6ms to 4s" /></label>
            <label class="sq-foundry__f"><span>velocity</span><input class="p-fdyvel" type="range" min="0" max="1" step="0.01" value="0.5" title="how much a soft step is quieter and darker than a hard one" /></label>
            <label class="sq-foundry__f"><span>rate</span><input class="p-fdyrate" type="range" min="0" max="1" step="0.01" value="0" title="sample rate reduction, 24kHz down to 750Hz. All the way down it is off" /></label>
          </div>
        </div>`;

// The leviathan's panel: the wavetable bass monster, in signal order. The four
// track sliders are the position, the cutoff, the wobble and the decay, the
// osc mix row the three oscillators and the noise. The patch dropdown is filled
// at runtime; ranges, defaults and option values must match LEVIATHAN_NUM_CTLS /
// _SEL_CTLS in engineData.js (test/leviathan.test.js holds them to it). Classes
// are `p-lvn*`.
const LEVIATHAN_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--leviathan" hidden>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">patch</span>
            <select class="sq-leviathan__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
            <select class="p-lvnmode" title="mono: one voice, and overlapping notes slide. poly: up to six, and chords play"><option value="mono" selected>mono</option><option value="poly">poly</option></select>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">osc 1</span>
            <select class="p-lvntab1" title="its wavetable: plain, growl, talk, rip, grind, shard, reed or hive. The position slider scans it"><option value="plain">plain</option><option value="growl" selected>growl</option><option value="talk">talk</option><option value="rip">rip</option><option value="grind">grind</option><option value="shard">shard</option><option value="reed">reed</option><option value="hive">hive</option></select>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">osc 2</span>
            <select class="p-lvntab2" title="its wavetable: plain, growl, talk, rip, grind, shard, reed or hive"><option value="plain" selected>plain</option><option value="growl">growl</option><option value="talk">talk</option><option value="rip">rip</option><option value="grind">grind</option><option value="shard">shard</option><option value="reed">reed</option><option value="hive">hive</option></select>
            <label class="sq-leviathan__f"><span>position</span><input class="p-lvnpos2" type="range" min="-1" max="1" step="0.01" value="0.15" title="where it sits in its table, against the position slider: it moves with it" /></label>
            <label class="sq-leviathan__f"><span>tune</span><input class="p-lvntune2" type="range" min="-24" max="24" step="1" value="0" title="against the note, in semitones" /></label>
            <label class="sq-leviathan__f"><span>fine</span><input class="p-lvnfine2" type="range" min="-50" max="50" step="1" value="7" title="against the note, in cents" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">osc 3</span>
            <select class="p-lvntab3" title="its wavetable: plain, growl, talk, rip, grind, shard, reed or hive"><option value="plain" selected>plain</option><option value="growl">growl</option><option value="talk">talk</option><option value="rip">rip</option><option value="grind">grind</option><option value="shard">shard</option><option value="reed">reed</option><option value="hive">hive</option></select>
            <label class="sq-leviathan__f"><span>position</span><input class="p-lvnpos3" type="range" min="0" max="1" step="0.01" value="0" title="where it sits in its table. Nothing else moves it" /></label>
            <label class="sq-leviathan__f"><span>tune</span><input class="p-lvntune3" type="range" min="-24" max="24" step="1" value="-12" title="against the note, in semitones. No unison and down the middle: keep it for the low end" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">unison</span>
            <label class="sq-leviathan__f"><span>voices</span><input class="p-lvnuni" type="range" min="1" max="7" step="1" value="3" title="copies of oscillators 1 and 2" /></label>
            <label class="sq-leviathan__f"><span>detune</span><input class="p-lvndet" type="range" min="0" max="1" step="0.01" value="0.25" title="how far apart the copies are tuned" /></label>
            <label class="sq-leviathan__f"><span>width</span><input class="p-lvnwidth" type="range" min="0" max="1" step="0.01" value="0.5" title="how far apart they are panned. It folds down to mono cleanly" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">warp</span>
            <select class="p-lvnwmode" title="bend pushes the cycle to one side, sync repeats it, squash packs it into the front"><option value="bend" selected>bend</option><option value="sync">sync</option><option value="squash">squash</option></select>
            <label class="sq-leviathan__f"><span>amount</span><input class="p-lvnwarp" type="range" min="0" max="1" step="0.01" value="0" title="how far both oscillators are warped" /></label>
            <label class="sq-leviathan__f"><span>mod tune</span><input class="p-lvnmtune" type="range" min="-24" max="36" step="1" value="12" title="the modulation oscillator, a sine, against the note in semitones" /></label>
            <label class="sq-leviathan__f"><span>phase</span><input class="p-lvnpm" type="range" min="0" max="1" step="0.01" value="0" title="the modulation oscillator bending the phase of oscillators 1 and 2: fm" /></label>
            <label class="sq-leviathan__f"><span>ring</span><input class="p-lvnring" type="range" min="0" max="1" step="0.01" value="0" title="the modulation oscillator multiplying oscillators 1 and 2" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">filter 1</span>
            <select class="p-lvntype1" title="the main filter. low is four poles, the rest two; comb is a tuned delay"><option value="low" selected>low</option><option value="band">band</option><option value="high">high</option><option value="notch">notch</option><option value="comb">comb</option></select>
            <label class="sq-leviathan__f"><span>reso</span><input class="p-lvnreso" type="range" min="0" max="1" step="0.01" value="0.2" title="resonance, or how long the comb rings" /></label>
            <label class="sq-leviathan__f"><span>env</span><input class="p-lvnfenv" type="range" min="-1" max="1" step="0.01" value="0.25" title="how far the filter envelope moves the cutoff, up or down" /></label>
            <label class="sq-leviathan__f"><span>attack</span><input class="p-lvnfatk" type="range" min="0" max="1" step="0.01" value="0" title="the filter envelope's attack" /></label>
            <label class="sq-leviathan__f"><span>decay</span><input class="p-lvnfdec" type="range" min="0" max="1" step="0.01" value="0.4" title="the filter envelope's decay" /></label>
            <label class="sq-leviathan__f"><span>&gt; pos</span><input class="p-lvnepos" type="range" min="-1" max="1" step="0.01" value="0" title="how far the filter envelope moves the table position, either way" /></label>
            <label class="sq-leviathan__f"><span>key</span><input class="p-lvnkey" type="range" min="0" max="1" step="0.01" value="0.3" title="how much the cutoff follows the note" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">filter 2</span>
            <select class="p-lvntype2" title="the second filter"><option value="off" selected>off</option><option value="low">low</option><option value="band">band</option><option value="high">high</option><option value="notch">notch</option><option value="comb">comb</option></select>
            <select class="p-lvnroute" title="series: filter 1 into filter 2. parallel: both hear the oscillators"><option value="series" selected>series</option><option value="parallel">parallel</option></select>
            <label class="sq-leviathan__f"><span>cutoff</span><input class="p-lvncut2" type="range" min="0" max="1" step="0.01" value="0.5" title="its cutoff. Neither the envelope nor the wobble moves it" /></label>
            <label class="sq-leviathan__f"><span>reso</span><input class="p-lvnreso2" type="range" min="0" max="1" step="0.01" value="0.1" title="its resonance, or how long the comb rings" /></label>
            <label class="sq-leviathan__f"><span>feedback</span><input class="p-lvnfb" type="range" min="0" max="1" step="0.01" value="0" title="the filters' output back into their input, saturated: thickens, then howls" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">wobble</span>
            <select class="p-lvnwave" title="the shape. steps plays the eight knobs, one a cycle"><option value="sine" selected>sine</option><option value="fall">fall</option><option value="rise">rise</option><option value="square">square</option><option value="steps">steps</option></select>
            <select class="p-lvnrate" title="a cycle, or a step, in note lengths. It starts with the note"><option value="1/1">1/1</option><option value="1/2">1/2</option><option value="1/4">1/4</option><option value="1/4t">1/4t</option><option value="1/8" selected>1/8</option><option value="1/8t">1/8t</option><option value="1/16">1/16</option><option value="1/16t">1/16t</option><option value="1/32">1/32</option></select>
            <label class="sq-leviathan__f"><span>&gt; cutoff</span><input class="p-lvnwcut" type="range" min="0" max="1" step="0.01" value="0.7" title="how far the wobble shuts the filter. It only closes: the cutoff slider is the open end" /></label>
            <label class="sq-leviathan__f"><span>&gt; pos</span><input class="p-lvnwpos" type="range" min="-1" max="1" step="0.01" value="0.2" title="how far the wobble moves the table position, either way" /></label>
            <label class="sq-leviathan__f"><span>1</span><input class="p-lvnst1" type="range" min="0" max="1" step="0.01" value="1" title="step 1: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>2</span><input class="p-lvnst2" type="range" min="0" max="1" step="0.01" value="0.3" title="step 2: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>3</span><input class="p-lvnst3" type="range" min="0" max="1" step="0.01" value="0.7" title="step 3: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>4</span><input class="p-lvnst4" type="range" min="0" max="1" step="0.01" value="0" title="step 4: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>5</span><input class="p-lvnst5" type="range" min="0" max="1" step="0.01" value="1" title="step 5: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>6</span><input class="p-lvnst6" type="range" min="0" max="1" step="0.01" value="0.5" title="step 6: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>7</span><input class="p-lvnst7" type="range" min="0" max="1" step="0.01" value="0.2" title="step 7: up is open, down is shut. For the steps shape" /></label>
            <label class="sq-leviathan__f"><span>8</span><input class="p-lvnst8" type="range" min="0" max="1" step="0.01" value="0.8" title="step 8: up is open, down is shut. For the steps shape" /></label>
          </div>
          <div class="sq-leviathan__row">
            <span class="sq-leviathan__lbl">amp</span>
            <label class="sq-leviathan__f"><span>attack</span><input class="p-lvnatk" type="range" min="0" max="1" step="0.01" value="0" title="1ms to 3s" /></label>
            <label class="sq-leviathan__f"><span>sustain</span><input class="p-lvnsus" type="range" min="0" max="1" step="0.01" value="0.8" title="where the decay lands" /></label>
            <label class="sq-leviathan__f"><span>release</span><input class="p-lvnrel" type="range" min="0" max="1" step="0.01" value="0.2" title="8ms to 5s" /></label>
            <label class="sq-leviathan__f"><span>velocity</span><input class="p-lvnvel" type="range" min="0" max="1" step="0.01" value="0.5" title="how much a soft step is quieter and darker" /></label>
            <label class="sq-leviathan__f"><span>drive</span><input class="p-lvndrive" type="range" min="0" max="1" step="0.01" value="0.2" title="a saturator on every voice together" /></label>
          </div>
        </div>`;

// The breath's panel: the wind instruments. The exciter, the body, the
// breath, the pitch and the section; the four sliders are the tone, the air,
// the vibrato and the release. The instrument dropdown ships empty and is
// filled at runtime from BREATH_TONE_NAMES; the ranges and defaults must match
// BREATH_NUM_CTLS in engineData.js (test/breath.test.js holds them to it).
// Classes are `p-brt*`.
const BREATH_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--breath" hidden>
          <div class="sq-breath__row">
            <span class="sq-breath__lbl">inst</span>
            <select class="sq-breath__tone" title="load an instrument: the exciter, every panel control and the four sliders"></select>
            <select class="p-brtkind" title="what makes the tube sound. reed: saxes, clarinets, oboes. lips: trumpets, trombones, horns, tubas. jet: flutes and pipes"><option value="reed" selected>reed</option><option value="lips">lips</option><option value="jet">jet</option></select>
            <select class="p-brtmode" title="poly plays chords. mono is a solo instrument: one voice, the last note wins. Either way a note tied into the next is slurred: no new attack, the pitch slides there"><option value="poly" selected>poly</option><option value="mono">mono</option></select>
          </div>
          <div class="sq-breath__row">
            <span class="sq-breath__lbl">body</span>
            <label class="sq-breath__f"><span>bore</span><input class="p-brtbore" type="range" min="0" max="1" step="0.01" value="1" title="the tube: a cylinder at the bottom (no even harmonics below 1.8kHz: a clarinet, a pan pipe), a cone at the top (all of them: a sax, an oboe, every brass)" /></label>
            <label class="sq-breath__f"><span>edge</span><input class="p-brtedge" type="range" min="0" max="1" step="0.01" value="0.5" title="how much of the tone is above the fundamental before the tone slider cuts in. Low is round, high is reedy and nasal: a double reed, a tight embouchure" /></label>
            <label class="sq-breath__f"><span>form 1</span><input class="p-brtf1" type="range" min="0" max="1" step="0.01" value="0.52" title="the body's lower peak, 150Hz to 2.5kHz. It does not move with the note, and where it sits is which instrument this is: 230Hz a tuba, 500Hz a trombone, 650Hz an alto sax, 1.2kHz a trumpet" /></label>
            <label class="sq-breath__f"><span>form 2</span><input class="p-brtf2" type="range" min="0" max="1" step="0.01" value="0.44" title="the body's upper peak, 500Hz to 6kHz: 1.5kHz on an alto sax, 2.7kHz on an oboe" /></label>
            <label class="sq-breath__f"><span>depth</span><input class="p-brtres" type="range" min="0" max="1" step="0.01" value="0.5" title="how far the two peaks stand out of the spectrum, up to 18dB. Zero is no body at all" /></label>
            <label class="sq-breath__f"><span>mute</span><input class="p-brtmute" type="range" min="0" max="1" step="0.01" value="0" title="a brass mute: the lows go, a nasal peak comes in near 1.9kHz, and the level drops" /></label>
          </div>
          <div class="sq-breath__row">
            <span class="sq-breath__lbl">breath</span>
            <label class="sq-breath__f"><span>attack</span><input class="p-brtatk" type="range" min="0" max="1" step="0.01" value="0.4" title="how long the breath takes to arrive, 4ms to 400ms. The tone opens as it does" /></label>
            <label class="sq-breath__f"><span>tongue</span><input class="p-brttongue" type="range" min="0" max="1" step="0.01" value="0.4" title="how hard the note is tongued: the pressure overshoots and a burst of air comes with it. Zero is a ha, the top is a ta. On a jet it is the chiff" /></label>
            <label class="sq-breath__f"><span>dynamics</span><input class="p-brtdyn" type="range" min="0" max="1" step="0.01" value="0.5" title="how much blowing harder brightens the tone. Velocity is the blowing pressure, and the pressure rises through the attack and falls through the release, so this is also how much each note opens and closes. Lips move furthest" /></label>
            <label class="sq-breath__f"><span>swell</span><input class="p-brtswell" type="range" min="0" max="1" step="0.01" value="0.5" title="what a held note does: the middle holds, below it the note falls away after the attack (a stab, an fp), above it the note grows" /></label>
            <label class="sq-breath__f"><span>growl</span><input class="p-brtgrowl" type="range" min="0" max="1" step="0.01" value="0" title="roughens the tone at around 80Hz and pushes it brighter: the growl a sax player sings into the horn" /></label>
            <label class="sq-breath__f"><span>flutter</span><input class="p-brtflutter" type="range" min="0" max="1" step="0.01" value="0" title="flutter tongue: the breath interrupted 24 times a second" /></label>
          </div>
          <div class="sq-breath__row">
            <span class="sq-breath__lbl">pitch</span>
            <label class="sq-breath__f"><span>vib rate</span><input class="p-brtvrate" type="range" min="0" max="1" step="0.01" value="0.45" title="vibrato speed, 3.5 to 8Hz. The depth is the vibrato slider" /></label>
            <label class="sq-breath__f"><span>vib delay</span><input class="p-brtvdelay" type="range" min="0" max="1" step="0.01" value="0.35" title="how long a note is held before the vibrato starts, up to 1.2s. Short notes get none" /></label>
            <label class="sq-breath__f"><span>scoop</span><input class="p-brtscoop" type="range" min="0" max="1" step="0.01" value="0.2" title="each note starts under its pitch and slides up into it, up to 2.5 semitones on a reed" /></label>
            <label class="sq-breath__f"><span>fall</span><input class="p-brtfall" type="range" min="0" max="1" step="0.01" value="0" title="the pitch drops off the end of every note as it is let go, up to an octave, and the release is stretched to fit it: a horn section fall" /></label>
            <label class="sq-breath__f"><span>drift</span><input class="p-brtdrift" type="range" min="0" max="1" step="0.01" value="0.3" title="how unsteady the player is: the tuning of each note, a slow wander in pitch, and the breath wavering" /></label>
          </div>
          <div class="sq-breath__row">
            <span class="sq-breath__lbl">section</span>
            <label class="sq-breath__f"><span>players</span><input class="p-brtplayers" type="range" min="1" max="4" step="1" value="1" title="how many players are on every note, 1 to 4, each with their own tuning, vibrato, entry and place in the stereo field" /></label>
            <label class="sq-breath__f"><span>detune</span><input class="p-brtdetune" type="range" min="0" max="1" step="0.01" value="0.3" title="how far apart the players are tuned, up to 20 cents" /></label>
            <label class="sq-breath__f"><span>spread</span><input class="p-brtspread" type="range" min="0" max="1" step="0.01" value="0.5" title="how wide the players sit across the stereo field" /></label>
          </div>
        </div>`;

// The oracle's panel: the poly analog's front plate minus the four sliders
// (detune / VCO 2 shape / drive / decay) and the mixer row. The patch
// dropdown ships empty and is filled at runtime from ORACLE_TONE_NAMES; the
// ranges and defaults must match ORACLE_NUM_CTLS in engineData.js
// (test/oracle.test.js holds them to it). Classes are `p-orc*`.
const ORACLE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--oracle" hidden>
          <div class="sq-oracle__row">
            <span class="sq-oracle__lbl">patch</span>
            <select class="sq-oracle__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
          </div>
          <div class="sq-oracle__row">
            <span class="sq-oracle__lbl">vco</span>
            <label class="sq-oracle__f"><span>shape 1</span><input class="p-orcshape1" type="range" min="0" max="1" step="0.01" value="0.5" title="VCO 1's shape: triangle at the bottom, saw in the middle, pulse at the top. VCO 2's is the shape slider" /></label>
            <label class="sq-oracle__f"><span>width 1</span><input class="p-orcpw1" type="range" min="0" max="1" step="0.01" value="0" title="VCO 1's pulse width, a square at the bottom to a narrow pulse at the top. Only heard once the shape is past the saw" /></label>
            <label class="sq-oracle__f"><span>width 2</span><input class="p-orcpw2" type="range" min="0" max="1" step="0.01" value="0" title="VCO 2's pulse width, a square at the bottom to a narrow pulse at the top" /></label>
            <label class="sq-oracle__f"><span>slop</span><input class="p-orcslop" type="range" min="0" max="1" step="0.01" value="0.2" title="how far each voice card's two VCOs sit from true, up to 12 cents each, plus a slow wander. Zero is six identical voices in perfect tune; a little is what makes a poly analog sound like one" /></label>
          </div>
          <div class="sq-oracle__row">
            <span class="sq-oracle__lbl">env</span>
            <label class="sq-oracle__f"><span>attack</span><input class="p-orcatk" type="range" min="0" max="1" step="0.01" value="0.17" title="how long a note takes to reach full, 1ms to 10s" /></label>
            <label class="sq-oracle__f"><span>sustain</span><input class="p-orcsus" type="range" min="0" max="1" step="0.01" value="0.7" title="the level a held note settles to after the decay" /></label>
            <label class="sq-oracle__f"><span>release</span><input class="p-orcrel" type="range" min="0" max="1" step="0.01" value="0.68" title="how long a note takes to go once the step ends, 10ms to 10s" /></label>
            <label class="sq-oracle__f"><span>chorus</span><input class="p-orcchorus" type="range" min="0" max="1" step="0.01" value="0.22" title="the stereo chorus on the way out: two taps under a slow sweep in antiphase. Zero is none" /></label>
          </div>
        </div>`;

// The filter inside each of an engine's voices (voiceFilter.js). Ranges and
// defaults must match VOICE_FILTERS in engineData.js (test/voiceFilter.test.js).
const VOICE_FILTER_FIELDS = (p: string) => [
  ["cut", "cutoff", 0, 1, "the filter inside each voice, 30Hz to 20kHz. All the way up with no resonance it is out of the circuit"],
  ["reso", "reso", 0, 0, "its resonance: a peak at the cutoff, whistling by itself near the top"],
  ["env", "env", -1, 0, "how far each note's own envelope moves the cutoff, up or down. Playing harder moves it further"],
  ["atk", "atk", 0, 0, "how long the filter takes to open on a note, 1ms to 4s"],
  ["dec", "dec", 0, 0.4, "how long it takes to fall to the sustain"],
  ["sus", "sus", 0, 0.5, "how open it stays while the note is held"],
  ["rel", "rel", 0, 0.4, "how long it takes to close once the note is let go"],
].map(([k, label, min, val, tip]) => `
          <div class="sq-field"><label>${label}</label><input class="p-${p}${k}" type="range" min="${min}" max="1" step="0.01" value="${val}" title="${tip}" /></div>`).join("");

const SNARL_MODE = `
          <div class="sq-field"><label>filter</label><select class="p-snfmode" title="what the filter keeps: everything under the cutoff, a band around it, or everything over it. Turn the cutoff down for the last two, or there is little left to hear"><option value="lp" selected>lp</option><option value="bp">bp</option><option value="hp">hp</option></select></div>`;
const SNARL_DRIVE = `
          <div class="sq-field"><label>drive</label><input class="p-snfdrive" type="range" min="0" max="1" step="0.01" value="0" title="pushes the voice into the filter: it gets rougher as the resonance goes up" /></div>`;

// The patch menu of the three engines with no emulator panel (snarl, drift,
// tines), and the filter of the ones that have one. The menu is filled at
// runtime from ANALOG_PATCHES (engineData.js), as the silverbox's and the
// contagion's are.
const PATCH_PANEL = (name: string, fields = "") => `
        <div class="sq-param-group sq-param-group--${name}" hidden>
          <div class="sq-field"><label>patch</label><select class="sq-${name}__tone" title="load a patch: every slider this instrument has"></select></div>${fields}
        </div>`;

// The trellis's panel: what chord a lone note becomes, how it is played, the
// bass and the envelope; the four sliders are voicing / tone / ensemble /
// decay. The patch dropdown is filled at runtime from TRELLIS_TONE_NAMES; the
// ranges, defaults and option values must match TRELLIS_NUM_CTLS /
// TRELLIS_SEL_CTLS in engineData.js (test/trellis.test.js holds them to it).
// Classes are `p-trl*`.
const TRELLIS_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--trellis" hidden>
          <div class="sq-trellis__row">
            <span class="sq-trellis__lbl">patch</span>
            <select class="sq-trellis__tone" title="load a patch: the four sliders and the whole panel"></select>
            <select class="p-trlengine" title="what sounds: two saws through a filter, an fm voice, a struck reed, wandering pulses, five detuned saws, drawbars, hard sync, a plucked string or a sung vowel. Tone means something different on each"><option value="analog" selected>analog</option><option value="fm">fm</option><option value="reed">reed</option><option value="pulse">pulse</option><option value="super">super</option><option value="organ">organ</option><option value="sync">sync</option><option value="pluck">pluck</option><option value="choir">choir</option></select>
          </div>
          <div class="sq-trellis__row">
            <span class="sq-trellis__lbl">chord</span>
            <select class="p-trlchord" title="what a single note becomes. In key builds the chord from the song's scale (C major when no scale is on). A step with a chord of its own keeps it"><option value="key" selected>in key</option><option value="major">major</option><option value="minor">minor</option><option value="sus">sus</option><option value="dim">dim</option><option value="off">off</option></select>
            <select class="p-trlext" title="notes added over the triad. In key, each is the one the scale holds"><option value="none" selected>triad</option><option value="6">+ 6</option><option value="7">+ 7</option><option value="maj7">+ maj7</option><option value="9">+ 9</option><option value="7+9">+ 7 9</option><option value="maj7+9">+ maj7 9</option><option value="6+9">+ 6 9</option></select>
          </div>
          <div class="sq-trellis__row">
            <span class="sq-trellis__lbl">play</span>
            <select class="p-trlplay" title="how the chord is played: at once, strummed, loosely, raked up like a harp, one note at a time, or struck again in a 3-3-2 rhythm. The arp and the stabs last as long as the step"><option value="block" selected>block</option><option value="strum">strum</option><option value="slop">slop</option><option value="harp">harp</option><option value="arp">arp</option><option value="stabs">stabs</option></select>
            <select class="p-trldir" title="the direction of a strum, a harp or an arp. Up + down turns a strum or a harp around every other chord"><option value="up" selected>up</option><option value="down">down</option><option value="updown">up + down</option><option value="random">random</option></select>
            <select class="p-trlrange" title="how many octaves a strum or an arp covers. A harp covers one more"><option value="1" selected>1 oct</option><option value="2">2 oct</option><option value="3">3 oct</option></select>
            <select class="p-trlrate" title="the time between notes of the arp, the stabs and the pulsing bass"><option value="1/4">1/4</option><option value="1/8">1/8</option><option value="1/8t">1/8 T</option><option value="1/16" selected>1/16</option><option value="1/16t">1/16 T</option><option value="1/32">1/32</option></select>
            <label class="sq-trellis__f"><span>time</span><input class="p-trltime" type="range" min="0" max="1" step="0.01" value="0.3" title="how far a strum, a harp or a loose chord is spread, always inside the length of the step" /></label>
          </div>
          <div class="sq-trellis__row">
            <span class="sq-trellis__lbl">bass</span>
            <select class="p-trlbmode" title="the root in the bottom octave: held under the chord, struck again every other beat of the rate, or on its own with no chord"><option value="off">off</option><option value="hold" selected>hold</option><option value="pulse">pulse</option><option value="only">bass only</option></select>
            <label class="sq-trellis__f"><span>bass</span><input class="p-trlbass" type="range" min="0" max="1" step="0.01" value="0.5" title="the level of the bass" /></label>
            <label class="sq-trellis__f"><span>width</span><input class="p-trlwidth" type="range" min="0" max="1" step="0.01" value="0.5" title="how far the notes of the chord are spread across the stereo field. The bass stays in the middle" /></label>
          </div>
          <div class="sq-trellis__row">
            <span class="sq-trellis__lbl">env</span>
            <label class="sq-trellis__f"><span>attack</span><input class="p-trlatk" type="range" min="0" max="1" step="0.01" value="0.1" title="how long a note takes to reach full, 1ms to 4s" /></label>
            <label class="sq-trellis__f"><span>sustain</span><input class="p-trlsus" type="range" min="0" max="1" step="0.01" value="0.6" title="the level a held note settles to after the decay" /></label>
            <label class="sq-trellis__f"><span>release</span><input class="p-trlrel" type="range" min="0" max="1" step="0.01" value="0.5" title="how long a note takes to go once the step ends, 10ms to 8s" /></label>
          </div>
        </div>`;

// The aurora's panel: the pad synth. The four sliders are the wave, the
// brightness, the swell and the release; the osc-mix row is the mixer. The
// patch dropdown ships empty and is filled at runtime from AURORA_TONE_NAMES;
// the ranges, defaults and option values must match AURORA_NUM_CTLS /
// AURORA_SEL_CTLS in engineData.js (test/aurora.test.js holds them to it).
// Classes are `p-aur*`.
const AURORA_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--aurora" hidden>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">patch</span>
            <select class="sq-aurora__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
            <select class="p-aurshape" title="the shape of a swell, drawn to the length of the note. Hold: rises and stays. Hairpin: peaks in the middle and is gone by the end. Reverse: grows until the step ends, then stops. Breathe: swells and falls for as long as it is held"><option value="hold" selected>hold</option><option value="hairpin">hairpin</option><option value="reverse">reverse</option><option value="breathe">breathe</option></select>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">layer a</span>
            <select class="p-aursrca" title="layer A&#39;s waves; the wave slider moves through them. Analog: triangle, saw, square, pulse. Strings: a bowed saw under sliding notches. Vocal: oo to ee. Glass: a few partials spreading apart. Sweep: a resonance climbing the harmonics. Brass: a horn played harder. Organ: more drawbars. Reed: clarinet to oboe to squeezebox. Tine: electric piano, more chime. Digital: rough early wavetables. Bell: a bell&#39;s own partials, in between the harmonics. Sync: a saw torn by hard sync. Fm: sine on sine, glassy to harsh. Fold: a sine folded in on itself. Chip: a console&#39;s triangle and pulses. Flute: ocarina to bamboo. Mallet: marimba to untuned bars. Throat: a buzz with one harmonic whistling"><option value="analog" selected>analog</option><option value="strings">strings</option><option value="vocal">vocal</option><option value="glass">glass</option><option value="sweep">sweep</option><option value="brass">brass</option><option value="organ">organ</option><option value="reed">reed</option><option value="tine">tine</option><option value="digital">digital</option><option value="bell">bell</option><option value="sync">sync</option><option value="fm">fm</option><option value="fold">fold</option><option value="chip">chip</option><option value="flute">flute</option><option value="mallet">mallet</option><option value="throat">throat</option></select>
            <label class="sq-aurora__f"><span>swarm</span><input class="p-aurswarm" type="range" min="0" max="1" step="0.01" value="0.45" title="how many and how far apart the oscillators are: one voice at zero, a wide detuned crowd of seven at the top, up to 45 cents" /></label>
            <label class="sq-aurora__f"><span>drift</span><input class="p-aurdrift" type="range" min="0" max="1" step="0.01" value="0.35" title="how unsteady the tuning is: each oscillator a few cents off, wandering" /></label>
            <label class="sq-aurora__f"><span>width</span><input class="p-aurwidth" type="range" min="0" max="1" step="0.01" value="0.75" title="how far the oscillators and the notes of a chord spread across the stereo field" /></label>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">layer b</span>
            <select class="p-aursrcb" title="layer B&#39;s waves, on the same wave slider. Analog: triangle, saw, square, pulse. Strings: a bowed saw under sliding notches. Vocal: oo to ee. Glass: a few partials spreading apart. Sweep: a resonance climbing the harmonics. Brass: a horn played harder. Organ: more drawbars. Reed: clarinet to oboe to squeezebox. Tine: electric piano, more chime. Digital: rough early wavetables. Bell: a bell&#39;s own partials, in between the harmonics. Sync: a saw torn by hard sync. Fm: sine on sine, glassy to harsh. Fold: a sine folded in on itself. Chip: a console&#39;s triangle and pulses. Flute: ocarina to bamboo. Mallet: marimba to untuned bars. Throat: a buzz with one harmonic whistling"><option value="analog">analog</option><option value="strings">strings</option><option value="vocal">vocal</option><option value="glass" selected>glass</option><option value="sweep">sweep</option><option value="brass">brass</option><option value="organ">organ</option><option value="reed">reed</option><option value="tine">tine</option><option value="digital">digital</option><option value="bell">bell</option><option value="sync">sync</option><option value="fm">fm</option><option value="fold">fold</option><option value="chip">chip</option><option value="flute">flute</option><option value="mallet">mallet</option><option value="throat">throat</option></select>
            <select class="p-aurbint" title="where layer B plays against layer A: an octave under, unison, a fifth, an octave or two up"><option value="under">under</option><option value="unison">unison</option><option value="fifth">fifth</option><option value="octave" selected>octave</option><option value="two octaves">two octaves</option></select>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">filter</span>
            <select class="p-aurfilt" title="the filter each voice goes through. lp24 is warm and closed, lp12 more open, band is thin and vocal"><option value="lp24" selected>lp24</option><option value="lp12">lp12</option><option value="band">band</option></select>
            <label class="sq-aurora__f"><span>res</span><input class="p-aurres" type="range" min="0" max="1" step="0.01" value="0.15" title="resonance: the filter rings where it is, and is heard moving. It never whistles on its own" /></label>
            <label class="sq-aurora__f"><span>air ring</span><input class="p-aurairq" type="range" min="0" max="1" step="0.01" value="0.45" title="how tightly the air is tuned to the note: breath at the bottom, bowed glass at the top. Its level is the air slider" /></label>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">swell</span>
            <label class="sq-aurora__f"><span>attack</span><input class="p-auratk" type="range" min="0" max="1" step="0.01" value="0.55" title="how long a note takes to arrive, 5ms to 10s. Longer than the note, it is fitted to the note" /></label>
            <label class="sq-aurora__f"><span>bloom</span><input class="p-aurbloom" type="range" min="0" max="1" step="0.01" value="0.5" title="how long the filter and the wave take to open, 0.1 to 16s, by as much as the swell slider says. Fitted to the note as the attack is. On the breathe shape, half a breath" /></label>
            <label class="sq-aurora__f"><span>sustain</span><input class="p-aursus" type="range" min="0" max="1" step="0.01" value="0.85" title="the level a held note settles to after it has arrived" /></label>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">motion</span>
            <label class="sq-aurora__f"><span>motion</span><input class="p-aurmotion" type="range" min="0" max="1" step="0.01" value="0.4" title="how much each note wanders by itself, in its wave, its filter and its place. Every note goes its own way, so a chord shimmers" /></label>
            <label class="sq-aurora__f"><span>rate</span><input class="p-aurrate" type="range" min="0" max="1" step="0.01" value="0.35" title="how fast it wanders, from 20 seconds to a fifth of a second" /></label>
          </div>
          <div class="sq-aurora__row">
            <span class="sq-aurora__lbl">space</span>
            <label class="sq-aurora__f"><span>ensemble</span><input class="p-aurens" type="range" min="0" max="1" step="0.01" value="0.4" title="the string machine&#39;s chorus: three moving taps a side" /></label>
            <label class="sq-aurora__f"><span>space</span><input class="p-aurspace" type="range" min="0" max="1" step="0.01" value="0.4" title="the hall the synth carries with it. Turn it down when the track&#39;s own reverb is on" /></label>
            <label class="sq-aurora__f"><span>tail</span><input class="p-aurtail" type="range" min="0" max="1" step="0.01" value="0.5" title="how long the hall rings, 0.6 to 19s" /></label>
            <label class="sq-aurora__f"><span>shimmer</span><input class="p-aurshim" type="range" min="0" max="1" step="0.01" value="0" title="feeds the tail back an octave up, again and again: a halo above the chord" /></label>
          </div>
        </div>`;

// The hellsine's panel: the chain after the four sliders (drive / tone /
// fold / decay) and the mixer row. The patch dropdown ships empty and is
// filled at runtime from HELLSINE_TONE_NAMES; the ranges, defaults and
// option values must match HELLSINE_NUM_CTLS / HELLSINE_SEL_CTLS in
// engineData.js (test/hellsine.test.js holds them to it). Classes are `p-hsn*`.
const HELLSINE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--hellsine" hidden>
          <div class="sq-hellsine__row">
            <span class="sq-hellsine__lbl">patch</span>
            <select class="sq-hellsine__tone" title="load a patch: the mixer, the four sliders and the whole chain"></select>
            <select class="p-hsnmode" title="poly: six voices into one drive, so a chord intermodulates. Mono: one voice, last note wins, a note arriving while another is held slides there (the track's glide) without a new envelope or dive">
              <option value="poly" selected>poly</option><option value="mono">mono</option>
            </select>
            <select class="p-hsnstage" title="the drive stage. Fuzz: two asymmetric fuzzes stacked, thick and compressed. Clip: a hard clipper, a square almost at once. Rectify: an octave fuzz, the wave folded about zero so the note doubles an octave up">
              <option value="fuzz" selected>fuzz</option><option value="clip">clip</option><option value="rectify">rectify</option>
            </select>
          </div>
          <div class="sq-hellsine__row">
            <span class="sq-hellsine__lbl">chain</span>
            <label class="sq-hellsine__f"><span>crush</span><input class="p-hsncrush" type="range" min="0" max="1" step="0.01" value="0" title="after the drive: the sample rate down to a 64th and the bits from 16 to 4, together. Zero is out of the circuit" /></label>
            <label class="sq-hellsine__f"><span>chaos</span><input class="p-hsnchaos" type="range" min="0" max="1" step="0.01" value="0" title="feedback around the drive: what came out, bandpassed, back in front. Past about half it screams. It only runs while a note is coming in, so it never howls on by itself" /></label>
            <label class="sq-hellsine__f"><span>bias</span><input class="p-hsnbias" type="range" min="0" max="1" step="0.01" value="0.2" title="pushes the drive off centre: even harmonics at a little, a starved, sputtering fuzz at a lot" /></label>
            <label class="sq-hellsine__f"><span>gate</span><input class="p-hsngate" type="range" min="0" max="1" step="0.01" value="0" title="a noise gate after everything: the higher, the sooner a fading note is cut to silence. Up, short steps are chugs with dead air between them. Zero is off" /></label>
            <label class="sq-hellsine__f"><span>width</span><input class="p-hsnwidth" type="range" min="0" max="1" step="0.01" value="0.3" title="spreads the output across the stereo field with three short allpasses. Mono-safe: summed, it is the same sound" /></label>
          </div>
          <div class="sq-hellsine__row">
            <span class="sq-hellsine__lbl">pitch</span>
            <label class="sq-hellsine__f"><span>dive</span><input class="p-hsndive" type="range" min="0" max="1" step="0.01" value="0" title="each new note starts up to two octaves above and falls into place. Zero is none" /></label>
            <label class="sq-hellsine__f"><span>dive time</span><input class="p-hsndivet" type="range" min="0" max="1" step="0.01" value="0.3" title="how long the dive takes to land, 5ms (a click) to a second (a bomb)" /></label>
          </div>
          <div class="sq-hellsine__row">
            <span class="sq-hellsine__lbl">env</span>
            <label class="sq-hellsine__f"><span>attack</span><input class="p-hsnatk" type="range" min="0" max="1" step="0.01" value="0.05" title="how long a note takes to reach full, 1ms to 1s" /></label>
            <label class="sq-hellsine__f"><span>sustain</span><input class="p-hsnsus" type="range" min="0" max="1" step="0.01" value="0.8" title="the level a held note settles to after the decay" /></label>
            <label class="sq-hellsine__f"><span>release</span><input class="p-hsnrel" type="range" min="0" max="1" step="0.01" value="0.3" title="how long a note takes to go once the step ends, 5ms to 2s. With the drive up a tail stays loud a long way down: the gate cuts it" /></label>
          </div>
        </div>`;

// The cartridge's panel: everything past the four sliders (shape / tone /
// vibrato / decay) and the mixer row. The patch dropdown ships empty and is
// filled at runtime from CARTRIDGE_TONE_NAMES; the ranges, defaults and option
// values must match CARTRIDGE_NUM_CTLS / CARTRIDGE_SEL_CTLS in engineData.js
// (test/cartridge.test.js holds them to it). Classes are `p-crt*`.
const CARTRIDGE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--cartridge" hidden>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">patch</span>
            <select class="sq-cartridge__tone" title="load a patch: the mixer, the four sliders and the whole chip"></select>
            <select class="p-crtmode" title="poly: eight voices, a whole chip each. Mono: one voice, last note wins, a note arriving while another is held slides there (the track's glide)">
              <option value="poly" selected>poly</option>
              <option value="mono">mono</option>
            </select>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">pulse 2</span>
            <select class="p-crtint2" title="where pulse 2 sits against pulse 1">
              <option value="sub">octave down</option>
              <option value="unison" selected>unison</option>
              <option value="fifth">fifth up</option>
              <option value="octave">octave up</option>
            </select>
            <label class="sq-cartridge__f"><span>width</span><input class="p-crtduty2" type="range" min="0" max="1" step="0.01" value="1" title="pulse 2's width, in the same eight steps as shape: thin to a full square" /></label>
            <label class="sq-cartridge__f"><span>detune</span><input class="p-crtdet" type="range" min="0" max="1" step="0.01" value="0.12" title="pulse 2 tuned sharp, up to half a semitone: the two beat against each other" /></label>
            <label class="sq-cartridge__f"><span>walk</span><input class="p-crtpwm" type="range" min="0" max="1" step="0.01" value="0" title="walks both widths through the eight steps, 2 to 60 steps a second. Zero holds them still" /></label>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">wave</span>
            <select class="p-crtwave" title="the wave channel: 32 steps of 4 bits">
              <option value="triangle" selected>triangle</option>
              <option value="saw">saw</option>
              <option value="sine">sine</option>
              <option value="organ">organ</option>
              <option value="bell">bell</option>
              <option value="growl">growl</option>
            </select>
            <select class="p-crtoct3" title="the wave channel's octave against the note">
              <option value="sub" selected>octave down</option>
              <option value="unison">unison</option>
              <option value="octave">octave up</option>
            </select>
            <select class="p-crtnoise" title="the noise channel's loop. Long is hiss, its colour following the note. Short repeats fast enough to be a metallic tone at the note">
              <option value="long" selected>noise: long</option>
              <option value="short">noise: short</option>
            </select>
            <label class="sq-cartridge__f"><span>noise len</span><input class="p-crtnlen" type="range" min="0" max="1" step="0.01" value="0.15" title="how long the noise lasts, from a 10ms tick on the front of the note to as long as the note" /></label>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">arp</span>
            <select class="p-crtarp" title="chord: one voice races through every note the step holds. The others build it from a single note">
              <option value="off" selected>off</option>
              <option value="chord">chord (held notes)</option>
              <option value="octave">octave</option>
              <option value="fifth">fifth</option>
              <option value="major">major</option>
              <option value="minor">minor</option>
              <option value="sus4">sus4</option>
              <option value="dim">dim</option>
              <option value="maj7">maj7</option>
              <option value="min7">min7</option>
            </select>
            <label class="sq-cartridge__f"><span>speed</span><input class="p-crtarpr" type="range" min="0" max="1" step="0.01" value="0.8" title="how fast the arp moves: ten frames a note to one, at 60 frames a second" /></label>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">pitch</span>
            <label class="sq-cartridge__f"><span>sweep</span><input class="p-crtsweep" type="range" min="-1" max="1" step="0.01" value="0" title="each note starts up to four octaves above (right) or below (left) and runs to its pitch. A low note falling is a kick, a high one a laser, one rising a jump" /></label>
            <label class="sq-cartridge__f"><span>time</span><input class="p-crtswt" type="range" min="0" max="1" step="0.01" value="0.4" title="how long the sweep takes to land, 10ms to a second" /></label>
            <label class="sq-cartridge__f"><span>vib rate</span><input class="p-crtvibr" type="range" min="0" max="1" step="0.01" value="0.4" title="how fast the vibrato goes, 3 to 12 times a second" /></label>
            <label class="sq-cartridge__f"><span>vib wait</span><input class="p-crtvibw" type="range" min="0" max="1" step="0.01" value="0.3" title="how long a note is held before the vibrato comes in, up to a second" /></label>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">out</span>
            <label class="sq-cartridge__f"><span>echo</span><input class="p-crtecho" type="range" min="0" max="1" step="0.01" value="0" title="quieter repeats of the note, swapping sides: what a spare channel was used for. Zero is off" /></label>
            <label class="sq-cartridge__f"><span>time</span><input class="p-crtechot" type="range" min="0" max="1" step="0.01" value="0.4" title="the time between repeats, 40ms to half a second" /></label>
            <label class="sq-cartridge__f"><span>stereo</span><input class="p-crtwidth" type="range" min="0" max="1" step="0.01" value="0.3" title="pulse 1 leans left as far as pulse 2 leans right. Mono-safe, and it needs both pulses up" /></label>
          </div>
          <div class="sq-cartridge__row">
            <span class="sq-cartridge__lbl">env</span>
            <label class="sq-cartridge__f"><span>attack</span><input class="p-crtatk" type="range" min="0" max="1" step="0.01" value="0" title="how long a note takes to reach full, half a millisecond to a second" /></label>
            <label class="sq-cartridge__f"><span>sustain</span><input class="p-crtsus" type="range" min="0" max="1" step="0.01" value="0.7" title="the level a held note settles to after the decay" /></label>
            <label class="sq-cartridge__f"><span>release</span><input class="p-crtrel" type="range" min="0" max="1" step="0.01" value="0.2" title="how long a note takes to go once the step ends, 10ms to 2s" /></label>
          </div>
        </div>`;

// The creature's panel: everything past the four sliders (count / flock /
// chatter / length) and the mixer row. The patch dropdown ships empty and is
// filled at runtime from CREATURE_TONE_NAMES; the ranges, defaults and option
// values must match CREATURE_NUM_CTLS / CREATURE_SEL_CTLS in engineData.js
// (test/creature.test.js holds them to it). Classes are `p-cre*`.
const CREATURE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--creature" hidden>
          <div class="sq-creature__row">
            <span class="sq-creature__lbl">patch</span>
            <select class="sq-creature__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
            <select class="p-cremode" title="poly: a flock for every note, six at most. One flock: a note arriving while another is held sends the same flock flying there">
              <option value="poly" selected>a flock a note</option>
              <option value="mono">one flock</option>
            </select>
            <select class="p-creperch" title="where they settle once they have gathered">
              <option value="unison" selected>on the note</option>
              <option value="octaves">on its octaves</option>
              <option value="fifths">on fifths and octaves</option>
              <option value="harmonics">up its harmonics</option>
            </select>
          </div>
          <div class="sq-creature__row">
            <span class="sq-creature__lbl">flight</span>
            <label class="sq-creature__f"><span>gather</span><input class="p-cregather" type="range" min="0" max="1" step="0.01" value="0.2" title="how long they take to reach the note. Up high they start scattered and come in, and in one flock they fly slowly between notes" /></label>
            <label class="sq-creature__f"><span>wander</span><input class="p-crewander" type="range" min="0" max="1" step="0.01" value="0.3" title="how far each one drifts around its place" /></label>
            <label class="sq-creature__f"><span>panic</span><input class="p-crepanic" type="range" min="0" max="1" step="0.01" value="0" title="how often something startles them: thrown apart, then back together. Zero is never" /></label>
          </div>
          <div class="sq-creature__row">
            <span class="sq-creature__lbl">calls</span>
            <select class="p-cretime" title="whose time they call in: their own (the chatter slider), or the song. Turn sync up to put them on it">
              <option value="free" selected>free</option>
              <option value="1/4">1/4</option>
              <option value="1/8">1/8</option>
              <option value="1/16">1/16</option>
              <option value="1/24">1/16 triplet</option>
              <option value="1/32">1/32</option>
            </select>
            <label class="sq-creature__f"><span>sync</span><input class="p-cresync" type="range" min="0" max="1" step="0.01" value="0" title="how hard they listen to each other, as fireflies do: from every one for itself to all at once" /></label>
            <label class="sq-creature__f"><span>arrive</span><input class="p-crearrive" type="range" min="0" max="1" step="0.01" value="0.2" title="how spread out their first calls are: all on the step, to two seconds of them trickling in" /></label>
          </div>
          <div class="sq-creature__row">
            <span class="sq-creature__lbl">sound</span>
            <label class="sq-creature__f"><span>slide</span><input class="p-crechirp" type="range" min="-1" max="1" step="0.01" value="0.35" title="how far a chirp slides onto its note, from above (right) or below (left), up to two octaves" /></label>
            <label class="sq-creature__f"><span>soft</span><input class="p-cresoft" type="range" min="0" max="1" step="0.01" value="0.1" title="how slowly each call swells: a tap to a breath" /></label>
            <label class="sq-creature__f"><span>depth</span><input class="p-credepth" type="range" min="0" max="1" step="0.01" value="0.5" title="how far off the furthest ones are: all as near as each other, to some you can barely hear" /></label>
            <label class="sq-creature__f"><span>tone</span><input class="p-cretone" type="range" min="0" max="1" step="0.01" value="0.8" title="a lowpass on the whole flock" /></label>
          </div>
          <div class="sq-creature__row">
            <span class="sq-creature__lbl">out</span>
            <label class="sq-creature__f"><span>width</span><input class="p-crewidth" type="range" min="0" max="1" step="0.01" value="0.8" title="how far to the sides they spread. Mono-safe" /></label>
            <label class="sq-creature__f"><span>release</span><input class="p-crerel" type="range" min="0" max="1" step="0.01" value="0.35" title="how long the flock takes to go once the step ends, 10ms to 4s" /></label>
            <select class="p-creexit" title="how they leave: fading where they are, or flying apart">
              <option value="fade" selected>fade out</option>
              <option value="scatter">fly apart</option>
            </select>
          </div>
        </div>`;

// The gloss's panel: everything past the four sliders (swarm / bright /
// squash / decay) and the mixer row. The patch dropdown ships empty and is
// filled at runtime from GLOSS_TONE_NAMES; the ranges, defaults and option
// values must match GLOSS_NUM_CTLS / GLOSS_SEL_CTLS in engineData.js
// (test/gloss.test.js holds them to it). Classes are `p-gls*`.
const GLOSS_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--gloss" hidden>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">patch</span>
            <select class="sq-gloss__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
            <select class="p-glsmode" title="poly: eight voices. Mono: one voice, last note wins, a note arriving while another is held slides there (the track's glide)">
              <option value="poly" selected>poly</option>
              <option value="mono">mono</option>
            </select>
            <select class="p-glsstack" title="where the top two of the five saws sit: with the rest, or an octave or a fifth over them">
              <option value="unison" selected>saws: unison</option>
              <option value="octave">saws: + octave</option>
              <option value="fifth">saws: + fifth</option>
            </select>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">plastic</span>
            <label class="sq-gloss__f"><span>ratio</span><input class="p-glsratio" type="range" min="0" max="1" step="0.01" value="0.3" title="what the plastic is made of. Whole ratios are rubber and bells, the odd ones between them are metal" /></label>
            <label class="sq-gloss__f"><span>bend</span><input class="p-glsindex" type="range" min="0" max="1" step="0.01" value="0.4" title="how hard one sine bends the other: a clean tone to a snarl" /></label>
            <label class="sq-gloss__f"><span>snap</span><input class="p-glssnap" type="range" min="0" max="1" step="0.01" value="0.6" title="how fast the bend lets go: slow is a long wet growl, fast is a pop" /></label>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">pitch</span>
            <label class="sq-gloss__f"><span>slide in</span><input class="p-glsbend" type="range" min="-1" max="1" step="0.01" value="0" title="each note starts up to two octaves above (right) or below (left) and runs into place. From below is a bubble, from above a squeak" /></label>
            <label class="sq-gloss__f"><span>time</span><input class="p-glsbendt" type="range" min="0" max="1" step="0.01" value="0.4" title="how long the slide takes to land, 10ms to 0.6s" /></label>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">stutter</span>
            <select class="p-glsstut" title="chops a held note into repeats in time with the song, each a fresh hit. A step shorter than one repeat plays once">
              <option value="off" selected>off</option>
              <option value="1/8">1/8</option>
              <option value="1/16">1/16</option>
              <option value="1/24">1/16 triplet</option>
              <option value="1/32">1/32</option>
              <option value="1/48">1/32 triplet</option>
              <option value="1/64">1/64</option>
            </select>
            <label class="sq-gloss__f"><span>climb</span><input class="p-glsclimb" type="range" min="-1" max="1" step="0.01" value="0" title="each repeat moves on by up to four semitones, up or down, starting over after two octaves" /></label>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">voice</span>
            <label class="sq-gloss__f"><span>talk</span><input class="p-glstalk" type="range" min="0" max="1" step="0.01" value="0" title="how much of a mouth the sound goes through. Zero is none" /></label>
            <label class="sq-gloss__f"><span>vowel</span><input class="p-glsvowel" type="range" min="0" max="1" step="0.01" value="0" title="the vowel: ah, eh, ee, oh, oo. A lane on it says something" /></label>
            <label class="sq-gloss__f"><span>reso</span><input class="p-glsreso" type="range" min="0" max="1" step="0.01" value="0.2" title="the lowpass's resonance" /></label>
            <label class="sq-gloss__f"><span>filter env</span><input class="p-glsfenv" type="range" min="0" max="1" step="0.01" value="0.3" title="how far each note opens the lowpass before it falls back, up to five octaves" /></label>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">finish</span>
            <label class="sq-gloss__f"><span>crush</span><input class="p-glscrush" type="range" min="0" max="1" step="0.01" value="0" title="the sample rate and the bits down together. Zero is out of the circuit" /></label>
            <label class="sq-gloss__f"><span>sparkle</span><input class="p-glsspark" type="range" min="0" max="1" step="0.01" value="0.3" title="new harmonics over 5kHz, made from the ones already there" /></label>
            <label class="sq-gloss__f"><span>width</span><input class="p-glswidth" type="range" min="0" max="1" step="0.01" value="0.6" title="how far apart the saws sit. Mono-safe" /></label>
          </div>
          <div class="sq-gloss__row">
            <span class="sq-gloss__lbl">env</span>
            <label class="sq-gloss__f"><span>attack</span><input class="p-glsatk" type="range" min="0" max="1" step="0.01" value="0" title="how long a note takes to reach full, 1ms to a second" /></label>
            <label class="sq-gloss__f"><span>sustain</span><input class="p-glssus" type="range" min="0" max="1" step="0.01" value="0.7" title="the level a held note settles to after the decay" /></label>
            <label class="sq-gloss__f"><span>release</span><input class="p-glsrel" type="range" min="0" max="1" step="0.01" value="0.25" title="how long a note takes to go once the step ends, 10ms to 3s" /></label>
          </div>
        </div>`;

// The manifold's panel: everything past the four sliders (scan / cutoff /
// mutate / decay) and the mixer row. The patch dropdown ships empty and is
// filled at runtime from MANIFOLD_TONE_NAMES; the ranges, defaults and option
// values must match MANIFOLD_NUM_CTLS / MANIFOLD_SEL_CTLS in engineData.js
// (test/manifold.test.js holds them to it). Classes are `p-mfd*`.
const MANIFOLD_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--manifold" hidden>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">patch</span>
            <select class="sq-manifold__tone" title="load a patch: the mixer, the four sliders and the whole panel"></select>
            <select class="p-mfdmode" title="poly: eight voices. Mono: one voice, last note wins, a note arriving while another is held slides there (the track's glide) without new envelopes"><option value="poly" selected>poly</option><option value="mono">mono</option></select>
            <label class="sq-manifold__f"><span>width</span><input class="p-mfdwidth" type="range" min="0" max="1" step="0.01" value="0.4" title="spreads the voices of a chord across the stereo field. A single line stays in the middle" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">osc 1</span>
            <select class="p-mfdbank1" title="oscillator 1's bank. Eight waves, scanned through by its scan knob (the first of the four sliders). Analog, drawbar, glass, vowel, shard (jagged), sweep (a climbing resonance), brass, reed, strings, tine (electric piano), chip (a sine in 32 steps down to 3)"><option value="analog" selected>analog</option><option value="drawbar">drawbar</option><option value="glass">glass</option><option value="vowel">vowel</option><option value="shard">shard</option><option value="sweep">sweep</option><option value="brass">brass</option><option value="reed">reed</option><option value="strings">strings</option><option value="tine">tine</option><option value="chip">chip</option></select>
            <select class="p-mfdtype1" title="mutator 1, on oscillator 1. Off, or: fm (a sine at the note, 2x, or a bell ratio), fm osc 3, stack (five detuned copies), phase (a hollow comb), sync, width, squeeze, mirror"><option value="off">off</option><option value="fm">fm</option><option value="fm2">fm 2x</option><option value="bell">fm bell</option><option value="cross">fm osc 3</option><option value="stack" selected>stack</option><option value="phase">phase</option><option value="sync">sync</option><option value="width">width</option><option value="squeeze">squeeze</option><option value="mirror">mirror</option></select>
            <label class="sq-manifold__f"><span>mut 1</span><input class="p-mfdmut1" type="range" min="0" max="1" step="0.01" value="0.3" title="how far mutator 1 goes. The mutate slider scales all four" /></label>
            <select class="p-mfdtype2" title="mutator 2, on oscillator 1 after mutator 1. Off, or: fm (a sine at the note, 2x, or a bell ratio), fm osc 3, stack (five detuned copies), phase (a hollow comb), sync, width, squeeze, mirror"><option value="off" selected>off</option><option value="fm">fm</option><option value="fm2">fm 2x</option><option value="bell">fm bell</option><option value="cross">fm osc 3</option><option value="stack">stack</option><option value="phase">phase</option><option value="sync">sync</option><option value="width">width</option><option value="squeeze">squeeze</option><option value="mirror">mirror</option></select>
            <label class="sq-manifold__f"><span>mut 2</span><input class="p-mfdmut2" type="range" min="0" max="1" step="0.01" value="0" title="how far mutator 2 goes" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">osc 2</span>
            <select class="p-mfdbank2" title="oscillator 2's bank. Eight waves, scanned through by its scan knob. Analog, drawbar, glass, vowel, shard (jagged), sweep (a climbing resonance), brass, reed, strings, tine (electric piano), chip (a sine in 32 steps down to 3)"><option value="analog">analog</option><option value="drawbar">drawbar</option><option value="glass" selected>glass</option><option value="vowel">vowel</option><option value="shard">shard</option><option value="sweep">sweep</option><option value="brass">brass</option><option value="reed">reed</option><option value="strings">strings</option><option value="tine">tine</option><option value="chip">chip</option></select>
            <label class="sq-manifold__f"><span>scan</span><input class="p-mfdscan2" type="range" min="0" max="1" step="0.01" value="0.3" title="where oscillator 2 sits in its bank's eight waves" /></label>
            <label class="sq-manifold__f"><span>tune</span><input class="p-mfdtune2" type="range" min="-24" max="24" step="1" value="0" title="oscillator 2's pitch against the note, in semitones" /></label>
            <label class="sq-manifold__f"><span>fine</span><input class="p-mfdfine2" type="range" min="-50" max="50" step="1" value="6" title="oscillator 2's fine tune, in cents. A few either way beats against oscillator 1" /></label>
            <select class="p-mfdtype3" title="mutator 3, on oscillator 2. Off, or: fm (a sine at the note, 2x, or a bell ratio), fm osc 3, stack (five detuned copies), phase (a hollow comb), sync, width, squeeze, mirror"><option value="off">off</option><option value="fm" selected>fm</option><option value="fm2">fm 2x</option><option value="bell">fm bell</option><option value="cross">fm osc 3</option><option value="stack">stack</option><option value="phase">phase</option><option value="sync">sync</option><option value="width">width</option><option value="squeeze">squeeze</option><option value="mirror">mirror</option></select>
            <label class="sq-manifold__f"><span>mut 3</span><input class="p-mfdmut3" type="range" min="0" max="1" step="0.01" value="0.25" title="how far mutator 3 goes" /></label>
            <select class="p-mfdtype4" title="mutator 4, on oscillator 2 after mutator 3. Off, or: fm (a sine at the note, 2x, or a bell ratio), fm osc 3, stack (five detuned copies), phase (a hollow comb), sync, width, squeeze, mirror"><option value="off" selected>off</option><option value="fm">fm</option><option value="fm2">fm 2x</option><option value="bell">fm bell</option><option value="cross">fm osc 3</option><option value="stack">stack</option><option value="phase">phase</option><option value="sync">sync</option><option value="width">width</option><option value="squeeze">squeeze</option><option value="mirror">mirror</option></select>
            <label class="sq-manifold__f"><span>mut 4</span><input class="p-mfdmut4" type="range" min="0" max="1" step="0.01" value="0" title="how far mutator 4 goes" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">osc 3</span>
            <select class="p-mfdwave3" title="oscillator 3's one wave. It is also what the fm osc 3 mutator bends with"><option value="sine" selected>sine</option><option value="tri">triangle</option><option value="saw">saw</option><option value="square">square</option></select>
            <label class="sq-manifold__f"><span>tune</span><input class="p-mfdtune3" type="range" min="-24" max="24" step="1" value="-12" title="oscillator 3's pitch against the note, in semitones. An octave down unless you move it" /></label>
            <label class="sq-manifold__f"><span>ring</span><input class="p-mfdring" type="range" min="0" max="1" step="0.01" value="0" title="oscillator 1 times oscillator 2, into the mix: clangs when they are tuned apart" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">filter 1</span>
            <select class="p-mfdftype" title="filter 1. A four-pole ladder as a lowpass (24 or 12dB), a band or a highpass, or vowel: three formants that the cutoff moves from u through o, a and e to i"><option value="lp24" selected>low 24</option><option value="lp12">low 12</option><option value="bp">band</option><option value="hp">high</option><option value="vowel">vowel</option></select>
            <label class="sq-manifold__f"><span>drive</span><input class="p-mfddrive" type="range" min="0" max="1" step="0.01" value="0.15" title="how hard the mixer is pushed into filter 1" /></label>
            <label class="sq-manifold__f"><span>reso</span><input class="p-mfdreso" type="range" min="0" max="1" step="0.01" value="0.2" title="filter 1's resonance. Near the top it whistles on its own" /></label>
            <label class="sq-manifold__f"><span>env</span><input class="p-mfdfenv" type="range" min="-1" max="1" step="0.01" value="0.35" title="how far the filter envelope moves the cutoff, up to six octaves either way. A harder note goes further" /></label>
            <label class="sq-manifold__f"><span>key</span><input class="p-mfdtrack" type="range" min="0" max="1" step="0.01" value="0.3" title="how much the cutoff follows the keyboard" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">filter 2</span>
            <select class="p-mfdroute" title="series: filter 1 into filter 2. Parallel: both hear everything, and are summed. Split: oscillators 1 and 3 through filter 1, oscillator 2, the ring and the noise through filter 2"><option value="series" selected>series</option><option value="parallel">parallel</option><option value="split">split</option></select>
            <label class="sq-manifold__f"><span>cutoff</span><input class="p-mfdcut2" type="range" min="0" max="1" step="0.01" value="1" title="filter 2's cutoff. All the way up, with morph at zero, it is out of the way" /></label>
            <label class="sq-manifold__f"><span>reso</span><input class="p-mfdreso2" type="range" min="0" max="1" step="0.01" value="0.1" title="filter 2's resonance" /></label>
            <label class="sq-manifold__f"><span>morph</span><input class="p-mfdmorph2" type="range" min="0" max="1" step="0.01" value="0" title="filter 2's shape: lowpass, through bandpass in the middle, to highpass" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">f env</span>
            <label class="sq-manifold__f"><span>attack</span><input class="p-mfdfatk" type="range" min="0" max="1" step="0.01" value="0.05" title="the filter envelope's attack, 1ms to 10s" /></label>
            <label class="sq-manifold__f"><span>decay</span><input class="p-mfdfdec" type="range" min="0" max="1" step="0.01" value="0.45" title="the filter envelope's decay, 5ms to 10s" /></label>
            <label class="sq-manifold__f"><span>sustain</span><input class="p-mfdfsus" type="range" min="0" max="1" step="0.01" value="0.3" title="the filter envelope's sustain level" /></label>
            <label class="sq-manifold__f"><span>release</span><input class="p-mfdfrel" type="range" min="0" max="1" step="0.01" value="0.4" title="the filter envelope's release, 5ms to 10s" /></label>
            <label class="sq-manifold__f"><span>&gt; scan</span><input class="p-mfdescan" type="range" min="-1" max="1" step="0.01" value="0" title="how far the filter envelope moves both oscillators through their waves, either way: every note travels" /></label>
            <label class="sq-manifold__f"><span>&gt; mutate</span><input class="p-mfdemut" type="range" min="-1" max="1" step="0.01" value="0" title="how far the filter envelope moves the mutate amount, either way" /></label>
          </div>
          <div class="sq-manifold__row">
            <span class="sq-manifold__lbl">env</span>
            <label class="sq-manifold__f"><span>attack</span><input class="p-mfdatk" type="range" min="0" max="1" step="0.01" value="0.05" title="how long a note takes to reach full, 1ms to 10s" /></label>
            <label class="sq-manifold__f"><span>sustain</span><input class="p-mfdsus" type="range" min="0" max="1" step="0.01" value="0.75" title="the level a held note settles to after the decay" /></label>
            <label class="sq-manifold__f"><span>release</span><input class="p-mfdrel" type="range" min="0" max="1" step="0.01" value="0.35" title="how long a note takes to go once the step ends, 5ms to 10s" /></label>
          </div>
        </div>`;

const VOX_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--vox" hidden>
          <div class="sq-vox__row">
            <span class="sq-vox__lbl">voice</span>
            <select class="sq-vox__tone" title="load a voice: the glottis, the vibrato, the choir and what it sings"></select>
            <select class="p-sngmode" title="poly sings every note it is given. Mono is one singer: last note wins, and a note arriving while another sounds slides into it (the track's glide, or a short slur when that is zero)"><option value="poly" selected>poly</option><option value="mono">mono</option></select>
          </div>
          <div class="sq-vox__row">
            <span class="sq-vox__lbl">glottis</span>
            <label class="sq-vox__f"><span>attack</span><input class="p-sngatk" type="range" min="0" max="1" step="0.01" value="0.15" title="how long a note takes to swell in, 5ms to 2s" /></label>
            <label class="sq-vox__f"><span>bright</span><input class="p-sngbright" type="range" min="0" max="1" step="0.01" value="0.5" title="how hard the folds close: a soft, lax voice at the bottom, a pressed, brassy one at the top. Velocity pushes it too" /></label>
            <label class="sq-vox__f"><span>focus</span><input class="p-sngfocus" type="range" min="0" max="1" step="0.01" value="0.5" title="how sharp the formants are: wide and blurred at the bottom, narrow and ringing at the top" /></label>
            <label class="sq-vox__f"><span>growl</span><input class="p-snggrowl" type="range" min="0" max="1" step="0.01" value="0" title="every other period longer and quieter: a subharmonic an octave down, the rasp of a pushed or a chanting voice" /></label>
          </div>
          <div class="sq-vox__row">
            <span class="sq-vox__lbl">vibrato</span>
            <label class="sq-vox__f"><span>depth</span><input class="p-sngvib" type="range" min="0" max="1" step="0.01" value="0.3" title="vibrato depth, up to 80 cents either way" /></label>
            <label class="sq-vox__f"><span>rate</span><input class="p-sngvrate" type="range" min="0" max="1" step="0.01" value="0.45" title="vibrato rate, 3.5Hz to 8Hz. Each choir voice runs a little faster or slower" /></label>
            <label class="sq-vox__f"><span>delay</span><input class="p-sngvdelay" type="range" min="0" max="1" step="0.01" value="0.3" title="how long a note is held before the vibrato comes in, up to 1.5s, then it fades in" /></label>
            <label class="sq-vox__f"><span>drift</span><input class="p-sngdrift" type="range" min="0" max="1" step="0.01" value="0.25" title="a slow wander in pitch and level, and the scoop up into each note from just under it. At zero it sings like a machine" /></label>
          </div>
          <div class="sq-vox__row">
            <span class="sq-vox__lbl">choir</span>
            <label class="sq-vox__f"><span>voices</span><input class="p-sngvoices" type="range" min="1" max="8" step="1" value="1" title="how many voices sing each note, one to eight" /></label>
            <label class="sq-vox__f"><span>detune</span><input class="p-sngdetune" type="range" min="0" max="1" step="0.01" value="0.3" title="how far apart the choir's voices are tuned, up to 25 cents either way" /></label>
            <label class="sq-vox__f"><span>spread</span><input class="p-sngspread" type="range" min="0" max="1" step="0.01" value="0.5" title="how wide the choir stands across the stereo field" /></label>
          </div>
          <div class="sq-vox__row">
            <span class="sq-vox__lbl">sings</span>
            <input class="p-sngtext sq-vox__lyric" type="text" maxlength="400" spellcheck="false" autocomplete="off" placeholder="type a lyric: la di da" title="what to sing, one syllable a note, split by spaces or hyphens (shoo bee doo wop). A consonant, a vowel, a consonant: the one after is sung as the note ends. Two vowels glide (ai, oi, ow, ey), oo is u and ee is i, and mmm is a hum. While this has a syllable in it, it is sung instead of the phrase beside it" />
            <label class="sq-vox__f sq-vox__phon" title="read the lyric as English: each word is looked up in a pronouncing dictionary (fetched the first time this is ticked) and sung as its syllables, one a note, spelled the way the voice can sing them. Words it does not know are guessed from their letters"><input class="p-sngphon" type="checkbox" /><span>phonetic</span></label>
            <select class="p-sngwords" title="one syllable a note from a phrase, a chord on one step sharing one, starting over when the transport stops. Off sings the consonant and the vowel slider"><option value="off" selected>off</option><option value="doo wop">doo wop</option><option value="la la">la la</option><option value="ooh aah">ooh aah</option><option value="na na">na na</option><option value="shoo bee">shoo bee</option><option value="ba da">ba da</option><option value="mama">mama</option><option value="hey yeah">hey yeah</option><option value="hallelujah">hallelujah</option><option value="oh no">oh no</option><option value="amen">amen</option><option value="hum">hum</option></select>
            <select class="p-sngcons" title="the consonant every note starts with, when the words are off. It starts before the step so the vowel lands on it"><option value="none" selected>no consonant</option><option value="h">h-</option><option value="s">s-</option><option value="sh">sh-</option><option value="f">f-</option><option value="z">z-</option><option value="v">v-</option><option value="p">p-</option><option value="t">t-</option><option value="k">k-</option><option value="b">b-</option><option value="d">d-</option><option value="g">g-</option><option value="m">m-</option><option value="n">n-</option><option value="l">l-</option><option value="w">w-</option><option value="y">y-</option><option value="r">r-</option></select>
            <label class="sq-vox__f"><span>bite</span><input class="p-sngbite" type="range" min="0" max="1" step="0.01" value="0.6" title="how loud the consonants are: the hiss of an s, the click of a t, the breath of an h" /></label>
          </div>
          <div class="sq-vox__row sq-vox__bank">
            <span class="sq-vox__lbl">saved</span>
            <select class="p-snglyric sq-vox__saved" title="this track's saved lyrics: pick one to sing it. They are kept with the song (and in a saved patch), and a controller's knob on this steps through them"><option value="">no saved lyrics</option></select>
            <button type="button" class="sq-btn--ghost sq-vox__save" title="keep the lyric in the box among this track's saved lyrics">save lyric</button>
            <button type="button" class="sq-btn--ghost sq-vox__drop" title="take the lyric in the box out of this track's saved lyrics">remove</button>
            <input class="p-sngbank" type="text" maxlength="2000" hidden />
          </div>
          <div class="sq-vox__said" hidden title="what the phonetic box makes of the lyric: one syllable a note, the way the voice will sing it"></div>
        </div>`;

// The lancet's panel: the strike (a complete preset), the model, the hit
// (tune, velocity amount) and the randomizer, one amount per destination.
// Same arrangement as the panels above: the strike dropdown
// ships empty and is filled at runtime from LANCET_TONE_NAMES, and the ranges
// and defaults must match LANCET_NUM_CTLS in engineData.js; the model option
// VALUES are LANCET_MODELS (test/lancet.test.js holds them together). Classes are
// `p-lnc*`.
const LANCET_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--lancet" hidden>
          <div class="sq-lancet__row">
            <span class="sq-lancet__lbl">strike</span>
            <select class="sq-lancet__tone" title="load a strike: the model, every panel control and the four sliders"></select>
          </div>
          <div class="sq-lancet__row">
            <span class="sq-lancet__lbl">model</span>
            <select class="p-lncmodel" title="the synthesis model. What timbre, color and fx do depends on it: the status line says, when one is picked"><option value="analog" selected>analog</option><option value="slap">slap</option><option value="modal">modal</option><option value="physical">physical</option><option value="fm">fm</option><option value="granular">granular</option><option value="blend">blend</option></select>
          </div>
          <div class="sq-lancet__row">
            <span class="sq-lancet__lbl">hit</span>
            <label class="sq-lancet__f"><span>tune</span><input class="p-lnctune" type="range" min="-12" max="12" step="1" value="0" title="the pitch knob's trim, in semitones. C2 is the knob's middle, a 180Hz body; the note moves it a semitone a semitone" /></label>
            <label class="sq-lancet__f"><span>velocity</span><input class="p-lncdyn" type="range" min="0" max="1" step="0.01" value="0.7" title="how much a step's velocity does: the level, and a little of the brightness and length with it. At zero every hit is the same" /></label>
          </div>
          <div class="sq-lancet__row">
            <span class="sq-lancet__lbl">random</span>
            <label class="sq-lancet__f"><span>decay</span><input class="p-lncrdecay" type="range" min="0" max="1" step="0.01" value="0" title="the randomizer: how far the decay is thrown on each hit, up to the whole knob" /></label>
            <label class="sq-lancet__f"><span>timbre</span><input class="p-lncrtimbre" type="range" min="0" max="1" step="0.01" value="0" title="how far the timbre is thrown on each hit" /></label>
            <label class="sq-lancet__f"><span>color</span><input class="p-lncrcolor" type="range" min="0" max="1" step="0.01" value="0" title="how far the color is thrown on each hit" /></label>
            <label class="sq-lancet__f"><span>pitch</span><input class="p-lncrpitch" type="range" min="0" max="1" step="0.01" value="0" title="how far the pitch is thrown on each hit, up to an octave either way" /></label>
            <label class="sq-lancet__f"><span>fx</span><input class="p-lncrfx" type="range" min="0" max="1" step="0.01" value="0" title="how far the fx amount is thrown on each hit" /></label>
            <label class="sq-lancet__f"><span>level</span><input class="p-lncrlevel" type="range" min="0" max="1" step="0.01" value="0" title="how much quieter a hit may land, up to a fifth of its level" /></label>
            <label class="sq-lancet__f"><span>model</span><input class="p-lncrmodel" type="range" min="0" max="1" step="0.01" value="0" title="the chance a hit is played on any of the seven models instead of the one picked" /></label>
          </div>
        </div>`;

// The halo's panel: the cymbal (a complete preset), the model and the choke,
// the hit (tune, velocity amount, stick, bloom) and the space (width, vary).
// Same arrangement as the panels above: the cymbal dropdown ships empty and is
// filled at runtime from HALO_TONE_NAMES, and the ranges and defaults must
// match HALO_NUM_CTLS in engineData.js; the select option VALUES are
// HALO_SEL_CTLS' (test/halo.test.js holds them together). Classes are `p-hlo*`.
const HALO_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--halo" hidden>
          <div class="sq-halo__row">
            <span class="sq-halo__lbl">cymbal</span>
            <select class="sq-halo__tone" title="load a cymbal: the model, the choke, every panel control and the four sliders"></select>
          </div>
          <div class="sq-halo__row">
            <span class="sq-halo__lbl">model</span>
            <select class="p-hlomodel" title="the synthesis model. What spread does depends on it: the status line says, when one is picked"><option value="metal" selected>metal</option><option value="fm">fm</option><option value="modal">modal</option><option value="noise">noise</option></select>
            <select class="p-hlochoke" title="trig lets every hit ring its decay over the ones before, as crashes do. Choke makes it a hi-hat: a hit is cut as its step ends, as a pedal closing, and the next hit cuts the one before. Write short steps for a closed hat and tied ones for an open hat, on one track"><option value="trig" selected>trig</option><option value="choke">choke</option></select>
          </div>
          <div class="sq-halo__row">
            <span class="sq-halo__lbl">hit</span>
            <label class="sq-halo__f"><span>tune</span><input class="p-hlotune" type="range" min="-12" max="12" step="1" value="0" title="a trim on the pitch, in semitones. C2 is the nominal cymbal; the note moves it a semitone a semitone" /></label>
            <label class="sq-halo__f"><span>velocity</span><input class="p-hlodyn" type="range" min="0" max="1" step="0.01" value="0.6" title="how much a step's velocity does: the level, and a little of the brightness with it. At zero every hit is the same" /></label>
            <label class="sq-halo__f"><span>stick</span><input class="p-hlostick" type="range" min="0" max="1" step="0.01" value="0.4" title="the strike: a tick of bandpassed noise on the front of the hit, brighter and louder the harder the stick. Zero is a soft mallet" /></label>
            <label class="sq-halo__f"><span>bloom</span><input class="p-hlobloom" type="range" min="0" max="1" step="0.01" value="0" title="the swell: a struck crash gets louder after the hit as its energy moves up into the high partials. Rises over 40 to 300ms, slower the further up; on the modal model it drives the partials with noise. At the top, a cymbal that rises into the beat" /></label>
          </div>
          <div class="sq-halo__row">
            <span class="sq-halo__lbl">space</span>
            <label class="sq-halo__f"><span>width</span><input class="p-hlowidth" type="range" min="0" max="1" step="0.01" value="0.5" title="the stereo width: a decorrelated copy added to one side and taken from the other, so the two still sum to the cymbal on a mono speaker" /></label>
            <label class="sq-halo__f"><span>vary</span><input class="p-hlovary" type="range" min="0" max="1" step="0.01" value="0.1" title="how much every hit differs: the tone, the pitch, the decay, the stick and the level thrown a little, so a ride pattern is not one sample played eight times" /></label>
          </div>
        </div>`;

// The drone's panel, laid out like the Grone it is modelled on: the equation
// oscillator, the VCF, the LFO, the delay and the cloud, left to right on the
// hardware and top to bottom here. Same arrangement as the panels above — the
// patch dropdown ships empty and is filled at runtime from DRONE_TONE_NAMES,
// and the ranges and defaults must match DRONE_NUM_CTLS in engineData.js.
// The equation and LFO-shape option VALUES are the names in DRONE_EQUATIONS /
// DRONE_LFO_SHAPES. Classes are `p-drn*`: `p-d*` is the hexop's.
const DRONE_PANEL = `
        <div class="sq-param-group sq-panel sq-param-group--drone" hidden>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">patch</span>
            <select class="sq-drone__tone" title="load a patch: equation, filter, LFO, delay and cloud"></select>
          </div>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">osc</span>
            <select class="p-drneq" title="which of the sixteen equations the oscillator runs. Each is a formula of a counter and the three numbers A0, A1 and A2 (the track sliders), and its low eight bits are the output"><option value="sierpinski">1 sierpinski</option><option value="or">2 or</option><option value="xor">3 xor</option><option value="fifths">4 fifths</option><option value="harmonics">5 harmonics</option><option value="smear">6 smear</option><option value="stairs">7 stairs</option><option value="octaves" selected>8 octaves</option><option value="sweep">9 sweep</option><option value="pulse bits">10 pulse bits</option><option value="gates">11 gates</option><option value="thirds">12 thirds</option><option value="arp">13 arp</option><option value="fold">14 fold</option><option value="split">15 split</option><option value="chaos">16 chaos</option></select>
            <label class="sq-drone__f"><span>rate</span><input class="p-drnrate" type="range" min="0" max="1" step="0.01" value="0.5" title="the sample rate the counter runs at, around the note: two octaves down at the bottom, two up at the top, the note itself in the middle" /></label>
            <label class="sq-drone__f"><span>osc</span><input class="p-drnosc" type="range" min="0" max="1" step="0.01" value="0.8" title="the oscillator's level into the filter" /></label>
            <label class="sq-drone__f"><span>noise</span><input class="p-drnnoise" type="range" min="0" max="1" step="0.01" value="0" title="white noise into the filter beside the oscillator, following the loudest held note" /></label>
            <label class="sq-drone__f"><span>attack</span><input class="p-drnatk" type="range" min="0" max="1" step="0.01" value="0.3" title="how long a note takes to swell in, 2ms to 12s" /></label>
            <label class="sq-drone__f"><span>release</span><input class="p-drnrel" type="range" min="0" max="1" step="0.01" value="0.5" title="how long a note takes to fade once it lets go, 10ms to 20s" /></label>
            <select class="p-drnhold" title="latch holds every note until a note arrives at a later step, ignoring the step's length, so one note a bar is a drone. Notes on the same step are a chord and are all held. With the track's glide up, a latched chord slides into the next. Gate plays each note for its step">
              <option value="latch" selected>latch</option><option value="gate">gate</option>
            </select>
          </div>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">vcf</span>
            <label class="sq-drone__f"><span>reso</span><input class="p-drnreso" type="range" min="0" max="1" step="0.01" value="0.35" title="resonance. The loop is clipped, so near the top the filter screams and then holds its own level instead of running away" /></label>
            <label class="sq-drone__f"><span>drive</span><input class="p-drndrive" type="range" min="0" max="1" step="0.01" value="0.2" title="how hard the oscillator and noise hit the filter" /></label>
            <label class="sq-drone__f"><span>lfo</span><input class="p-drnmod1" type="range" min="0" max="1" step="0.01" value="0.3" title="how far the LFO moves the cutoff, up to four octaves either way" /></label>
          </div>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">lfo</span>
            <select class="p-drnlshape" title="the LFO's shape. Sweep falls once a cycle. Random levels jumps to a new value each cycle, random slopes glides between them"><option value="up">ramp up</option><option value="down">ramp down</option><option value="square">square</option><option value="tri" selected>triangle</option><option value="sine">sine</option><option value="sweep">sweep</option><option value="random">random levels</option><option value="slopes">random slopes</option></select>
            <label class="sq-drone__f"><span>rate</span><input class="p-drnlrate" type="range" min="0" max="1" step="0.01" value="0.25" title="LFO rate, 0.02Hz to 20Hz. It free-runs: a drone has no downbeat to reset on" /></label>
            <label class="sq-drone__f"><span>to delay</span><input class="p-drnldly" type="range" min="0" max="1" step="0.01" value="0" title="how far the LFO moves the delay time, which bends the pitch of everything in the line" /></label>
          </div>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">delay</span>
            <label class="sq-drone__f"><span>time</span><input class="p-drndtime" type="range" min="0" max="1" step="0.01" value="0.45" title="delay time, 20ms to 1.5s. Moving it bends the pitch, as on tape" /></label>
            <label class="sq-drone__f"><span>fbk</span><input class="p-drndfbk" type="range" min="0" max="1" step="0.01" value="0.45" title="how much of the delay goes back into it" /></label>
            <label class="sq-drone__f"><span>mix</span><input class="p-drndmix" type="range" min="0" max="1" step="0.01" value="0.25" title="dry to wet" /></label>
            <select class="p-drndir" title="reverse plays each delay-time-long chunk backwards, with two heads crossfading so the seams never show">
              <option value="forward" selected>forward</option><option value="reverse">reverse</option>
            </select>
          </div>
          <div class="sq-drone__row">
            <span class="sq-drone__lbl">cloud</span>
            <label class="sq-drone__f"><span>position</span><input class="p-drncpos" type="range" min="0" max="1" step="0.01" value="0.3" title="where in the last four seconds the grains are read from: just now at the bottom, the start of the buffer at the top" /></label>
            <label class="sq-drone__f"><span>size</span><input class="p-drncsize" type="range" min="0" max="1" step="0.01" value="0.5" title="grain length, 20ms to 1s" /></label>
            <label class="sq-drone__f"><span>pitch</span><input class="p-drncpitch" type="range" min="0" max="1" step="0.01" value="0.5" title="grain pitch, two octaves either way. Three quarters is an octave up" /></label>
            <label class="sq-drone__f"><span>density</span><input class="p-drncdens" type="range" min="0" max="1" step="0.01" value="0.5" title="how many grains start a second, half a grain to sixty" /></label>
            <label class="sq-drone__f"><span>texture</span><input class="p-drnctex" type="range" min="0" max="1" step="0.01" value="0.5" title="grain shape: hard-edged and buzzing at the bottom, a triangle in the middle, soft and sparse at the top" /></label>
            <label class="sq-drone__f"><span>spread</span><input class="p-drncspread" type="range" min="0" max="1" step="0.01" value="0.5" title="how far the grains scatter across the stereo field and back through the buffer" /></label>
            <label class="sq-drone__f"><span>fbk</span><input class="p-drncfbk" type="range" min="0" max="1" step="0.01" value="0.3" title="how much of the cloud is recorded back into its own buffer" /></label>
            <label class="sq-drone__f"><span>blend</span><input class="p-drncmix" type="range" min="0" max="1" step="0.01" value="0.35" title="dry to cloud" /></label>
            <select class="p-drnfreeze" title="stop recording: the grains keep reading whatever is in the buffer, notes or no notes, for as long as this is on">
              <option value="off" selected>freeze off</option><option value="on">freeze on</option>
            </select>
          </div>
        </div>`;

export const STUDIO_BODY = String.raw`
<header class="sq-transport">
    <div class="sq-transport__main">
    <a class="sq-logo" href="/" title="seqbaby: the homepage">
      <img src="/favicon.svg" alt="" />
      <span>seqbaby</span>
    </a>
    <button id="play" class="sq-play">play</button>
    <button id="kbd-record" class="sq-btn--ghost sq-icon-btn" type="button" aria-pressed="false" aria-label="record notes and knob moves" title="record computer-keyboard notes into the active track, and knob moves into their automation lanes, while the transport plays"></button>
    <button id="set-record" class="sq-btn--ghost sq-set-rec" type="button" aria-pressed="false" title="record a live set: from play to stop, every clip launched, pattern switched, deck mixed, knob turned and edit made, to play back in the set player"><span class="sq-btn__label">set</span></button>
    <button id="kbd-capture" class="sq-btn--ghost sq-icon-btn" type="button" aria-label="capture keyboard notes" title="write the notes you just played into the active track, after the fact"></button>
    <div class="sq-field"><label for="bpm">bpm</label><input id="bpm" type="number" value="110" min="40" max="240" /></div>
    <!-- Phone only: the tempo as a dial, mirroring #bpm both ways (main.js). -->
    <div class="sq-field sq-mobile-only sq-bpm-dial"><label for="bpm-dial">110 bpm</label><input id="bpm-dial" type="range" min="40" max="240" step="1" value="110" aria-label="bpm" /></div>
    <div class="sq-field"><label for="swing">swing</label><input id="swing" type="range" min="0" max="0.5" step="0.01" value="0" /></div>
    <!-- The master chain (master.js): tone, glue and drive on the whole mix. -->
    <button id="master-btn" class="sq-btn--ghost" type="button" aria-pressed="false" title="master: tone, glue compression and drive on the whole mix, before the limiter">master</button>
    <button id="cue-btn" class="sq-btn--ghost" type="button" aria-pressed="false" title="cue: hear tracks on their own before they are in the mix, through an audio interface's second pair of outputs, another output device (a second pair of headphones), or split mono (mix left, cue right)">cue</button>
    <!-- The track switcher (trackSwitch.js): go to a track from the pinned bar. -->
    <label class="sq-track-switch" title="go to a track: it scrolls into place under the pinned bars (or becomes the selected track in the other views) and the computer keys play it"><span>track</span><select id="track-switch" aria-label="go to a track"></select></label>
    <!-- The view switcher (views.js): the groove view (the step grids), the
         clip view (tracks x slots, launched per track) and the arrangement
         (a timeline of pattern blocks). Tab cycles them. Desktop only. -->
    <div id="view-switch" class="sq-view-switch" role="group" aria-label="view">
      <button type="button" data-view="groove" aria-pressed="true" title="groove: every track's step grid (tab cycles the views)">groove</button>
      <button type="button" data-view="clips" aria-pressed="false" title="clips: the 32 patterns of every track as clips, launched one track at a time">clips</button>
      <button type="button" data-view="arrange" aria-pressed="false" title="arrange: a timeline of pattern blocks per track">arrange</button>
      <button type="button" data-view="piano" aria-pressed="false" title="piano: the selected track's pattern as a full piano roll, the other tracks' notes behind it">piano</button>
      <button type="button" data-view="mix" aria-pressed="false" title="mix: a fader per track, and a second song on deck B with a crossfader, to blend two songs or move from one to the other">mix</button>
    </div>
    <!-- Mobile only: the scale row and the chord cluster are hidden below 768px
         and this button hosts both in one modal (openChordMenu). Chord mode is
         not only a keyboard feature (a tapped step takes the chord too, see
         startNote), so a phone needs a way in. Its caption is the current
         setting (syncChordMenuBtn), so the transport says something with the
         modal shut. -->
    <button id="chord-menu-btn" class="sq-mobile-only sq-btn--ghost sq-icon-btn" data-label="scale" type="button" aria-pressed="false" aria-label="scale and chord settings" title="scale and chord: which notes a tapped step snaps to, and what chord it writes"></button>
    </div><!-- /sq-transport__main -->
    <div class="sq-transport__right">
      <button id="metronome" class="sq-btn--ghost sq-icon-btn" data-label="metro" aria-pressed="false" aria-label="metronome" title="metronome: a click on every beat, the downbeat accented"></button>
      <!-- Mobile only: opens the pattern bar as a modal (openPatternMenu). It
           lives here, beside the metronome, so on a phone it joins the undo /
           redo / scale / metronome group; the bar itself is hidden there. -->
      <button id="pattern-menu-btn" class="sq-mobile-only sq-btn--ghost sq-icon-btn" data-label="session" type="button" aria-label="session menu" title="open session menu"></button>
      <span id="beat-indicator" class="sq-beat-indicator" aria-hidden="true"></span>
      <div class="sq-meter sq-meter--master" title="master output level"><div class="sq-meter__bar"></div></div>
    </div><!-- /sq-transport__right -->
    <!-- Keyboard-performance cluster: its own full-width line under the transport
         controls (see .sq-transport__kbd-row). -->
    <div class="sq-transport__kbd-row">
    <span id="kbd-icon" class="sq-kbd-icon" title="computer keyboard plays the active track. q w e r t y u i o p [ ] are the white keys, 2 3 5 6 7 9 0 = the black ones, z / x shift octave. With a scale on, the white keys play its degrees and the black keys go silent."></span>
    <div class="sq-scale__field">
      <label class="sq-scale__toggle" title="lock to a scale. The keyboard's white keys (q w e r t y u i o p [ ]) play its degrees and the black keys go silent"><input id="scale-on" type="checkbox" /> scale</label>
      <select id="scale-root"></select>
      <select id="scale-mode"></select>
      <label id="scale-fold-wrap" class="sq-scale__toggle" title="scale only: fold the piano roll to the scale's rows, so every note drawn is in key and dragging up or down moves by scale degree. Switch the scale on to use it"><input id="scale-fold" type="checkbox" /> scale only</label>
      <label id="scale-fit-wrap" class="sq-scale__toggle" title="only list the roots and scales that hold every note the song's instruments play (drum kits left out)"><input id="scale-fit" type="checkbox" /> <span id="scale-fit-lbl">fits song</span></label>
      <button id="conductor-btn" class="sq-btn--ghost" type="button" aria-haspopup="dialog" aria-pressed="false" title="chords: a progression the melodic tracks follow">chords</button>
      <button id="note-colors" class="sq-btn--ghost sq-icon-btn" aria-pressed="false" aria-label="note colors" title="toggle diatonic note coloring on the piano roll + step grid"></button>
    </div>
    <span id="kbd-octave" class="sq-kbd-oct" title="keyboard base octave. z / x shift it down and up">C4</span>
    <div id="kbd-chord" class="sq-kbd-chord">
      <span class="sq-kbd-chord__lbl">chord</span>
      <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">type</span><select id="kbd-chord-type" title="chord mode: play each key as a chord. Off is single notes">
        <option value="">off</option>
        <option value="maj">maj</option>
        <option value="min">min</option>
        <option value="sus2">sus2</option>
        <option value="sus4">sus4</option>
        <option value="dim">dim</option>
        <option value="aug">aug</option>
        <option value="maj7">maj7</option>
        <option value="min7">min7</option>
        <option value="dom7">dom7</option>
        <option value="m7b5">m7b5</option>
        <option value="add9">add9</option>
      </select></label>
      <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">voicing</span><select id="kbd-chord-cpx" title="voicing / inversion">
        <option value="0">root</option>
        <option value="1">1st inv</option>
        <option value="2">2nd inv</option>
        <option value="3">3rd inv</option>
        <option value="4">drop-oct</option>
      </select></label>
      <span id="kbd-strum" class="sq-kbd-arp" hidden>
        <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">strum</span><select id="kbd-strum-ms" title="strum: each note of the chord a little after the one before, low to high (up) or high to low (down). The steps they land on are written strummed">
            <option value="0" selected>off</option>
            <option value="12">up 12ms</option>
            <option value="25">up 25ms</option>
            <option value="40">up 40ms</option>
            <option value="70">up 70ms</option>
            <option value="-12">down 12ms</option>
            <option value="-25">down 25ms</option>
            <option value="-40">down 40ms</option>
            <option value="-70">down 70ms</option>
        </select></label>
      </span>
      <span id="kbd-arp" class="sq-kbd-arp" hidden>
        <label class="sq-kbd-arp__toggle" title="arpeggiate chords played from the keyboard. The steps they land on are written as arps"><input id="kbd-arp-on" type="checkbox" /> arp</label>
        <span id="kbd-arp-opts" class="sq-kbd-arp__opts" hidden>
          <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">rate</span><select id="kbd-arp-rate" title="arp rate (beats per note)">
            <option value="1">1/4</option>
            <option value="0.5">1/8</option>
            <option value="0.333">1/8t</option>
            <option value="0.25" selected>1/16</option>
            <option value="0.167">1/16t</option>
            <option value="0.125">1/32</option>
          </select></label>
          <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">range</span><select id="kbd-arp-range" title="octaves spanned">
            <option value="1" selected>1 oct</option>
            <option value="2">2 oct</option>
            <option value="3">3 oct</option>
            <option value="4">4 oct</option>
          </select></label>
          <label class="sq-kbd-chord__f"><span class="sq-kbd-chord__sub">dir</span><select id="kbd-arp-dir" title="arp direction">
            <option value="up" selected>up</option>
            <option value="down">down</option>
            <option value="updown">up-down</option>
            <option value="random">random</option>
          </select></label>
        </span>
      </span>
    </div>
    <!-- Havoc, fill, the mute scenes, code and vim: the things a hand reaches
         for while playing, on the note row with the scale and the chord. -->
    <button id="macro-pads" class="sq-btn--ghost" type="button" title="havoc: xy pads, one gesture moving parameters across several tracks"><span class="sq-btn__label">havoc</span></button>
    <!-- The performance cluster (perform.js): the fill button the steps'
         trig conditions read, and four mute scenes. -->
    <div id="perf" class="sq-perf" role="group" aria-label="performance">
      <button id="fill-btn" class="sq-btn--ghost" type="button" aria-pressed="false" title="fill: hold to play the steps set to 'fill only' and rest the ones set to 'not in a fill' (a step's condition is in its editor: right-click or long-press a note). A quick tap latches it">fill</button>
      <div id="mute-scenes" class="sq-mute-scenes" role="group" aria-label="mute scenes">
        <span class="sq-mute-scenes__label" title="mute scenes: store which tracks are muted, and switch to it with one tap. Tap an empty slot to store, tap again to go back">mutes</span>
        <button type="button" data-scene="0" aria-pressed="false">1</button>
        <button type="button" data-scene="1" aria-pressed="false">2</button>
        <button type="button" data-scene="2" aria-pressed="false">3</button>
        <button type="button" data-scene="3" aria-pressed="false">4</button>
      </div>
    </div>
    <!-- Mobile only: master, cue, the track switcher, fill and the mute
         scenes are hidden in the transport below 768px and this button hosts
         them in one modal (openPerformMenu, perform.js). Lit while any of
         them is on. -->
    <button id="clip-pad-btn" class="sq-mobile-only sq-btn--ghost sq-icon-btn" data-label="clips" type="button" aria-pressed="false" aria-label="clip launcher: launch a pattern on one track, or a scene on all of them" title="clips: launch a pattern on one track, or a scene on all of them"></button>
    <button id="perf-menu-btn" class="sq-mobile-only sq-btn--ghost sq-icon-btn" data-label="live" type="button" aria-pressed="false" aria-label="live controls: master, cue, go to a track, fill and mute scenes" title="live: master, cue, go to a track, fill and the mute scenes"></button>
    <!-- The code drawer (codePanel.js): Strudel live coding, run into
         the song without stopping the transport. -->
    <button id="code-btn" class="sq-btn--ghost" type="button" aria-pressed="false" title="live code: write Strudel patterns, ctrl/⌘ enter runs them into the song"><span class="sq-btn__label">code</span></button>
    <button id="fm1-btn" class="sq-btn--ghost" type="button" aria-pressed="false" title="use an M-VAVE FM-1 running seqbaby's firmware as the controller (USB or Bluetooth, Chrome or Edge), or an emulated one (right-click opens it)">fm-1</button>
    <button id="bt-midi-btn" class="sq-btn--ghost" type="button" hidden title="connect a Bluetooth MIDI device: an FM-1, a keyboard, a synth">bluetooth</button>
    <div id="status" class="sq-status sq-status--bar">click play to unlock audio</div>
    <!-- Undo / redo. Wired and painted by history.js, which also owns the
         ctrl/cmd-Z keys; they ship disabled because at boot there is nothing
         behind them yet. On desktop they sit at the end of the note row
         (scale, chord); on a phone the row dissolves and order puts them
         first in the icon-button group. -->
    <span class="sq-history">
      <button id="undo" class="sq-btn--ghost sq-icon-btn" data-label="undo" type="button" aria-label="undo" title="nothing to undo (ctrl/⌘ Z)" disabled></button>
      <button id="redo" class="sq-btn--ghost sq-icon-btn" data-label="redo" type="button" aria-label="redo" title="nothing to redo (ctrl/⌘ shift Z)" disabled></button>
    </span>
    </div><!-- /sq-transport__kbd-row -->
  </header>

  <div class="sq-pattern-bar">
    <div class="sq-set__stack">
      <button id="bounce-audio" class="sq-btn--ghost sq-dl__btn" title="render the current pattern to audio and download it"><span class="sq-dl__icon"></span><span class="sq-dl__label">pattern</span></button>
      <button id="bounce-track" class="sq-btn--ghost sq-dl__btn" title="render the whole song: its chain of non-empty patterns, or its arrangement in arrange mode"><span class="sq-dl__icon"></span><span class="sq-dl__label">song</span></button>
    </div>
    <div class="sq-mode__stack">
      <div class="sq-mode__row">
        <button id="pattern-mode" class="sq-btn--ghost sq-icon-btn" aria-pressed="false" aria-label="pattern mode"></button>
        <button id="pattern-switch" class="sq-btn--ghost sq-icon-btn" aria-pressed="false" aria-label="switch mode"></button>
      </div>
      <button id="pattern-dup" class="sq-btn--ghost" title="duplicate current pattern into the next slot">dup</button>
    </div>
    <label class="sq-repeat__wrap" title="time signature for this pattern"><span>sig</span><select id="pattern-meter">
      <option value="4/4" selected>4/4</option>
      <option value="3/4">3/4</option>
      <option value="2/4">2/4</option>
      <option value="6/8">6/8</option>
      <option value="9/8">9/8</option>
      <option value="12/8">12/8</option>
      <option value="5/4">5/4</option>
      <option value="7/4">7/4</option>
      <option value="5/8">5/8</option>
      <option value="7/8">7/8</option>
    </select></label>
    <label class="sq-repeat__wrap" title="bars this pattern plays for before chain advances"><span>rep</span><input id="pattern-repeats" type="number" min="1" max="16" value="1" /></label>
    <div id="pattern-grid" class="sq-pattern__grid"></div>
  </div>
  <!-- The track bar (trackBar.js): mute and solo for every track, pinned
       under the pattern bar in the groove view on desktop. Fill and the mute
       scenes (#perf) are moved in at its left while it shows. -->
  <div id="track-bar" class="sq-track-bar" role="group" aria-label="mute and solo, every track"><div class="sq-track-bar__tracks"></div></div>


  <main id="tracks"></main>
  <!-- The other two views of the same tracks (clipView.js, arrangeView.js),
       drawn into when open; views.js shows one of the three. -->
  <section id="clips" class="sq-clips" hidden aria-label="clips"></section>
  <section id="arrange" class="sq-arrange" hidden aria-label="arrangement"></section>
  <section id="piano" class="sq-piano" hidden aria-label="piano roll"></section>
  <section id="mix" class="sq-mix" hidden aria-label="mixer"></section>
  <div class="sq-add-track-row">
    <button id="add-track" class="sq-btn--ghost">+ add track</button>
    <button id="add-bus" class="sq-btn--ghost" title="add an fx bus: a track with no instrument that others are sent into, so one filter, one fx rack, one mod matrix and one set of automation lanes shape all of them">+ add fx bus</button>
  </div>

  <template id="track-template">
    <section class="sq-track">
      <div class="sq-track__head">
        <input class="sq-track__name" type="text" placeholder="track" />
        <select class="sq-track__engine"></select>
        <button class="sq-track__wav sq-icon-btn sq-btn--ghost" data-label="sample" type="button" aria-label="sample / wave editor" title="sample / wave editor" disabled></button>
        <button class="sq-track__save sq-icon-btn sq-btn--ghost" aria-label="save patch" title="save the current custom patch"></button>
        <button class="sq-track__load-patch sq-icon-btn sq-btn--ghost" aria-label="load patch" title="load a saved patch into this track"></button>
        <div class="sq-field"><label>len</label><input class="sq-track__len" type="number" min="1" max="128" value="16" /></div>
        <button class="sq-track__slot" type="button" hidden aria-label="this track's pattern"></button>
        <div class="sq-track__len-extend">
          <button class="track-len-plus1 sq-btn--ghost" type="button" title="add a bar to this track's pattern, duplicating what is there">+1</button>
          <button class="track-len-2x sq-btn--ghost" type="button" title="double this track's pattern length, duplicating what is there">x2</button>
          <button class="track-len-4x sq-btn--ghost" type="button" title="quadruple this track's pattern length, duplicating what is there">x4</button>
          <button class="track-len-half sq-btn--ghost" type="button" title="halve this track's pattern length, keeping the first half">/2</button>
          <button class="track-len-quarter sq-btn--ghost" type="button" title="quarter this track's pattern length, keeping the first quarter">/4</button>
          <button class="track-shift-left sq-btn--ghost" type="button" title="shift this track's pattern one step earlier, the first step wrapping round to the end (shift-click: a beat). Keys: alt + , (with shift: a beat), vim H" aria-label="shift pattern earlier">◂</button>
          <button class="track-shift-right sq-btn--ghost" type="button" title="shift this track's pattern one step later, the last step wrapping round to the start (shift-click: a beat). Keys: alt + . (with shift: a beat), vim L" aria-label="shift pattern later">▸</button>
        </div>
        <div class="sq-field"><label>spd</label>
          <select class="sq-track__speed">
            <option value="0.0625">1/16</option>
            <option value="0.125">1/8</option>
            <option value="0.25">1/4</option>
            <option value="0.5">1/2</option>
            <option value="1" selected>1</option>
            <option value="2">2</option>
            <option value="4">4</option>
            <option value="6">6</option>
            <option value="8">8</option>
            <option value="16">16</option>
          </select>
        </div>
        <span class="sq-track__bus-in" hidden></span>
        <!-- The volume row: vol, where the output goes, and the sends
             (signal.js: a knob per fx bus this track could also feed, filled
             by refreshOutputSelects). One unit, so they wrap together. -->
        <div class="sq-track__volrow">
          <div class="sq-field sq-vol__field"><label>vol</label>
            <div class="sq-vol-combo" title="volume (drag) + output level">
              <div class="sq-meter sq-track__meter"><div class="sq-meter__bar"></div></div>
              <input class="p-vol" type="range" min="0" max="1" step="0.01" value="0.8" />
            </div>
          </div>
          <div class="sq-field sq-track__out-field" hidden><label>out</label>
            <select class="sq-track__out" title="where this track's output goes. Send several tracks into one fx bus and its filter, effects, mod matrix and automation lanes act on all of them at once"><option value="master">master</option></select>
          </div>
          <div class="sq-track__sends" hidden></div>
          <div class="sq-field sq-track__mfx-field" hidden><label>mst fx</label><input class="p-mfx" type="range" min="0" max="1" step="0.01" value="1" title="wet / dry into the master fx bus: right, all of it goes through the bus; left, it goes round it, straight to the master" /></div>
        </div>
        <div class="sq-track__synth-row">
        <div class="sq-param-group sq-param-group--timbre">
          <div class="sq-field"><label>harm</label><input class="p-harm" type="range" min="0" max="1" step="0.01" value="0.5" /></div>
          <div class="sq-field"><label>timb</label><input class="p-timb" type="range" min="0" max="1" step="0.01" value="0.5" /></div>
          <div class="sq-field"><label>morph</label><input class="p-morph" type="range" min="0" max="1" step="0.01" value="0.5" /></div>
          <div class="sq-field"><label>decay</label><input class="p-decay" type="range" min="0" max="1" step="0.01" value="0.4" /></div>
          <button class="track-rand sq-btn--ghost" title="randomize harm/timb/morph/decay">rand</button>
        </div>
        <div class="sq-param-group sq-param-group--osc-mix" hidden>
          <div class="sq-field"><label class="osc1-label">osc1</label><input class="p-osc1" type="range" min="0" max="1" step="0.01" value="0.55" /></div>
          <div class="sq-field"><label class="osc2-label">osc2</label><input class="p-osc2" type="range" min="0" max="1" step="0.01" value="0.45" /></div>
          <div class="sq-field"><label class="osc3-label">osc3</label><input class="p-osc3" type="range" min="0" max="1" step="0.01" value="0.35" /></div>
          <div class="sq-field osc4-field"><label class="osc4-label">sub</label><input class="p-osc4" type="range" min="0" max="1" step="0.01" value="0.4" /></div>
        </div>
        <div class="sq-param-group sq-param-group--osc-mod" hidden>
          <div class="sq-field"><label>ultra</label><input class="p-ultra" type="range" min="0" max="1" step="0.01" value="0.35" /></div>
          <div class="sq-field"><label>fm</label><input class="p-fm" type="range" min="0" max="1" step="0.01" value="0" /></div>
          <div class="sq-field"><label>metal</label><input class="p-metal" type="range" min="0" max="1" step="0.01" value="0" /></div>
        </div>
${LADDER_PANEL}
${PATCH_PANEL("snarl", SNARL_MODE + VOICE_FILTER_FIELDS("snf") + SNARL_DRIVE)}
${PATCH_PANEL("drift", VOICE_FILTER_FIELDS("drf"))}
${PATCH_PANEL("tines")}
        <div class="sq-param-group sq-panel sq-param-group--contagion" hidden>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">patch</span>
            <select class="sq-contagion__tone" title="load a patch: the oscillator levels, the four sliders and the whole panel"></select>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">osc</span>
            <label class="sq-contagion__f"><span>semi</span><input class="p-vosc2semi" type="range" min="-24" max="24" step="1" value="0" title="osc 2 pitch offset in semitones" /></label>
            <label class="sq-contagion__f"><span>detune</span><input class="p-vosc2det" type="range" min="0" max="1" step="0.01" value="0.08" title="fine detune between the two oscillators" /></label>
            <label class="sq-contagion__f"><span>pw</span><input class="p-vpw" type="range" min="0.02" max="0.98" step="0.01" value="0.5" title="osc 1 pulse width. Only heard at the top of its shape morph, where the wave becomes a pulse" /></label>
            <label class="sq-contagion__f"><span>shape 2</span><input class="p-vshape2" type="range" min="0" max="1" step="0.01" value="0.5" title="osc 2's wave: sine, triangle, saw, then pulse. Osc 1's is the shape slider" /></label>
            <label class="sq-contagion__f"><span>pw 2</span><input class="p-vpw2" type="range" min="0.02" max="0.98" step="0.01" value="0.5" title="osc 2 pulse width. Only heard at the top of its shape morph" /></label>
            <label class="sq-contagion__f"><span>fm</span><input class="p-vfm" type="range" min="0" max="1" step="0.01" value="0" title="osc 1 frequency-modulates osc 2" /></label>
            <label class="sq-contagion__f"><span>ring</span><input class="p-vring" type="range" min="0" max="1" step="0.01" value="0" title="ring modulation: osc 1 times osc 2, for clangorous metallic tones" /></label>
            <select class="p-vsync" title="hard sync: osc 2 restarts every time osc 1 completes a cycle, so it is forced to osc 1's pitch">
              <option value="off" selected>sync off</option><option value="on">sync on</option>
            </select>
            <select class="p-vsubwave" title="sub oscillator waveform, one octave below osc 1 (its level is the sub slider)">
              <option value="square" selected>sub sqr</option><option value="triangle">sub tri</option>
            </select>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">unison</span>
            <select class="p-vuni" title="how many detuned copies of the oscillator section each note plays">
              <option value="1" selected>1</option><option value="2">2</option><option value="3">3</option>
              <option value="4">4</option><option value="6">6</option><option value="8">8</option>
            </select>
            <label class="sq-contagion__f"><span>detune</span><input class="p-vunidet" type="range" min="0" max="1" step="0.01" value="0.3" title="how far the unison copies spread in pitch" /></label>
            <label class="sq-contagion__f"><span>spread</span><input class="p-vunispread" type="range" min="0" max="1" step="0.01" value="0.6" title="how far the unison copies spread across the stereo field" /></label>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">amp env</span>
            <label class="sq-contagion__f"><span>atk</span><input class="p-vatk" type="range" min="0" max="1" step="0.01" value="0.02" /></label>
            <label class="sq-contagion__f"><span>sus</span><input class="p-vsus" type="range" min="0" max="1" step="0.01" value="0.6" /></label>
            <label class="sq-contagion__f"><span>slope</span><input class="p-vslope" type="range" min="-1" max="1" step="0.01" value="0" title="what the level does while the note is held: the middle holds it, right of the middle it falls away, left of it it climbs back up. Further from the middle is faster" /></label>
            <label class="sq-contagion__f"><span>rel</span><input class="p-vrel" type="range" min="0" max="1" step="0.01" value="0.25" /></label>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">filter env</span>
            <label class="sq-contagion__f"><span>atk</span><input class="p-vfatk" type="range" min="0" max="1" step="0.01" value="0.02" title="how long the filter envelope takes to open" /></label>
            <label class="sq-contagion__f"><span>dec</span><input class="p-vfdec" type="range" min="0" max="1" step="0.01" value="0.4" title="how long the filter envelope takes to fall to its sustain. Short with a low sustain is a pluck" /></label>
            <label class="sq-contagion__f"><span>sus</span><input class="p-vfsus" type="range" min="0" max="1" step="0.01" value="0.6" title="where the filter envelope holds while the note is held" /></label>
            <label class="sq-contagion__f"><span>slope</span><input class="p-vfslope" type="range" min="-1" max="1" step="0.01" value="0" title="what the filter envelope does while held: the middle holds, right falls, left climbs" /></label>
            <label class="sq-contagion__f"><span>rel</span><input class="p-vfrel" type="range" min="0" max="1" step="0.01" value="0.25" title="how long the filter envelope takes to close once the note ends" /></label>
            <label class="sq-contagion__f"><span>env amt</span><input class="p-venvamt" type="range" min="-1" max="1" step="0.01" value="0.5" title="how much the filter envelope moves both cutoffs. Negative sweeps downward" /></label>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">filter 1</span>
            <select class="p-vmode1" title="filter 1 response">
              <option value="lp" selected>lp</option><option value="hp">hp</option><option value="bp">bp</option><option value="bs">bs</option>
            </select>
            <select class="p-vpoles" title="filter 1 slope: 2-pole is 12dB per octave, 4-pole is 24">
              <option value="2">2-pole</option><option value="4" selected>4-pole</option>
            </select>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">filter 2</span>
            <select class="p-vmode2" title="filter 2 response">
              <option value="lp" selected>lp</option><option value="hp">hp</option><option value="bp">bp</option><option value="bs">bs</option>
            </select>
            <label class="sq-contagion__f"><span>cut 2</span><input class="p-vcut2" type="range" min="-1" max="1" step="0.01" value="0" title="filter 2's cutoff, offset from filter 1 by up to two octaves either way" /></label>
            <label class="sq-contagion__f"><span>reso 2</span><input class="p-vreso2" type="range" min="0" max="1" step="0.01" value="0.5" title="filter 2's resonance. Filter 1's is the reso slider. The last tenth of either self-oscillates" /></label>
            <select class="p-vroute" title="how the two filters are wired: series (one into the other), parallel (both from the same source), or split (filter 1 left, filter 2 right)">
              <option value="ser" selected>series</option><option value="par">parallel</option><option value="split">split</option>
            </select>
            <label class="sq-contagion__f"><span>balance</span><input class="p-vbal" type="range" min="0" max="1" step="0.01" value="0" title="crossfade between the two filters' outputs" /></label>
          </div>
          <div class="sq-contagion__row">
            <span class="sq-contagion__lbl">sat</span>
            <select class="p-vsat" title="the saturation stage between the two filters. Filter 2 cleans up whatever it does to filter 1's output">
              <option value="off">off</option><option value="light">light</option><option value="soft" selected>soft</option>
              <option value="middle">middle</option><option value="hard">hard</option><option value="digital">digital</option>
              <option value="shaper">shaper</option><option value="rectify">rectify</option><option value="bits">bit reduce</option>
              <option value="rate">rate reduce</option><option value="ratefollow">rate + follow</option>
              <option value="lowpass">low pass</option><option value="lowfollow">low + follow</option>
              <option value="highpass">high pass</option><option value="highfollow">high + follow</option>
            </select>
            <label class="sq-contagion__f"><span>amt</span><input class="p-vsatamt" type="range" min="0" max="1" step="0.01" value="0.3" title="how hard the saturation works. On the filter curves it is the cutoff, on the follow curves relative to the note" /></label>
          </div>
        </div>
${HEXOP_PANEL}
${GUITAR_PANEL}
${BASS_PANEL}
${SUB_PANEL}
${DRONE_PANEL}
${VOX_PANEL}
${LANCET_PANEL}
${HALO_PANEL}
${SIEGE_PANEL}
${SQUALL_PANEL}
${FOUNDRY_PANEL}
${ORACLE_PANEL}
${AURORA_PANEL}
${HELLSINE_PANEL}
${CARTRIDGE_PANEL}
${GLOSS_PANEL}
${CREATURE_PANEL}
${MANIFOLD_PANEL}
${LEVIATHAN_PANEL}
${TRELLIS_PANEL}
${BREATH_PANEL}
        <div class="sq-param-group sq-param-group--silverbox" hidden>
          <div class="sq-field"><label>patch</label><select class="sq-silverbox__tone" title="load a patch: the four sliders, the wave and the accent"></select></div>
          <div class="sq-field"><label>wave</label>
            <select class="p-sbwave" title="the two waveforms. Saw is brighter, square is hollower and sits lower">
              <option value="saw" selected>saw</option><option value="square">square</option>
            </select>
          </div>
          <div class="sq-field"><label>accent</label><input class="p-sbaccent" type="range" min="0" max="1" step="0.01" value="0.6" title="how hard an accented step hits. Accent makes the note louder, forces the filter decay to a fixed 200ms, and charges the accent circuit, so at high resonance consecutive accents pile up into a rising squelch" /></div>
          <div class="sq-field"><label>tune</label><input class="p-sbtune" type="range" min="-50" max="50" step="1" value="0" title="master tuning, in cents" /></div>
        </div>
        <div class="sq-param-group sq-panel sq-param-group--granular" hidden>
          <div class="sq-gran__row">
            <label class="sq-gran__lbl">play</label>
            <select class="p-gplay" title="fixed = every grain reads from one spot; moving = the play head scans through the sample">
              <option value="fixed" selected>fixed</option><option value="moving">moving</option>
            </select>
            <div class="sq-field"><label>speed</label><input class="p-gspeed" type="range" min="-2" max="2" step="0.01" value="1" title="how fast the play head travels through the sample, when play is set to moving. 1 is the sample&#39;s own speed, 0 is frozen, negative runs backwards, up to 2x either way. Pitch is unaffected" /></div>
            <div class="sq-field"><label>pitch</label><input class="p-gpitch" type="range" min="-24" max="24" step="1" value="0" title="transposes every grain, in semitones, up or down two octaves. Independent of speed, so the sample still plays through in the same time" /></div>
          </div>
          <div class="sq-gran__row">
            <label class="sq-gran__lbl">loop</label>
            <select class="p-gloop" title="what the moving play head does at the end of the sample: stop, wrap to the start, or bounce back">
              <option value="none">none</option><option value="fwd" selected>fwd</option><option value="bidir">bidir</option>
            </select>
          </div>
          <div class="sq-gran__row">
            <div class="sq-field"><label>window</label><input class="p-gwindow" type="range" min="0" max="1" step="0.01" value="0.15" title="how far each grain may stray from the play head: the band drawn across the waveform. Narrow reads one instant over and over. At 100% grains come from anywhere in the sample" /></div>
            <div class="sq-field"><label>jitter</label><input class="p-gjitter" type="range" min="0" max="1" step="0.01" value="0.1" title="randomises when each grain fires. At zero the train is perfectly regular and hums a tone at the grain rate. Raise it to break that into texture" /></div>
            <div class="sq-field"><label>detune</label><input class="p-gdetune" type="range" min="0" max="1" step="0.01" value="0" title="random pitch per grain, up to a semitone either way" /></div>
            <div class="sq-field"><label>pan</label><input class="p-gpan" type="range" min="0" max="1" step="0.01" value="0.3" title="random stereo placement per grain. Widens the cloud without changing its tone" /></div>
          </div>
          <div class="sq-gran__row">
            <label class="sq-gran__lbl">pattern</label>
            <select class="p-gpattern" title="sprinkles octave or fifth jumps across the grains">
              <option value="none" selected>none</option><option value="oct">octaves</option><option value="fifth">fifths</option>
            </select>
            <label class="sq-gran__sync" title="lock the grain rate to the tempo instead of the dense slider"><input class="p-gsync" type="checkbox" title="lock the grain rate to the tempo instead of the dense slider" /> sync</label>
          </div>
          <div class="sq-gran__row">
            <label class="sq-gran__lbl">rate</label>
            <select class="p-grate" title="grain rate as a division of the tempo, used while sync is on (dense does nothing then)">
              <option value="1/64">1/64</option><option value="1/32t">1/32T</option><option value="1/32">1/32</option>
              <option value="1/16t">1/16T</option><option value="1/16" selected>1/16</option><option value="1/8t">1/8T</option>
              <option value="1/8">1/8</option><option value="1/4t">1/4T</option><option value="1/4">1/4</option>
              <option value="1/2t">1/2T</option><option value="1/2">1/2</option><option value="1bar">1 bar</option>
              <option value="2bar">2 bar</option><option value="4bar">4 bar</option><option value="8bar">8 bar</option>
            </select>
          </div>
        </div>
        </div><!-- /track-synth-row -->
        <button class="sq-track__solo sq-btn--ghost" aria-pressed="false" title="solo">solo</button>
        <button class="sq-track__mute sq-btn--ghost">mute</button>
        <button class="sq-track__cue sq-btn--ghost" type="button" aria-pressed="false" title="cue: hear this track in the cue output (the transport's cue button), apart from the mix. Muted, it plays in the cue only">cue</button>
        <button class="sq-track__plock sq-btn--ghost" aria-pressed="false" title="p-lock: give this track its own sound in THIS pattern. Normally one sound covers all 32 patterns, so moving the cutoff moves it everywhere. Locked, this pattern keeps its own params, filter, fx, eq, comp and mod settings while the unlocked ones go on sharing the track's. The button belongs to the pattern, so it changes as you move between them. Unlocking hands the sound back but keeps the snapshot, so locking again brings it straight in">p-lock</button>
        <button class="sq-track__clear sq-btn--ghost">clear</button>
        <button class="track-dice sq-icon-btn sq-btn--ghost" data-label="dice" type="button" aria-label="random pattern, drag up or down to set density, left or right to set note length" title="random pattern. Drag up and down for density, left and right for note length"></button>
        <button class="track-euclid sq-icon-btn sq-btn--ghost" data-label="euclid" type="button" aria-pressed="false" aria-label="euclidean rhythm generator" title="euclidean rhythm: N hits spread as evenly as possible over the pattern"></button>
        <button class="track-chance sq-icon-btn sq-btn--ghost" data-label="chance" type="button" aria-pressed="false" aria-label="chance melody generator" title="chance: a part from probabilities. Note lengths, rests, ties, and how likely each of the twelve semitones is"></button>
        <button class="track-weave sq-icon-btn sq-btn--ghost" data-label="weave" type="button" aria-pressed="false" aria-label="weave with another pattern" title="weave: cross this pattern with another track's, live. Their rhythm with these notes, this rhythm with their notes, or taking turns"></button>
        <button class="sq-track__copy sq-btn--ghost" type="button" title="copy this track's current pattern, to paste on any track in any pattern">copy</button>
        <button class="sq-track__paste sq-btn--ghost" type="button" title="paste a copied track pattern here (copy one first)" disabled>paste</button>
        <button class="sq-track__dup sq-btn--ghost" type="button" title="duplicate this track">dup</button>
        <button class="sq-track__remove sq-btn--ghost sq-btn--danger">remove</button>
        <div class="sq-track__oct">
          <button class="track-oct-down sq-btn--ghost" type="button" title="shift every step down an octave">oct −</button>
          <button class="track-oct-up sq-btn--ghost" type="button" title="shift every step up an octave">oct +</button>
          <button class="track-semi-down sq-btn--ghost" type="button" title="shift every step down a semitone">semi −</button>
          <button class="track-semi-up sq-btn--ghost" type="button" title="shift every step up a semitone">semi +</button>
        </div>
        <div class="sq-panel__btn-group">
          <button class="sq-track__roll sq-btn--ghost" aria-pressed="false" title="piano roll: draw, drag and paint this pattern's notes (the piano view's editor, on this track)">roll</button>
          <button class="sq-track__filter sq-btn--ghost" aria-pressed="false" title="filter">filter</button>
          <button class="sq-track__env sq-btn--ghost" aria-pressed="false" title="envelope → cutoff">env</button>
          <button class="sq-track__fx sq-btn--ghost" aria-pressed="false" title="fx rack">fx</button>
          <button class="sq-track__eq sq-btn--ghost" aria-pressed="false" title="5-band eq">eq</button>
          <button class="sq-track__comp sq-btn--ghost" aria-pressed="false" title="compressor + sidechain">comp</button>
          <button class="sq-track__mod sq-btn--ghost" aria-pressed="false">mod</button>
          <button class="track-aut sq-btn--ghost" aria-pressed="false" title="per-step automation">aut</button>
        </div>
      </div>
      <div class="sq-track__midi sq-field" hidden>
        <label>midi out</label>
        <select class="midi-out"></select>
        <label>ch</label>
        <input class="midi-ch" type="number" min="1" max="16" value="1" />
      </div>
      <div class="sq-track__aut-panel" hidden></div>
      <div class="sq-track__roll-panel" hidden></div>
      <!-- The panels shown inline on the track when something in them is on
           (is-live, paramTargets.js). The euclid and chance panels are here too: a
           generator is a card while it is live. One wrapper so they lay out as a grid
           of cards on desktop rather than one panel per line; the modals
           reparent each panel through an anchor at its own position, so the
           wrapper is invisible to them. -->
      <div class="sq-track__live">
      <div class="sq-track__euclid-panel" hidden>
        <div class="sq-euclid__title">euclidean rhythm</div>
        <div class="sq-euclid__viz">
          <svg class="sq-euclid__ring" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"></svg>
          <div class="sq-euclid__readout">
            <div class="sq-euclid__formula"></div>
            <div class="sq-euclid__bits"></div>
            <div class="sq-euclid__hint"></div>
          </div>
        </div>
        <div class="sq-euclid__strip" aria-hidden="true"></div>
        <div class="sq-euclid__ctls">
          <label class="sq-euclid__f" title="how many hits go in the cycle">
            <span>pulses</span>
            <input class="p-eucpulses" type="range" min="0" max="32" step="1" value="4" />
            <output class="sq-euclid__val sq-euclid__val--pulses"></output>
          </label>
          <label class="sq-euclid__f" title="how long the cycle is before it repeats across the track">
            <span>steps</span>
            <input class="p-eucsteps" type="range" min="1" max="32" step="1" value="16" />
            <output class="sq-euclid__val sq-euclid__val--steps"></output>
          </label>
          <label class="sq-euclid__f" title="turn the ring: the same rhythm, landing later">
            <span>rotate</span>
            <input class="p-eucrotate" type="range" min="0" max="31" step="1" value="0" />
            <output class="sq-euclid__val sq-euclid__val--rotate"></output>
          </label>
        </div>
        <div class="sq-euclid__opts">
          <label title="hold each hit until the next one instead of a one-step gate">gate <select class="sq-euclid__gate">
            <option value="short">short</option>
            <option value="legato">legato</option>
          </select></label>
          <label title="louder on the beat, quieter off it"><input class="sq-euclid__accent" type="checkbox" checked /> accent the beat</label>
        </div>
        <div class="sq-euclid__actions">
          <label class="sq-euclid__live" title="generate this track's rhythm live instead of playing the written steps. Nothing is written, so pulses, steps and rotate can take an LFO, an automation lane or a macro pad. Switch it off and the pattern is exactly as you left it. The step grid shows what is generated and goes read-only while this is on"><input class="sq-euclid__on" type="checkbox" /> live</label>
          <button class="sq-euclid__write sq-btn--ghost" type="button" title="print this rhythm into the pattern as ordinary steps, replacing what is there. Hits landing on an existing note keep its pitch">write to pattern</button>
        </div>
      </div>
      <div class="sq-track__weave-panel" hidden>
        <div class="sq-euclid__title">weave: cross two patterns</div>
        <div class="sq-weave__ctls">
          <label title="the track whose pattern this one is crossed with">with <select class="sq-weave__with"></select></label>
          <label title="which of its patterns. The one playing follows it as it moves on">pattern <select class="sq-weave__slot"></select></label>
          <label title="what each side gives">how <select class="sq-weave__rule"></select></label>
        </div>
        <div class="sq-weave__says" aria-live="polite"></div>
        <div class="sq-euclid__actions">
          <label class="sq-euclid__live" title="play the weave instead of the written steps. Nothing is written, so switch it off and the pattern is as you left it"><input class="sq-weave__on" type="checkbox" /> live</label>
          <button class="sq-weave__write sq-btn--ghost" type="button" title="print the weave into this pattern as ordinary steps, replacing what is there">write to pattern</button>
        </div>
      </div>
      <div class="sq-track__chance-panel" hidden>
        <div class="sq-chance__head">
          <div class="sq-chance__title">chance: a part from probabilities</div>
          <div class="sq-chance__actions">
            <label class="sq-chance__live" title="generate this track's part live, rhythm and pitches both, instead of playing the written steps. Nothing is written, so note value, variation, legato, rest and the two range knobs can take an LFO, an automation lane or a macro pad. Switch it off and the pattern is exactly as you left it. The step grid shows what is generated and goes read-only. A track has one rhythm source, so this switches the euclid ring off"><input class="sq-chance__on" type="checkbox" /> live</label>
            <button class="sq-chance__write sq-btn--ghost" type="button" title="print this throw into the pattern as ordinary steps, pitches and all, replacing what is there">write to pattern</button>
          </div>
        </div>
        <div class="sq-chance__roll" aria-hidden="true"></div>
        <div class="sq-chance__readout">
          <div class="sq-chance__summary"></div>
          <div class="sq-chance__hint"></div>
        </div>

        <section class="sq-chance__block" aria-label="rhythm">
          <div class="sq-chance__sec">
            <span class="sq-chance__sec-t">rhythm</span>
            <span class="sq-chance__throws"><button class="sq-chance__prev-r sq-btn--ghost" type="button" title="back to the rhythm throw before this one, and hold it. Throws the section moved on to by itself are here too" aria-label="previous rhythm throw" disabled>‹</button><button class="sq-chance__dice-r sq-btn--ghost" type="button" title="throw the rhythm dice: new values for the note lengths, the rests and the ties. The throw is held, so the part repeats">roll</button><button class="sq-chance__next-r sq-btn--ghost" type="button" title="forward to the next rhythm throw" aria-label="next rhythm throw" disabled>›</button><span class="sq-chance__pos sq-chance__pos-r"></span></span>
          </div>
          <div class="sq-chance__ctls">
          <label class="sq-chance__f" title="the base rhythm, 1/1 down to 1/32 including the triplets. This is the grid the rest of the section varies">
            <span>note value</span>
            <input class="p-chnnote" type="range" min="0" max="7" step="1" value="4" />
            <output class="sq-chance__val sq-chance__val--note"></output>
          </label>
          <label class="sq-chance__f" title="how often another note length turns up instead of the base one, and how far from it. Off in the middle, left for longer values, right for shorter">
            <span>variation</span>
            <input class="p-chnvar" type="range" min="-1" max="1" step="0.01" value="0" />
            <output class="sq-chance__val sq-chance__val--var"></output>
          </label>
          <label class="sq-chance__f" title="how likely a note is to tie to the one before instead of gating again. All the way up nothing re-gates and you get one held note">
            <span>legato</span>
            <input class="p-chnleg" type="range" min="0" max="1" step="0.01" value="0" />
            <output class="sq-chance__val sq-chance__val--leg"></output>
          </label>
          <label class="sq-chance__f" title="how likely a note is to be dropped for a rest. All the way up, silence">
            <span>rest</span>
            <input class="p-chnrest" type="range" min="0" max="1" step="0.01" value="0" />
            <output class="sq-chance__val sq-chance__val--rest"></output>
          </label>
        </div>
          <div class="sq-chance__foot">
            <span class="sq-chance__opts">
              <label title="let variation reach the triplet values (1/4T, 1/8T). The grid is sixteenths, so they play as a ratcheted step: three notes evenly across the space"><input class="sq-chance__trips" type="checkbox" /> triplets</label>
              <label title="let variation reach 1/32 notes: one step, struck twice"><input class="sq-chance__x32" type="checkbox" /> 1/32s</label>
            </span>
            <label class="sq-chance__free" title="how long a rhythm throw is held: hold keeps the one playing until you roll, every pass is a fresh throw each time the window comes round, so the rhythm never repeats, and the counts in between let a phrase repeat that many times before a new one"><span>new throw</span><select class="sq-chance__rrep" aria-label="rhythm: new throw"><option value="0">hold</option><option value="1">every pass</option><option value="2">every 2 passes</option><option value="4">every 4 passes</option><option value="8">every 8 passes</option><option value="16">every 16 passes</option></select></label>
          </div>
        </section>

        <section class="sq-chance__block" aria-label="melody">
          <div class="sq-chance__sec">
            <span class="sq-chance__sec-t">melody</span>
            <span class="sq-chance__throws"><button class="sq-chance__prev-m sq-btn--ghost" type="button" title="back to the melody throw before this one, and hold it. Throws the section moved on to by itself are here too" aria-label="previous melody throw" disabled>‹</button><button class="sq-chance__dice-m sq-btn--ghost" type="button" title="throw the melody dice: new pitches, same rhythm. Separate from the rhythm throw, so a part can repeat its rhythm while the notes keep moving">roll</button><button class="sq-chance__next-m sq-btn--ghost" type="button" title="forward to the next melody throw" aria-label="next melody throw" disabled>›</button><span class="sq-chance__pos sq-chance__pos-m"></span></span>
          </div>
          <div class="sq-chance__keys">
          <label class="sq-chance__key" title="how likely C is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="0" type="range" min="0" max="1" step="0.01" value="1" aria-label="C probability" />
            <span>C</span>
          </label>
          <label class="sq-chance__key is-black" title="how likely C♯ is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="1" type="range" min="0" max="1" step="0.01" value="0" aria-label="C♯ probability" />
            <span>C♯</span>
          </label>
          <label class="sq-chance__key" title="how likely D is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="2" type="range" min="0" max="1" step="0.01" value="0" aria-label="D probability" />
            <span>D</span>
          </label>
          <label class="sq-chance__key is-black" title="how likely D♯ is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="3" type="range" min="0" max="1" step="0.01" value="0.7" aria-label="D♯ probability" />
            <span>D♯</span>
          </label>
          <label class="sq-chance__key" title="how likely E is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="4" type="range" min="0" max="1" step="0.01" value="0" aria-label="E probability" />
            <span>E</span>
          </label>
          <label class="sq-chance__key" title="how likely F is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="5" type="range" min="0" max="1" step="0.01" value="0.6" aria-label="F probability" />
            <span>F</span>
          </label>
          <label class="sq-chance__key is-black" title="how likely F♯ is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="6" type="range" min="0" max="1" step="0.01" value="0" aria-label="F♯ probability" />
            <span>F♯</span>
          </label>
          <label class="sq-chance__key" title="how likely G is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="7" type="range" min="0" max="1" step="0.01" value="0.9" aria-label="G probability" />
            <span>G</span>
          </label>
          <label class="sq-chance__key is-black" title="how likely G♯ is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="8" type="range" min="0" max="1" step="0.01" value="0" aria-label="G♯ probability" />
            <span>G♯</span>
          </label>
          <label class="sq-chance__key" title="how likely A is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="9" type="range" min="0" max="1" step="0.01" value="0" aria-label="A probability" />
            <span>A</span>
          </label>
          <label class="sq-chance__key is-black" title="how likely A♯ is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="10" type="range" min="0" max="1" step="0.01" value="0.5" aria-label="A♯ probability" />
            <span>A♯</span>
          </label>
          <label class="sq-chance__key" title="how likely B is to turn up. A probability, not a switch, so half height means half as often. One raised fader on its own is certain wherever it sits">
            <input class="sq-chance__pc" data-pc="11" type="range" min="0" max="1" step="0.01" value="0" aria-label="B probability" />
            <span>B</span>
          </label>
        </div>
          <div class="sq-chance__foot">
            <span class="sq-chance__opts">
              <button class="sq-chance__scale sq-btn--ghost" type="button" title="write the session's active scale into the twelve probabilities, root loudest. Until a fader is touched they already follow the active scale; this freezes them so a later key change leaves the part alone">set from scale</button>
              <button class="sq-chance__clear-pcs sq-btn--ghost" type="button" title="put every semitone probability back to zero">clear</button>
            </span>
            <label class="sq-chance__free" title="how long a melody throw is held: hold keeps the one playing until you roll, every pass is a new melody each time the window comes round, so the pitches never repeat, and the counts in between let a phrase repeat that many times before a new one"><span>new throw</span><select class="sq-chance__mrep" aria-label="melody: new throw"><option value="0">hold</option><option value="1">every pass</option><option value="2">every 2 passes</option><option value="4">every 4 passes</option><option value="8">every 8 passes</option><option value="16">every 16 passes</option></select></label>
          </div>
          <div class="sq-chance__ctls sq-chance__ctls--range">
            <div class="sq-chance__grp">
            <span class="sq-chance__sec-t">range</span>
            <label class="sq-chance__f" title="the lowest note that can be played. A semitone outside the range cannot turn up, and its fader greys out to say so">
              <span>low</span>
              <input class="p-chnlo" type="range" min="24" max="96" step="1" value="48" />
              <output class="sq-chance__val sq-chance__val--lo"></output>
            </label>
            <label class="sq-chance__f" title="the highest note that can be played. Five octaves above the low note at most">
              <span>high</span>
              <input class="p-chnhi" type="range" min="24" max="96" step="1" value="72" />
              <output class="sq-chance__val sq-chance__val--hi"></output>
            </label>
          </div>
            <div class="sq-chance__grp sq-chance__grp--window">
            <span class="sq-chance__sec-t">window</span>
            <label class="sq-chance__f" title="where the generated window starts. Moving it slides the window without changing its length">
              <span>first</span>
              <input class="p-chnfirst" type="range" min="0" max="31" step="1" value="0" />
              <output class="sq-chance__val sq-chance__val--first"></output>
            </label>
            <label class="sq-chance__f" title="where the generated window ends. The window tiles across the track, so a short one repeats within a long track">
              <span>last</span>
              <input class="p-chnlast" type="range" min="0" max="31" step="1" value="15" />
              <output class="sq-chance__val sq-chance__val--last"></output>
            </label>
          </div>
          </div>
        </section>
      </div>
      <div class="sq-track__filter-panel" hidden>
        <div class="sq-fx__row" data-fx="filter">
          <span class="sq-fx__title">filter (resonant)</span>
          <label class="sq-fx__ctl"><span>type</span><select class="p-filtertype" title="the filter's shape: lowpass keeps what's below the cutoff, highpass what's above it, bandpass a narrow band around it, notch everything but that band; plus eight analog-modeled characters further down the list">
            <option value="lowpass">lowpass</option>
            <option value="highpass">highpass</option>
            <option value="bandpass">bandpass</option>
            <option value="notch">notch</option>
          </select></label>
          <label class="sq-fx__ctl"><span>cut</span><input class="p-cutoff" type="range" min="0" max="1" step="0.001" value="1" /></label>
          <label class="sq-fx__ctl"><span>res</span><input class="p-reson" type="range" min="0" max="1" step="0.01" value="0" /></label>
        </div>
      </div>
      <div class="sq-track__env-panel" hidden>
        <div class="sq-fx__row" data-fx="env">
          <span class="sq-fx__title">envelope (adsr → cutoff)</span>
          <label class="sq-fx__ctl"><span>env</span><input class="p-envamt" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>A</span><input class="p-envatk" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>D</span><input class="p-envdec" type="range" min="0" max="1" step="0.01" value="0.25" /></label>
          <label class="sq-fx__ctl"><span>S</span><input class="p-envsus" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
          <label class="sq-fx__ctl"><span>R</span><input class="p-envrel" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
        </div>
      </div>
      <div class="sq-track__eq-panel" hidden>
        <div class="sq-fx__row" data-fx="eq">
          <span class="sq-fx__title">eq</span>
          <label class="sq-fx__ctl"><span>low</span><input class="p-eq-low" type="range" min="-18" max="18" step="0.5" value="0" /></label>
          <label class="sq-fx__ctl"><span>lo mid</span><input class="p-eq-lomid" type="range" min="-18" max="18" step="0.5" value="0" /></label>
          <label class="sq-fx__ctl"><span>mid</span><input class="p-eq-mid" type="range" min="-18" max="18" step="0.5" value="0" /></label>
          <label class="sq-fx__ctl"><span>hi mid</span><input class="p-eq-himid" type="range" min="-18" max="18" step="0.5" value="0" /></label>
          <label class="sq-fx__ctl"><span>high</span><input class="p-eq-high" type="range" min="-18" max="18" step="0.5" value="0" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>low freq</span><input class="p-eq-lowFreq" type="range" data-scale="log" min="20" max="20000" step="1" value="250" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>lo mid freq</span><input class="p-eq-lomidFreq" type="range" data-scale="log" min="20" max="20000" step="1" value="600" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>lo mid q</span><input class="p-eq-lomidQ" type="range" data-scale="log" min="0.1" max="18" step="0.01" value="1" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>mid freq</span><input class="p-eq-midFreq" type="range" data-scale="log" min="20" max="20000" step="1" value="1200" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>mid q</span><input class="p-eq-midQ" type="range" data-scale="log" min="0.1" max="18" step="0.01" value="0.8" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>hi mid freq</span><input class="p-eq-himidFreq" type="range" data-scale="log" min="20" max="20000" step="1" value="3000" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>hi mid q</span><input class="p-eq-himidQ" type="range" data-scale="log" min="0.1" max="18" step="0.01" value="1" /></label>
          <label class="sq-fx__ctl sq-eq__shape"><span>high freq</span><input class="p-eq-highFreq" type="range" data-scale="log" min="20" max="20000" step="1" value="5000" /></label>
        </div>
      </div>
      <div class="sq-track__comp-panel" hidden>
        <div class="sq-fx__row" data-fx="comp">
          <span class="sq-fx__title">compressor</span>
          <label class="sq-fx__ctl"><span>on</span><input class="comp-enabled" type="checkbox" /></label>
          <label class="sq-fx__ctl"><span>src</span><select class="sq-comp__source"><option value="self">self</option></select></label>
        </div>
        <div class="sq-fx__row" data-fx="comp">
          <span class="sq-fx__title"></span>
          <label class="sq-fx__ctl"><span>thr</span><input class="comp-threshold" type="range" min="-60" max="0" step="1" value="-20" /></label>
          <label class="sq-fx__ctl"><span>ratio</span><input class="comp-ratio" type="range" min="1" max="20" step="0.1" value="4" /></label>
          <label class="sq-fx__ctl"><span>atk</span><input class="comp-attack" type="range" min="0" max="1" step="0.005" value="0.01" /></label>
          <label class="sq-fx__ctl"><span>rel</span><input class="comp-release" type="range" min="0.02" max="2" step="0.01" value="0.2" /></label>
          <label class="sq-fx__ctl"><span>knee</span><input class="comp-knee" type="range" min="0" max="30" step="1" value="6" /></label>
        </div>
      </div>
      <div class="sq-track__fx-panel" hidden>
        <div class="sq-fx__row" data-fx="glide">
          <span class="sq-fx__title">glide</span>
          <label class="sq-fx__ctl"><span>time</span><input class="sq-track__glide" type="range" min="0" max="0.5" step="0.005" value="0" /></label>
        </div>
        <div class="sq-fx__row" data-fx="amp">
          <span class="sq-fx__title">amp</span>
          <label class="sq-fx__ctl" title="output level after the whole chain, to trim back what drive adds. Centre is unity, full is +6dB"><span>out</span><input class="fx-amp-level" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="gain">
          <span class="sq-fx__title">gain</span>
          <label class="sq-fx__ctl" title="a clean gain at this point in the chain: the stages after it are hit harder (fuzz, shaper, cassette sat, crush) or softer. Centre is unity, full is +18dB, left fades down"><span>drive</span><input class="fx-gain-drive" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="vinyl">
          <span class="sq-fx__title">vinyl</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-vinyl-amount" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>warmth</span><input class="fx-vinyl-warmth" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
          <label class="sq-fx__ctl"><span>wow</span><input class="fx-vinyl-wow" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
        </div>
        <div class="sq-fx__row" data-fx="cassette">
          <span class="sq-fx__title">cassette</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-cassette-amount" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>flutter</span><input class="fx-cassette-flutter" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
          <label class="sq-fx__ctl"><span>sat</span><input class="fx-cassette-sat" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
        </div>
        <div class="sq-fx__row" data-fx="fuzz">
          <span class="sq-fx__title">fuzz</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-fuzz-amount" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>drive</span><input class="fx-fuzz-drive" type="range" min="0" max="1" step="0.01" value="0.7" /></label>
          <label class="sq-fx__ctl"><span>tone</span><input class="fx-fuzz-tone" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
          <label class="sq-fx__ctl"><span>level</span><input class="fx-fuzz-level" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="ringmod">
          <span class="sq-fx__title">ring mod</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-ringmod-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>freq</span><input class="fx-ringmod-freq" type="range" min="0" max="1" step="0.01" value="0.35" /></label>
        </div>
        <div class="sq-fx__row" data-fx="shaper">
          <span class="sq-fx__title">shaper</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-shaper-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>pre</span><input class="fx-shaper-preamp" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl"><span>amt</span><input class="fx-shaper-amt" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl"><span>mode</span><select class="fx-shaper-mode">
            <option value="saturate">saturate</option>
            <option value="softclip">soft clip</option>
            <option value="clip">clip</option>
            <option value="serge">serge</option>
            <option value="fold" selected>fold</option>
            <option value="wrap">wrap</option>
          </select></label>
        </div>
        <div class="sq-fx__row" data-fx="crush">
          <span class="sq-fx__title">crush</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-crush-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>bits</span><input class="fx-crush-bits" type="range" min="1" max="16" step="1" value="8" /></label>
          <label class="sq-fx__ctl" title="the sample rate the crusher runs at, 48k down to 250Hz. Anything above half of it folds back down out of tune"><span>rate</span><input class="fx-crush-rate" type="range" min="0" max="1" step="0.005" value="1" /></label>
        </div>
        <div class="sq-fx__row" data-fx="autowah">
          <span class="sq-fx__title">auto-wah</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-autowah-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>sens</span><input class="fx-autowah-sens" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl"><span>range</span><input class="fx-autowah-range" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="chorus">
          <span class="sq-fx__title">chorus</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-chorus-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>rate</span><input class="fx-chorus-rate" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl"><span>depth</span><input class="fx-chorus-depth" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="phaser">
          <span class="sq-fx__title">phaser</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-phaser-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>rate</span><input class="fx-phaser-rate" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
          <label class="sq-fx__ctl"><span>depth</span><input class="fx-phaser-depth" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="pitchshift">
          <span class="sq-fx__title">pitch shift</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-pitchshift-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>semi</span><input class="fx-pitchshift-semi" type="range" min="-12" max="12" step="1" value="0" /></label>
        </div>
        <div class="sq-fx__row" data-fx="vocoder">
          <span class="sq-fx__title">vocoder</span>
          <label class="sq-fx__ctl" title="how much of the vocoder is in the signal. The track's sound is the voice; the stage makes the carrier it speaks through"><span>wet</span><input class="fx-vocoder-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="the carrier: a saw (the classic), a pulse (hollower, buzzier), noise (a whisper, no pitch), or another track's sound (pick it in from)"><span>carrier</span><select class="fx-vocoder-carrier">
            <option value="saw" selected>saw</option>
            <option value="pulse">pulse</option>
            <option value="noise">noise</option>
            <option value="track">track</option>
          </select></label>
          <label class="sq-fx__ctl sq-voc__from" title="the track this one speaks through: its sound, after its own filter and fx, is the carrier. Play chords on it"><span>from</span><select class="sq-voc__source"><option value="">pick a track</option></select></label>
          <label class="sq-fx__ctl sq-voc__from" title="take the carrier track out of the mix, so it is heard through this vocoder only"><span>hide it</span><input class="sq-voc__hide" type="checkbox" /></label>
          <label class="sq-fx__ctl sq-voc__notes" title="where the carrier's pitch comes from. follow: the notes this track plays, chords included. fixed: one note, C3 moved by pitch, which is what a drum loop or a bus wants"><span>notes</span><select class="fx-vocoder-notes">
            <option value="follow" selected>follow</option>
            <option value="fixed">fixed</option>
          </select></label>
          <label class="sq-fx__ctl" title="the carrier moved up or down, two octaves either way; the middle is no change"><span>pitch</span><input class="fx-vocoder-pitch" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="the carrier's bands against the voice's, an octave either way: a bigger or a smaller mouth"><span>formant</span><input class="fx-vocoder-formant" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="how narrow the sixteen bands are: low is smooth, high rings on single harmonics"><span>sharp</span><input class="fx-vocoder-sharp" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
          <label class="sq-fx__ctl" title="how long each band holds after the voice lets go: short is crisp speech, long smears into a pad"><span>release</span><input class="fx-vocoder-release" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
          <label class="sq-fx__ctl" title="how much of the voice's own top passes straight through, for the consonants a pitched carrier cannot say"><span>hiss</span><input class="fx-vocoder-hiss" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
          <label class="sq-fx__ctl" title="a second oscillator a note, this far out of tune; zero is one"><span>detune</span><input class="fx-vocoder-detune" type="range" min="0" max="1" step="0.01" value="0.25" /></label>
        </div>
        <div class="sq-fx__row" data-fx="repeat">
          <span class="sq-fx__title">beat repeat</span>
          <label class="sq-fx__ctl" title="how much of the repeat is in the signal: all the way is an insert (a repeat replaces the beat), less mixes it over"><span>wet</span><input class="fx-repeat-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="repeat: capture a slice where it fires and repeat it (a beat repeat). slice: cut the track into slices as it plays and swap them for others from the window before (a live slicer)"><span>mode</span><select class="fx-repeat-mode">
            <option value="repeat" selected>repeat</option>
            <option value="slice">slice</option>
          </select></label>
          <label class="sq-fx__ctl" title="repeat: how often it fires on its step. slice: how often a slice is swapped. The same song makes the same choices every time"><span>chance</span><input class="fx-repeat-chance" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="repeat: how often a repeat may fire, 4 to 64 steps. slice: the window the swapped slices come from"><span>every</span><input class="fx-repeat-interval" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="where in the interval a repeat fires (repeat only)"><span>offset</span><input class="fx-repeat-offset" type="range" min="0" max="1" step="0.01" value="0.75" /></label>
          <label class="sq-fx__ctl" title="how long a repeat, or a swapped run of slices, holds, 1 to 32 steps"><span>gate</span><input class="fx-repeat-gate" type="range" min="0" max="1" step="0.01" value="0.33" /></label>
          <label class="sq-fx__ctl" title="the slice: what is captured and repeated, or what the track is cut into, 1/64 to a bar, triplets included"><span>grid</span><input class="fx-repeat-grid" type="range" min="0" max="1" step="0.01" value="0.33" /></label>
          <label class="sq-fx__ctl" title="repeat: how far each trigger's grid wanders from the knob. slice: how many swapped slices play backwards"><span>vary</span><input class="fx-repeat-vary" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="repeat: each repeat moves this far, 24 semitones down to 24 up, so a roll falls like a tape stopping or climbs. slice: swapped slices are transposed this far. The middle is no change"><span>pitch</span><input class="fx-repeat-pitch" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="repeat: each repeat this much quieter. slice: each swapped slice chopped this much shorter"><span>decay</span><input class="fx-repeat-decay" type="range" min="0" max="1" step="0.01" value="0" /></label>
        </div>
        <div class="sq-fx__row" data-fx="fuzzgun">
          <span class="sq-fx__title">fuzz gun</span>
          <label class="sq-fx__ctl" title="how much of the gun is in the signal: all the way is the shots alone, silence between them"><span>wet</span><input class="fx-fuzzgun-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="which shots fire, counted from the bar: steady fires every one, gallop is one and a rest then two, double and triple fire in bursts, pulse every other one, stagger a broken eight"><span>pattern</span><select class="fx-fuzzgun-pattern">
            <option value="steady" selected>steady</option>
            <option value="gallop">gallop</option>
            <option value="double">double</option>
            <option value="triple">triple</option>
            <option value="pulse">pulse</option>
            <option value="stagger">stagger</option>
          </select></label>
          <label class="sq-fx__ctl" title="how long a shot is, 1/64 to a quarter, on the sequencer's grid"><span>rate</span><input class="fx-fuzzgun-rate" type="range" min="0" max="1" step="0.01" value="0.17" /></label>
          <label class="sq-fx__ctl" title="how much of each shot is open: short is a stutter, all the way is a wall of fuzz"><span>gate</span><input class="fx-fuzzgun-gate" type="range" min="0" max="1" step="0.01" value="0.55" /></label>
          <label class="sq-fx__ctl" title="how hard the fuzz is driven; the level holds, the grit grows"><span>fuzz</span><input class="fx-fuzzgun-fuzz" type="range" min="0" max="1" step="0.01" value="0.7" /></label>
          <label class="sq-fx__ctl" title="how much of the fuzz is the rectified octave up"><span>octave</span><input class="fx-fuzzgun-octave" type="range" min="0" max="1" step="0.01" value="0.35" /></label>
          <label class="sq-fx__ctl" title="how far above the tone each shot's resonant filter starts before it falls: the pew"><span>zap</span><input class="fx-fuzzgun-zap" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="how fast the zap falls, 4ms to 0.4s"><span>sweep</span><input class="fx-fuzzgun-sweep" type="range" min="0" max="1" step="0.01" value="0.35" /></label>
          <label class="sq-fx__ctl" title="a ring modulator falling with the zap: the laser"><span>laser</span><input class="fx-fuzzgun-laser" type="range" min="0" max="1" step="0.01" value="0.2" /></label>
          <label class="sq-fx__ctl" title="where the zap lands: dark to open"><span>tone</span><input class="fx-fuzzgun-tone" type="range" min="0" max="1" step="0.01" value="0.6" /></label>
          <label class="sq-fx__ctl" title="how many shots go astray: skipped, and the zap of the rest wobbling. The same song misses the same shots"><span>spray</span><input class="fx-fuzzgun-spray" type="range" min="0" max="1" step="0.01" value="0" /></label>
        </div>
        <div class="sq-fx__row" data-fx="prism">
          <span class="sq-fx__title">prism</span>
          <div class="sq-prism">
          <div class="sq-prism__top">
            <label class="sq-fx__ctl" title="how much of the whole console is in the signal"><span>wet</span><input class="fx-prism-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
            <label class="sq-fx__ctl sq-prism__pick" title="how the four modules are wired. split: each one works on the input by itself, side by side, and what they did is added up. chain: each feeds the next (character, movement, diffusion, texture), so the echo repeats the fuzz and the tape wears all of it down"><span>modules run</span><select class="fx-prism-route">
            <option value="split" selected>side by side</option>
            <option value="chain">in a chain</option>
          </select></label>
          </div>
          <div class="sq-prism__mod" data-mod="char">
            <span class="sq-prism__n" aria-hidden="true">1</span>
            <label class="sq-fx__ctl sq-prism__pick" title="character: drive (a mid-humped overdrive), sweeten (a little compression and air), fuzz (gated, the gate set by sens), howl (a resonant band fed back, following the playing), swell (every note fades in)"><span>character</span><select class="fx-prism-charmode">
            <option value="drive" selected>drive</option>
            <option value="sweeten">sweeten</option>
            <option value="fuzz">fuzz</option>
            <option value="howl">howl</option>
            <option value="swell">swell</option>
          </select></label>
            <label class="sq-fx__ctl" title="how much character: drive and fuzz gain, howl feedback, swell time. 0 takes the module out"><span>amount</span><input class="fx-prism-char" type="range" min="0" max="1" step="0.01" value="0.25" /></label>
          </div>
          <div class="sq-prism__mod" data-mod="move">
            <span class="sq-prism__n" aria-hidden="true">2</span>
            <label class="sq-fx__ctl sq-prism__pick" title="movement: doubler (a second player just behind), vibrato, phaser, tremolo (sine to square as it deepens), pitch (a harmony voice)"><span>movement</span><select class="fx-prism-movemode">
            <option value="doubler" selected>doubler</option>
            <option value="vibrato">vibrato</option>
            <option value="phaser">phaser</option>
            <option value="tremolo">tremolo</option>
            <option value="pitch">pitch</option>
          </select></label>
            <label class="sq-fx__ctl" title="how much movement: its depth. On pitch, which interval: an octave down at the bottom through a fourth, a fifth, up to an octave up"><span>amount</span><input class="fx-prism-move" type="range" min="0" max="1" step="0.01" value="0.3" /></label>
            <label class="sq-fx__ctl" title="the movement module's speed, 0.05 to 12Hz"><span>rate</span><input class="fx-prism-rate" type="range" min="0" max="1" step="0.01" value="0.35" /></label>
          </div>
          <div class="sq-prism__mod" data-mod="diff">
            <span class="sq-prism__n" aria-hidden="true">3</span>
            <label class="sq-fx__ctl sq-prism__pick" title="diffusion: cascade (ping-pong echoes that smear into a wash), reels (a tape echo), space (a reverb), collage (fragments of the last few seconds, some backwards), reverse (each slice played backwards)"><span>diffusion</span><select class="fx-prism-diffmode">
            <option value="cascade">cascade</option>
            <option value="reels">reels</option>
            <option value="space" selected>space</option>
            <option value="collage">collage</option>
            <option value="reverse">reverse</option>
          </select></label>
            <label class="sq-fx__ctl" title="how much diffusion: its level and its feedback together"><span>amount</span><input class="fx-prism-diff" type="range" min="0" max="1" step="0.01" value="0.35" /></label>
            <label class="sq-fx__ctl" title="the diffusion module's time: echo spacing on cascade and reels, the tail on space, grain size on collage, slice length on reverse"><span>time</span><input class="fx-prism-time" type="range" min="0" max="1" step="0.01" value="0.4" /></label>
          </div>
          <div class="sq-prism__mod" data-mod="tex">
            <span class="sq-prism__n" aria-hidden="true">4</span>
            <label class="sq-fx__ctl sq-prism__pick" title="texture: filter (a resonant lowpass the playing opens), squash (a compressor), cassette (wow, flutter, saturation, hiss), broken (dropouts, stutters, lost bits), interference (a radio band with static)"><span>texture</span><select class="fx-prism-texmode">
            <option value="filter">filter</option>
            <option value="squash">squash</option>
            <option value="cassette" selected>cassette</option>
            <option value="broken">broken</option>
            <option value="interference">interference</option>
          </select></label>
            <label class="sq-fx__ctl" title="how much texture. 0 takes the module out"><span>amount</span><input class="fx-prism-tex" type="range" min="0" max="1" step="0.01" value="0.25" /></label>
          </div>
          <div class="sq-prism__all" title="these three reach across the modules">
            <span class="sq-prism__cap">all</span>
            <label class="sq-fx__ctl" title="a see-saw eq on the way out: left darker, right brighter, flat in the middle"><span>tilt</span><input class="fx-prism-tilt" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
            <label class="sq-fx__ctl" title="how readily the envelope-driven characters answer the playing: swell's trigger, the fuzz gate, howl, the texture filter"><span>sens</span><input class="fx-prism-sens" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
            <label class="sq-fx__ctl" title="slow random wander across everything that moves: the rate, echo times, the harmony's tuning, the tape"><span>drift</span><input class="fx-prism-drift" type="range" min="0" max="1" step="0.01" value="0.2" /></label>
          </div>
          </div>
        </div>
        <div class="sq-fx__row" data-fx="nam">
          <span class="sq-fx__title">nam amp</span>
          <span class="sq-nam__file"><select class="sq-nam__pick" aria-label="amp" title="seqbaby's own amps, ready to play. Picking one also puts a cab after it if there is none. Or load a capture of your own"><option value="">pick an amp…</option></select><button type="button" class="sq-nam__load sq-btn--ghost" title="load a Neural Amp Modeler capture (.nam) from your computer: an amp or pedal someone trained, yours or one shared with you. WaveNet (standard, lite, feather, nano), LSTM and Linear captures play">load .nam</button><span class="sq-nam__name">no capture loaded</span><button type="button" class="sq-nam__clear sq-btn--ghost" title="unload the capture: the stage passes its input again" hidden>unload</button></span>
          <label class="sq-fx__ctl" title="how much of the capture is in the signal: all the way is the amp alone"><span>wet</span><input class="fx-nam-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="how hard the signal hits the capture, \u00b124dB: more is more drive, as turning up the guitar into the amp"><span>input</span><input class="fx-nam-input" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="the level after the capture, \u00b124dB"><span>output</span><input class="fx-nam-output" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="a noise gate keyed on the input: off at the bottom, then a threshold from -100 to -20dB. A high-gain capture hisses without one"><span>gate</span><input class="fx-nam-gate" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl" title="a low shelf at 150Hz after the capture, \u00b112dB"><span>bass</span><input class="fx-nam-bass" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="a bell at 600Hz after the capture, \u00b112dB"><span>mid</span><input class="fx-nam-mid" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="a high shelf at 2.5kHz after the capture, \u00b112dB"><span>treble</span><input class="fx-nam-treble" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl" title="the speaker after the capture. A capture of an amp alone (most are) needs one, or it sounds fizzy; a full-rig capture already has its cab, so leave this off. The built-in cabs are the guitar's and bass's own; IR file plays an impulse response you load"><span>cab</span><select class="fx-nam-cab"><option value="off" selected>off</option><option value="4x12">4x12</option><option value="2x12">2x12</option><option value="1x12">1x12</option><option value="1x8">1x8</option><option value="b8x10">bass 8x10</option><option value="b4x10">bass 4x10</option><option value="b1x15">bass 1x15</option><option value="b2x12">bass 2x12</option><option value="file">IR file</option></select></label>
          <label class="sq-fx__ctl sq-nam__cabctl" title="where the mic sits on the speaker: the middle leaves the cab as it is, down moves it toward the cone's edge (darker, the top rolled off), up to the centre (brighter, more bite)"><span>mic</span><input class="fx-nam-mic" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
          <label class="sq-fx__ctl sq-nam__cabctl" title="how much of the cab: all the way is the cab alone, less blends the capture without it back in"><span>blend</span><input class="fx-nam-cabmix" type="range" min="0" max="1" step="0.01" value="1" /></label>
          <span class="sq-nam__file sq-nam__irfile"><button type="button" class="sq-nam__irload sq-btn--ghost" title="load a cab impulse response (.wav) for the cab select's IR file: up to half a second is kept">load IR</button><span class="sq-nam__irname">no IR loaded</span></span>
          <label class="sq-fx__ctl" title="normalize: bring the capture to -18dB by the loudness its file states, so a hot fuzz and a quiet clean amp sit at the same level"><span>norm</span><select class="fx-nam-norm"><option value="on" selected>on</option><option value="off">off</option></select></label>
        </div>
        <div class="sq-fx__row" data-fx="pan">
          <span class="sq-fx__title">pan</span>
          <label class="sq-fx__ctl" title="where in the stereo field, at this point in the chain: left, centre, right. An LFO on it is an auto-pan"><span>pos</span><input class="fx-pan-pos" type="range" min="0" max="1" step="0.01" value="0.5" /></label>
        </div>
        <div class="sq-fx__row" data-fx="delay">
          <span class="sq-fx__title">delay</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-delay-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>time</span><input class="fx-delay-time" type="range" min="0.05" max="1" step="0.005" value="0.375" /></label>
          <label class="sq-fx__ctl"><span>fbk</span><input class="fx-delay-fbk" type="range" min="0" max="0.95" step="0.01" value="0.35" /></label>
          <label class="sq-fx__ctl sq-fx__sync-wrap"><input class="fx-delay-sync" type="checkbox" /><span>sync</span></label>
          <select class="fx-delay-div">
            <option value="1">1/4</option>
            <option value="0.5">1/8</option>
            <option value="0.75">1/8d</option>
            <option value="0.333">1/8t</option>
            <option value="0.25">1/16</option>
            <option value="0.125">1/32</option>
          </select>
        </div>
        <div class="sq-fx__row" data-fx="reverb">
          <span class="sq-fx__title">reverb</span>
          <label class="sq-fx__ctl"><span>wet</span><input class="fx-reverb-wet" type="range" min="0" max="1" step="0.01" value="0" /></label>
          <label class="sq-fx__ctl"><span>decay</span><input class="fx-reverb-decay" type="range" min="0.2" max="8" step="0.1" value="2" /></label>
        </div>
      </div>
      <div class="sq-track__mod-panel" hidden></div>
      </div>
      <div class="sq-steps"></div>
    </section>
  </template>

  <template id="lfo-row-template">
    <div class="sq-lfo__row">
      <label class="sq-lfo__target"></label>
      <label class="sq-lfo__enable">
        <input type="checkbox" class="lfo-on" />
        on
      </label>
      <select class="sq-lfo__shape">
        <option value="sine">sine</option>
        <option value="triangle">triangle</option>
        <option value="sawtooth">saw</option>
        <option value="square">square</option>
        <option value="randsq">rnd square</option>
        <option value="euclid">euclid</option>
      </select>
      <label class="sq-lfo__sync-wrap">
        <input type="checkbox" class="lfo-sync" />
        sync
      </label>
      <div class="sq-field sq-lfo__rate-field">
        <label class="sq-lfo__rate-name">length</label>
        <input class="sq-lfo__rate" type="range" min="0" max="1" step="0.001" value="0.35" title="free-running speed in hz, ignoring the tempo" />
        <input class="sq-lfo__div" type="range" min="0" max="9" step="1" value="3" title="how long one cycle is, counted in beats" />
        <span class="sq-lfo__rate-label">1.00 hz</span>
      </div>
      <div class="sq-field sq-lfo__amt-field">
        <label>amount</label>
        <input class="lfo-depth" type="range" min="0" max="1" step="0.01" value="0.5" />
        <span class="sq-lfo__depth-line">
          <span class="sq-lfo__depth-label">0.50</span>
          <label class="sq-lfo__bip" title="bipolar: the modulation swings either side of where the knob sits. Switch it off and it only lifts the parameter above the knob, never below, with the same peak-to-peak either way. Waveforms start bipolar, a euclid ring unipolar">
            <input type="checkbox" class="lfo-bip" />
            <span aria-hidden="true">±</span>
          </label>
        </span>
      </div>
      <div class="sq-field sq-lfo__phase-field">
        <label>phase</label>
        <input class="lfo-phase" type="range" min="0" max="1" step="0.005" value="0" title="where in its cycle the shape starts. A quarter turn between two lfos at the same rate is a circular pan, half a turn is the same sweep inverted. On the euclid ring the cycle is one step, so this nudges taps off the grid where rotate moves whole steps" />
        <span class="sq-lfo__depth-line">
          <span class="sq-lfo__phase-label">0°</span>
          <label class="sq-lfo__bip sq-lfo__retrig" title="retrigger: every note on this track starts the cycle again, from the phase. Off, the lfo runs on across the notes. An fx bus has no notes, so nothing restarts there">
            <input type="checkbox" class="lfo-retrig" />
            retrig
          </label>
        </span>
      </div>
      <button class="sq-lfo__remove sq-btn--ghost" type="button" title="remove this modulation">×</button>
      <div class="sq-lfo__euc" hidden>
        <span class="sq-lfo__euc-bits" aria-hidden="true"></span>
        <label class="sq-lfo__euc-f" title="how many taps go in the cycle">
          <span>pulses</span>
          <input class="sq-lfo__euc-pulses" type="range" min="0" max="32" step="1" value="4" />
          <output class="sq-lfo__euc-val"></output>
        </label>
        <label class="sq-lfo__euc-f" title="how many steps the cycle is before it repeats. The rate above is the step rate, so 1/16 with 8 steps is a half-bar cycle">
          <span>steps</span>
          <input class="sq-lfo__euc-steps" type="range" min="1" max="32" step="1" value="8" />
          <output class="sq-lfo__euc-val"></output>
        </label>
        <label class="sq-lfo__euc-f" title="turn the ring: the same rhythm, landing later">
          <span>rotate</span>
          <input class="sq-lfo__euc-rotate" type="range" min="0" max="31" step="1" value="0" />
          <output class="sq-lfo__euc-val"></output>
        </label>
        <label class="sq-lfo__euc-f" title="0 holds each tap for its whole step, which is a gate. Turn it up and the tap falls away instead, a pluck">
          <span>decay</span>
          <input class="sq-lfo__euc-decay" type="range" min="0" max="1" step="0.01" value="0.4" />
          <output class="sq-lfo__euc-val"></output>
        </label>
      </div>
    </div>
  </template>

  <!-- iOS audio session unlock: play() on this element inside a user gesture
       switches Safari from "ambient" (ringer-controlled, silenced when the
       side switch is on silent) to "playback" mode, which routes AudioContext
       output through the regular media volume and ignores the ringer switch.
       The element loops a 1-second silent WAV generated at runtime (see
       initSilentAudioLoop in js/main.js) — looping keeps the audio session
       continuously active, which prevents iOS from quietly deactivating the
       renderer between the unlock tap and the first transport hit. Without an
       active session, ctx.state reads "running" but no samples are emitted
       until something forces a session re-eval (e.g., tab switch). -->
  <audio id="ios-audio-unlock" playsinline preload="auto" loop></audio>
`;
