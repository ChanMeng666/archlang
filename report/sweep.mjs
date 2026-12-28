// Run from the repository root after building core and the 3D workspace.
import { drawView } from "@chanmeng666/archlang-3d";
import { level, read } from "./svg.mjs";

const rng = (seed) => (a, b) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return a + Math.floor((seed / 4294967296) * (b - a + 1));
};
const near = (a, b, t = 0.16) => Math.abs(a - b) <= t;
const rad = (p) => (p * Math.PI) / 180;
const wall = (w, h, t = 200, extra = "") =>
  `wall id=w exterior thickness ${t} ${extra} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`;
const plan = (body) => `plan "P" { units mm\n${body}\n}`;
const cut = (x, mark = "A", side = "east") => `section ${mark} (${x},-12000)->(${x},12000) look ${side}`;
const pair = (x) => cut(x) + "\n" + cut(x + 1, "B");
const rect = (l, t, r, b) => `(${l},${t}) (${r},${t}) (${r},${b}) (${l},${b})`;
const minX = (ls) => Math.min(...ls.flatMap(([x, , u]) => [x, u]));
const maxX = (ls) => Math.max(...ls.flatMap(([x, , u]) => [x, u]));
const minY = (ls) => Math.min(...ls.flatMap(([, y, , v]) => [y, v]));
const maxY = (ls) => Math.max(...ls.flatMap(([, y, , v]) => [y, v]));
const span = (ls) => maxX(ls) - minX(ls);
const middle = (ls) => (maxX(ls) + minX(ls)) / 2;
const horizontal = (ls, z, t = 0.16) => ls.filter(([, y, , v]) => near(y, z, t) && near(v, z, t));
const jamb = (ls, x, s, h, t = 0.16) =>
  ls.some(([a, b, c, d]) => near(a, x, t) && near(c, x, t) && near(Math.min(b, d), s) && near(Math.max(b, d), h));
const bar = (ls, x, z, len, t = 0.16) =>
  horizontal(ls, z).some(([a, , b]) => near((a + b) / 2, x, t) && near(Math.abs(a - b), len, t));

const ask = (v) =>
  v === "roof"
    ? { kind: "roof-plan" }
    : v.startsWith("@")
      ? { kind: "section", at: v.slice(1) }
      : { kind: "elevation", side: v };
const inputs = new Set(),
  counts = {},
  summary = {},
  examples = {},
  kinds = {};
let context;
function draw(family, src, v) {
  const a = ask(v),
    result = drawView(src, a);
  if (!result.ok) throw Error(JSON.stringify({ src, v, error: result.refusal }));
  inputs.add(src);
  kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
  counts[family] = (counts[family] ?? 0) + 1;
  context = { family, src, v };
  return read(result, v === "roof");
}
function test(name, ok, detail) {
  summary[name] ??= { checked: 0, failed: 0 };
  const c = summary[name];
  c.checked++;
  if (!ok) {
    c.failed++;
    examples[name] ??= { ...context, detail };
  }
}
// Square with equal runs, all four orientations. A north-facing wall is seen
// with x reversed. Subsequent walls run clockwise so the same local formula applies.
function square(n) {
  const rand = rng(56031);
  for (let i = 0; i < n; i++) {
    const L = rand(5100, 7900),
      t = 2 * rand(80, 160),
      a = rand(1050, 1800),
      b = L - rand(920, 1490);
    const w = rand(800, 1750),
      sill = rand(540, 1040),
      head = rand(1830, 2190),
      door = rand(780, 1110),
      dh = rand(1990, 2260);
    const H = rand(2700, 3280),
      over = rand(150, 430),
      E = rand(3120, 3460),
      P = rand(16, 42);
    const gable = i % 2 === 0;
    const base = wall(L, L, t);
    const windows = [0, 1, 2, 3]
      .map((k) => `window id=a${k} on w at ${k * L + a} width ${w} sill ${sill} head ${head}`)
      .join("\n");
    const doors = [0, 1, 2, 3].map((k) => `door id=d${k} on w at ${k * L + b} width ${door} head ${dh}`).join("\n");
    const roof = `roof overhang ${over} wall w ${gable ? "ridge x pitch " + P : ""} eaves ${E}`;
    const src = plan(`level 0 height ${H} { ${base}\n${doors} }
level 1 height 3000 { ${base}\n${windows}\n${roof} }
${pair(a)}
${cut(b, "D")}`);
    const rise = gable ? ((L + t) / 2) * Math.tan(rad(P)) : 0;
    for (const side of ["north", "east", "south", "west"]) {
      const d = draw("square", src, side);
      const mid = middle(d.outline),
        cx = mid + L / 2 - a,
        dx = mid + L / 2 - b;
      test(
        "four facades: window centre, width, sill and head",
        bar(d.edge, cx, H + sill, w) &&
          bar(d.edge, cx, H + head, w) &&
          jamb(d.edge, cx - w / 2, H + sill, H + head) &&
          jamb(d.edge, cx + w / 2, H + sill, H + head),
        d.edge,
      );
      test(
        "four facades: door centre, width and head",
        bar(d.edge, dx, dh, door) && jamb(d.edge, dx - door / 2, 0, dh) && jamb(d.edge, dx + door / 2, 0, dh),
        d.edge,
      );
      test(
        "four facades: outline and Top",
        near(span(d.outline), L + t + 2 * over) && near(maxY(d.outline), H + E + rise) && d.top(H + E + rise),
        [d.texts, d.outline],
      );
      if (gable && (side === "east" || side === "west")) {
        const z = H + E - over * Math.tan(rad(P));
        test(
          "projected verge ends",
          d.outline.filter(([x, y, u, v]) => near(x, u) && near(Math.max(y, v), z) && near(Math.min(y, v), z - 150))
            .length === 2,
          d.outline,
        );
      }
    }
    for (const v of ["@A", "@B", "@D"]) {
      const d = draw("square", src, v);
      const x = middle(d.cut) - L / 2;
      const ok = v === "@D" ? bar(d.cut, x, dh, t) : bar(d.cut, x, H + sill, t) && bar(d.cut, x, H + head, t);
      test(v === "@D" ? "section door head and thickness" : "section window at x and x+1", ok, d.cut);
      test("section roof top", near(maxY(d.cut), H + E + rise), d.cut);
    }
    if (gable) {
      const d = draw("square", src, "roof");
      test(
        "gable plan ridge and two eaves",
        d.texts.filter((s) => s === level(H + E)).length === 2 &&
          d.texts.includes(level(H + E + rise)) &&
          near(span(d.ls("ridge")), L + t + 2 * over),
        d.texts,
      );
    }
  }
}

function nonAxial(n) {
  const rand = rng(582);
  for (let i = 0; i < n; i++) {
    const R = rand(2300, 3700),
      t = 2 * rand(80, 150),
      w = rand(850, 1580),
      s = rand(630, 990),
      h = rand(1880, 2290);
    const a = Math.round((R * Math.PI) / 2) + rand(-360, 360),
      x = Math.round(R - R * Math.cos(a / R));
    const win = (p) => `window id=a on w at ${p} width ${w} sill ${s} head ${h}`;
    const arc = plan(`height 3000
wall id=w exterior thickness ${t} { (0,0) arc (${2 * R},0) radius ${R} cw (${2 * R},4000) (0,4000) close }
${win(a)}
${pair(x)}`);
    const d = draw("arc", arc, "north");
    const u = (p) => middle(d.outline) + (R + t / 2) * Math.cos(p / R);
    const left = u(a + w / 2),
      right = u(a - w / 2);
    test("arc outer jambs, sill, head", jamb(d.edge, left, s, h, 3) && jamb(d.edge, right, s, h, 3), [
      left,
      right,
      d.edge,
    ]);
    for (const [v, p] of [
      ["@A", x],
      ["@B", x + 1],
    ]) {
      const q = draw("arc", arc, v);
      const chord = (r) => Math.sqrt(r * r - (p - R) ** 2);
      const wide = chord(R + t / 2) - chord(R - t / 2);
      test(
        "arc section x and x+1",
        [h, s].every((z) => horizontal(q.cut, z).some(([l, , r]) => near(Math.abs(r - l), wide, 4.5))),
        q.cut,
      );
    }
    const k = rand(930, 1500),
      along = 5 * rand(380, 520);
    const tri = plan(`height 3000
wall id=w exterior thickness ${t} { (0,0) (${4 * k},${3 * k}) (0,${3 * k}) close }
${win(along)}
${pair(0.8 * along)}`);
    // Right triangle. Outside of the sloping wall is offset by (0.6,-0.8)*t/2.
    for (const side of ["north", "east"]) {
      const b = draw("diagonal", tri, side);
      const north = side === "north",
        cos = north ? 0.8 : 0.6;
      const pos = north
        ? maxX(b.outline) - t / 2 - (0.8 * along + 0.3 * t)
        : minX(b.outline) + 3 * k + t / 2 - (0.6 * along - 0.4 * t);
      test("3:4 wall projected window", bar(b.edge, pos, s, cos * w) && bar(b.edge, pos, h, cos * w), [pos, b.edge]);
    }
    for (const [v, p] of [
      ["@A", 0.8 * along],
      ["@B", 0.8 * along + 1],
    ]) {
      const b = draw("diagonal", tri, v);
      const c = maxX(b.cut) - 3 * k - t / 2 + 0.75 * p;
      test(
        "diagonal section x and x+1",
        [s, h].every((z) => bar(b.cut, c, z, t / 0.8)),
        [c, b.cut],
      );
    }
  }
}

function landing(n) {
  const rand = rng(7119);
  for (let i = 0; i < n; i++) {
    const H = 16 * rand(155, 190),
      D = rand(1940, 2180),
      W = rand(820, 1100),
      p = rand(2900, 3300),
      datum = i % 2 === 0;
    const src = plan(`${datum ? "datum level 0 site { ground -" + H + " }" : ""}
level -1 height ${H} {
${wall(6000, 4000)}
stair id=s dir up width 1000 {
 flight at (2000,1100) size 1000x1800 risers 8
 landing at (2000,100) size 2200x1000
 flight at (3200,1100) size 1000x1800 risers 8
}
door id=d on w at ${p} width ${W} head ${D} on s.landing
}
level 0 height 3000 {
${wall(6000, 4000)}
void id=v at (2000,100) size 2200x2800
}
${pair(rand(2110, 2250))}`);
    const d = draw("landing", src, "north");
    const u = middle(d.outline) + 3000 - p;
    test(
      "landing door across storeys",
      bar(d.edge, u, H / 2 + D, W) &&
        jamb(d.edge, u - W / 2, H / 2, H / 2 + D) &&
        jamb(d.edge, u + W / 2, H / 2, H / 2 + D),
      d.edge,
    );
    test(
      "datum and stair hidden by wall",
      d.top((datum ? 0 : H) + 3150) &&
        !d.note(/Stairs are drawn/) &&
        d.edge.every(([, y, , v]) => Math.min(y, v) > H / 2 - 1),
      [d.texts, d.edge],
    );
    for (const v of ["@A", "@B"]) {
      const q = draw("landing", src, v);
      const treads = Array.from({ length: 7 }, (_, j) =>
        horizontal(q.cut, ((j + 1) * H) / 16).some(([a, , b]) => near(Math.abs(a - b), 1800 / 7)),
      );
      test(
        "seven cut treads and landing x and x+1",
        treads.every(Boolean) &&
          horizontal(q.cut, H / 2).some(([a, , b]) => near(Math.abs(a - b), 1000)) &&
          q.note(/Stairs are drawn/),
        q.cut,
      );
    }
  }
}

// A nearer opaque screen covers the entire opening horizontally.
function screens(n) {
  const rand = rng(672);
  for (let i = 0; i < n; i++) {
    const a = rand(2000, 4000),
      w = rand(900, 1380),
      h = rand(1950, 2250),
      s = rand(650, 900);
    const panel = i % 3 === 0,
      z = panel ? 1800 : i % 3 === 1 ? rand(1050, 1700) : rand(2350, 2700);
    const l = a - 1200,
      r = a + 1200;
    const cover = panel
      ? `fence panel { (${l},-800) (${r},-500) }`
      : `wall id=low partition thickness 120 height ${z} { (${l},-700) (${r},-700) }`;
    const src = plan(`height 3000
${wall(6000, 4000)}
window id=a on w at ${a} width ${w} sill ${s} head ${h}
${cover}`);
    const d = draw("screen", src, "north");
    const p = middle(d.outline) + 3000 - a;
    const inside = d.edge.filter(
      ([x, y, u, v]) =>
        Math.max(x, u) > p - w / 2 + 5 &&
        Math.min(x, u) < p + w / 2 - 5 &&
        Math.max(y, v) > s - 10 &&
        Math.min(y, v) < h + 10,
    );
    const leaks = inside.filter(
      ([x, y, , v]) =>
        Math.min(y, v) < z - 0.16 && (near(y, v) || near(Math.abs(x - p), w / 2) || near(Math.abs(x - p), w / 2 - 40)),
    );
    test(
      panel ? "oblique panel" : "unequal wall heights",
      horizontal(inside, z).length > 0 || (z > h && horizontal(d.edge, z).length > 0),
      d.edge,
    );
    test(
      panel ? "fence crop" : z > h ? "fully hidden aperture" : "wall crop",
      !leaks.length &&
        (z > h
          ? !inside.length
          : bar(d.edge, p, h, w) && jamb(d.edge, p - w / 2, z, h) && jamb(d.edge, p + w / 2, z, h)),
      d.edge,
    );
    const b = draw("screen", src, "south");
    test("back wall occlusion", !b.edge.length, b.edge);
  }
}

function skylights(n) {
  const rand = rng(731);
  for (let i = 0; i < n; i++) {
    const x = rand(1800, 4200),
      y = rand(750, 1150),
      w = 2 * rand(350, 640),
      length = rand(650, 1080),
      p = rand(15, 48),
      z = rand(2600, 3400);
    const m = i % 4;
    const visor =
      m === 1 || m === 2
        ? `roof polygon ${rect(m === 1 ? x - w / 2 - 200 : x, 0, x + w / 2 + 200, 1850)} rise up pitch 10 eaves 6200`
        : "";
    const src = plan(`${wall(6000, 4000)}
roof overhang 400 wall w ridge x pitch ${p} eaves ${z}
${visor}
roof_window id=a at (${x},${y}) width ${w} length ${length} roof roof_1${m === 3 ? " status demolish" : ""}`);
    const d = draw("skylight", src, "roof"),
      lines = d.ls("roof-window"),
      rim = d.ls("roof-outline");
    const r = (length * Math.cos(rad(p))) / 2;
    const X = minX(rim) + 500 + x,
      Y = minY(rim) + 500 + y;
    const hidden = d.rules("roof-plan-window-hidden").filter((a) => a.id === "a");
    const gone = d.rules("roof-window-demolish-omitted").filter((a) => a.id === "a");
    test(
      "skylight ledger",
      hidden.length === Number(m === 1) &&
        gone.length === Number(m === 3) &&
        d.note(/roof windows to be demolished/) === (m === 3),
      d.texts,
    );
    if (m === 1 || m === 3) test("skylight suppressed", !lines.length, lines);
    else
      test(
        "skylight projection and crop",
        lines.length === (m === 2 ? 3 : 4) &&
          near(minX(lines), X - w / 2) &&
          near(maxX(lines), m === 2 ? X : X + w / 2) &&
          near(minY(lines), Y - r) &&
          near(maxY(lines), Y + r),
        lines,
      );
    if (m === 0) {
      const ridge = z + 2100 * Math.tan(rad(p));
      test(
        "skylight roof ridge level stated or accounted for",
        d.texts.includes(level(ridge)) || d.rules("roof-plan-text-omitted").some((a) => a.value.text === level(ridge)),
        d.texts,
      );
    }
  }
}
function hip(n) {
  const rand = rng(519);
  for (let i = 0; i < n; i++) {
    const H = rand(4500, 5500),
      W = H + rand(2600, 5000),
      P = rand(14, 47),
      E = rand(2650, 3250),
      o = rand(160, 480);
    const x = rand(600, Math.floor(H * 0.4));
    const src = plan(`${wall(W, H)}
roof overhang ${o} wall w edges eave eave eave eave pitch ${P} eaves ${E}
${pair(x)}`);
    const d = draw("hip", src, "roof"),
      A = Math.tan(rad(P));
    const ridge = d.ls("ridge");
    test(
      "hip ridge, hips and eave labels",
      near(span(ridge), W - H) &&
        d.ls("hip").length === 4 &&
        d.texts.includes(level(E + (H / 2 + 100) * A)) &&
        d.texts.filter((s) => s === level(E)).length === 4,
      [ridge, d.texts],
    );
    for (const [v, k] of [
      ["@A", x],
      ["@B", x + 1],
    ]) {
      const q = draw("hip", src, v);
      const high = E + (k + 100) * A;
      test("hip slope, x and x+1", near(maxY(q.cut), high) && near(span(horizontal(q.cut, high)), H - 2 * k), [
        high,
        q.cut,
      ]);
    }
  }
}

// Targeted trials alternate a suspected trigger with a control. Expected
// intervals are derived from the input. Adjacent cuts are measured separately.
const gable = "roof overhang 400 wall w ridge x pitch 30 eaves 3000";
const shell = wall(6000, 4000);
const cottage = (body) =>
  plan(`height 3000
${shell}
${body}
${gable}`);
const through = (ls, x) => ls.some(([a, , b]) => Math.min(a, b) < x - 0.2 && x + 0.2 < Math.max(a, b));

function tops(n) {
  const rand = rng(123);
  for (let i = 0; i < n; i++) {
    const H = rand(3480, 4790),
      t = rand(150, 240),
      p = rand(1350, 1740),
      W = 2 * rand(360, 560);
    const partition = `wall id=t partition thickness ${t} height ${H} { (0,3000) (3500,3000) }`;
    const opening = (c, width) => `opening on t at ${c} width ${width}`;
    const j = p - W / 2;
    const src = plan(`height 3000
${partition}
${opening(p, W + 1)}
${cut(j - 1, "A", "west")}
${cut(j, "B", "west")}`);
    for (const v of ["@A", "@B"]) {
      const d = draw("top section", src, v);
      test("jamb section geometry", near(maxY([...d.outline, ...d.cut, ...d.ls("cut-secondary")]), H), d.texts);
      test(v === "@A" ? "Top before jamb" : "F1 Top inside jamb", d.top(H), d.texts);
    }
    const end = plan(`height 3000
${partition}
${opening(W / 2, W)}`);
    for (const v of ["east", "west"]) {
      const d = draw("top elevation", end, v);
      test("end elevation geometry", near(maxY(d.outline), H), d.outline);
      test(v === "east" ? "Top masonry end" : "F1 Top opening end", d.top(H), d.texts);
    }
  }
}

function ridges(n) {
  const rand = rng(9014);
  for (let i = 0; i < n; i++) {
    const x = rand(1500, 4500),
      t = 2 * rand(45, 88),
      k = rand(210, 400);
    const high = rand(7500, 8500),
      low = rand(2350, 2780);
    const trigger = i % 2 === 0;
    const part = (z) => `wall id=t partition thickness ${t} height ${z} { (${x},500) (${x},3500) }`;
    const src = plan(`level 0 height 3000 { ${part(trigger ? high : low)} }
level 1 height 3000 { ${shell}
${gable} }`);
    const slab = draw("slab", src, "roof");
    test(
      trigger ? "F2 lower wall above roof" : "short lower wall",
      slab.ls("ridge").length === 1 &&
        near(span(slab.ls("ridge")), 7000) &&
        !slab.ls("wall-top").length &&
        !slab.rules("roof-plan-wall-through").length,
      slab.ls("ridge"),
    );

    const y = trigger ? 2000 : 1000;
    const chimney = `wall id=c partition thickness ${t} height 5000 { ${rect(x - k, y - k, x + k, y + k)} close }`;
    const c = draw("chimney", cottage(chimney), "roof");
    const mid = minX(c.ls("roof-outline")) + 500 + x;
    const rs = c.ls("ridge");
    test(
      trigger ? "F3 ridge through flue" : "flue off ridge",
      trigger
        ? rs.length === 2 &&
            !through(rs, mid) &&
            near(
              rs.reduce((s, [a, , b]) => s + Math.abs(b - a), 0),
              7000 - 2 * k - t,
            )
        : rs.length === 1 && near(span(rs), 7000),
      rs,
    );
    test(
      "chimney top",
      c.texts.includes("c +5.000") || c.rules("roof-plan-text-omitted").some((a) => a.value.text === "c +5.000"),
      c.texts,
    );

    const passage = `opening on t at 1500 width ${rand(800, 1250)} ${trigger ? "" : "head 2200"}`;
    const s = draw("passage", cottage(part(4800) + "\n" + passage), "roof");
    const ridge = s.ls("ridge");
    test(
      trigger ? "F4 solid across open passage" : "lintel masks ridge",
      near(
        ridge.reduce((sum, [a, , b]) => sum + Math.abs(b - a), 0),
        trigger ? 7000 : 7000 - t,
      ),
      ridge,
    );
  }
}

function covers(n) {
  const rand = rng(718);
  for (let i = 0; i < n; i++) {
    const high = rand(2600, 3190),
      low = rand(2200, 2780);
    const t = 2 * rand(80, 104),
      T = 2 * rand(138, 185),
      over = i % 2 === 0;
    // A second storey with wider parapet, optionally shifted to expose the lower wall.
    const dx = over ? 0 : 650;
    const roof = rect(dx + T / 2, T / 2, dx + 6000 - T / 2, 4000 - T / 2);
    const src = plan(`level 0 height 3000 {
wall id=lo exterior thickness ${t} height ${low} { ${rect(0, 0, 6000, 4000)} close }
}
level 1 height 3200 {
wall id=hi exterior thickness ${T} height ${high} { ${rect(dx, 0, 6000 + dx, 4000)} close }
roof polygon ${roof} rise up pitch 10 eaves 1800
}`);
    const d = draw("stacked", src, "roof");
    const marks = d.rules("roof-plan-wall-through").map((a) => a.id);
    test(
      over ? "F5 obscured lower wall" : "exposed lower wall",
      marks.includes("hi") && marks.includes("lo") !== over && (!over || d.ls("wall-top").length === 8),
      marks,
    );
    const z = rand(2700, 3200),
      h = rand(4900, 5600),
      y = rand(930, 1380);
    const shared = i % 3 === 0,
      visible = i % 3 === 1;
    const f = shared ? 0 : visible ? 200 : -200;
    const eaves = plan(`${wall(6000, 4000)}
roof polygon ${rect(-500, 0, 6500, 4600)} rise down pitch 26 eaves ${z}
roof polygon ${rect(-900, f, 6900, y)} rise down pitch 10 eaves ${h}`);
    const q = draw("coincident", eaves, "roof");
    const told = q.texts.includes(level(z)) || q.rules("roof-plan-text-omitted").some((a) => a.value.text === level(z));
    test(
      shared ? "F6 invisible eave label" : visible ? "visible low eave" : "covered low eave",
      told === visible,
      q.texts,
    );
  }
}

function notices(n) {
  const rand = rng(96);
  for (let i = 0; i < n; i++) {
    const H = rand(2620, 3150),
      t = rand(170, 280),
      x = rand(1600, 4100),
      exact = i % 2 === 0;
    const win = `window id=a on w at ${x} width 1000 sill 800 head ${H - (exact ? 0 : 1)}`;
    const src = plan(`level 0 height ${H} { ${shell}
${win} }
level 1 height 3000 slab ${t} { ${shell} }
${cut(x)}`);
    for (const v of ["north", "@A"]) {
      const d = draw("clipping", src, v);
      const ls = v === "north" ? d.edge : d.cut;
      test(
        "head under slab",
        horizontal(ls, H - t).length > 0 && d.rules("head-at-slab-above").some((a) => a.id === "a"),
        ls,
      );
      test(
        exact ? "F7 clipped explicit head" : "head 1 mm below wall",
        d.note(/cut short or left out.*: 1\./),
        d.texts,
      );
    }
    const rise = rand(2580, 3170);
    const stair = plan(`${exact ? "datum level 0" : ""}
level -1 height ${rise} { stair id=s at (${x + 6000},200) size 1000x3000 dir up }
level 0 height 3000 { ${shell} }`);
    const q = draw("basement", stair, "north");
    test(
      "stair extent after ground clip",
      exact ? near(span(q.outline), 6200) && !q.edge.length : span(q.outline) > 7000,
      q.outline,
    );
    test(exact ? "F8 stair under ground" : "stair above ground", q.note(/Stairs are drawn/) !== exact, q.texts);
    const L = rand(5200, 6900),
      end = L + rand(1500, 3400),
      start = exact ? rand(100, 850) : -500;
    const line = plan(`${wall(L, 4000)}
section A (${start},2000)->(${end},2000) look north`);
    const a = draw("mark", line, "@A");
    test("whole cut at shifted marks", near(span(a.cut), L + 200), a.cut);
    test(exact ? "F9 shifted long segment" : "centred long segment", !a.note(/shorter than the building/), a.texts);
  }
}

// Rotate the compass independently of the plan. Sight lines through a
// passage should stop at the first opaque glass, solid door or masonry.
function sight(n) {
  const rand = rng(729);
  for (let i = 0; i < n; i++) {
    const a = rand(2300, 3700),
      hole = rand(1680, 2220),
      shift = rand(-100, 100);
    const w = rand(880, 1340),
      s = rand(650, 920),
      h = rand(1950, 2240);
    const rotation = rand(0, 3);
    const side = ["north", "west", "south", "east"][rotation];
    const front = i % 3 === 0 ? "opening" : i % 3 === 1 ? "door" : "window";
    const src = plan(`north ${rotation * 90}
height 3000
${shell}
${front} id=a on w at ${a} width ${hole} ${front === "window" ? "sill 510" : ""} head 2500
window id=b on w at ${16000 - a - shift} width ${w} sill ${s} head ${h}`);
    const d = draw("sight", src, side);
    const pos = middle(d.outline) + 3000 - a;
    test("compass and foreground", bar(d.edge, pos, 2500, hole), d.edge);
    const details = d.edge.filter(
      ([x, y, u, v]) =>
        Math.max(Math.abs(x - pos), Math.abs(u - pos)) < hole / 2 - 50 &&
        Math.max(y, v) > s - 1 &&
        Math.min(y, v) < h + 1,
    );
    test(
      "view through " + front,
      front === "opening" ? bar(details, pos - shift, h, w) && bar(details, pos - shift, s, w) : !details.length,
      details,
    );
  }
}
function roofCuts(n) {
  const rand = rng(9716);
  for (let i = 0; i < n; i++) {
    const p = rand(18, 51),
      e = rand(2700, 3400),
      x = rand(1300, 4600),
      y = rand(770, 1190),
      len = rand(760, 1050);
    const src = plan(`${shell}
roof overhang 400 wall w ridge x pitch ${p} eaves ${e}
roof_window id=a at (${x},${y}) width 800 length ${len}
${pair(x)}`);
    for (const v of ["@A", "@B"]) {
      const d = draw("skylight section", src, v);
      const m = middle(d.cut) - 2000 + y;
      const h = e + (y + 100) * Math.tan(rad(p));
      const r = (len * Math.cos(rad(p))) / 2,
        dz = (len * Math.sin(rad(p))) / 2;
      test(
        "roof window sloped cut x and x+1",
        d
          .ls("cut-secondary")
          .some(
            ([a, b, c, f]) =>
              near(Math.min(a, c), m - r) &&
              near(Math.max(a, c), m + r) &&
              near(Math.min(b, f), h - dz) &&
              near(Math.max(b, f), h + dz),
          ),
        d.ls("cut-secondary"),
      );
    }
  }
}

function rooms(n) {
  const rand = rng(4234);
  for (let i = 0; i < n; i++) {
    const W = rand(6600, 8200),
      D = rand(4400, 5500),
      a = rand(1100, 2250),
      b = rand(4350, 5500),
      t = 20 * rand(7, 13);
    const width = rand(950, 1610),
      s = rand(580, 1070),
      h = rand(1870, 2240),
      H = rand(2040, 2320),
      dw = rand(830, 1130);
    const src = plan(`height 3000
${wall(W, D, t)}
room id=r at (0,0) size ${W}x${D} label "R"
window id=f on r.top at ${a} from start width ${width} sill ${s} head ${h}
door id=d on r.top at ${b} from start width ${dw} head ${H}
roof overhang 240 wall w eaves 3150
${pair(a)}`);
    const d = draw("trim", src, "north");
    const zero = middle(d.outline) + W / 2;
    // Sill horns project 0.2 times wall thickness at each end. The
    // lining is inside the declared opening, the casing is outside.
    test(
      "room window and sill board",
      bar(d.edge, zero - a, s, width + 0.4 * t) && bar(d.edge, zero - a, h, width),
      d.edge,
    );
    test("room door inside casing", bar(d.edge, zero - b, H, dw), d.edge);
    for (const v of ["@A", "@B"]) {
      const q = draw("trim", src, v);
      const origin = middle(q.cut) - D / 2;
      test("room section x and x+1", bar(q.cut, origin, s, t) && bar(q.cut, origin, h, t), q.cut);
    }
  }
}

square(160);
nonAxial(180);
landing(140);
screens(240);
skylights(240);
hip(120);
sight(180);
roofCuts(120);
rooms(240);
tops(120);
ridges(120);
covers(120);
notices(120);
console.log(
  JSON.stringify(
    { distinctSources: inputs.size, drawings: Object.values(kinds).reduce((s, n) => s + n, 0), kinds, counts, summary },
    null,
    2,
  ),
);
// A nonzero mismatch count is the result of a measurement. Refusals or
// missing data should instead stop the run. Show an input for any mismatch.
if (process.argv.includes("--examples")) console.log(JSON.stringify(examples, null, 2));
