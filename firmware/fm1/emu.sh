#!/bin/sh
# The firmware as a browser emulator, published into the site at /fm1/:
# fm1-base's page running this same app.c in WebAssembly, with its USB MIDI
# offered to the studio (the "port" part: a BroadcastChannel, same origin).
# Needs emcc (Emscripten, a current one: emsdk). Run it after changing app/.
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
chmod 644 "$out"/* "$out"/parts/* 2>/dev/null || true
echo "emulator: public/fm1 ($(du -sk "$out" | cut -f1) KB)"
