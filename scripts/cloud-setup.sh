#!/usr/bin/env bash
# Prepare a cloud session (Claude Code cloud, Codex cloud, Grok Build: Ubuntu, Node 22+) for this
# repository. Idempotent: run it again at any time; it only fills in what is missing.
# docs/agents/cloud.md § Session setup says which platform setting runs it.
#
#   bash scripts/cloud-setup.sh [--playwright] [--no-build]
#
#   (default)     npm ci (skipped when node_modules matches the lockfile), npm run build, then
#                 clone or fast-forward each sibling named in CLOUD_SIBLINGS
#   --playwright  also install Playwright's Chromium (the E2E suites; CI runs them, a session
#                 needs it only to drive a built site by hand), with system deps when run as root
#   --no-build    skip npm run build (it says when dist/ is missing or behind src/)
#
# Environment:
#   CLOUD_SIBLINGS  space-separated repository names under ChanMeng666/ (default: none), e.g.
#                   "archlang-lab archlang-showcase": `npm run backlog:archive` reads the lab,
#                   `npm run sync:showcase` reads the showcase checkout.
#   CHANMENG_ROOT   the folder that holds the siblings (default: this repository's parent folder);
#                   the scripts that read a sibling resolve it the same way.
#   GH_TOKEN        used for a private clone when `gh` is not logged in. It is sent as an HTTP
#                   header, never written into a URL or .git/config, never printed.
set -euo pipefail

OWNER="ChanMeng666"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="${CHANMENG_ROOT:-$(dirname "$REPO_DIR")}"
SIBLINGS="${CLOUD_SIBLINGS:-}"

want_build=1 want_playwright=0
for arg in "$@"; do
  case "$arg" in
    --playwright) want_playwright=1 ;;
    --no-build) want_build=0 ;;
    -h | --help) sed -n '2,21p' "$0"; exit 0 ;;
    *) echo "cloud-setup: unknown option $arg (try --help)" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "cloud-setup: $*"; }

# ---- npm ------------------------------------------------------------------------------------------
stamp="$REPO_DIR/node_modules/.package-lock.json"
if [ -f "$stamp" ] && [ "$stamp" -nt "$REPO_DIR/package-lock.json" ]; then
  say "node_modules is current (npm ci skipped)"
else
  say "npm ci"
  (cd "$REPO_DIR" && npm ci --no-audit --no-fund)
fi

# A fresh checkout has no dist/: the CLI, check:quick's workspace typechecks and several corpus
# tests read it.
if [ "$want_build" = 1 ]; then
  say "npm run build"
  (cd "$REPO_DIR" && npm run -s build)
fi
# A cached container can carry a dist/ older than the checkout: without a build above, say so.
node "$REPO_DIR/scripts/dist-fresh.mjs"

# ---- siblings -------------------------------------------------------------------------------------
gh_ok=0
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then gh_ok=1; fi

git_auth() {
  if [ -n "${GH_TOKEN:-}" ]; then
    local basic
    basic="$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')"
    git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $basic" "$@"
  else
    git "$@"
  fi
}

missing=()
if [ -n "$SIBLINGS" ]; then mkdir -p "$ROOT"; fi
for name in $SIBLINGS; do
  case "$name" in
    */* | .* | "") say "$name: give a repository name under $OWNER/, skipped"; missing+=("$name"); continue ;;
  esac
  dir="$ROOT/$name"
  if [ -d "$dir/.git" ] || [ -f "$dir/.git" ]; then
    if [ -n "$(git -C "$dir" status --porcelain 2>/dev/null)" ]; then
      say "$name: present with local changes, left as it is"
    elif git_auth -C "$dir" pull --ff-only -q 2>/dev/null; then
      say "$name: present, fast-forwarded"
    else
      say "$name: present (could not fast-forward; check it by hand)"
    fi
    continue
  fi
  if [ -e "$dir" ]; then say "$name: $dir exists but is not a git checkout, skipped"; missing+=("$name"); continue; fi
  say "$name: cloning into $dir"
  if [ "$gh_ok" = 1 ] && gh repo clone "$OWNER/$name" "$dir" -- -q 2>/dev/null; then :
  elif git_auth clone -q "https://github.com/$OWNER/$name.git" "$dir" 2>/dev/null; then :
  else
    say "$name: clone failed (attach the repository to the session, log gh in, or set GH_TOKEN)"
    missing+=("$name")
  fi
done

# ---- optional tools -------------------------------------------------------------------------------
if [ "$want_playwright" = 1 ]; then
  if [ "$(id -u)" = 0 ]; then deps="--with-deps"; else deps=""; fi
  say "installing Playwright Chromium ${deps:+(with system deps)}"
  (cd "$REPO_DIR" && npx --no-install playwright install $deps chromium)
fi

# ---- summary --------------------------------------------------------------------------------------
say "workspace root: $ROOT (siblings resolve here; set CHANMENG_ROOT to move it)"
if [ "${#missing[@]}" -gt 0 ]; then
  say "not available: ${missing[*]} (the commands that need them stop with a message)"
fi
say "gate: npm run check:quick (+ npm run docs:build after a docs edit); CI is the merge gate"
