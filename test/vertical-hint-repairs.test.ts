/** Apply the advertised edit, then check the whole drawing for new warnings (RM9.781). */
import { expect, it } from "vitest";
import { compile, lint } from "../src/index.js";
import { rng } from "./helpers/order-shuffle.js";

function repair(source: string, code: string, edit: (hint: string) => string) {
  expect(compile(source).errors).toEqual([]);
  const warnings = lint(source);
  expect(warnings.map((w) => w.code)).toEqual([code]);
  const edited = edit(warnings[0]!.hints![0]!);
  expect(edited).not.toBe(source);
  expect(compile(edited).errors).toEqual([]);
  expect(lint(edited)).toEqual([]);
  return edited;
}

const roll = rng(40);
const cases = [false, true].map((across) => {
  const width = 950 + Math.floor(roll() * 100);
  const run = 4000 + Math.floor(roll() * 500);
  const x = 200 + Math.floor(roll() * 500);
  const y = 500 + Math.floor(roll() * 500);
  const box = `at (${x},${y}) size ${across ? `${run}x${width}` : `${width}x${run}`}`;
  const id = `s${Math.floor(roll() * 1000)}`;
  return { across, width, run, x, y, box, id };
});
const stops = (below: string, above: string, body = "") =>
  `plan "楼层" {
    ${body}
    level -2 { ${below} }
    level 3 { ${above} }
  }`;

it.each(cases)("matches the missing stair or elevator at $box", ({ id, box, across }) => {
  for (const kind of ["stair", "elevator"]) {
    const car = kind === "elevator";
    const run = `${kind} id=${id} ${box}`;
    const drawn = run + (car ? "" : across ? " dir down" : " dir up");
    const source = across ? stops("", drawn) : stops(drawn, "");
    repair(source, "W_STAIR_UNMATCHED", (hint) => {
      expect(hint).toContain(`same id \`${id}\``);
      if (car) {
        expect(hint).toContain("footprint");
        expect(hint).not.toContain("dir");
      } else {
        expect(hint).toContain("`dir up`");
        expect(hint).toContain("`dir down`");
      }
      const dirs = [...hint.matchAll(/`(dir (?:up|down))`/g)];
      const peer = car ? run : `${run} ${dirs[across ? 0 : 1]![1]}`;
      return source.replace("{  }", `{ ${peer} }`);
    });
  }
});

it("matches a lone escalator by id and footprint", () => {
  const run = "escalator id=e at (0,0) size 1000x4200 dir up";
  repair(stops(run, ""), "W_STAIR_UNMATCHED", (hint) => {
    expect(hint).toContain("same id `e` and footprint");
    return stops(run, run);
  });
});

it.each(cases)("matches the shaft kind and orientation at $box", ({ id, box, width, run, x, y, across }) => {
  const code = "W_SHAFT_FOOTPRINT_MISMATCH";
  const lower = `stair id=${id} ${box} dir up`;
  const upper = `elevator id=${id} ${box}`;
  const mixed = stops(lower, upper);
  repair(mixed, code, (hint) => {
    const kind = /`(\w+)` on level -2/.exec(hint)![1];
    expect(kind).toBe("stair");
    expect(hint).not.toContain("size ");
    return mixed.replace(upper, `${kind} id=${id} ${box} dir down`);
  });
  const at = `place run() as a at (${x},${y})`;
  const mirrored = across ? `at (${x + run},${y}) mirror x` : `at (${x},${y + run}) mirror y`;
  for (const rotate of [false, true]) {
    const size = rotate ? `${width}x${width}` : box.split("size ")[1]!;
    const dir = across ? "down" : "up";
    const body = `component run() { escalator id=${id} at (0,0) size ${size} dir ${dir} }`;
    const other = `place run() as a ${rotate ? `at (${x + width},${y}) rotate 90` : mirrored}`;
    const source = stops(at, other, body);
    repair(source, code, (hint) => {
      expect(hint).toContain(rotate ? "axis" : "same `mirror` and `rotate`");
      expect(hint).not.toContain("size ");
      return source.replace(other, at);
    });
  }
});

it.each(cases)("moves every offending opening clear of the landing at $box", ({ across, width, run, id, x }) => {
  const rect = (offset: number, length: number, side = 0) =>
    across ? `at (${offset},${side}) size ${length}x${width}` : `at (${side},${offset}) size ${width}x${length}`;
  const head = 2 * width;
  const stair = `stair id=${id} ${rect(head, run)} dir down`;
  const cuts = [0, 300, 600].map((gap, i) => {
    const offset = head - gap - 100;
    return { name: `v${x + i}`, from: rect(offset, 100), to: rect(offset, 100, width) };
  });
  for (const count of [2, 3]) {
    const holes = cuts.slice(0, count).reverse();
    const lines = holes.map((h) => `void id=${h.name} ${h.from}`);
    const source = `plan "Landing" {\n${stair}\n${lines.join("\n")}\n}`;
    repair(source, "W_STAIR_HEAD_VOID", (hint) => {
      if (count === 3) expect(hint).toContain("every void on that landing");
      else for (const h of holes) expect(hint).toContain(`\`${h.name}\``);
      return holes.reduce((s, h) => s.replace(h.from, h.to), source);
    });
  }
});

it.each([false, true])("writes risers only on the stops of this climb (continues = %s)", (continues) => {
  const stair = (dir: string, count = "") => `stair id=s dir ${dir} width 1000 {
    flight at (0,0) size 1000x1400${count}
    landing at (0,-1000) size 1000x1000
    flight at (1000,-1000) size 1400x1000
  }`;
  const plan = (low: string, high: string) => `plan "Climb" {
    ${continues ? "" : `level -5 height 2400 { ${stair("up")} }`}
    level -2 height 2700 { ${stair("up", low)} }
    level 3 height 2400 { ${stair(continues ? "up" : "down", high)} }
    ${continues ? `level 6 { ${stair("down")} }` : ""}
  }`;
  const source = plan(" risers 6", "");
  const edited = repair(source, "W_STAIR_RISER_TOO_HIGH", (hint) => {
    if (continues) {
      expect(hint).toContain("only on level -2");
      const [, from, to] = /from `(flight [^`]+)` to `(flight [^`]+)`/.exec(hint)!;
      return source.replace(from!, to!);
    }
    const [, count, low, high] = /write `(risers \d+)` on levels (-?\d+) and (-?\d+) only/.exec(hint)!;
    expect([low, high]).toEqual(["-2", "3"]);
    return plan(` ${count}`, ` ${count}`);
  });
  expect(edited).toBe(plan(" risers 7", continues ? "" : " risers 7"));
});
