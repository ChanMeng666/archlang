/** Plans that export the same files can part at the next edit (AF146): what a source, a Plan JSON round trip and a tracing can each still tell. */
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { compile, resolvePlan, toDxf } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import * as tool from "../tools/editor-host/interchange/next-edit.mjs";

const { compareFiles, compareReturned, followOn, fromTracing, main, moveSide, read, report, throughPlanJson } = tool;
const dir = "tools/editor-host/interchange/";
const text = (name: string) => readFileSync(`${dir}${name}`, "utf8").replaceAll("\r\n", "\n");
type Json = any;

// The five drafts: A centred, B 3000 from the west end, C is A with a taller north wall. D and E widen A and B.
const A = text("centred.arch");
const B = text("from-start.arch");
const C = text("taller.arch");
const rooms = { A: text("room-centred.arch"), B: text("room-from-start.arch") };
const traced = JSON.parse(text("traced.json"));

const edit = (record: Json, change: (copy: Json) => void) => {
  const copy = structuredClone(record);
  change(copy);
  return copy;
};
/** The window's centre, read from the compiler and not from the tool under test. */
const centre = (source: string, id = "W1") => {
  const { ir, diagnostics } = resolvePlan(source);
  expect(diagnostics, source).toEqual([]);
  const { x, y } = (ir!.elements as Json[]).find((e) => e.id === id).at;
  return [x, y];
};
const status = (rows: Json[], object: string, property: string) =>
  rows.find((r) => r.object === object && r.property === property)?.status;
const next = (part: Json, side: string) => part.next.find((n: Json) => n.side === side).openings[0];
const swap = (source: string, from: string, to: string) => {
  expect(source.split(from).length, from).toBe(2);
  return source.replace(from, to);
};

afterEach(() => {
  vi.doUnmock("pdfkit");
  vi.doUnmock("@resvg/resvg-js");
});

it("finds the same four files for the two placements and for a taller wall", async () => {
  const same = { svg: { status: "same" }, dxf: { status: "same" }, png: { status: "same" }, pdf: { status: "same" } };
  expect(await compareFiles(A, B)).toEqual(same);
  expect(await compareFiles(A, C)).toEqual(same);
  expect(compile(A).svg).toBe(compile(B).svg);
  // A control: an edit that shows on the plan is seen in every format.
  const moved = await compareFiles(A, swap(B, "at 3000", "at 2900"));
  expect(Object.values(moved).map((f: Json) => f.status)).toEqual(Array(4).fill("different"));
});

it("reports the taller wall although nothing on the sheet changed", async () => {
  const { walls } = await report(A, C, 8000, undefined, {});
  expect(walls).toMatchObject({ impactChanged: 0, wallsUnchanged: false });
  const row = walls.rows.find((r: Json) => r.before[0].id === "north");
  expect(row.value).toMatchObject([{ field: "height", before: { mm: 2700 }, after: { mm: 3000 }, deltaMm: 300 }]);
  // One face of the wall: 6000 × 300 mm.
  expect((row.value[0].deltaMm * row.after[0].line.lengthMm) / 1e6).toBe(1.8);
});

it.each([
  ["four walls", A, B],
  ["a room's edge", rooms.A, rooms.B],
])("works out the next centre from the source on %s", (_name, centred, fromStart) => {
  for (const [source, east, west] of [
    [centred, 4000, 2000],
    [fromStart, 3000, 1000],
  ] as const) {
    const part = followOn(source, 8000).source;
    expect(next(part, "east")).toEqual({ id: "W1", expected: [east, 0], got: [east, 0], agrees: true });
    expect(next(part, "west")).toEqual({ id: "W1", expected: [west, 0], got: [west, 0], agrees: true });
    expect(centre(moveSide(read(source), "east", 8000).source)).toEqual([east, 0]);
    expect(centre(moveSide(read(source), "west", -2000).source)).toEqual([west, 0]);
  }
});

it("keeps the reason through Plan JSON when a room's edge holds the window", () => {
  for (const [source, east] of [
    [rooms.A, 4000],
    [rooms.B, 3000],
  ] as const) {
    const { planJson } = followOn(source, 8000);
    expect(status(planJson.properties, "W1", "position follows")).toBe("kept");
    expect(planJson.next.map((n: Json) => n.openings[0].agrees)).toEqual([true, true]);
    expect(centre(moveSide(read(planJson.source), "east", 8000).source)).toEqual([east, 0]);
  }
});

// What Plan JSON carries for a wall's opening may improve. Hold the report to what the returned plan does, not to a loss.
it("says of an explicit wall only what the returned plan then does", () => {
  for (const source of [A, B, C]) {
    const { planJson, source: original } = followOn(source, 8000);
    const kept = status(planJson.properties, "W1", "position follows") === "kept";
    const want = [next(original, "east").expected, next(original, "west").expected];
    const back = read(planJson.source);
    const got = [centre(moveSide(back, "east", 8000).source), centre(moveSide(back, "west", -2000).source)];
    expect(planJson.next.map((n: Json) => n.openings[0].got)).toEqual(got);
    expect(kept, planJson.source).toBe(JSON.stringify(got) === JSON.stringify(want));
    // A height counts as stated only where the returned text states it on that wall.
    for (const id of ["north", "east", "south", "west"]) {
      const line = (s: string) => s.split("\n").find((l) => l.includes(`wall id=${id} `))!;
      const [was, is] = [line(source), line(planJson.source)].map((l) => / height (\d+)/.exec(l)?.[1]);
      const want = is === undefined ? "not expressed" : is === was ? "kept" : was ? "changed" : "number only";
      const plan = / {2}height (\d+)/.test(planJson.source);
      if (is !== undefined || !plan) expect(status(planJson.properties, id, "height"), id).toBe(want);
    }
  }
});

it("tells a kept reason from a number in returned plans written by hand", () => {
  const follows = (source: string, returned: string) =>
    status(compareReturned(source, returned), "W1", "position follows");
  const number = swap(A, "on north at center", "at (3000,0)");
  expect(follows(A, A)).toBe("kept");
  expect(follows(A, number)).toBe("number only");
  expect(follows(B, number)).toBe("number only");
  expect(follows(A, B)).toBe("changed");
  // The same end, named from a wall drawn the other way round.
  const turned = swap(swap(B, "{ (0,0) (6000,0) }", "{ (6000,0) (0,0) }"), "from start", "from end");
  expect(follows(B, turned)).toBe("kept");
  expect(follows(B, swap(B, "from start", "from end"))).toBe("changed");
  // No reason in the source, so there is none to lose or keep.
  expect(follows(number, number)).toBe("cannot tell");
  expect(follows(number, A)).toBe("cannot tell");
});

it("reads a plan with imports through the world it is given, and moves only its own text", () => {
  const files = (body: string) => ({ read: (path: string) => (path === "lib.arch" ? body : null) });
  const plan = swap(rooms.A, "  scale 1:50\n", '  scale 1:50\n  import "lib.arch": part\n').replace(
    /\}\s*$/,
    "  place part() as p at (1000,2500)\n}\n",
  );
  const desk = files('plan "L" { component part() { furniture desk at (0,0) size 1400x700 } }');
  expect(moveSide(read(plan, desk), "east", 8000).openings.get("W1").centre).toEqual([4000, 0]);
  expect(() => read(plan)).toThrow("does not resolve");
  const room = files('plan "L" { component part() { room id=store at (0,0) size 1000x1000 } }');
  expect(() => read(plan, room)).toThrow();
});

it("does not let a coordinate that happens to be right pass for a distance", () => {
  const plan = followOn(swap(B, "W1 on north at 3000 from start", "W1 at (3000,0)"), 8000);
  expect(next(plan.source, "east")).toEqual({ id: "W1", expected: null, got: [3000, 0], agrees: null });
  expect(
    status(compareReturned(B, swap(B, "on north at 3000 from start", "at (3000,0)")), "W1", "position follows"),
  ).toBe("number only");
  const number = moveSide(read(swap(B, "on north at 3000 from start", "at (3000,0)")), "east", 8000);
  // 3000 is also the right answer for the east side. Moving the west side separates them.
  expect(centre(number.source)).toEqual(next(followOn(B, 8000).source, "east").expected);
  const west = moveSide(read(swap(B, "on north at 3000 from start", "at (3000,0)")), "west", -2000);
  expect(centre(west.source)).not.toEqual(next(followOn(B, 8000).source, "west").expected);
});

it("lists every change and absence in a returned plan", () => {
  const rows = (returned: string, source = C) => compareReturned(source, returned);
  const bare = (r: string) => swap(C, "height 3000 ", r);
  expect(status(rows(bare("")), "north", "height")).toBe("not expressed");
  expect(status(rows(bare("height 2700 ")), "north", "height")).toBe("changed");
  expect(status(rows(C, bare("")), "north", "height")).toBe("number only");
  expect(status(rows(swap(C, "width 1200", "width 1300")), "W1", "width")).toBe("changed");
  expect(status(rows(swap(C, "width 1200", "width 1200 sill 900")), "W1", "sill")).toBe("number only");
  expect(status(rows(C, swap(C, "width 1200", "width 1200 sill 900")), "W1", "sill")).toBe("not expressed");
  expect(status(rows(swap(C, "id=W1", "id=W2")), "W1", "opening")).toBe("not expressed");
  expect(status(rows(swap(C, "id=W1", "id=W2")), "W2", "opening")).toBe("changed");
  expect(status(rows(moveSide(read(C), "east", 8000).source), "plan", "width")).toBe("changed");
  const thick = swap(C, "id=east exterior thickness 200", "id=east exterior thickness 240");
  expect(status(rows(thick), "east", "thickness")).toBe("changed");
});

it("never says what a traced window follows, and keeps its numbers as numbers", () => {
  for (const source of [A, B]) {
    const { properties, next: moves } = fromTracing(traced, source, 8000);
    expect(status(properties, "W1", "position follows")).toBe("cannot tell");
    for (const property of ["centre", "width"]) expect(status(properties, "W1", property)).toBe("number only");
    for (const property of ["width", "depth"]) expect(status(properties, "plan", property)).toBe("number only");
    expect(status(properties, "walls", "height")).toBe("not expressed");
    expect(moves.map((n: Json) => n.openings[0].got)).toEqual([null, null]);
  }
  // The record says what the DXF file holds: the window block stands at 3000 and its cut is 1200 wide.
  const dxf = toDxf(compile(A).scene!).replaceAll("\r", "");
  expect(dxf).toContain("\nWINDOW-1200\n10\n3000\n20\n0\n");
});

it("withdraws every traced number when the sheet has no scale, or one that does not fit", () => {
  const cases: [string, (r: Json) => void][] = [
    ["scale missing", (r) => delete r.views[0].scale],
    [
      "1:100 is not the 1000mm",
      (r) => {
        r.views[0].scale = 100;
      },
    ],
    [
      "mirrored",
      (r) => {
        r.views[0].mirrored = true;
      },
    ],
  ];
  for (const [reason, change] of cases) {
    const { properties } = fromTracing(edit(traced, change), A, 8000);
    const measured = properties.filter((r: Json) => !["sill", "head", "height"].includes(r.property));
    expect(measured.map((r: Json) => [r.status, r.received])).toEqual(Array(6).fill(["cannot tell", null]));
    for (const r of measured) expect(r.reason).toContain(reason);
  }
});

it("compares a traced note and a wrong measurement with the source", () => {
  const noted = edit(traced, (r) => {
    r.views.push({ ...r.views[0], id: "key", kind: "legend" });
    r.legend = { view: "key", symbols: { CL: "centred on wall" } };
    r.basis.push({ opening: "W1", level: 1, view: "plan", on: "north", symbol: "CL" });
  });
  const centred = fromTracing(noted, A, 8000);
  expect(status(centred.properties, "W1", "position follows")).toBe("kept");
  expect(next(centred, "east")).toMatchObject({ got: [4000, 0], agrees: true });
  const other = fromTracing(noted, B, 8000);
  expect(status(other.properties, "W1", "position follows")).toBe("changed");
  expect(next(other, "east")).toMatchObject({ got: [4000, 0], agrees: false });
  const wide = fromTracing(
    edit(traced, (r) => {
      r.openings[0].width = "1300mm";
    }),
    A,
    8000,
  );
  expect(status(wide.properties, "W1", "width")).toBe("changed");
  const renamed = edit(traced, (r) => {
    r.openings[0].id = "W9";
  });
  expect(status(fromTracing(renamed, A, 8000).properties, "W1", "centre")).toBe("not expressed");
});

const notedFrom = (parts: string[], centreAt: string) =>
  edit(traced, (r) => {
    r.views.push({ ...r.views[0], id: "key", kind: "legend" });
    r.legend = { view: "key", symbols: { DIM: "distance from wall end" } };
    r.openings[0].centre[0] = centreAt;
    r.basis.push({
      opening: "W1",
      level: 1,
      view: "plan",
      on: "north",
      symbol: "DIM",
      from: { end: "west", point: ["0mm", "0mm"] },
      to: "centre",
      parts,
    });
  });

it("calls a distance in feet the same distance after rounding", () => {
  // 11 ft is 3352.8 mm and the plan reads 3353. The others lie on and just beside a half millimetre.
  for (const length of ["11ft", "122.5in", "122.4999in", "122.5001in"]) {
    const source = swap(B, "at 3000", `at ${length}`);
    const report = fromTracing(notedFrom([length], length), source, 8000);
    expect(status(report.properties, "W1", "position follows"), length).toBe("kept");
    expect(report.next.map((n: Json) => n.openings[0].agrees)).toEqual([true, true]);
  }
  for (const [length, want, agrees] of [
    ["3001mm", "kept", true],
    ["2999mm", "kept", true],
    ["3001.01mm", "changed", false],
    ["2998.99mm", "changed", false],
  ] as const) {
    const report = fromTracing(notedFrom([length], length), B, 8000);
    expect(status(report.properties, "W1", "position follows"), length).toBe(want);
    expect(next(report, "east").agrees, length).toBe(agrees);
  }
});

it("does not call a form it cannot read a number", () => {
  const follows = (returned: string) =>
    compareReturned(A, returned).find((r: Json) => r.property === "position follows");
  const half = swap(A, "at center", "at 50%");
  expect(follows(half)).toMatchObject({ status: "cannot tell", reason: expect.stringContaining("not read here") });
  const named = swap(
    A,
    "  window id=W1 on north at center",
    "  let w = 6000\n  window id=W1 on north at w / 2 from start",
  );
  expect(follows(named).status).toBe("cannot tell");
  expect(status(compareReturned(half, half), "W1", "position follows")).toBe("cannot tell");
});

it("lists an opening that became another kind and one that only the tracing has", () => {
  const door = swap(A, "window id=W1", "door id=W1");
  expect(status(compareReturned(A, door), "W1", "kind")).toBe("changed");
  expect(status(compareReturned(A, A), "W1", "kind")).toBe("kept");
  expect(status(fromTracing(traced, door, 8000).properties, "W1", "kind")).toBe("changed");
  expect(status(fromTracing(traced, A, 8000).properties, "W1", "kind")).toBe("kept");
  const extra = edit(traced, (r) => r.openings.push({ ...r.openings[0], id: "W2", centre: ["5000mm", "0mm"] }));
  const row = fromTracing(extra, A, 8000).properties.find((r: Json) => r.object === "W2");
  expect(row).toMatchObject({ property: "opening", status: "changed", source: null, received: [5000, 0] });
  expect(row.reason).toContain("not in the source");
});

it("compares a traced kind with the source, and a barn door with a hinged one", () => {
  const [window, hinged] = [A, swap(A, "window id=W1", "door id=W1")];
  const barn = swap(hinged, "at center", "at center barn");
  const asDoor = edit(traced, (r) => {
    r.openings[0].kind = "barn door";
  });
  const traces = (record: Json, source: string) =>
    ["kind", "door type"].map((p) => status(fromTracing(record, source, 8000).properties, "W1", p));
  expect(traces(asDoor, barn)).toEqual(["kept", "kept"]);
  expect(traces(asDoor, hinged)).toEqual(["kept", "changed"]);
  expect(traces(asDoor, window)).toEqual(["changed", undefined]);
  expect(traces(traced, window)).toEqual(["kept", undefined]);
  expect(traces(traced, barn)).toEqual(["changed", undefined]);
  const returned = (a: string, b: string) => ["kind", "door type"].map((p) => status(compareReturned(a, b), "W1", p));
  expect(returned(barn, barn)).toEqual(["kept", "kept"]);
  expect(returned(barn, hinged)).toEqual(["kept", "changed"]);
  expect(returned(window, hinged)).toEqual(["changed", undefined]);
});

it("lists PNG as not run when its package is missing", async () => {
  vi.doMock("@resvg/resvg-js", () => {
    throw new Error("Cannot find package '@resvg/resvg-js'");
  });
  const files = await compareFiles(A, B);
  expect(files).toMatchObject({ svg: { status: "same" }, pdf: { status: "same" }, png: { status: "not run" } });
  expect(files.png.reason).toContain("resvg");
});

it("lists a format as not run when its package is missing", async () => {
  vi.doMock("pdfkit", () => {
    throw new Error("Cannot find package 'pdfkit'");
  });
  const files = await compareFiles(A, B);
  expect(files).toMatchObject({ svg: { status: "same" }, dxf: { status: "same" }, pdf: { status: "not run" } });
  expect(files.pdf.reason).toContain("pdfkit");
  const broken = await compareFiles(A, B, { svg: () => "", dxf: () => Promise.reject(new Error("disk full")) });
  expect(broken).toMatchObject({ svg: { status: "failed" }, dxf: { status: "failed", reason: "disk full" } });
});

it("refuses what it does not read instead of guessing", () => {
  const plan = (body: string) => swap(A, "  window id=W1 on north at center width 1200\n", body);
  const reasonOf = (body: string) => {
    const source = plan(body);
    return compareReturned(source, source).find((r: Json) => r.property === "position follows").reason;
  };
  expect(reasonOf("  window id=W1 on north at 50% width 1200\n")).toContain("not read here");
  // Half of `w` is a distance today and the middle tomorrow.
  expect(reasonOf("  let w = 6000\n  window id=W1 on north at w / 2 from start width 1200\n")).toContain("expression");
  expect(() => read(plan("  wall id=mid partition thickness 100 { (3000,0) (3000,4000) }\n"))).toThrow("four straight");
  expect(() => read('plan "P" {')).toThrow("does not resolve: E_");
  expect(() => read(" ".repeat(65_537))).toThrow("oversized");
  const many = Array.from({ length: 65 }, (_, i) => `  window id=V${i} on north at ${50 + i * 90} width 20\n`).join("");
  expect(() => read(plan(many))).toThrow("more than 64 openings");
  expect(() => followOn(A, 6000)).toThrow("wider");
  // The numbers of this plan are names, so there is no number to rewrite. The expected centre still stands.
  const named = A.replace("units mm", "units mm\n  let w = 6000").replaceAll("(6000,", "(w,");
  const [east] = followOn(named, 8000).source.next;
  expect(east.refused).toContain("cannot move the east side");
  expect(east.openings).toEqual([{ id: "W1", expected: [4000, 0], got: null, agrees: null }]);
});

it("reads openings on all four sides, whichever way a wall is drawn", () => {
  const four = `plan "P" {
  units mm
  paper A3 landscape
  scale 1:50
  wall id=n exterior thickness 200 { (7000,1000) (1000,1000) }
  wall id=e exterior thickness 200 { (7000,5000) (7000,1000) }
  wall id=s exterior thickness 200 { (1000,5000) (7000,5000) }
  wall id=w exterior thickness 200 { (1000,1000) (1000,5000) }
  window id=N on n at 2000 width 900
  window id=E on e at center width 900
  window id=S on s at 1500 from end width 900
  door id=D on w at 1200 from start width 900
}
`;
  const part = followOn(four, 9000).source;
  expect(part.next.map((m: Json) => m.openings.map((o: Json) => o.expected))).toEqual([
    [
      [8000, 1000],
      [10000, 3000],
      [8500, 5000],
      [1000, 2200],
    ],
    [
      [5000, 1000],
      [7000, 3000],
      [5500, 5000],
      [-2000, 2200],
    ],
  ]);
  for (const move of part.next) expect(move.openings.every((o: Json) => o.agrees)).toBe(true);
  // Every mapping the source gives is either kept by Plan JSON or not claimed.
  const { planJson } = followOn(four, 9000);
  for (const id of ["N", "E", "S", "D"]) {
    const kept = status(planJson.properties, id, "position follows") === "kept";
    const agrees = planJson.next.every((m: Json) => m.openings.find((o: Json) => o.id === id).agrees);
    if (kept) expect(agrees, id).toBe(true);
  }
});

it("reports a source whose returned plan cannot be redrawn", () => {
  expect(throughPlanJson(A).source).toContain("window id=W1");
  // A coordinate on a wall that moves away is left behind.
  const left = swap(A, "window id=W1 on north at center", "window id=W1 at (0,2000)");
  const [, west] = followOn(left, 8000).source.next;
  expect(west.refused).toBe("W1 stands off its wall");
  expect(west.openings[0]).toMatchObject({ got: null, agrees: null });
});

it("prints one report and refuses a bad request", async () => {
  const out = vi.fn();
  const err = vi.fn();
  const files = [`${dir}centred.arch`, `${dir}from-start.arch`];
  expect(await main([...files, "8000", `${dir}traced.json`], out, err)).toBe(0);
  const printed = JSON.parse(out.mock.calls[0]![0]);
  expect(printed.files.svg).toEqual({ status: "same" });
  expect(printed.drafts).toHaveLength(2);
  expect(printed.drafts[0].drawing.properties.length).toBeGreaterThan(5);
  expect(await main([...files, "8000"], out, err)).toBe(0);
  expect(JSON.parse(out.mock.calls[1]![0]).drafts[0].drawing.status).toBe("not run");
  for (const args of [files, [...files, "wide"], [...files, "8000", "a", "b"], ["none.arch", files[1]!, "8000"]])
    expect(await main(args, out, err)).toBe(1);
  expect(err).toHaveBeenCalledTimes(4);
  expect(out).toHaveBeenCalledTimes(2);
});
