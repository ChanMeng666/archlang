// compare(r): every difference between the 3D mesh and the plan, as {level, what, at, plan, model}.
import { core, boxOf, edgeDistance, inPaths, random, ray, same, topArea, pathRings, wallRings, layer } from "./measure.mjs";
const f = (v) => JSON.stringify(v, (_, x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x));

export function compare(r, { skin = 4, seed = 54, many = 250, net = false } = {}) {
  const out = [];
  const stat = { points: 0, floors: 0, openings: 0, stairs: 0, furniture: 0, voids: 0, boxes: 0 };
  const rnd = random(seed);
  r.levels.forEach((l, li) => {
    const add = (what, at, plan, model) => out.push({ level: l.level, what, at, plan: f(plan), model: f(model) });
    const above = r.levels[li + 1];
    const z = l.z;
    const walls = l.ir.walls.filter((w) => w.status !== "demolish");
    const wallShells = l.nodes.filter((n) => n.kind === "wall" && n.part !== "demolish").flatMap((n) => n.shells);
    const top = l.nodes.filter((n) => n.kind === "wall").reduce((m, n) => Math.max(m, n.box[5]), 0) - z;
    // 1. the wall layer of the drawing against the vertical solids of the walls
    const paths = wallRings(l.svg);
    const gone = wallRings(l.svg, true), ghostShells = l.nodes.filter((n) => n.kind === "wall" && n.part === "demolish").flatMap((n) => n.shells);
    const ghosts = ghostShells.length > 0;
    if (gone.length || ghosts) {
      const b = boxOf(l.ir.walls.flatMap((w) => w.points.map((p) => [p.x, p.y, 0]))), bad = new Map();
      for (let i = 0; i < 500; i++) {
        const p = [b[0] - 300 + rnd() * (b[3] - b[0] + 600), b[1] - 300 + rnd() * (b[4] - b[1] + 600), 0];
        if (edgeDistance(p, gone) < 3 || edgeDistance(p, paths) < 3 || inPaths(p, paths)) continue;
        stat.ghost = (stat.ghost ?? 0) + 1;
        const a = inPaths(p, gone), g = ray(ghostShells, 2, p).length > 0;
        if (a !== g) { const k = a ? "demolished wall missing in 3D" : "3D demolished wall where the plan draws none"; const e = bad.get(k); e ? e.n++ : bad.set(k, { n: 1, p }); }
      }
      for (const [k, e] of bad) add(`${k} (${e.n} points)`, e.p, 1, 0);
    }
    const ops = walls.flatMap((w) => (w.openings ?? []).map((o) => ({ ...o, w })));
    // describe() leaves sill and head out of a plan that writes no height: the documented defaults stand then
    // (docs-site/3d.md: storey 3000, door and window head 2100, window sill 900; a cased opening is as high as its wall).
    const facts = new Map([...l.d.doors.map((o) => ({ head: 2100, ...o })), ...l.d.windows.map((o) => ({ sill: 900, head: 2100, ...o })), ...l.d.openings].map((o) => [o.id, o]));
    for (const o of ops) { const q = facts.get(o.ownerId); if (q && q.head === undefined) q.head = o.w.height ?? l.H; }
    for (const w of walls) w.height ??= l.H;
    const pts = [];
    for (const q of paths) for (const g of q.rings) for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
      const [a, b] = [g[j], g[i]];
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (n < 12) continue;
      for (const t of [0.5, 6 / n, 1 - 6 / n]) for (const s of [-skin, skin])
        pts.push([a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / n) * s, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / n) * s]);
    }
    const box = boxOf(l.ir.walls.flatMap((w) => w.points.map((p) => [p.x, p.y, 0])));
    if (walls.length) for (let i = 0; i < many; i++) pts.push([box[0] - 400 + rnd() * (box[3] - box[0] + 800), box[1] - 400 + rnd() * (box[4] - box[1] + 800)]);
    const seen = new Map();
    const say = (what, p, plan, model) => { const k = what; const e = seen.get(k); e ? e.count++ : seen.set(k, { count: 1, p, plan, model }); };
    for (const raw of pts) {
      const p = [raw[0] + 0.0137, raw[1] + 0.0171];
      if (edgeDistance(p, paths) < skin - 1) continue;
      stat.points++;
      const drawn = inPaths(p, paths);
      const solid = ray(wallShells, 2, [p[0], p[1], 0]).map(([a, b]) => [a - z, b - z]).filter(([a, b]) => b - a > 1);
      if (drawn) {
        if (!solid.length) say("drawn wall missing in 3D", p, [[0, "top"]], solid);
        else if (solid.length > 1 || solid[0][0] > 1) say("drawn wall has a gap in 3D", p, [[0, "top"]], solid);
        else if (!walls.some((w) => [solid[0][1], solid[0][1] - solid[0][0]].some((t) => Math.abs(t - w.height) < 2)) && !above && !l.ir.elements.some((e) => e.kind === "roof")) say("wall top", p, walls.map((w) => w.height), solid);
      } else if (solid.length) {
        const near = ops.filter((o) => Math.hypot(o.at.x - p[0], o.at.y - p[1]) <= o.width / 2 + o.w.thickness + 5);
        if (!near.length) say("3D wall where the plan draws none", p, [], solid);
        else if (!near.some((o) => {
          const q = facts.get(o.ownerId) ?? o;
          const e = [];
          const [sill, head] = [q.sill ?? 0, q.head];
          if (sill > 0) e.push([0, sill]);
          const t = solid.at(-1)[1];
          if (t > head + 1) e.push([head, t]);
          return same(solid, e, 1.5) || (head >= t - 1 && same(solid, e.slice(0, sill > 0 ? 1 : 0)));
        })) say("sill or head", p, near.map((o) => [o.ownerId, facts.get(o.ownerId)?.sill ?? 0, facts.get(o.ownerId)?.head]), solid);
      } else {
        const near = ops.find((o) => Math.hypot(o.at.x - p[0], o.at.y - p[1]) <= Math.min(o.width, o.w.thickness) / 2 - 2);
        const q = near && facts.get(near.ownerId);
        if (q && ((q.sill ?? 0) > 1 || q.head < near.w.height - 1)) say("no wall under or over the opening", p, [q.id, q.sill ?? 0, q.head], solid);
      }
    }
    for (const [k, e] of seen) add(`${k} (${e.count} points)`, e.p, e.plan, e.model);
    // 2. floors
    const vs = l.d.voids ?? [];
    for (const m of l.d.rooms) {
      stat.floors++;
      const n = l.nodes.find((n) => n.kind === "floor" && n.id === m.id && !n.part);
      const got = n ? topArea(n.shells) / 1e6 : 0;
      const mine = vs.filter((v) => v.room === m.id);
      if (!mine.length && Math.abs(got - m.area_m2) > Math.max(0.011, m.area_m2 * (m.floor_arcs || m.floor_circle ? 0.003 : 0.0005))) add("floor area", m.id, m.area_m2, got);
      if (mine.length) {
        const gap = mine.reduce((s, v) => s + (v.area_m2 ?? (v.size.w * v.size.h) / 1e6), 0);
        if (Math.abs(got - (m.area_m2 - gap)) > 0.011) add("floor area less voids", m.id, m.area_m2 - gap, got);
      }
      if (n && Math.abs(n.box[5] - z) > 8) add("floor level", m.id, z, n.box[5]);
    }
    // 2b. net area: finish with no wall on it and in no opening, counted on a jittered 40 mm grid
    const cutsDrawn = [...layer(l.svg, "A-DOOR").matchAll(/<polygon points="([^"]*)" fill="none"\/>/g), ...layer(l.svg, "A-GLAZ").matchAll(/<polygon points="([^"]*)" fill="#\w+"\/>/g)].map((m) => ({ rule: "evenodd", rings: [m[1].split(" ").map((q) => q.split(",").map(Number))] }));
    const cutsArc = [...layer(l.svg, "A-DOOR").matchAll(/<path d="([^"]*Z)" fill="none"\/>/g), ...layer(l.svg, "A-GLAZ").matchAll(/<path d="([^"]*Z)" fill="#\w+"/g)].map((m) => ({ rule: "evenodd", rings: pathRings(m[1]) }));
    const cols = l.ir.elements.filter((e) => e.kind === "column");
    if (!ghosts && !vs.length && net) for (const m of l.d.rooms) {
      const n = l.nodes.find((n) => n.kind === "floor" && n.id === m.id && !n.part);
      if (!n || m.net_area_m2 === undefined) continue;
      stat.net = (stat.net ?? 0) + 1;
      let k = 0;
      const g = Math.max(40, Math.sqrt(m.area_m2 * 1e6 / 2500));
      for (let x = n.box[0] + g * rnd(); x < n.box[3]; x += g) for (let y = n.box[1] + g * rnd(); y < n.box[4]; y += g) {
        const p = [x + 0.0137, y + 0.0171, 0];
        if (!ray(n.shells, 2, p).length || ray(wallShells, 2, p).length || inPaths(p, cutsDrawn) || inPaths(p, cutsArc)) continue;
        k++;
      }
      const got = (k * g * g) / 1e6;
      if (Math.abs(got - m.net_area_m2) > 0.04 * m.area_m2 + 0.05) add("net floor area", m.id, m.net_area_m2, got);
    }
    // 3. doors, windows: the leaf and the glass fill the written opening
    for (const o of ops) {
      const q = facts.get(o.ownerId);
      if (!q) { add("opening without facts", o.ownerId, o.width, null); continue; }
      stat.openings++;
      if (q.width !== o.width) add("width facts", o.ownerId, q.width, o.width);
      const mine = l.nodes.filter((n) => ["door", "window"].includes(n.kind) && n.id === o.ownerId);
      const body = mine.filter((n) => !n.part || n.part === "glass" || n.part === "frame");
      if (o.kind === "opening") continue;
      if (!body.length) { add("opening not built", o.ownerId, [q.sill ?? 0, q.head], mine.map((n) => n.key)); continue; }
      const b = boxOf(body.flatMap((n) => [n.box.slice(0, 3), n.box.slice(3)]));
      if (Math.abs(b[2] - z - (q.sill ?? 0)) > 1.5 || Math.abs(b[5] - z - q.head) > 1.5) add("leaf or frame height", o.ownerId, [q.sill ?? 0, q.head], [b[2] - z, b[5] - z]);
      const s = straight(o);
      if (s) {
        const along = body.flatMap((n) => n.shells.flatMap((h) => h.t.flat().map((v) => (v[0] - o.at.x) * s[0] + (v[1] - o.at.y) * s[1])));
        const [lo, hi] = [Math.min(...along), Math.max(...along)];
        if (Math.abs(lo + o.width / 2) > 1.5 || Math.abs(hi - o.width / 2) > 1.5) add("leaf or frame width", o.ownerId, [-o.width / 2, o.width / 2], [lo, hi]);
      }
    }
    // 4. stairs: as many boards as the facts say, over the drawn flights, one riser apart, up to the next floor
    for (const s of l.d.stairs ?? []) {
      if (s.dir !== "up") continue;
      stat.stairs++;
      const n = l.nodes.find((n) => n.kind === "stair" && n.id === s.id && !n.part);
      if (!n) { add("stair not built", s.id, s, null); continue; }
      const v = l.d.verticals.find((v) => v.id === s.id);
      const tops = [...new Set(n.shells.map((h) => Math.round((h.box[5] - z) * 10) / 10))].sort((a, b) => a - b);
      const rise = (above ? above.z : z + l.H) - z;
      const risers = s.risers;
      if (risers && tops.length !== risers - 1) add("stair steps", s.id, risers - 1, tops.length);
      const arrive = r.levels.slice(li + 1).find((q) => q.ir.elements.some((e) => e.kind === "stair" && e.id === s.id));
      const climb = arrive ? arrive.z - z : rise;
      const off = risers ? tops.findIndex((t, i) => Math.abs(t - 5 - (climb * (i + 1)) / risers) > 3) : -1;
      if (off >= 0) add("stair riser", `${s.id} step ${off + 1}`, 5 + (climb * (off + 1)) / risers, tops[off]);
      for (const g of s.landings ?? []) if (g.level_mm !== undefined && !tops.some((t) => Math.abs(t - 5 - g.level_mm) < 3)) add("landing level", s.id, g.level_mm, tops);
      const b = v.bbox;
      const w3 = 70 + (Math.min(b.w, b.h) - (v.flight_width ?? 0) > 0 && !v.flights ? (Math.min(b.w, b.h) - v.flight_width) / 2 : 0);
      const e = [b.x, b.y, b.x + b.w, b.y + b.h], g = [n.box[0], n.box[1], n.box[3], n.box[4]];
      if (e.some((x, i) => Math.abs(x - g[i]) > w3) ) add("stair footprint", s.id, e, g);
    }
    // 5. voids: nothing of the slab inside, slab at its edges
    const slab = l.nodes.filter((n) => n.kind === "slab" || n.kind === "floor").flatMap((n) => n.shells);
    for (const e of l.ir.elements.filter((e) => e.kind === "void")) {
      stat.voids++;
      const ring = e.poly ?? [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => ({ x: e.at.x + i * e.size.w, y: e.at.y + j * e.size.h }));
      const q = [{ rings: [ring.map((p) => [p.x, p.y])], rule: "evenodd" }];
      const b = boxOf(ring.map((p) => [p.x, p.y, 0]));
      let bad = 0, n = 0, where;
      for (let i = 0; i < 60; i++) {
        const p = [b[0] + rnd() * (b[3] - b[0]), b[1] + rnd() * (b[4] - b[1])];
        if (!inPaths(p, q) || edgeDistance(p, q) < 3) continue;
        n++;
        if (ray(slab, 2, [p[0], p[1], 0]).some(([a, b]) => b - a > 1) && !inPaths(p, paths)) { bad++; where = p; }
      }
      if (bad) add("floor inside a void", e.id, `0 of ${n}`, [bad, where]);
    }
    // 6. furniture, columns
    for (const e of l.ir.elements.filter((e) => e.kind === "column")) {
      stat.boxes++;
      const n = l.nodes.find((n) => n.kind === "column" && n.id === e.id);
      const want = [e.at.x, e.at.y, e.at.x + e.size.w, e.at.y + e.size.h];
      if (!n || want.some((x, i) => Math.abs(x - n.box[[0, 1, 3, 4][i]]) > 1)) add("column", e.id, want, n?.box ?? null);
    }
    for (const e of l.ir.elements.filter((e) => e.kind === "furniture")) {
      stat.furniture++;
      const n = l.nodes.find((n) => n.kind === "furniture" && n.id === e.id);
      if (!n) { add("furniture not built", e.id, e.category, null); continue; }
      const t = ((e.rotate ?? 0) / 90) % 2 !== 0;
      const [w, h] = t ? [e.size.h, e.size.w] : [e.size.w, e.size.h];
      const cx = e.at.x + e.size.w / 2, cy = e.at.y + e.size.h / 2;
      const a = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], b2 = [e.at.x, e.at.y, e.at.x + e.size.w, e.at.y + e.size.h], g = [n.box[0], n.box[1], n.box[3], n.box[4]];
      if (![a, b2].some((q) => q.every((x, i) => Math.abs(x - g[i]) <= 2))) add("furniture footprint", e.id, [a, b2], g);
    }
    // 7. flat roof outline
    const roofs = [...layer(l.svg, "A-ROOF").matchAll(/<polygon points="([^"]*)"/g)].map((m) => m[1].split(" ").map((s) => s.split(",").map(Number)));
    const rn = l.nodes.filter((n) => n.kind === "roof");
    const a = boxOf(roofs.flat().map((p) => [...p, 0])), b = boxOf(rn.flatMap((n) => [n.box.slice(0, 3), n.box.slice(3)]));
    if (roofs.length && !rn.length) add("roof not built", "", roofs.length, 0);
    else if (roofs.length && [0, 1, 3, 4].some((i) => Math.abs(a[i] - b[i]) > 2)) add("roof outline", "", [a[0], a[1], a[3], a[4]], [b[0], b[1], b[3], b[4]]);
    // 8. leaves as the plan draws them (`--doors plan`): each leaf's middle on a drawn leaf, each drawn leaf taken
    const drawn = [...layer(l.svg, "A-DOOR").matchAll(/<polygon points="([^"]*)"[^>]*fill="(#[^"]*)" stroke="(#[^"]*)"/g)].filter((m) => m[2] !== m[3]).map((m) => mid(m[1].split(" ").map((q) => q.split(",").map(Number))));
    const kinds = new Map(l.ir.elements.filter((e) => e.kind === "door").map((e) => [e.id, e.doorKind ?? e.door ?? e.style ?? "hinged"]));
    for (const n of r.posed.filter((n) => n.level === l.level && (!n.part || n.part === "glass"))) {
      if (["bifold", "garage"].includes(kinds.get(n.id))) continue;
      for (const h of n.shells) {
        stat.leaves = (stat.leaves ?? 0) + 1;
        const c = mid([h.box.slice(0, 2), h.box.slice(3, 5)]);
        const q = Math.min(...drawn.map((m) => Math.hypot(m[0] - c[0], m[1] - c[1])));
        if (q > 45 && !drawn.some((m) => { const o = ops.find((o) => o.ownerId === n.id), s = o && straight(o); return s && Math.abs((m[0] - c[0]) * s[0] + (m[1] - c[1]) * s[1]) < 1 && Math.abs((m[0] - c[0]) * s[1] - (m[1] - c[1]) * s[0]) < o.w.thickness / 2; })) add("open leaf", n.id, kinds.get(n.id), [c, q]);
      }
    }
    // 9. slab: under every drawn wall and room of the storey, and not outside both
    const rooms = l.ir.elements.filter((e) => e.kind === "room");
    const slabs = l.nodes.filter((n) => n.kind === "slab").flatMap((n) => n.shells), fins = l.nodes.filter((n) => n.kind === "floor").flatMap((n) => n.shells);
    const holes = l.ir.elements.filter((e) => e.kind === "void").map((e) => ({ rule: "evenodd", rings: [(e.poly ?? [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => ({ x: e.at.x + i * e.size.w, y: e.at.y + j * e.size.h }))).map((p) => [p.x, p.y])] }));
    const floorOf = (l.d.rooms ?? []).filter((m) => m.floor_polygon?.length).map((m) => ({ rule: "evenodd", rings: [m.floor_polygon.map((p) => [p.x, p.y])] }));
    const curved = l.d.rooms.some((m) => m.floor_circle || m.floor_arcs);
    const thick = l.d.heights?.slab ?? 200;
    const tell = new Map();
    const note = (what, p, plan, model) => { const e = tell.get(what); e ? e.n++ : tell.set(what, { n: 1, p, plan, model }); };
    if (!curved && walls.length) for (let i = 0; i < 120; i++) {
      const p = [box[0] - 700 + rnd() * (box[3] - box[0] + 1400), box[1] - 700 + rnd() * (box[4] - box[1] + 1400)];
      if (holes.some((h) => edgeDistance(p, [h]) < 5) || floorOf.some((h) => edgeDistance(p, [h]) < 5) || edgeDistance(p, paths) < 5) continue;
      stat.slab = (stat.slab ?? 0) + 1;
      const inRoom = inPaths(p, floorOf), hole = inPaths(p, holes), s = ray(slabs, 2, [...p, 0]), f = ray(fins, 2, [...p, 0]);
      if (inRoom && !hole && !s.some(([a, b]) => Math.abs(b - z) < 1 && Math.abs(a - z + thick) < 1)) note("no slab under a room", p, [-thick, 0], s);
      if (inRoom && !hole && !f.length) note("no finish in a room", p, [0, 5], f);
      if (!inRoom && f.length) note("finish outside every room", p, [], f);
      const near = Math.min(edgeDistance(p, floorOf), edgeDistance(p, paths));
      if (!inRoom && near > 300 && s.length && !inPaths(p, [{ rule: "nonzero", rings: paths.flatMap((q) => q.rings) }])) note("slab where the plan has no floor", p, [], s);
    }
    for (const [k, e] of tell) add(`${k} (${e.n} points)`, e.p, e.plan, e.model);
    // 9a. a pitched roof: its top is the highest declared plane there, and a wall without its own height ends 150 under it
    const planes = l.ir.elements.filter((e) => e.kind === "roof" && e.status !== "demolish").flatMap((e) => (core.dormeredSurfaces(e) ?? []).filter((q) => q.kind === "roof"));
    if (planes.length) {
      const rs = l.nodes.filter((n) => n.kind === "roof" && !/glass|frame/.test(n.part ?? "")).flatMap((n) => n.shells);
      const ring = planes.map((q) => [{ rule: "evenodd", rings: [q.ring.map((p) => [p.x, p.y])] }]);
      const fit = planes.map(planeOf);
      const bad = new Map();
      const put = (k, p, a, b) => { const e = bad.get(k); e ? e.n++ : bad.set(k, { n: 1, p, a, b }); };
      const b = boxOf(planes.flatMap((q) => q.ring.map((p) => [p.x, p.y, 0])));
      for (let i = 0; i < 400; i++) {
        const q = i < 250 || !pts.length ? [b[0] + rnd() * (b[3] - b[0]), b[1] + rnd() * (b[4] - b[1])] : [pts[i % pts.length][0] + 0.0137, pts[i % pts.length][1] + 0.0171];
        if (ring.some((g) => edgeDistance(q, g) < 45)) continue;
        const on = fit.filter((_, j) => inPaths(q, ring[j])).map((f) => f(q));
        if (!on.length) continue;
        stat.roof = (stat.roof ?? 0) + 1;
        const want = Math.max(...on), top = ray(rs, 2, [...q, 0]).map((v) => v.map((x) => x - z));
        if (!top.length || Math.abs(top.at(-1)[1] - want) > 3) put("pitched roof top", q, want, top);
        const w = ray(wallShells, 2, [...q, 0]).map((v) => v.map((x) => x - z));
        if (w.length && edgeDistance(q, paths) > 3 && !l.ir.walls.some((w) => w.height !== undefined && Math.abs(w.height - l.H) > 1) && Math.abs(w.at(-1)[1] - (want - 150)) > 3) put("wall top under a pitched roof", q, want - 150, w);
      }
      for (const [k, e] of bad) add(`${k} (${e.n} points)`, e.p, e.a, e.b);
    }
    // 9b. the top of a wall: under the slab above where that lies over it, else its own height
    const stop = above && above.nodes.filter((n) => n.kind === "slab").flatMap((n) => n.shells);
    if (above && !ghosts && !l.ir.elements.some((e) => e.kind === "roof")) { let n = 0, first;
      for (const p of pts.slice(0, 400)) {
        const s = ray(wallShells, 2, [p[0] + 0.0137, p[1] + 0.0171, 0]); if (!s.length) continue;
        const t = s.at(-1)[1] - z, c = ray(stop, 2, [p[0] + 0.0137, p[1] + 0.0171, 0]);
        const own = walls.map((w) => Math.min(w.height, c.length ? c[0][0] - z : Infinity));
        const o = ops.some((o) => Math.hypot(o.at.x - p[0], o.at.y - p[1]) <= o.width / 2 + o.w.thickness + 5);
        stat.tops = (stat.tops ?? 0) + 1;
        if (!o && !own.some((h) => Math.abs(h - t) < 1.5)) { n++; first ??= [p, own, t]; }
      }
      if (n) add(`wall top under a storey (${n} points)`, ...first);
    }
    // 10. steps of a straight flight climb from the edge the plan enters it by, one going apart
    for (const e of l.ir.elements.filter((e) => e.kind === "stair" && e.dir === "up")) {
      const n = l.nodes.find((n) => n.kind === "stair" && n.id === e.id && !n.part), q = l.d.stairs?.find((q) => q.id === e.id);
      if (!n || !q) continue;
      const fl = e.flights ?? [{ at: e.at, size: e.size, tail: e._tail ?? (e.size.h >= e.size.w ? "bottom" : "right") }];
      const boards = n.shells.map((h) => h.box).sort((a, b) => a[5] - b[5]);
      let last = -1;
      fl.forEach((g, i) => {
        const v = g.tail === "top" || g.tail === "bottom", run = v ? g.size.h : g.size.w, k = q.flights[i].treads;
        for (let j = 0; j < k; j++) {
          const at = (run * (j + 0.5)) / k;
          const x = v ? g.at.x + g.size.w / 2 : g.tail === "left" ? g.at.x + at : g.at.x + run - at;
          const y = v ? (g.tail === "top" ? g.at.y + at : g.at.y + run - at) : g.at.y + g.size.h / 2;
          stat.treads = (stat.treads ?? 0) + 1;
          const b = boards.filter((b) => b[0] < x && x < b[3] && b[1] < y && y < b[4]);
          if (b.length !== 1) { add("tread where drawn", `${e.id} flight ${i + 1} tread ${j + 1}`, 1, b.length); return; }
          if (b[0][5] <= last) { add("tread order", `${e.id} flight ${i + 1} tread ${j + 1}`, last, b[0][5]); return; }
          last = b[0][5];
          const e2 = v ? [b[0][1], b[0][4]] : [b[0][0], b[0][3]], c = v ? y : x;
          if (Math.abs((e2[0] + e2[1]) / 2 - c) > 25) { add("tread place", `${e.id} flight ${i + 1} tread ${j + 1}`, c, e2); return; }
        }
      });
    }
    // 11. ground surfaces and fences
    for (const e of l.ir.elements.filter((e) => e.kind === "outdoor")) {
      const n = l.nodes.find((n) => n.kind === "outdoor" && n.id === e.id && !n.part);
      stat.outdoor = (stat.outdoor ?? 0) + 1;
      const w = (l.d.outdoor ?? []).find((q) => q.id === e.id)?.area_m2;
      if (!n) add("surface not built", e.id, w, null);
      else if (w !== undefined && Math.abs(topArea(n.shells) / 1e6 - w) > 0.011) add("surface area", e.id, w, topArea(n.shells) / 1e6);
    }
    for (const e of l.ir.elements) if (["fence", "elevator", "escalator"].includes(e.kind) && !l.nodes.some((n) => n.id === e.id)) add(`${e.kind} not built`, e.id, 1, 0);
  });
  return { out, stat };
}
/** The unit direction of the straight run that holds an opening's centre. */
function straight(o) {
  const ps = o.w.closed ? [...o.w.points, o.w.points[0]] : o.w.points;
  let best = [1e9];
  for (let i = 1; i < ps.length; i++) {
    const [a, b] = [ps[i - 1], ps[i]];
    const n = Math.hypot(b.x - a.x, b.y - a.y);
    if (!n) continue;
    const t = Math.max(0, Math.min(1, ((o.at.x - a.x) * (b.x - a.x) + (o.at.y - a.y) * (b.y - a.y)) / n / n));
    const q = Math.hypot(a.x + t * (b.x - a.x) - o.at.x, a.y + t * (b.y - a.y) - o.at.y);
    if (q < best[0]) best = [q, b.arc ? null : [(b.x - a.x) / n, (b.y - a.y) / n]];
  }
  return best[0] < 1 ? best[1] : null;
}

const mid = (ps) => { const b = boxOf(ps.map((p) => [...p, 0])); return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2]; };

function planeOf(q) { // z = a x + b y + c through three of its corners
  const p = q.ring.map((v, i) => [v.x, v.y, q.z[i]]);
  let best = [0];
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) for (let k = j + 1; k < p.length; k++) {
    const d = (p[j][0] - p[i][0]) * (p[k][1] - p[i][1]) - (p[j][1] - p[i][1]) * (p[k][0] - p[i][0]);
    if (Math.abs(d) > Math.abs(best[0])) best = [d, p[i], p[j], p[k]];
  }
  const [d, A, B, C] = best;
  const gx = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / d, gy = ((C[2] - A[2]) * (B[0] - A[0]) - (B[2] - A[2]) * (C[0] - A[0])) / d;
  return ([x, y]) => A[2] + gx * (x - A[0]) + gy * (y - A[1]);
}
