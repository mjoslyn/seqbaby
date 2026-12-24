// Offline guitar amp heads, component by component, for training seqbaby's own
// NAM captures on (see README.md here). Far too slow and too oversampled to run
// in a browser, which is the point: the network learns what comes out.
//
//   ampsim <amp> <in.f32> <out.f32>      mono float32 at 48kHz, 1.0 = one volt
//
// Per stage: a 12AX7 on its load line (Koren's equations), the cathode bypass
// cap, and the coupling cap with grid conduction, so a hard-hit stage shifts
// its own bias and recovers. Then the FMV tone stack solved as the network it
// is, a push-pull output stage on a supply that sags, and the speaker's
// impedance bump. No cab: that comes after, in the engine.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define OS 8
#define FS (48000.0 * OS)
#define PI 3.14159265358979323846

// ---- triode ---------------------------------------------------------------
static double koren(double vpk, double vgk) {
  const double mu = 100, ex = 1.4, kg = 1060, kp = 600, kvb = 300;
  if (vpk < 0.1) vpk = 0.1;
  double e = vpk / kp * log1p(exp(fmin(500, kp * (1 / mu + vgk / sqrt(kvb + vpk * vpk)))));
  return e > 0 ? 2 * pow(e, ex) / kg : 0;
}
#define TN 4096
#define TLO (-8.0)
#define THI 2.0
typedef struct { double B, Rp, Rk, Ck, Cc, Rs, fmiller, att;     // the parts
  double tab[TN + 1], vk, vc, lp, idle, hpx, hpy; } Tri;
static double tri_ip(const Tri *t, double vgk) {
  double u = (vgk - TLO) / (THI - TLO) * TN;
  if (u < 0) u = 0; if (u > TN - 1e-6) u = TN - 1e-6;
  int i = (int)u; return t->tab[i] + (t->tab[i + 1] - t->tab[i]) * (u - i);
}
static void tri_init(Tri *t) {
  for (int i = 0; i <= TN; i++) {
    double vgk = TLO + (THI - TLO) * i / TN, lo = 0, hi = t->B / t->Rp;
    for (int k = 0; k < 50; k++) { double m = 0.5 * (lo + hi); if (koren(t->B - m * t->Rp, vgk) > m) lo = m; else hi = m; }
    t->tab[i] = 0.5 * (lo + hi);
  }
  double vk = 1; for (int k = 0; k < 4000; k++) vk += 0.02 * (tri_ip(t, -vk) * t->Rk - vk);
  t->vk = vk; t->idle = tri_ip(t, -vk); t->vc = 0; t->lp = 0;
}
// in: volts at the coupling cap; out: volts of swing at the plate (inverted), scaled by att
static double tri_run(Tri *t, double x) {
  const double Rg = 1e6, Rgk = 2500;
  double open = (x - t->vc) * Rg / (Rg + t->Rs), vgk = open - t->vk, vg = open;
  // grid conduction: past about zero volts the grid is a diode through ~2.5k
  double s = 0.06, over = s * log1p(exp(fmin(400, (vgk + 0.1) / s)));
  vg = open - over * (1 - Rgk / (Rgk + t->Rs));
  double i = (x - t->vc - vg) / t->Rs;
  t->vc += i / (t->Cc * FS);
  t->lp += (1 - exp(-2 * PI * t->fmiller / FS)) * (vg - t->lp);
  double ip = tri_ip(t, t->lp - t->vk);
  t->vk += (ip - t->vk / t->Rk) / (t->Ck * FS);
  return -(ip - t->idle) * t->Rp * t->att;
}

// ---- filters ----------------------------------------------------------------
typedef struct { double b[4], a[4], z[3]; } F3;
static double f3(F3 *f, double x) {
  double y = f->b[0] * x + f->z[0];
  f->z[0] = f->b[1] * x - f->a[1] * y + f->z[1];
  f->z[1] = f->b[2] * x - f->a[2] * y + f->z[2];
  f->z[2] = f->b[3] * x - f->a[3] * y; return y;
}
// The treble / middle / bass network of nearly every guitar amp (Yeh & Smith's
// transfer function of it), bilinear at the oversampled rate.
static void tmb(F3 *f, double t, double m, double l, double R1, double R2, double R3, double R4, double C1, double C2, double C3) {
  double b1 = t*C1*R1 + m*C3*R3 + l*(C1*R2 + C2*R2) + (C1*R3 + C2*R3);
  double b2 = t*(C1*C2*R1*R4 + C1*C3*R1*R4) - m*m*(C1*C3*R3*R3 + C2*C3*R3*R3) + m*(C1*C3*R1*R3 + C1*C3*R3*R3 + C2*C3*R3*R3)
    + l*(C1*C2*R1*R2 + C1*C2*R2*R4 + C1*C3*R2*R4) + l*m*(C1*C3*R2*R3 + C2*C3*R2*R3) + (C1*C2*R1*R3 + C1*C2*R3*R4 + C1*C3*R3*R4);
  double b3 = l*m*(C1*C2*C3*R1*R2*R3 + C1*C2*C3*R2*R3*R4) - m*m*(C1*C2*C3*R1*R3*R3 + C1*C2*C3*R3*R3*R4)
    + m*(C1*C2*C3*R1*R3*R3 + C1*C2*C3*R3*R3*R4) + t*C1*C2*C3*R1*R3*R4 - t*m*C1*C2*C3*R1*R3*R4 + t*l*C1*C2*C3*R1*R2*R4;
  double a1 = (C1*R1 + C1*R3 + C2*R3 + C2*R4 + C3*R4) + m*C3*R3 + l*(C1*R2 + C2*R2);
  double a2 = m*(C1*C3*R1*R3 - C2*C3*R3*R4 + C1*C3*R3*R3 + C2*C3*R3*R3) + l*m*(C1*C3*R2*R3 + C2*C3*R2*R3)
    - m*m*(C1*C3*R3*R3 + C2*C3*R3*R3) + l*(C1*C2*R2*R4 + C1*C2*R1*R2 + C1*C3*R2*R4 + C2*C3*R2*R4)
    + (C1*C2*R1*R4 + C1*C3*R1*R4 + C1*C2*R3*R4 + C1*C2*R1*R3 + C1*C3*R3*R4 + C2*C3*R3*R4);
  double a3 = l*m*(C1*C2*C3*R1*R2*R3 + C1*C2*C3*R2*R3*R4) - m*m*(C1*C2*C3*R1*R3*R3 + C1*C2*C3*R3*R3*R4)
    + m*(C1*C2*C3*R3*R3*R4 + C1*C2*C3*R1*R3*R3 - C1*C2*C3*R1*R3*R4) + l*C1*C2*C3*R1*R2*R4 + C1*C2*C3*R1*R3*R4;
  double c = 2 * FS, c2 = c*c, c3 = c2*c;
  double A0 = 1 + a1*c + a2*c2 + a3*c3;
  f->b[0] = (b1*c + b2*c2 + b3*c3)/A0; f->b[1] = (b1*c - b2*c2 - 3*b3*c3)/A0;
  f->b[2] = (-b1*c - b2*c2 + 3*b3*c3)/A0; f->b[3] = (-b1*c + b2*c2 - b3*c3)/A0;
  f->a[1] = (3 + a1*c - a2*c2 - 3*a3*c3)/A0; f->a[2] = (3 - a1*c - a2*c2 + 3*a3*c3)/A0; f->a[3] = (1 - a1*c + a2*c2 - a3*c3)/A0;
  memset(f->z, 0, sizeof f->z);
}
typedef struct { double b0, b1, b2, a1, a2, z1, z2; } BQ;
static double bq(BQ *f, double x) { double y = f->b0*x + f->z1; f->z1 = f->b1*x - f->a1*y + f->z2; f->z2 = f->b2*x - f->a2*y; return y; }
static BQ rbj(char k, double f, double q, double db) {
  double w = 2*PI*f/FS, c = cos(w), s = sin(w), al = s/(2*q), A = pow(10, db/40), sq = 2*sqrt(A)*s/2*M_SQRT2, b0,b1,b2,a0,a1,a2;
  if (k == 'l') { b0=b2=(1-c)/2; b1=1-c; a0=1+al; a1=-2*c; a2=1-al; }
  else if (k == 'h') { b0=b2=(1+c)/2; b1=-(1+c); a0=1+al; a1=-2*c; a2=1-al; }
  else if (k == 'p') { b0=1+al*A; b1=-2*c; b2=1-al*A; a0=1+al/A; a1=-2*c; a2=1-al/A; }
  else { b0=A*((A+1)+(A-1)*c+sq); b1=-2*A*((A-1)+(A+1)*c); b2=A*((A+1)+(A-1)*c-sq); a0=(A+1)-(A-1)*c+sq; a1=2*((A-1)-(A+1)*c); a2=(A+1)-(A-1)*c-sq; }
  BQ r = { b0/a0, b1/a0, b2/a0, a1/a0, a2/a0, 0, 0 }; return r;
}

// ---- the amps ----------------------------------------------------------------
typedef struct { double Rk, Ck, Cc, Rs, fm, att; } Stage;
typedef struct {
  const char *name; int n, stackAt; Stage st[4];          // stages, and the stack sits after stage stackAt
  double t, m, l; int fmv;                                // stack knobs; 0 fender, 1 marshall, 2 top boost, -1 none
  double vol;                                             // after the stack: volts into what follows it
  double bright;                                          // dB of bright cap across the volume
  double pwr, bias, sagR, sagT;                           // drive into the output pair, bias (AB..A), supply
  double resDb, topDb, topF;                              // speaker impedance: bump at 110Hz, rise above topF
  double low;                                             // bass amps: where the output transformer starts (0: a guitar's)
  double mf, mdb, blend;                                  // a voicing bell; and clean lows mixed back under the dirt
} Amp;
static const Amp AMPS[] = {
  // big American combo: one stage, the scooped stack, a recovery stage, big clean output
  { "clean", 2, 0, {{1500,25e-6,47e-9,68e3,12000,.75},{1500,25e-6,20e-9,100e3,11000,.20}}, .58,.6,.45, 0, .16, 4, 1.7, .30, .10, .10, 4, 3, 2600 },
  // tweed: no stack to lose level in, small cathode-biased pair, soft supply
  { "tweed", 2, 0, {{1500,25e-6,20e-9,68e3,9000,.65},{1500,25e-6,20e-9,150e3,8000,.20}}, .5,.5,.5, -1, .070, 2, 1.5, .55, .30, .14, 5, 3, 2400 },
  // chime: a top boost stack into four small bottles, class A, no feedback
  { "ac", 2, 1, {{1500,25e-6,20e-9,68e3,12000,.05},{1500,25e-6,20e-9,100e3,12000,.75}}, .62,.5,.42, 2, .85, 2, 1.1, .75, .16, .09, 5, 6, 2200 },
  // plexi: two hot stages, the stack, and an output pair doing most of the work
  { "brit", 2, 1, {{2700,.68e-6,2.2e-9,68e3,11000,.22},{820,100e-6,22e-9,220e3,10000,.75}}, .6,.7,.45, 1, .42, 5, 1.9, .28, .20, .10, 5, 4, 2500 },
  // hot rod: a third stage biased cold in front of the same amp
  { "lead", 3, 2, {{2700,.68e-6,2.2e-9,68e3,10000,.32},{10000,.68e-6,22e-9,330e3,9000,.26},{820,100e-6,22e-9,220e3,9000,.75}}, .6,.65,.45, 1, .22, 2, 1.0, .28, .14, .10, 5, 4, 2700 },
  // modern: four in a row, lows cut early so mutes stay tight, put back at the speaker
  { "hi", 4, 3, {{1800,.68e-6,1.0e-9,68e3,9500,.36},{1800,1e-6,2.2e-9,330e3,8500,.22},{39000,.1e-6,20e-9,330e3,8000,.30},{820,100e-6,22e-9,220e3,8000,.75}}, .55,.42,.6, 1, .20, 0, .75, .28, .06, .08, 7, 5, 2600 },
  // jazz: transistors. Clean until the rails, and the rails are a long way off
  // ---- bass amps: transformers and speakers that go an octave lower
  // flip-top: two stages and a small cathode-biased pair, all middle, breaks up round
  { "flip", 2, 0, {{1500,25e-6,47e-9,68e3,6500,.60},{1500,25e-6,47e-9,150e3,5500,.20}}, .5,.5,.5, -1, .026, 0, 1.6, .5, .22, .14, 4, 0, 2400, 26, 420, 3 },
  // valve stack: a lot of bottles. Clean and wide until the preamp gives, then it growls
  { "svt", 3, 1, {{1500,25e-6,47e-9,68e3,9000,.045},{1500,25e-6,47e-9,100e3,9000,.12},{1500,25e-6,47e-9,220e3,8000,.32}}, .5,.5,.5, -1, .06, 1, 1.15, .4, .10, .12, 4, 2, 2600, 24, 650, -3 },
  // British head: the plexi's circuit with bigger caps, driven at the output
  { "pig", 2, 1, {{1500,25e-6,22e-9,68e3,8000,.08},{820,100e-6,47e-9,220e3,8000,.70}}, .5,.8,.75, 1, .14, 1, 1.5, .4, .16, .10, 4, 2, 2400, 28, 700, 2 },
  // solid state: transistors with a hard edge and a lift where the strings bite
  { "gk", 0, -1, {{0}}, .5,.5,.5, -1, 1.0, 0, 3, .9, .02, .10, 2, 1, 3000, 22, 1900, 4 },
  // grit: a modern overdriven preamp, everything under 200Hz kept clean and put back
  { "grit", 3, 2, {{2700,.68e-6,2.2e-9,68e3,9000,.20},{4700,1e-6,4.7e-9,330e3,7000,.30},{1500,25e-6,22e-9,220e3,6000,.22}}, .5,.5,.5, -1, .30, 0, .8, .4, .04, .10, 3, 1, 2600, 24, 900, 2, .9 },
  { "jazz", 0, -1, {{0}}, .45,.6,.5, 0, 1.0, 1, 5, .9, .02, .10, 2, 1, 3000 },
};
static double softplus(double x) { return x > 40 ? x : log1p(exp(x)); }

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "ampsim <amp> <in.f32> <out.f32>\n"); return 2; }
  const Amp *A = 0; for (unsigned i = 0; i < sizeof AMPS / sizeof *AMPS; i++) if (!strcmp(AMPS[i].name, argv[1])) A = &AMPS[i];
  if (!A) return 2;
  FILE *fi = fopen(argv[2], "rb"), *fo = fopen(argv[3], "wb"); if (!fi || !fo) return 1;
  Tri T[4];
  for (int i = 0; i < A->n; i++) { const Stage *s = &A->st[i]; Tri t = { .B = 290, .Rp = 100e3, .Rk = s->Rk, .Ck = s->Ck, .Cc = s->Cc, .Rs = s->Rs, .fmiller = s->fm, .att = s->att }; tri_init(&t); T[i] = t; }
  F3 stack; int fmv = A->fmv;
  double lt = pow(10, 1.6 * (A->l - 1));                  // the bass pot is a log taper
  if (fmv == 1) tmb(&stack, A->t, A->m, lt, 220e3, 1e6, 25e3, 33e3, 470e-12, 22e-9, 22e-9);
  else if (fmv == 2) tmb(&stack, A->t, .4, lt, 1e6, 1e6, 10e3, 100e3, 50e-12, 22e-9, 22e-9);
  else tmb(&stack, A->t, A->m, lt, 250e3, 250e3, 10e3, 100e3, 250e-12, 100e-9, 47e-9);
  BQ up[4], dn[4]; const double q8[4] = { .5098, .6013, .9000, 2.5629 };
  for (int i = 0; i < 4; i++) up[i] = dn[i] = rbj('l', 20500, q8[i], 0);
  BQ bright = rbj('s', 1800, .7, A->bright), hp = rbj('h', A->low ? A->low : 45, .7, 0), otl = rbj('l', 11000, .6, 0), pre = rbj('h', 25, .7, 0);
  BQ res = rbj('p', A->low ? 62 : 110, 1.0, A->resDb), top = rbj('s', A->topF, .7, A->topDb);
  BQ mid = rbj('p', A->mf ? A->mf : 1000, .8, A->mdb), lo1 = rbj('l', 200, .7, 0), hi1 = rbj('h', 200, .7, 0);
  double B = 1, dcx = 0, dcy = 0; float x;
  double i0 = pow(softplus(A->bias * 6) / 6, 1.5);
  long warm = 48000;                                       // settle the supplies and caps on silence
  while (1) {
    int warming = warm > 0; if (warming) { x = 0; warm--; } else if (fread(&x, 4, 1, fi) != 1) break;
    double y = 0;
    for (int o = 0; o < OS; o++) {
      double u = o ? 0 : x * OS;
      for (int i = 0; i < 4; i++) u = bq(&up[i], u);
      u = bq(&pre, u);
      double keep = 0; if (A->blend) { keep = bq(&lo1, u); keep *= 4; keep = keep / sqrt(1 + keep * keep / 1.5); u = bq(&hi1, u); }
      if (A->n == 0) { u = fmv >= 0 ? f3(&stack, u) * 6 : bq(&mid, u) * 1.6; u = u / pow(1 + pow(fabs(u) / 3, 4), .25); }
      for (int i = 0; i < A->n; i++) {
        u = tri_run(&T[i], u);
        if (i == A->stackAt) { if (fmv >= 0) u = f3(&stack, u); u = bq(&bright, u) * A->vol; if (A->mdb) u = bq(&mid, u); }
      }
      // phase inverter, then two halves of an output stage pulling in turn
      double d = u * A->pwr * .25; d = d / pow(1 + pow(fabs(d) / 2.6, 3), 1. / 3);
      double ia = pow(softplus((A->bias + d) * 6) / 6, 1.5), ib = pow(softplus((A->bias - d) * 6) / 6, 1.5);
      double lim = 1.1 * B; ia = ia / pow(1 + pow(ia / lim, 5), .2); ib = ib / pow(1 + pow(ib / lim, 5), .2);
      // the reservoir: pulled down by what the pair draws, back up through the rectifier
      B += ((1 - A->sagR * fmax(0, ia + ib - 2 * i0)) - B) / (A->sagT * FS);
      double p = bq(&otl, bq(&hp, ia - ib));
      p = bq(&top, bq(&res, p));
      if (A->blend) p = .55 * p + A->blend * keep;
      for (int i = 0; i < 4; i++) p = bq(&dn[i], p);
      y = p;
    }
    if (warming) continue;
    double z = y - dcx + .9995 * dcy; dcx = y; dcy = z;
    float f = (float)(z * .5); fwrite(&f, 4, 1, fo);
  }
  fclose(fo); return 0;
}
