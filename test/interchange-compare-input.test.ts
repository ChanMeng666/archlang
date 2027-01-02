/** A draft made from a sheet, held against the sheet (AF147): every way the comparison could report all right when it is not. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compile, planToJson } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import * as tool from "../tools/editor-host/interchange/compare-input.mjs";

const { compareInput, main } = tool;
type Json = any;
const dir = "tools/editor-host/interchange/";
const text = (name: string) => readFileSync(`${dir}${name}`, "utf8").replaceAll("\r\n", "\n");
const survey: Json = JSON.parse(text("survey.json"));
const good = text("corrected.arch");

const edit = (change: (copy: Json) => void, from: Json = survey) => {
  const copy = structuredClone(from);
  change(copy);
  return copy;
};
const swap = (source: string, from: string, to: string) => {
  expect(source.split(from).length, from).toBe(2);
  return source.replace(from, to);
};
const object = (report: Json, id: string) => report.objects.find((o: Json) => o.object === id);
const row = (report: Json, id: string, property: string) =>
  object(report, id).properties.find((p: Json) => p.property === property);
const view = (s: Json, id = "plan") => s.views.find((v: Json) => v.id === id);
const reading = (s: Json, id: string) => s.readings.find((r: Json) => r.id === id);
const asked = (s: Json, id: string) => s.checklist.objects.find((o: Json) => o.object === id);
const statement = (s: Json, id: string) => s.evidence.statements.find((x: Json) => x.id === id);
/** Nothing is compared as all right, and the report says why in these words. */
const held = (s: Json, draft: string | null, why: string) => {
  const report = compareInput(s, draft);
  expect(report.coverage.complete, why).toBe(false);
  expect(report.coverage.reasons.join("\n")).toContain(why);
  return report;
};
const windows = "  window id=W2 on south at 4000 from end width 900\n";

it("reports full coverage only for the draft that has everything", () => {
  const report = compareInput(survey, good);
  expect(report.coverage).toMatchObject({ complete: true, reasons: [], total: 6, listed: 6, agreed: 6 });
  expect(report.coverage.properties).toEqual({ asked: 13, checked: 13, kept: 13 });
  // Each answer can be followed back to the place it was read.
  expect(row(report, "W1", "centre").originals).toEqual([
    {
      ...{ by: "measured", reading: "W1-centre", sheet: "A-1", revision: "P1", at: "north wall" },
      ...{ view: "plan", layer: "A-GLAZ", points: [[100, 30]], unit: "mm", mmPerUnit: 50, turnDeg: 0, y: "down" },
      mm: [[3000, 0]],
    },
  ]);
});

it("finds a window 300 mm off and a missing one in a draft that compiles without a warning", () => {
  const report = compareInput(survey, text("recognised.json"), true);
  expect(report.draft.diagnostics).toEqual({});
  expect(row(report, "W1", "centre")).toMatchObject({ status: "changed", offMm: 300, draft: [[3300, 0]] });
  expect(row(report, "W1", "width")).toMatchObject({ status: "kept", checked: true });
  expect(object(report, "W2").match).toBe("not in the draft");
  expect(row(report, "W2", "centre").originals[0]).toMatchObject({ sheet: "A-1", mm: [[4000, 4000]] });
  expect(report.coverage).toMatchObject({ complete: false, agreed: 3 });
});

it("calls a distance exactly at the tolerance the same and one just past it different", () => {
  for (const [x, status] of [
    [3005, "kept"],
    [2995, "kept"],
    [3005.01, "changed"],
    [2994.99, "changed"],
  ] as const)
    expect(row(compareInput(survey, swap(good, "on north at center", `at (${x},0)`)), "W1", "centre").status).toBe(
      status,
    );
});

it("does not report full coverage when the list itself is short, open or taken from the draft", () => {
  const list = (change: (c: Json) => void) => edit((s) => change(s.checklist));
  held(
    list((c) => {
      c.total = null;
    }),
    good,
    "nobody said how many",
  );
  held(
    list((c) => {
      c.total = 7;
    }),
    good,
    "names 6 of 7",
  );
  held(
    list((c) => {
      c.from = "draft";
    }),
    good,
    "made from the draft",
  );
  // The second window is missing from the list as well as from the draft. The sheet still shows it.
  const short = list((c) => {
    c.objects.pop();
    c.total = 5;
  });
  const report = held(short, good.replace(windows, ""), "read on the originals are not on the checklist");
  expect(report.notOnList.originals).toEqual(["W2"]);
});

it("lists what the draft has and nobody asked for", () => {
  const extra = swap(
    good,
    windows,
    `${windows}  window id=W3 on east at center width 600\n  door on west at center width 900\n`,
  );
  const report = held(survey, extra, "1 elements of the draft are not on the checklist");
  expect(report.notOnList.draft).toEqual([{ kind: "window", level: null, element: "W3" }]);
  expect(report.notLookedAt.draft).toEqual({ "door on storey 1": 1 });
});

it("does not let two windows share one in the draft, or one stand for two", () => {
  const one = good.replace(windows, "");
  const match = (object: string, element: string) => ({ object, level: null, element });
  const shared = edit((s) => s.matches.push(match("W2", "W1")));
  const merged = held(shared, one, "2 of 6");
  for (const id of ["W1", "W2"]) expect(object(merged, id).match).toBe("merged");
  expect(object(merged, "W1").sharedWith).toEqual(["W2"]);
  const halves = swap(
    good,
    "  window id=W1 on north at center width 1200\n",
    "  window id=W1 on north at 2700 width 600\n  window id=W1b on north at 3300 width 600\n",
  );
  const split = held(
    edit((s) => s.matches.push(match("W1", "W1"), match("W1", "W1b"))),
    halves,
    "1 of 6",
  );
  expect(object(split, "W1")).toMatchObject({ match: "split", elements: [{ element: "W1" }, { element: "W1b" }] });
  expect(row(split, "W1", "width")).toMatchObject({ status: "cannot tell", checked: false });
  // Without the match the other half is still listed.
  expect(held(survey, halves, "not on the checklist").notOnList.draft).toMatchObject([{ element: "W1b" }]);
  const stale = held(
    edit((s) => s.matches.push(match("W1", "W8"))),
    good,
    "not on the checklist",
  );
  expect(object(stale, "W1")).toMatchObject({ match: "not in the draft", note: expect.stringContaining("W8") });
});

/** The room on two storeys. The upper W1 is 1000 mm from the lower one. */
const twoStoreys = (lower: string, upper: string) => {
  const walls = good.split("\n").filter((l) => l.startsWith("  wall "));
  return `plan "P" {\n  units mm\n  level 1 {\n${walls.join("\n")}\n${lower}${windows}  }\n  level 2 {\n${walls.join("\n")}\n${upper}  }\n}\n`;
};
const w1 = (x: number) => `  window id=W1 on north at ${x} width 1200\n`;

it("keeps windows of one name on two storeys apart", () => {
  const both = edit((s) => {
    s.evidence.objects.push({ id: "upper W1", level: 2, mark: "W1" });
    s.evidence.drawn.push({ object: "upper W1", in: { sheet: "A-2", revision: "P1", at: "north wall" } });
    s.evidence.issues.push({ sheet: "A-2", revision: "P1", received: true });
    s.evidence.expected.push("A-2");
    s.views.push({ ...structuredClone(view(s)), id: "upper", sheet: "A-2", level: 2 });
    s.readings.push({ ...structuredClone(reading(s, "W1-centre")), id: "u", object: "upper W1", view: "upper" });
    reading(s, "u").points = [[120, 30]];
    s.checklist.levels = [1, 2];
    s.checklist.total = 7;
    s.checklist.objects.push({ object: "upper W1", level: 2, kind: "window", properties: ["centre"] });
  });
  const right = compareInput(both, twoStoreys(w1(3000), w1(4000)));
  expect(object(right, "upper W1").match).toBe("one to one");
  expect(row(right, "upper W1", "centre").checked).toBe(true);
  // The walls upstairs are on no list, so this is not full coverage either.
  expect(right.notOnList.draft).toHaveLength(4);
  const swapped = compareInput(both, twoStoreys(w1(4000), w1(3000)));
  for (const id of ["W1", "upper W1"])
    expect(row(swapped, id, "centre")).toMatchObject({ status: "changed", offMm: 1000 });
  // Only the lower one is left. It cannot stand in for the upper one.
  const gone = held(both, twoStoreys(w1(3000), ""), "not fully checked");
  expect(object(gone, "upper W1")).toMatchObject({
    match: "not in the draft",
    note: expect.stringContaining("storey 1"),
  });
  const wrongView = edit((s) => {
    reading(s, "u").view = "plan";
  }, both);
  expect(row(compareInput(wrongView, twoStoreys(w1(3000), w1(4000))), "upper W1", "centre").reason).toContain(
    "view of storey 1",
  );
  const noStorey = held(both, good, "not fully checked");
  expect(object(noStorey, "W1")).toMatchObject({
    match: "not in the draft",
    note: expect.stringContaining("no storey"),
  });
});

it("reads a detail at its own scale, and says when a length was taken at another view's", () => {
  const wrong = edit((s) => {
    reading(s, "north-thick").view = "plan";
  });
  expect(row(compareInput(wrong, good), "north", "thickness")).toMatchObject({
    ...{ status: "changed", draft: 200, offMm: 800, fitsScaleOf: "corner" },
  });
  const written = edit((s) => {
    view(s, "corner").scale = 50;
  });
  const report = held(written, good, "4 of 6");
  expect(row(report, "north", "thickness")).toMatchObject({
    ...{ status: "cannot tell", reason: "the anchors give 1:10 and the sheet says 1:50" },
  });
  const centre = edit((s) => {
    reading(s, "W1-centre").view = "corner";
    reading(s, "W1-centre").layer = null;
  });
  expect(() => compareInput(centre, good)).toThrow("a detail shows lengths");
});

it("keeps a label and a drawing that disagree as an open question", () => {
  const drawn1120 = edit((s) => {
    reading(s, "W1-jambs").points = [
      [88.8, 30],
      [111.2, 30],
    ];
  });
  for (const [width, side] of [
    [1200, "the label"],
    [1120, "the drawing"],
    [1000, "neither"],
  ] as const) {
    const report = held(drawn1120, swap(good, "at center width 1200", `at center width ${width}`), "1 of 6");
    expect(row(report, "W1", "width")).toMatchObject({
      ...{ status: "cannot tell", checked: false, draftAgreesWith: side },
      reason: "the label says 1200 and the drawing measures 1120",
    });
  }
  // A confirmation that looked at the label alone does not answer it. One that looked at both does.
  const label = { sheet: "A-5", revision: "P1", at: "window schedule, row 1" };
  const answer = (...saw: Json[]) =>
    edit(
      (s) =>
        s.evidence.confirmations.push({
          id: "c",
          object: "W1",
          property: "width",
          value: 1200,
          unit: "mm",
          saw,
          by: "Mei",
        }),
      drawn1120,
    );
  expect(row(compareInput(answer(label), good), "W1", "width").status).toBe("cannot tell");
  const both = compareInput(answer(label, { sheet: "A-1", revision: "P1", at: "north wall" }), good);
  expect(row(both, "W1", "width")).toMatchObject({ status: "kept", checked: true });
  expect(both.coverage.complete).toBe(true);
});

it("does not check a view against the points that set its scale", () => {
  const plan = (change: (v: Json) => void) => edit((s) => change(view(s)));
  const own = (report: Json, reason: string) => {
    expect(row(report, "W1", "centre")).toMatchObject({ status: "kept", checked: false });
    expect(row(report, "W1", "centre").reason).toContain(reason);
    // The schedule states the width, so it does not depend on this view.
    expect(row(report, "W1", "width").checked).toBe(true);
  };
  const none = plan((v) => {
    v.checks = [];
  });
  own(held(none, good, "6 of 6"), "no known point apart from the two");
  const again = plan((v) => {
    v.checks = [structuredClone(v.anchors[1])];
  });
  const report = held(again, good, "6 of 6");
  own(report, "no known point apart from the two");
  expect(report.views[0].checks[0].counts).toContain("also set the scale");
  const draft = plan((v) => {
    v.checks[0].from = "draft";
  });
  own(held(draft, good, "6 of 6"), "no known point apart from the two");
  const scaled = plan((v) => {
    v.anchors[0].from = "draft";
  });
  own(held(scaled, good, "6 of 6"), "taken from the draft itself");
  // On the line of the anchors, a sheet that was turned over would look the same.
  const line = plan((v) => {
    v.checks = [{ at: [300, 10], is: [13000, -1000], from: "grid" }];
  });
  own(held(line, good, "6 of 6"), "mirrored sheet would look the same");
  const coarse = plan((v) => {
    v.readTo = 0.11;
  });
  own(held(coarse, good, "6 of 6"), "read to 5.5 mm");
  const near = plan((v) => {
    v.checks = [{ at: [100, 20], is: [3000, -500], from: "grid" }];
  });
  own(held(near, good, "6 of 6"), "farther out");
});

it("does not count an object measured at a point that set the scale", () => {
  const anchored = edit((s) => {
    view(s).anchors[0] = { at: [100, 30], is: [3000, 0], from: "dimension" };
  });
  const report = held(anchored, good, "not fully checked");
  expect(row(report, "W1", "centre")).toMatchObject({ status: "kept", checked: false });
  expect(row(report, "W1", "centre").reason).toContain("at a point that set the scale");
  expect(row(report, "W2", "centre").checked).toBe(true);
  // A width between the two anchors is the scale itself.
  const width = edit((s) => {
    view(s, "corner").anchors = [
      { at: [10, 20], is: [0, 100], from: "dimension" },
      { at: [30, 20], is: [200, 100], from: "dimension" },
    ];
  });
  const rows = compareInput(width, good);
  expect(row(rows, "north", "thickness").checked).toBe(false);
  expect(row(rows, "east", "thickness").checked).toBe(true);
});

it("withdraws a view whose third point does not fit, or that was turned over", () => {
  const off = edit((s) => {
    view(s).checks[0].at = [180.2, 130];
  });
  const report = held(off, good, "6 of 6");
  expect(row(report, "W1", "centre")).toMatchObject({
    status: "cannot tell",
    reason: expect.stringContaining("10 mm away"),
  });
  const over = edit((s) => {
    view(s).y = "up";
  });
  expect(row(compareInput(over, good), "W1", "centre").reason).toContain("12000 mm away");
  const pixels = edit((s) => {
    view(s).unit = "px";
  });
  expect(row(compareInput(pixels, good), "W1", "centre").reason).toContain("a pixel has no size");
  const feet = edit((s) => {
    view(s).lengths = "ft";
  });
  expect(row(compareInput(feet, good), "W1", "centre").reason).toContain("the sheet says 1:50");
});

it("never counts a height nobody wrote", () => {
  const silent = swap(good, " height 2700", "");
  const written = edit((s) => {
    statement(s, "north-height").value = 3000;
  });
  // 3000 is also what the compiler fills in.
  expect(row(held(written, silent, "1 of 6"), "north", "height")).toMatchObject({
    ...{ status: "not expressed", checked: false, draft: null },
  });
  const unread = edit((s) => {
    s.evidence.statements = s.evidence.statements.filter((x: Json) => x.id !== "north-height");
  });
  const three = swap(good, "height 2700", "height 3000");
  expect(row(held(unread, three, "1 of 6"), "north", "height")).toMatchObject({
    ...{ status: "number only", checked: false, draft: 3000 },
  });
  expect(row(held(unread, silent, "1 of 6"), "north", "height").status).toBe("not expressed");
  const fallback = edit((s) => {
    statement(s, "north-height").kind = "host default";
    statement(s, "north-height").value = 3000;
  });
  expect(row(held(fallback, three, "1 of 6"), "north", "height")).toMatchObject({
    ...{ status: "cannot tell", reason: "only a default gives it" },
  });
  const storey = swap(silent, "  paper A3", "  height 2700\n  paper A3");
  expect(row(held(survey, storey, "1 of 6"), "north", "height")).toMatchObject({
    ...{ status: "number only", checked: false },
  });
  // The same plan after Plan JSON. Whatever it fills in there, a height that no sheet states is not checked.
  const json = JSON.stringify(planToJson(silent).json);
  expect(row(compareInput(unread, json, true), "north", "height").checked).toBe(false);
  // Sills and heads that the draft leaves to the default are not statements either.
  const sill = edit((s) => {
    asked(s, "W1").properties.push("sill");
    s.evidence.statements.push({
      ...structuredClone(statement(s, "W1-width")),
      id: "W1-sill",
      property: "sill",
      value: 900,
    });
  });
  expect(row(held(sill, good, "1 of 6"), "W1", "sill")).toMatchObject({ status: "not expressed", draft: null });
  const stated = swap(good, "at center width 1200", "at center width 1200 sill 900");
  expect(compareInput(sill, stated).coverage.complete).toBe(true);
});

it("does not take a recogniser's own reading, or its score, for a check", () => {
  const self = edit((s) => {
    reading(s, "W1-centre").by = "recognised";
  });
  expect(row(held(self, good, "1 of 6"), "W1", "centre")).toMatchObject({
    ...{ status: "cannot tell", reason: "only the recogniser read it" },
  });
  const scored = edit((s) => {
    reading(s, "W1-centre").confidence = 0.99;
  });
  expect(() => compareInput(scored, good)).toThrow("unsupported field on reading: confidence");
  // Beside a measured one it is kept for the record and has no say.
  const beside = edit((s) => {
    s.readings.push({
      ...structuredClone(reading(s, "W1-centre")),
      id: "guess",
      by: "recognised",
      points: [[106, 30]],
    });
  });
  const report = compareInput(beside, good);
  expect(report.coverage.complete).toBe(true);
  expect(row(report, "W1", "centre").originals.map((o: Json) => [o.reading, o.by])).toEqual([
    ["W1-centre", "measured"],
    ["guess", "recognised"],
  ]);
});

it("uses only the current sheet, and keeps two views that disagree open", () => {
  const reissued = edit((s) => {
    s.evidence.issues.push({
      sheet: "A-1",
      revision: "P2",
      received: true,
      replaces: { sheet: "A-1", revision: "P1" },
    });
  });
  const old = held(reissued, good, "6 of 6");
  expect(row(old, "W1", "centre")).toMatchObject({
    status: "cannot tell",
    reason: "the sheet that said it was replaced",
  });
  const missing = edit((s) => s.evidence.expected.push("A-9"));
  held(missing, good, "1 sheets are missing");
  const twice = (x: number) =>
    edit((s) => {
      s.readings.push({ ...structuredClone(reading(s, "W1-centre")), id: "again", points: [[x, 30]] });
    });
  // 4 mm apart is the reading, 20 mm apart is a question.
  expect(compareInput(twice(100.08), good).coverage.complete).toBe(true);
  expect(row(held(twice(100.4), good, "1 of 6"), "W1", "centre").reason).toBe("the originals disagree");
});

it("names layers that were not read, drawings without a name and statements nobody compared", () => {
  const layer = edit((s) => view(s).layers.push({ name: "A-DOOR", read: false }));
  expect(held(layer, good, "1 layers were not read").notLookedAt.layers).toEqual([
    { view: "plan", sheet: "A-1", layer: "A-DOOR" },
  ]);
  const hidden = edit((s) => {
    view(s).layers[1].read = false;
  });
  expect(row(held(hidden, good, "2 of 6"), "W1", "centre").reason).toContain("A-GLAZ was not read");
  held(
    edit((s) => s.evidence.drawn.push({ in: { sheet: "A-1", revision: "P1", at: "east wall" } })),
    good,
    "1 questions",
  );
  const capital = edit((s) => {
    statement(s, "W1-width").property = "Width";
  });
  expect(compareInput(capital, good).notLookedAt.statements).toEqual([{ statement: "W1-width", property: "Width" }]);
  expect(object(compareInput(survey, good), "east").notAsked).toEqual(["height"]);
});

it("reports an object nobody read, and one recorded on another storey", () => {
  const unread = edit((s) => {
    s.checklist.objects.push({ object: "W3", level: 1, kind: "window", properties: ["centre"] });
    s.checklist.total = 7;
  });
  const extra = swap(good, windows, `${windows}  window id=W3 on east at center width 600\n`);
  expect(row(held(unread, extra, "1 of 7"), "W3", "centre")).toMatchObject({ status: "number only", checked: false });
  const other = edit((s) => {
    s.evidence.objects.find((o: Json) => o.id === "W1").level = 2;
  });
  expect(row(held(other, good, "1 of 6"), "W1", "width").reason).toContain("the record has it on storey 2");
});

it("does not take another kind, or a window that stands on no wall, for the one on the sheet", () => {
  const door = swap(good, "window id=W1", "door id=W1");
  expect(row(held(survey, door, "1 of 6"), "W1", "kind")).toMatchObject({ status: "changed", draft: "door" });
  // It compiles with a warning, and the sheet was misread the same way.
  const loose = swap(good, "window id=W1 on north at center", "window id=W1 at (3000,500)");
  const wide = edit((s) => {
    reading(s, "W1-centre").points = [[100, 40]];
  });
  expect(compile(loose).svg).toBeTruthy();
  const report = held(wide, loose, "1 of 6");
  expect(row(report, "W1", "centre").status).toBe("kept");
  expect(row(report, "W1", "wall")).toMatchObject({ status: "not expressed", checked: false });
  expect(report.draft.diagnostics).toEqual({ W_WINDOW_OFF_WALL: 1 });
});

it("does not pair by a generated name, and does by a match", () => {
  const nameless = swap(good, "window id=W2 on", "window on");
  const named = edit((s) => {
    const rename = (x: Json) => JSON.parse(JSON.stringify(x).replaceAll('"W2"', '"window_2"'));
    Object.assign(s, rename(s));
  });
  const report = held(named, nameless, "not fully checked");
  expect(object(report, "window_2").match).toBe("not in the draft");
  expect(report.notOnList.draft).toEqual([{ kind: "window", level: null, element: "window_2" }]);
  const match = edit((s) => s.matches.push({ object: "W2", level: null, element: "window_2" }));
  expect(compareInput(match, nameless).coverage.complete).toBe(true);
});

it("refuses a number that is written as text, wherever a number is read", () => {
  // "5" + 1e-6 is the text "50.000001", and then 50 mm passes for 5.
  const at50 = swap(good, "on north at center", "at (3050,0)");
  expect(row(compareInput(survey, at50), "W1", "centre").status).toBe("changed");
  const numbers: [string, (s: Json) => Json, string | number][] = [
    ["toleranceMm", (s) => s.checklist, "toleranceMm"],
    ["total", (s) => s.checklist, "total"],
    ["checklist.level", (s) => s.checklist.levels, 0],
    ["W1.level", (s) => asked(s, "W1"), "level"],
    ["plan.scale", (s) => view(s), "scale"],
    ["plan.readTo", (s) => view(s), "readTo"],
    ["plan.level", (s) => view(s), "level"],
    ["known point", (s) => view(s).anchors[0].at, 0],
    ["known point", (s) => view(s).anchors[1].is, 1],
    ["known point", (s) => view(s).checks[0].at, 1],
    ["known point", (s) => view(s).checks[0].is, 0],
    ["W1-centre.points", (s) => reading(s, "W1-centre").points[0], 0],
    ["match.level", (s) => s.matches[0], "level"],
    ["match.edge", (s) => s.matches[0], "edge"],
    ["W1-width.value", (s) => statement(s, "W1-width"), "value"],
  ];
  const base = edit((s) => s.matches.push({ object: "W1", level: 1, element: "W1", edge: 0 }));
  for (const [name, where, field] of numbers)
    for (const bad of [String(where(base)[field]), [where(base)[field]], Number.NaN])
      expect(
        () =>
          compareInput(
            edit((s) => (where(s)[field] = bad), base),
            good,
          ),
        `${name} ${bad}`,
      ).toThrow(name);
});

it("does not count a wall that is to be demolished, or that an opening takes up whole", () => {
  const bare = swap(good, "  window id=W1 on north at center width 1200\n", "");
  const torn = swap(bare, "height 2700 {", "height 2700 status demolish {");
  const report = held(survey, torn, "2 of 6");
  expect(row(report, "north", "status")).toMatchObject({ status: "cannot tell", checked: false });
  for (const p of object(report, "north").properties) {
    expect(p.checked, p.property).toBe(false);
    expect(p.reason, p.property).toContain("demolition");
  }
  // With a window in it the plan does not resolve, so there is no window to count either.
  const withWindow = swap(good, "height 2700 {", "height 2700 status demolish {");
  expect(() => compareInput(survey, withWindow)).toThrow("E_OPENING_ON_DEMOLISHED_WALL");
  expect(row(report, "east", "line").checked).toBe(true);
  // A wall that is marked as existing or new is there.
  for (const word of ["existing", "new"])
    expect(compareInput(survey, withWindow.replace("demolish", word)).coverage.complete, word).toBe(true);

  const middle = edit((s) => {
    s.evidence.objects.push({ id: "middle", level: 1 });
    s.evidence.drawn.push({ object: "middle", in: { sheet: "A-1", revision: "P1", at: "between the rooms" } });
    s.checklist.objects.push({ object: "middle", level: 1, kind: "wall", properties: ["line"] });
    s.checklist.total = 7;
    const points = [P(3000, 0), P(3000, 4000)];
    s.readings.push({ ...structuredClone(reading(s, "north-line")), id: "m", at: "between", object: "middle", points });
  });
  const rooms = (open: string) => `plan "P" {
  units mm
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000
  walls from rooms exterior 200 partition 100${open}
}
`;
  const match = (draft: string) => {
    const walls = compareInput(survey, draft).notOnList.draft;
    const { element } = walls.find((w: Json) => w.kind === "wall" && w.edge === undefined);
    return edit((s) => s.matches.push({ object: "middle", level: null, element }), middle);
  };
  const shut = rooms("");
  expect(row(compareInput(match(shut), shut), "middle", "line")).toMatchObject({ status: "kept", checked: true });
  const wide = rooms(" {\n    open between a and b\n  }");
  const gone = compareInput(match(wide), wide);
  expect(row(gone, "middle", "open")).toMatchObject({ status: "not expressed", checked: false });
  expect(row(gone, "middle", "line")).toMatchObject({ checked: false, reason: expect.stringContaining("no wall") });
  const part = rooms(" {\n    open between a and b width 1000\n  }");
  const some = compareInput(match(part), part);
  // Asked about openings, it is one that nobody put on the list.
  const wanted = edit((s) => s.checklist.kinds.push("opening"), match(part));
  expect(compareInput(wanted, part).notOnList.draft).toContainEqual(expect.objectContaining({ kind: "opening" }));
  expect(row(some, "middle", "line").checked).toBe(true);
  expect(some.notLookedAt.draft).toMatchObject({ "opening on storey 1": 1 });
});

it("checks a view only as far from the line of its anchors as a known point lies", () => {
  // One point far out on the line and one 6 mm beside it. Together they say nothing about the room below.
  const thin = (off: number) =>
    edit((s) => {
      view(s).checks = [
        { at: P(13000, -1000), is: [13000, -1000], from: "grid" },
        { at: P(3000, -1000 + off), is: [3000, -1000 + off], from: "grid" },
      ];
    });
  const report = held(thin(6), good, "6 of 6");
  expect(row(report, "W1", "centre")).toMatchObject({ status: "kept", checked: false });
  expect(row(report, "W1", "centre").reason).toContain("line of the anchors");
  // The north wall is 1000 mm from that line and the south wall 5000. Each side of the limit is tried.
  const checked = (off: number) => ["W1", "W2"].map((id) => row(compareInput(thin(off), good), id, "centre").checked);
  expect(checked(994.9)).toEqual([false, false]);
  expect(checked(995)).toEqual([true, false]);
  expect(checked(-995)).toEqual([true, false]);
  expect(checked(4994.9)).toEqual([true, false]);
  expect(checked(4995)).toEqual([true, true]);
  // The same holds for a length on a detail.
  const detail = edit((s) => {
    view(s, "corner").checks = [
      { at: [510, 10], is: [5000, 0], from: "grid" },
      { at: [60, 10.6], is: [500, 6], from: "grid" },
    ];
  });
  expect(row(held(detail, good, "4 of 6"), "north", "thickness").checked).toBe(false);
});

it("keeps a label open while a measurement beside it was thrown out", () => {
  const thrown = (change: (s: Json) => void) => {
    const report = held(edit(change), good, "not fully checked");
    return row(report, "W1", "width");
  };
  const scale = (s: Json) => {
    view(s).scale = 100;
  };
  expect(thrown(scale)).toMatchObject({ status: "cannot tell", checked: false, draftAgreesWith: "the label" });
  expect(thrown(scale).reason).toContain("the sheet says 1:100");
  expect(
    thrown((s) => {
      view(s).layers[1].read = false;
    }).reason,
  ).toContain("A-GLAZ was not read");
  // One good measurement does not silence the one that was thrown out.
  const second = edit((s) => {
    s.views.push({ ...structuredClone(view(s)), id: "bad", scale: 100 });
    s.readings.push({ ...structuredClone(reading(s, "W1-jambs")), id: "other", view: "bad" });
  });
  expect(row(held(second, good, "1 of 6"), "W1", "width").reason).toContain("1:100");
  // Somebody looked at both places.
  const saw = [
    { sheet: "A-5", revision: "P1", at: "window schedule, row 1" },
    { sheet: "A-1", revision: "P1", at: "north wall" },
  ];
  const answer = { id: "c", object: "W1", property: "width", value: 1200, unit: "mm", by: "Mei" };
  const asked2 = (places: Json[]) =>
    compareInput(
      edit((s) => s.evidence.confirmations.push({ ...answer, saw: places }), second),
      good,
    ).coverage.complete;
  expect(asked2(saw.slice(0, 1))).toBe(false);
  expect(asked2(saw)).toBe(true);
  // A view on a sheet that was replaced, or a recogniser's point, holds nothing back.
  const replaced = edit((s) => {
    s.evidence.issues.push({ sheet: "A-0", revision: "1", received: true });
    s.evidence.issues.push({ sheet: "A-0", revision: "2", received: true, replaces: { sheet: "A-0", revision: "1" } });
    s.evidence.drawn.push({ object: "W1", in: { sheet: "A-0", revision: "2", at: "W1" } });
    s.evidence.expected.push("A-0");
    Object.assign(view(s, "bad"), { sheet: "A-0", revision: "1" });
  }, second);
  expect(compareInput(replaced, good).coverage).toMatchObject({ complete: true, reasons: [] });
  const guess = edit((s) => {
    reading(s, "other").by = "recognised";
  }, second);
  expect(compareInput(guess, good).coverage.complete).toBe(true);
});

it("names the objects on a storey that the checklist leaves out", () => {
  const upper = edit((s) => {
    s.evidence.objects.push({ id: "upper W1", level: 2 });
    s.evidence.drawn.push({ object: "upper W1", in: { sheet: "A-1", revision: "P1", at: "upper north wall" } });
  });
  const report = compareInput(upper, good);
  expect(report.notLookedAt.objects).toEqual([{ object: "upper W1", level: 2 }]);
  expect(report.notOnList.originals).toEqual([]);
  expect(compareInput(survey, good).notLookedAt.objects).toEqual([]);
  const many = edit((s) => {
    for (let i = 0; i < 30; i++) s.evidence.objects.push({ id: `u${i}`, level: 2 });
  });
  expect(compareInput(many, good).notLookedAt).toMatchObject({ objects: { length: 20 }, objectsLeftOut: 10 });
});

it("compares a ring of walls edge by edge, and a wall drawn in two pieces as split", () => {
  const four = good.split("\n").filter((l) => !l.startsWith("  wall "));
  const draft = (walls: string) =>
    [...four.slice(0, 4), `  ${walls}`, ...four.slice(4)]
      .join("\n")
      .replace("on north at center", "at (3000,0)")
      .replace("on south at 4000 from end", "at (4000,4000)");
  const ring = draft("wall id=shell exterior thickness 200 height 2700 { (0,0) (6000,0) (6000,4000) (0,4000) close }");
  const edges = edit((s) => {
    for (const [edge, object] of ["north", "east", "south", "west"].entries())
      s.matches.push({ object, level: null, element: "shell", edge });
  });
  expect(compareInput(edges, ring).coverage.complete).toBe(true);
  const three = edit((s) => s.matches.pop(), edges);
  expect(held(three, ring, "not on the checklist").notOnList.draft).toEqual([
    { kind: "wall", level: null, element: "shell", edge: 3 },
  ]);
  const whole = edit((s) => s.matches.push({ object: "north", level: null, element: "shell" }));
  expect(object(compareInput(whole, ring), "north")).toMatchObject({ match: "split", elements: { length: 4 } });
  const curved = ring.replace("(6000,0) (6000,4000)", "(6000,0) arc (6000,4000) radius 3000");
  expect(row(compareInput(edges, curved), "east", "line")).toMatchObject({
    ...{ status: "cannot tell", reason: "a curved wall is not compared" },
  });
  // Drawn from the other end it is the same wall.
  expect(
    compareInput(survey, swap(good, "{ (6000,0) (6000,4000) }", "{ (6000,4000) (6000,0) }")).coverage.complete,
  ).toBe(true);
});

it("compares a room's corners and does not read them off the box round another shape", () => {
  const room = edit((s) => {
    const at = { sheet: "A-1", revision: "P1", at: "room 1" };
    s.evidence.objects.push({ id: "studio", level: 1 });
    s.evidence.drawn.push({ object: "studio", in: at });
    s.checklist.kinds.push("room");
    s.checklist.total = 7;
    s.checklist.objects.push({ object: "studio", level: 1, kind: "room", properties: ["corners"] });
    // The two other corners of the same room.
    s.readings.push({ ...structuredClone(reading(s, "W1-centre")), id: "studio", at: at.at, object: "studio" });
    Object.assign(reading(s, "studio"), { property: "corners", points: [P(6000, 0), P(0, 4000)] });
  });
  const withRoom = (shape: string) => swap(good, windows, `${windows}  room id=studio ${shape}\n`);
  expect(compareInput(room, withRoom("at (0,0) size 6000x4000")).coverage.complete).toBe(true);
  expect(row(compareInput(room, withRoom("at (0,0) size 6000x4300")), "studio", "corners").offMm).toBe(300);
  const cut = withRoom("polygon (0,0) (6000,0) (6000,4000) (3000,4000) (3000,3000) (0,3000)");
  expect(row(compareInput(room, cut), "studio", "corners").status).toBe("cannot tell");
});
const P = (x: number, y: number) => [40 + x / 50, 30 + y / 50];

it("keeps every object open when only the underlay is there", () => {
  const underlay = JSON.parse(text("underlay.json"));
  const empty = 'plan "Studio" {\n  units mm\n}\n';
  for (const draft of [null, empty]) {
    const report = held(underlay, draft, "nobody said how many");
    expect(report.coverage).toMatchObject({ agreed: 0, total: null, properties: { checked: 0 } });
    expect(report.objects.every((o: Json) => o.match === "not in the draft")).toBe(true);
    expect(row(report, "W1", "width").originals[0]).toMatchObject({ sheet: "scan-1", unit: "px", mmPerUnit: null });
  }
  // Even a draft with the right numbers cannot be checked without a scale.
  const report = compareInput(underlay, good);
  expect(report.coverage.properties.checked).toBe(0);
  expect(row(report, "W1", "centre").reason).toContain("no scale");
});

it("puts a sheet back wherever it was turned, stretched or turned over", () => {
  // The sheet is made here with its own sines, so the two calculations share nothing.
  for (const [i, angle] of [0, 90, 180, 270, 33.3, -0.4, 179.9].entries())
    for (const y of ["down", "up"])
      for (const perMm of [0.02, 0.13, 1 / 20]) {
        const t = (angle * Math.PI) / 180;
        const on = ([X, Y]: number[]) => {
          const [x, v] = [X! * perMm, Y! * perMm];
          const [a, b] = [x * Math.cos(t) - v * Math.sin(t) + 500, x * Math.sin(t) + v * Math.cos(t) - 70];
          return [a, y === "up" ? 900 - b : b];
        };
        const turned = edit((s) => {
          const v = view(s);
          Object.assign(v, { unit: "px", scale: null, y, readTo: 0.01 });
          for (const k of [...v.anchors, ...v.checks]) k.at = on(k.is);
          for (const r of s.readings)
            if (r.view === "plan") r.points = r.points.map(([a, b]: number[]) => on([(a! - 40) * 50, (b! - 30) * 50]));
        });
        const name = `${angle} ${y} ${perMm}`;
        expect(compareInput(turned, good).coverage.complete, name).toBe(true);
        // A draft moved by a known amount is off by that amount, in the draft's millimetres.
        const by = [7, 40, 300][i % 3]!;
        const moved = swap(good, "on north at center", `at (${3000 - by},0)`);
        expect(row(compareInput(turned, moved), "W1", "centre").offMm, name).toBeCloseTo(by, 2);
        const over = edit((s) => {
          view(s).y = y === "up" ? "down" : "up";
        }, turned);
        expect(compareInput(over, good).coverage.complete, name).toBe(false);
      }
});

it("finds every single wrong number in the draft", () => {
  const numbers = [...good.matchAll(/\d+/g)].filter((m) => m.index > good.indexOf("wall id=north"));
  let tried = 0;
  for (const m of numbers) {
    if (/[WA-Za-z=]/.test(good[m.index - 1]!)) continue; // the 1 of W1
    const draft = `${good.slice(0, m.index)}${Number(m[0]) + 60}${good.slice(m.index + m[0].length)}`;
    let complete = false;
    try {
      complete = compareInput(survey, draft).coverage.complete;
    } catch (error) {
      expect((error as Error).message).toContain("does not resolve");
    }
    expect(complete, draft).toBe(false);
    tried++;
  }
  expect(tried).toBeGreaterThanOrEqual(24);
});

it("finds every single wrong number on the sheet", () => {
  for (const r of survey.readings)
    for (const [i, p] of r.points.entries())
      for (const k of [0, 1]) {
        const wrong = edit((s) => {
          reading(s, r.id).points[i][k] = p[k] + 1;
        });
        const along = r.view === "corner" && k === 1;
        // Across a wall 200 mm thick, 10 mm to the side is a 0.25 mm longer line.
        if (!along && !(r.id.endsWith("jambs") && k === 1))
          expect(compareInput(wrong, good).coverage.complete, `${r.id} ${i} ${k}`).toBe(false);
      }
});

it("stays bounded, and refuses what it cannot read", () => {
  const many = edit((s) => {
    const [w, r] = [asked(s, "W1"), reading(s, "W1-centre")];
    for (let i = 0; i < 400; i++) {
      s.checklist.objects.push({ ...w, object: `X${i}` });
      s.evidence.objects.push({ id: `X${i}`, level: 1 });
      s.readings.push({ ...r, id: `x${i}`, object: `X${i}` });
    }
  });
  const windowsMany = Array.from({ length: 400 }, (_, i) => `  window id=Y${i} on north at ${50 + i * 14} width 10\n`);
  const report = compareInput(many, swap(good, windows, windows + windowsMany.join("")));
  expect(report.notOnList.draft).toHaveLength(20);
  expect(report.notOnList.draftLeftOut).toBe(380);
  expect(JSON.stringify(report).length).toBeLessThan(1_000_000);
  // Every object on every side of one ring of 30 walls.
  const ring = Array.from({ length: 30 }, (_, i) => {
    const turn = (i / 30) * 2 * Math.PI;
    return `(${Math.round(30000 * Math.cos(turn))},${Math.round(30000 * Math.sin(turn))})`;
  });
  const shell = `  wall id=shell exterior thickness 200 { ${ring.join(" ")} close }\n${windows}`;
  const dense = edit((s) => {
    for (const o of s.checklist.objects) s.matches.push({ object: o.object, level: null, element: "shell" });
  }, many);
  expect(() => compareInput(dense, swap(good, windows, shell))).toThrow("more than 10000 pairs");
  const bad: [string, (s: Json) => void][] = [
    ["toleranceMm: expected up to 100", (s) => (s.checklist.toleranceMm = 300)],
    ["toleranceMm", (s) => (s.checklist.toleranceMm = 0)],
    ["a floor plan does not show a height", (s) => (reading(s, "north-line").property = "height")],
    ["unsupported for window", (s) => (reading(s, "W1-centre").property = "line")],
    ["the two anchors are one point", (s) => (view(s).anchors[1].at = view(s).anchors[0].at)],
    ["expected two numbers", (s) => (reading(s, "W1-centre").points = [["100", 30]])],
    ["names an unknown view", (s) => (reading(s, "W1-centre").view = "roof")],
    ["names an unknown layer", (s) => (reading(s, "W1-centre").layer = "A-DOOR")],
    ["an object of the checklist is listed twice", (s) => s.checklist.objects.push(s.checklist.objects[0])],
    ["is on a storey that checklist.levels leaves out", (s) => (asked(s, "W1").level = 2)],
    ["which is not on the checklist", (s) => s.matches.push({ object: "W9", level: 1, element: "W1" })],
    ["was never received", (s) => (s.evidence.issues[0].received = false)],
  ];
  for (const [reason, change] of bad)
    expect(
      () =>
        compareInput(
          edit((s) => void change(s)),
          good,
        ),
      reason,
    ).toThrow(reason);
  expect(() => compareInput(survey, 'plan "P" {')).toThrow("does not resolve: E_");
  expect(() => compareInput(survey, '{"version":1,"rooms":3}', true)).toThrow("no plan: E_JSON");
  expect(() => compareInput(survey, good.replace("W2", "W".repeat(200)))).toThrow("a name over 128");
});

it("exits 0 only for full coverage", () => {
  const out = vi.fn();
  const err = vi.fn();
  const file = (name: string) => `${dir}${name}`;
  expect(main([file("survey.json"), file("corrected.arch")], out, err)).toBe(0);
  expect(JSON.parse(out.mock.calls[0]![0])).toEqual(compareInput(survey, good));
  expect(main([file("survey.json"), file("recognised.json")], out, err)).toBe(1);
  expect(main([file("underlay.json")], out, err)).toBe(1);
  expect(err).not.toHaveBeenCalled();
  for (const args of [[], [file("none.json")], [file("survey.json"), file("README.md")], ["a", "b", "c"]])
    expect(main(args, out, err)).toBe(2);
  expect(out).toHaveBeenCalledTimes(3);
});
