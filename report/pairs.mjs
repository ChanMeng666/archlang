import assert from "node:assert/strict";
import { format } from "../dist/index.js";
import { inspect, project } from "./common.mjs";

let state = 24;
function draw(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const spellings = [0, 90, 180, 270].flatMap((turn) => ["", "x", "y"].map((mirror) => ({ turn, mirror })));
const frame = (options) => ({ ...options, x: 50 * (draw(401) - 200), y: 50 * (draw(401) - 200) });
function place(call, name, f) {
  return (
    "place " +
    call +
    " as " +
    name +
    " at (" +
    f.x +
    "," +
    f.y +
    ") rotate " +
    f.turn +
    (f.mirror ? " mirror " + f.mirror : "")
  );
}

// Independent corner arithmetic in screen coordinates. Apply the inner frame first.
function bounds(w, h, frames) {
  const points = [100, 100 + w].flatMap((x) => [200, 200 + h].map((y) => [x, y]));
  for (const f of frames) {
    for (const point of points) {
      let [x, y] = point;
      if (f.mirror === "x") x = -x;
      if (f.mirror === "y") y = -y;
      for (let turn = 0; turn < f.turn; turn += 90) [x, y] = [-y, x];
      point[0] = x + f.x;
      point[1] = y + f.y;
    }
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function* pairs() {
  for (const outer of spellings) {
    for (const mode of ["named", "alias", "star", "whole", "warning", ...spellings]) {
      const w = 4000 + 50 * draw(20),
        h = 5000 + 50 * draw(20);
      const end = frame(outer);
      const args = "(" + w + "," + h + ")";
      const body = [
        "room id=r at (100,200) size w x h",
        "walls from rooms exterior 200 partition 100",
        ...(mode === "warning" ? [] : ["door id=d on r.top at center width 900"]),
        "furniture id=b bed in r anchor bottom-left inset 150",
      ].join("\n");
      const def = "component cell(w,h) {\n" + body + "\n}";
      const emit = (local, remote, files, call, frames, id = "u.r") => {
        const tail = "\n" + place(call, "u", end);
        return {
          mode,
          one: project(local + tail),
          many: project(remote + tail, files),
          expected: bounds(w, h, frames),
          id,
        };
      };
      if (typeof mode === "object") {
        const inner = frame(mode);
        const wrap = "component group(w,h) {\n" + place("cell(w,h)", "v", inner) + "\n}";
        yield emit(
          def + "\n" + wrap,
          'import "lib/b.arch": *',
          {
            "lib/a.arch": def,
            "lib/b.arch": 'import "./a.arch": cell\n' + wrap,
          },
          "group" + args,
          [inner, end],
          "u.v.r",
        );
      } else if (mode === "whole") {
        const literal = body.replace("size w x h", "size " + w + "x" + h);
        yield emit(
          "component cell() {\n" + literal + "\n}",
          'import "a.arch" as cell',
          { "a.arch": literal },
          "cell()",
          [end],
        );
      } else {
        const spec = { alias: "part as cell", star: "*" }[mode] ?? "cell";
        const lib = mode === "alias" ? def.replace("cell", "part") : def;
        yield emit(def, 'import "a.arch": ' + spec, { "a.arch": lib }, "cell" + args, [end]);
      }
    }
  }
}

// Retain the actual statement, plus all message text and payload. Check the foreign
// tag and slice before treating different locations as equivalent.
function warnings(ds, files, name) {
  return ds.map(({ file, span, ...rest }) => {
    if (!span) return rest;
    assert.equal(file ?? "main.arch", name);
    const text = files[name].slice(span.start, span.end);
    assert.match(text, /^room id=r /);
    return { ...rest, text: text.replace("(100, 200)", "(100,200)") };
  });
}

let count = 0,
  rawLintDiffs = 0,
  bad = 0;
for (const { mode, one, many, expected, id } of pairs()) {
  count++;
  try {
    const a = inspect(one),
      b = inspect(many);
    for (const x of [a, b]) {
      assert.deepEqual(x.c.errors, []);
      assert.ok(x.c.svg.length > 0);
      assert.equal(x.desc.rooms.length, 1);
      assert.equal(x.desc.rooms[0].id, id);
      assert.deepEqual(x.desc.rooms[0].bbox, expected);
    }
    assert.equal(a.c.svg, b.c.svg);
    assert.equal(JSON.stringify(a.desc), JSON.stringify(b.desc));
    if (JSON.stringify(a.lint) !== JSON.stringify(b.lint)) rawLintDiffs++;
    if (mode === "warning") {
      assert.ok(a.lint.some((d) => d.code === "W_ROOM_DISCONNECTED"));
      assert.deepEqual(warnings(a.lint, one, "main.arch"), warnings(b.lint, many, "a.arch"));
    } else {
      assert.equal(JSON.stringify(a.lint), JSON.stringify(b.lint));
    }
    const formatted = Object.fromEntries(Object.entries(many).map(([path, text]) => [path, format(text)]));
    for (const text of Object.values(formatted)) assert.equal(format(text), text);
    const f = inspect(formatted);
    assert.equal(f.c.svg, a.c.svg);
    assert.deepEqual(f.desc, a.desc);
    if (mode === "warning") assert.deepEqual(warnings(a.lint, one, "main.arch"), warnings(f.lint, formatted, "a.arch"));
    else assert.deepEqual(f.lint, a.lint);
  } catch (e) {
    if (bad++ < 3) console.log({ count, one, many, expected }, e.message.slice(0, 600));
  }
}
console.log("pairs seed=24", { count, rawLintDiffs, bad });
if (bad) process.exitCode = 1;
