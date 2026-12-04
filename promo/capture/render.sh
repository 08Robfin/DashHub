#!/bin/sh
# capture/render.sh <composition> <output> [extra remotion flags]
# Renders with a watchdog: the render is stopped if its browsers pass LIMIT_MB together or the machine has under 1.5 GB left.
comp=$1; out=$2; shift 2
limit=${LIMIT_MB:-30000}
npx remotion render src/index.ts "$comp" "$out" --log=error --crf="${CRF:-17}" "$@" &
pid=$!; peak=0
while kill -0 $pid 2>/dev/null; do
  m=$(ps -eo rss,args | awk '/chrome-headless-shell/ && !/awk/{s+=$1} END{printf "%d", s/1024}')
  [ "$m" -gt "$peak" ] && peak=$m
  free=$(awk '/MemAvailable/{printf "%d", $2/1024}' /proc/meminfo)
  if [ "$m" -gt "$limit" ] || [ "$free" -lt 1500 ]; then pkill -f chrome-headless-shell/; kill $pid; echo "stopped: browsers at ${m} MB, ${free} MB of memory left"; exit 1; fi
  sleep 2
done
wait $pid; code=$?
echo "render exit $code, browser memory peak ${peak} MB"
exit $code
