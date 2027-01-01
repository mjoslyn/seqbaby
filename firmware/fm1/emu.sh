#!/bin/sh
# The firmware as a browser emulator, published into the site at /fm1/:
# fm1-base's page running this same app.c in WebAssembly, with its USB MIDI
# offered to the studio (the "port" part: a BroadcastChannel, same origin).
# Needs Zig at the version fm1-base pins (platform/tools/setup_toolchain.sh fetches
# it, or point ZIG at one: the ziglang package on PyPI has it). Run it after changing app/.
set -e
cd "$(dirname "$0")"
[ -d platform/tools ] || ./setup.sh
python3 platform/tools/build.py app --web
out=../../public/fm1
rm -rf "$out"
mkdir -p "$out/parts"
cp app/build/emu/index.html app/build/emu/app.js app/build/emu/app.wasm app/build/emu/app_worklet.js app/build/emu/worklet.js "$out/"
cp app/build/emu/parts/*.js "$out/parts/"
# the page's fonts are fm1-base's site's: without them it uses the system's
sed -i '/fonts\/fonts.css/d' "$out/index.html"
# seqbaby's own part of the page: the mapping drawn on the panel, and how to use it
python3 - "$out/index.html" emu-help.html <<'PY'
import sys
page, add = sys.argv[1], sys.argv[2]
s = open(page, encoding="utf-8").read()
assert s.count("</main>") == 1, "the emulator page has changed: no single </main>"
s = s.replace("<title>seqbaby in the browser</title>", "<title>seqbaby: the FM-1 controller, emulated</title>")
s = s.replace("</main>", open(add, encoding="utf-8").read() + "</main>")
open(page, "w", encoding="utf-8").write(s)
PY
chmod 644 "$out"/* "$out"/parts/* 2>/dev/null || true
echo "emulator: public/fm1 ($(du -sk "$out" | cut -f1) KB)"
