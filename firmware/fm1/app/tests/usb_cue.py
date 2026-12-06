#!/usr/bin/env python3
"""The FM-1 as the studio's cue output, in the host simulator: what the computer plays over USB comes out of the
headphones as sent, at any MASTER position (the pot is the studio's track volume), and nothing comes out otherwise.

  app/tests/usb_cue.py HOST_EXE OUTDIR"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "platform" / "tests"))
from host_usb_audio_test import run, wav_read, wav_write  # noqa: E402


def main() -> int:
    exe, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    n = 22050
    sig = [(round(12000 * math.sin(2 * math.pi * 997 * i / 44100)), (i * 7) % 20000 - 10000) for i in range(n)]
    wav_write(out / "cue_in.wav", sig)
    for master in (4096, 1024, 0):
        run(exe, out, f"master {master}\nwait 100\nwav cue_out.wav\nusb_play cue_in.wav\nwait 800\n"
                      f"expect usb_play_frames {n}\nwavstop\n")
        nch, bits, got = wav_read(out / "cue_out.wav")
        assert nch == 2 and bits == 16, (nch, bits)
        start = next((i for i, f in enumerate(got) if f != (0, 0)), None)
        assert start is not None, f"MASTER {master}: the cue made no sound"
        assert start + n <= len(got), (start, len(got))
        err = max(abs(got[start + i][c] - sig[i][c]) for i in range(n) for c in (0, 1))
        assert err <= 2, f"MASTER {master}: the cue is not as sent (off by {err})"
        assert all(f == (0, 0) for f in got[start + n:]), "silence after the cue"
        print(f"  ok the cue over USB at MASTER {master}: out as sent (within {err}), silence around it")
    return 0


if __name__ == "__main__":
    sys.exit(main())
