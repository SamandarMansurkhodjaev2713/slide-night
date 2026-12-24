#!/bin/sh
# Half-size copies of everything the room is painted with, for phones: art/small.sh <path to blender>
# Made here once, so that a phone neither downloads the big ones nor spends its first second shrinking them.
cd "$(dirname "$0")/../public/room" || exit 1
mkdir -p small
for f in lm-*.webp tex-*.webp; do
  w=$(sips -g pixelWidth "$f" | awk '/pixelWidth/ { print $2 }')
  "$1" -b -P ../../art/webp.py -- 88 "$f" "small/$f" "w=$((w / 2))" >/dev/null 2>&1
done
ls -la small
