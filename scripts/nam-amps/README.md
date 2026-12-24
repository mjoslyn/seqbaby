# seqbaby's own amp captures

The guitar's amps, and the list on the rack's `nam amp` stage, are Neural Amp
Modeler captures made here, so nothing in them belongs to anyone else. No real
amplifier was recorded: each is trained on `ampsim.c`, a component-level
simulation of that kind of amp (triode stages on their load lines with grid
conduction and cathode bypass, the tone stack as a network, a push-pull output
pair on a sagging supply, the speaker's impedance), too slow for a browser.

```
gcc -O3 -ffast-math -march=native -o /tmp/ampsim ampsim.c -lm
node make-di.mjs /tmp/di.f32                      # 2.5 minutes of this engine's strings
/tmp/ampsim brit /tmp/di.f32 /tmp/brit.f32
python train.py brit /tmp/di.f32 /tmp/brit.f32 /tmp/nams/brit.nam 33     # torch, minutes on one core
node pack.mjs /tmp/nams                           # writes public/js/namAmps.js
```

The bass's amps (`public/js/namBassAmps.js`) are made the same way, on bass
strings and with a longer memory, since a low E is 24ms a cycle:

```
node make-bass-di.mjs /tmp/bdi.f32
/tmp/ampsim svt /tmp/bdi.f32 /tmp/svt.f32
LONG=1 python train.py svt /tmp/bdi.f32 /tmp/svt.f32 /tmp/bnams/svt.nam 40
node pack.mjs /tmp/bnams bass
```

The hi-gain amp is the hardest to learn, so it had another hour, going on from
its first run (`train.py hi ... hi_long.nam 60 hi.nam`): error 6.9% to 4.1%.
