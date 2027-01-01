#!/usr/bin/env bash
# hunt53/run.sh <out dir> [per kind]: corpus and fuzz, four shards each, about a minute a part.
set -u; cd "$(dirname "$0")/.."; out=${1:?out dir}; n=${2:-150}; mkdir -p "$out"
for k in 0 1 2 3; do npx tsx hunt53/corpus.ts $k 4 > "$out/corpus.$k" 2> "$out/corpus.err.$k" & done; wait
for k in 0 1 2 3; do npx tsx hunt53/fuzz.ts "$n" $k 4 > "$out/fuzz.$k" 2> "$out/fuzz.err.$k" & done; wait
cat "$out"/corpus.[0-3] > "$out/corpus.jsonl"; cat "$out"/fuzz.[0-3] > "$out/fuzz.jsonl"
cat "$out"/*.err.*
for f in corpus fuzz; do echo "$f"; jq -r .state "$out/$f.jsonl" | sort | uniq -c; done
