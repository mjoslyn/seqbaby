"""Train one NAM capture (an A1 WaveNet) on ampsim's output.
   python train.py <name> <in.f32> <out.f32> <capture.nam> [minutes] [start.nam]
LONG=1 gives it 64ms of memory instead of 29, for the bass amps.
With start.nam, training goes on from that capture, at a gentler rate.
The last 12 seconds are held out; the printed ESR is on those."""
import json, math, os, sys, time
import numpy as np, torch
import torch.nn as nn, torch.nn.functional as F
torch.set_num_threads(1); torch.set_flush_denormal(True); torch.manual_seed(3)
name, fi, fo, dst = sys.argv[1:5]; minutes = float(sys.argv[5]) if len(sys.argv) > 5 else 15
x = torch.from_numpy(np.fromfile(fi, np.float32).copy()); y = torch.from_numpy(np.fromfile(fo, np.float32).copy())
D0 = [1, 2, 4, 8, 16, 32, 64]; D1 = [128, 256, *([512] if os.environ.get("LONG") else []), 1, 2, 4, 8, 16, 32, 64, 128]   # ~29ms of memory: the speaker's bump and the coupling caps
C0, C1 = 12, 6
def act(v):   # NAM's own fast tanh, which is what every player runs
    a = v.abs(); v2 = v * v
    return v * (2.45550750702956 + 2.45550750702956 * a + (0.893229853513558 + 0.821226666969744 * a) * v2) / (2.44506634652299 + (2.44506634652299 + v2) * (v + 0.814642734961073 * v * a).abs())
class Arr(nn.Module):
    def __init__(s, cin, ch, h, dil, hb):
        super().__init__(); s.d = dil; s.re = nn.Conv1d(cin, ch, 1, bias=False)
        s.cv = nn.ModuleList(nn.Conv1d(ch, ch, 3, dilation=d) for d in dil)
        s.mx = nn.ModuleList(nn.Conv1d(1, ch, 1, bias=False) for _ in dil)
        s.l1 = nn.ModuleList(nn.Conv1d(ch, ch, 1) for _ in dil); s.hd = nn.Conv1d(ch, h, 1, bias=hb)
    def forward(s, v, c, head, n):
        v = s.re(v)
        for i in range(len(s.d)):
            z = act(s.cv[i](v) + s.mx[i](c)[..., -(v.shape[-1] - 2 * s.d[i]):])
            head = z[..., -n:] if head is None else head[..., -n:] + z[..., -n:]
            v = v[..., -z.shape[-1]:] + s.l1[i](z)
        return v, s.hd(head)
    def weights(s):
        w = [s.re.weight]
        for i in range(len(s.d)): w += [s.cv[i].weight, s.cv[i].bias, s.mx[i].weight, s.l1[i].weight, s.l1[i].bias]
        w.append(s.hd.weight)
        if s.hd.bias is not None: w.append(s.hd.bias)
        return w
a0 = Arr(1, C0, C1, D0, False); a1 = Arr(C0, C1, 1, D1, True); SC = 0.02
RF = 2 * (sum(D0) + sum(D1))
def net(v):
    n = v.shape[-1] - RF; c = v; m = n + 2 * sum(D1)
    u, h = a0(v, c, None, m); _, h = a1(u, c, h, n); return h * SC
ps = [*a0.parameters(), *a1.parameters()]; LR = 5e-3
if len(sys.argv) > 6:
    LR = 2.5e-3; w = torch.tensor(json.load(open(sys.argv[6]))["weights"]); at = 0
    with torch.no_grad():
        for q in a0.weights() + a1.weights(): q.copy_(w[at:at + q.numel()].view_as(q)); at += q.numel()
    assert at == len(w) - 1
opt = torch.optim.Adam(ps, lr=LR)
hold = 12 * 48000; N = 4096; B = 10; tr = len(x) - hold
def pre(v): return v[..., 1:] - 0.85 * v[..., :-1]
def loss_fn(p, t):
    # per clip, so quiet playing counts as much as loud
    e = ((p - t) ** 2).mean(-1) / ((t ** 2).mean(-1) + 1e-5) + ((pre(p) - pre(t)) ** 2).mean(-1) / ((pre(t) ** 2).mean(-1) + 1e-6)
    s = 0
    for k in (256, 1024):
        w = torch.hann_window(k); P = torch.stft(p, k, k // 2, window=w, return_complex=True).abs(); T = torch.stft(t, k, k // 2, window=w, return_complex=True).abs()
        s = s + ((P - T) ** 2).sum((-1, -2)).sqrt() / ((T ** 2).sum((-1, -2)).sqrt() + 1e-2)
    return (e.clamp(max=50)).mean() + 0.1 * s.mean()
def val():
    with torch.no_grad():
        v = x[tr - RF:][None, None]; p = net(v)[0, 0]; t = y[tr:]
        return [float(((p[k*hold//4:(k+1)*hold//4] - t[k*hold//4:(k+1)*hold//4]) ** 2).sum() / (t[k*hold//4:(k+1)*hold//4] ** 2).sum()) for k in range(4)]
t0 = time.time(); it = 0; best = (9, None)
if len(sys.argv) > 6:
    v = val(); best = (sum(v) / 4, [p.detach().clone() for p in ps]); print(name, "starts at esr", " ".join(f"{e:.4f}" for e in v), flush=True)
while True:
    f = (time.time() - t0) / (60 * minutes)
    if f >= 1: break
    for g in opt.param_groups: g["lr"] = LR * min(1, it / 100 + .02) * (0.01 + 0.99 * 0.5 * (1 + math.cos(math.pi * f)))
    i = torch.randint(RF, tr - N, (B,)); X = torch.stack([x[k - RF:k + N] for k in i])[:, None]; Y = torch.stack([y[k:k + N] for k in i])
    l = loss_fn(net(X)[:, 0], Y); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(ps, 1.0); opt.step(); it += 1
    if it % 500 == 0:
        v = val(); m = sum(v) / 4
        if m < best[0]: best = (m, [p.detach().clone() for p in ps])
        print(name, it, f"{f:.0%}", f"loss {float(l):.4f} esr", " ".join(f"{e:.4f}" for e in v), flush=True)
v = val()
if best[1] is not None and best[0] < sum(v) / 4:
    with torch.no_grad():
        for p, b in zip(ps, best[1]): p.copy_(b)
v = val(); print(name, "done", it, "esr", " ".join(f"{e:.4f}" for e in v))
# loudness as NAM states it: the level at a line-level playing strength (the third held-out clip's gain)
with torch.no_grad(): p = net(x[tr - RF:][None, None])[0, 0]
loud = 10 * math.log10(float((p[hold//4:hold//2] ** 2).mean()) + 1e-12)
L = lambda cin, ch, h, d, hb: dict(input_size=cin, condition_size=1, head_size=h, channels=ch, kernel_size=3, dilations=d, activation="Tanh", gated=False, head_bias=hb)
w = torch.cat([q.detach().flatten() for q in a0.weights() + a1.weights()] + [torch.tensor([SC])]).tolist()
json.dump(dict(version="0.5.4", architecture="WaveNet", config=dict(layers=[L(1, C0, C1, D0, False), L(C0, C1, 1, D1, True)], head=None, head_scale=SC),
    weights=[float(f"{q:.7g}") for q in w], sample_rate=48000, metadata=dict(name=name, loudness=round(loud, 2), modeled_by="seqbaby", gear_type="amp")), open(dst, "w"))
