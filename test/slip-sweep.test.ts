/** The slip sweep points into the edited UTF-8 text and measures the real dry run on clean plans. */
import { expect, it } from "vitest";
import { candidates, classify, examples, measure, plant, report, sweep } from "../scripts/slip-sweep.js";
import { compile, lint } from "../src/index.js";
import { NULL_WORLD } from "../src/world.js";

const single = `plan "客厅🏠" {
  wall id=shell exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room at (0,0) size 5000x4000 label "客厅" uses living
  door on shell at 60% width 900 swing in
  window on shell at 10% width 1500
}`;
const pair = `plan "Pair" {
  room id=a at (0,0) size 3000x4000 label "A" uses hall
  room id=b at (3000,0) size 3000x4000 label "B" uses hall
  walls from rooms exterior 200 partition 100
  door on a.top at 1500 from start width 900 hinge left swing in
  opening between a and b at 2000 from start width 900
  wall id=rail exterior thickness 200 { (8000,0) (12000,0) }
  window on rail at 25% width 900
}`;
const run = `plan "Run" {
  wall id=w exterior thickness 200 { (0,0) (10000,0) }
  window on w at 1000 width 1000
  window on w at 3000 width 1000
  window on w at 5000 width 1000
  window on w at 95% width 1000
}`;

function editAt(source: string, operator: Parameters<typeof plant>[1]["operator"], text: string) {
  const matches = candidates(source, NULL_WORLD).filter((e) => e.operator === operator && e.before === text);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

it("starts with three clean drawings and plants exactly one slip, even with repeated numbers", async () => {
  for (const source of [single, pair, run]) {
    expect(compile(source).diagnostics).toEqual([]);
    expect(lint(source)).toEqual([]);
  }
  const label = editAt(single, "drop-clause", 'label "客厅"');
  expect(plant(single, label)).toBe(single.replace('label "客厅"', ""));
  expect(await measure({ file: "single.arch", source: single }, label)).toMatchObject({
    count: 0,
    outcome: "silent",
    restored: false,
  });
  const id = editAt(single, "id-letter", "s");
  expect(plant(single, id)).toBe(single.replace("id=shell", "id=zhell"));
  expect(await measure({ file: "single.arch", source: single }, id)).toMatchObject({
    count: 2,
    first: "E_ATTACH_WALL_REF",
    outcome: "elsewhere",
    cover: "-",
  });
  const width = editAt(pair, "overlap", "3000");
  expect(plant(pair, width)).toBe(pair.replace("size 3000x4000", "size 3001x4000"));
  expect(await measure({ file: "pair.arch", source: pair }, width)).toMatchObject({
    count: 3,
    first: "E_ROOMS_OVERLAP",
    outcome: "elsewhere",
  });
  const wall = editAt(run, "drop-statement", "wall id=w exterior thickness 200 { (0,0) (10000,0) }");
  expect(plant(run, wall)).toBe(run.replace(wall.before, ""));
  expect(await measure({ file: "run.arch", source: run }, wall)).toMatchObject({
    count: 5,
    first: "E_ATTACH_WALL_REF",
    outcome: "cascade",
  });
  expect(plant(single, editAt(single, "mm-div-1000", "200"))).toBe(single.replace("thickness 200", "thickness 0.2"));
  expect(plant(pair, editAt(pair, "flip-door", "left"))).toBe(pair.replace("hinge left", "hinge right"));
  expect(plant(single, editAt(single, "flip-door", "in"))).toBe(single.replace("swing in", "swing out"));
  expect(plant(single, editAt(single, "change-use", "living"))).toBe(single.replace("uses living", "uses kitchen"));
});

it("can hit the changed bytes but only restore the original at the last fitting window position", async () => {
  for (const [source, before, restored] of [
    [run, "95", true],
    [run.replace("95%", "90%"), "90", false],
  ] as const) {
    const edit = editAt(source, "past-wall", before);
    expect(plant(source, edit)).toBe(source.replace(`${before}%`, "101%"));
    expect(await measure({ file: "run.arch", source }, edit)).toMatchObject({
      count: 1,
      first: "E_ATTACH_POS_RANGE",
      cover: "span",
      outcome: "hit",
      restored,
    });
  }
  const moved = editAt(single, "past-wall", "60");
  const start = Buffer.from(single).indexOf("60%");
  expect(await measure({ file: "single.arch", source: single }, moved)).toMatchObject({
    site: { start, end: start + 3 },
    oldEnd: start + 2,
    cover: "span",
    restored: false,
  });
});

it("requires full containment in the first diagnostic and checks each file independently", () => {
  const text = "🏠客厅abc";
  const span = { start: 4, end: 6 };
  const direct = { span, message: "here", severity: "error" as const };
  const elsewhere = { ...direct, span: { start: 3, end: 5 } };
  const foreign = { ...direct, file: "other.arch" };
  expect(classify(text, span, [elsewhere, direct]).outcome).toBe("elsewhere");
  expect(classify(text, span, [{ ...foreign, relatedSpans: [foreign] }]).outcome).toBe("elsewhere");
  expect(classify(text, span, [{ ...foreign, relatedSpans: [direct] }])).toMatchObject({
    site: { start: 10, end: 12 },
    outcome: "hit",
    cover: "related",
  });
  expect(classify(text, span, [direct, direct, direct]).outcome).toBe("hit");
  expect(classify(text, span, [direct, direct, direct, direct])).toMatchObject({ outcome: "cascade", cover: "span" });
  const cut = { start: 6, end: 6 };
  expect(classify(text, cut, [direct]).outcome).toBe("elsewhere");
  expect(classify(text, cut, [{ ...direct, span: cut }]).outcome).toBe("hit");
  expect(classify(text, cut, [{ ...direct, span: { start: 5, end: 7 } }]).outcome).toBe("hit");
});

it("counts a component or loop once at its source and ignores comments and unused bodies", () => {
  const source = `plan "Names" {
  # hinge left uses living label "not a clause"
  component repeated() {
    room at (0,0) size 1000x1000 label "" uses hall
  }
  component unused() {
    room at (0,0) size 2000x2000 label "unused" uses hall
  }
  level 0 {
    place repeated() as a at (0,0)
    place repeated() as b at (3000,0) mirror x
  }
  level 1 {
    for i in 0..2 {
      room at (i * 2000,0) size 1000x1000 label "同名" uses hall
    }
  }
}`;
  const edits = candidates(source, NULL_WORLD);
  expect(
    edits
      .filter((e) => e.operator === "drop-clause")
      .map((e) => e.before)
      .sort(),
  ).toEqual(['label ""', 'label "同名"']);
  expect(edits.filter((e) => e.operator === "change-use")).toHaveLength(2);
  expect(edits.filter((e) => e.operator === "drop-statement")).toHaveLength(2);
  expect(edits).toHaveLength(6);
});

it("rejects stale, empty or unchanged edits and names operators with no text to sample", async () => {
  const edit = editAt(single, "past-wall", "60");
  expect(() => plant(single.replace("60%", "50%"), edit)).toThrow("past-wall");
  expect(() => plant(single, { ...edit, before: "" })).toThrow("past-wall");
  expect(() => plant(single, { ...edit, after: "60" })).toThrow("past-wall");
  await expect(sweep([{ file: "single.arch", source: single }])).rejects.toThrow("No editable text for overlap");
});

it("samples both shipped plans, accounts for rejected inputs and reports actual counts", async () => {
  const inputs = [
    ...examples(true),
    { file: "broken.arch", source: 'plan "broken" {' },
    { file: "warn.arch", source: single.replace("window on shell at 10% width 1500", "") },
  ];
  const result = await sweep(inputs);
  expect(result.clean).toBe(2);
  expect(result.excluded).toHaveLength(2);
  expect(result.excluded[0]).toContain("broken.arch (E_");
  expect(result.excluded[1]).toBe("warn.arch (W_HABITABLE_NO_WINDOW)");
  expect(result.rows).toHaveLength(14);
  expect(result.rows.find((r) => r.operator === "overlap")).toMatchObject({
    file: "accessible.arch",
    cover: "related",
    first: "W_ROOM_OVERLAP",
    outcome: "hit",
  });
  const output = report(result);
  expect(output).toContain("| past-wall | 2 | 1 | 1 | 0 | 0 | 0 | 0 |");
  expect(output).toContain("| drop-statement | 18 | 2 | 0 | 2 | 0 | 0 | 0 |");
  expect(output.split("\n").filter((line) => line.startsWith("| ") && line.includes(".arch |"))).toHaveLength(14);
});

it("repeats the same eight seeded draws byte for byte", async () => {
  const inputs = [{ file: "pair.arch", source: pair }];
  const first = await sweep(inputs);
  expect(first.rows).toHaveLength(8);
  expect(first.rows.find((r) => r.operator === "drop-clause")).toMatchObject({
    site: { start: Buffer.from(pair).indexOf('label "B"'), end: Buffer.from(pair).indexOf('label "B"') },
  });
  expect(report(await sweep(inputs))).toBe(report(first));
});
