#!/bin/bash
# report/run.sh <out-dir> <plans-per-mode> : four workers, small chunks.
mkdir -p "$1"
for ((i = 0; i < $2; i += 140)); do echo "repair $i $((i + 140))"; echo "suggest $i $((i + 140))"; done |
  xargs -P 4 -L 1 sh -c 'node report/audit.mjs $1 $2 $3 > "$0/$1-$2.json" 2>> "$0/log"' "$1"
