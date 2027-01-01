#!/bin/sh
# The firmware's version, X.Y, from app/proto.h: what its hello says is what a release is called.
set -e
cd "$(dirname "$0")"
v=$(awk '$2 == "SQ_FW_MAJOR" { a = $3 } $2 == "SQ_FW_MINOR" { b = $3 } END { sub(/u$/, "", a); sub(/u$/, "", b); print a "." b }' app/proto.h)
case "$v" in [0-9]*.[0-9]*) echo "$v" ;; *) echo "no version in app/proto.h" >&2; exit 1 ;; esac
