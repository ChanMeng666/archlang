/** Escalator floor openings and direction hints across storeys (RM9.851, RM9.863). */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld } from "../src/index.js";
import { lintWork } from "../src/lint.js";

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
const offset = (s: string) => s.replace("1500,", "1900,");

it.each([
  { dirs: "ddd", frames: [plain, offset(plain), offset(plain)], front: 1, target: 3, change: 2, match: 3 },
  { dirs: "ddd", frames: [plain, offset(plain), offset(mirror)], front: 1, target: 3, change: 2, match: 3 },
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
      ${i ? (frame.startsWith("at (1900,") ? offset(well) : well) : ""}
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

const holesOn = (src: string) =>
  checked(src)
    .filter((d) => d.code === code)
    .map((d) => d.level);

it("credits the open side of a gallery ending over the upper landing", () => {
  const gallery = "room at (0,0) size 4000x2500";
  const plan = (floor: string) => pair(run("up"), run("up"), floor);
  expect(holesOn(plan(gallery))).toEqual([]);
  expect(holesOn(plan(`${gallery}\n    room at (0,3000) size 4000x4000`))).toEqual([]);
  expect(holesOn(plan(`${gallery}\n    room at (0,2500) size 4000x4500`))).toEqual([3]);
});

const through = (middle: string, first = 3000, second = 3000) =>
  pair(run("up"), `${run("up")}\n    ${well}`)
    .replace("level 1 {", first ? `level 1 height ${first} {` : "level 1 {")
    .replace("level 3 {", `level 2${second ? ` height ${second}` : ""} { ${middle} }\n  level 3 {`);

it.each([
  ["room at (0,0) size 4000x3000", []],
  ["room at (0,3000) size 4000x4000", [2]],
] as const)("checks the incline at the elevation of the mezzanine %s", (middle, expected) => {
  const source = through(middle);
  expect(holesOn(source)).toEqual(expected);
  expect(holesOn(through(middle, 4500, 1500))).toEqual(expected.length ? [] : [2]);
});

it("combines a missing floor with a void, including a sloping room edge and a courtyard", () => {
  const read = (floor: string, width: number) =>
    holesOn(
      pair(
        run("up"),
        `${run("up")}
    void at (1500,1500) size ${width}x4000`,
        floor,
      ),
    );
  const diagonal = "room polygon (0,0) (4000,0) (4000,3500) (0,7500)";
  const court = `wall exterior thickness 100 { (0,0) (4000,0) (4000,7000) (0,7000) close }
    wall exterior thickness 100 { (2000,3000) (3000,3000) (3000,4000) (2000,4000) close }`;
  // Both leave only x = 1500..2000 covered along the entire run.
  for (const floor of [diagonal, court]) {
    expect(read(floor, 499)).toEqual([]);
    expect(read(floor, 498)).toEqual([3]);
  }
});

it("locates the crossing from the low end after a mirror or quarter turn and pastes its opening", () => {
  for (const dir of ["up", "down"]) {
    for (const [frame, floor, hole] of [
      [mirror, "room at (0,4000) size 4000x2000", well],
      ["at (5500,1500) rotate 90", "room at (4000,0) size 2000x4000", "void at (1500,1500) size 4000x1000"],
    ] as const) {
      const entry =
        frame === mirror
          ? door.replace("(0,0) (4000,0)", "(0,6000) (4000,6000)").replace("at 2000", "at 3200")
          : door.replace("(0,0) (4000,0)", "(6000,0) (6000,4000)").replace("at 2000", "at 3200");
      const plan = (first: number, second: number) =>
        through(`${floor}\n    ${entry}`, first, second)
          .replace("level 3 {", `level 3 { ${door}\n    `)
          .replace("level 1", `${rise.replace("dir up", `dir ${dir}`)}\n  level 1`)
          .replaceAll(run("up"), `place rise() as a ${frame}`)
          .replace(well, hole);
      expect(holesOn(plan(2500, 7500))).toEqual([]);
      const crossed = plan(7500, 2500);
      const warnings = checked(crossed);
      expect(warnings.map((d) => [d.code, d.level])).toEqual([[code, 2]]);
      const opening = warnings[0]!.hints![0]!.split("`").find((s) => s.startsWith("void at "));
      expect(opening).toBe(hole);
      const fixed = crossed.replace(floor, `${floor}\n    ${opening}`);
      expect(checked(fixed)).toEqual([]);
    }
  }
});

it("requires floor all along the run through a storey without written heights", () => {
  for (const partial of ["room at (0,0) size 4000x3000", "room at (0,3000) size 4000x4000"]) {
    expect(holesOn(through(partial, 0, 0))).toEqual([]);
  }
  expect(holesOn(through(room, 0, 0))).toEqual([2]);
});

const mezzanine = "room at (0,3000) size 4000x4000";

it("a window sill does not set the height of the floor the escalator crosses", () => {
  const plan = through(mezzanine, 0, 0).replace(door, `${door}\n    window on w at 700 width 600 sill 900`);
  expect(holesOn(plan)).toEqual([]);
  expect(holesOn(plan.replace(mezzanine, room))).toEqual([2]);
});

it.each([
  [3000, 0],
  [0, 3000],
])("needs the full rise with heights %i and %i", (first, second) => {
  expect(holesOn(through(mezzanine, first, second))).toEqual([]);
  expect(holesOn(through(room, first, second))).toEqual([2]);
  expect(holesOn(through(mezzanine, 3000, 3000))).toEqual([2]);
});

it("reads each leg from its own first storey up to the floor of its next stop", () => {
  const plan = through(mezzanine, 3000, 3000)
    .replace("level 1 height", "level -2 { }\n  level 1 height")
    .replace("level 3 {", `level 4 { }\n  level 7 {`);
  expect(holesOn(plan)).toEqual([]);
  expect(holesOn(plan.replace("level 4 {", "level 4 height 3000 {"))).toEqual([2]);
});

it("a missing height only affects the leg that crosses it", () => {
  const plan = through(mezzanine, 0, 3000).replace(
    "level 3 {",
    `level 3 height 3000 { ${room} ${well} ${run("up")} }
    level 4 height 3000 { ${mezzanine} }
    level 5 {`,
  );
  expect(holesOn(plan)).toEqual([4]);
  expect(holesOn(plan.replace("level 1 {", "level 1 height 3000 {"))).toEqual([2, 4]);
});

it("uses each escalator's own destination when two runs pass the same floor", () => {
  const short = run("up");
  const long = short.replace("id=e", "id=f").replace("1500,1500", "2500,1500");
  for (const starts of [
    [long, short],
    [short, long],
  ]) {
    const src = `plan "Hall" {
      level 1 height 3000 { ${room} ${door}
        ${starts.join("\n        ")} }
      level 2 height 3000 { ${mezzanine} }
      level 3 { ${short} ${well} }
      level 4 { ${long} ${well.replace("1500,1500", "2500,1500")} }
    }`;
    expect(
      checked(src)
        .filter((d) => d.code === code)
        .map((d) => [d.level, d.span?.start]),
    ).toEqual([[2, src.indexOf(short)]]);
  }
});

it("reads rectangular and polygonal rooms outside the run alike", () => {
  const plan = (floor: string) => pair(run("up"), run("up"), floor);
  const rectangle = plan("room at (4000,0) size 2000x4000");
  const polygon = plan("room polygon (4000,0) (6000,0) (5600,4000) (4000,4000)");
  expect(holesOn(rectangle)).toEqual([]);
  expect(holesOn(polygon)).toEqual([]);
  expect(lintWork(rectangle).stairVoidTests).toBeGreaterThan(0);
  expect(lintWork(polygon).stairVoidTests).toBe(lintWork(rectangle).stairVoidTests);
  const gallery = (s: string) => s.replace("level 3 {", "level 3 { room at (0,0) size 4000x2500\n");
  expect(holesOn(gallery(polygon))).toEqual([]);
  expect(lintWork(gallery(polygon)).stairVoidTests).toBe(lintWork(gallery(rectangle)).stairVoidTests);
});

it("distinguishes an opening at the foot from one at the crossing", () => {
  const low = "void at (1500,5400) size 1000x500";
  const crossed = through(`${room}\n    ${low}`);
  expect(holesOn(crossed)).toEqual([2]);
  const warning = checked(crossed).find((d) => d.code === code)!;
  expect(warning.message).toContain("where it passes");
  const opening = warning.hints![0]!.split("`").find((s) => s.startsWith("void at "));
  expect(opening).toBe(well);
  expect(holesOn(crossed.replace(low, opening!))).toEqual([]);
  expect(holesOn(through(`${room}\n    ${low.replace("5400", "3200")}`))).toEqual([]);
  expect(holesOn(pair(run("up"), `${run("up")}\n    ${low}`))).toEqual([]);
});

it("keeps a finding for every expanded stop under the room", () => {
  const stops = "for i in 0..1000 { escalator at (0,0) size 100x400 dir up }";
  const source = `plan "Hall" {
    level 1 { ${stops} }
    level 2 { room at (-200,-200) size 800x1000 label ""
      ${stops} }
  }`;
  expect(holesOn(source)).toEqual(Array(1000).fill(2));
});

it("requires both possible runs to be covered between down and up stops", () => {
  for (const opening of [well, offset(well)]) {
    expect(holesOn(pair(run("down"), `${offset(run("up"))}\n    ${opening}`))).toEqual([]);
  }
  expect(holesOn(pair(run("down"), offset(run("up"))))).toEqual([3]);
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

// RM9.904. 35° is the steepest incline the published rules allow, so a 6000 mm rise takes at least 8569 mm
// of a run. What is left of this 15400 mm run may be landing at either end. A floor 4500 mm up is then met
// between 6427 and 13258 mm from the foot.
const longBox = "at (1500,1500) size 1000x15400";
const tall = "room at (0,0) size 4000x19000";
const LOW = 6427;
const HIGH = 13258;

/** The passed storey of a long run drawn in `frame`, whose floor covers `cover` mm from the foot, less `hole`. */
function longRun(
  cover: readonly [number, number],
  {
    hole,
    at = "up",
    heights = [4500, 1500],
    length = 15400,
  }: { hole?: readonly [number, number]; at?: string; heights?: number[]; length?: number } = {},
) {
  const place = {
    up: "at (1500,1500)",
    mirrored: `at (1500,${1500 + length}) mirror y`,
    turned: `at (${1500 + length},1500) rotate 90`,
    down: "at (1500,1500)",
  }[at]!;
  // The foot is at the bottom whichever way the run carries people, at the top once mirrored, at the left once turned.
  const strip = (a: number, b: number, x: number, w: number) =>
    at === "up" || at === "down"
      ? `at (${x},${1500 + length - b}) size ${w}x${b - a}`
      : at === "turned"
        ? `at (${1500 + a},${x}) size ${b - a}x${w}`
        : `at (${x},${1500 + a}) size ${w}x${b - a}`;
  const size = at === "turned" ? "size 19000x4000" : "size 4000x19000";
  const dir = at === "down" ? "down" : "up";
  const wells = `void ${strip(0, length, 1500, 1000)}`;
  return `plan "Hall" {
  component long() { escalator id=e at (0,0) size 1000x${length} dir ${dir} }
  level 1 height ${heights[0]} { room at (0,0) ${size}
    place long() as a ${place}
  }
  level 2 height ${heights[1]} { room ${strip(cover[0], cover[1], 0, 4000)}
    ${hole ? `void ${strip(hole[0], hole[1], 1500, 1000)}` : ""}
  }
  level 3 { room at (0,0) ${size}
    ${wells}
    place long() as a ${place}
  }
}`;
}

it("leaves room for the landings of a long run with written heights", () => {
  // Landings of 2500 mm at each end put the incline through the floor 10300 mm from the foot, short of this floor.
  const plan = through("room at (0,0) size 4000x5350", 4500, 1500)
    .replaceAll(box, longBox)
    .replaceAll(room, tall)
    .replace(" 4000x7000", " 4000x19000");
  expect(holesOn(plan)).toEqual([]);
});

it.each(["up", "mirrored", "turned", "down"])("bounds the crossing by the steepest incline, drawn %s", (at) => {
  const holes = (cover: [number, number], more = {}) => holesOn(longRun(cover, { at, ...more }));
  // Floor everywhere the run can cross, and floor that stops just short of either bound.
  expect(holes([LOW - 2, HIGH + 2])).toEqual([2]);
  expect(holes([LOW + 2, HIGH + 2])).toEqual([]);
  expect(holes([LOW - 2, HIGH - 2])).toEqual([]);
  // The opening counts only where the run can cross.
  expect(holes([0, 15400], { hole: [0, LOW - 2] })).toEqual([2]);
  expect(holes([0, 15400], { hole: [HIGH + 2, 15400] })).toEqual([2]);
  expect(holes([0, 15400], { hole: [LOW, HIGH] })).toEqual([]);
  // Two storeys as high the other way round: the share of the rise moves both bounds.
  expect(holes([2140, 8975], { heights: [1500, 4500] })).toEqual([2]);
  expect(holes([2146, 8975], { heights: [1500, 4500] })).toEqual([]);
  // The opening in the hint answers the warning.
  const src = longRun([0, 15400], { at });
  const [hole] = checked(src).filter((d) => d.code === code);
  const opening = hole!.hints![0]!.split("`").find((s) => s.startsWith("void at "))!;
  expect(holesOn(src.replace("level 2 height 1500 {", `level 2 height 1500 { ${opening}\n   `))).toEqual([]);
});

it("keeps one crossing where the run has no room for a landing", () => {
  // 8569 mm is the shortest run for the rise: three quarters of it is 6427 mm.
  for (const length of [8000, 8569]) {
    const at = (length * 3) / 4;
    expect(holesOn(longRun([at - 5, at + 5], { length }))).toEqual([2]);
    expect(holesOn(longRun([at + 5, length], { length }))).toEqual([]);
    expect(holesOn(longRun([0, at - 5], { length }))).toEqual([]);
  }
});

it("documents the floor that leaves only the last 500 mm at the foot open", () => {
  const edge = (floor: string) => holesOn(pair(run("up"), run("up"), floor));
  expect(edge("room at (0,0) size 4000x5000")).toEqual([]);
  expect(edge("room at (0,0) size 4000x5500")).toEqual([3]);
});

it("warns exactly where every incline of 35° or less meets the floor, whatever its landings", () => {
  // Build the possible machines instead of bounds: an angle, then the share of the spare length at the foot.
  const crossings = (length: number, at: number, rise: number) => {
    const out: number[] = [];
    for (let angle = 5; angle <= 35; angle++) {
      const incline = rise / Math.tan((angle * Math.PI) / 180);
      for (let share = 0; incline <= length && share <= 20; share++)
        out.push(((length - incline) * share) / 20 + (at / rise) * incline);
    }
    return out;
  };
  let warned = 0;
  let clear = 0;
  for (const length of [9000, 12000, 20000])
    for (const heights of [
      [4500, 1500],
      [3000, 3000],
      [1000, 5000],
    ]) {
      const places = crossings(length, heights[0]!, 6000);
      for (const a of [0, 0.1, 0.25, 0.4, 0.55])
        for (const b of [0.45, 0.6, 0.75, 0.9, 1]) {
          if (b <= a) continue;
          const cover = [Math.round(a * length), Math.round(b * length)] as const;
          const met = places.every((x) => cover[0] < x && x <= cover[1]);
          expect([length, heights, cover, holesOn(longRun(cover, { heights, length }))]).toEqual([
            length,
            heights,
            cover,
            met ? [2] : [],
          ]);
          if (met) warned++;
          else clear++;
        }
    }
  expect(warned).toBeGreaterThan(20);
  expect(clear).toBeGreaterThan(20);
}, 30_000);
