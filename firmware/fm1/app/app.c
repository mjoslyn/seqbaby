/* SPDX-License-Identifier: MPL-2.0
 * seqbaby's controller firmware for the M-VAVE FM-1.
 *
 * A thin panel, both ways. Every control sends its own event, unchanged, and
 * what the lights and the screen show is whatever seqbaby last said they show:
 * the studio in the browser (public/js/fm1.js) decides what a key, a button or
 * an encoder MEANS, so a new mode there needs no new firmware here. proto.h is
 * the wire.
 *
 * Without seqbaby (no HELLO for SQ_HOST_TIMEOUT_MS) the panel shows itself: a
 * held key or button lights, and the screen says how to connect. The controls
 * keep sending, so it is still a plain MIDI controller to anything else.
 *
 * It also carries one instrument, a prototype: the studio's hexop (dsp/hexop.c).
 * Alone, the keys play it and PRESETS picks its voice. With seqbaby, it plays
 * the notes seqbaby sends, on the patch seqbaby sends. The screen (alone) and
 * HELLO_ACK (to seqbaby) say what it costs: the audio load, late blocks.
 *
 * On fm1-base (felucca-bsp): the platform owns the panel scan, the screen, USB
 * MIDI and the update path. The panel's half is after fm1-ctrl's app.c
 * (johnskiller, MPL-2.0).
 */
#include "fastmath.h"
#include "dsp/hexop.h"

#define KEY_VEL_DEF 100u
#define VOICE_LEVEL 0.5f               /* a full chord sits under the output's ceiling */
#define MASTER_WIN      8
#define MASTER_DEADBAND 24               /* raw counts of 4096: a still hand sends nothing */

static struct {
    uint32_t keys, btn;                  /* held at the last look */
    uint32_t led[4];                     /* what plat_lights was last told (0xFFFFFFFF: nothing yet) */
    int32_t  master_last;
    int32_t  master_hist[MASTER_WIN];
    int32_t  master_n;
    uint32_t master_i;
    uint32_t preset;                     /* alone: the voice PRESETS is on */
    uint32_t stat, stat_at;              /* alone: the load last drawn, and when */
} ctl;

/* what seqbaby said */
static struct {
    int      on;                         /* a HELLO came inside the timeout */
    uint32_t at;                         /* when the last frame of ours came */
    uint32_t session;                    /* the USB connection it came on */
    uint32_t btn, keys, dbtn, dkeys;     /* the lights */
    char     text[SQ_NSLOT][SQ_TEXT_MAX + 1u];
    uint8_t  col[SQ_NSLOT];
    uint8_t  knob[NE];
    uint8_t  step[SQ_STEPS_MAX];
    uint8_t  nsteps, head, page;
} host;

/* the screen's bands: each drawn again when what it shows changed */
enum { R_HEAD, R_STATE, R_KNOB_A, R_KNOB_B, R_STEPS, R_FOOT, R_N };
#define R_ALL ((1u << R_N) - 1u)
static uint32_t dirty;

/* ------------------------------------------------------------- panel -> out --- */
static void out3(uint32_t st, uint32_t d1, uint32_t d2)
{
    plat_midi_send(0x03u | st << 8 | d1 << 16 | d2 << 24, TO_USB);
}

static void scan_keys(void)
{
    uint32_t now = plat_keys() & ((1u << NKEYS) - 1u), i, changed = now ^ ctl.keys;
    if (!changed)
        return;
    for (i = 0; i < NKEYS; i++)
        if (changed >> i & 1u) {
            if (now >> i & 1u) {
                uint32_t vel = touch_vel(i);
                vel = vel ? vel : KEY_VEL_DEF;
                out3(0x90u, SQ_KEY_NOTE0 + i, vel);
                if (!host.on)            /* alone, the keys play the voice */
                    hx_post(SQ_KEY_NOTE0 + i, vel);
            } else {
                out3(0x80u, SQ_KEY_NOTE0 + i, 0u);
                if (!host.on)
                    hx_post(SQ_KEY_NOTE0 + i, 0u);
            }
        }
    ctl.keys = now;
}

static void scan_buttons(void)
{
    uint32_t now = plat_buttons() & ((1u << NB) - 1u), i, changed = now ^ ctl.btn;
    if (!changed)
        return;
    for (i = 0; i < NB; i++)
        if (changed >> i & 1u)
            out3(0xB0u, SQ_BTN_CC0 + i, (now >> i & 1u) ? 127u : 0u);
    ctl.btn = now;
}

static void scan_encoders(void)
{
    uint32_t i;
    for (i = 0; i < NE; i++) {
        int32_t d = plat_enc((int)i), left = d < 0 ? -d : d, sign = d < 0 ? -1 : 1;
        if (d && i == 2u && !host.on) {  /* alone, PRESETS picks the voice */
            uint32_t n = hx_npreset();
            ctl.preset = (uint32_t)(((int32_t)ctl.preset + d) % (int32_t)n + (int32_t)n) % n;
            hx_preset(ctl.preset);
            dirty = R_ALL;
        }
        while (left > 0) {               /* one CC carries +-63 */
            int32_t n = left > 63 ? 63 : left;
            out3(0xB0u, SQ_ENC_CC0 + i, (uint32_t)(64 + sign * n));
            left -= n;
        }
    }
}

/* MASTER: the median of the last frames (the pot throws a wild reading now and
 * then), and a dead band against the value last sent, so slow drift cannot walk
 * past it a count at a time. fm1-ctrl's, where the reasons are measured. */
static void scan_master(void)
{
    int32_t win[MASTER_WIN], adc, d, t, i, j, n;
    uint32_t v;
    ctl.master_hist[ctl.master_i] = (int32_t)plat_master();
    if (++ctl.master_i >= MASTER_WIN)
        ctl.master_i = 0;
    if (ctl.master_n < (int32_t)MASTER_WIN)
        ctl.master_n++;
    n = ctl.master_n;
    for (i = 0; i < n; i++)
        win[i] = ctl.master_hist[i];
    for (i = 1; i < n; i++) {
        t = win[i];
        for (j = i; j > 0 && win[j - 1] > t; j--)
            win[j] = win[j - 1];
        win[j] = t;
    }
    adc = win[n / 2];
    if (adc < 0) adc = 0;
    if (ctl.master_last >= 0) {
        d = adc - ctl.master_last;
        if (d < MASTER_DEADBAND && d > -MASTER_DEADBAND)
            return;
    }
    ctl.master_last = adc;
    v = (uint32_t)adc >> 5;              /* 0..4096 -> 0..128 */
    out3(0xB0u, SQ_MASTER_CC, v > 127u ? 127u : v);
}

/* --------------------------------------------------------------- host -> in --- */
static uint32_t clamp7(uint32_t v) { return v > 127u ? 127u : v; }

static uint32_t bits7(const uint8_t *p, uint32_t n)      /* n bytes of 7 bits, low first */
{
    uint32_t v = 0, i;
    for (i = 0; i < n; i++)
        v |= (uint32_t)(p[i] & 0x7Fu) << (7u * i);
    return v;
}

static uint32_t slot_region(uint32_t slot)
{
    if (slot <= SQ_SLOT_INFO || slot == SQ_SLOT_ENGINE) return 1u << R_HEAD;
    if (slot <= SQ_SLOT_STATE) return 1u << R_STATE;
    if (slot == SQ_SLOT_FOOT) return 1u << R_FOOT;
    {
        uint32_t e = slot >= SQ_SLOT_VALUE0 ? slot - SQ_SLOT_VALUE0 : slot - SQ_SLOT_NAME0;
        return e < 3u ? 1u << R_KNOB_A : 1u << R_KNOB_B;
    }
}

static void host_reset(void)
{
    uint32_t i;
    host.btn = host.keys = host.dbtn = host.dkeys = 0;
    for (i = 0; i < SQ_NSLOT; i++) {
        host.text[i][0] = 0;
        host.col[i] = SQ_COL_GRAY;
    }
    for (i = 0; i < NE; i++)
        host.knob[i] = SQ_KNOB_NONE;
    host.nsteps = 0;
    host.head = host.page = SQ_NONE;
}

/* A frame from the computer, the bytes between F0 and F7. 1: ours. Main loop. */
int app_sysex(const uint8_t *p, uint32_t n)
{
    uint8_t ack[] = {0xF0u, SQ_ID0, SQ_ID1, SQ_ID2, SQ_CMD_HELLO_ACK,
                     SQ_PROTO, SQ_FW_MAJOR, SQ_FW_MINOR, 0u, 0u, 0u, 0xF7u};
    const uint8_t *b;
    uint32_t i;
    if (n < 4u || p[0] != SQ_ID0 || p[1] != SQ_ID1 || p[2] != SQ_ID2)
        return 0;
    b = p + 4;
    n -= 4u;
    if (!host.on || host.session != plat_usb_session()) {
        host_reset();                    /* a new seqbaby: nothing of the last one's stays */
        host.on = 1;
        host.session = plat_usb_session();
        hx_post(HX_ALL_OFF, 0u);         /* the keys' notes are seqbaby's to play now */
        dirty = R_ALL;
    }
    host.at = plat_ms();
    switch (p[3]) {
    case SQ_CMD_HELLO:
        ack[8] = (uint8_t)clamp7(plat_cpu_pct());
        ack[9] = (uint8_t)clamp7(plat_xruns());
        ack[10] = (uint8_t)hx_voices();
        plat_sysex_send(ack, sizeof ack);
        break;
    case SQ_CMD_PATCH:
        if (n >= SQ_PATCH_BYTES)
            hx_patch(b);
        break;
    case SQ_CMD_LEDS:
        if (n < SQ_LEDS_BYTES)
            break;
        host.btn = bits7(b, 3) & ((1u << (NB + 1)) - 1u);
        host.keys = bits7(b + 3, 4) & ((1u << NKEYS) - 1u);
        host.dbtn = bits7(b + 7, 2) & ((1u << NB) - 1u);
        host.dkeys = bits7(b + 9, 4) & ((1u << NKEYS) - 1u);
        break;
    case SQ_CMD_TEXT: {
        uint32_t slot, len;
        if (n < 2u || b[0] >= SQ_NSLOT)
            break;
        slot = b[0];
        len = n - 2u > SQ_TEXT_MAX ? SQ_TEXT_MAX : n - 2u;
        host.col[slot] = b[1] < SQ_NCOL ? b[1] : SQ_COL_GRAY;
        for (i = 0; i < len; i++) {
            uint8_t c = b[2u + i];
            if (c >= 'a' && c <= 'z')
                c = (uint8_t)(c - 32u);  /* the faces are capitals */
            host.text[slot][i] = (char)(c >= 32u && c < 127u ? c : '?');
        }
        host.text[slot][len] = 0;
        dirty |= slot_region(slot);
        break;
    }
    case SQ_CMD_KNOBS:
        if (n < (uint32_t)NE)
            break;
        for (i = 0; i < NE; i++)
            if (host.knob[i] != b[i]) {
                host.knob[i] = b[i];
                dirty |= i < 3u ? 1u << R_KNOB_A : 1u << R_KNOB_B;
            }
        break;
    case SQ_CMD_STEPS: {
        uint32_t cnt;
        if (n < 3u)
            break;
        cnt = b[0] > SQ_STEPS_MAX ? SQ_STEPS_MAX : b[0];
        if (n < 3u + cnt)
            break;
        host.nsteps = (uint8_t)cnt;
        host.head = b[1];
        host.page = b[2];
        for (i = 0; i < cnt; i++)
            host.step[i] = b[3u + i];
        dirty |= 1u << R_STEPS;
        break;
    }
    default:
        break;
    }
    return 1;
}

/* Notes from the computer play the voice. In the render. */
static void midi_in(void)
{
    uint32_t pkt;
    int port;
    while (plat_midi_in(&pkt, &port)) {
        uint32_t st = pkt >> 8 & 0xF0u, d1 = pkt >> 16 & 0x7Fu, d2 = pkt >> 24 & 0x7Fu;
        if (st == 0x90u && d2)
            hx_note_on(d1, d2);
        else if (st == 0x90u || st == 0x80u)
            hx_note_off(d1);
        else if (st == 0xB0u && d1 == SQ_ALL_OFF_CC)
            hx_all_off();
    }
}

static void host_watch(void)
{
    if (host.on && (plat_ms() - host.at > SQ_HOST_TIMEOUT_MS || host.session != plat_usb_session())) {
        host.on = 0;
        hx_post(HX_ALL_OFF, 0u);         /* nobody is left to send the note offs */
        hx_preset(ctl.preset);           /* and the voice is the panel's own again */
        dirty = R_ALL;
    }
}

/* ---------------------------------------------------------------- the LEDs --- */
static void write_leds(void)
{
    uint32_t want[4];
    if (host.on) {
        want[0] = host.btn;
        want[1] = host.keys;
        want[2] = host.dbtn;
        want[3] = host.dkeys;
    } else {                             /* alone: the panel shows what it holds */
        want[0] = ctl.btn;
        want[1] = ctl.keys;
        want[2] = want[3] = 0;
    }
    if (want[0] == ctl.led[0] && want[1] == ctl.led[1] && want[2] == ctl.led[2] && want[3] == ctl.led[3])
        return;
    ctl.led[0] = want[0];
    ctl.led[1] = want[1];
    ctl.led[2] = want[2];
    ctl.led[3] = want[3];
    plat_lights(want[0], want[1], want[2], want[3], 2);
}

/* --------------------------------------------------------------------- UI --- */
static uint16_t colour(uint32_t c)
{
    switch (c) {
    case SQ_COL_DIM: return C_DIM;
    case SQ_COL_AMB: return C_AMB;
    case SQ_COL_HI: return C_HI;
    case SQ_COL_WHITE: return C_WHITE;
    default: return C_GRAY;
    }
}

static void slot_text(int32_t x, int32_t y, const felucca_font_t *f, uint32_t slot)
{
    cv_text(x, y, f, host.text[slot], colour(host.col[slot]));
}

static void slot_right(int32_t right, int32_t y, const felucca_font_t *f, uint32_t slot)
{
    cv_text(right - text_w(f, host.text[slot]), y, f, host.text[slot], colour(host.col[slot]));
}

/* one encoder: its name, its value, a bar under them */
static void knob_cell(int32_t x, int32_t w, uint32_t e)
{
    uint32_t v = host.knob[e];
    slot_text(x + 2, 2, &FONT_XS, SQ_SLOT_NAME0 + e);
    slot_text(x + 2, 17, &FONT_XS, SQ_SLOT_VALUE0 + e);
    if (v == SQ_KNOB_NONE)
        return;
    if (v > 100u) v = 100u;
    cv_rect(x + 2, 36, w - 6, 3, C_LINE);
    if (v)
        cv_rect(x + 2, 36, (int32_t)v * (w - 6) / 100, 3, C_HI);
}

#define STEPS_H 60
static void draw_steps(void)
{
    uint32_t n = host.nsteps, rows = (n + 15u) / 16u, i;
    int32_t ch;
    cv_begin(240, STEPS_H, C_BLACK);
    if (!n) {
        cv_blit(0, 150);
        return;
    }
    ch = STEPS_H / (int32_t)rows - 3;
    if (ch > 24) ch = 24;
    for (i = 0; i < n; i++) {
        int32_t x = 1 + (int32_t)(i % 16u) * 15, y = (int32_t)(i / 16u) * (ch + 3);
        uint32_t s = host.step[i];
        uint16_t c = s == SQ_STEP_ACCENT ? C_HI : s == SQ_STEP_ON ? C_AMB : s == SQ_STEP_TIE ? C_DIM : C_LINE;
        if (!(i & 3u) && s == SQ_STEP_OFF)
            c = C_DIM;                   /* the beats, so the eye can count */
        if (i == host.head)
            c = C_WHITE;
        cv_rect(x, y, 13, ch, c);
        if (i == host.head && s != SQ_STEP_OFF)
            cv_rect(x + 3, y + 3, 7, ch - 6, C_BLACK);
        if (host.page != SQ_NONE && i >= host.page && i < (uint32_t)host.page + 16u)
            cv_rect(x, y + ch + 1, 13, 1, C_GRAY);   /* the sixteen on the keys */
    }
    cv_blit(0, 150);
}

static char *put(char *p, const char *s)
{
    while (*s)
        *p++ = *s++;
    return p;
}

static char *put_n(char *p, uint32_t v)
{
    char t[10];
    int n = 0;
    do {
        t[n++] = (char)('0' + v % 10u);
        v /= 10u;
    } while (v);
    while (n)
        *p++ = t[--n];
    return p;
}

/* what the voice is doing, packed for "did it change" */
static uint32_t voice_stat(void)
{
    return clamp7(plat_cpu_pct()) | clamp7(plat_xruns()) << 7 | hx_voices() << 14 | ctl.preset << 20;
}

/* alone: the voice the keys play, and what it costs */
static void draw_voice(void)
{
    char line[40], *p = line;
    ctl.stat = voice_stat();
    ctl.stat_at = plat_ms();
    cv_begin(240, 36, C_BLACK);
    p = put(p, "KEYS PLAY: ");
    p = put(p, hx_preset_name(ctl.preset));
    *p = 0;
    cv_text((240 - text_w(&FONT_XS, line)) / 2, 2, &FONT_XS, line, C_AMB);
    p = put(line, "CPU ");
    p = put_n(p, plat_cpu_pct());
    p = put(p, "%  VOICES ");
    p = put_n(p, hx_voices());
    p = put(p, "  LATE ");
    p = put_n(p, plat_xruns());
    *p = 0;
    cv_text((240 - text_w(&FONT_XS, line)) / 2, 19, &FONT_XS, line, C_GRAY);
    cv_blit(0, 152);
}

static void draw_idle(void)
{
    lcd_fill(0, 0, 240, 240, C_BLACK);
    draw_text_box(0, 60, 240, &FONT_B, APP_NAME, C_HI, 1);
    draw_text_box(0, 110, 240, &FONT_XS, "OPEN THE STUDIO IN CHROME", C_GRAY, 1);
    draw_text_box(0, 128, 240, &FONT_XS, "AND PRESS FM-1", C_GRAY, 1);
    draw_text_box(0, 200, 240, &FONT_XS, plat_usb_session() ? "USB CONNECTED" : "NO USB", C_DIM, 1);
    draw_voice();
}

static void draw(void)
{
    uint32_t d = dirty, e;
    static int was_on = -1;
    static uint32_t was_usb;
    if (!host.on) {
        if (d || was_on != 0 || was_usb != plat_usb_session()) {
            was_on = 0;
            was_usb = plat_usb_session();
            dirty = 0;
            draw_idle();
        } else if (plat_ms() - ctl.stat_at > 500u && ctl.stat != voice_stat())
            draw_voice();
        return;
    }
    if (was_on != 1) {
        was_on = 1;
        lcd_fill(0, 0, 240, 240, C_BLACK);
        d = R_ALL;
    }
    dirty = 0;
    if (d >> R_HEAD & 1u) {
        cv_begin(240, 30, C_BLACK);
        slot_text(6, 4, &FONT_B, SQ_SLOT_TITLE);
        slot_right(234, 9, &FONT_XS, SQ_SLOT_INFO);
        {   /* the engine, in what the track's name and the info leave */
            char eng[SQ_TEXT_MAX + 1];
            int32_t x = 6 + text_w(&FONT_B, host.text[SQ_SLOT_TITLE]) + 8;
            int32_t room = 234 - text_w(&FONT_XS, host.text[SQ_SLOT_INFO]) - 8 - x;
            uint32_t len = 0;       /* by hand: the device links no strlen */
            while (len < SQ_TEXT_MAX && host.text[SQ_SLOT_ENGINE][len]) {
                eng[len] = host.text[SQ_SLOT_ENGINE][len];
                len++;
            }
            eng[len] = 0;
            while (len && text_w(&FONT_XS, eng) > room)
                eng[--len] = 0;
            if (len)
                cv_text(x, 9, &FONT_XS, eng, colour(host.col[SQ_SLOT_ENGINE]));
        }
        cv_blit(0, 0);
    }
    if (d >> R_STATE & 1u) {
        cv_begin(240, 20, C_BLACK);
        slot_text(6, 2, &FONT_XS, SQ_SLOT_MODE);
        slot_right(234, 2, &FONT_XS, SQ_SLOT_STATE);
        cv_line(6, 18, 233, 18, C_LINE);
        cv_blit(0, 30);
    }
    if (d >> R_KNOB_A & 1u) {            /* SELECT, ALGO, PRESET */
        cv_begin(240, 44, C_BLACK);
        for (e = 0; e < 3u; e++)
            knob_cell(4 + (int32_t)e * 78, 78, e);
        cv_blit(0, 54);
    }
    if (d >> R_KNOB_B & 1u) {            /* K1..K4 */
        cv_begin(240, 44, C_BLACK);
        for (e = 3; e < (uint32_t)NE; e++)
            knob_cell(4 + (int32_t)(e - 3u) * 58, 58, e);
        cv_blit(0, 100);
    }
    if (d >> R_STEPS & 1u)
        draw_steps();
    if (d >> R_FOOT & 1u) {
        cv_begin(240, 22, C_BLACK);
        cv_line(6, 0, 233, 0, C_LINE);
        slot_text(6, 5, &FONT_XS, SQ_SLOT_FOOT);
        cv_blit(0, 216);
    }
}

/* ---------------------------------------------------------------- the app --- */
void app_init(void)
{
    host_reset();
    ctl.master_last = -1;
    ctl.keys = plat_keys();
    ctl.btn = plat_buttons();
    ctl.led[0] = 0xFFFFFFFFu;
    ctl.preset = 1u;                     /* the electric piano: a voice worth switching on to */
    hx_init();
    hx_preset(ctl.preset);
}

void app_render(int32_t *lr, uint32_t n, uint32_t master_q12)
{
    static float buf[APP_BLOCK], gain_now;
    float gain = (float)master_q12 / 4096.0f * 8300000.0f * VOICE_LEVEL;   /* MASTER, once a block */
    uint32_t i;
    if (n > APP_BLOCK)
        n = APP_BLOCK;
    midi_in();
    hx_render(buf, n);
    for (i = 0; i < n; i++) {
        int32_t s;
        gain_now += (gain - gain_now) * 0.004f;       /* ~5 ms: turning MASTER does not click */
        s = (int32_t)(buf[i] * gain_now);
        lr[2u * i] = s;
        lr[2u * i + 1u] = s;
    }
}

void app_panic(void) { hx_post(HX_ALL_OFF, 0u); }

void app_ui_init(void)
{
    touch_on(1);                         /* the keys' velocity readings on */
    dirty = R_ALL;
    draw();
}

static void input(void)
{
    touch_poll();                        /* first: touch_vel is this frame's */
    scan_keys();
    scan_buttons();
    scan_encoders();
    host_watch();
    write_leds();
}

void app_frame(void)
{
    input();
    scan_master();
    draw();
}

void app_input_only(void) { input(); }

void app_say(const char *a, const char *b) { (void)a; (void)b; }

#ifdef PLAT_HOST
/* the host simulator's "expect": what seqbaby's frames left here */
int app_expect(const char *what, int *got)
{
    if (!strcmp(what, "host")) *got = host.on;
    else if (!strcmp(what, "steps")) *got = host.nsteps;
    else if (!strcmp(what, "head")) *got = host.head;
    else if (!strcmp(what, "page")) *got = host.page;
    else if (!strcmp(what, "step0")) *got = host.step[0];
    else if (!strcmp(what, "step4")) *got = host.step[4];
    else if (!strncmp(what, "knob", 4) && what[4] >= '0' && what[4] < '0' + NE && !what[5]) *got = host.knob[what[4] - '0'];
    else if (!strcmp(what, "title_len")) *got = (int)strlen(host.text[SQ_SLOT_TITLE]);
    else if (!strcmp(what, "engine_len")) *got = (int)strlen(host.text[SQ_SLOT_ENGINE]);
    else if (!strcmp(what, "led_btn")) *got = (int)ctl.led[0];
    else if (!strcmp(what, "led_keys")) *got = (int)ctl.led[1];
    else if (!strcmp(what, "led_dkeys")) *got = (int)ctl.led[3];
    else if (!strcmp(what, "voices")) *got = (int)hx_voices();
    else if (!strcmp(what, "preset")) *got = (int)ctl.preset;
    else return 0;
    return 1;
}
#endif
