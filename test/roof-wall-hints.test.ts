/** A roof hint must name a circuit the author can actually paste (RM9.676). */
import { expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { resolveImpl } from "../src/ir.js";
import { stepsOf } from "../src/ir/side-tables.js";
import { compile, ERROR_CATALOG, makeVirtualWorld, parse, resolve, resolvePlan } from "../src/index.js";

const plan = (body: string) => `plan "屋顶" { units mm\n${body}\n}`;
const north = "wall id=n exterior thickness 200 { (0,0) (6000,0) }";
const east = "wall id=e exterior thickness 300 { (6000,0) (6000,5000) }";
const south = "wall id=s exterior thickness 200 { (6000,5000) (0,5000) }";
const west = "wall id=w exterior thickness 200 { (0,5000) (0,0) }";
const walls = [north, east, south, west].join("\n");
const line = "roof overhang 400";
const over = (body: string) => plan(`${body}\n${line}`);
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");

function ambiguous(src: string) {
  const ds = errors(src);
  expect(ds.map((d) => d.code)).toEqual(["E_ROOF_AMBIGUOUS"]);
  return ds[0]!.message;
}

function hint(src: string) {
  const message = ambiguous(src);
  expect(message).toContain("List open exterior walls in order");
  expect(message).toContain("after `overhang` and any `verge`");
  expect(message).not.toContain("`roof overhang");
  const quote = message.split("`").find((s) => s.startsWith("wall ("));
  expect(quote).toBeDefined();
  return quote!;
}

function paste(src: string, ids: string, after = line) {
  const quote = hint(src);
  expect(quote).toBe(`wall (${ids})`);
  const fixed = src.replace(after, `${after} ${quote}`);
  expect(errors(fixed)).toEqual([]);
  return fixed;
}

it("pastes the catalogue example and keeps the actual projection and wall ids", () => {
  const entry = ERROR_CATALOG.E_ROOF_AMBIGUOUS!;
  paste(entry.example, "wn,we,ws,ww");
  expect(entry.fix).toContain("After `overhang <mm>` and any `verge <mm>`");
  expect(entry.fix).toContain("a unique `id=` and recompile");
  expect(entry.fix).toContain("`wall (wn,we,ws,ww)`");
  expect(entry.fixed).toContain("roof overhang 400 wall (wn,we,ws,ww)");
  paste(over(walls), "n,e,s,w");
  paste(over(walls).replace(line, "roof overhang 400 ridge x pitch 37"), "n,e,s,w");
  paste(over(walls.replace("id=n ", "id=right-of ")), "right-of,e,s,w");
  paste(over(walls).replace(line, "roof overhang 725.25"), "n,e,s,w", "roof overhang 725.25");
  paste(over(walls).replace(line, "roof overhang 2 * 250"), "n,e,s,w", "roof overhang 2 * 250");
});

it("asks for missing ids before suggesting a list, including when only the last wall lacks one", () => {
  for (const projection of [line, "roof overhang 725 verge 300"]) {
    const src = plan(`${walls.replace("id=w ", "")}\n${projection} ridge x pitch 35`);
    const message = ambiguous(src);
    expect(message).toContain("on each unnamed exterior wall and recompile");
    expect(hint(src)).toBe("wall (<id>,<id>,…)");
    const field = message.split("`").find((s) => s === "id=");
    expect(field).toBe("id=");
    const named = src.replace("wall exterior", `wall ${field}west exterior`);
    expect(ambiguous(named)).not.toContain("`id=`");
    paste(named, "n,e,s,west", projection);
  }
});

it("pastes a spellable derived run without asking for an id on walls from rooms", () => {
  const body = `room id=a at (0,0) size 6000x4000
walls from rooms exterior 200 partition 100
${north}`;
  const src = over(body);
  expect(ambiguous(src)).not.toContain("`id=`");
  paste(src, "n,exterior");
  paste(over(`component part() {\n${body}\n}\nplace part() as m at (0,0) rotate 90 mirror x`), "m.n,m.exterior");
  const unnamed = src.replace("id=n ", "");
  expect(ambiguous(unnamed)).toContain("`id=`");
  paste(unnamed.replace("wall exterior", "wall id=top exterior"), "top,exterior");

  // Two cuts leave a second run whose internal suffix (~2) is not an identifier.
  const split = over(`${body}\n${south.replaceAll("5000", "4000")}`);
  expect(ambiguous(split)).not.toContain("`id=`");
  expect(hint(split)).toBe("wall (<id>,<id>,…)");
});

it("does not ask for an id on a disconnected exterior wall", () => {
  const src = over(`${walls}\nwall exterior thickness 200 { (9000,0) (9000,1000) }`);
  expect(ambiguous(src)).not.toContain("`id=`");
  expect(hint(src)).toBe("wall (<id>,<id>,…)");
  expect(hint(src.replace("wall exterior", "wall id=extra exterior"))).toBe("wall (<id>,<id>,…)");
});

it("does not ask for ids on unrelated walls or blame a gap on missing ids", () => {
  const extra = `wall partition thickness 100 { (3000,0) (3000,5000) }
wall exterior thickness 200 status demolish { (0,0) (6000,0) }`;
  const src = over(`${walls}\n${extra}`);
  expect(ambiguous(src)).not.toContain("`id=`");
  paste(src, "n,e,s,w");
  const gap = over(walls.replace("(0,5000) (0,0)", "(0,5000) (0,100)"));
  expect(hint(gap)).toContain("<id>");
  expect(ambiguous(gap)).not.toContain("`id=`");
});

it("inserts only the selector after the verge and preserves the gable and its heights", () => {
  for (const verge of [600, 325]) {
    const prefix = `${line} verge ${verge}`;
    const src = plan(`${walls}\n${prefix} ridge x pitch 35 eaves 2400`);
    const fixed = paste(src, "n,e,s,w", prefix);
    const result = resolvePlan(fixed, { world: makeVirtualWorld({}) });
    const roof = result.ir!.elements.find((e) => e.kind === "roof")!;
    // Half widths are 100 mm except for the east wall (150). The ridge is
    // halfway between the outer faces at y = -100 and 5100.
    const x0 = -100 - verge;
    const x1 = 6150 + verge;
    expect(roof.ring).toEqual([
      { x: x0, y: -500 },
      { x: x1, y: -500 },
      { x: x1, y: 5500 },
      { x: x0, y: 5500 },
    ]);
    expect(roof.surfaces).toHaveLength(2);
    for (const face of roof.surfaces!) {
      expect(face.ridge).toEqual([
        { x: x0, y: 2500 },
        { x: x1, y: 2500 },
      ]);
      expect(face.datum.z).toBe(2400);
      expect(Math.max(...face.z)).toBeCloseTo(2400 + 2600 * Math.tan((35 * Math.PI) / 180), 6);
    }
  }
  const scalar = ambiguous(plan(`${north}\n${line} verge 600 ridge y pitch 35`));
  expect(scalar).toContain("`wall <id>` after `overhang` and any `verge`");
  expect(scalar).not.toContain("`roof overhang");
  const huge = plan(`${walls}\n${line} verge 33554432 ridge x pitch 35`);
  expect(hint(huge)).toContain("<id>");
  expect(errors(huge.replace("ridge", "wall (n,e,s,w) ridge")).map((d) => d.code)).toContain("E_OUT_OF_RANGE");
});

const closed = "wall id=main exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }";
const shed = "wall id=shed exterior thickness 200 { (8000,0) (10000,0) (10000,3000) (8000,3000) close }";

it("names closed candidates for a single selector and bounds the preview", () => {
  const old = closed.replace("main", "old").replace("200 {", "200 status demolish {");
  const body = [old, closed, north, shed].join("\n");
  const message = ambiguous(over(body));
  expect(message).toContain("2 closed `exterior` walls");
  expect(message).toContain('"main", "shed"');
  expect(message).toContain("`wall <id>` after `overhang` and any `verge`");
  expect(message).not.toContain("wall (");
  for (const id of ["main", "shed"]) {
    const selector = message
      .split("`")
      .find((s) => s === "wall <id>")!
      .replace("<id>", id);
    expect(errors(plan(`${body}\n${line} ${selector}`))).toEqual([]);
    const withVerge = plan(`${body}\n${line} verge 600 ridge x pitch 35 eaves 2400`);
    expect(ambiguous(withVerge)).toBe(message);
    expect(errors(withVerge.replace("verge 600", `verge 600 ${selector}`))).toEqual([]);
  }
  const more = [closed, shed, closed.replace("main", "barn"), closed.replace("main", "extra")].join("\n");
  expect(ambiguous(over(more))).toContain('"main", "shed", "barn"');
  expect(ambiguous(over(more))).not.toContain("extra");
  const sameOutline = ambiguous(over(`${closed}\n${closed.replace("id=main", "id=other")}`));
  expect(sameOutline).toContain('"main", "other"');
  expect(sameOutline).not.toContain("wall (");
  const long = ambiguous(over(more.replace("main", "w".repeat(60_000))));
  expect(long).toContain(`"${"w".repeat(69)}…", "shed", "barn"`);
  expect(long.length).toBeLessThan(320);
});

const divider = "wall id=p partition thickness 100 { (2500,0) (2500,5000) }";
const partition = closed.replace("exterior", "partition");

it("closes a named wall even alongside a partition or a demolished path", () => {
  const open = closed.replace(" close", "");
  const removed = east.replace("300 {", "300 status demolish {");
  const curved = east.replace("(6000,5000)", "arc (6000,5000) radius 5000");
  for (const other of [divider, removed, curved]) {
    const src = plan(`${open}\n${other}\n${line} wall main`);
    const ds = errors(src);
    expect(ds.map((d) => d.code)).toEqual(["E_ROOF_WALL"]);
    const message = ds[0]!.message;
    expect(message).not.toContain("wall (");
    const keyword = message.split("`").find((s) => s === "close");
    expect(keyword).toBe("close");
    expect(errors(src.replace(open, open.replace(" }", ` ${keyword} }`)))).toEqual([]);
  }
});

it("selects a closed partition with zero, one or several open exterior walls", () => {
  for (const extra of [divider, north, walls]) {
    const src = over(`${partition}\n${extra}`);
    const message = ambiguous(src);
    const selector = message.split("`").find((s) => s === "wall <id>");
    expect(selector).toBe("wall <id>");
    expect(errors(src.replace(line, `${line} ${selector!.replace("<id>", "main")}`))).toEqual([]);
    if (extra === walls) paste(src, "n,e,s,w");
    else expect(message).not.toContain("wall (");
  }
});

it("prepays the search through every wall before offering a list for a named path", () => {
  const parts = Array.from({ length: 98 }, (_, i) => divider.replace("id=p", `id=p${i}`));
  const src = plan([north, ...parts, east, `${line} wall n`].join("\n"));
  const parsed = parse(src);
  expect(parsed.diagnostics).toEqual([]);
  const result = resolve(parsed.plan!);
  expect(result.diagnostics.map((d) => d.code)).toContain("E_ROOF_WALL");
  expect(stepsOf(result.ir).advice).toBe(100);
});

it("looks for listed walls on this storey and steers away from demolished walls", () => {
  const listed = plan(`${walls}\n${line} wall (missing,e,s,w)`);
  const missing = errors(listed);
  expect(missing.map((d) => d.code)).toEqual(["E_ROOF_WALL"]);
  expect(missing[0]!.message).toContain('Wall "missing" is missing on this storey');
  expect(errors(listed.replace("missing", "n"))).toEqual([]);
  const removed = shed.replace("200 {", "200 status demolish {");
  const named = plan(`${closed}\n${removed}\n${line} wall shed`);
  const demolished = errors(named);
  expect(demolished.map((d) => d.code)).toEqual(["E_ROOF_WALL"]);
  expect(demolished[0]!.message).toContain("wall that stays");
  expect(errors(named.replace("wall shed", "wall main"))).toEqual([]);
});

it("names the closed wall whose offset swallows a notch", () => {
  const dent =
    "wall id=dent exterior thickness 100 { (0,0) (8000,0) (8000,5000) (4300,5000) (4300,600) (3700,600) (3700,5000) (0,5000) close }";
  const ds = errors(over(dent));
  expect(ds.map((d) => d.code)).toEqual(["E_ROOF_SELF_INTERSECT"]);
  expect(ds[0]!.message).toContain('"dent"');
  expect(ds[0]!.message).toContain("`roof polygon …`");
  expect(errors(over(dent).replace(line, "roof polygon (-450,-450) (8450,-450) (8450,5450) (-450,5450)"))).toEqual([]);
  expect(errors(over(dent).replace(line, "roof overhang 100"))).toEqual([]);
});

it("walks shuffled, reversed and split walls, including two whole paths", () => {
  const back = north.replace("(0,0) (6000,0)", "(6000,0) (0,0)");
  paste(over([back, south, east, west].join("\n")), "n,w,s,e");
  const split = walls.replace(
    north,
    `${north.replace("6000", "2500")}\nwall id=mid exterior thickness 200 { (6000,0) (2500,0) }`,
  );
  paste(over(split), "n,mid,e,s,w");
  paste(over(`${north}\nwall id=rest exterior thickness 200 { (6000,0) (6000,5000) (0,5000) (0,0) }`), "n,rest");
  paste(over(walls.replace("(6000,5000) (0,5000)", "(6000,5000) (3000,5000) (0,5000)")), "n,e,s,w");
  expect(hint(over(split.replace("mid exterior thickness 200", "mid exterior thickness 205")))).toContain("<id>");
});

it("uses only this storey's standing walls and names a placed instance in its own order", () => {
  const src = plan(
    `level 1 "Lower" height 3000 {\n${walls}\n}\nlevel 2 "Upper" {\n${walls.replace("id=n ", "id=upper ")}\n${line}\n}`,
  );
  paste(src, "upper,e,s,w");
  const extra = `${north.replace("id=n", "id=old").replace("200 {", "200 status demolish {")}\nwall id=p partition thickness 100 { (2000,0) (2000,5000) }`;
  paste(over(`${extra}\n${walls}`), "n,e,s,w");
  paste(over(`for i in 0..1 {\n${walls}\n}`), "n,e,s,w");
  const placed = `component part() {\n${walls}\n}\nplace part() as a at (0,0) rotate 90 mirror x`;
  paste(over(placed), "a.n,a.e,a.s,a.w");
  expect(hint(over(placed.replace("id=n ", "id=right-of ")))).toContain("<id>");
  expect(hint(over(`${placed}\nplace part() as b at (10000,0)`))).toContain("<id>");
});

it("takes endpoints after grid snapping and gives no invented or invalid list", () => {
  const gap = walls.replace("(0,5000) (0,0)", "(0,5000) (0,1)");
  paste(over(`grid 5\n${gap}`), "n,e,s,w");
  const notch = "wall id=dent exterior thickness 400 { (0,0) (1000,0) (1000,3000) (2000,3000) (2000,0) (6000,0) }";
  const bow =
    "wall id=a exterior thickness 200 { (0,0) (6000,5000) (6000,0) }\nwall id=b exterior thickness 200 { (6000,0) (0,5000) (0,0) }";
  for (const body of [
    `grid 1\n${gap}`,
    walls.replace("id=w ", ""),
    walls.replace("e exterior", "e partition"),
    walls.replace("(6000,0) }", "arc (6000,0) radius 5000 }"),
    walls.replace(north, notch),
    `${walls}\nwall id=branch exterior thickness 200 { (0,0) (2000,2000) }`,
    bow,
  ]) {
    expect(hint(over(body))).toBe("wall (<id>,<id>,…)");
  }
  expect(errors(plan(`${walls.replace(north, notch)}\n${line} wall (dent,e,s,w)`)).map((d) => d.code)).toEqual([
    "E_ROOF_SELF_INTERSECT",
  ]);
  expect(errors(over(closed))).toEqual([]);
  expect(hint(over(walls).replace("overhang 400", "overhang 33554432"))).toContain("<id>");
});

it("never prints a partial list or hides a duplicate id", () => {
  const named = (size: number) => over(walls.replace("id=n ", `id=${"n".repeat(size)} `));
  paste(named(250), `${"n".repeat(250)},e,s,w`);
  for (const size of [251, 60_000]) expect(hint(named(size))).toBe("wall (<id>,<id>,…)");
  const ds = errors(over(walls.replace("id=e ", "id=n ")));
  expect(ds.map((d) => d.code)).toEqual(["E_DUP_ID", "E_ROOF_AMBIGUOUS"]);
  expect(ds[1]!.message).toContain("wall (<id>,<id>,…)");
});

it("keeps the inferred outer wall of a courtyard from rooms", () => {
  const court = `room id=n at (0,0) size 9000x3000 label ""
room id=s at (0,6000) size 9000x3000 label "南"
room id=w at (0,3000) size 3000x3000
room id=e at (6000,3000) size 3000x3000
outdoor patio at (3000,3000) size 3000x3000
walls from rooms exterior 200 partition 100`;
  expect(errors(over(court))).toEqual([]);
  const derived = over(`component box() {
  room id=a at (0,0) size 6000x4000
  walls from rooms exterior 200 partition 100
}
place box() as one at (0,0)
place box() as two at (8000,0)`);
  expect(ambiguous(derived)).toContain("the exterior wall derived from the rooms");
  expect(ambiguous(derived)).not.toContain("wall (");
  expect(errors(derived)[0]!.message).not.toMatch(/one\.|two\.|exterior#/);
});

// Resolve the same parsed storey each time. Vary only the steps already spent
// downstairs, relative to the last step that fits the full suggestion.
function atLimit(src: string) {
  const parsed = parse(src);
  expect(parsed.diagnostics).toEqual([]);
  const read = (stepsBefore: number) => {
    const { diagnostics, ir } = resolveImpl(parsed.plan!, undefined, undefined, { stepsBefore });
    const voids = ir.elements.filter((e) => e.kind === "void").length;
    return { ...stepsOf(ir), codes: diagnostics.map((d) => d.code), message: diagnostics[0]!.message, voids };
  };
  const start = MAX_EVAL_STEPS - read(0).used;
  return (extra: number) => read(start + extra);
}

it("yields the wall trial, then the scan, before spending the roof diagnostic's steps", () => {
  const read = atLimit(over(walls));
  const trial = 8192;
  const scan = 4;
  const codes = ["E_ROOF_AMBIGUOUS"];
  const full = read(0);
  expect(full).toMatchObject({ codes, used: MAX_EVAL_STEPS, advice: scan + trial });
  expect(full.message).toContain("wall (n,e,s,w)");
  const short = read(1);
  expect(short).toMatchObject({ codes, used: MAX_EVAL_STEPS - trial + 1, advice: scan });
  expect(short.message).toContain("wall (<id>,<id>,…)");
  expect(short.message).not.toContain("`id=`");
  expect(read(trial)).toMatchObject({ codes, used: MAX_EVAL_STEPS, advice: scan });
  const bare = read(trial + 1);
  expect(bare.codes).toEqual(codes);
  expect(bare.advice).toBeUndefined();
  expect(bare.message).not.toContain("wall (");
  expect(read(trial + scan)).toMatchObject({ codes, used: MAX_EVAL_STEPS });
  expect(read(trial + scan + 1).codes).toEqual(["E_STEP_LIMIT"]);
});

it("pays for the elements resolved after the roof before offering the list", () => {
  const read = atLimit(plan(`${walls}\n${line}\nfor i in 0..256 { void at (i * 100,0) size 50x50 }`));
  const kept = { codes: ["E_ROOF_AMBIGUOUS"], voids: 256 };
  const full = read(0);
  expect(full).toMatchObject({ ...kept, used: MAX_EVAL_STEPS, advice: 8196 });
  expect(full.message).toContain("wall (n,e,s,w)");
  const short = read(1);
  expect(short).toMatchObject({ ...kept, used: MAX_EVAL_STEPS - 8191, advice: 4 });
  expect(short.message).toContain("wall (<id>,<id>,…)");
  const bare = read(8193);
  expect(bare).toMatchObject(kept);
  expect(bare.advice).toBeUndefined();
  expect(bare.message).not.toContain("wall (");
  expect(read(8196)).toMatchObject({ ...kept, used: MAX_EVAL_STEPS });
  expect(read(8197).codes).toContain("E_STEP_LIMIT");
});

it("protects the refusal from the closed-wall preview and the named-wall scan too", () => {
  const closedAt = atLimit(over(`${closed}\n${shed}`));
  expect(closedAt(0).message).toContain('"main", "shed"');
  expect(closedAt(1).codes).toEqual(["E_ROOF_AMBIGUOUS"]);
  expect(closedAt(1).message).not.toContain('"main", "shed"');
  const namedAt = atLimit(plan(`${walls}\n${line} wall n`));
  expect(namedAt(0).message).toContain("wall (");
  expect(namedAt(1).codes).toEqual(["E_ROOF_WALL"]);
  expect(namedAt(1).message).not.toContain("wall (");
});

it("keeps the refusal when the plan runs out of advice or a single walk is too large", () => {
  const repeated = errors(plan(`${walls}\n${(line + "\n").repeat(40)}`));
  expect(repeated.map((d) => d.code)).toEqual(Array(40).fill("E_ROOF_AMBIGUOUS"));
  expect(repeated[0]!.message).toContain("wall (n,e,s,w)");
  expect(repeated[39]!.message).toContain("wall (<id>,<id>,…)");
  // Splitting a straight run costs pairs in the wall check, but only four corners
  // remain after offset. The 123-edge wall loop alone costs 7,503 pairs.
  const split = (length: number) => {
    const path = Array.from({ length }, (_, i) => `(${(i * 6000) / length},0)`).join(" ");
    return walls.replace("(0,0) (6000,0)", `${path} (6000,0)`);
  };
  paste(over(split(100)), "n,e,s,w");
  const long = split(120);
  expect(hint(over(long))).toContain("<id>");
  expect(errors(plan(`${long}\n${line} wall (n,e,s,w)`))).toEqual([]);
});

it("distinguishes an open single host from a repeat, gap and non-exterior list member", () => {
  const refusal = (selector: string, body = walls) => {
    const ds = errors(plan(`${body}\n${line} wall ${selector}`));
    expect(ds.map((d) => d.code)).toEqual(["E_ROOF_WALL"]);
    return ds[0]!.message;
  };
  expect(refusal("n")).toContain("`close`");
  expect(refusal("n")).toContain("wall (");
  expect(refusal("(n,e,s,n)")).toContain("repeats member 1");
  expect(refusal("(n,s,e,w)")).toContain("endpoints and order");
  expect(refusal("(n,e,s,w)", walls.replace("e exterior", "e partition"))).toContain("open exterior wall");
});
