/** Sheet D201 is measured back from its drawn faces, and a figure the records do not settle is not on it (AF129). */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { checkDetail, doorDetail, main } from "../tools/editor-host/delivery/detail.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { exampleEvidence } from "../tools/editor-host/delivery/parts.mjs";

// Every expected figure is worked out by hand in docs/plans/product-roadmap/design/four-sheets.md, "door".
type Row = Record<string, any>;
type Point = [number, number];
const inside = { door: "inside" };
const draw = (revision: unknown, evidence: unknown = exampleEvidence(), options: Row = inside): Row =>
  doorDetail(revision, evidence, options);

/** Reads a sheet with a ruler. It knows the page size and the printed scale and uses nothing from the script. */
function ruler(svg: string) {
  const page = /width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
  const unit = Number(page[1]) / Number(page[3]);
  expect(Number(page[2]) / Number(page[4])).toBe(unit);
  const element = (key: string) => svg.split("\n").find((l) => l.includes(` data-key="${key}"`));
  const words = (key: string) => {
    const line = element(key);
    return line?.slice(line.indexOf(">") + 1, line.lastIndexOf("</"));
  };
  const points = (key: string): Point[] => {
    const line = element(key);
    expect(line, key).toBeDefined();
    const listed = / points="([^"]*)"/.exec(line!)?.[1];
    if (listed) return listed.split(" ").map((p) => p.split(",").map(Number) as Point);
    const at = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(line!)![1]);
    return [
      [at("x1"), at("y1")],
      [at("x2"), at("y2")],
    ];
  };
  const scale = (view: string) => Number(words(`scale.${view}`)!.slice("Scale 1:".length));
  // The dimension line itself says which way the sheet is measured.
  const along = (name: string) => {
    const [a, b] = points(`dim.${name}.line`);
    expect(a![0] === b![0] || a![1] === b![1]).toBe(true);
    return a![0] === b![0] ? 1 : 0;
  };
  const gap = (a: number, b: number, view = "section") =>
    Math.round(Math.abs(a - b) * unit * scale(view) * 1000) / 1000;
  const extent = (key: string, axis: number) => {
    const all = points(key).map((p) => p[axis]!);
    return [Math.min(...all), Math.max(...all)] as const;
  };
  return { element, words, points, along, gap, extent };
}

/** One dimension three ways: between its extension lines, along its own line, and as printed. They have to agree. */
function dimension(svg: string, name: string, view = "section") {
  const r = ruler(svg);
  const axis = r.along(name);
  const ends = ["a", "b"].map((end) => {
    const [p, q] = r.points(`dim.${name}.${end}`);
    expect(p![axis], `${name}.${end} is square to the dimension`).toBe(q![axis]);
    return p![axis]!;
  });
  const [p, q] = r.points(`dim.${name}.line`);
  expect([p![axis], q![axis]]).toEqual(ends);
  const mm = r.gap(ends[0]!, ends[1]!, view);
  expect(r.words(`dim.${name}.text`)).toBe(String(mm));
  return { mm, axis, ends };
}
const dimensions = (svg: string) => [...svg.matchAll(/data-key="dim\.(\w+)\.line"/g)].map((m) => m[1]);

/** The example's files with the records passed through `change`. Returning null drops a record. */
function records(change: (r: Row) => Row | null): Row[] {
  return exampleEvidence().map((doc: Row) => {
    const lines = doc.text.trim().split(/\r?\n/);
    const next = lines.map((line: string) => change(JSON.parse(line))).filter((r: Row | null) => r !== null);
    return { ...doc, text: next.map((r: Row) => JSON.stringify(r)).join("\n") };
  });
}
const edit = (part: string, more: Row) => records((r) => (r.part === part ? { ...r, ...more } : r));
const without = (part: string) => records((r) => (r.part === part ? null : r));

it("measures 1000 mm at the stop and 955 mm at the handle from the drawn faces, at 1:10", () => {
  const { svg } = draw(revisions.B);
  const r = ruler(svg);
  expect(dimension(svg, "at_stop_mm").mm).toBe(1000);
  expect(dimension(svg, "at_handle_mm").mm).toBe(955);
  expect(dimension(svg, "opening").mm).toBe(1049);
  expect(dimension(svg, "frame_outside").mm).toBe(1039);
  expect(dimension(svg, "cut_height", "levels").mm).toBe(1000);
  // 1000 mm is 100 mm of paper.
  const [a, b] = dimension(svg, "at_stop_mm").ends;
  expect(b! - a!).toBeCloseTo(100, 6);
  // The extension lines stand on the parts themselves: the leaf's near face, the stop, and the handle's tip.
  const [leafBack, leafFace] = r.extent("leaf", 1);
  const [stop, outer] = r.extent("frame.latch", 1);
  const [, tip] = r.extent("handle", 1);
  expect(a).toBe(leafFace);
  expect(b).toBe(stop);
  expect(dimension(svg, "at_handle_mm").ends).toEqual([tip, stop]);
  expect(r.gap(leafFace, leafBack)).toBe(35);
  expect(r.gap(outer, stop)).toBe(15);
  expect(r.gap(tip, leafFace)).toBe(45);
});

it("says which cut, which way, which floor, which door and which records", () => {
  const sheet = draw(revisions.B);
  const { words } = ruler(sheet.svg);
  expect(words("title.section")).toBe("1  Horizontal section 1000 mm above bedroom finished floor, looking down");
  expect(words("label.floor.reference")).toBe("bedroom finished floor, 0");
  expect(words("leaf.note-1")).toBe("leaf L-01, open 90 degrees");
  expect(words("foot.door")).toBe("Door inside, level 1. See door inside on A101");
  expect(words("foot.files")).toContain(sheet.evidence[1].digest.slice(0, 12));
  expect(words("note.part-2")).toBe("leaf L-01 [assumed]: inside-node.jsonl v1 line 2");
  expect(words("note.at_handle_mm")).toContain("from assumed records");
  expect(words("note.limits")).toContain("Not a site measurement");
  expect(sheet.faces.find((f: Row) => f.name === "leaf.face")).toMatchObject({
    at_mm: 29,
    assumed: true,
    sources: [{ file: "inside-node.jsonl", version: "1", line: 2 }],
  });
});

it("keeps the plan's 989 mm and the entrance's 840 mm off the section and apart from each other", () => {
  const sheet = draw(revisions.B);
  const { words } = ruler(sheet.svg);
  expect(words("note.estimate_mm")).toBe("Plan estimate for this door: 989 mm, not measured on this section");
  expect(words("note.route-1")).toBe("Narrowest on the way to bedroom, by the plan's estimates: 840 mm, set by entry");
  const printed = dimensions(sheet.svg).map((name) => words(`dim.${name}.text`));
  expect(printed.sort()).toEqual(["1000", "1000", "1039", "1049", "955"]);
});

it("does not pass 980 mm at the handle on the strength of any wider figure", () => {
  const ask = (handle_min_mm: number, evidence = exampleEvidence()) =>
    draw(revisions.B, evidence, { ...inside, handle_min_mm });
  const short = ask(980);
  expect(short.asked).toMatchObject({ read_mm: 955, status: "not met", detail: "955 mm is 25 mm short" });
  expect(ruler(short.svg).words("note.asked")).toContain("not met");
  expect(ask(955).asked.status).toBe("met on these records");
  expect(ask(955.001).asked.status).toBe("not met");
  // 1000 at the stop is still known here and does not answer the question.
  const open = ask(980, without("handle"));
  expect(open.readings.at_stop_mm.value_mm).toBe(1000);
  expect(open.asked).toMatchObject({ read_mm: null, status: "unknown" });
  expect(main(["B", "--handle-min", "980"]).code).toBe(1);
  expect(main(["B", "--handle-min", "955"]).code).toBe(0);
  expect(main(["B", "--door", "entry", "--handle-min", "100"]).code).toBe(1);
});

it.each<[string, Row[], string[], string]>([
  ["the whole section", [], ["opening"], "needs the frame and leaf records"],
  [
    "the angle",
    edit("leaf", { angle_deg: undefined }),
    ["opening", "frame_outside", "cut_height"],
    "leaves out angle_deg",
  ],
  ["a right angle", edit("leaf", { angle_deg: 80 }), ["opening", "frame_outside", "cut_height"], "section is at 80"],
  ["the leaf", without("leaf"), ["opening", "frame_outside", "cut_height"], "needs the frame and leaf records"],
  ["the stop", edit("frame", { stop_mm: undefined }), ["opening", "frame_outside", "cut_height"], "leaves out stop"],
  ["the frame", without("frame"), ["opening", "cut_height"], "needs the frame and leaf records"],
])("takes the dimension off the sheet without %s, and says what is missing", (_, evidence, left, why) => {
  const { svg, readings, not_given } = draw(revisions.B, evidence);
  expect(dimensions(svg)).toEqual(left);
  expect(readings.at_stop_mm).toMatchObject({ value_mm: null, reason: expect.stringContaining(why) });
  expect(readings.at_handle_mm.value_mm).toBeNull();
  const { element, words } = ruler(svg);
  for (const key of ["leaf", "face.leaf.face", "handle"]) expect(element(key), key).toBeUndefined();
  expect(words("note.at_stop_mm")).toContain("At the stop: unknown");
  expect(svg).not.toContain(">955<");
  expect(not_given.length).toBeGreaterThan(0);
  expect(words("note.gap-1")).toContain("Not given");
});

it.each<[string, Row[]]>([
  ["the handle", without("handle")],
  ["the handle's projection", edit("handle", { projection_mm: undefined })],
  ["the height of the cut", edit("floor", { cut_mm: undefined })],
  ["the handle's height", edit("handle", { height_mm: undefined, reference: undefined })],
  ["the floor the heights start from", without("floor")],
  ["a cut through the handle", edit("floor", { cut_mm: 900 })],
  ["one level for both heights", edit("handle", { reference: "structural slab" })],
])("keeps the stop and drops the handle without %s", (_, evidence) => {
  const { svg, readings } = draw(revisions.B, evidence);
  expect(dimension(svg, "at_stop_mm").mm).toBe(1000);
  expect(dimensions(svg)).not.toContain("at_handle_mm");
  expect(ruler(svg).element("handle")).toBeUndefined();
  expect(readings.at_handle_mm).toMatchObject({ value_mm: null, reason: expect.any(String) });
});

it("draws nothing of a part whose position is disputed, and does not guess a thickness", () => {
  const turned = draw(revisions.B, edit("leaf", { zero: "south" }));
  expect(turned.problems[0].code).toBe("basis-conflict");
  expect(dimensions(turned.svg)).toEqual(["opening", "cut_height"]);
  expect(ruler(turned.svg).words("note.problem-1")).toContain("basis-conflict: inside frame and leaf");
  const wrongSide = draw(revisions.B, edit("frame", { stop_mm: 20 }));
  expect(dimensions(wrongSide.svg)).toEqual(["opening", "cut_height"]);
  const thin = draw(revisions.B, edit("leaf", { thickness_mm: undefined }));
  expect(dimension(thin.svg, "at_stop_mm").mm).toBe(1000);
  expect(ruler(thin.svg).element("leaf")).toBeUndefined();
  expect(ruler(thin.svg).element("face.leaf.face")).toBeDefined();
});

// One 1049 mm door in a wall between a (west or north) and b (east or south). The wall is drawn from north to
// south or from west to east, and `hinge left` is the jamb where it starts.
const between = (upright: boolean, hinge: string, into: string, width = 1049) => {
  const wall = upright ? "(3000,0) (3000,6000)" : "(0,3000) (6000,3000)";
  const [a, b] = upright ? ["3000x6000", "at (3000,0)"] : ["6000x3000", "at (0,3000)"];
  return {
    id: "1",
    file: "p.arch",
    source: `plan "P" {
  units mm
  grid 1
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=p partition thickness 100 { ${wall} }
  room id=a at (0,0) size ${a}
  room id=b ${b} size ${a}
  door id=d on p at center width ${width} hinge ${hinge} swing into ${into}
}`,
  };
};
const turns = [true, false].flatMap((upright) =>
  ["left", "right"].flatMap((hinge) =>
    ["a", "b"].flatMap((into) => ["hinge", "latch"].map((zero) => ({ upright, hinge, into, zero }))),
  ),
);
it.each(turns)("gives the same readings turned and mirrored: %o", ({ upright, hinge, into, zero }) => {
  const names = upright ? ["north", "south"] : ["west", "east"];
  const edge = names[hinge === "left" ? 0 : 1]!;
  const other = names[hinge === "left" ? 1 : 0]!;
  const from = (mm: number) => (zero === "hinge" ? mm : 1049 - mm);
  const evidence = records((r) => ({
    ...r,
    door: "d",
    revisions: undefined,
    fits: { nominal_mm: 1049, swing_into: into, host: "p" },
    ...(r.zero ? { zero: zero === "hinge" ? edge : other } : {}),
    ...(r.part === "hinge" ? { edge } : {}),
    ...(r.part === "leaf" ? { face_mm: from(29) } : {}),
    ...(r.part === "frame"
      ? { near_mm: Math.min(from(5), from(1044)), far_mm: Math.max(from(5), from(1044)), stop_mm: from(1029) }
      : {}),
  }));
  const { svg, problems } = draw(between(upright, hinge, into), evidence, { door: "d" });
  expect(problems).toEqual([]);
  const stop = dimension(svg, "at_stop_mm");
  expect([stop.mm, dimension(svg, "at_handle_mm").mm]).toEqual([1000, 955]);
  expect(stop.axis).toBe(upright ? 1 : 0);
  // The leaf hangs at the hinge's end of the opening and stands in the room it opens into.
  const r = ruler(svg);
  const [first, last] = dimension(svg, "opening").ends;
  const [low, high] = r.extent("leaf", stop.axis);
  const nearFirst = (low + high) / 2 < (first! + last!) / 2;
  expect(nearFirst).toBe(hinge === "left");
  const wall = r.extent(`wall.${names[0]}`, 1 - stop.axis);
  const leaf = r.extent("leaf", 1 - stop.axis);
  if (into === "a") expect(leaf[1]).toBeLessThanOrEqual(wall[0]);
  else expect(leaf[0]).toBeGreaterThanOrEqual(wall[1]);
  expect(r.gap(...r.extent("leaf", stop.axis))).toBe(35);
});

it("keeps half millimetres and a smaller printed scale true", () => {
  const wide = (width: number) =>
    records((r) => ({
      ...r,
      door: "d",
      revisions: undefined,
      fits: { nominal_mm: width, swing_into: "a", host: "p" },
      ...(r.part === "frame" ? { far_mm: width - 5, stop_mm: width - 20.25 } : {}),
      ...(r.part === "handle" ? { projection_mm: 45.5 } : {}),
    }));
  // 1049 - 20.25 - 29, and 45.5 less.
  const fine = draw(between(true, "left", "a"), wide(1049), { door: "d", handle_min_mm: 955 }) as Row;
  expect(dimension(fine.svg, "at_stop_mm").mm).toBe(999.75);
  expect(dimension(fine.svg, "at_handle_mm").mm).toBe(954.25);
  expect(fine.asked.status).toBe("not met");
  // 1600 mm is the widest at 1:10.
  for (const [width, scale] of [
    [1600, "Scale 1:10"],
    [1601, "Scale 1:20"],
  ] as const) {
    const { svg } = draw(between(true, "left", "a", width), wide(width), { door: "d" });
    expect(ruler(svg).words("scale.section")).toBe(scale);
    expect(dimension(svg, "at_stop_mm").mm).toBe(width - 49.25);
  }
});

const check = (
  svg: string,
  revision: unknown = revisions.B,
  evidence: unknown = exampleEvidence(),
  options: Row = inside,
) => checkDetail(svg, revision, evidence, options) as Row;
const codes = (report: Row) => report.problems.map((p: Row) => p.code);
/** Change one element of a sheet, as somebody who redraws it by hand would. */
const redraw = (svg: string, key: string, change: (line: string) => string) => {
  const lines = svg.split("\n");
  const i = lines.findIndex((l) => l.includes(` data-key="${key}"`));
  const next = change(lines[i]!);
  expect(next, key).not.toBe(lines[i]);
  lines[i] = next;
  return lines.join("\n");
};

it("accepts its own sheet, also with Windows line ends", () => {
  const { svg } = draw(revisions.B);
  expect(check(svg)).toEqual({ ok: true, agrees: true, count: 0, problems: [], asked: null, to_settle: [] });
  expect(check(`${svg.replaceAll("\n", "\r\n")}\r\n`).ok).toBe(true);
});

it("names the face when a dimension runs to the outside of the frame, whatever it prints", () => {
  const { svg } = draw(revisions.B);
  const far = ruler(svg).points("face.frame.far")[0]![1];
  const stop = ruler(svg).points("face.frame.stop")[0]![1];
  const moved = (key: string, from: string) => redraw(from, key, (l) => l.replaceAll(`="${stop}"`, `="${far}"`));
  const longer = moved("dim.at_stop_mm.line", moved("dim.at_stop_mm.b", svg));
  const honest = check(redraw(longer, "dim.at_stop_mm.text", (l) => l.replace(">1000<", ">1015<")));
  expect(honest.problems[0]).toEqual({
    code: "wrong-face",
    key: "dim.at_stop_mm",
    detail: "it runs to frame.far at 1044 mm and belongs on frame.stop, so it reads 1015 mm and not 1000 mm",
  });
  expect(codes(check(longer)).slice(0, 2)).toEqual(["wrong-face", "wrong-number"]);
  // The figure alone is changed.
  const typed = check(redraw(svg, "dim.at_handle_mm.text", (l) => l.replace(">955<", ">1000<")));
  expect(typed.problems).toEqual([
    { code: "wrong-number", key: "dim.at_handle_mm", detail: "it prints 1000 and its lines stand 955 mm apart" },
  ]);
});

it("names the structure when a height starts from it, and the label that calls it something else", () => {
  const evidence = edit("floor", { structure_mm: -60 });
  const { svg } = draw(revisions.B, evidence);
  const at = (key: string) => ruler(svg).points(key)[0]![1];
  const [floor, slab] = [at("face.floor.reference"), at("face.floor.structure")];
  const moved = redraw(svg, "dim.cut_height.a", (l) => l.replaceAll(`="${floor}"`, `="${slab}"`));
  const report = check(moved, revisions.B, evidence);
  expect(report.problems[0]).toMatchObject({ code: "wrong-face", key: "dim.cut_height" });
  expect(report.problems[0].detail).toContain("floor.structure at -60 mm and belongs on floor.reference");
  expect(report.problems[0].detail).toContain("reads 1060 mm and not 1000 mm");
  const label = (l: string) => l.replace("bedroom finished floor, 0", "structural slab, 0");
  expect(codes(check(redraw(draw(revisions.B).svg, "label.floor.reference", label)))).toEqual(["wrong-level"]);
});

it("refuses the sheet of another door, revision or hardware file", () => {
  const entry = draw(revisions.B, exampleEvidence(), { door: "entry" });
  expect(codes(check(entry.svg))).toEqual(["other-door"]);
  // The wall moved and the detail did not change, but the ring on the plan did.
  const moved = check(draw(revisions.B).svg, revisions.C);
  expect(codes(moved).slice(0, 2)).toEqual(["other-revision", "other-input"]);
  expect(moved.problems.map((p: Row) => p.key)).toContain("key.ring");
  const longer = edit("handle", { projection_mm: 55 });
  expect(dimension(draw(revisions.B, longer).svg, "at_handle_mm").mm).toBe(945);
  const stale = check(draw(revisions.B).svg, revisions.B, longer);
  expect(codes(stale).slice(0, 2)).toEqual(["other-input", "wrong-face"]);
  expect(stale.problems[1].detail).toContain("reads 955 mm and not 945 mm");
});

it("refuses a dimension the records no longer support", () => {
  const held = edit("leaf", { angle_deg: undefined });
  const report = check(draw(revisions.B).svg, revisions.B, held);
  const bare = report.problems.filter((p: Row) => p.code === "no-basis");
  expect(bare.map((p: Row) => p.key)).toEqual(["dim.at_stop_mm", "dim.at_handle_mm"]);
  expect(bare[0].detail).toContain("the section leaves out angle_deg");
});

it("notices a page of another size, a covered drawing, a lost line and a file it cannot read", () => {
  const { svg } = draw(revisions.B);
  expect(codes(check(svg.replace('width="420mm" height="297mm"', 'width="210mm" height="148.5mm"')))).toEqual([
    "wrong-scale",
  ]);
  expect(codes(check(redraw(svg, "scale.section", (l) => l.replace("1:10", "1:20"))))).toEqual(["wrong-scale"]);
  const lines = svg.split("\n");
  const [cover] = lines.splice(1, 1);
  lines.splice(-1, 0, cover!);
  expect(codes(check(lines.join("\n")))).toEqual(["differs"]);
  const lost = svg.split("\n").filter((l: string) => !l.includes('data-key="dim.at_handle_mm.a"'));
  expect(codes(check(lost.join("\n")))[0]).toBe("missing-dimension");
  const extra = svg.replace("</svg>", '<rect data-key="patch" x="0" y="0" width="9" height="9"/>\n</svg>');
  expect(codes(check(extra))).toEqual(["extra-item"]);
  const twice = svg.replace(
    "</svg>",
    `${svg.split("\n").find((l: string) => l.includes("dim.at_stop_mm.text"))}\n</svg>`,
  );
  for (const bad of [twice, svg.slice(0, 4000), svg.replace("</svg>", "<g></g></svg>"), `${svg}<!-- -->`, "", "<svg>"])
    expect(codes(check(bad)), bad.slice(-30)).toEqual(["unreadable"]);
  expect(() => check("x".repeat(1024 * 1024 + 1))).toThrow("over 1048576 characters");
  // However many things differ, a hundred are listed and the rest counted.
  const many = Array.from({ length: 5000 }, (_, i) => `<line data-key="x${i}"/>`).join("");
  const full = check(svg.replace("</svg>", `${many}</svg>`));
  expect([full.count, full.problems.length]).toEqual([5000, 100]);
});

it("has no sheet for a door it cannot place or refer back to", () => {
  const B = revisions.B.source as string;
  const of =
    (source: string, door = "d", more: Row = {}) =>
    () =>
      draw({ id: "1", file: "p.arch", source }, [], { door, ...more });
  expect(of(B, "insde")).toThrow("not in revision 1");
  expect(of(B.replace("door id=inside", "door"), "door_1")).toThrow("no id of its own");
  const plain = between(true, "left", "a").source;
  expect(
    of(
      plain.replace(
        "door id=d on p at center width 1049 hinge left swing into a",
        "door sliding id=d on p at center width 1049",
      ),
    ),
  ).toThrow("one hinged leaf");
  const pair = `door id=d on p at 1000 width 700 hinge left\n  door id=e on p at 1700 width 700 hinge right\n`;
  expect(of(plain.replace(/door id=d .*\n/, pair))).toThrow("one hinged leaf");
  expect(of(plain.replace("(3000,0) (3000,6000)", "(2900,0) (3100,6000)").replace("swing into a", ""))).toThrow(
    "slanted or curved",
  );
  const storey = plain.slice(plain.indexOf("  wall id=w"), plain.lastIndexOf("}"));
  const house = `plan "P" {\n  units mm\n  grid 1\n  level 1 "G" {\n${storey}}\n  level 2 "U" {\n${storey.replace("width 1049", "width 900")}}\n}`;
  expect(of(house)).toThrow("on 2 levels");
  const upper = of(house, "d", { level: 2 })();
  expect(dimension(upper.svg, "opening").mm).toBe(900);
  expect(codes(check(upper.svg, { id: "1", file: "p.arch", source: house }, [], { door: "d", level: 1 }))).toEqual([
    "other-door",
  ]);
  const placed = `plan "P" {\n  units mm\n  component c() { door id=d at (0,0) width 700 wall partition }\n  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }\n  wall id=p partition thickness 100 { (3000,0) (3000,6000) }\n  room id=a at (0,0) size 3000x6000\n  place c() as i at (3000,2000)\n}`;
  expect(dimension(of(placed, "i.d")().svg, "opening").mm).toBe(700);
  expect(of(placed.replace("as i at (3000,2000)", "as i at (1500,2000)"), "i.d")).toThrow("no host wall");
});

it("stays readable and on the page with long and awkward names and records", () => {
  const long = `<&"门${"W".repeat(200)}`;
  const evidence = records((r) => ({
    ...r,
    id: `${r.id}${long}`,
    ...(r.reference ? { reference: long } : {}),
  })).map((d) => ({ ...d, file: `${"长".repeat(200)}-${d.file}` }));
  const sheet = draw(revisions.B, evidence, { ...inside, handle_min_mm: 980 });
  expect(dimension(sheet.svg, "at_handle_mm").mm).toBe(955);
  expect(check(sheet.svg, revisions.B, evidence, { ...inside, handle_min_mm: 980 }).agrees).toBe(true);
  const noteLines = [...sheet.svg.matchAll(/data-key="note\.[^"]*" x="215" y="([\d.]+)"[^>]*>([^<]*)</g)];
  expect(noteLines.length).toBeGreaterThan(15);
  expect(Math.max(...noteLines.map((m) => Number(m[1])))).toBeLessThan(271);
  expect(Math.max(...noteLines.map((m) => m[2]!.length))).toBeLessThan(141);
  expect(sheet.faces.find((f: Row) => f.name === "leaf.face").sources[0].file).toHaveLength(218);
  // The place survives when the file's name is cut short.
  expect(sheet.svg).toMatch(/长… v1 line 2</);
  // Four hundred records of one part fill the JSON, never the sheet.
  const leaf = JSON.parse(exampleEvidence()[0].text.split("\n")[1]);
  const many = [0, 1, 2, 3].map((n) => ({
    file: `${n}.jsonl`,
    version: "1",
    text: Array.from({ length: 100 }, (_, i) =>
      JSON.stringify({ ...leaf, id: `L${n}-${i}`, door: `x${i}`, method: "m" }),
    ).join("\n"),
  }));
  const crowded = draw(revisions.B, many);
  expect(crowded.problems).toHaveLength(100);
  expect(crowded.svg.length).toBeLessThan(20_000);
  expect(ruler(crowded.svg).words("note.problem-more")).toContain("more to settle");
});

it("leaves rooms off the small plan rather than growing without end, and keeps the door's own", () => {
  const small = Array.from({ length: 40 }, (_, y) =>
    Array.from({ length: 40 }, (_, x) => `  room id=r${x}_${y} at (${7000 + x * 1000},${y * 1000}) size 1000x1000`),
  ).flat();
  const plan = between(true, "left", "a");
  const source = plan.source.replace("  door id=d", `${small.slice(0, 700).join("\n")}\n  door id=d`);
  const sheet = draw({ ...plan, source }, [], { door: "d" });
  expect(sheet.views.key.rooms_not_drawn).toBeGreaterThan(0);
  expect(ruler(sheet.svg).words("scale.key")).toContain("rooms not drawn");
  expect(sheet.svg.match(/fill="#eef3f8"/g)).toHaveLength(2);
}, 30_000);

it("draws, prints and checks from files", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, body: string) => {
      writeFileSync(join(dir, name), body);
      return join(dir, name);
    };
    const flat = put("flat.arch", revisions.B.source);
    const files = exampleEvidence().map((d: Row) => put(d.file, d.text));
    const own = [flat, ...files, "--door", "inside", "--revision", "B"];
    expect(main(own)).toMatchObject({ code: 0, output: expect.stringContaining("At the handle: 955 mm") });
    expect(JSON.parse(main([...own, "--json"]).output)).toMatchObject({
      sheet: "D201",
      readings: { at_handle_mm: { value_mm: 955 } },
    });
    const sent = put("d201.svg", `${main([...own, "--svg"]).output}\n`);
    expect(main([...own, "--check", sent])).toEqual({
      code: 0,
      output: "The sheet agrees with the plan and the records.",
    });
    expect(main(["A", "--check", sent])).toMatchObject({
      code: 1,
      output: expect.stringContaining("no-basis: dim.at_stop_mm"),
    });
    for (const args of [
      [flat],
      ["D"],
      ["B", "--svg", "--json"],
      ["B", "--level", "x"],
      ["B", "--handle-min", "-1"],
      ["B", "--revision", "C"],
    ])
      expect(() => main(args), args.join(" ")).toThrow("Usage");
  });
});

it.each<[string, string, Row[], number, string, number]>([
  ["a width that is short", "B", exampleEvidence(), 980, "not met, 955 mm is 25 mm short", 1],
  ["a width that is enough", "B", exampleEvidence(), 955, "met on these records, 955 mm", 0],
  ["a width nobody knows", "B", without("handle"), 980, "unknown, there is no reading at the handle", 1],
  ["records that disagree", "B", edit("leaf", { zero: "south" }), 980, "unknown, there is no reading", 1],
])("still answers --handle-min when the sheet sent back agrees: %s", async (_, id, evidence, least, says, code) => {
  await withTmpDir((dir: string) => {
    const put = (name: string, body: string) => {
      writeFileSync(join(dir, name), body);
      return join(dir, name);
    };
    const files = evidence.map((d) => put(d.file, d.text));
    const own = [put("flat.arch", revisions.B.source), ...files, "--door", "inside", "--revision", id];
    const asked = [...own, "--handle-min", String(least)];
    const result = main([...asked, "--check", put("sent.svg", main([...asked, "--svg"]).output)]);
    expect(result.output).toContain("The sheet agrees");
    expect(result.output).toContain(says);
    expect(result.code).toBe(code);
    // Without the question, records that disagree are still something to settle.
    const plain = main([...own, "--check", put("plain.svg", main([...own, "--svg"]).output)]);
    const conflict = evidence.some((d) => d.text.includes('"zero":"south"'));
    expect(plain.code).toBe(conflict ? 1 : 0);
    expect(plain.output.includes("basis-conflict")).toBe(conflict);
    // A sheet that differs does not hide the answer either.
    const wrong = put("wrong.svg", draw(revisions.B, [], { door: "entry" }).svg);
    expect(main([...asked, "--check", wrong])).toMatchObject({ code: 1, output: expect.stringContaining(says) });
  });
});

const fine = (face: number, projection: number, stop: number) =>
  records((r) => ({
    ...r,
    ...(r.part === "leaf" ? { face_mm: face } : {}),
    ...(r.part === "handle" ? { projection_mm: projection } : {}),
    ...(r.part === "frame" ? { stop_mm: stop } : {}),
  }));
it.each([
  // By hand: stop less face, and that less the projection, rounded once to a thousandth.
  [29.0006, 45, 1029.0004, 1000, 955],
  [29.0004, 45.0004, 1029.0004, 1000, 955],
  [29.0004, 45, 1029, 1000, 955],
  [29.0014, 45.0014, 1029.0004, 999.999, 954.998],
  [29.3, 45.1, 1029.3, 1000, 954.9],
])("prints one figure for one width: face %d, handle %d, stop %d", (face, projection, stop, atStop, atHandle) => {
  const evidence = fine(face, projection, stop);
  const sheet = draw(revisions.B, evidence);
  const { words } = ruler(sheet.svg);
  for (const [name, mm] of [
    ["at_stop_mm", atStop],
    ["at_handle_mm", atHandle],
  ] as const) {
    expect(words(`dim.${name}.text`), name).toBe(String(mm));
    expect(sheet.readings[name].value_mm).toBe(mm);
    expect(words(`note.${name}`)).toContain(`: ${mm} mm,`);
    expect(sheet.dims.find((d: Row) => d.name === name).value_mm).toBe(mm);
  }
  expect(check(sheet.svg, revisions.B, evidence).problems).toEqual([]);
});

it("asks the width at the handle before it is rounded", () => {
  const ask = (evidence: Row[], handle_min_mm: number) =>
    draw(revisions.B, evidence, { ...inside, handle_min_mm }).asked;
  // 1029 - 29.0004 - 45 is 954.9996, which the sheet prints as 955.
  expect(ask(fine(29.0004, 45, 1029), 955)).toMatchObject({
    read_mm: 954.9996,
    status: "not met",
    detail: "954.9996 mm before rounding is 0.0004 mm short",
  });
  expect(ask(fine(29.0004, 45, 1029), 954.9996).status).toBe("met on these records");
  // 1029.3 - 29.1 - 45.1 falls a hair short of 955.1 in binary, and is not short.
  expect(ask(fine(29.1, 45.1, 1029.3), 955.1).status).toBe("met on these records");
});

it("says that it is no site measurement however long the lists below it get", () => {
  const long = (c: string) => Array.from({ length: 42 }, () => c.repeat(5)).join(" ");
  const disputed = records((r) => ({
    ...r,
    id: `${r.id} ${long("W")}`,
    method: long("m"),
    ...(r.reference ? { reference: r.part === "handle" ? long("W") : long("M") } : {}),
  }));
  const extra = Array.from({ length: 12 }, (_, i) =>
    JSON.stringify({ ...JSON.parse(disputed[0]!.text.split("\n")[1]), id: `x${i}`, door: `${i} ${long("W")}` }),
  );
  const evidence = [...disputed, { file: "late.jsonl", version: "1", text: extra.join("\n") }];
  const { svg, problems } = draw(revisions.B, evidence, { ...inside, handle_min_mm: 980 });
  expect(problems.length).toBeGreaterThan(6);
  const { words } = ruler(svg);
  expect(words("note.more")).toContain("more lines");
  expect(words("note.limits")).toContain("Not a site measurement");
  expect(words("note.across")).toContain("Only the direction along the wall is to scale");
});

it.each(
  ["north-south", "west-east"].flatMap((wall) =>
    ["a", "b"].flatMap((into) =>
      ["open_plan_living_dining_kitchen", "W".repeat(40), "m".repeat(40)].map((name) => [wall, into, name]),
    ),
  ),
)("keeps both room names on the sheet: %s wall, leaf into %s, %s", (wall, into, name) => {
  const plan = between(wall === "north-south", "left", into!);
  const source = plan.source
    .replace("room id=a", `room id=${name}1`)
    .replace("room id=b", `room id=${name}2`)
    .replace(`swing into ${into}`, `swing into ${name}${into === "a" ? 1 : 2}`);
  const { svg } = draw({ ...plan, source }, [], { door: "d" });
  // Arial's advance in ems, from above: W 0.944, a lower-case letter here 0.556 (m 0.833).
  const ems = (s: string) => [...s].reduce((sum, c) => sum + (c === "W" ? 0.944 : c === "m" ? 0.833 : 0.56), 0);
  for (const key of ["side.into", "side.from"]) {
    const line = ruler(svg).element(key)!;
    const at = (attr: string) => new RegExp(` ${attr}="([^"]*)"`).exec(line)![1]!;
    const said = ruler(svg).words(key)!;
    const length = ems(said) * Number(at("font-size"));
    const before = { start: 0, middle: 0.5, end: 1 }[at("text-anchor")]!;
    const left = Number(at("x")) - before * length;
    expect(left, `${key} ${said}`).toBeGreaterThan(7);
    // The notes start at 215.
    expect(left + length, `${key} ${said}`).toBeLessThan(215);
    expect(said.slice(0, 5)).toBe(name!.slice(0, 5));
  }
});

it("draws a handle from its outermost point alone, and a thick wall at a smaller scale", () => {
  const given = draw(revisions.B, edit("handle", { projection_mm: undefined, zero: "north", outermost_mm: 74 }));
  expect(dimension(given.svg, "at_handle_mm").mm).toBe(955);
  const scale = (thickness: number) => {
    const plan = between(true, "left", "a");
    const source = plan.source.replace("partition thickness 100", `partition thickness ${thickness}`);
    return ruler(draw({ ...plan, source }, [], { door: "d" }).svg).words("scale.section");
  };
  expect([scale(400), scale(401)]).toEqual(["Scale 1:10", "Scale 1:20"]);
});
