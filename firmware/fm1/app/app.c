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
 * On fm1-base (felucca-bsp): the platform owns the panel scan, the screen, USB
 * MIDI and the update path. The panel's half is after fm1-ctrl's app.c
 * (johnskiller, MPL-2.0).
 */
#include "fastmath.h"
#include "font_c.h"                     /* FONT_C and FONT_CL, the screen's condensed faces (../fonts) */
#if defined(PLAT_HOST) && !defined(PLAT_WEB)
#define BLE_API static
#include "../platform/bt/ble/ble_midi.c"     /* the radio's own encoder: the tests hold every message to it (midi_to) */
#endif

#define KEY_VEL_DEF 100u
#define PRESS_MS        12u              /* the pressure: a look this often, and a change this big */
#define PRESS_STEP      3
#define PRESS_BLE_MS    30u              /* and over Bluetooth, where there is less room */
#define PRESS_BLE_ROOM  32u
#define JACK_N          64u              /* the TRS jack's messages on their way from the render to the main loop */
#define MASTER_WIN      8
#define MASTER_DEADBAND 24               /* raw counts of 4096: a still hand sends nothing */

static struct {
    uint32_t keys, btn;                  /* held at the last look */
    uint32_t led[6];                     /* what plat_lights was last told (0xFFFFFFFF: nothing yet) */
    uint8_t  press[NKEYS];               /* the pressure last sent */
    uint32_t press_at;
    int32_t  master_last;
    int32_t  master_hist[MASTER_WIN];
    int32_t  master_n;
    uint32_t master_i;
} ctl;

/* what seqbaby said */
static struct {
    int      on;                         /* a HELLO came inside the timeout */
    uint32_t at;                         /* when the last frame of ours came */
    uint32_t session;                    /* the USB connection it came on */
    int      ble;                        /* or it came over Bluetooth */
    uint32_t btn, keys, dbtn, dkeys, mbtn, mkeys;   /* the lights: lit, dim, between */
    char     text[SQ_NSLOT][SQ_TEXT_MAX + 1u];
    uint8_t  col[SQ_NSLOT];
    uint8_t  knob[NE + 1];               /* the encoders', then MASTER's */
    uint32_t heat;                       /* a bit each: its bar is a gradient */
    uint16_t colour;                     /* the track's */
    uint8_t  list, cursor, nlist;        /* the list over the knobs (SQ_LIST_*) */
    char     item[SQ_LIST_MAX][SQ_LIST_TEXT + 1u];
    uint8_t  icol[SQ_LIST_MAX];
    uint8_t  grid, gcursor;              /* every track's steps, over the knobs: its rows */
    struct { uint16_t rgb; uint8_t col, cell[16], head; char text[SQ_TEXT_MAX + 1u]; } row[SQ_GRID_MAX];
} host;
static uint32_t grid_dirty[SQ_GRID_MAX]; /* a bit a cell; GRID_ROW: all of it */
#define GRID_ROW (1u << 16)

/* the TRS jack: the render puts, the main loop takes */
static struct {
    volatile uint32_t w, r;
    uint32_t q[JACK_N];
} jack;

/* frames over Bluetooth: the render puts a whole one in, F7 and all, the main loop takes it */
#define BT_N 1024u
static struct {
    volatile uint32_t w, r;
    uint32_t at;                         /* where the one coming in has got to; w moves when it is whole */
    int      open;
    uint8_t  q[BT_N];
} bt;

/* the screen's bands: each drawn again when what it shows changed */
enum { R_HEAD, R_STATE, R_KNOB_A, R_KNOB_B, R_FOOT, R_LIST, R_GRID, R_N };
#define R_ALL ((1u << R_N) - 1u)
static uint32_t dirty;

/* ------------------------------------------------------------- panel -> out --- */
/* Every message out goes through here. The simulator hands a Bluetooth one on as it came, where the radio drops
 * what its CIN does not fit: so there the radio's encoder is asked too, and its refusals counted (expect ble_refused). */
#if defined(PLAT_HOST) && !defined(PLAT_WEB)
static struct ble_midi_enc ble_enc;
static int ble_refused;
#endif
static void midi_to(uint32_t pkt, uint32_t to)
{
#if defined(PLAT_HOST) && !defined(PLAT_WEB)
    uint8_t buf[32];
    if (to & TO_BLE) {
        ble_midi_enc_begin(&ble_enc, buf, sizeof buf);
        if (ble_midi_enc_add(&ble_enc, pkt, plat_ms()) < 0)
            ble_refused++;
    }
#endif
    plat_midi_send(pkt, to);
}

/* Where seqbaby is; with none there, whoever listens. */
static uint32_t host_link(void) { return !host.on ? TO_USB | TO_BLE : host.ble ? TO_BLE : TO_USB; }

static void out3(uint32_t st, uint32_t d1, uint32_t d2)
{
    midi_to(st >> 4 | st << 8 | d1 << 16 | d2 << 24, host_link());   /* the CIN is the status's: the radio drops any other */
}

/* A frame to seqbaby, F0 .. F7, on the link it is on. Over Bluetooth a SysEx goes as USB-MIDI packets, three
 * bytes each, the last one saying how many it has. Main loop. */
static void reply(const uint8_t *f, uint32_t n)
{
    uint32_t i;
    if (!host.ble) {
        plat_sysex_send(f, n);
        return;
    }
    for (i = 0; i < n; i += 3u) {
        uint32_t left = n - i, cin = left > 3u ? 4u : 4u + left;
        midi_to(cin | (uint32_t)f[i] << 8 | (left > 1u ? (uint32_t)f[i + 1u] << 16 : 0u)
                       | (left > 2u ? (uint32_t)f[i + 2u] << 24 : 0u), TO_BLE);
    }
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
                out3(0x90u, SQ_KEY_NOTE0 + i, vel ? vel : KEY_VEL_DEF);
            } else
                out3(0x80u, SQ_KEY_NOTE0 + i, 0u);
            ctl.press[i] = 0;
        }
    ctl.keys = now;
}

/* How hard each held key is pressed, as poly aftertouch: a few times less
 * often than the keys are read, and only when it has moved. */
static void scan_pressure(void)
{
    uint32_t i, now = plat_ms();
    if (!ctl.keys || now - ctl.press_at < (host.on && host.ble ? PRESS_BLE_MS : PRESS_MS))
        return;
    if (host.on && host.ble && plat_midi_out_room(TO_BLE) < PRESS_BLE_ROOM)
        return;                          /* the notes go first */
    ctl.press_at = now;
    for (i = 0; i < NKEYS; i++) {
        int32_t v, d;
        if (!(ctl.keys >> i & 1u))
            continue;
        v = (int32_t)touch_pressure(i);
        d = v - (int32_t)ctl.press[i];
        if ((d < PRESS_STEP && d > -PRESS_STEP) && !(v == 0 && d))
            continue;
        ctl.press[i] = (uint8_t)v;
        out3(0xA0u, SQ_KEY_NOTE0 + i, (uint32_t)v);
    }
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
static uint32_t bits7(const uint8_t *p, uint32_t n)      /* n bytes of 7 bits, low first */
{
    uint32_t v = 0, i;
    for (i = 0; i < n; i++)
        v |= (uint32_t)(p[i] & 0x7Fu) << (7u * i);
    return v;
}

static char screen_char(uint8_t c)
{
    if (c >= 'a' && c <= 'z')
        c = (uint8_t)(c - 32u);          /* the faces are capitals */
    return (char)(c >= 32u && c < 127u ? c : '?');
}

static uint32_t slot_region(uint32_t slot)
{
    if (slot <= SQ_SLOT_INFO || slot == SQ_SLOT_ENGINE) return 1u << R_HEAD;
    if (slot <= SQ_SLOT_STATE) return 1u << R_STATE;
    if (slot == SQ_SLOT_FOOT) return 1u << R_FOOT;
    if (slot == SQ_SLOT_PAGE) return 1u << R_KNOB_B;
    if (slot >= SQ_SLOT_NAME7) return 1u << R_KNOB_A;
    {
        uint32_t e = slot >= SQ_SLOT_VALUE0 ? slot - SQ_SLOT_VALUE0 : slot - SQ_SLOT_NAME0;
        return e < 3u ? 1u << R_KNOB_A : 1u << R_KNOB_B;
    }
}

static void host_reset(void)
{
    uint32_t i;
    host.btn = host.keys = host.dbtn = host.dkeys = host.mbtn = host.mkeys = 0;
    for (i = 0; i < SQ_NSLOT; i++) {
        host.text[i][0] = 0;
        host.col[i] = SQ_COL_GRAY;
    }
    for (i = 0; i <= (uint32_t)NE; i++)
        host.knob[i] = SQ_KNOB_NONE;
    host.heat = 0;
    host.colour = C_AMB;
    host.list = SQ_LIST_NONE;
    host.nlist = 0;
    host.cursor = SQ_NONE;
    memset(host.row, 0, sizeof host.row);
    for (i = 0; i < SQ_GRID_MAX; i++)
        host.row[i].head = SQ_NONE;
    host.grid = 0;
    host.gcursor = SQ_NONE;
}

/* The lines of a list in a frame, from line `first` on. Where the list ends. */
static uint32_t list_lines(const uint8_t *b, uint32_t n, uint32_t at, uint32_t first, uint32_t cnt)
{
    uint32_t i;
    for (i = first; i < first + cnt && i < SQ_LIST_MAX && at + 2u <= n; i++) {
        uint32_t len = b[at + 1u], k;
        if (at + 2u + len > n)
            break;
        host.icol[i] = b[at] < SQ_NCOL ? b[at] : SQ_COL_GRAY;
        for (k = 0; k < len && k < SQ_LIST_TEXT; k++)
            host.item[i][k] = screen_char(b[at + 2u + k]);
        host.item[i][k] = 0;
        at += 2u + len;
    }
    return i;
}

/* A frame from the computer, the bytes between F0 and F7. 1: ours. Main loop. */
static int frame(const uint8_t *p, uint32_t n, int ble)
{
    const uint8_t *b;
    uint32_t i;
    if (n < 4u || p[0] != SQ_ID0 || p[1] != SQ_ID1 || p[2] != SQ_ID2)
        return 0;
    b = p + 4;
    n -= 4u;
    if (ble && host.on && !host.ble)
        return 1;                        /* seqbaby is on the cable */
    if (!host.on || host.ble != ble || (!ble && host.session != plat_usb_session())) {
        host_reset();                    /* a new seqbaby: nothing of the last one's stays */
        host.on = 1;
        host.ble = ble;
        host.session = plat_usb_session();
        dirty = R_ALL;
    }
    host.at = plat_ms();
    switch (p[3]) {
    case SQ_CMD_HELLO:
    {
        uint8_t ack[] = {0xF0u, SQ_ID0, SQ_ID1, SQ_ID2, SQ_CMD_HELLO_ACK, SQ_PROTO, SQ_FW_MAJOR, SQ_FW_MINOR,
                         (uint8_t)(ble ? SQ_LINK_BLE : SQ_LINK_USB), 0xF7u};
        reply(ack, sizeof ack);
        break;
    }
    case SQ_CMD_LEDS:
        if (n < SQ_LEDS_BYTES)
            break;
        host.btn = bits7(b, 3) & ((1u << (NB + 1)) - 1u);
        host.keys = bits7(b + 3, 4) & ((1u << NKEYS) - 1u);
        host.dbtn = bits7(b + 7, 2) & ((1u << NB) - 1u);
        host.dkeys = bits7(b + 9, 4) & ((1u << NKEYS) - 1u);
        host.mbtn = host.mkeys = 0;
        if (n >= SQ_LEDS_BYTES + SQ_LEDS_MID_BYTES) {
            host.mbtn = bits7(b + 13, 2) & ((1u << NB) - 1u);
            host.mkeys = bits7(b + 15, 4) & ((1u << NKEYS) - 1u);
        }
        break;
    case SQ_CMD_TEXT: {
        uint32_t slot, len;
        if (n < 2u || b[0] >= SQ_NSLOT)
            break;
        slot = b[0];
        len = n - 2u > SQ_TEXT_MAX ? SQ_TEXT_MAX : n - 2u;
        host.col[slot] = b[1] < SQ_NCOL ? b[1] : SQ_COL_GRAY;
        for (i = 0; i < len; i++)
            host.text[slot][i] = screen_char(b[2u + i]);
        host.text[slot][len] = 0;
        dirty |= slot_region(slot);
        break;
    }
    case SQ_CMD_KNOBS:
        if (n < (uint32_t)NE)
            break;
        for (i = 0; i <= (uint32_t)NE && i < n; i++)
            if (host.knob[i] != b[i]) {
                host.knob[i] = b[i];
                dirty |= i < 3u || i == (uint32_t)NE ? 1u << R_KNOB_A : 1u << R_KNOB_B;
            }
        {
            uint32_t heat = n >= (uint32_t)NE + 3u ? bits7(b + NE + 1, 2) : 0u;
            if (heat != host.heat) {
                host.heat = heat;
                dirty |= 1u << R_KNOB_A | 1u << R_KNOB_B;
            }
        }
        break;
    case SQ_CMD_COLOUR:
        if (n < 3u)
            break;
        host.colour = RGB((uint32_t)b[0] << 1, (uint32_t)b[1] << 1, (uint32_t)b[2] << 1);
        dirty = R_ALL;                   /* any line may be in it */
        break;
    case SQ_CMD_LIST: {
        uint32_t was = host.list;
        if (n < 3u)
            break;
        host.list = b[0] <= SQ_LIST_BUTTONS ? b[0] : SQ_LIST_NONE;
        host.cursor = b[1];
        host.nlist = (uint8_t)list_lines(b, n, 3u, 0u, b[2]);
        dirty |= 1u << R_LIST;
        if (was && !host.list)           /* what it covered */
            dirty |= 1u << R_KNOB_A | 1u << R_KNOB_B | 1u << R_GRID;
        break;
    }
    case SQ_CMD_GRID:
        if (n < 2u)
            break;
        host.grid = b[0] > SQ_GRID_MAX ? SQ_GRID_MAX : b[0];
        host.gcursor = b[1];
        dirty |= host.grid ? 1u << R_GRID : 1u << R_KNOB_A | 1u << R_KNOB_B;
        break;
    case SQ_CMD_GRID_ROW: {
        uint32_t len;
        if (n < 21u || b[0] >= SQ_GRID_MAX)
            break;
        i = b[0];
        host.row[i].rgb = RGB((uint32_t)b[1] << 1, (uint32_t)b[2] << 1, (uint32_t)b[3] << 1);
        host.row[i].col = b[4] < SQ_NCOL ? b[4] : SQ_COL_GRAY;
        memcpy(host.row[i].cell, b + 5, 16);
        len = n - 21u > SQ_TEXT_MAX ? SQ_TEXT_MAX : n - 21u;
        host.row[i].text[len] = 0;
        while (len--)
            host.row[i].text[len] = screen_char(b[21u + len]);
        grid_dirty[i] = GRID_ROW;
        break;
    }
    case SQ_CMD_GRID_HEADS:              /* only the two cells it left and came to are drawn again */
        for (i = 0; i < n && i < SQ_GRID_MAX; i++)
            if (host.row[i].head != b[i]) {
                if (host.row[i].head < 16u) grid_dirty[i] |= 1u << host.row[i].head;
                if (b[i] < 16u) grid_dirty[i] |= 1u << b[i];
                host.row[i].head = b[i];
            }
        break;
    case SQ_CMD_LIST_MORE:
        if (n < 2u || b[0] != host.nlist)   /* only what comes next: a gap would show an old line */
            break;
        host.nlist = (uint8_t)list_lines(b, n, 2u, b[0], b[1]);
        dirty |= 1u << R_LIST;
        break;
    default:
        break;
    }
    return 1;
}

int app_sysex(const uint8_t *p, uint32_t n) { return frame(p, n, 0); }

/* A SysEx packet from the computer over Bluetooth: its bytes onto the frame coming in. In the render. */
static void ble_packet(uint32_t pkt)
{
    uint32_t cin = pkt & 0xFu, n = cin == 4u || cin == 7u ? 3u : cin == 5u ? 1u : 2u, i;
    for (i = 0; i < n; i++) {
        uint8_t c = (uint8_t)(pkt >> (8u + 8u * i));
        if (c == 0xF0u) {
            bt.at = bt.w;
            bt.open = 1;
            continue;
        }
        if (!bt.open)
            continue;
        if ((c >= 0x80u && c != 0xF7u) || (bt.at + 1u) % BT_N == bt.r) {
            bt.open = 0;                 /* cut short, or no room: dropped whole, and sent again for want of an ACK */
            continue;
        }
        bt.q[bt.at] = c;
        bt.at = (bt.at + 1u) % BT_N;
        if (c == 0xF7u) {
            bt.open = 0;
            bt.w = bt.at;
        }
    }
}

/* Main loop: the frames that came over Bluetooth, and an answer for how many were read. */
static void ble_frames(void)
{
    static uint8_t f[512];
    uint32_t n = 0, done = 0, w = bt.w;
    while (bt.r != w) {
        uint8_t c = bt.q[bt.r];
        bt.r = (bt.r + 1u) % BT_N;
        if (c != 0xF7u) {
            if (n < sizeof f) f[n++] = c;
            continue;
        }
        frame(f, n, 1);
        n = 0;
        done++;
    }
    if (done && host.on && host.ble) {
        uint8_t a[] = {0xF0u, SQ_ID0, SQ_ID1, SQ_ID2, SQ_CMD_ACK, (uint8_t)(done > 127u ? 127u : done), 0xF7u};
        reply(a, sizeof a);
    }
}

/* Notes and CCs from the computer mean nothing here; the ring is still drained
 * (a full one stops the link's own bookkeeping). The TRS jack's go on to the
 * computer: a keyboard plugged into the FM-1 plays the studio. In the render. */
static void midi_in(void)
{
    uint32_t pkt;
    int port;
    while (plat_midi_in(&pkt, &port)) {
        uint32_t st = pkt >> 8 & 0xFFu, next = (jack.w + 1u) % JACK_N;
        if (port == PORT_BLE && (pkt & 0xFu) >= 4u && (pkt & 0xFu) <= 7u)
            ble_packet(pkt);
        if (port != PORT_TRS || st < 0x80u || st >= 0xF0u)
            continue;                    /* no clock, no SysEx */
        if (!host.on)
            midi_to(pkt, TO_USB | TO_BLE);
        else if (next != jack.r) {
            jack.q[jack.w] = pkt;
            jack.w = next;
        }
    }
}

/* Main loop: seqbaby is there, so the jack's messages go wrapped. One that
 * there is no room for waits for the next pass. */
static void jack_out(void)
{
    while (jack.r != jack.w && (host.ble ? plat_midi_out_room(TO_BLE) >= 8u : plat_sysex_room() >= 16u)) {
        uint32_t pkt = jack.q[jack.r];
        uint8_t f[] = {0xF0u, SQ_ID0, SQ_ID1, SQ_ID2, SQ_CMD_MIDI_IN, (uint8_t)(pkt >> 8 & 0x7Fu),
                       (uint8_t)(pkt >> 16 & 0x7Fu), (uint8_t)(pkt >> 24 & 0x7Fu), 0xF7u};
        jack.r = (jack.r + 1u) % JACK_N;
        reply(f, sizeof f);
    }
}

static void host_watch(void)
{
    if (host.on && (plat_ms() - host.at > SQ_HOST_TIMEOUT_MS || (host.ble ? !plat_ble_connected() : host.session != plat_usb_session()))) {
        host.on = 0;
        dirty = R_ALL;
    }
}

/* ---------------------------------------------------------------- the LEDs --- */
static void write_leds(void)
{
    uint32_t want[6] = {ctl.btn, ctl.keys, 0, 0, 0, 0}, i, same = 1;
    if (host.on) {                       /* (alone, the panel shows what it holds) */
        want[0] = host.btn;
        want[1] = host.keys;
        want[2] = host.dbtn;
        want[3] = host.dkeys;
        want[4] = host.mbtn;
        want[5] = host.mkeys;
    }
    for (i = 0; i < 6u; i++) {
        if (want[i] != ctl.led[i])
            same = 0;
        ctl.led[i] = want[i];
    }
    if (same)
        return;
    plat_lights(want[0], want[1], want[2], want[3], 2);
    plat_lights_mid(want[4], want[5]);
}

/* --------------------------------------------------------------------- UI --- */
static uint16_t colour(uint32_t c)
{
    switch (c) {
    case SQ_COL_DIM: return C_DIM;
    case SQ_COL_AMB: return C_AMB;
    case SQ_COL_HI: return C_HI;
    case SQ_COL_WHITE: return C_WHITE;
    case SQ_COL_SOFT: return RGB(196, 196, 206);
    case SQ_COL_RED: return RGB(255, 88, 80);
    case SQ_COL_ORANGE: return RGB(255, 152, 56);
    case SQ_COL_YELLOW: return RGB(250, 216, 72);
    case SQ_COL_GREEN: return RGB(104, 226, 112);
    case SQ_COL_CYAN: return RGB(80, 214, 240);
    case SQ_COL_BLUE: return RGB(124, 164, 255);
    case SQ_COL_PURPLE: return RGB(196, 140, 255);
    case SQ_COL_PINK: return RGB(255, 111, 163);   /* seqbaby's own, #ff6fa3 */
    case SQ_COL_TRACK: return host.colour;
    default: return C_GRAY;
    }
}

/* c at n/8 of its brightness, for a note's velocity */
static uint16_t shade(uint16_t c, uint32_t n)
{
    uint32_t r = c >> 11, g = c >> 5 & 63u, b = c & 31u;
    return (uint16_t)((r * n >> 3) << 11 | (g * n >> 3) << 5 | (b * n >> 3));
}

/* c on a gradient at v of 100: a dim c at the bottom, c itself at 60, amber at 80 (straight to red, a blue would go
 * through gray), red at the top */
static uint16_t heat(uint16_t c, uint32_t v)
{
    uint32_t r = c >> 11, g = c >> 5 & 63u, b = c & 31u, k;
    if (v <= 60u) {
        k = 30u + v * 70u / 60u;         /* of 100 */
        return (uint16_t)((r * k / 100u) << 11 | (g * k / 100u) << 5 | (b * k / 100u));
    }
    if (v <= 80u) {
        k = (v - 60u) * 5u;
        return (uint16_t)(((r * (100u - k) + 31u * k) / 100u) << 11 | ((g * (100u - k) + 48u * k) / 100u) << 5 | ((b * (100u - k) + 8u * k) / 100u));
    }
    k = (v > 100u ? 20u : v - 80u) * 5u;
    return (uint16_t)(31u << 11 | ((48u * (100u - k) + 16u * k) / 100u) << 5 | 8u);
}

/* A knob's bar, v of 100 long */
static void knob_bar(int32_t x, int32_t y, int32_t w, int32_t h, uint32_t v, uint16_t c, int hot)
{
    int32_t i, end = (int32_t)v * w / 100;
    cv_rect(x, y, w, h, C_LINE);
    if (!hot) {
        if (end)
            cv_rect(x, y, end, h, c);
        return;
    }
    for (i = 0; i < end; i += 2)
        cv_rect(x + i, y, end - i < 2 ? 1 : 2, h, heat(c, (uint32_t)(i * 100 / w)));
}

static void slot_right(int32_t right, int32_t y, const felucca_font_t *f, uint32_t slot)
{
    cv_text(right - text_w(f, host.text[slot]), y, f, host.text[slot], colour(host.col[slot]));
}

/* A line of the second row: a tag, black on its colour, from SQ_COL_SOFT up; else the text. right: x is its right edge. */
#define STATE_Y 29
#define STATE_H 20
static void slot_tag(int32_t x, uint32_t slot, int right)
{
    const char *t = host.text[slot];
    int32_t w = text_w(&FONT_CL, t);
    int tag = host.col[slot] >= SQ_COL_SOFT;
    if (!w)
        return;
    if (right)
        x -= w + (tag ? 5 : 0);
    if (tag)
        cv_rect(x - 5, 0, w + 10, STATE_H - 1, colour(host.col[slot]));
    cv_text(x, 0, &FONT_CL, t, tag ? C_BLACK : colour(host.col[slot]));
}

/* text cut to the room it has, so a long name never runs into its neighbour */
static void text_fit(int32_t x, int32_t y, const felucca_font_t *f, const char *s, int32_t room, uint16_t c)
{
    char t[SQ_TEXT_MAX + 1];
    uint32_t len = 0;                    /* by hand: the device links no strlen */
    while (len < SQ_TEXT_MAX && s[len]) {
        t[len] = s[len];
        len++;
    }
    t[len] = 0;
    while (len && text_w(f, t) > room)
        t[--len] = 0;
    if (len)
        cv_text(x, y, f, t, c);
}

/* text in the biggest of the faces that has room for it, its middle on row y; the last one is cut to fit */
static void text_best(int32_t x, int32_t y, const felucca_font_t *const *f, uint32_t n, const char *s, int32_t room, uint16_t c)
{
    uint32_t i = 0;
    while (i + 1u < n && text_w(f[i], s) > room)
        i++;
    text_fit(x, y - f[i]->h / 2, f[i], s, room, c);
}

/* The eight knobs as they sit: MASTER, SELECT, PRESETS and ALGORITHM over KNOB 1..4, which are bigger (the page is
 * theirs), all under the page's name. Each: the name printed on the panel, what it is now, its value, a bar.
 * e 0..6 the encoders, 7 MASTER. */
#define CELL_W  59
#define CELL_IN 55                       /* of it, for text */
#define PAGE_Y  50                       /* (the bands meet: what was over them leaves no line between two) */
#define PAGE_H  21
#define TOP_Y   73
#define TOP_H   59
#define BIG_Y   132
#define BIG_H   74
#define FOOT_Y  206
#define FOOT_H  34
static void page_strip(void)
{
    uint32_t c = host.col[SQ_SLOT_PAGE];
    cv_begin(240, TOP_Y - PAGE_Y, C_BLACK);
    if (host.text[SQ_SLOT_PAGE][0]) {
        cv_rect(0, 0, 240, PAGE_H, shade(colour(c), 2));
        cv_rect(0, 0, 4, PAGE_H, colour(c));
        text_fit(9, 1, &FONT_CL, host.text[SQ_SLOT_PAGE], 226, colour(c));
    }
    cv_blit(0, PAGE_Y);
}

static void knob_cell(int32_t x, uint32_t e, const char *printed, int big)
{
    static const felucca_font_t *const NAME[2] = {&FONT_C, &FONT_XS}, *const TOP[3] = {&FONT_CL, &FONT_C, &FONT_XS},
                                *const BIG[4] = {&FONT_M, &FONT_CL, &FONT_C, &FONT_XS};
    uint32_t v = host.knob[e];
    uint32_t name = e == (uint32_t)NE ? SQ_SLOT_NAME7 : SQ_SLOT_NAME0 + e;
    uint32_t value = e == (uint32_t)NE ? SQ_SLOT_VALUE7 : SQ_SLOT_VALUE0 + e;
    uint16_t c = colour(host.col[value]), hue = host.col[value] >= SQ_COL_SOFT ? c : C_HI;
    int hot = (int)(host.heat >> e & 1u);
    if (big && hot && v != SQ_KNOB_NONE && v > 60u && host.col[value] != SQ_COL_WHITE)
        c = heat(c, v);                  /* the number warms with its bar */
    text_fit(x, 0, &FONT_T, printed, CELL_IN, RGB(108, 108, 118));
    text_best(x, 20, NAME, 2, host.text[name], CELL_IN, colour(host.col[name]));
    if (big) text_best(x, 45, BIG, 4, host.text[value], CELL_IN, c);
    else text_best(x, 37, TOP, 3, host.text[value], CELL_IN, c);
    if (v == SQ_KNOB_NONE)
        return;
    if (v > 100u) v = 100u;
    if (big) knob_bar(x, 63, CELL_W - 6, 7, v, hue, hot);
    else knob_bar(x, 48, CELL_W - 6, 4, v, hue, hot);
}

/* The list, over the knobs: what PAGE_Y to FOOT_Y holds. */
#define LIST_Y 50
#define LIST_ROW 19
static void draw_list_keys(void)
{
    uint32_t half, i;
    for (half = 0; half < 2u; half++) {  /* two strips: a canvas holds 144 rows */
        cv_begin(240, 4 * LIST_ROW + 2, C_BLACK);
        for (i = 0; i < host.nlist; i++) {
            uint32_t row = i % 8u;
            int32_t x = i < 8u ? 2 : 122, y = (int32_t)(row % 4u) * LIST_ROW + 2;
            static const felucca_font_t *const LINE[2] = {&FONT_C, &FONT_XS};
            char num[3] = {0, 0, 0};
            int here = i == host.cursor;
            if (row / 4u != half || !host.item[i][0])
                continue;
            num[0] = (char)(i + 1u >= 10u ? '1' : '1' + i);
            if (i + 1u >= 10u)
                num[1] = (char)('0' + (i + 1u) % 10u);
            if (here)
                cv_rect(x - 1, y - 1, 118, 18, host.colour);
            cv_text(x + 2, y + 2, &FONT_T, num, here ? C_BLACK : C_GRAY);
            text_best(x + 18, y + 8, LINE, 2, host.item[i], 97, here ? C_BLACK : colour(host.icol[i]));
        }
        cv_blit(0, LIST_Y + half * (4u * LIST_ROW + 2u));
    }
}

/* The fourteen buttons where they are on the panel, each over what it does. */
static void draw_list_buttons(void)
{
    static const struct { uint8_t b; char name[5]; } AT[14] = {
        {B_FX, "FX"}, {B_SEL, "SEL"}, {B_ENV, "ENV"}, {B_LFO, "LFO"}, {B_EDIT, "EDIT"}, {B_GLO, "GLO"},
        {B_HOME, "HOME"}, {B_SAVE, "SAVE"}, {B_ARP, "ARP"}, {B_SEQ, "SEQ"}, {B_PLAY, "PLAY"}, {B_REC, "REC"},
        {B_OCTDN, "OCT-"}, {B_OCTUP, "OCT+"}};
    uint32_t row, i;
    for (row = 0; row < 3u; row++) {
        static const felucca_font_t *const DOES[3] = {&FONT_C, &FONT_XS, &FONT_T};
        cv_begin(240, 52, C_BLACK);
        for (i = row * 6u; i < row * 6u + 6u && i < 14u; i++) {
            int32_t x = (int32_t)(i % 6u) * 40;
            uint32_t b = AT[i].b;
            cv_rect(x + 1, 1, 37, 46, C_LINE);
            if (b < host.nlist && host.item[b][0] && host.icol[b] >= SQ_COL_SOFT)
                cv_rect(x + 1, 1, 37, 2, colour(host.icol[b]));
            cv_text(x + 4, 4, &FONT_T, AT[i].name, C_GRAY);
            if (b < host.nlist)
                text_best(x + 3, 32, DOES, 3, host.item[b], 36, colour(host.icol[b]));
        }
        if (row == 2u)
            for (i = 14; i < host.nlist; i++)
                text_fit(88, 4 + (int32_t)(i - 14u) * 22, &FONT_CL, host.item[i], 150, colour(host.icol[i]));
        cv_blit(0, LIST_Y + row * 52u);
    }
}

/* Every track's steps, over the knobs: a row a track, its name and sixteen steps, a note as high as it is loud. The
 * fewer the tracks the taller the rows. */
#define GRID_H  (FOOT_Y - LIST_Y)
#define GRID_X  55
static int32_t grid_row_h(void)
{
    int32_t h = GRID_H / (host.grid ? (int32_t)host.grid : 1);
    return h > 38 ? 38 : h;
}
static int32_t grid_cell_x(uint32_t i) { return GRID_X + (int32_t)i * 11 + (int32_t)(i / 4u) * 3; }

/* a cell, 10 wide, at x of the canvas */
static void grid_cell(int32_t x, int32_t h, uint32_t row, uint32_t i)
{
    uint32_t v = host.row[row].cell[i], kind = v & 3u, vel = v / SQ_CELL_VEL & 7u;
    int here = host.row[row].head == i, sel = host.gcursor == row;
    uint16_t c = host.row[row].col == SQ_COL_GRAY ? C_GRAY : host.row[row].rgb;
    int32_t top = h * (int32_t)(vel + 2u) / 9;
    if (kind == SQ_CELL_END)
        return;
    cv_rect(x, 0, 10, h, here ? C_GRAY : sel ? shade(C_DIM, 6) : C_LINE);
    if (kind == SQ_CELL_TIE)
        cv_rect(x, h - h / 4, 10, h / 4, here ? C_WHITE : shade(c, 4));
    else if (kind == SQ_CELL_ON)
        cv_rect(x, h - top, 10, top, here ? C_WHITE : c);
}

static void draw_grid(int all)
{
    static const felucca_font_t *const NAME[2] = {&FONT_C, &FONT_XS};
    int32_t h = grid_row_h(), in = h - 3;
    uint32_t r, i;
    if (all)
        lcd_fill(0, LIST_Y - 1, 240, FOOT_Y - LIST_Y + 1, C_BLACK);
    for (r = 0; r < host.grid; r++) {
        int32_t y = LIST_Y + (int32_t)r * h;
        uint32_t d = all ? GRID_ROW : grid_dirty[r];
        uint16_t c = host.row[r].col == SQ_COL_GRAY ? C_GRAY : host.row[r].rgb;
        grid_dirty[r] = 0;
        if (d & GRID_ROW) {
            cv_begin(240, (uint32_t)in, C_BLACK);
            if (host.gcursor == r)
                cv_rect(0, 0, GRID_X - 3, in, c);
            text_best(3, in / 2, NAME, 2, host.row[r].text, GRID_X - 8, host.gcursor == r ? C_BLACK : c);
            for (i = 0; i < 16u; i++)
                grid_cell(grid_cell_x(i), in, r, i);
            cv_blit(0, (uint32_t)y);
        } else
            for (i = 0; i < 16u; i++)
                if (d >> i & 1u) {
                    cv_begin(10, (uint32_t)in, C_BLACK);
                    grid_cell(0, in, r, i);
                    cv_blit((uint32_t)grid_cell_x(i), (uint32_t)y);
                }
    }
}

/* the links, as the idle screen says them: a change redraws it */
static uint32_t links(void)
{
    return (plat_usb_session() ? 1u : 0u) | (uint32_t)plat_ble_state() << 1 | (plat_ble_connected() ? 8u : 0u);
}

static void draw_idle(void)
{
    int ble = plat_ble_state();
    lcd_fill(0, 0, 240, 240, C_BLACK);
    draw_text_box(0, 56, 240, &FONT_L, APP_NAME, C_HI, 1);
    draw_text_box(0, 108, 240, &FONT_CL, "OPEN THE STUDIO IN CHROME", C_GRAY, 1);
    draw_text_box(0, 130, 240, &FONT_CL, "AND PRESS FM-1", C_GRAY, 1);
    draw_text_box(0, 178, 240, &FONT_C, plat_usb_session() ? "USB CONNECTED" : "NO USB", C_DIM, 1);
    draw_text_box(0, 198, 240, &FONT_C, plat_ble_connected() ? "BLUETOOTH CONNECTED" : ble == BLE_READY ? "BLUETOOTH READY"
                  : ble == BLE_STARTING ? "BLUETOOTH STARTING" : "NO BLUETOOTH", C_DIM, 1);
}

static void draw(void)
{
    uint32_t d = dirty, e;
    static int was_on = -1;
    static uint32_t was_links;
    if (!host.on) {
        if (d || was_on != 0 || was_links != links()) {
            was_on = 0;
            was_links = links();
            dirty = 0;
            draw_idle();
        }
        return;
    }
    if (was_on != 1) {
        was_on = 1;
        lcd_fill(0, 0, 240, 240, C_BLACK);
        d = R_ALL;
    }
    dirty = 0;
    if (d >> R_HEAD & 1u) {
        cv_begin(240, 28, C_BLACK);
        {   /* the track's name, on its colour (gray: muted); the engine in what it and the info leave */
            static const felucca_font_t *const NAME[3] = {&FONT_M, &FONT_CL, &FONT_C}, *const ENG[2] = {&FONT_C, &FONT_XS};
            const char *t = host.text[SQ_SLOT_TITLE];
            int32_t end = 236 - text_w(&FONT_CL, host.text[SQ_SLOT_INFO]), room = end - 20, w = text_w(&FONT_M, t), x;
            if (w > room) w = text_w(&FONT_CL, t);
            if (w > room) w = text_w(&FONT_C, t);
            if (w > room) w = room;
            if (w)
                cv_rect(0, 1, w + 12, 25, host.col[SQ_SLOT_TITLE] == SQ_COL_GRAY ? C_GRAY : host.colour);
            text_best(6, 14, NAME, 3, t, room, C_BLACK);
            slot_right(236, 4, &FONT_CL, SQ_SLOT_INFO);
            x = w + 19;
            if (end - 8 - x > 20)
                text_best(x, 14, ENG, 2, host.text[SQ_SLOT_ENGINE], end - 8 - x, colour(host.col[SQ_SLOT_ENGINE]));
        }
        cv_blit(0, 0);
    }
    if (d >> R_STATE & 1u) {
        cv_begin(240, STATE_H, C_BLACK);
        slot_tag(6, SQ_SLOT_MODE, 0);
        slot_tag(235, SQ_SLOT_STATE, 1);
        cv_blit(0, STATE_Y);
    }
    if (host.list) {
        if (d >> R_LIST & 1u) {
            if (host.list == SQ_LIST_KEYS) draw_list_keys();
            else draw_list_buttons();
        }
        d &= ~(1u << R_KNOB_A | 1u << R_KNOB_B);   /* under it */
    } else if (host.grid) {
        draw_grid((int)(d >> R_GRID & 1u));
        d &= ~(1u << R_KNOB_A | 1u << R_KNOB_B);
    }
    if (d >> R_KNOB_A & 1u) {            /* the left hand's four, as they sit: top row, then bottom */
        cv_begin(240, TOP_H, C_BLACK);
        knob_cell(4, NE, "MASTER", 0);
        knob_cell(4 + CELL_W, EN_SELECT, "SELECT", 0);
        knob_cell(4 + 2 * CELL_W, EN_PRESET, "PRESETS", 0);
        knob_cell(4 + 3 * CELL_W, EN_ALGO, "ALGORITHM", 0);
        cv_blit(0, TOP_Y);
    }
    if (d >> R_KNOB_B & 1u) {            /* KNOB 1..4 */
        static const char KN[4][7] = {"KNOB 1", "KNOB 2", "KNOB 3", "KNOB 4"};
        page_strip();
        cv_begin(240, BIG_H, C_BLACK);
        for (e = 3; e < (uint32_t)NE; e++)
            knob_cell(4 + (int32_t)(e - 3u) * CELL_W, e, KN[e - 3u], 1);
        cv_blit(0, BIG_Y);
    }
    if (d >> R_FOOT & 1u) {              /* what was just done, big where it fits; else a hint */
        const char *t = host.text[SQ_SLOT_FOOT];
        static const felucca_font_t *const DONE[4] = {&FONT_L, &FONT_M, &FONT_CL, &FONT_C}, *const HINT[2] = {&FONT_CL, &FONT_C};
        uint32_t c = host.col[SQ_SLOT_FOOT];
        cv_begin(240, FOOT_H, C_BLACK);
        if (c == SQ_COL_WHITE || c > SQ_COL_SOFT)
            text_best(4, 17, DONE, 4, t, 234, colour(c));
        else {
            cv_line(0, 2, 239, 2, C_LINE);
            text_best(6, 19, HINT, 2, t, 230, colour(c));
        }
        cv_blit(0, FOOT_Y);
    }
}

/* ---------------------------------------------------------------- the app --- */
void app_init(void)
{
    host_reset();
    plat_usb_audio_route(1);             /* the computer's audio comes to app_render, not mixed in at MASTER */
    ctl.master_last = -1;
    ctl.keys = plat_keys();
    ctl.btn = plat_buttons();
    ctl.led[0] = 0xFFFFFFFFu;
}

void app_render(int32_t *lr, uint32_t n, uint32_t master_q12)
{
    const int32_t *in = plat_usb_audio_in();
    uint32_t i;
    (void)master_q12;                    /* MASTER is the studio's, sent as MIDI: it is no gain here */
    midi_in();
    /* A controller makes no sound of its own. What the computer plays to it (the studio's cue, with the FM-1
     * picked as the cue's output device) goes to the headphones as sent. */
    for (i = 0; i < 2u * n; i++)
        lr[i] = in ? in[i] : 0;
}

void app_panic(void) { }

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
    scan_pressure();
    scan_buttons();
    scan_encoders();
    jack_out();
    host_watch();
    write_leds();
}

void app_frame(void)
{
    input();
    ble_frames();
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
    else if (!strncmp(what, "knob", 4) && what[4] >= '0' && what[4] <= '0' + NE && !what[5]) *got = host.knob[what[4] - '0'];
    else if (!strcmp(what, "title_len")) *got = (int)strlen(host.text[SQ_SLOT_TITLE]);
    else if (!strcmp(what, "engine_len")) *got = (int)strlen(host.text[SQ_SLOT_ENGINE]);
    else if (!strcmp(what, "led_btn")) *got = (int)ctl.led[0];
    else if (!strcmp(what, "led_keys")) *got = (int)ctl.led[1];
    else if (!strcmp(what, "led_dkeys")) *got = (int)ctl.led[3];
    else if (!strcmp(what, "led_mbtn")) *got = (int)ctl.led[4];
    else if (!strcmp(what, "led_mkeys")) *got = (int)ctl.led[5];
    else if (!strcmp(what, "list")) *got = host.list;
    else if (!strcmp(what, "grid")) *got = host.grid;
    else if (!strcmp(what, "head0")) *got = host.row[0].head;
    else if (!strcmp(what, "nlist")) *got = host.nlist;
    else if (!strcmp(what, "over_ble")) *got = host.on && host.ble;
#ifndef PLAT_WEB
    else if (!strcmp(what, "ble_refused")) *got = ble_refused;
#endif
    else return 0;
    return 1;
}

int app_host_cmd(const char *cmd, const char *a, const char *b, const char *c, const char *d)
{
    const char *s = plat_host_line;
    uint32_t pkt = 0, n = 0, v;
    int at;
    (void)a; (void)b; (void)c; (void)d;
    if (strcmp(cmd, "blex"))
        return 0;
    while (*s == ' ') s++;
    s += 4;
    while (sscanf(s, "%2x%n", &v, &at) == 1) {
        s += at;
        pkt |= v << (8u + 8u * n++);
        if (n == 3u || v == 0xF7u) {
            ble_packet(pkt | (v == 0xF7u ? 4u + n : 4u));
            pkt = n = 0;
        }
    }
    return 1;
}
#endif
