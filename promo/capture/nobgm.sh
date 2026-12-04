#!/bin/sh
# capture/nobgm.sh <composition> <rendered.mp4>  ->  <rendered>-nobgm.mp4
# The same picture with sound effects only. The sound comes from an audio-only render of the same timeline
# (about 90 s instead of a second full render), then replaces the audio track of the finished film.
comp=$1; film=$2; wav="${film%.mp4}-nobgm.wav"
npx remotion render src/index.ts "$comp" "$wav" --props=props-nobgm.json --log=error || exit 1
# 43 ms: ffmpeg trims the AAC priming that Remotion leaves in (1.28 frames, analysis/av-sync.json), and the cues are timed for Remotion's track.
ffmpeg -loglevel error -y -i "$film" -i "$wav" -map 0:v -map 1:a -c:v copy -af "adelay=43:all=1" -c:a aac -b:a 256k -movflags +faststart "${film%.mp4}-nobgm.mp4" && rm "$wav"
