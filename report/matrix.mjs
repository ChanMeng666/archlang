import assert from "node:assert/strict";
import { compile } from "../dist/index.js";

function frame(x, y, quarter, mirror) {
  if (mirror === "x") x = -x;
  if (mirror === "y") y = -y;
  for (let i = 0; i < quarter; i++) [x, y] = [-y, x];
  return [x, y];
}

function nodes(s) {
  const result = compile(s);
  assert.deepEqual(result.errors, []);
  return result.scene.nodes;
}

export function matrix(check, seed) {
  let state = seed;
  function pick(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }

  // The authored climb runs north, then east in the turns. Descending
  // finishes south. A landscape straight run goes west on ascent.
  for (let q = 0; q < 4; q++) {
    for (const mirror of ["", "x", "y"]) {
      const transform = `rotate ${q * 90}${mirror ? " mirror " + mirror : ""}`;
      const place = (body) => `plan "Frame" {
  height 2800
  component part() { ${body} }
  place part() as a at (0,0) ${transform}
}`;
      for (const dir of ["up", "down"]) {
        const up = dir === "up";
        const start = `stair id=s dir ${dir} width 1000 {
    flight at (0,0) size 1000x1400 risers 6
    landing at (0,-1000) size 1000x1000`;
        const last = "flight at (1000,-1000) size 1400x1000 risers 6 }";
        const rows = [
          ...["stair", "escalator"].flatMap((kind) =>
            ["1000x4200", "4200x1000", "1000x1000"].map((size) => [
              `${kind} id=s at (0,0) size ${size} dir ${dir}`,
              size.startsWith("4200") ? [up ? -1 : 1, 0] : [0, up ? -1 : 1],
            ]),
          ),
          [`${start} ${last}`, up ? [1, 0] : [0, 1], 12],
          [`${start} winders 3 ${last}`, up ? [1, 0] : [0, 1], 14],
          [`${start} winders 4 turn right }`, up ? [1, 0] : [0, 1], 10],
        ];
        for (const [body, vector, count] of rows) {
          const s = place(body);
          check("arrows", `${transform} ${dir} ${body.slice(0, 28)}`, s, (d) => {
            const parts = nodes(s)
              .filter((n) => n.layerName === "A-FLOR-STRS")
              .map((n) => n.prim);
            const [a, b, label] = parts.slice(-3);
            assert.equal(label.value, up ? "UP" : "DN", s);
            assert.equal(a.t, "line");
            assert.equal(b.t, "line");
            assert.deepEqual(a.a, b.a);
            // Both barbs start at the tip. Their midpoint lies behind it.
            const dx = a.a.x - (a.b.x + b.b.x) / 2;
            const dy = a.a.y - (a.b.y + b.b.y) / 2;
            const [x, y] = frame(...vector, q, mirror);
            assert(dx * x + dy * y > 0 && Math.abs(dx * y - dy * x) < 1e-7, s);
            if (!count) return;
            const t = d.stairs[0];
            assert.equal(d.verticals[0].turn, mirror ? "left" : "right");
            assert.equal(t.risers, count);
            assert.equal(t.landings[0].after_riser, 6);
            if (up) assert.equal(t.landings[0].level_mm, Math.round((2800000 * 6) / count) / 1000);
            else assert.equal(t.landings[0].level_omitted, "dir-down");
          });
        }
      }

      for (const [lift, rise] of [
        ["standard", 0],
        ["high 500", 500],
        ["vertical", 2400],
      ]) {
        const s = place(`wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
    room id=r at (0,0) size 6000x7000
    door garage id=d at (3000,0) width 2800 wall w lift ${lift} head 2400`);
        check("garage", `${transform} ${lift}`, s, (d) => {
          const l = d.doors[0].lift;
          assert.deepEqual(
            [l.rises_mm, l.overhead_depth_mm, l.clear_depth_mm, l.headroom_mm],
            [rise, 2400 - rise, 6800, 400],
          );
          const panels = nodes(s).filter((n) => n.layer === "doors" && n.prim.t === "polygon" && n.paint.dash);
          if (rise === 2400) return assert.equal(panels.length, 0);
          const key = ([x, y]) => `${x},${y}`;
          const wanted = [1600, 4400].flatMap((x) => [100, 2500 - rise].map((y) => key(frame(x, y, q, mirror))));
          assert.deepEqual(panels[0].prim.pts.map(({ x, y }) => key([x, y])).sort(), wanted.sort());
        });
      }
    }
  }
  // Storey numbers are labels. Only intermediate declarations add height.
  const mm = (n) => Math.round(n * 1000) / 1000;
  for (let i = 0; i < 48; i++) {
    const low = -1 - pick(8);
    const high = 3 + pick(9);
    const h = 2300 + pick(1101);
    const skipped = i % 3;
    const middle = Array.from({ length: skipped }, (_, j) => [j + 1, 2400 + pick(901)]);
    const rise = h + middle.reduce((total, [, height]) => total + height, 0);
    const length = 1300 + pick(4101);
    const run = `stair id=s at (0,1200) size 1000x${length} dir`;
    const first = `level ${low} height ${h} { ${run} up }`;
    const last = `level ${high} { ${run} down }`;
    const floors = [first, ...middle.map(([n, m]) => `level ${n} height ${m} { }`), last];
    const s = `plan "Rise" { datum level ${high} ${(i % 2 ? floors.reverse() : floors).join("\n")} }`;
    check("rise", `rise ${i}`, s, (d, ws) => {
      assert.deepEqual(
        d.levels.map((l) => l.level),
        [low, ...middle.map(([n]) => n), high],
      );
      assert.deepEqual(d.vertical.connections[0].levels, [low, high]);
      assert.equal(d.levels[0].heights.elevation, -rise);
      const treads = Math.max(2, Math.floor((length + 140) / 280));
      const t = d.stairs[0];
      assert.deepEqual([t.treads, t.risers, t.riser_mm], [treads, treads + 1, mm(rise / (treads + 1))]);
      const short = length < (Math.ceil(rise / 220) - 1) * 220;
      assert.equal(
        ws.some((w) => w.code === "W_STAIR_TOO_STEEP"),
        short,
      );
      assert.equal(
        ws.some((w) => w.code === "W_STAIR_RISER_TOO_HIGH"),
        !short && rise > 220 * (treads + 1),
      );
    });
  }

  for (const y of [800, 899, 900, 1000, 1099, 1100, 1101, 1500]) {
    for (const lined of [false, true]) {
      const s = `plan "Roof" {
  height 3500
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
  stair id=s at (1500,${y}) size 1000x4200 dir down
  roof overhang 200 ridge x pitch 45 eaves 1000${lined ? " ceiling 1000" : ""}
}`;
      check("roof", `roof y=${y} lined=${lined}`, s, (d, ws) => {
        // 45° rise from y=100 at the lining, y=-100 on the outside.
        const head = 1000 + y + (lined ? -100 : 100);
        const r = d.stairs[0].under_roof;
        assert.equal(lined ? r.head_mm : r.head_at_most_mm, head);
        assert.equal(
          ws.some((w) => w.code === "W_STAIR_HEADROOM_LOW"),
          head < 2000,
        );
      });
    }
  }

  for (const kind of ["stair", "escalator", "elevator"]) {
    for (const x of [0, 1, 500, 501]) {
      const draw = (at, dir) => `${kind} id=s at (${at},0) size 1000x4000${kind === "elevator" ? "" : " dir " + dir}`;
      const s = `plan "Offset" { level -3 { ${draw(0, "up")} } level 8 { ${draw(x, "down")} } }`;
      check("offset", `${kind} x=${x}`, s, (d, ws) => {
        const mismatch = kind === "elevator" ? x > 0 : x > 500;
        assert.equal(
          ws.some((w) => w.code === "W_SHAFT_FOOTPRINT_MISMATCH"),
          mismatch,
        );
        assert.deepEqual(d.vertical.connections[0].levels, [-3, 8]);
      });
    }
  }
}
