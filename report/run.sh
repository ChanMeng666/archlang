#!/usr/bin/env bash
# Run from the repository root. Each process has its own time and memory limits.
set -euo pipefail
if (( $# == 0 )); then
  set -- random examples shipped step-{4999999,5000000,5000001} shared-{4999999,5000000,5000001} paperstep-{4999998,5000000,5000002} draw-{299999,300000,300001} single-300001
fi
for group in "$@"; do
  for api in compile describe lint; do
    timeout 60 prlimit --data=1073741824 --as=4294967296 --core=0 \
      node --max-old-space-size=640 report/audit.mjs "$api" "$group"
  done
done
