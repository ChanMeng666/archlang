/** Vertical circulation hints, their pasted edits and the slab above an open garage door (RM9.781). */
import { rng } from "./helpers/order-shuffle.js";
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

function clean(source: string) {
  expect(compile(source).errors).toEqual([]);
  expect(lint(source)).toEqual([]);
}

it("measures the nearest drop and names both voids in either order", () => {
  const landing = (holes: string) => `plan "Landing" {
    stair id=s at (0,1500) size 1000x4200 dir down
    ${holes}
  }`;
  const far = "void id=far at (0,500) size 1000x200";
  const near = "void id=near at (0,1200) size 1000x300";
  for (const holes of [
    [far, near],
    [near, far],
  ]) {
    const [warning] = lint(landing(holes.join("\n")));
    expect(warning?.code).toBe("W_STAIR_HEAD_VOID");
    expect(warning?.message).toContain("ends 0 mm past");
    expect(warning?.hints?.[0]).toMatch(/`near`.*`far`/);
  }
  expect(lint(landing(far))[0]?.message).toContain("ends 800 mm past");
  clean(landing([near, far].join("\n").replaceAll("(0,", "(1000,")));
});

const machine = (dirs: string, front: number, label = "") =>
  `plan "Stops" {
    ${[-1, 2, 7, 12]
      .slice(0, dirs.length)
      .map(
        (level, i) => `level ${level} {
      room id=r at (0,0) size 4000x7000 label "${label}"
      ${front === level ? "wall id=w exterior thickness 200 { (0,0) (4000,0) }\n door on w at 2000 width 1000" : ""}
      ${i ? "void at (1500,1500) size 1000x4000" : ""}
      escalator id=e at (1500,1500) size 1000x4000 dir ${dirs[i] === "u" ? "up" : "down"}
    }`,
      )
      .join("\n")}
  }`;

function redirect(source: string, target: number, blocked: number) {
  const warning = lint(source).find((w) => w.code === "W_NO_ENTRANCE" && w.level === target);
  expect(warning?.message).not.toContain("nobody can walk to");
  const match = /stop on level (-?\d+) as `(dir (?:up|down))`/.exec(warning!.hints![0]!)!;
  expect(Number(match[1])).toBe(blocked);
  const index = source.indexOf(`level ${match[1]} {`);
  expect(index).toBeGreaterThan(0);
  return source.slice(0, index) + source.slice(index).replace(/dir (?:up|down)/, match[2]!);
}

it.each([
  ["udd", -1, 7, 2],
  ["ddu", -1, 7, -1],
  ["duu", 7, -1, 7],
  ["udd", 2, 7, 7],
  ["uud", 2, -1, -1],
] as const)("names the first blocked escalator leg in %s", (dirs, front, target, blocked) => {
  clean(redirect(machine(dirs, front), target, blocked));
});

it("explains equal boxes with different kinds or axes", () => {
  const mixed = `plan "Kinds" {
    level -2 { stair id=s at (0,0) size 1200x3000 dir up }
    level 4 { elevator id=s at (0,0) size 1200x3000 }
  }`;
  const square = `plan "Axis" {
    component run() { escalator id=e at (0,0) size 1000x1000 dir up }
    level -1 { place run() as a at (0,0) }
    level 3 { place run() as a at (1000,0) rotate 90 }
  }`;
  for (const [source, reason] of [
    [mixed, "kind"],
    [square, "axis"],
  ] as const) {
    const [w] = lint(source);
    expect(w?.code).toBe("W_SHAFT_FOOTPRINT_MISMATCH");
    expect(w?.hints?.[0]).toContain(reason);
    expect(w?.hints?.[0]).not.toContain("size ");
  }
  clean(mixed.replace("elevator id=s at (0,0) size 1200x3000", "stair id=s at (0,0) size 1200x3000 dir down"));
  clean(square.replace("at (1000,0) rotate 90", "at (0,0)"));
});

it("asks for the same elevator without adding a direction", () => {
  const car = "elevator id=e at (0,0) size 1500x1800";
  const source = `plan "Car" {
    level -1 { ${car} }
    level 2 { }
  }`;
  const [warning] = lint(source);
  expect(warning?.code).toBe("W_STAIR_UNMATCHED");
  expect(warning?.hints?.[0]).not.toContain("dir");
  expect(warning?.hints?.[0]).toContain("footprint");
  clean(source.replace("{ }", `{ ${car} }`));
});

it.each(["up", "down"])("flags opposite ends on a one-way %s escalator", (dir) => {
  const source = `plan "Machine" {
    component run() { escalator id=e at (0,0) size 1000x4200 dir ${dir} }
    level -4 { place run() as a at (1000,1000) }
    level 6 { place run() as a at (1000,5200) mirror y }
  }`;
  expect(lint(source).map((w) => [w.level, w.code])).toEqual([[6, "W_SHAFT_FOOTPRINT_MISMATCH"]]);
  clean(source.replace("at (1000,5200) mirror y", "at (1000,1000)"));
  clean(source.replace("at (1000,5200) mirror y", "at (2000,1000) mirror x"));
});

function steps(height: number, bottom = "", top = " risers 6", extra = "") {
  const block = (dir: string, count: string) => `stair id=s dir ${dir} width 1000 {
    flight at (0,0) size 1000x1400${count}
    landing at (0,-1000) size 1000x1000
    flight at (1000,-1000) size 1400x1000${extra}
  }`;
  return `plan "Counts" {
    level -2 height ${height} { ${block("up", bottom)} }
    level 3 { ${block("down", top)} }
  }`;
}

function pasteFlights(source: string, code: string, options = {}) {
  const diagnostics = lint(source, options);
  expect(diagnostics.map((w) => w.code)).toEqual([code]);
  const hint = diagnostics[0]!.hints![0]!;
  let edited = source;
  for (const [, from, to] of hint.matchAll(/from `(flight [^`]+)` to `(flight [^`]+)`/g)) {
    expect(edited).toContain(from!);
    edited = edited.replaceAll(from!, to!);
  }
  expect(edited).not.toBe(source);
  expect(compile(edited).errors).toEqual([]);
  expect(lint(edited, options)).toEqual([]);
  return edited;
}

it.each([
  [2700, "W_STAIR_RISER_TOO_HIGH", 7],
  [3300, "W_STAIR_TOO_STEEP", 8],
] as const)("updates the written upper count when redrawing a %i mm climb", (height, code, count) => {
  const edited = pasteFlights(steps(height), code);
  expect(edited.slice(edited.indexOf("level 3"))).toContain(`risers ${count}`);
});

const garage = (holes: string) => `plan "Lift" {
  level -2 height 3000 {
    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
    room id=r at (0,0) size 6000x7000
    door garage id=d at (3000,0) width 2800 wall w lift high 500 head 2400
    roof overhang 300 ridge x pitch 45 eaves 4000 ceiling 3500
  }
  level 3 slab 300 {
    room id=q at (0,0) size 6000x7000
    ${holes}
  }
}`;

it("caps the panel only where upper floor remains after the union of voids", () => {
  const clear = { headroom_mm: 300, headroom_to: "clear" };
  const ceiling = { headroom_mm: 1100, headroom_to: "ceiling" };
  const read = (holes: string) => describe(garage(holes)).doors[0]!.lift;
  expect(read("")).toMatchObject(clear);
  expect(read("void at (1000,0) size 4000x3000")).toMatchObject(ceiling);
  expect(read("void at (1600,100) size 2800x1900")).toMatchObject(ceiling);
  expect(read("void at (1600,100) size 2799x1900")).toMatchObject(clear);
  const left = "void at (1600,100) size 1500x1900\n";
  expect(read(left + "void at (3000,100) size 1400x1900")).toMatchObject(ceiling);
  expect(read(left + "void at (3000,100) size 1399x1900")).toMatchObject(clear);
  expect(read("void polygon (1600,100) (4400,100) (4400,2000) (3000,2000) (3000,1999) (1600,1999)")).toMatchObject(
    clear,
  );
});

const roll = rng(40);
const trials = Array.from({ length: 8 }, (_, i) => ({
  height: (i % 2 === 0 ? 2660 : 3200) + Math.floor(roll() * 100),
  run: 1350 + Math.floor(roll() * 100),
  both: roll() > 0.5,
}));

it.each(trials)("pastes every quoted flight edit at $height mm and run $run", ({ height, run, both }) => {
  const s = steps(height).replaceAll("1400", String(run));
  const source = both ? s.replace(/(level 3[^}]+size \d+x1000)\n/, "$1 risers 6\n") : s;
  pasteFlights(source, height < 3000 ? "W_STAIR_RISER_TOO_HIGH" : "W_STAIR_TOO_STEEP");
});

it.each(["udd", "uud", "ddd", "uuu"].map((dirs) => ({ dirs, x: 1200 + Math.floor(roll() * 500) })))(
  "pastes every direction hint on a three-stop $dirs route",
  ({ dirs, x }) => {
    const up = dirs.endsWith("dd");
    const source = machine(dirs, up ? -1 : 7, "大厅").replaceAll("1500,1500", `${x},1500`);
    const before = lint(source);
    expect(before.map((w) => w.code)).toEqual(
      dirs[0] === dirs[2] ? ["W_NO_ENTRANCE", "W_NO_ENTRANCE"] : ["W_NO_ENTRANCE"],
    );
    for (const w of before) {
      const target = w.level!;
      const edited = redirect(source, target, target === 2 ? (up ? -1 : 7) : 2);
      expect(compile(edited).errors).toEqual([]);
      const remaining = before.filter((d) => d !== w).map((d) => [d.code, d.level]);
      for (const d of lint(edited)) expect(remaining).toContainEqual([d.code, d.level]);
    }
  },
);

it.each([
  ["uuu", "011", null],
  ["ddd", "001", null],
  ["uud", "011", null],
  ["uuu", "001", 3],
  ["ddd", "011", 2],
] as const)("compares only ends of the same leg on a %s return with mirrors %s", (dirs, mirrors, level) => {
  const stops = Array.from(
    dirs,
    (d, i) =>
      `level ${i + 1} { place ${d === "u" ? "rise" : "drop"}() as a at (1000,${mirrors[i] === "1" ? "5200) mirror y" : "1000)"} }`,
  );
  const source = `plan "Return" {
    component rise() { escalator id=e at (0,0) size 1000x4200 dir up }
    component drop() { escalator id=e at (0,0) size 1000x4200 dir down }
    ${stops.join("\n")}
  }`;
  expect(compile(source).errors).toEqual([]);
  expect(lint(source).map((w) => [w.level, w.code])).toEqual(
    level === null ? [] : [[level, "W_SHAFT_FOOTPRINT_MISMATCH"]],
  );
});

it.each([
  ["dddd", -1, 12],
  ["uuuu", 12, -1],
] as const)("names both blocked legs on the four-stop %s trip", (dirs, front, target) => {
  const source = machine(dirs, front);
  const before = lint(source);
  expect(before.map((w) => w.code)).toEqual(Array(3).fill("W_NO_ENTRANCE"));
  for (const warning of before) {
    const hint = warning.hints![0]!;
    let edited = source;
    for (const [, level, dir] of hint.matchAll(/stop on level (-?\d+) as `(dir (?:up|down))`/g)) {
      const start = edited.indexOf(`level ${level} {`);
      expect(start).toBeGreaterThan(0);
      edited = edited.slice(0, start) + edited.slice(start).replace(/dir (?:up|down)/, dir!);
    }
    expect(compile(edited).errors).toEqual([]);
    const left = lint(edited);
    if (warning.level === target) {
      for (const level of [-1, 2, 7, 12]) expect(hint).toContain(String(level));
      expect(left).toEqual([]);
    }
    for (const w of left)
      expect(before.filter((x) => x !== warning).map((x) => [x.code, x.level])).toContainEqual([w.code, w.level]);
  }
});

it.each([
  [2200, 1000],
  [2100, 1200],
] as const)("updates the upper counts even when the profile asks only for more going at %i mm", (height, run) => {
  const source = steps(height, "", " risers 5")
    .replaceAll("1400", String(run))
    .replace(/(level 3[^}]+size \d+x1000)\n/, "$1 risers 5\n");
  const edited = pasteFlights(source, "W_STAIR_TOO_STEEP", { profile: "us-residential-advisory" });
  expect(edited.slice(edited.indexOf("level 3"))).toMatch(/risers [6-9]/);
});

it.each([
  ["axis", "stair id=s at (3000,0) size 2600x900 dir down"],
  ["kind", "elevator id=s at (3000,0) size 1200x1800"],
])("keeps both different footprints with the %s repair", (reason, upper) => {
  const lower = "stair id=s at (0,0) size 900x2600 dir up";
  const source = `plan "Footprints" {
    level 1 { ${lower} }
    level 2 { ${upper} }
  }`;
  const warnings = lint(source);
  expect(warnings.map((w) => w.code)).toEqual(["W_SHAFT_FOOTPRINT_MISMATCH"]);
  const hint = warnings[0]!.hints![0]!;
  expect(hint).toContain(reason);
  const boxes = hint.match(/at \(\d+,\d+\) size \d+x\d+/g)!;
  expect(boxes).toEqual([lower.split("id=s ")[1]!.split(" dir")[0], upper.split("id=s ")[1]!.split(" dir")[0]]);
  clean(source.replace(upper, `stair id=s ${boxes[0]} dir down`));
});
