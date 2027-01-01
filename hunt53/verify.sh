#!/usr/bin/env bash
# bash hunt53/verify.sh : reruns every finding of REPORT.md with the built CLI, in a new empty directory.
set -u
H=$(cd "$(dirname "$0")" && pwd); D=$(mktemp -d); cd "$D" || exit 1; echo "in $D"
C="node $H/../dist/cli.js"; node "$H/make-cases.mjs" .
back() { node --input-type=module -e "import{planJsonToArch as p}from'$H/../dist/index.js';import f from'node:fs';f.writeFileSync('$2',p(JSON.parse(f.readFileSync('$1'))).source)"; }
trip() { cp "$H/cases/$1.arch" a.arch; $C compile a.arch -f json -o a.json 2>&1 | grep -E "note|warning"; back a.json b.arch; for x in a b; do $C compile "$x.arch" -o "$x.svg" >/dev/null 2>&1; $C describe "$x.arch" --json >"$x.facts"; $C lint "$x.arch" --json >"$x.lint" 2>/dev/null; done; cmp -s a.svg b.svg && echo "  SVG same" || echo "  SVG differs"; }
area() { node -e 'for(const x of["a","b"]){const d=JSON.parse(fs.readFileSync(x+".facts"));console.log("  "+x,"area",d.rooms[0].area_m2,"net",d.rooms[0].net_area_m2,"compile",JSON.stringify(d.diagnostics.map(q=>q.code)))}'; }
lints() { for x in a b; do echo "  $x lint: $(grep -o '"code": *"[A-Z_]*"' $x.lint | sort | uniq -c | tr -s ' \n' ' ')"; done; }
import() { $C import --from openplan3d "$1.json" -o i.arch; echo "  import exit $?"; $C compile i.arch -o i.svg 2>&1 | grep -E "^error" | head -2; echo "  compile exit ${PIPESTATUS[0]}"; }
echo "== F2 opening taller than its wall"; import o3d-low-wall
echo "== F3 wall called exterior"; import o3d-wall-id
echo "== F1 flush face walls that step"; trip 01-face-step; area
echo "== F4 edited x is ignored"; trip 06-edit-xy; node -e 'const j=JSON.parse(fs.readFileSync("a.json"));console.log("  exported x",j.openings[0].x,j.furniture[0].x);j.openings[0].x=1500;j.furniture[0].x=500;fs.writeFileSync("e.json",JSON.stringify(j))'; $C compile --from-json a.json -o p.svg; $C compile --from-json e.json -o q.svg; cmp p.svg q.svg && echo "  edited and unedited drawings are the same"
echo "== F6 dims from a loop"; trip 02-loop-dims; lints
echo "== F5 round room on a grid"; trip 04-circle-grid; area
echo "== F7 dim faces warning"; trip 05-dim-faces; area
echo "== F8 sizes that round to 0"; import o3d-thin
echo "== F9 fields read but not reported"; import o3d-two-heights; $C import --from openplan3d o3d-two-heights.json --json | node -e 'console.log("  fields",JSON.stringify(JSON.parse(fs.readFileSync(0)).fields))'; grep "wall id=n" i.arch
