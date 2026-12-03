/* SPDX-License-Identifier: MPL-2.0
 * The hexop in the FM-1: six sine operators through one of 32 algorithms, a
 * port of the studio's worklet (public/js/hexop.js), which is where each law
 * is explained. The same numbers, so a patch sounds here as it does there.
 *
 * What differs, and why:
 *   - float, not double (the chip's FPU is single precision), and phases are
 *     32-bit counters, so a wrap is free and a sine is a table read
 *   - HX_VOICES voices, not 16
 *   - what an operator's settings come to (ratio, level, envelope rates) is
 *     worked out when a patch arrives, not every 16 samples: nothing here
 *     modulates them between patches
 *   - no glide
 *
 * A unit of its own (fm1.toml o2), compiled at -O2: it runs in the audio
 * interrupt. No libm, no size_t, no string.h: the device links none.
 */
#include "hexop.h"
#include "fastmath.h"
#include "hexop_tables.h"

#define NOP   6
#define BLK   16u                        /* the control block: envelopes, pitch, the LFO */
#define SR    44100.0f
#define BPS   (SR / (float)BLK)
#define LUTB  11
#define LUTN  (1u << LUTB)

static float SIN[LUTN + 1u];

static inline float sine_u(uint32_t p)
{
    uint32_t i = p >> (32 - LUTB);
    float f = (float)(int32_t)(p & ((1u << (32 - LUTB)) - 1u)) * (1.0f / (float)(1u << (32 - LUTB)));
    float a = SIN[i];
    return a + (SIN[i + 1u] - a) * f;
}

typedef struct {
    uint8_t  active, gate, note;
    uint8_t  stage[NOP];                 /* 0 idle, 1 attack, 2 decay, 3 sustain, 4 release */
    float    vel, amp, freq, key_amt, vel_mod, peg;
    uint32_t ph[NOP], inc[NOP];
    float    g[NOP], env[NOP];
    float    out[NOP + 1];               /* [NOP] stays 0: where an operator with no modulator reads */
    float    fb1, fb2;
} voice_t;

/* the patch, as the render uses it */
static struct {
    uint8_t  lfo_wave, lfo_key, fixed;
    uint8_t  m0[NOP], m1[NOP], m2[NOP];  /* an operator's modulators (NOP: none) */
    uint8_t  car[NOP], fb_src, fb_dst;
    float    fb_amt, ks, vs, peg_amt, peg_c, lfo_step, lfo_delay_step, pmd, amd;
    float    ratio[NOP], fix_inc[NOP], lvl[NOP];
    float    atk[NOP], dec[NOP], rel[NOP], sus[NOP], scale[NOP];
} pt;

static voice_t V[HX_VOICES];
static float lfo_ph, lfo_sh, lfo_delay;
static uint32_t rnd = 0x2545F491u;

/* main loop -> render: a patch waiting, and a ring of notes */
static uint8_t pend[HX_PATCH_BYTES];
static volatile uint32_t pend_busy, pend_seq;
static uint32_t pend_seen;
#define NQ 32u
static volatile uint16_t nq[NQ];
static volatile uint32_t nq_w, nq_r;
static volatile uint32_t sounding;

/* 1 - e^-x, which for a slow envelope is far under what a float's e^-x resolves */
static float one_pole(float x)
{
    return x < 0.02f ? x * (1.0f - 0.5f * x + x * x * 0.16666667f) : 1.0f - fm_expf(-x);
}

static float powf0(float x, float y) { return x <= 0.0f ? 0.0f : fm_powf(x, y); }

static float field(const uint8_t *b, uint32_t i, float lo, float hi)
{
    uint32_t v = (uint32_t)(b[4u + 2u * i] & 0x7Fu) | (uint32_t)(b[5u + 2u * i] & 0x7Fu) << 7;
    return lo + (float)(int32_t)v * (1.0f / 16383.0f) * (hi - lo);
}

/* The bytes of a patch into what the render reads. In the render, between blocks. */
static void decode(const uint8_t *b)
{
    const uint8_t *a = HX_ALG[b[0] > 31u ? 31u : b[0]];
    float bright = field(b, 0, 0.0f, 1.0f), fb = field(b, 1, 0.0f, 1.0f);
    float mod_scale = fm_exp2f((field(b, 2, 0.0f, 1.0f) - 0.5f) * 5.0f);
    float car_scale = fm_exp2f((field(b, 3, 0.0f, 1.0f) - 0.5f) * 5.0f);
    float lfo_rate, delay_s, car_gain;
    uint32_t i, j, ncar = 0;

    pt.lfo_wave = b[1];
    pt.lfo_key = b[2] ? 1u : 0u;
    pt.fixed = b[3];
    for (i = 0; i < NOP; i++) {
        uint8_t m[3] = {NOP, NOP, NOP};
        uint32_t k = 0;
        for (j = 0; j < NOP; j++)
            if ((a[i] >> j & 1u) && k < 3u)
                m[k++] = (uint8_t)j;
        pt.m0[i] = m[0];
        pt.m1[i] = m[1];
        pt.m2[i] = m[2];
        pt.car[i] = (uint8_t)(a[6] >> i & 1u);
        ncar += pt.car[i];
    }
    pt.fb_src = a[7];
    pt.fb_dst = a[8];
    car_gain = fm_rsqrtf((float)(int32_t)(ncar ? ncar : 1u));

    pt.fb_amt = fb * fb * 3.0f;
    pt.ks = field(b, 4, 0.0f, 1.0f);
    pt.vs = field(b, 5, 0.0f, 1.0f);
    pt.peg_amt = field(b, 6, -1.0f, 1.0f);
    if (pt.peg_amt > -0.0002f && pt.peg_amt < 0.0002f)
        pt.peg_amt = 0.0f;               /* the middle of 14 bits is not quite 0 */
    pt.peg_c = one_pole(1.0f / (fm_maxf(0.004f, 0.006f * fm_powf(400.0f, field(b, 7, 0.0f, 1.0f))) * BPS));
    lfo_rate = 0.06f + powf0(field(b, 8, 0.0f, 1.0f), 2.2f) * 24.0f;
    pt.lfo_step = lfo_rate / BPS;
    delay_s = field(b, 9, 0.0f, 1.0f);
    delay_s = delay_s * delay_s * 4.0f;
    pt.lfo_delay_step = delay_s > 0.0f ? 1.0f / (BPS * delay_s) : 0.0f;
    pt.pmd = field(b, 10, 0.0f, 1.0f);
    pt.amd = field(b, 11, 0.0f, 1.0f);

    for (i = 0; i < NOP; i++) {
        uint32_t f0 = 12u + i * 8u;
        float L = field(b, f0, 0.0f, 1.0f);
        int32_t coarse = (int32_t)(field(b, f0 + 1u, 0.0f, 31.0f) + 0.5f);
        float fine = field(b, f0 + 2u, 0.0f, 0.99f);
        float det = fm_exp2f(field(b, f0 + 3u, -7.0f, 7.0f) * (1.75f / 1200.0f));
        float ds = pt.car[i] ? car_scale : mod_scale;
        float fix_hz = fm_powf(10.0f, (float)(coarse % 4) + fine) * det;
        pt.ratio[i] = (coarse == 0 ? 0.5f : (float)coarse) * (1.0f + fine) * det;
        pt.fix_inc[i] = fm_minf(0.49f, fix_hz / SR);
        pt.lvl[i] = L <= 0.004f ? 0.0f : fm_exp2f((L - 1.0f) * 7.0f);
        pt.atk[i] = one_pole(1.0f / (fm_maxf(0.0005f, 0.0008f * fm_powf(3000.0f, field(b, f0 + 4u, 0.0f, 1.0f))) * BPS));
        pt.dec[i] = one_pole(1.0f / (fm_maxf(0.002f, 0.004f * fm_powf(1500.0f, field(b, f0 + 5u, 0.0f, 1.0f))) * ds * BPS));
        pt.sus[i] = field(b, f0 + 6u, 0.0f, 1.0f);
        pt.rel[i] = one_pole(1.0f / (fm_maxf(0.003f, 0.005f * fm_powf(1000.0f, field(b, f0 + 7u, 0.0f, 1.0f))) * ds * BPS));
        pt.scale[i] = pt.car[i] ? car_gain : bright * 2.0f * 1.8f;
    }
}

void hx_init(void)
{
    uint32_t i;
    for (i = 0; i <= LUTN; i++)
        SIN[i] = fm_sin_turns((float)(int32_t)i * (1.0f / (float)LUTN));
    for (i = 0; i < HX_VOICES; i++)
        V[i].active = 0;
    lfo_delay = 1.0f;
    decode(HX_PRESETS[0]);
}

void hx_patch(const uint8_t *b)
{
    uint32_t i;
    pend_busy = 1u;                      /* the render must not read half of one */
    for (i = 0; i < HX_PATCH_BYTES; i++)
        pend[i] = b[i];
    pend_busy = 0u;
    pend_seq++;
}

void hx_post(uint32_t note, uint32_t vel)
{
    uint32_t w = nq_w;
    if (w - nq_r >= NQ)
        return;
    nq[w % NQ] = (uint16_t)((note & 0xFFu) << 8 | (vel & 0x7Fu));
    nq_w = w + 1u;
}

uint32_t hx_voices(void) { return sounding; }

uint32_t hx_npreset(void) { return HX_NPRESET; }
const char *hx_preset_name(uint32_t i) { return HX_PRESET_NAMES[i % HX_NPRESET]; }
void hx_preset(uint32_t i) { hx_patch(HX_PRESETS[i % HX_NPRESET]); }

void hx_note_on(uint32_t note, uint32_t vel)
{
    voice_t *v = 0;
    float worst = 1e9f, x;
    uint32_t i, stolen;
    for (i = 0; i < HX_VOICES; i++)
        if (!V[i].active) {
            v = &V[i];
            break;
        }
    if (!v)                              /* steal the quietest, a released one before a held one */
        for (i = 0; i < HX_VOICES; i++) {
            float s = V[i].gate ? V[i].amp + 10.0f : V[i].amp;
            if (s < worst) {
                worst = s;
                v = &V[i];
            }
        }
    stolen = v->active;
    v->note = (uint8_t)note;
    v->vel = fm_maxf(0.05f, (float)(int32_t)(vel > 127u ? 127u : vel) * (1.0f / 127.0f));
    v->active = 1;
    v->gate = 1;
    v->freq = 440.0f * fm_exp2f(((float)(int32_t)note - 69.0f) * (1.0f / 12.0f));
    v->peg = 1.0f;
    /* to the modulators: high notes get less, hard notes more */
    v->key_amt = fm_exp2f(-pt.ks * ((float)(int32_t)note - 48.0f) * (1.0f / 12.0f));
    x = fm_maxf(0.02f, v->vel);
    v->vel_mod = fm_powf(x, pt.vs * 2.0f);
    if (!stolen) {                       /* a stolen voice keeps its phases and its levels */
        v->amp = 0.0f;
        v->fb1 = v->fb2 = 0.0f;
        for (i = 0; i < NOP; i++) {
            v->env[i] = 0.0f;
            v->ph[i] = 0u;
            v->out[i] = 0.0f;
        }
        v->out[NOP] = 0.0f;
    }
    for (i = 0; i < NOP; i++)
        v->stage[i] = 1;
    if (pt.lfo_key) {
        lfo_ph = 0.0f;
        lfo_delay = 0.0f;
    }
}

static void let_go(voice_t *v)
{
    uint32_t i;
    v->gate = 0;
    for (i = 0; i < NOP; i++)
        v->stage[i] = 4;
}

void hx_note_off(uint32_t note)
{
    uint32_t i;
    for (i = 0; i < HX_VOICES; i++)
        if (V[i].active && V[i].gate && V[i].note == note)
            let_go(&V[i]);
}

void hx_all_off(void)
{
    uint32_t i;
    for (i = 0; i < HX_VOICES; i++)
        if (V[i].active && V[i].gate)
            let_go(&V[i]);
}

/* one voice's envelopes and pitch for a block; 0: it is over */
static int voice_block(voice_t *v, float pitch_lfo)
{
    float amp = 0.0f, pitch;
    int live = 0, rising = 0;
    uint32_t i;
    for (i = 0; i < NOP; i++) {
        uint32_t st = v->stage[i];
        float e = v->env[i];
        if (st == 1u) {
            e += (1.02f - e) * pt.atk[i];
            if (e >= 1.0f) {
                e = 1.0f;
                v->stage[i] = 2;
            }
        } else if (st == 2u) {
            e += (pt.sus[i] - e) * pt.dec[i];
            if (fm_fabsf(e - pt.sus[i]) < 1e-4f)
                v->stage[i] = 3;
        } else if (st == 4u) {
            e -= e * pt.rel[i];
            if (e < 1e-5f)
                e = 0.0f;
        }
        v->env[i] = e;
        if (pt.car[i]) {
            if (e > amp) amp = e;
            if (e > 1e-5f) live = 1;
            if (v->stage[i] == 1u) rising = 1;
        }
    }
    v->amp = amp;
    if (!live && !rising) {              /* every carrier has faded: the note is over */
        v->active = 0;
        return 0;
    }
    pitch = v->freq * pitch_lfo;
    if (pt.peg_amt != 0.0f) {
        if (v->peg > 1e-4f)
            v->peg -= v->peg * pt.peg_c;
        else
            v->peg = 0.0f;
        pitch *= fm_exp2f(pt.peg_amt * v->peg * 2.0f);
    }
    for (i = 0; i < NOP; i++) {
        float x = (pt.fixed >> i & 1u) ? pt.fix_inc[i] : fm_minf(0.49f, pitch * pt.ratio[i] * (1.0f / SR));
        v->inc[i] = (uint32_t)(int32_t)(x * 4294967296.0f);
        v->g[i] = pt.car[i] ? v->env[i] * pt.lvl[i] * v->vel
                            : v->env[i] * pt.lvl[i] * v->key_amt * v->vel_mod;
    }
    return 1;
}

/* the operators, 6 down to 1: a modulator always has the higher number */
static void voice_run(voice_t *v, float *buf, uint32_t n, float gain)
{
    float *o = v->out, fb1 = v->fb1, fb2 = v->fb2, fb_amt = pt.fb_amt;
    uint32_t fb_src = pt.fb_src, fb_dst = pt.fb_dst, s;
    int i;
    for (s = 0; s < n; s++) {
        float acc = 0.0f;
        for (i = NOP - 1; i >= 0; i--) {
            float g = v->g[i], m, r;
            if (g == 0.0f) {             /* silent: most patches leave operators off */
                o[i] = 0.0f;
                if ((uint32_t)i == fb_src) {
                    fb2 = fb1;
                    fb1 = 0.0f;
                }
                v->ph[i] += v->inc[i];
                continue;
            }
            m = o[pt.m0[i]] + o[pt.m1[i]] + o[pt.m2[i]];
            if ((uint32_t)i == fb_dst)
                m += (fb1 + fb2) * 0.5f * fb_amt;
            r = sine_u(v->ph[i] + ((uint32_t)(int32_t)(m * 65536.0f) << 16)) * g;
            o[i] = r * pt.scale[i];
            if ((uint32_t)i == fb_src) {
                fb2 = fb1;
                fb1 = r;
            }
            v->ph[i] += v->inc[i];
            if (pt.car[i])
                acc += o[i];
        }
        buf[s] += acc * gain;
    }
    v->fb1 = fb1;
    v->fb2 = fb2;
}

static float lfo_block(void)
{
    float lp, lfo;
    lfo_ph += pt.lfo_step;
    if (lfo_ph >= 1.0f) {
        lfo_ph -= fm_floorf(lfo_ph);
        rnd ^= rnd << 13;
        rnd ^= rnd >> 17;
        rnd ^= rnd << 5;
        lfo_sh = (float)(int32_t)(rnd >> 8) * (2.0f / 16777216.0f) - 1.0f;
    }
    lp = lfo_ph;
    switch (pt.lfo_wave) {
    case 1: lfo = 1.0f - 2.0f * lp; break;
    case 2: lfo = 2.0f * lp - 1.0f; break;
    case 3: lfo = lp < 0.5f ? 1.0f : -1.0f; break;
    case 4: lfo = fm_sin_turns(lp); break;
    case 5: lfo = lfo_sh; break;
    default: lfo = lp < 0.5f ? 4.0f * lp - 1.0f : 3.0f - 4.0f * lp;
    }
    if (pt.lfo_delay_step > 0.0f && lfo_delay < 1.0f) {
        lfo_delay = fm_minf(1.0f, lfo_delay + pt.lfo_delay_step);
        lfo *= lfo_delay * lfo_delay;
    } else
        lfo_delay = 1.0f;
    return lfo;
}

void hx_render(float *out, uint32_t n)
{
    uint32_t base, i, count = 0;

    if (!pend_busy && pend_seen != pend_seq) {
        pend_seen = pend_seq;
        decode(pend);
    }
    while (nq_r != nq_w) {
        uint32_t e = nq[nq_r % NQ], note = e >> 8, vel = e & 0x7Fu;
        nq_r = nq_r + 1u;
        if (note == HX_ALL_OFF) hx_all_off();
        else if (vel) hx_note_on(note, vel);
        else hx_note_off(note);
    }

    for (i = 0; i < n; i++)
        out[i] = 0.0f;
    for (base = 0; base < n; base += BLK) {
        uint32_t blk = n - base < BLK ? n - base : BLK;
        float lfo = lfo_block();
        float pitch_lfo = pt.pmd > 0.0f ? fm_exp2f(pt.pmd * lfo * (1.0f / 12.0f)) : 1.0f;
        float gain = 1.0f - pt.amd * (0.5f - 0.5f * lfo);
        for (i = 0; i < HX_VOICES; i++)
            if (V[i].active && voice_block(&V[i], pitch_lfo))
                voice_run(&V[i], out + base, blk, gain);
    }
    for (i = 0; i < HX_VOICES; i++)
        count += V[i].active;
    sounding = count;
    if (!count)
        return;                          /* silence stays exactly 0 */
    for (i = 0; i < n; i++)
        out[i] = fm_tanhf(out[i] * 0.8f);
}
