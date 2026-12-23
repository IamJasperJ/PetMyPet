#!/bin/bash
set -eu
app=$1
dir=$(mktemp -d)
clang -fobjc-arc -framework AppKit -framework CoreGraphics "$(dirname "$0")/FullScreenFixture.m" -o "$dir/fullscreen"
PETMYPET_HOME="$dir" CODEX_HOME="$dir" "$app" >"$dir/app.log" 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true' EXIT
sleep 3
"$dir/fullscreen" "$pid"
