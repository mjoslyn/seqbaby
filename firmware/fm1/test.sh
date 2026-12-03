#!/bin/sh
# The firmware in fm1-base's host simulator: the real app/app.c on a simulated
# FM-1, driven by app/tests/*.txt. Needs ./setup.sh once, a C compiler and
# Python with Pillow. No hardware and no JieLi toolchain.
set -e
cd "$(dirname "$0")"
[ -d platform/tools ] || ./setup.sh
python3 platform/tools/build.py app --host >/dev/null 2>&1 || python3 platform/tools/build.py app --host
fails=0
for t in app/tests/*.txt; do
    echo "== $t"
    out=$(app/build/host/seqbaby_host "$t" app/build/host) || true
    echo "$out" | grep -v '^  ok' || true
    if echo "$out" | grep -q '^FAIL'; then fails=1; fi
done
if command -v node >/dev/null 2>&1; then    # the voice against the studio's own (voice-check.mjs)
    echo "== voice-check"
    out=$(node voice-check.mjs) || fails=1
    echo "$out" | grep -v '^  ok' || true
fi
[ "$fails" = 0 ] && echo "firmware host tests: ok" || { echo "firmware host tests: FAILED"; exit 1; }
