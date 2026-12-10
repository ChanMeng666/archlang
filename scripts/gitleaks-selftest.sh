#!/usr/bin/env bash
# Self-test of `.gitleaks.toml`'s one exception, run by the nightly `secrets` job before its scan.
#
# Builds a throwaway directory holding the repository's `.gitleaks.toml` and three generated files,
# their values made at run time (`openssl rand`), and scans it in no-git mode with --redact:
#   key-in-test   test/probe.ts      a generic key assignment       -> must be REPORTED
#   row-in-src    src/probe.ts       one exact digest row, in src/  -> must be REPORTED
#   row-in-test   test/probe-row.ts  one exact digest row           -> must be SILENT
# Any other verdict fails with `::error::` naming the probe, never a value. gitleaks exits 1 on
# findings, so every call that may fail is caught (`|| status=$?`), which keeps `bash -e` honest.
#
#   bash scripts/gitleaks-selftest.sh <gitleaks binary> [.gitleaks.toml]
set -euo pipefail

bin=${1:?usage: gitleaks-selftest.sh <gitleaks binary> [config]}
cfg=${2:-.gitleaks.toml}
dir=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/gitleaks-selftest.XXXXXX")
mkdir -p "$dir/test" "$dir/src"
cp "$cfg" "$dir/.gitleaks.toml"

# The key name is joined from pieces so this file holds no assignment shape of its own.
key="api"
key="${key}_key"
token=$(openssl rand -hex 24)
printf 'export const %s = "%s";\n' "$key" "$token" > "$dir/test/probe.ts"
printf '  ["examples/accessible.arch", "%s"],\n' "$(openssl rand -hex 32)" > "$dir/src/probe.ts"
printf '  ["examples/accessible.arch", "%s"],\n' "$(openssl rand -hex 32)" > "$dir/test/probe-row.ts"

status=0
(cd "$dir" && "$bin" detect --no-git --source . --redact --exit-code 1 --log-level error \
  --report-format json --report-path "$dir/report.json") || status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 1 ]; then
  echo "::error::gitleaks self-test: the scan itself failed (exit $status)"
  exit 1
fi

# Findings per probe file, read from the report's "File" fields (backslashes on Windows).
count() {
  local n=0
  n=$(grep -o '"File": *"[^"]*"' "$dir/report.json" | tr '\\' '/' | sed 's|//|/|g; s|"\./|"|' |
    grep -c "\"$1\"\$") || n=0
  echo "$n"
}

fail=0
verdict() { # <probe> <file> <want: reported|silent>
  local n
  n=$(count "$2")
  local got=silent
  [ "$n" -gt 0 ] && got=reported
  if [ "$got" = "$3" ]; then
    echo "ok: $1 ($2) $got"
  else
    echo "::error::gitleaks self-test: probe $1 ($2) was $got, expected $3"
    fail=1
  fi
}
verdict key-in-test test/probe.ts reported
verdict row-in-src src/probe.ts reported
verdict row-in-test test/probe-row.ts silent

rm -rf "$dir"
exit "$fail"
