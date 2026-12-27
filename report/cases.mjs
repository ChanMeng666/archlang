// Independent counts and geometry. No compiler imports, including for constants.
const M = 2 ** 25;
const range = "E_OUT_OF_RANGE";
const draw = "E_DRAWING_LIMIT";
const column = "column at (0,0) size 100x100";
const room = 'room at (0,0) size 4000x3000 label ""';
const plan = (body, name = "P") => `plan "${name}" {\n${body}\n}`;
const floor = (i, body) => `level ${i} {\n${body}\n}`;
const wall = (y, t = 200) => `wall id=w interior thickness ${t} { (0,${y}) (3000,${y}) }`;
const windowAt = (y, width = 1000, t = 200) => `${wall(y, t)}\nwindow id=v on w at 1500 width ${width}`;
const sheets = { A0: 1189, A1: 841, A2: 594, A3: 420, A4: 297 };
const sheet = (paper, ratio) => `paper ${paper}\nscale ${ratio}\n${column}`;
const boards = (size, joint = 0) => `room at (0,0) size 4000x3000 floor boards ${size} joint ${joint}`;
const row = (id, body, error = null, props = {}) => ({
  id,
  source: plan(body),
  error,
  ...props,
});

export function* examples() {
  yield row("window", windowAt(M - 200));
  yield row("window-origin", windowAt(0));
  yield row("window-narrow", windowAt(M - 200, 40));
  yield row("host", wall(M + 1) + "\nopening id=o on w at 1500 width 1000", range);
  yield row("host-window", windowAt(M + 1), range);
  yield row("host-fixed", wall(0) + "\nopening id=o on w at 1500 width 1000");
  yield row("fraction", sheet("A4", "1:112977.5"));
  yield row("decimal", sheet("A4", "0.09:10167.93"));
  yield row("decimal-a0", sheet("A0", "0.09:2539.8"));
  yield row("physical", sheet("A4", "1" + "0".repeat(308) + ":1"), "E_NON_FINITE", { physical: true });
  yield row("physical-fixed", "paper A4\n" + column);
  yield row("denominator", sheet("A4", "100000:1"), null, { denom: 0.00001 });
  for (const status of ["demolish", "existing"]) {
    for (const scale of [1, 1000000]) {
      yield row(
        `hatch-${status}-${scale}`,
        `wall id=w interior thickness 200 material brick scale ${scale} status ${status} { (0,0) (3000,0) }`,
        status === "existing" && scale > 1 ? range : null,
        { patterns: status === "existing" ? 1 : 0 },
      );
    }
  }
  for (const [char, n] of [
    ["𠀀", 28],
    ["𠀀", 29],
    ["字", 29],
    ["字", 57],
    ["字", 58],
  ]) {
    const lines = 199 + Math.ceil(n / 57);
    yield row(
      `unicode-${char.codePointAt(0)}-${n}`,
      `notes "${"\\n".repeat(199)}${char.repeat(n)}"\n${room}`,
      lines > 200 ? draw : null,
      { lines },
    );
  }
  yield row("fraction-low", sheet("A4", "1:112977"));
  yield row("fraction-high", sheet("A4", "1:112978"), range);
  yield row("sheet-overflow", sheet("A4", "1:1" + "0".repeat(306)), range, { rejectText: "sheet at 0 mm" });
  yield row("precision", "room at (-33554432.0001,0) size 1000x1000", range, { quote: "-33554432.0001" });
  yield row("precision-edge", "room at (-33554432,0) size 1000x1000");
  yield row("precision-north", "north 33554432.0001\n" + column, range, { quote: "33554432.0001" });
  yield row("precision-grid", "grid 33554432.0001\n" + column, range, { quote: "33554432.0001" });
  yield row(
    "precision-angle",
    "wall interior thickness 200 material brick angle 33554432.0001 { (0,0) (3000,0) }",
    range,
    { quote: "33554432.0001" },
  );
  for (const [kind, size, joint] of [
    ["width", "33554433x7000", 1],
    ["length", "240x33554433", 1],
    ["joint", "240x7000", 33554433],
  ]) {
    yield row("boards-" + kind, boards(size, joint), "E_FLOOR_BOARDS", { quote: "33554432" });
  }
  yield row("boards-longer", boards("240x33554434", 1), "E_FLOOR_BOARDS", { quote: "33554432" });
  yield row("boards-edge", boards("240x33554432", 1));
  yield row(
    "boards-local",
    `component b() { room at (0,0) size 2000x3000 floor boards 100x1000 origin (33554433,0) }\nplace b() as u at (-1,0)`,
  );
  yield row("boards-final", "room at (-1,0) size 2000x3000 floor boards 100x1000 origin (33554432,0)");
  yield row("length", 'room at (-1,0) size 33554433x1000 label ""', range);
  yield row("length-edge", 'room at (0,0) size 33554432x1000 label ""');
}

// Rotate the four integer corners using quarter turns, then translate the chosen
// extreme to M + delta or its negative. The near copy is always in range.
function framed(i, pick) {
  const w = 1000 + pick(5000),
    h = 1000 + pick(5000);
  const turns = i % 4,
    flip = ["", "x", "y"][Math.floor(i / 4) % 3];
  const axis = pick(2),
    sign = pick(2) ? 1 : -1,
    delta = [-1, 0, 1][pick(3)];
  const label = pick(2) ? "卧室" : "",
    multi = pick(2);
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => {
    if (flip === "x") x = -x;
    if (flip === "y") y = -y;
    for (let j = 0; j < turns; j++) [x, y] = [-y, x];
    return [x, y];
  });
  const tx = [pick(1001), pick(1001)];
  tx[axis] = sign * (M + delta - Math.max(...corners.map((p) => sign * p[axis])));
  const min = (a) => tx[a] + Math.min(...corners.map((p) => p[a]));
  const shape = `component wing() { room id=r at (0,0) size ${w}x${h} label "${label}" }`;
  const near = "place wing() as near at (0,0) mirror x";
  const far = `place wing() as far at (${tx}) rotate ${90 * turns}${flip ? " mirror " + flip : ""}`;
  const body = multi ? [floor(0, near), floor(1, far)] : [near, far];
  return {
    id: "frame-" + i,
    source: plan([shape, ...body].join("\n"), "住宅"),
    error: delta > 0 ? range : null,
    multi,
    boxes: [
      [-w, 0, w, h],
      [min(0), min(1), turns % 2 ? h : w, turns % 2 ? w : h],
    ],
  };
}

export function* randomCases() {
  let seed = 120726;
  function pick(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  }
  for (let i = 0; i < 2048; i++) yield framed(i, pick);
  for (let i = 0; i < 120; i++) {
    const t = 100 + pick(20) * 10,
      width = 400 + 2 * pick(650);
    // Even an exterior sill reaches only 0.7 t normally, plus ample pen clearance.
    const gap = Math.ceil(t * 0.7) + 20 + pick(900);
    yield row("window-random-" + i, windowAt((pick(2) ? 1 : -1) * (M - gap), width, t));
  }
  for (let i = 0; i < 180; i++) {
    const d = (i % 3) - 1,
      x = (pick(2) ? 1 : -1) * (M + d);
    const w = 1000 + pick(9000),
      h = 1000 + pick(9000);
    const box = `room id=r at (0,0) size ${w}x${h}`;
    const body = [
      `axes { x at 0, ${x} y at 0, ${h} }\n${floor(0, box)}\n${floor(1, box)}`,
      `site { street south boundary (0,0) (${x},0) (${x},${h}) (0,${h}) }\n${box}`,
      `${box} label "书房" at (${x},0)`,
      `north ${Math.abs(x)}\n${box}`,
      `wall interior thickness 150 material brick angle ${x} { (0,0) (${w},0) }`,
      `grid ${Math.abs(x)}\ncolumn at (0,0) size ${M}x${M}`,
    ][Math.floor(i / 3) % 6];
    yield row("setting-" + i, body, d > 0 ? range : null, { source: plan(body, "平面" + i) });
  }
  for (const [paper, side] of Object.entries(sheets)) {
    const max = Math.floor(M / side);
    for (const b of [2 * max - 1, 2 * max, 2 * max + 1, 2 * max + 2]) {
      yield row("paper-" + paper + "-" + b, sheet(paper, "2:" + b), side * b > 2 * M ? range : null);
    }
  }
  for (let i = 0; i < 48; i++) {
    const char = i % 2 ? "字" : "a";
    const len = 57 * 200 + ((i % 3) - 1) * pick(58);
    const lines = Math.ceil(len / 57);
    yield row("notes-" + i, "", lines > 200 ? draw : null, {
      source: plan(`notes "${char.repeat(len)}"\n${room}`, "图纸" + i),
      lines,
    });
  }
  for (const run of ["escalator", "stair"]) {
    for (const n of [308000, 308139, 308140, 308141]) {
      yield row(
        "run-" + run + "-" + n,
        `${run} at (0,0) size ${n}x1200 dir up`,
        n >= 1100 * 280 + 140 ? "E_RUN_TOO_LONG" : null,
      );
    }
  }
}

// A for costs 1 statement + 9 built-ins + 3 expression nodes. Per iteration,
// one range item, one loop, a let, ten copied bindings and a string node,
// plus its literal characters. The final let costs 11 plus its characters.
function loop(steps, n) {
  const count = Math.floor((steps - 24) / n);
  const tail = steps - 24 - n * count;
  return `for i in 0..${n} { let x = "${"a".repeat(count - 14)}" }\nlet z = "${"b".repeat(tail)}"`;
}

export function* budgets() {
  for (const d of [-1, 0, 1]) {
    const total = 5000000 + d;
    const code = d > 0 ? "E_STEP_LIMIT" : null;
    yield row("step-" + total, loop(total, 1000), code);
    yield row("shared-" + total, floor(0, loop(2500000, 500)) + "\n" + floor(1, loop(total - 2500000, 500)), code);
    // With paper each storey is evaluated twice, for geometry and the shared sheet.
    yield row(
      "paperstep-" + (5000000 + 2 * d),
      "paper A4\n" + floor(0, loop(1250000, 250)) + "\n" + floor(1, loop(1250000 + d, 250)),
      code,
    );
    // 135 runs at 1100 treads. Each run costs 2*treads + 3 marks
    // and four corners. An unnamed room costs 3 marks and four corners.
    const target = 300000 + d;
    const first = 67,
      second = 68;
    const body = (n) => `${room}\nfor i in 0..${n} { escalator at (0,10000+i*2000) size 308000x1200 dir up }`;
    const extra = d === 0 ? 0 : 5; // a column has one mark and four corners
    const treads = (target - 135 * 2207 - 2 * 7 - extra - 7) / 2;
    const tail =
      `escalator at (0,160000) size ${treads * 280}x1200 dir up` + (extra ? "\ncolumn at (5000,0) size 100x100" : "");
    const levels = floor(0, body(first)) + "\n" + floor(1, body(second) + "\n" + tail);
    yield row("draw-" + target, levels, d > 0 ? draw : null, { target, level: 1 });
    if (d === 1) {
      // Same marks and corners on one sheet. Put both rooms before the runs.
      const joined =
        body(135).replace("for i", "room at (8000,0) size 4000x3000\nfor i") + "\n" + tail.replace("160000", "300000");
      yield row("single-300001", joined, draw, { target });
    }
  }
}
