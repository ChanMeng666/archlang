#!/usr/bin/env bash
# From the repository root after npm ci and npm run build.
set -euo pipefail
node report/export.mjs "$@"
if (( $# )); then
    pages=()
    for name in "$@"; do
        for svg in report/out/"$name".svg report/out/"$name".L*.svg; do
            if [[ -f "$svg" ]]; then
                key=$(basename "$svg" .svg)
                pages+=("$key")
            fi
        done
    done
    node report/geometry.mjs "${pages[@]}"
    node report/pixels.mjs "${pages[@]}"
    python3 report/readback.py "${pages[@]}"
else
    node report/geometry.mjs > report/out/geometry.log
    node report/pixels.mjs
    python3 report/readback.py
    python3 report/samples.py
    python3 report/summary.py
fi
