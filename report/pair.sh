#!/bin/bash
# pair.sh <old package root> <new package root> <inputs.jsonl> <scratch dir>: both builds in parallel shards, then the comparison.
set -eu
here=$(cd "$(dirname "$0")" && pwd); old=$1; new=$2; in=$3; out=$4; name=$(basename "$in" .jsonl); n=${SHARDS:-2}
for s in $(seq 0 $((n-1))); do
  node "$here/run.mjs" "$old" "$in" "$out/$name.old.$s" "$s/$n" &
  node "$here/run.mjs" "$new" "$in" "$out/$name.new.$s" "$s/$n" &
done
wait
node "$here/compare.mjs" "$out/$name".old.* -- "$out/$name".new.*
