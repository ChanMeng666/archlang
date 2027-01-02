/** One row per doorway (AF106) keeps the plan estimate, a supplied section and the route's narrowest doorway apart. */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { describe as describePlan } from "../src/index.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error Plain Node recipe outside the TypeScript program.
import { doorWidths, main, toText } from "../tools/door-widths/check.mjs";

const folder = fileURLToPath(new URL("../tools/door-widths/", import.meta.url));
const plan = join(folder, "example.arch");
const file = join(folder, "section.json");
const example = readFileSync(plan, "utf8").replaceAll("\r\n", "\n");
const supplied = JSON.parse(readFileSync(file, "utf8"));
const NONE = "no section supplied for this door";

type Row = Record<string, any>;
/** The storey's rows by id, from the script's own JSON output. */
function read(source: string, sections?: unknown, at = 0) {
  const report = JSON.parse(JSON.stringify(doorWidths(source, sections)));
  expect(report.ok, report.code).toBe(true);
  const storey = report.storeys[at];
  const row = (id: string): Row => storey.doorways.find((r: Row) => r.id === id);
  const room = (id: string): Row => storey.rooms.find((r: Row) => r.id === id);
  // Every unknown anywhere in a row has a reason, and nothing known has one.
  for (const r of [...storey.doorways, ...storey.rooms]) {
    const { missing, section, ...rest } = r;
    const all: Row = { ...rest, ...section };
    const unknown = Object.keys(all).filter((k) => all[k] === null);
    expect(Object.keys(missing).sort(), r.id).toEqual(unknown.sort());
    for (const why of Object.values(missing)) expect(why).toMatch(/\S/);
  }
  return { report, storey, row, room, text: toText(report) as string };
}

/** The example's section with some keys replaced. `undefined` removes one. */
function section(change: Row, over = supplied) {
  const next = JSON.parse(JSON.stringify(over));
  Object.assign(next.sections[0], change);
  return JSON.parse(JSON.stringify(next));
}

it("estimates 840 and 989 mm, and keeps the section's two readings in columns of their own", () => {
  const { row, room, text } = read(example, supplied);
  expect(row("front")).toMatchObject({ kind: "hinged", leaves: 1, nominal_mm: 900, leaf_mm: 900, estimate_mm: 840 });
  expect(row("inside")).toMatchObject({ kind: "hinged", leaves: 1, nominal_mm: 1049, estimate_mm: 989 });
  for (const id of ["front", "inside"]) expect(row(id)).toMatchObject({ deduction_mm: 60, deductions: 1 });
  const inside = row("inside").section;
  expect(inside).toMatchObject({ angle_deg: 90, at_stop_mm: 1000, at_handle_mm: 1000 - 45 });
  expect(inside.leaf_face.surface).toContain("open leaf");
  expect(inside.stop.surface).toContain("latch side");
  expect(new Set([inside.at_stop_mm, inside.at_handle_mm, row("inside").estimate_mm]).size).toBe(3);
  // The section belongs to one door. The other stays unknown.
  expect(row("front").section).toMatchObject({ angle_deg: null, at_stop_mm: null, at_handle_mm: null });
  // The entrance narrows the way to the bedroom, and the inner door's row does not carry that figure.
  expect(room("bed")).toMatchObject({ route_narrowest_mm: 840, set_by: "front", same_estimate: ["front"] });
  expect(JSON.stringify(row("inside"))).not.toContain("840");
  expect(text).toContain("at the stop     1000 mm at 90 degrees, face of the open leaf");
  expect(text).toContain("at the handle   955 mm at 90 degrees, outermost point of the handle");
  expect(text).toContain("plan estimate   989 mm (1049 mm, less 60 mm once)");
  expect(text).toContain("Route to bed: narrowest doorway 840 mm, set by front");
});

it("claims no 1000 mm once the section is gone, and the estimate does not move", () => {
  const { row, text } = read(example);
  expect(row("inside").estimate_mm).toBe(989);
  expect(row("inside").section).toMatchObject({ at_stop_mm: null, at_handle_mm: null, source: null });
  expect(row("inside").missing).toMatchObject({ at_stop_mm: NONE, at_handle_mm: NONE, angle_deg: NONE });
  const own = text.split("  inside:")[1]!.split("  pass:")[0]!;
  expect(own).toContain(`at the stop     unknown, ${NONE}`);
  expect(own).not.toContain("1000");
  expect(own).not.toContain("955");
});

it.each([
  ["angle_deg", "angle_deg", null, null],
  ["datum", "datum", null, null],
  ["source", "source", null, null],
  ["leaf_face", "leaf_face", null, null],
  ["stop", "stop", null, null],
  ["handle", "handle", 1000, null],
] as const)("leaves the readings that need %s unknown without it", (key, named, stop, handle) => {
  const { row } = read(example, section({ [key]: undefined }));
  const inside = row("inside");
  expect(inside.section).toMatchObject({ [key]: null, at_stop_mm: stop, at_handle_mm: handle });
  expect(inside.missing.at_handle_mm).toContain(named);
  expect(inside.estimate_mm).toBe(989);
});

it("reads the section at its own positions and angle, in either direction along the wall", () => {
  const at = (n: number, surface: string) => ({ at_mm: n, surface });
  const turned = section({ leaf_face: at(1020, "leaf"), stop: at(20, "stop"), handle: at(975, "handle") });
  expect(read(example, turned).row("inside").section).toMatchObject({ at_stop_mm: 1000, at_handle_mm: 955 });
  const ajar = section({ angle_deg: 80, leaf_face: at(120, "leaf"), handle: at(165.5, "handle") });
  const { row, text } = read(example, ajar);
  expect(row("inside").section).toMatchObject({ angle_deg: 80, at_stop_mm: 909, at_handle_mm: 863.5 });
  expect(text).toContain("909 mm at 80 degrees");
  // A handle flush with the leaf takes nothing off, which is not the same as no handle on record.
  const flush = read(example, section({ handle: at(29, "flush pull") })).row("inside").section;
  expect(flush).toMatchObject({ at_stop_mm: 1000, at_handle_mm: 1000 });
});

it("does not carry a section over to a door drawn at another width", () => {
  const { row } = read(example.replace("width 1049", "width 900"), supplied);
  expect(row("inside")).toMatchObject({ estimate_mm: 840, section: { at_stop_mm: null, at_handle_mm: null } });
  expect(row("inside").missing.at_stop_mm).toBe("the section is for a 1049 mm door and the plan draws 900 mm");
  const unstated = read(example, section({ nominal_mm: undefined })).row("inside");
  expect(unstated.section.at_stop_mm).toBeNull();
  expect(unstated.missing.at_stop_mm).toContain("nominal_mm");
});

// Three rooms in a row. The doorways below go in both outside walls.
const shell = (body: string) => `plan "T" {
  units mm
  grid 1
  wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4000) }
  wall id=q partition thickness 100 { (8000,0) (8000,4000) }
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000
  room id=c at (8000,0) size 4000x4000
${body}
}`;

it("lists the lint warnings about each door with their figures, read from the fields (AF125)", () => {
  const near = shell(`door id=d at (4490,4000) width 800 wall w
  door id=e at (5390,4000) width 950 wall w
  door id=f at (10000,4000) width 900 wall w`);
  const { row, text } = read(near);
  const nib = row("d").checks.find((c: Row) => c.code === "W_OPENING_AT_JUNCTION");
  expect(nib).toMatchObject({ role: "subject", values: { measured_mm: 40, other: { kind: "wall", id: "p" } } });
  // The warning is the later door's. The earlier one has it too, as the other door.
  const pier = { code: "W_OPENING_OVERLAP", values: { subject: { id: "e" }, measured_mm: 25, other: { id: "d" } } };
  expect(row("e").checks).toContainEqual(expect.objectContaining({ role: "subject" }));
  for (const [id, role] of [
    ["d", "other"],
    ["e", "subject"],
  ] as const)
    expect(row(id).checks.find((c: Row) => c.code === pier.code)).toMatchObject({ ...pier, role });
  expect(row("f")).toMatchObject({ checks: [], checks_count: 0 });
  expect(text).toContain(`W_OPENING_AT_JUNCTION, measured 40 mm, limit ${nib.values.limit_mm} mm`);
  // The fields are the source. Its code never touches a diagnostic's sentence.
  expect(readFileSync(join(folder, "check.mjs"), "utf8")).not.toMatch(/\bd\.(message|hints)\b/);
});

it("keeps each level's warnings to its own doors", () => {
  const wall = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
  const storey = (n: number, door: string) =>
    `level ${n} {\n${wall}\nwall id=p partition thickness 100 { (3000,0) (3000,4000) }\nroom id=a at (0,0) size 3000x4000\nroom id=b at (3000,0) size 3000x4000\n${door}\n}`;
  const src = `plan "T" {\nunits mm\n${storey(1, "door id=d at (1500,0) width 900 wall w")}\n${storey(2, "door id=d2 at (3500,0) width 840 wall w")}\n}`;
  expect(read(src).row("d").checks_count).toBe(0);
  expect(read(src, undefined, 1).row("d2").checks[0]).toMatchObject({ values: { measured_mm: 30 } });
});

it("takes the allowance off one leaf of a double door or a pair, and never off an opening", () => {
  const { row, room, storey } = read(
    shell(`door double id=d at (2000,4000) width 1600
  door id=l1 at (6000,0) width 700 hinge left
  door id=l2 at (6800,0) width 900 hinge right
  door glazed_sliding id=g at (10000,0) width 1800
  opening id=o on p at 2000 width 1000
  door id=i on q at 2000 width 1049`),
  );
  const one = { deduction_mm: 60, deductions: 1 };
  expect(row("d")).toMatchObject({
    kind: "double",
    leaves: 2,
    nominal_mm: 1600,
    leaf_mm: 800,
    estimate_mm: 740,
    ...one,
  });
  const pair = { kind: "pair", leaf_ids: ["l1", "l2"], leaves: 2, nominal_mm: 1600, leaf_mm: 900, estimate_mm: 840 };
  expect(row("l1")).toMatchObject({ ...pair, ...one });
  expect(storey.doorways.filter((r: Row) => r.id === "l2")).toEqual([]);
  expect(row("g")).toMatchObject({ kind: "glazed_sliding", leaves: 2, leaf_mm: 900, estimate_mm: 840, ...one });
  const open = { kind: "opening", leaves: 0, nominal_mm: 1000, estimate_mm: 1000, deduction_mm: 0, deductions: 0 };
  expect(row("o")).toMatchObject(open);
  expect(row("o").missing.at_stop_mm).toContain("no leaf");
  // Two ways in tie at 840 mm, the pair into `b` and the sliding door into `c`. Neither alone set the figure.
  expect(room("a")).toMatchObject({ route_narrowest_mm: 840, set_by: null, same_estimate: ["l1", "g"] });
  expect(room("a").missing.set_by).toBe("2 doorways share this estimate");
});

it("reads a whole doorway for folding and parting doors, and one panel of a sliding door", () => {
  const { row } = read(
    shell(`door bifold id=f on p at 1000 width 900.25
  door barn id=s on p at 2800 width 1600 slide both
  door garage id=g at (10000,4000) width 2400
  door sliding id=y on q at 2000 width 1500
  door glazed_sliding id=z at (10000,0) width 1500 slide both`).replace("grid 1\n", "grid 0\n"),
  );
  expect(row("f")).toMatchObject({ kind: "bifold", leaves: 2, leaf_mm: null, estimated_over_mm: 900.25 });
  expect(row("f")).toMatchObject({ estimate_mm: 840.25, deduction_mm: 60, deductions: 1 });
  expect(row("s")).toMatchObject({ kind: "barn", leaves: 2, leaf_mm: null, estimate_mm: 1540, deductions: 1 });
  expect(row("g")).toMatchObject({ kind: "garage", leaves: 1, estimate_mm: 2340, deductions: 1 });
  expect(row("y")).toMatchObject({ kind: "sliding", leaves: 2, leaf_mm: 750, estimated_over_mm: 750 });
  expect(row("z")).toMatchObject({ kind: "glazed_sliding", leaves: 4, leaf_mm: 750, estimated_over_mm: 750 });
});

it("accepts one section for a pair under either leaf, at that leaf's width", () => {
  const source = shell("door id=l1 at (6000,0) width 700 hinge left\n  door id=l2 at (6800,0) width 900 hinge right");
  const leaf = (id: string, nominal_mm: number) =>
    section({ id, nominal_mm, stop: { at_mm: 879, surface: "other leaf" } });
  const { row } = read(source, leaf("l2", 900));
  expect(row("l1").section).toMatchObject({ at_stop_mm: 850, at_handle_mm: 805 });
  expect(read(source, leaf("l1", 900)).row("l1").missing.at_stop_mm).toContain("the plan draws 700 mm");
  const both = { sections: [...leaf("l1", 700).sections, ...leaf("l2", 900).sections] };
  expect(() => doorWidths(source, both)).toThrow("one doorway");
});

// The shortest plans that show what describe() leaves out (README, "What describe() does not say").
it("cannot recover the deduction at zero or behind a stair landing", () => {
  const pocket = (width: number) => shell(`door pocket id=k at (2000,4000) width ${width}`);
  for (const width of [40, 50]) {
    const k = read(pocket(width)).row("k");
    expect(k).toMatchObject({ nominal_mm: width, estimate_mm: 0, deduction_mm: null, deductions: null });
    expect(k.missing.deduction_mm).toContain("stops at 0");
  }
  const landing = (width: number) => `plan "L" { units mm
level -1 "Basement" height 2350 {
  wall id=n exterior thickness 300 { (8000,150) (11000,150) }
  room id=hall at (8300,2000) size 2260x3000
  stair id=st dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width ${width} wall n on st.landing
}
level 1 { room id=up at (8300,2000) size 2260x3000 }
}`;
  // 1400 − 60 would be 1340. The flight holds it to 1000, and the same row comes back for a wider door.
  for (const width of [1400, 1500]) {
    const { row } = read(landing(width));
    expect(row("front")).toMatchObject({ nominal_mm: width, estimate_mm: 1000, deduction_mm: null });
    expect(row("front").missing.deduction_mm).toContain("flight");
  }
});

it("finds no opening angle, stop, handle or allowance in describe()", () => {
  const barn = (open: number) => shell(`door barn id=k on p at 2000 width 900 open ${open}`);
  const shut = describePlan(barn(0));
  expect(shut.ok).toBe(true);
  expect(describePlan(barn(1))).toEqual(shut);
  const s = describePlan(example);
  const keys = new Set([...s.doors, ...s.access.edges].flatMap((r) => Object.keys(r)));
  expect([...keys].filter((k) => /angle|stop|handle|allowance|deduct|leaf/i.test(k))).toEqual([]);
});

it("keeps every door's width, leaves and section when the plan is placed turned or mirrored", () => {
  const body = example.split("\n").slice(3, -2).join("\n");
  const flat = read(example, supplied);
  for (const how of ["", " rotate 90", " rotate 180", " mirror x", " rotate 270 mirror y"]) {
    const placed = `plan "P" {\nunits mm\ngrid 1\ncomponent flat() {\n${body}\n}\nplace flat() as one at (20000,20000)${how}\n}`;
    const { row, room } = read(placed, section({ id: "one.inside" }));
    for (const id of ["front", "inside", "pass"]) {
      const { id: _, between, missing, section: got, ...want } = flat.row(id);
      expect(row(`one.${id}`), how).toMatchObject({ ...want, section: got });
      expect([...row(`one.${id}`).between].sort(), how).toEqual(
        between.map((n: string) => (n === "exterior" ? n : `one.${n}`)).sort(),
      );
    }
    expect(room("one.bed"), how).toMatchObject({ route_narrowest_mm: 840, set_by: "one.front" });
  }
});

it("finds a door by its level, and names no culprit where a stair may have set the figure", () => {
  const source = readFileSync("examples/two-storey.arch", "utf8");
  const up = {
    ...supplied.sections[0],
    level: 2,
    id: "d_bed1",
    nominal_mm: 900,
    stop: { at_mm: 879, surface: "stop" },
  };
  const { row, room, report, text } = read(source, { sections: [up] }, 1);
  expect(row("d_bed1")).toMatchObject({ level: 2, estimate_mm: 840, section: { at_stop_mm: 850 } });
  expect(report.storeys[0].doorways.every((r: Row) => r.section.at_stop_mm === null)).toBe(true);
  expect(room("landing")).toMatchObject({ route_narrowest_mm: 900, set_by: null, same_estimate: [] });
  expect(room("landing").missing.set_by).toContain("stair or lift");
  // The 900 mm is the stair's flight. No doorway on the storey estimates it, so the line names none.
  expect(text).toContain("Route to landing: narrowest on the route 900 mm");
  expect(text).not.toContain("narrowest doorway");
  expect(() => doorWidths(source, { sections: [{ ...up, level: 1 }] })).toThrow('Level 1 has no door "d_bed1"');
  expect(() => doorWidths(source, { sections: [{ ...up, level: 7 }] })).toThrow("no level 7");
});

it("says which doorways the graph does not pass, and which passage is a wall taken down", () => {
  const pond = shell("door id=wet at (2000,4000) width 900\n  outdoor water at (0,4100) size 4000x3000");
  const { row, room, text } = read(pond);
  expect(row("wet")).toMatchObject({ status: "onto water", exterior: false, estimate_mm: 840 });
  expect(room("a")).toMatchObject({ route_narrowest_mm: null, set_by: null, walk_narrowest_mm: null });
  expect(text).toContain("wet: hinged, 1 leaf, nothing to a, onto water");
  const taken = read(
    shell("").replace("wall id=p partition thickness 100", "wall id=p partition thickness 100 status demolish"),
  ).row("p");
  expect(taken).toMatchObject({ kind: "demolished wall", leaves: 0, deductions: 0 });
});

it("reads the seven plans of the entry route, and keeps the floor's pinch out of the door rows", () => {
  const files = readdirSync("docs/lessons/entry-route").filter((f) => f.endsWith(".arch"));
  expect(files.length).toBeGreaterThanOrEqual(7);
  const at = (name: string) => read(readFileSync(`docs/lessons/entry-route/${name}`, "utf8"));
  for (const name of files) expect(at(name).row("front"), name).toMatchObject({ estimate_mm: 940, leaves: 1 });
  expect(at("narrow.arch").room("bed")).toMatchObject({ route_narrowest_mm: 800, set_by: "pass" });
  expect(at("pinch.arch").room("bed")).toMatchObject({
    route_narrowest_mm: 900,
    set_by: "direct",
    walk_narrowest_mm: 700,
  });
  expect(at("no-door.arch").room("bed").missing.set_by).toBe("no route through the doorways");
});

it("reads a section without an angle on every door that does not swing, and refuses one that gives an angle", () => {
  for (const kind of ["sliding", "glazed_sliding", "barn", "pocket", "bifold", "garage"]) {
    const source = shell(`door ${kind} id=k at (2000,4000) width 1049`);
    const { row, text } = read(source, section({ id: "k", angle_deg: undefined }));
    expect(row("k").section, kind).toMatchObject({ angle_deg: null, at_stop_mm: 1000, at_handle_mm: 955 });
    expect(row("k").missing, kind).toEqual(
      expect.objectContaining({ angle_deg: "this kind of door does not swing open" }),
    );
    expect(text).toContain("at the stop     1000 mm, face of the open leaf");
    expect(() => doorWidths(source, section({ id: "k" })), kind).toThrow("Leave angle_deg out");
  }
  const double = shell("door double id=k at (2000,4000) width 1049");
  expect(read(double, section({ id: "k", angle_deg: undefined })).row("k").section.at_stop_mm).toBeNull();
  expect(read(double, section({ id: "k" })).row("k").section.at_stop_mm).toBe(1000);
});

it("marks the walks of a storey whose columns were not all read", () => {
  const hall = (count: number) => `plan "Columns" { units mm
grid 1
wall id=s exterior thickness 200 { (0,0) (30000,0) (30000,20000) (0,20000) close }
room id=r at (0,0) size 30000x20000
door id=d at (15000,20000) width 1000
for i in 0..${count} { column at (500,500) size 29000x19000 }
}`;
  const { storey, text } = read(hall(4900));
  expect(storey.omitted).toContain("circulation.columns_omitted");
  expect(text).toContain("Not fully read by describe(): circulation.columns_omitted");
  const walks = text.split("\n").filter((l) => l.includes("narrowest on the walk"));
  expect(walks).toHaveLength(1);
  expect(walks[0]).toMatch(/not fully read$/);
  const all = read(hall(1));
  expect(all.storey.omitted).toEqual([]);
  expect(all.text).not.toMatch(/not fully read/i);
}, 30_000);

it("stops at 1 MiB, 5,000 rows, 5,000 sections and 256 characters of an id", async () => {
  const blank = (bytes: number) => `${example}${" ".repeat(bytes - Buffer.byteLength(example))}`;
  expect(doorWidths(blank(1024 * 1024)).ok).toBe(true);
  expect(() => doorWidths(blank(1024 * 1024 + 1))).toThrow("over 1 MiB");
  await withTmpDir((dir) => {
    const big = join(dir, "big.arch");
    writeFileSync(big, blank(1024 * 1024 + 1));
    expect(() => main([big])).toThrow("at most 1 MiB");
  });
  expect(() => doorWidths(example, { sections: Array(5001).fill(supplied.sections[0]) })).toThrow("must be a list");
  const named = (n: number) => example.replace("id=front", `id=${"f".repeat(n)}`);
  expect(read(named(256)).storey.doorways).toHaveLength(3);
  expect(() => doorWidths(named(257))).toThrow("over 256 characters");
  // The language stops at 5,000 elements, but each demolished wall here leaves a passage per pair of rooms.
  const taken = (n: number) => `plan "Rows" { units mm
for i in 0..${n} { for j in 0..${n} { room at (i * 2000, j * 2000) size 2000x2000 } }
for i in 1..${n} { wall partition thickness 100 status demolish { (i * 2000, 0) (i * 2000, ${n * 2000}) } }
for i in 1..${n} { wall partition thickness 100 status demolish { (0, i * 2000) (${n * 2000}, i * 2000) } }
}`;
  expect(doorWidths(taken(50)).storeys[0].doorways).toHaveLength(4900);
  expect(() => doorWidths(taken(51))).toThrow("over 5000 rows");
}, 30_000);

it("refuses a section that cannot be right", () => {
  const at = (n: number) => ({ at_mm: n, surface: "s" });
  for (const [change, message] of [
    [{ handle: at(20) }, "not between"],
    [{ handle: at(1030) }, "not between"],
    [{ stop: at(1100) }, "does not fit its 1049 mm doorway"],
    [{ stop: at(29), handle: undefined }, "does not fit"],
    [{ angle_deg: 0 }, "angle_deg"],
    [{ angle_deg: "90" }, "angle_deg"],
    [{ stop: { at_mm: 1029 } }, "needs at_mm and surface"],
    [{ source: "a\nb" }, "source"],
    [{ width: 1 }, 'unknown key "width"'],
    [{ id: "pass" }, 'no door "pass"'],
    [{ id: "gone" }, 'no door "gone"'],
  ] as const) {
    expect(() => doorWidths(example, section(change)), JSON.stringify(change)).toThrow(message);
  }
  expect(() => doorWidths(example, { sections: [...supplied.sections, ...supplied.sections] })).toThrow("repeats");
  expect(() => doorWidths(example, [])).toThrow("section file");
  expect(doorWidths('plan "x" { door }')).toMatchObject({ ok: false, code: "E_PARSE" });
});

it("lists at most 16 doorways of one estimate for each room, with the full count", () => {
  const doors = Array.from({ length: 40 }, (_, i) => `door id=d${i} at (${1000 + i * 1200},0) width 900`).join("\n");
  const { room } = read(`plan "Row" { units mm
wall exterior thickness 200 { (0,0) (50000,0) (50000,4000) (0,4000) close }
room id=r at (0,0) size 50000x4000
${doors}
}`);
  expect(room("r").same_estimate).toHaveLength(16);
  expect(room("r")).toMatchObject({ same_estimate_count: 40, set_by: null });
});

it("prints text by default and JSON on request, and refuses an argument it does not know", async () => {
  expect(main([plan, file]).output).toBe(read(example, supplied).text);
  expect(JSON.parse(main([plan, file, "--json"]).output)).toEqual(read(example, supplied).report);
  for (const args of [[], [plan, file, plan], [plan, "--need"]]) expect(() => main(args)).toThrow("Usage");
  await withTmpDir((dir) => {
    const broken = join(dir, "broken.arch");
    writeFileSync(broken, 'plan "x" { door }');
    expect(JSON.parse(main([broken]).output)).toEqual({ ok: false, code: "E_PARSE", storeys: [] });
  });
});

it("shows in its README what the example prints", () => {
  const readme = readFileSync(join(folder, "README.md"), "utf8").replaceAll("\r\n", "\n");
  expect(readme).toContain(read(example, supplied).text.split("  pass:")[0]!.trimEnd());
});
