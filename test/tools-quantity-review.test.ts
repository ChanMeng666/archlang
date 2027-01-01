/** Two traced records that draw the same plan (AF137): which window follows the wall, and when that stays pending. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compile, resolvePlan } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import { draft, load, main, nativeCentre, resize, review, solverControl } from "../tools/quantity-review/basis.mjs";

const dir = "tools/quantity-review/";
const centred = load(`${dir}centred.json`);
const west = load(`${dir}from-west.json`);
const points = load(`${dir}coordinates.json`);
type Json = any;

const edit = (record: Json, change: (copy: Json) => void) => {
  const copy = structuredClone(record);
  change(copy);
  return copy;
};
const openingOf = (record: Json, id = "W1") => draft(record).openings.find((o: Json) => o.id === id);
const elements = (source: string): Json[] => {
  const { diagnostics } = compile(source);
  expect(diagnostics, source).toEqual([]);
  return resolvePlan(source).levels![0]!.ir!.elements;
};
const find = (source: string, id: string) => elements(source).find((e) => e.id === id);
const centre = (source: string, id = "W1") => [find(source, id).at.x, find(source, id).at.y];

/** A mapping is withdrawn for this reason, and the draft still shows only the traced coordinate. */
function expectPending(record: Json, reason: string, id = "W1") {
  const row = openingOf(record, id);
  expect(row.status, reason).toBe("pending");
  expect(row.relation).toBeUndefined();
  expect(row.reasons.join("; ")).toContain(reason);
  const { source, unresolved } = draft(record);
  expect(unresolved.filter((u: Json) => u.object === id && u.property === "position follows")).not.toEqual([]);
  expect(row.statement).toMatch(/ at \(10ft,0\) /);
  expect(centre(source)).toEqual([3048, 0]);
}

it("draws the two explicit records the same and separates them when the room grows 5 ft east", () => {
  const report = review(centred, west, "25ft");
  expect(report.sameDrawing).toBe(true);
  const [a, b] = report.drafts;
  expect(compile(a.source).svg).toBe(compile(b.source).svg);
  expect(a.source).not.toBe(b.source);
  expect([centre(a.source), centre(b.source)]).toEqual([
    [3048, 0],
    [3048, 0],
  ]);
  // 20 ft = 6096, 25 ft = 7620. Half of that is 3810, 762 further east.
  expect([centre(a.next.source), centre(b.next.source)]).toEqual([
    [3810, 0],
    [3048, 0],
  ]);
  expect(a.next.openings[0]).toMatchObject({ id: "W1", nativeMm: [3810, 0], movedMm: [762, 0] });
  expect(b.next.openings[0]).toMatchObject({ id: "W1", nativeMm: [3048, 0], movedMm: [0, 0] });
  for (const { source, next } of [a, b]) {
    expect(next.wallsInPlace).toEqual(["westwall"]);
    expect(find(next.source, "westwall").points).toEqual(find(source, "westwall").points);
    expect([centre(source, "D1"), centre(next.source, "D1")]).toEqual([
      [0, 1524],
      [0, 1524],
    ]);
    expect(next.doors).toMatchObject([{ id: "D1", host: "westwall", status: "tracked", movedMm: [0, 0] }]);
    const roof = (s: string) =>
      elements(s)
        .find((e) => e.kind === "roof")
        .ring.map((p: Json) => p.x);
    // Half the 203 wall and the 305 overhang project past both sides.
    expect([Math.min(...roof(source)), Math.max(...roof(source))]).toEqual([-406.5, 6502.5]);
    expect([Math.min(...roof(next.source)), Math.max(...roof(next.source))]).toEqual([-406.5, 8026.5]);
  }
});

it("keeps the small plans in step with their records", () => {
  for (const [name, record] of Object.entries({ centred, "from-west": west, coordinates: points })) {
    expect(readFileSync(`${dir}${name}.arch`, "utf8").replaceAll("\r\n", "\n"), name).toBe(draft(record).source);
  }
});

it("does not call a window centred because its coordinate is the middle", () => {
  expectPending(points, "coordinates only");
  const report = review(centred, points, "25ft");
  expect(report.sameDrawing).toBe(true);
  expect(report.drafts[1].next.openings[0]).toEqual({ id: "W1", status: "pending", nativeMm: null });
  expect(report.drafts[1].unresolved).toContainEqual({
    object: "W1",
    property: "position follows",
    reason: "coordinates only, no note says what the opening follows",
  });
  // The entry has its own note, so the missing one does not spread to it.
  expect(openingOf(points, "D1").status).toBe("mapped");
});

it("marks a pending opening in the plan itself, in fixed words", () => {
  const mark = "# PENDING: traced coordinate only. What the next opening follows is not known.";
  const marked = (record: Json) => {
    const lines = draft(record)
      .source.split("\n")
      .map((line: string) => line.trim());
    return lines.flatMap((line: string, i: number) =>
      line.startsWith("#") ? [[line, lines[i + 1].split(" at ")[0]]] : [],
    );
  };
  expect(marked(points)).toEqual([[mark, "window id=W1"]]);
  expect(marked(centred)).toEqual([]);
  expect(marked(west)).toEqual([]);
  const rejected = edit(centred, (r) => {
    Object.assign(r.basis[0], { symbol: "NOTE", note: "W1 follows the sink" });
    r.basis.pop();
  });
  expect(marked(rejected)).toEqual([
    [mark, "window id=W1"],
    [mark, "door id=D1 barn"],
  ]);
  expect(draft(rejected).source).not.toContain("sink");
  // It is still there after the edit, which is when it matters.
  expect(resize(draft(points).source, "width", "25ft")).toContain(mark);
});

it("declines a lookalike of each explicit record", () => {
  // 10 ft from each end of a 20 ft wall looks centred. The two notes part company at 25 ft.
  const bothEnds = edit(west, (r) => {
    const east = { ...r.basis[0], from: { end: "east", point: ["20ft", "0ft"] }, parts: ["10ft"] };
    r.basis.push(east);
  });
  expectPending(bothEnds, "different relations");
  expectPending(
    edit(centred, (r) => r.basis.push(structuredClone(west.basis[0]))),
    "different relations",
  );
  // The sentence says centred, but on the wall across the room.
  expectPending(
    edit(centred, (r) => {
      r.basis[0].on = "southwall";
    }),
    "names southwall",
  );
  // Free text is carried along, never read.
  expectPending(
    edit(centred, (r) => {
      r.basis[0].symbol = "NOTE";
    }),
    "does not explain this symbol",
  );
  // Ten feet, but from the wall's outside face.
  expectPending(
    edit(west, (r) => {
      r.basis[0].from.point = ["0ft", "4in"];
    }),
    "starts away from the west end",
  );
  expectPending(
    edit(west, (r) => {
      r.basis[0].to = "jamb";
    }),
    "does not run to the centre",
  );
  expectPending(
    edit(west, (r) => {
      r.basis[0].parts = ["9ft11in"];
    }),
    "misses the traced centre",
  );
  // A repeated note is still one relation.
  expect(openingOf(edit(centred, (r) => r.basis.push(structuredClone(r.basis[0])))).status).toBe("mapped");
  const moved = openingOf(
    edit(centred, (r) => {
      r.openings[0].centre = ["9ft", "0ft"];
    }),
  );
  expect(moved).toMatchObject({ status: "pending", reasons: ["the traced centre is not the middle of the wall"] });
});

it("leaves the position pending after a legend and detail exchange", () => {
  for (const record of [centred, west]) {
    const scales = edit(record, (r) => {
      [r.views[1].scale, r.views[2].scale] = [r.views[2].scale, r.views[1].scale];
    });
    expectPending(scales, "detail: 5in on paper at 1:12 is not the 10ft written there");
    expectPending(scales, "legend: 1in on paper at 1:24 is not the 1ft written there");
    // One wrong scale is enough, whichever view has it.
    for (const view of [1, 2])
      expectPending(
        edit(record, (r) => {
          r.views[view].scale = 48;
        }),
        "on paper at 1:48",
      );
    const symbols = edit(record, (r) => {
      r.legend.symbols = { CL: "distance from wall end", DIM: "centred on wall" };
    });
    expectPending(symbols, "the legend says");
    expectPending(
      edit(record, (r) => {
        r.basis[0].view = "legend";
      }),
      "not on a plan or detail",
    );
  }
});

it("leaves a mirrored west end pending even though 10 ft fits from both ends", () => {
  expectPending(
    edit(west, (r) => {
      r.basis[0].from.point = ["20ft", "0ft"];
    }),
    "starts away from the west end",
  );
  expectPending(
    edit(west, (r) => {
      r.basis[0].from.end = "east";
    }),
    "starts away from the east end",
  );
  for (const record of [centred, west])
    expectPending(
      edit(record, (r) => {
        r.views[1].mirrored = true;
      }),
      "detail: mirrored view",
    );
  // If the plan itself is mirrored or its scale is wrong, no coordinate is safe to draw.
  for (const change of [
    (r: Json) => (r.views[0].mirrored = true),
    (r: Json) => (r.views[0].scale = 24),
    (r: Json) => (r.frame.x = "west"),
  ]) {
    const result = draft(edit(west, change));
    expect(result.source).toBeNull();
    expect(result.openings.map((o: Json) => o.status)).toEqual(["pending", "pending"]);
    expect(review(edit(west, change), centred, "25ft")).toMatchObject({
      sameDrawing: null,
      drafts: [{ next: null }, {}],
    });
  }
});

it("leaves the same number on another storey pending", () => {
  for (const record of [centred, west]) {
    expectPending(
      edit(record, (r) => {
        r.basis[0].level = 2;
      }),
      "another storey",
    );
    expectPending(
      edit(record, (r) => {
        r.views[1].level = 2;
      }),
      "drawn for storey 2",
    );
    // The symbols may mean something else on that storey's sheet.
    expectPending(
      edit(record, (r) => {
        r.views[2].level = 2;
      }),
      "legend: drawn for storey 2",
    );
    const upstairs = edit(record, (r) => r.openings.push({ ...r.openings[0], level: 2, centre: ["6ft", "0ft"] }));
    expectPending(upstairs, "another storey");
    expect(draft(upstairs).unresolved).toContainEqual({
      object: "W1",
      property: "opening",
      reason: "belongs to storey 2, not drawn",
    });
  }
  // A different number upstairs says nothing about W1.
  const other = edit(west, (r) => r.openings.push({ ...r.openings[0], id: "W2", level: 2 }));
  expect(openingOf(other).status).toBe("mapped");
});

it("keeps the imperial lengths and rounds a chain once", () => {
  const rows = (record: Json) => Object.fromEntries(draft(record).conversions.map((c: Json) => [c.where, c]));
  expect(rows(west)["shell.thickness"]).toEqual({
    where: "shell.thickness",
    written: ["8in"],
    literal: "8in",
    exactMm: 203.2,
    mm: 203,
    residualMm: -0.2,
  });
  expect(rows(west)["D1.width"]).toMatchObject({ written: ["3ft"], exactMm: 914.4, mm: 914, residualMm: -0.4 });
  // 9 ft is 2743.2, read as 2743. Twelve separate 25s make 300, so the window would land 5 mm short.
  expect(west.basis[0].parts).toEqual(["9ft", ...Array(12).fill("1in")]);
  expect(rows(west)["W1.from west"]).toMatchObject({
    written: west.basis[0].parts,
    literal: "120in",
    exactMm: 3048,
    mm: 3048,
    residualMm: 0,
    roundedSeparately: { mm: 3043, residualMm: -5 },
  });
  const foot = (parts: string[]) =>
    rows(
      edit(west, (r) => {
        r.openings[1].centre = ["0ft", "2ft"];
        r.basis[1].parts = ["1ft", ...parts];
      }),
    )["D1.from north"];
  expect(foot(["1ft"])).toMatchObject({ literal: "24in", exactMm: 609.6, mm: 610, residualMm: 0.4 });
  expect(foot(Array(12).fill("1in"))).toMatchObject({
    literal: "24in",
    exactMm: 609.6,
    mm: 610,
    roundedSeparately: { mm: 605, residualMm: -4.6 },
  });
  const metric = edit(west, (r) => {
    r.shell.overhang = "304.8mm";
  });
  expect(rows(metric)["shell.overhang"]).toMatchObject({ exactMm: 304.8, mm: 304.8, residualMm: 0 });
  const mixed = edit(west, (r) => {
    r.basis[0].parts = ["9ft", "304.8mm"];
  });
  expect(() => draft(mixed)).toThrow("mixed units");
});

// Put the window on each side, draw that wall both ways and name either end.
const sides = {
  northwall: { axis: 0, ends: { west: ["0ft", "0ft"], east: ["20ft", "0ft"] } },
  eastwall: { axis: 1, ends: { north: ["20ft", "0ft"], south: ["20ft", "15ft"] } },
  southwall: { axis: 0, ends: { west: ["0ft", "15ft"], east: ["20ft", "15ft"] } },
  westwall: { axis: 1, ends: { north: ["0ft", "0ft"], south: ["0ft", "15ft"] } },
} as const;
const mm = (length: string) => Number(length.replace("ft", "")) * 304.8;

function* turned(): Generator<{ name: string; record: Json; end?: string; wall: string; axis: 0 | 1 }> {
  for (const [wall, { axis, ends }] of Object.entries(sides))
    for (const reversed of [false, true])
      for (const end of [undefined, ...Object.keys(ends)]) {
        const record = edit(centred, (r) => {
          r.openings = [r.openings[0]];
          r.basis = [{ ...r.basis[0], on: wall }];
          const host = r.walls.find((w: Json) => w.id === wall);
          if (reversed) [host.from, host.to] = [host.to, host.from];
          const point: string[] = [...Object.values(ends)[0]!];
          point[axis] = axis ? "7.5ft" : "10ft";
          Object.assign(r.openings[0], { wall, centre: point });
          if (end) {
            const from = { end, point: ends[end as keyof typeof ends] };
            r.basis[0] = { ...r.basis[0], symbol: "DIM", from, to: "centre", parts: [axis ? "7.5ft" : "10ft"] };
          }
        });
        yield { name: `${wall} ${reversed ? "reversed" : "forward"} ${end ?? "centred"}`, record, end, wall, axis };
      }
}

/** Measure from the wall itself: the far end of the named side, or equal runs on both sides. */
function expectFollows(list: Json[], prefix: string, c: { end?: string; wall: string; axis: 0 | 1; name: string }) {
  const [host, window] = [c.wall, "W1"].map((id) => list.find((e) => e.id === prefix + id));
  const neighbour = { north: "northwall", south: "southwall", west: "westwall", east: "eastwall" };
  const reach = (p: Json) => Math.abs(p.x - window.at.x) + Math.abs(p.y - window.at.y);
  const [a, b] = host.points.map(reach);
  if (!c.end) return expect(a, c.name).toBe(b);
  const other = list.find((e) => e.id === prefix + neighbour[c.end as keyof typeof neighbour]);
  const shared = host.points.find((p: Json) => other.points.some((q: Json) => p.x === q.x && p.y === q.y));
  expect(reach(shared), c.name).toBe(c.axis ? 2286 : 3048);
}

it("maps every side, both drawing directions and both ends, before and after a resize", () => {
  let count = 0;
  for (const c of turned()) {
    const result = draft(c.record);
    expect(result.openings[0].status, c.name).toBe("mapped");
    const larger = resize(resize(result.source, "width", "25ft"), "depth", "19ft");
    for (const [source, width, depth] of [
      [result.source, "20ft", "15ft"],
      [larger, "25ft", "19ft"],
    ]) {
      expectFollows(elements(source), "", c);
      const units = { width: mm(width) * 100_000, depth: mm(depth) * 100_000 };
      const native = nativeCentre(result.openings[0].relation, c.record.openings[0], c.record, units);
      for (const [i, value] of centre(source).entries())
        expect(Math.abs(value - native[i] / 100_000), c.name).toBeLessThanOrEqual(1);
    }
    count++;
  }
  expect(count).toBe(24);
});

it("keeps each written relation inside a turned or mirrored component", () => {
  let count = 0;
  for (const c of turned()) {
    const { source } = draft(c.record);
    const body = source
      .split("\n")
      .filter((line: string) => /^ {4}(wall|window) /.test(line))
      .join("\n");
    for (const turn of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"]) {
      const placed = `plan "Turned" {
  units mm
  component shed(width, depth) {
${body}
  }
  level 1 {
    place shed(25ft, 19ft) as p at (1000,2000) ${turn}
  }
}`;
      expectFollows(elements(placed), "p.", { ...c, name: `${c.name} ${turn}` });
      count++;
    }
  }
  expect(count).toBe(144);
}, 30_000);

it("shows the same gap in the solver example, which both native paths accept", () => {
  const { nativeCentres, deeperBy2000 } = solverControl();
  for (const at of Object.values(nativeCentres)) expect(at).toEqual([5000, 4000]);
  expect(Object.keys(nativeCentres)).toHaveLength(4);
  // 10000 / 2 follows the partition. The offset copied from the host stays where it was.
  expect(deeperBy2000).toEqual({ source: 5000, converted: 4000 });
});

it("prints one report and fails on bad arguments or a narrower room", () => {
  const out = vi.fn();
  const err = vi.fn();
  const files = [`${dir}centred.json`, `${dir}from-west.json`];
  expect(main([...files, "25ft"], out, err)).toBe(0);
  expect(err).not.toHaveBeenCalled();
  expect(Buffer.byteLength(out.mock.calls[0]![0])).toBeLessThan(20_000);
  expect(JSON.parse(out.mock.calls[0]![0])).toMatchObject({ sameDrawing: true, solverControl: { deeperBy2000: {} } });
  for (const [args, message] of [
    [files, "usage"],
    [[...files, "25ft", "more"], "usage"],
    [[...files, "19ft"], "wider room"],
    [[...files, "20ft"], "wider room"],
    [[...files, "240in"], "wider room"],
    [[...files, "25"], "expected ft, in or mm"],
  ] as const) {
    err.mockClear();
    expect(main([...args], out, err)).toBe(1);
    expect(err.mock.calls[0]![0]).toContain(message);
  }
  expect(out).toHaveBeenCalledTimes(1);
});

it("stops on fields it does not read and on oversized records", () => {
  const broken = (change: (r: Json) => void) => () => draft(edit(west, change));
  expect(broken((r) => (r.openings[0].sill = "3ft"))).toThrow("unsupported field on opening: sill");
  expect(broken((r) => delete r.views[1].scale)).toThrow("view.scale missing");
  expect(broken((r) => delete r.frame)).toThrow("record.frame missing");
  expect(broken((r) => (r.basis[0].opening = "W9"))).toThrow("unknown opening W9");
  expect(broken((r) => (r.openings[0].width = 1200))).toThrow("missing or long length");
  expect(broken((r) => (r.openings[1].id = "W1"))).toThrow("duplicate id");
  expect(broken((r) => (r.openings[1].id = "northwall"))).toThrow("duplicate id");
  expect(broken((r) => (r.project = 'x" { room'))).toThrow("unsupported project");
  expect(broken((r) => (r.walls[0].to = "se"))).toThrow("neighbouring corners");
  expect(broken((r) => (r.basis[0].parts = Array(65).fill("1in")))).toThrow("1 to 64");
  expect(broken((r) => (r.basis = Array(17).fill(r.basis[1])))).toThrow("expected 0 to 16");
  expect(broken((r) => (r.basis[0].note = "a".repeat(60_000)))).toThrow("record too large");
  // A storey written as text used to drop the window and still exit 0.
  expect(broken((r) => (r.openings[0].level = "1"))).toThrow("W1.level: expected a whole number");
  expect(broken((r) => (r.openings[0].level = 1.5))).toThrow("W1.level: expected a whole number");
  expect(broken((r) => (r.basis[0].level = "1"))).toThrow("basis.level: expected a whole number");
  expect(broken((r) => (r.views[2].level = null))).toThrow("legend.level: expected a whole number");
  expect(broken((r) => (r.frame.level = "1"))).toThrow("frame.level: expected a whole number");
  // Lengths are written into the source, so refuse extra text by field before that.
  const injected = "8in { (0,0) (9,0) } #";
  for (const key of ["width", "depth", "thickness", "overhang"])
    expect(broken((r) => (r.shell[key] = injected))).toThrow(`shell.${key}: expected ft, in or mm`);
  expect(broken((r) => (r.openings[0].width = injected))).toThrow("W1.width: expected ft, in or mm");
  expect(broken((r) => (r.openings[0].centre[0] = injected))).toThrow("W1.centre: expected ft, in or mm");
  const named = draft(edit(west, (r) => Object.assign(r, { project: "花园工坊", revision: "" })));
  expect(centre(named.source)).toEqual([3048, 0]);
});
