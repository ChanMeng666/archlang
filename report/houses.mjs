// Dimensions in mm. Only the source string goes into the renderer.
export const seed = 220731;
export const dirs = ["north", "east", "south", "west"];
export function* houses(count) {
  let state = seed;
  function pick(a) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return a[Math.floor((state * a.length) / 2 ** 32)];
  }
  for (let i = 0; i < count; i++) {
    const W = pick([6800, 7000, 7450, 7800]),
      D = pick([5200, 5500, 5800, 6400]);
    const levels = Array.from({ length: 1 + (i % 3) }, (_, k) => ({
      H: pick([2800, 2900, 3000, 3150]),
      openings: dirs.flatMap((_, side) => {
        const length = side % 2 ? D : W;
        const door = pick([0, 1]);
        return [0, 1].map((j) => ({
          side,
          type: j === door ? "door" : "window",
          id: "p" + k + side + j,
          c: (j ? length - 1450 : 1350) + pick([-200, 0, 150]),
          w: pick(j === door ? [800, 900, 1000] : [1000, 1200, 1400]),
          sill: j === door ? 0 : pick([650, 850, 950]),
          head: pick([2000, 2100, 2250]),
        }));
      }),
    }));
    const axis = pick(["x", "y"]),
      pitch = pick([20, 25, 30, 35, 40, 45]);
    const shape = i % 4 < 2 ? "ridge " + axis : "rise " + pick(["up", "down", "left", "right"]);
    const fence = pick(["panel", "post"]);
    const x = pick([1950, 2500, 3100]);
    const eaves = pick([3000, 3100, 3250]);
    const raw = { W, D, levels, shape, pitch, eaves, x, fence };
    for (const mirror of ["", "x", "y"]) yield plan(i, raw, mirror);
  }
}

function plan(i, raw, mirror) {
  const { W, D, shape, pitch, eaves, x, fence } = raw;
  const X = (u) => (mirror === "x" ? W - u : u),
    Y = (v) => (mirror === "y" ? D - v : v);
  const parts = [],
    instances = [],
    levels = [];
  let z = 0;
  for (const [k, { H, openings }] of raw.levels.entries()) {
    const lines = [
      "wall exterior thickness 200 { (0,0) (" + W + ",0) (" + W + "," + D + ") (0," + D + ") close }",
      "room at (0,0) size " + W + "x" + D,
    ];
    const transformed = [];
    for (const o of openings) {
      const { side, c, w, type, id, sill, head } = o;
      const a = [c, W, c, 0][side],
        b = [0, c, D, c][side];
      lines.push(
        type +
          " id=" +
          id +
          " at (" +
          a +
          "," +
          b +
          ") width " +
          w +
          (type === "window" ? " sill " + sill : "") +
          " head " +
          head,
      );
      const flip = side % 2 ? mirror === "x" : mirror === "y";
      transformed.push({ ...o, c: side % 2 ? Y(c) : X(c), side: flip ? (side + 2) % 4 : side });
    }
    if (k < 2) {
      lines.push("stair id=flightA at (" + x + ",600) size 1000x3920 dir " + (k ? "down" : "up") + " width 1000");
      if (k) lines.push("void at (" + x + ",600) size 1000x3920");
    }
    if (!k) lines.push("fence " + fence + " { (550,-2000) (" + (W - 1950) + ",-2000) }");
    lines.push("outdoor deck at (250,-1600) size " + (W - 500) + "x1500");
    parts.push("component Floor" + k + "() {\n    " + lines.join("\n    ") + "\n  }");
    let roof = "";
    if (k === raw.levels.length - 1) {
      const changes =
        mirror === "x" ? { left: "right", right: "left" } : mirror === "y" ? { up: "down", down: "up" } : {};
      const [kind, d] = shape.split(" ");
      roof = "roof overhang 300 " + kind + " " + (changes[d] || d) + " pitch " + pitch + " eaves " + eaves;
    }
    instances.push(
      "level " +
        k +
        " height " +
        H +
        " slab 200 {\n    place Floor" +
        k +
        "() as part at (" +
        X(0) +
        "," +
        Y(0) +
        ")" +
        (mirror ? " mirror " + mirror : "") +
        (roof ? "\n    " + roof : "") +
        "\n  }",
    );
    levels.push({ z, H, openings: transformed });
    z += H;
  }
  const views = [],
    marks = [];
  for (const [j, side] of dirs.entries()) {
    // The sign of increasing depth along the line of sight. u is screen right.
    const sign = [1, -1, -1, 1][j],
      normal = j % 2 ? 0 : 1;
    const span = normal ? W : D,
      size = normal ? D : W;
    const near = sign === 1 ? 0 : size;
    const door = levels[0].openings.find((o) => o.side === (j + 1) % 4 && o.type === "door");
    const add = (key, at) => {
      const name = key + j;
      if (at !== undefined) {
        const pt = (u) => (normal ? "(" + u + "," + at + ")" : "(" + at + "," + u + ")");
        marks.push("section " + name + " " + pt(-2500) + "->" + pt(span + 2500) + " look " + dirs[(j + 2) % 4]);
      }
      views.push({
        name,
        j,
        normal,
        sign,
        span,
        size,
        at,
        ask: at === undefined ? { kind: "elevation", side } : { kind: "section", at: name },
      });
    };
    add("Elevation");
    add("Middle", size / 2);
    add("Near", near - sign * 100);
    add("Far", near + sign * 100);
    add("Core", near);
    add("Exit", size - near + sign * 100);
    add("Jamb", door.c - (sign * door.w) / 2);
    add("Other", door.c + (sign * door.w) / 2);
  }
  const src =
    'plan "House" {\n  axes { x at 0,' +
    W +
    " y at 0," +
    D +
    " }\n  " +
    [...parts, ...instances, ...marks].join("\n  ") +
    "\n}\n";
  return { ...raw, levels, src, views, X, Y, mirror, id: String(i) + (mirror || "n") };
}
