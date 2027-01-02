/** The Haus door and window readings against explicit centres (opening-by-near-edge.md, D). */
import { expect, it } from "vitest";
import { compile, describe, impact, lint, planToJson, resolvePlan } from "../src/index.js";
import { openingRows } from "../src/sheet-table-nodes.js";
import { filed, kitchens, measuredDoors, shellWindow, windows } from "./helpers/haus-plans.js";

function sheet(src: string) {
  const out = compile(src);
  expect(out.errors).toEqual([]);
  const scene = out.scene!;
  const { ir, diagnostics } = resolvePlan(src);
  if (!ir) throw new Error(JSON.stringify(diagnostics));
  const cuts = ir.elements.flatMap((e) => {
    if (e.kind !== "door" && e.kind !== "window") return [];
    const { x, y } = e.at;
    return [[e.id, e.host?.wallId, x, y, x - e.width / 2, x + e.width / 2]];
  });
  const top = scene.nodes.flatMap(({ layer, prim }) =>
    layer === "dims" && prim.t === "text" && prim.at.y < 0 ? [prim] : [],
  );
  // The opening chain is the row nearest the top wall.
  const row = Math.max(...top.map((t) => t.at.y));
  const chain = top
    .filter((t) => t.at.y === row)
    .sort((a, b) => a.at.x - b.at.x)
    .map((t) => Number(t.value));
  const annotations = scene.nodes.flatMap(({ layer, prim }) =>
    layer === "annotations" && prim.t === "text" ? [prim.value] : [],
  );
  const summary = describe(src);
  expect(summary.ok).toBe(true);
  return { cuts, rows: openingRows(ir.elements), chain, annotations, access: summary.access, scene };
}

function entranceWarning(src: string) {
  const junctions = lint(src).filter((d) => d.code === "W_OPENING_AT_JUNCTION");
  expect(junctions).toHaveLength(1);
  const warning = junctions[0]!;
  if (!warning.span) throw new Error("Missing entrance warning span");
  expect(src.slice(warning.span.start, warning.span.end)).toContain("door id=haustuer");
  expect(warning.message).toContain("120 mm");
  return warning;
}

/** The violations of openings that stand where they stood and are placed by another rule. */
const byRule = (...ids: string[]) =>
  ids.map((id) => ({ id, change: "changed", detail: expect.stringMatching(/^placement rule changed: /) }));
const doorLock = { lock: ["kitchen", "haustuer"] };

it.each(kitchens)(
  "keeps both doors for a kitchen gap of $gap on either shell",
  ({ gap, centre, left, right, control }) => {
    const expected = sheet(control);
    expect(expected.cuts).toEqual([
      ["kitchen", "w_kuecheflur", centre, 2660, left, right],
      ["haustuer", "w_aussenflur", 3895, 360, 3390, 4400],
    ]);
    expect(expected.access.entrances).toEqual(["haustuer"]);
    expect(expected.access.edges).toMatchObject([
      { doorId: "kitchen", between: ["flur", "kueche"], hostWallId: "w_kuecheflur" },
      { doorId: "haustuer", between: ["exterior", "flur"], hostWallId: "w_aussenflur" },
    ]);
    expect(expected.access.rooms.map((r) => [r.id, r.reachable])).toEqual([
      ["flur", true],
      ["kueche", true],
    ]);
    expect(expected.chain).toEqual([3390, 1010, 3120]);
    // Schedule handing is viewed from the pull side. The two hinges are both at larger x.
    expect(expected.rows).toMatchObject([
      { tag: "D01", id: "kitchen", rooms: "Flur / Küche", width: "840", hand: "left" },
      { tag: "D02", id: "haustuer", rooms: "exterior / Flur", width: "1010", hand: "right" },
    ]);
    expect(expected.annotations).toEqual(expect.arrayContaining(["D01 84", "D02 101", "840", "1010"]));
    const written = planToJson(control).json!.openings!;
    // The control places its doors by their centres on the walls, and the document says so (RM9.995).
    expect(written.map(({ on }) => on)).toEqual([
      { wall: "w_kuecheflur", at: gap === 2800 ? "3220" : "2860" },
      { wall: "w_aussenflur", at: "3535" },
    ]);
    const openings = written.map(({ on: _on, ...rest }) => rest);
    expect(openings).toMatchObject([
      { id: "kitchen", x: centre, y: 2660, width: 840, hinge: "right", swing: "out" },
      { id: "haustuer", x: 3895, y: 360, width: 1010, hinge: "right", swing: "in" },
    ]);
    entranceWarning(control);
    for (const walls of ["axis", "face"] as const) {
      const src = measuredDoors(walls, gap);
      expect(src).toContain(`at ${gap} from face start to jamb`);
      expect(src.includes("thickness 720 face left")).toBe(walls === "face");
      expect(sheet(src), walls).toEqual(expected);
      // They stand where the control's do, and keep the place as it is written on the wall.
      const measured = planToJson(src).json!.openings!;
      expect(measured.map(({ on: _on, ...rest }) => rest)).toEqual(openings);
      expect(measured[0]!.on).toEqual({ wall: "w_kuecheflur", at: `${gap} from face start to jamb` });
      expect(measured[1]!.on).toEqual({ wall: "w_aussenflur", at: "2670 from face start to jamb" });
      entranceWarning(src);
      // The same jambs, by another rule: a lock says that and nothing else (RM9.917).
      expect(impact(control, src, doorLock).lock).toMatchObject({
        checked: true,
        ok: false,
        violations: byRule("kitchen", "haustuer"),
      });
    }
  },
);

it("distinguishes the two kitchen readings and holds the tape jamb through a resize", () => {
  const tape = measuredDoors("face", 2440);
  const wide = tape.replace("width 840", "width 940");
  expect(sheet(wide).cuts[0]).toEqual(["kitchen", "w_kuecheflur", 3630, 2660, 3160, 4100]);
  expect(impact(tape, wide, doorLock).lock).toMatchObject({
    checked: true,
    ok: false,
    violations: [{ id: "kitchen", change: "resized" }],
  });
  expect(impact(filed, tape, doorLock).lock).toMatchObject({
    checked: true,
    ok: false,
    violations: [{ id: "kitchen", change: "moved" }, ...byRule("haustuer")],
  });
  // With the partition starting on the west axis, the filed offset fits the tape reading.
  const fromAxis = filed.replace("(720,2660)", "(360,2660)");
  expect(sheet(fromAxis).cuts[0]).toEqual(["kitchen", "w_kuecheflur", 3580, 2660, 3160, 4000]);
  const fromEast = tape.replace("2440 from face start", "520 from face end");
  expect(sheet(fromEast)).toEqual(sheet(tape));
});

it("detects the omitted west half wall and verifies the optional entrance move", () => {
  const src = measuredDoors("face", 2800);
  const wrong = src.replace("2670 from face start", "2670 from start");
  // The top wall's axis starts at x=360. The kitchen partition already starts at x=720.
  expect(sheet(wrong).cuts[1]).toEqual(["haustuer", "w_aussenflur", 3535, 360, 3030, 4040]);
  expect(impact(filed, wrong, doorLock).lock).toMatchObject({
    checked: true,
    ok: false,
    violations: [...byRule("kitchen"), { id: "haustuer", change: "moved" }],
  });
  const hint = /at [\d.]+ from face start to jamb/.exec(entranceWarning(src).hints!.join(" "))![0];
  expect(hint).toBe("at 2430 from face start to jamb");
  const moved = src.replace("at 2670 from face start to jamb", hint);
  expect(sheet(moved).cuts[1]).toEqual(["haustuer", "w_aussenflur", 3655, 360, 3150, 4160]);
  expect(lint(moved).map((d) => d.code)).not.toContain("W_OPENING_AT_JUNCTION");
});

it.each(windows)("measures the clockwise shell from the $end face", ({ end, offset, centre, left, right }) => {
  const { control, axis, face } = shellWindow(end, offset);
  const expected = sheet(control);
  expect(expected.cuts).toEqual([["sky", "top", centre, 360, left, right]]);
  expect(expected.chain).toEqual([left, 1200, 7520 - right]);
  expect(expected.rows).toMatchObject([{ tag: "W01", id: "sky", width: "1200" }]);
  expect(expected.annotations).toEqual(expect.arrayContaining(["W01 120", "1200"]));
  for (const src of [axis, face]) {
    expect(src).toContain(`600 from face ${end} to jamb`);
    expect(sheet(src)).toEqual(expected);
    expect(impact(control, src, { lock: ["sky"] }).lock).toMatchObject({
      checked: true,
      ok: false,
      violations: byRule("sky"),
    });
    const wrong = src.replace("600 from face", "600 from");
    expect(sheet(wrong).cuts[0]?.[2]).toBe(end === "end" ? 5990 : 1560);
    expect(impact(control, wrong, { lock: ["sky"] }).lock).toMatchObject({
      checked: true,
      ok: false,
      violations: [{ id: "sky", change: "moved" }],
    });
  }
});
