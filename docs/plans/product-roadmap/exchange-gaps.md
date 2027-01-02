# What an outside solver or editor still misses

Cards [RM9.978](cards.md#rm9-978) and [RM9.981](cards.md#rm9-981). Read only: no product code changes here.
Measured on `main` at `cee15cc4` (1.90.0). Section 2 was also run on RM9.953 (branch `claude/rm9.953`, `8c8b8244`,
not merged).

**In short.** An outside program can read a plan, work something out and hand back source replacements today,
with three command-line calls and no ArchLang import. Two gaps make it guess: where a statement stands in the source
is only in a third output (`archlang ast`), and a piece's size is unknown until it stands in a plan. In Plan JSON the
silent losses are fewer than the reported ones; four cards already hold the larger ones. Vite, webpack and Next.js
need no settings. esbuild needs two flags, and no page said so.

"New card" below means no card was found. No id is reserved here: the coordinator numbers them.

## 1. An outside solver, from facts to source

### What was run

[#1682](https://github.com/ChanMeng666/archlang/issues/1682) asks for facts out and suggestions back, with floor
heating as its example. The plans and the script are at the [end of this section](#the-script). The plans are our own; the
reporter's repository was not read. The script reads three files and imports nothing:

```sh
archlang compile plan.arch -f json -o plan.json
archlang describe plan.arch --facts quantities,walls,depends,clearances --json > facts.json
archlang ast plan.arch > ast.json
node solve.mjs heat plan.arch plan.json facts.json ast.json > suggestions.json   # or: furnish
node apply.mjs plan.arch suggestions.json > proposal.arch
archlang lint proposal.arch && archlang diff plan.arch proposal.arch
```

| | Floor heating | Furniture |
| --- | --- | --- |
| Works out | the floor that can take pipe per room, loops, and the shortest connection through doorways | where a wardrobe and a desk fit, clear of door leaves, windows and the bed's declared space |
| Hands back | a new `at (x,y)` for the manifold, and one `route … service` per room | a new statement for `desk1`, and a wardrobe added |
| Result | connections 24.55 m to 14.95 m; `describe().routes[].length_mm` adds up to the same 14.95 m | `W_FURN_CLEAR_FRONT` on the bed is gone |
| Compiles, and no new warning | yes | yes |
| `diff` | the manifold moved, 4 routes added, rooms, walls and openings unchanged | 2 pieces changed, the rest unchanged |

Each was repeated with other numbers (a door, a window, a column and the pipe spacing moved). Both still compiled with
no new warning. These are rough searches to test the facts, not engines: nothing here belongs in the core (RM-D300, RM-D318).

### Facts that are there

| Fact | Where |
| --- | --- |
| Clear floor of a room, as rings inside the wall faces | `describe --facts quantities`: `quantities.rooms[].net_floor_rings` |
| Every wall's centreline and thickness, derived ones too | `describe --facts walls` |
| The wall an opening stands in | `describe --facts depends`: `hostWallId`, for a door inside a placed component too |
| Opening centre, width, hinge and swing | Plan JSON `openings[]` |
| Footprint and turn of furniture, columns | Plan JSON `furniture[]`, `columns[]` |
| Stairs, shafts and floor holes, as rings | Plan JSON `verticals[]`, `voids[]` |
| Space in front of a fixture | Plan JSON `clear_front`; `describe --facts clearances`: `catalogue_front_mm` |
| Whether a position is a number, a formula or a relation, and whether a loop drew it | `describe --facts provenance` |

### Where it had to guess, measure or give up

| # | What happened | Needed for | Where it goes |
| --- | --- | --- | --- |
| S1 | Neither `describe()` nor Plan JSON says where an element's statement is in the source. `archlang ast` does, and the join is by `id`. An element with no written `id=` has none there, so it cannot be joined. Ids repeat across storeys, so the join must go through the `level` block | writing back | New card: a `span` per element, opt-in |
| S2 | Inside a furniture statement the `at (x,y)` has no span of its own in `ast`, so the script found it by text. `against`, `size` and `rotate` have one, and so has a door's `at` | replacing one number | With S1 |
| S3 | How large a wardrobe is by default is in no output. A program compiles a one-piece plan and reads the size from Plan JSON, or keeps its own list, as the script does | placing anything new | New card: catalogue sizes as data |
| S4 | `offset` in `against room.edge offset n` is measured to the piece's centre. The first run took it for the near end and put the wardrobe across the door; `lint` said so at once. The rule is in the furniture guide, and the schema's `offset` does not state it | placing against a wall | New card, one schema line |
| S5 | Which way a door leaf opens comes from `hinge`, `swing` and the direction its wall runs. All three are in the files; the rule is in the language reference. In JavaScript `doorLeaves()` has it ready | keeping door leaves clear | None needed |
| S6 | Nothing marks a piece as fixed or movable, on the floor or above it. A `wall_cabinet` and a `rug` read like any other row, so the script has a word list | floor that can take pipe; walking space | New card: on the floor, underlay or overhead, as `lint` already tells them apart. Fixed or movable is the caller's choice, not a fact |
| S7 | No height for a piece. The script keeps every tall piece away from every window | furniture under a window | Not done: `height` is a wall, storey and opening word, and a piece's height would be new syntax |
| S8 | Window `sill` and `head` are absent unless the plan writes a height somewhere. `resolvePlan()` gives 900 and 2100 for the same window | as above | [RM9.995](cards.md#rm9-995), whose rule is that a default is not printed as written |
| S9 | A wall's `load_bearing` is not in `describe()`. Plan JSON names the walls only in its report of what it left out (`dropped`: `wall load_bearing`, with ids) | choosing where a pipe may cross a wall | New card: the annotation on the `walls` rows |
| S10 | A pipe's hole through a wall has no statement, so the script uses doorways only. The reporter's second solver places such holes | services | Not done: services stay outside the core (RM-D300). A program can keep its own list |
| S11 | Drain stacks, water points and manifolds have no element. The script uses a furniture piece with an unknown word, and `# @…` comments for its own settings. Comments are in neither output, so it reads the source | bath, heating | Not done: the answer on #1682 stands |
| S12 | `net_floor_rings` are cut by walls only. Columns and floor holes have to be taken off by the reader | floor that can take pipe | None needed: the analysis page defines the ring so |
| S13 | `route … service` is meant for the site. It draws indoors and reports a length, and it is a centre line with no width or spacing | showing the result | Not done: it is enough for a connection line, and a loop layout belongs in the program's own drawing |

S1 to S4 are what every engine meets, whatever it places. The rest depend on the subject.

### Ways to hand a suggestion back

| Way | Works today | Note |
| --- | --- | --- |
| `{ span, replacement }` on the source | yes | Spans count UTF-16 units. Apply from the last one back. The original file is never written |
| A separate `.arch` file | yes | `diff` and `lint` read it like any plan. `diff` calls a desk turned a quarter turn "resized" |
| An edited Plan JSON | for a plan written with plain numbers | It comes back as a new source without comments, `let`, loops or relations (section 2), so the author's file is lost |

AF90 to AF96 stay parked until their review on 2027-03-11 (RM-D389). S1 and S3 are worth doing before they start.

### The script

<details>
<summary>solve.mjs, apply.mjs and the two plans</summary>

`solve.mjs`:

```js
// node solve.mjs heat|furnish plan.arch plan.json facts.json ast.json > suggestions.json
// Reads the files three CLI calls write and imports nothing of ArchLang. Writes [{ why, span, replacement }].
import { readFileSync } from "node:fs";
const [mode, ...files] = process.argv.slice(2);
const [source, ...docs] = files.map((f) => readFileSync(f, "utf8"));
const [plan, facts, ast] = docs.map((t) => JSON.parse(t));
const STEP = 50;
const box = (p) => ({ x0: p.x, y0: p.y, x1: p.x + p.width, y1: p.y + p.height });
const hit = (a, b) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
const holds = (b, x, y) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
const around = (ring) => ({
  x0: Math.min(...ring.map((p) => p.x)), x1: Math.max(...ring.map((p) => p.x)),
  y0: Math.min(...ring.map((p) => p.y)), y1: Math.max(...ring.map((p) => p.y)),
});

// The clear floor of each room, inside the wall faces.
const floors = new Map(facts.quantities.rooms.map((r) => {
  if (!r.net_floor_rings) throw new Error(`${r.id}: no net floor (${r.net_floor_rings_omitted})`);
  const edges = r.net_floor_rings.flat();
  if (edges.some((e) => e.t !== "line")) throw new Error(`${r.id}: curved floor, not handled here`);
  const inside = (x, y) => edges.filter(({ a, b }) => a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)).length % 2 === 1;
  return [r.id, { inside, bounds: around(edges.map((e) => e.a)) }];
}));

// Each opening on its own wall: the gap it cuts, and the square a hinged leaf sweeps.
const walls = new Map(facts.walls.map((w) => [w.id, w]));
const host = new Map(facts.depends.elements.map((e) => [e.id, e.hostWallId]));
const openings = plan.openings.map((o) => {
  const w = walls.get(host.get(o.id));
  const ends = w.points.map((a, i) => [a, w.points[i + 1] ?? (w.closed ? w.points[0] : null)]).filter(([, b]) => b);
  const off = ([a, b]) => Math.abs((o.x - a.x) * (b.y - a.y) - (o.y - a.y) * (b.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
  const [a, b] = ends.reduce((m, e) => (off(e) < off(m) ? e : m));
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const rect = (along0, along1, side0, side1) => around([[along0, side0], [along1, side1]].map(([t, s]) => ({ x: o.x + u.x * t - u.y * s, y: o.y + u.y * t + u.x * s })));
  const half = o.width / 2, t = w.thickness / 2;
  // `swing: "in"` opens to the right of the way the wall runs.
  const side = o.swing === "out" ? -1 : 1;
  const reach = o.door_kind === "double" ? half : o.width;
  return { ...o, gap: rect(-half, half, -t - 1, t + 1), sweep: o.kind === "door" && (!o.door_kind || o.door_kind === "double") ? rect(-half, half, side * t, side * (t + reach)) : null };
});
const holes = [...(plan.voids ?? []), ...(plan.verticals ?? [])].flatMap((v) => v.footprint.map(around));
const columns = (plan.columns ?? []).map(box);
const byId = (id) => ast.body.find((s) => s.id === id);
const endOfBody = ast.body.at(-1).span.end;
const say = (list) => console.log(JSON.stringify(list, null, 2));

if (mode === "heat") {
  // Nothing in either output says these: they are read from `# @…` comments, and a word list.
  const tag = (name) => source.match(new RegExp(`#\\s*@${name}\\s+(.*)`))?.[1];
  const opt = Object.fromEntries(tag("heating").split(/\s+/).map((kv) => kv.split("=")));
  const FIXED = new Set(["counter", "shower", "basin", "bathtub", "manifold"]);
  const manifold = plan.furniture.find((f) => f.id === tag("manifold"));
  const margin = Number(opt.margin), spacing = Number(opt.spacing);
  const blocked = [...holes, ...columns, ...plan.furniture.filter((f) => FIXED.has(f.category) && f !== manifold).map(box)];
  const grow = (b, m) => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
  const near = (f, x, y) => [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]].every(([dx, dy]) => f.inside(x + dx, y + dy));
  const all = around([...floors.values()].flatMap(({ bounds: b }) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }]));
  const cells = new Map();
  const gaps = openings.filter((o) => o.kind !== "window").map((o) => o.gap);
  for (let y = all.y0 - (all.y0 % STEP) + STEP / 2; y < all.y1; y += STEP)
    for (let x = all.x0 - (all.x0 % STEP) + STEP / 2; x < all.x1; x += STEP) {
      if (blocked.some((b) => holds(b, x, y))) continue;
      const room = [...floors].find(([, f]) => f.inside(x, y))?.[0];
      if (!room && !gaps.some((g) => holds(g, x, y))) continue;
      cells.set(`${x},${y}`, { x, y, room, lay: !!room && near(floors.get(room), x, y) && !blocked.some((b) => holds(grow(b, margin), x, y)) });
    }
  const from = (x, y) => {
    const near0 = [...cells.values()].reduce((m, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m));
    const prev = new Map([[near0, null]]), dist = new Map([[near0, 0]]), first = new Map();
    for (const c of dist.keys()) {
      if (c.lay && !first.has(c.room)) first.set(c.room, c);
      for (const [dx, dy] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
        const n = cells.get(`${c.x + dx},${c.y + dy}`);
        if (n && !dist.has(n)) { dist.set(n, dist.get(c) + STEP); prev.set(n, c); }
      }
    }
    return { prev, dist, first };
  };
  const total = (r) => [...r.first.values()].reduce((s, c) => s + r.dist.get(c), 0);
  const home = plan.furniture.find((f) => f === manifold), room = facts.clearances.furniture.find((f) => f.id === home.id).room;
  const start = (x, y) => from(x + home.width / 2, y + home.height + STEP);
  const now = start(home.x, home.y);
  // Other places along the same wall of the same room, clear of door leaves and fixed things.
  const b = floors.get(room).bounds;
  let best = { x: home.x, r: now };
  for (let x = b.x0 - (b.x0 % STEP) + STEP; x + home.width <= b.x1; x += STEP) {
    const at = box({ ...home, x });
    if ([...blocked, ...openings.flatMap((o) => o.sweep ?? [])].some((o) => hit(o, at))) continue;
    const r = start(x, home.y);
    if (total(r) < total(best.r)) best = { x, r };
  }
  const report = [...floors.keys()].map((id) => {
    const lay = [...cells.values()].filter((c) => c.room === id && c.lay).length * STEP * STEP;
    return { room: id, laid_m: Math.round(lay / spacing / 1000), loops: Math.ceil(lay / spacing / Number(opt.loop_max)), connection_m: [now, best.r].map((r) => (r.first.has(id) ? r.dist.get(r.first.get(id)) / 1000 : null)) };
  });
  const out = [];
  if (best.x !== home.x) {
    const s = byId(home.id).span, text = source.slice(s.start, s.end), m = /at \([^)]*\)/.exec(text);
    out.push({ why: `connections ${total(now) / 1000} m -> ${total(best.r) / 1000} m`, span: { start: s.start + m.index, end: s.start + m.index + m[0].length }, replacement: `at (${best.x},${home.y})` });
  }
  const lines = [...best.r.first].filter(([, c]) => best.r.dist.get(c) > 0).map(([id, c]) => {
    const pts = [];
    for (let p = c; p; p = best.r.prev.get(p)) {
      const [q, r] = pts.slice(-2);
      if (r && ((q.x === r.x && r.x === p.x) || (q.y === r.y && r.y === p.y))) pts.pop();
      pts.push(p);
    }
    return `\n  route id=heat_${id} service ${pts.reverse().map((p) => `(${p.x},${p.y})`).join(" ")} label "${id}"`;
  });
  out.push({ why: "the connection of each room", span: { start: endOfBody, end: endOfBody }, replacement: `${lines.join("")}\n  show route service` });
  console.error(JSON.stringify(report));
  say(out);
} else {
  // What to place, and how deep the space before it must be: the caller's own list. The sizes too,
  // because neither file says how large a piece is before it stands in the plan.
  const wanted = [{ id: "ward1", category: "wardrobe", along: 1800, deep: 600, front: 700, room: "bed" }, { id: "desk1", category: "desk", along: 1200, deep: 600, front: 700, room: "bed" }];
  const room = (id) => facts.rooms.find((r) => r.id === id);
  const own = new Map([["left", [1, 0]], ["right", [-1, 0]], ["top", [0, 1]], ["bottom", [0, -1]]]);
  // The space a piece already keeps before it: its declared `clear front`, or the catalogue's figure.
  const front = (f) => {
    const depth = f.clear_front ?? facts.clearances.furniture.find((c) => c.id === f.id)?.catalogue_front_mm ?? 0;
    const [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][(f.rotate ?? 0) / 90], b = box(f);
    return { x0: b.x0 + Math.min(0, dx * depth), x1: b.x1 + Math.max(0, dx * depth), y0: b.y0 + Math.min(0, dy * depth), y1: b.y1 + Math.max(0, dy * depth) };
  };
  const moving = new Set(wanted.map((w) => w.id));
  const taken = plan.furniture.filter((f) => !moving.has(f.id)).map(front);
  const bodies = plan.furniture.filter((f) => !moving.has(f.id)).map(box);
  const keep = [...holes, ...columns, ...openings.flatMap((o) => o.sweep ?? [])];
  const glass = openings.filter((o) => o.kind === "window");
  const out = [];
  let tail = "";
  const places = (w, used) => {
    const floor = floors.get(w.room), r = room(w.room).bbox, list = [];
    for (const [edge, [dx, dy]] of own) {
      const run = dx ? r.h : r.w, b = floor.bounds;
      for (let offset = 0; offset + w.along <= run; offset += STEP) {
        const s = dx ? r.y + offset : r.x + offset;
        const at = (d0, d1) => dx ? { x0: dx > 0 ? b.x0 + d0 : b.x1 - d1, x1: dx > 0 ? b.x0 + d1 : b.x1 - d0, y0: s, y1: s + w.along } : { y0: dy > 0 ? b.y0 + d0 : b.y1 - d1, y1: dy > 0 ? b.y0 + d1 : b.y1 - d0, x0: s, x1: s + w.along };
        const body = at(0, w.deep), zone = at(w.deep, w.deep + w.front);
        const corners = [body, zone].flatMap((q) => [[q.x0 + 1, q.y0 + 1], [q.x1 - 1, q.y0 + 1], [q.x1 - 1, q.y1 - 1], [q.x0 + 1, q.y1 - 1]]);
        if (!corners.every(([x, y]) => floor.inside(x, y))) continue;
        if ([...taken, ...keep, ...used.flatMap((p) => [p.body, p.zone])].some((o) => hit(o, body)) || [...bodies, ...used.map((p) => p.body)].some((o) => hit(o, zone))) continue;
        // No height is known for the piece, so a tall one is kept off every window.
        if (glass.some((g) => hit({ x0: g.gap.x0 - 100, x1: g.gap.x1 + 100, y0: g.gap.y0 - 100, y1: g.gap.y1 + 100 }, body))) continue;
        list.push({ body, zone, edge, offset: offset + w.along / 2 });
      }
    }
    return list;
  };
  // The pieces together, not one after the other: the first place of one can take the only place of the next.
  const best = (i, used) => i === wanted.length ? used : places(wanted[i], used).reduce((found, p) => found ?? best(i + 1, [...used, p]), null);
  const found = best(0, []);
  if (!found) console.error("no arrangement: nothing proposed");
  (found ?? []).forEach((p, i) => {
    const w = wanted[i], old = byId(w.id);
    const line = `furniture id=${w.id} ${w.category} against ${w.room}.${p.edge} offset ${p.offset} size ${w.along}x${w.deep} in ${w.room}`;
    if (old) out.push({ why: `move ${w.id}`, span: old.span, replacement: line });
    else tail += `\n  ${line}`;
  });
  if (tail) out.push({ why: "add", span: { start: endOfBody, end: endOfBody }, replacement: tail });
  say(out);
}
```

`apply.mjs`:

```js
// node apply.mjs plan.arch suggestions.json > proposal.arch: last span first, as UTF-16 offsets.
import { readFileSync } from "node:fs";
const [src, list] = [readFileSync(process.argv[2], "utf8"), JSON.parse(readFileSync(process.argv[3], "utf8"))];
process.stdout.write(list.sort((a, b) => b.span.start - a.span.start).reduce((s, e) => s.slice(0, e.span.start) + e.replacement + s.slice(e.span.end), src));
```

`heating.arch`:

```arch static
plan "Ground floor" {
  units mm
  grid 50
  # @heating spacing=150 loop_max=100000 margin=100
  # @manifold hkv
  room id=living  polygon (0,0) (6000,0) (6000,4000) (3500,4000) (3500,5500) (0,5500) label "Living" uses living
  room id=kitchen at (6000,0) size 3500x4000 label "Kitchen" uses kitchen
  room id=hall    at (3500,4000) size 3000x3500 label "Hall" uses hall
  room id=bath    at (6500,4000) size 3000x3500 label "Bath" uses bath
  room id=tech    at (0,5500) size 3500x2000 label "Tech" uses utility
  walls from rooms exterior 300 partition 100 { between kitchen and living thickness 200 }
  door id=d_front on hall.bottom at center width 1000 swing into hall
  opening id=o_hall between living and hall at 1250 from hall.left width 1000
  door id=d_bath between hall and bath at 2200 from start width 800 swing into bath
  door id=d_tech between hall and tech at center width 800 swing into tech
  door id=d_kit between living and kitchen at 2800 from start width 900 swing into kitchen
  window id=w_liv on living.left at 2000 from start width 2000
  window id=w_kit on kitchen.right width 1200
  furniture id=run counter against kitchen.top offset 1800 size 2400x600 in kitchen
  furniture id=sh shower in bath anchor top-right flush
  furniture id=wc wc against bath.right offset 2300 in bath
  furniture id=bas basin against bath.top offset 1200 in bath
  furniture id=sofa1 sofa against living.top offset 2400 size 2400x900 in living
  furniture id=rug1 rug at (1600,1300) size 2400x1600 in living
  furniture id=hkv manifold at (250,5700) size 800x150 label "HKV" in tech
  column id=c1 at (4500,2500) size 300x300
  void id=shaft at (9000,7000) size 300x300
}
```

`furnish.arch`:

```arch static
plan "Engine flat" {
  units mm
  grid 50
  room id=living at (0,0)    size 5000x4000 label "Living" uses living
  room id=bed    at (5000,0) size 3500x4000 label "Bedroom" uses bedroom
  room id=bath   at (5000,4000) size 3500x2000 label "Bath" uses bath
  room id=hall   at (0,4000) size 5000x2000 label "Hall" uses hall
  walls from rooms exterior 200 partition 100
  door id=d_front on hall.bottom at center width 900 swing into hall
  opening id=o_hall between living and hall at center width 1200
  door id=d_bath between hall and bath at center width 800 swing into bath
  door id=d_bed between living and bed at 1000 from start width 800 hinge left swing into bed
  window id=w_living on living.top width 1800 sill 600
  window id=w_bed on bed.right width 1200
  furniture id=bed1 double_bed in bed anchor top-right flush clear front 700
  furniture id=desk1 desk against bed.right offset 2700 size 1200x600 in bed
  furniture id=wc1 wc against bath.bottom offset 2200 in bath
  furniture id=fire1 fireplace against living.left in living
  furniture id=shower1 shower in bath anchor top-right flush
  furniture id=basin1 basin against bath.top offset 1500 in bath
  void id=duct at (8050,5550) size 300x300
  column id=c1 at (0,4000) size 300x300
}
```

</details>

It stops on a curved floor and reads one storey.

## 2. Plan JSON and bundlers

### What an editor still loses

J1 to J11 were tried on small plans: exported, read back, and the drawing, `describe()` and `lint()` compared. J12 is read from the scope table (`test/tables/plan-json-scope.ts`). "Reported" means the export names it in `dropped`.

| # | What | Reported | Where it goes |
| --- | --- | --- | --- |
| J1 | Stairs, lifts and floor holes can be read, not written back. Editing or adding one changes nothing and says nothing. Each storey is its own document, with no name, height or link to the others | the loss yes, the edit no | RM9.1024 |
| J2 | A `circle` room comes back as a polygon of 48 sides, and with a `grid` each corner snaps again, which changes its area | yes, and `W_GRID_SNAPPED` | RM9.1025; the area is [RM9.989](cards.md#rm9-989) |
| J3 | Where a room's name is printed (`label … at`) | yes | RM9.1026 |
| J4 | An id with a dot is refused. An editor that flattens placed components and drops `instances` has every id refused. The message for an ill-formed id still says "dotted parts allowed" | refused | RM9.1027 |
| J5 | `on <wall> at center` becomes a coordinate. Move the wall and the door stays behind (`W_DOOR_OFF_WALL`) | **no** | [RM9.995](cards.md#rm9-995) |
| J6 | A default height comes back as a written one, once the plan writes any height | **no** | [RM9.995](cards.md#rm9-995) |
| J7 | A room placed `right-of` another, a wall `between` rooms, and values from `let` or a loop come back as numbers. `describe().freedom` changes, the drawing does not | no, by design | Not done: the document states the result ([scope](design/plan-json-scope.md)). Comments go the same way, and the language reference does not say so |
| J8 | `openings[].wall` is a category, not an id, so with two partitions it does not say which | no | Read `hostWallId` (section 1). The wall relation itself is J5 |
| J9 | An edit to a row that only reports: a flattened row marked `instance` (moved or deleted), `area`, `floor_polygon`, `edges` | **no**, on RM9.953 too | New card for the `instance` rows. The others are marked output-only in the schema |
| J10 | `x`, `y` of a door or piece that a relation places | **no** on `main`; RM9.953 warns | [RM9.953](cards.md#rm9-953) |
| J11 | `load_bearing`, `retaining` | yes | New card, with S9 for the first |
| J12 | Zones, roofs, routes, axes, site boundary and terrain, and the sheet and style layer | yes | Not done: the document holds one storey's rooms, walls, openings and contents. An editor should keep the `.arch` file beside it |

The remaining `todo` items of [RM3.1](cards.md#rm3-1-后半) are not repeated: what it lists was merged in #2431 and its rest is done in RM9.595.
RM9.953 moves only J10 and two dimension warnings. J1 to J9 and J11 read the same on both.
RM9.1024 to RM9.1027 are reserved numbers with no text in `cards.md` yet, so they are not links.

**DCjson** is recorded only. One reader asked for it; Plan JSON is the export, and no DCjson export is planned.

### Bundlers

One small app each, installed from a tarball of `main`, no configuration file unless named. The browser app
imported the package root and `/share`, compiled a plan, sent it through Plan JSON and back, and compared the two
drawings in Chromium. All passed without a console error.

| Bundler | Browser build | Setting needed |
| --- | --- | --- |
| Vite 8.4.6, dev and build | works | none |
| webpack 5.114.5 | works | none |
| Next.js 16.5.3, Turbopack and webpack build, `next dev`; client and server page | works | none |
| Rollup 5.2.1 | works | `@rollup/plugin-node-resolve`. Without it Rollup only warns and leaves the import in the file |
| esbuild 0.28.2 | **fails** with `Could not resolve "fs"` and `"url"` | `--external:fs --external:url`. `--external:node:*` does not help, as the build drops the `node:` prefix |

| Also tried | Result |
| --- | --- |
| `import … from "@chanmeng666/archlang/plan-json"` | does not exist: the entries are the root, `/link` and `/share`. Rollup only warns |
| `require("@chanmeng666/archlang")` | refused by Node, webpack and esbuild: the package has an `import` entry only |
| `toPdf` and `renderPng` in a Next.js route | work |
| The same in a Node bundle by esbuild or Rollup | the font is not found until `dist/assets` is copied to `assets` beside the bundle |
| The same in a Node bundle by webpack | work where they were built, because webpack writes that folder's absolute path into the file |

The [embed page](../../../docs-site/embed.md) said "your bundler resolves the import" and nothing else. It now has the browser
table, the import rules and the font step.

**New card (esbuild).** `src/backends/font.ts` loads `node:fs` and `node:url` by plain names, which esbuild resolves.
The optional packages are already named by constants for this reason (RM9.823). On a copy of the build, hiding the two
names the same way let esbuild build for the browser with no flags. The change then also needs the embed page's row removed.

## New cards, by use

1. S1, S2: a source `span` for each element and for its `at`.
2. S3, S4: catalogue sizes as data, and `offset` described in the schema.
3. esbuild with no flags.
4. J9: say when an edit to an `instance` row is ignored.
5. S9, J11: `load_bearing` in `describe --facts walls`, and both wall annotations in Plan JSON.
6. S6: on the floor, underlay or overhead.

## Seen on the way

- `tools/extend-without-fork/README.md` says `describe --facts walls` has not landed. It has (RM7.2, #2426).
