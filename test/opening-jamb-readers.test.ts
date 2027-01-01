/** Source readers agree on the origin of a near-jamb measurement. */
import { expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { compile, describe, lint, planFromJson, planToJson, makeVirtualWorld } from "../src/index.js";
import { completion, definition, hover, rename } from "../src/lsp.js";
import { diffPlans } from "../src/diff.js";
import { impact } from "../src/impact.js";
import { repair } from "../src/repair.js";
import { suggestTopology } from "../src/suggest.js";
import { format } from "../src/format.js";
import { haus, inside, survey } from "./helpers/wall-survey.js";

const flat = `room id=a at (0,0) size 4000x3600 label "北"
room id=b right-of a size 4000x3600 label "北"
walls from rooms exterior 200 partition 100
window id=sky on a.top at 600 from face end to jamb width 1200
door id=d between a and b at 800 from face a.top to jamb width 800 hinge near end`;
const plan = (body: string) => `plan "北" { units mm\n${body}\n}`;
const points = (src: string) => {
  const result = planToJson(src);
  expect(compile(src).errors).toEqual([]);
  return result.json!.openings.map((o) => [o.x, o.y, o.width]);
};

it("preserves an expression in source, substitutes only the gap in a portable relation and keeps the two jambs", () => {
  const src = plan("let t=600\n" + flat.replace("600 from", "(t % 1000) from"));
  const formatted = format(src);
  expect(formatted).toContain("(t % 1000) from face end to jamb");
  expect(points(formatted)).toEqual([
    [2750, 0, 1200],
    [4000, 1300, 800],
  ]);
  const json = planToJson(src).json!;
  expect(json.openings[0]!.relation?.at).toBe("600 from face end to jamb");
  const back = planFromJson(json);
  expect(back.diagnostics).toEqual([]);
  expect(points(back.source!)).toEqual([
    [2750, 0, 1200],
    [4000, 1300, 800],
  ]);
  expect(compile(back.source!).svg).toBe(compile(src).svg);
});

it("looks up the room, renames only its id and explains the tape separately from the hinges", () => {
  const src = plan(flat);
  const at = src.lastIndexOf("a.top");
  expect(definition(src, at)?.start).toBe(src.indexOf("a at"));
  const edits = rename(src, at, "kitchen")!;
  expect(edits.map((e) => src.slice(e.span.start, e.span.end))).toEqual(["a", "a", "a", "a", "a"]);
  let out = src;
  for (const { span, newText } of edits.sort((a, b) => b.span.start - a.span.start))
    out = out.slice(0, span.start) + newText + out.slice(span.end);
  expect(out).toContain("face kitchen.top to jamb");
  expect(points(out)).toEqual([
    [2750, 0, 1200],
    [4000, 1300, 800],
  ]);
  for (const word of ["face", "jamb"]) expect(hover(src, src.lastIndexOf(word))?.contents).toMatch(/near jamb.*hinge/i);
});

it("offers the contextual words only in a measured length position", () => {
  const labels = (where: string) => {
    const src = plan(where + " | width 800");
    return completion(src.replaceAll("|", ""), src.indexOf("|")).map((i) => i.label);
  };
  expect(labels("door between a and b at 500 from")).toContain("face");
  for (const mark of ["start", "face end", "face b.bottom", "a.top"])
    expect(labels("window on w at 500 from " + mark)).toContain("to jamb");
  for (const s of [
    "window on w at center",
    "door on w at 50%",
    "window on w at axis 2",
    "open between a and b at 900 from start",
    "keep offset a.top from b.top",
    "room id=x at (0,0) size 3000x3000",
  ])
    expect(labels(s)).not.toContain("to jamb");
});

it("keeps the dependencies of both equal faces, the gap, and the opening width", () => {
  const src = plan(`let gap=800 let cut=800 let t1=200 let t2=200
  ${flat.slice(0, flat.indexOf("walls from rooms"))}
  wall id=p partition thickness 100 { (4000,0) (4000,3600) }
  wall id=l exterior thickness t1 { (0,0) (4000,0) }
  wall id=r exterior thickness t2 { (4000,0) (8000,0) }
  door id=d between a and b at gap from face a.top to jamb width cut`);
  const summary = describe(src, { facts: ["depends", "provenance"] });
  expect(summary.ok).toBe(true);
  const row = summary.depends!.elements.find((x) => x.id === "d");
  expect(row).toMatchObject({ on: ["a", "b", "l", "p", "r"], params: ["cut", "gap", "t1", "t2"] });
  expect(summary.provenance!.elements.find((x) => x.id === "d")?.params).toEqual(["cut", "gap", "t1", "t2"]);
  const bad = src.replace("t2=200", "t2=300");
  const d = compile(bad).diagnostics.find((x) => x.code === "E_OPENING_DATUM")!;
  expect(d.message).toContain('Door "d"');
  expect(d.relatedSpans).toHaveLength(2);
  expect(d.message).toContain("100 and 150");
});

it("checks locks at the actual jambs and says that an equivalent centre is another rule (RM9.917)", () => {
  const src = plan(flat);
  const centre = src.replace("800 from face a.top to jamb", "1300 from start");
  const rule = {
    relationBefore: "between a and b at 800 from face a.top to jamb",
    relationAfter: "between a and b at 1300 from start",
  };
  expect(diffPlans(src, centre)).toMatchObject({
    ok: true,
    openings: [{ id: "d", change: "changed", placementChanged: true, ...rule }],
  });
  expect(impact(src, centre, { lock: ["d"] }).lock).toMatchObject({
    checked: true,
    ok: false,
    violations: [
      { id: "d", change: "changed", detail: `placement rule changed: ${rule.relationBefore} → ${rule.relationAfter}` },
    ],
  });
  const wider = src.replace("width 800", "width 1000");
  expect(impact(src, wider, { lock: ["d"] }).lock).toMatchObject({ checked: true, ok: false });
  expect(diffPlans(src, wider).openings).toContainEqual(expect.objectContaining({ id: "d", widthAfterMm: 1000 }));
});

it("keeps the measured lead while repairing a blocked landing", () => {
  const src = plan(`grid 50
    wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }
    room id=r at (0,0) size 5000x5000 label "R"
    door on r.bottom at 450 from face start to jamb width 900 hinge left swing in
    furniture chest at (700,4400) size 800x500`);
  expect(lint(src).map((d) => d.code)).toContain("W_DOORWAY_BLOCKED");
  const fix = lint(src)
    .find((d) => d.code === "W_DOORWAY_BLOCKED")!
    .fixes!.find((f) => f.fixId === "doorway-move")!;
  expect(fix.title).toContain("`at 1400 from face start to jamb`");
  expect(fix.edits).toHaveLength(1);
  const { span, newText } = fix.edits[0]!;
  expect([src.slice(span.start, span.end), newText]).toEqual(["450", "1400"]);
  const moved = src.slice(0, span.start) + newText + src.slice(span.end);
  expect(compile(moved).errors).toEqual([]);
  expect(lint(moved).map((d) => d.code)).not.toContain("W_DOORWAY_BLOCKED");
  const result = repair(src);
  expect(result.changed).toBe(true);
  expect(result.source).toContain("at 450 from face start to jamb width 900");
  expect(compile(result.source).errors).toEqual([]);
  expect(lint(result.source).map((d) => d.code)).not.toContain("W_DOORWAY_BLOCKED");
  expect(suggestTopology(result.source)).toEqual([]);
});

it("keeps an attached entrance warning and prints a gap that clears it", () => {
  const src = haus(survey(false) + inside(false).replace("at 3535", "at 2670 from face start to jamb"));
  expect(compile(src).errors).toEqual([]);
  const d = lint(src).find((x) => x.code === "W_OPENING_AT_JUNCTION")!;
  expect(d.hints?.join(" ")).toContain("from face start to jamb");
  const hint = /at [\d.]+ from face start to jamb/.exec(d.hints!.join(" "))![0];
  const fixed = src.replace("at 2670 from face start to jamb", hint);
  expect(compile(fixed).errors).toEqual([]);
  expect(lint(fixed).map((x) => x.code)).not.toContain("W_OPENING_AT_JUNCTION");
});

it("measures in each copy before every quarter-turn and reflection", () => {
  for (const mirror of ["", "mirror x", "mirror y"]) {
    for (const angle of [0, 90, 180, 270]) {
      const src = plan(`component flat() { ${flat} } place flat() as one at (10000,10000) rotate ${angle} ${mirror}
        place flat() as two at (30000,0)`);
      const expected = (x: number, y: number, w: number) => {
        if (mirror === "mirror x") x = -x;
        if (mirror === "mirror y") y = -y;
        for (let i = 0; i < angle; i += 90) [x, y] = [-y, x];
        return [x + 10000, y + 10000, w];
      };
      expect(points(src)).toEqual([
        expected(2750, 0, 1200),
        expected(4000, 1300, 800),
        [32750, 0, 1200],
        [34000, 1300, 800],
      ]);
    }
  }
});

it("uses a module's own walls on each storey and evaluates a different gap in each iteration", () => {
  const world = makeVirtualWorld({ "flat.arch": plan(flat.replaceAll('label "北"', 'label ""')) });
  const src = plan(
    'import "flat.arch" as apartment\nlevel 0 { place apartment() as wing at (0,0) } level 1 { place apartment() as wing at (5000,5000) rotate 90 }',
  );
  const out = compile(src, { world });
  expect(out.errors).toEqual([]);
  expect(out.pages!.map((page) => page.scene!.walls!.flatMap((w) => w.openings.map((o) => o.at)))).toEqual([
    expect.arrayContaining([
      { x: 2750, y: 0 },
      { x: 4000, y: 1300 },
    ]),
    expect.arrayContaining([
      { x: 5000, y: 7750 },
      { x: 3700, y: 9000 },
    ]),
  ]);
  expect(
    points(
      plan(
        "wall id=w exterior thickness 100 { (0,0) (4000,0) } for i in 0..2 { window on w at 500 + i * 1800 from start to jamb width 800 }",
      ),
    ),
  ).toEqual([
    [900, 0, 800],
    [2700, 0, 800],
  ]);
});

it.each([
  ["rotate 90 mirror x", "9000,9000", 5, 8640, 5345],
  ["rotate 90", "9000,9000", 5, 8640, 12655],
  ["rotate 90 mirror x", "9001,9002", 5, 8640, 5345],
  ["rotate 90 mirror x", "9000.124,9000.432", 0.1, 8640.1, 5345.4],
] as const)("replays a local move in a %s instance placed at %s", (transform, offset, grid, x, y) => {
  const lead = "at 2670 from face start to jamb";
  const body = survey(false) + inside(false).replace("at 3535", lead);
  const src = plan(`grid ${grid} component part() { ${body} } place part() as one at (${offset}) ${transform}`);
  expect(compile(src).errors).toEqual([]);
  const code = "W_OPENING_AT_JUNCTION";
  const warning = lint(src).find((d) => d.code === code)!;
  const hint = /at [\d.]+ from face start to jamb/.exec(warning.hints!.join(" "))![0];
  expect(hint).toBe("at 2430 from face start to jamb");
  const fixed = src.replace(lead, hint);
  expect(points(fixed)).toContainEqual([x, y, 1010]);
  expect(lint(fixed).map((d) => d.code)).not.toContain(code);
});

it("explains how to preserve a measured position with a face or grid refusal", () => {
  const fix = ERROR_CATALOG.E_OPENING_DATUM!.fix;
  expect(fix).toContain("face");
  expect(fix).toMatch(/grid.*width.*centre/);
});
