/** Escalator floor openings and direction hints across storeys (RM9.851, RM9.863). */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld } from "../src/index.js";

const code = "W_STAIR_NO_VOID";
const room = 'room id=r at (0,0) size 4000x7000 label "大厅"';
const door = "wall id=w exterior thickness 200 { (0,0) (4000,0) }\n    door on w at 2000 width 1000";
const box = "at (1500,1500) size 1000x4000";
const well = `void ${box}`;
const run = (dir: string) => `escalator id=e ${box} dir ${dir}`;
const pair = (lower: string, upper: string, floor = room) => `plan "Hall" {
  level 1 { ${room} ${door}
    ${lower}
  }
  level 3 { ${floor}
    ${upper}
  }
}`;

function checked(source: string) {
  expect(compile(source).errors).toEqual([]);
  return lint(source);
}

it.each(["up", "down"])("checks the floor over an escalator going %s and pastes the opening", (dir) => {
  for (const x of ["1500", "1450.5"]) {
    const source = pair(run(dir), run("down")).replaceAll("1500,1500", `${x},1500`);
    const warnings = checked(source);
    const holes = warnings.filter((d) => d.code === code);
    expect(holes.map((d) => d.level)).toEqual([3]);
    const [hole] = holes;
    expect(hole?.message).toContain("escalator");
    expect(hole?.span?.start).toBe(source.lastIndexOf("escalator"));
    const hint = hole!.hints![0]!;
    expect(hint).toContain("level 3");
    const edit = hint.split("`").find((s) => s.startsWith("void at "));
    expect(edit).toBe(well.replace("1500,1500", `${x},1500`));
    const fixed = source.replace("level 3 {", `level 3 { ${edit}\n`);
    expect(checked(fixed).map((d) => d.code)).toEqual(dir === "up" ? [] : ["W_NO_ENTRANCE"]);
    expect(lint(source, { skip: [code] })).toEqual(warnings.filter((d) => d.code !== code));
  }
});

const rise = "component rise() { escalator id=e at (0,0) size 1000x4000 dir up }";
const drop = rise.replace("rise", "drop").replace("dir up", "dir down");
const plain = "at (1500,1500)";
const mirror = "at (1500,5500) mirror y";
const turned = "at (2500,5500) rotate 180";

it.each([
  { dirs: "ddd", frames: [plain, plain, mirror], front: 1, target: 3, change: 2, match: 3 },
  { dirs: "ddd", frames: [mirror, mirror, plain], front: 1, target: 3, change: 2, match: 3 },
  { dirs: "uuu", frames: [turned, plain, plain], front: 3, target: 1, change: 2, match: 1 },
  { dirs: "uddd", frames: [plain, plain, plain, mirror], front: 2, target: 3, change: 3, match: 4 },
  { dirs: "uuud", frames: [mirror, plain, plain, plain], front: 3, target: 2, change: 2, match: 1 },
])("pastes the $dirs hint toward level $target with $frames", ({ dirs, frames, front, target, change, match }) => {
  const stops = frames.map(
    (frame, i) =>
      `level ${i + 1} { ${room}
      ${i + 1 === front ? door : ""}
      ${i ? well : ""}
      place ${dirs[i] === "d" ? "drop" : "rise"}() as a ${frame}
    }`,
  );
  const plan = () => `plan "Return" { ${rise}\n  ${drop}\n  ${stops.join("\n  ")}\n}`;
  const before = checked(plan());
  expect(before.map((d) => d.code)).toEqual(["W_NO_ENTRANCE", "W_NO_ENTRANCE"]);
  const hint = before.find((d) => d.level === target)!.hints![0]!;
  const [, at, edit] = /stop on level (\d+) as `(dir (?:up|down))`/.exec(hint)!;
  expect(Number(at)).toBe(change);
  expect(hint).toContain("component");
  expect(hint).toContain("`at`");
  expect(hint).toContain("`rotate`");
  expect(hint).toContain("`mirror`");
  const [, changed, reference] = /Match level (\d+) to level (\d+) in position and orientation/.exec(hint)!;
  expect([changed, reference]).toEqual([at, String(match)]);
  // Use the component with the quoted direction only here. Copy the indicated placement, including its origin.
  const component = [rise, drop].find((s) => s.includes(edit!))!.split(" ")[1];
  const frame = stops[Number(reference) - 1]!.split(" as a ")[1]!.split("\n")[0];
  stops[change - 1] = stops[change - 1]!.replace(/place [^\n]+/, `place ${component} as a ${frame}`);
  expect(checked(plan())).toEqual([]);
  expect(describe(plan()).vertical?.reachable_levels).toEqual(stops.map((_, i) => i + 1));
});

it("reads openings across the run, including pieces, landings and the width boundary", () => {
  const flight = run("up");
  const holes = (opening: string) => checked(pair(flight, `${flight}\n    ${opening}`)).map((w) => w.code);
  expect(holes("void at (1500,2200) size 1000x2800")).toEqual([]);
  expect(holes("void at (1500,2200) size 500x2800\n    void at (2000,2200) size 500x2800")).toEqual([]);
  expect(holes("void polygon (1500,2200) (2000,2200) (2500,2200) (2500,5000) (1500,5000)")).toEqual([]);
  expect(holes("void at (1500,1500) size 999x4000")).toEqual([]);
  expect(holes("void at (1500,1500) size 998x4000")).toEqual([code]);
  expect(holes("void at (1500,5500) size 1000x500")).toEqual([code]);
});

it("needs floor on the storey above and matching runs, never a lone stop or a lift", () => {
  const hits = (src: string) =>
    checked(src)
      .filter((d) => d.code === code)
      .map((d) => d.level);
  const flight = run("up");
  const walls = "wall exterior thickness 100 { (0,0) (4000,0) (4000,7000) (0,7000) close }";
  const court = "wall exterior thickness 100 { (500,500) (3500,500) (3500,6500) (500,6500) close }";
  expect(hits(pair(flight, flight, walls))).toEqual([3]);
  for (const floor of ["", walls.replace(" close", ""), `${walls}\n    ${court}`]) {
    expect(hits(pair(flight, flight, floor))).toEqual([]);
  }
  expect(hits(pair(flight, flight.replace("id=e", "id=b")))).toEqual([]);
  expect(hits(pair(flight, `elevator id=e ${box}`))).toEqual([]);
  expect(hits(`plan "One" { ${room} ${flight} }`)).toEqual([]);
});

it("locates the opening in plan coordinates for each imported instance", () => {
  const lib = `plan "Library" { ${rise} }`;
  const world = makeVirtualWorld({ "run.arch": lib });
  const places = "place rise() as a at (1500,5500) mirror y\n    place rise() as b at (3000,1500)";
  const source = pair(places, `${places}\n    ${well}`).replace("level 1", 'import "run.arch": rise\n  level 1');
  expect(compile(source, { world }).errors).toEqual([]);
  const ds = lint(source, { world });
  expect(ds.map((d) => [d.code, d.level, d.file])).toEqual([[code, 3, "run.arch"]]);
  expect(ds[0]!.span!.start).toBe(lib.indexOf("escalator"));
  const hint = ds[0]!.hints![0]!;
  expect(hint).toContain("`b.e`");
  const opening = hint.split("`").find((s) => s.startsWith("void at "));
  expect(opening).toBe("void at (3000,1500) size 1000x4000");
  const fixed = source.replace(well, `${well}\n    ${opening}`);
  expect(compile(fixed, { world }).errors).toEqual([]);
  expect(lint(fixed, { world })).toEqual([]);
});

it("attributes each covered floor to its own stop or to the run passing through it", () => {
  const note = 'expect W_STAIR_NO_VOID reason "planned opening"';
  const flight = run("up");
  const source = pair(`${note} ${flight}`, `${note} ${flight}`).replace("level 3", `level 2 { ${room} }\n  level 3`);
  expect(
    checked(source)
      .filter((w) => w.code === code)
      .map((w) => [w.level, w.expectation?.span.start]),
  ).toEqual([
    [2, source.indexOf(note)],
    [3, source.lastIndexOf(note)],
  ]);
  const all = pair(flight, flight).replace("level 3", `level 2 { ${room} ${flight} }\n  level 3`);
  const ds = checked(all);
  expect(ds.map((d) => [d.code, d.level])).toEqual([
    [code, 2],
    [code, 3],
  ]);
  let fixed = all;
  for (const d of ds) {
    const opening = d.hints![0]!.split("`").find((s) => s.startsWith("void at "));
    expect(opening).toBe(well);
    fixed = fixed.replace(`level ${d.level} {`, `level ${d.level} { ${opening}\n`);
  }
  expect(checked(fixed)).toEqual([]);
});
