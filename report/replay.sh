#!/bin/sh
# sh report/replay.sh : every confirmed case through the built CLI, from a new empty directory.
here=$(cd "$(dirname "$0")" && pwd); d=$(mktemp -d); cp "$here"/cases/*.arch "$d"/; cd "$d" || exit 1
echo "in $d"; for f in *.arch; do
  node "$here/../dist/cli.js" lint "$f" --json > l.json; node "$here/../dist/cli.js" describe "$f" --json > d.json; node "$here/../dist/cli.js" score "$f" --taste generic --json > s.json
  node -e '
const r=(f)=>{try{return JSON.parse(require("fs").readFileSync(f,"utf8"))}catch{return {}}},l=r("l.json"),d=r("d.json"),s=r("s.json");
console.log("== "+process.argv[1]+"  score "+(s.score??"-"));
for(const x of l.diagnostics??[])console.log("   "+x.code+" "+x.message.slice(0,210));
const c=d.circulation;if(c)console.log("   walk "+c.rooms.map(q=>`${q.roomId}:${q.walkDistanceMm}/${q.bottleneckClearWidthMm}`).join(" ")+(c.blocked?" blocked "+JSON.stringify(c.blocked):""));
for(const q of d.furniture??[])if(q.clear)console.log("   clear "+JSON.stringify(q.clear));
if(process.argv[1].startsWith("07"))console.log("   adjacent "+d.rooms.map(q=>q.id+":"+JSON.stringify(q.adjacent)).join(" "));' "$f"
done
