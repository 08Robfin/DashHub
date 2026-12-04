#!/bin/sh
# Stills for review: capture/qa.sh <composition> <label> <frame>...  ->  out/qa/<label>-<comp>-fNNNN.jpg and a contact sheet
comp=$1; label=$2; shift 2
for f in "$@"; do
  npx remotion still src/index.ts "$comp" "out/qa/$label-$comp-f$(printf %04d "$f").jpg" --frame="$f" --image-format=jpeg --jpeg-quality=92 --log=error >/dev/null 2>&1 || echo "frame $f failed"
done
n=$#; cols=3; [ "$comp" = Launch9x16 ] && cols=5
rows=$(( (n + cols - 1) / cols ))
w=960; [ "$comp" = Launch9x16 ] && w=432
ffmpeg -loglevel error -y -pattern_type glob -i "out/qa/$label-$comp-f*.jpg" -vf "scale=$w:-1,tile=${cols}x${rows}" -frames:v 1 "out/qa/$label-$comp-sheet.jpg"
echo "out/qa/$label-$comp-sheet.jpg"
