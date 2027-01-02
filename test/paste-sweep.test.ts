/** The paste sweep puts each printed text where it points and sorts what the plan then raises. */
import { expect, it } from "vitest";
import { compile, type Diagnostic, lint } from "../src/index.js";
import { NULL_WORLD } from "../src/world.js";
import { inventory, merge, pasteCoverage, printedNext, report, sweepFile } from "../scripts/paste-sweep.js";
import { examples } from "../scripts/slip-sweep.js";

type Turn = (x: number, y: number) => [number, number];
const TURNS: Record<string, Turn> = {
  plain: (x, y) => [x, y],
  mirrored: (x, y) => [5000 - x, y],
  turned: (x, y) => [y, x],
};
const at = (t: Turn, x: number, y: number) => `(${t(x, y).join(",")})`;

/** One clean room but for the missing window, its wall written either way round. The note and the label hold braces. */
function room(t: Turn = TURNS.plain!, reversed = false, extra = ""): string {
  const ring = [
    [0, 0],
    [5000, 0],
    [5000, 4000],
    [0, 4000],
  ].map(([x, y]) => at(t, x!, y!));
  const [w, h] = t(5000, 4000).map(Math.abs);
  return `plan "客厅🏠" {
  # a note with a brace }
  wall id=shell exterior thickness 200 { ${(reversed ? ring.reverse() : ring).join(" ")} close }
  room id=r at (0,0) size ${w === 0 ? 5000 : w}x${h} label "客厅 \\}" uses living
  door at ${at(t, 2500, 4000)} width 900 wall shell swing in
  ${extra}
}
`;
}
const coded = (source: string, code: string): Diagnostic => {
  const found = [...compile(source).diagnostics, ...lint(source)].filter((d) => d.code === code);
  expect(found).toHaveLength(1);
  return found[0]!;
};
/** What the sweep makes of hints this test wrote for the plan's one real finding. */
function pasted(source: string, hints: string[], code = "W_HABITABLE_NO_WINDOW") {
  const real = coded(source, code);
  const ds = [...compile(source).diagnostics, ...lint(source)].map((d) => (d.code === code ? { ...real, hints } : d));
  return inventory({ file: "hand.arch", slip: "-", source }, NULL_WORLD, ds);
}
const hintRows = (r: ReturnType<typeof pasted>) => r.rows.filter((x) => x.channel === "hints");

it("marks a hint that names a wall the plan does not have as not applicable", () => {
  const r = pasted(room(), [
    "Add `window on east_wing at 50% width 1200`.",
    "Add `window on shell at 15% width 1200`.",
    "Add `furniture sofa in parlour anchor top flush size 2000x900`.",
  ]);
  expect(hintRows(r).map((x) => [x.outcome, x.applies])).toEqual([
    ["stays", false],
    ["cleared", true],
    ["stays", false],
  ]);
  expect(report(merge([{ plans: 1, slips: 1, diagnosed: 1, ...r }]), 1)).toContain(
    "| W_HABITABLE_NO_WINDOW | hints | 3 | 1 | 0 | 2 | 0 | 2 |",
  );
});

it.each(Object.keys(TURNS).flatMap((k) => [[k, false] as const, [k, true] as const]))(
  "sorts the four results the same on a %s plan, its ring reversed: %s",
  (name, reversed) => {
    const t = TURNS[name]!;
    const source = room(t, reversed);
    const r = pasted(source, [
      `Add \`window at ${at(t, 2500, 0)} width 1200\`.`,
      `Add \`window at ${at(t, 2500, 4000)} width 1200\`.`,
      "Add `furniture bed in r anchor top-left flush size 1500x2000`.",
      "Add `window at 2500,0) width 1200`.",
    ]);
    expect(hintRows(r).map((x) => [x.outcome, x.applies])).toEqual([
      ["cleared", true],
      ["cleared+new", true],
      ["stays", true],
      ["unparsable", true],
    ]);
    expect(hintRows(r)[1]!.gained).toContain("W_OPENING_OVERLAP");
  },
);

it("pastes statements joined by `and` as one set, and lists a form with holes without filling it", () => {
  const r = pasted(room(), [
    "Add `wall id=new partition thickness 100 { (3000,0) (3000,1000) }` and `window on shell at 15% width 1200`.",
    "Add `window on shell at … width <mm>`, a `window`, or `walls from rooms`.",
  ]);
  expect(hintRows(r).map((x) => x.text)).toEqual([
    "wall id=new partition thickness 100 { (3000,0) (3000,1000) }\nwindow on shell at 15% width 1200",
  ]);
  expect(r.unpasted).toEqual([
    { channel: "hints", code: "W_HABITABLE_NO_WINDOW", why: "placeholder", text: "window on shell at … width <mm>" },
  ]);
});

it("pastes into the storey that raised the finding", () => {
  const storey = (n: number, window: string) => `level ${n} {
    wall id=shell exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
    room id=r at (0,0) size 5000x4000 label "Room ${n}" uses living
    ${window}
  }`;
  const lit = "window on shell at 15% width 1200";
  for (const dark of [0, 1]) {
    const source = `plan "Two" {\n  ${storey(0, dark === 0 ? "" : lit)}\n  ${storey(1, dark === 1 ? "" : lit)}\n}\n`;
    const d = coded(source, "W_HABITABLE_NO_WINDOW");
    expect(d.level).toBe(dark);
    const r = inventory({ file: "two.arch", slip: "-", source }, NULL_WORLD, [
      ...compile(source).diagnostics,
      ...lint(source).filter((x) => x.code !== d.code),
      { ...d, hints: ["Add `window on shell at 40% width 1000`."] },
    ]);
    expect(hintRows(r).map((x) => x.outcome)).toEqual(["cleared"]);
  }
});

it("puts a name over the wrong name and a clause over the same clause, and nowhere else", () => {
  const source = `plan "P" {
  # r_hal and thickness 0.2 in a note stay
  wall id=w exterior thickness 0.2 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r_hall at (0,0) size 5000x4000 label "r_hal"
  furniture table at (r_hal.cx, 2000) size 800x800
  door at (2500,4000) width 900 wall w
  window at (2500,0) width 1200 wall w
}
`;
  const r = inventory({ file: "p.arch", slip: "-", source }, NULL_WORLD);
  expect(r.rows).toMatchObject([
    { code: "W_LENGTH_IN_METRES", channel: "clause", text: "thickness 200", outcome: "cleared" },
    { code: "E_UNKNOWN_REF", channel: "name", text: "r_hall.cx", outcome: "cleared" },
  ]);
});

it("tells the next use of a wrong name from another finding, and the renamed id from another id", () => {
  const source = (uses: string) => `plan "N" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall partition thickness 100 { (4000,0) (4000,4000) }
  room id=r_bed1 at (0,0) size 4000x4000 uses storage
  room id=z_bed2 at (4000,0) size 5000x4000 uses storage
  door at (2000,0) width 900 wall w
  door at (6000,0) width 900 wall w
  ${uses}
}
`;
  const names = (uses: string) =>
    inventory({ file: "n.arch", slip: "id-letter [0,1) z", source: source(uses), renamed: "z_bed2" }, NULL_WORLD);
  // The wrong `swing into` is only read once the wrong `between` is right.
  const twice = names("door between r_bde1 and z_bed2 at center width 900 swing into r_bde1");
  expect(twice.rows).toMatchObject([
    { text: "r_bed1", outcome: "cleared+new", nextUse: true, offer: { id: "r_bed1", renamed: false } },
  ]);
  const twin = names("keep equal depth r_bed1 r_bed2");
  expect(twin.rows).toMatchObject([
    { text: "z_bed2", outcome: "cleared", nextUse: false, offer: { id: "z_bed2", renamed: true } },
  ]);
  // A hint that offers the name the statement holds already: another finding, and not the next use of a wrong name.
  const same = source("keep equal depth r_bed1 r_bed2");
  const wrong = JSON.parse(JSON.stringify(compile(same).diagnostics).replaceAll("z_bed2", "r_bed1"));
  const other = inventory(
    { file: "n.arch", slip: "id-letter [0,1) z", source: same, renamed: "z_bed2" },
    NULL_WORLD,
    wrong,
  );
  expect(other.rows).toMatchObject([
    { text: "r_bed1", gained: ["E_KEEP_SELF"], nextUse: false, offer: { id: "r_bed1", renamed: false } },
  ]);
  const right = names("furniture table at (z_bde2.cx, 1000) size 800x800");
  expect(right.rows).toMatchObject([
    { text: "z_bed2.cx", outcome: "cleared", nextUse: false, offer: { id: "z_bed2", renamed: true } },
  ]);
});

it("applies every edit of a fix, and keeps a maybe-incorrect one apart from the counts", () => {
  const source = room(
    undefined,
    false,
    "door on shell at 101% width 900\n  room id=s right-of rm_mian size 2000x2000",
  ).replace("id=r ", "id=rm_main ");
  const r = inventory({ file: "f.arch", slip: "-", source }, NULL_WORLD);
  const fixes = r.rows.filter((x) => x.channel === "fixes");
  expect(fixes.map((x) => [x.code, x.maybe, x.outcome === "stays"])).toEqual(
    expect.arrayContaining([
      ["E_ATTACH_POS_RANGE", false, false],
      ["E_LAYOUT_REF", true, false],
    ]),
  );
  const text = report(merge([{ plans: 1, slips: 1, diagnosed: 1, ...r }]), 1, new Map([["E_LAYOUT_REF", ["suggest"]]]));
  const [sure, maybe] = text.split("## `maybe-incorrect`");
  expect(sure).toContain("| E_ATTACH_POS_RANGE | fixes | 1 |");
  expect(sure).toMatch(/E_ATTACH_POS_RANGE .*\*\*gap\*\* \|/);
  expect(sure).not.toContain("| E_LAYOUT_REF | fixes |");
  expect(maybe).toMatch(/E_LAYOUT_REF \| fixes \|.* suggest \|/);
});

it("reads `next.hint` off validate --json and every candidate of suggest", () => {
  const source = room().replace("uses living", "uses bedroom");
  const hint = coded(source, "W_BEDROOM_NO_WINDOW").hints![0];
  expect(printedNext(source, process.cwd())).toBe(hint);
  expect(printedNext(room(undefined, false, "window on shell at 15% width 1200"), process.cwd())).toBeUndefined();
  const offered = inventory({ file: "b.arch", slip: "-", source }, NULL_WORLD).rows.filter(
    (x) => x.channel === "suggest",
  );
  expect(offered.length).toBeGreaterThan(1);
  expect(offered.every((x) => x.code === "W_BEDROOM_NO_WINDOW" && x.applies)).toBe(true);
  expect(offered[0]!.outcome).toBe("cleared");
  const next = inventory(
    { file: "b.arch", slip: "-", source },
    NULL_WORLD,
    [{ ...coded(source, "W_BEDROOM_NO_WINDOW"), hints: ["Add `window on shell at 15% width 1200`."] }],
    "Add `window on shell at 15% width 1200`.",
  ).rows;
  expect(next.map((x) => x.channel)).toEqual(expect.arrayContaining(["hints", "next"]));
});

it("knows the codes the older paste tests name and skips their comments", () => {
  const covered = pasteCoverage();
  expect(covered.get("W_ROOM_NO_FIXTURE")).toContain("lint-hint-paste");
  expect(covered.get("E_OPENING_NIB")).toContain("opening-repairs");
  expect(covered.size).toBeGreaterThan(40);
});

it("reports a shipped plan byte for byte the same twice", () => {
  const input = examples(true).find((i) => i.file === "one-room.arch")!;
  const run = () => report(sweepFile(input, 1), 1);
  const first = run();
  expect(first).toMatch(/^Seed 116, 1 draw\. 1 clean plans, [1-9]\d* slips, [1-9]/);
  expect(run()).toBe(first);
});
