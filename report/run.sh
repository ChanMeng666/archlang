#!/bin/sh
# sh report/run.sh <outdir>: four shards of the corpus sweep in parallel.
cd "$(dirname "$0")/.." || exit 1
out=$1; mkdir -p "$out"
for i in 0 1 2 3; do node --import tsx report/sweep.ts $i 4 "$out/$i.jsonl" & done
wait
