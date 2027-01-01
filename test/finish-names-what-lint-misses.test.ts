/**
 * `finish` names every piece `W_ROOM_MISSING_DEFINING` will still warn of in a furnished room, after its own
 * list, and its sheet reasons call the reissue option what the door that prints them calls it (RM9.933).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { finish, lint } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { mkTmp } from "./helpers/tmp.js";

const CODE = "W_ROOM_MISSING_DEFINING";
const PLACED = [0, 90, 180, 270].flatMap((r) => ["", " mirror x"].map((m) => `rotate ${r}${m}`));
const bath = (pieces: string[], name = "bath", x = 0): string[] => [
  `room id=${name} at (${x},0) size 3000x2400 uses bath`,
  ...pieces.map((p, i) => `furniture ${p} in ${name} anchor ${["top-left", "bottom-left", "bottom-right"][i]}`),
];
const plan = (lines: string[]): string => `plan "P" {\n  ${lines.join("\n  ")}\n}`;
const notes = (src: string): string[] => finish(src, { only: "furnish" }).unresolved.map((u) => u.reason);
const warns = (src: string): number => lint(src).filter((d) => d.code === CODE).length;
const TUB = `\`lint\` also warns (\`${CODE}\`) — bath: \`bathtub\` or \`shower\` missing`;

suite("finish names what lint still warns is missing", () => {
  it.each([
    ["as written", (xs: string[]) => xs],
    ["back to front", (xs: string[]) => [...xs].reverse()],
  ] as const)("a bath with a WC and a basin and no tub, %s", (_, write) => {
    const src = plan(write(bath(["wc", "basin"])));
    expect(warns(src)).toBe(1);
    expect(notes(src)).toEqual([
      `"bath" holds every piece finish asks of its use; ${TUB}; finish fills only empty rooms`,
    ]);
    expect(finish(src, { only: "furnish" })).toMatchObject({
      changed: false,
      source: src,
      unresolved: [{ codes: [CODE] }],
    });
  });
  it("its own list first, then what only lint misses", () => {
    expect(notes(plan(bath(["wc"])))).toEqual([
      `"bath" holds furniture but not every piece its use requires — bath: \`basin\` missing; ${TUB}; finish fills only empty rooms`,
    ]);
  });
  it.each(PLACED)("in a placed component: %s", (frame) => {
    const of = (pieces: string[]) =>
      plan([`component unit() {\n    ${bath(pieces).join("\n    ")}\n  }`, `place unit() as u at (0,0) ${frame}`]);
    expect(warns(of(["wc", "basin"]))).toBe(1);
    expect(notes(of(["wc", "basin"]))).toEqual([expect.stringContaining(TUB)]);
    expect([warns(of(["wc", "basin", "shower"])), notes(of(["wc", "basin", "shower"]))]).toEqual([0, []]);
  });
  it("of two rooms on one statement, only the one lint warns of", () => {
    const src = plan([
      "component unit(tub) {\n    room id=b at (0,0) size 3000x2400 uses bath\n    furniture wc in b anchor top-left\n    furniture basin in b anchor bottom-left\n    if tub { furniture shower in b anchor bottom-right }\n  }",
      "place unit(true) as wet at (0,0)",
      "place unit(false) as dry at (6000,0)",
    ]);
    expect(warns(src)).toBe(1);
    expect(finish(src, { only: "furnish" }).unresolved.map((u) => u.room)).toEqual(["dry.b"]);
  });
  it("on each storey, by its level", () => {
    const src = plan([
      `level 0 {\n ${bath(["wc", "basin", "shower"]).join("\n ")}\n }`,
      `level 1 {\n ${bath(["wc", "basin"]).join("\n ")}\n }`,
    ]);
    expect(finish(src, { only: "furnish" }).unresolved.map((u) => [u.room, u.level])).toEqual([["bath", 1]]);
  });
  // A basin that stands in the next room and reaches into this one: `finish` reads the footprint, `lint` the
  // centre (`basinNextDoor`).
  const reach = (...more: string[]) =>
    plan([
      "wall id=w exterior thickness 100 { (0,0) (9000,0) (9000,3000) (0,3000) close }",
      "room id=b at (0,0) size 3000x3000 uses bath",
      "room id=n at (3000,0) size 3000x3000 uses hall",
      "furniture wc in b anchor top-left",
      "furniture shower in b anchor bottom-left",
      "furniture basin at (2800,100) size 500x400",
      ...more,
    ]);
  const BASIN = `"b" holds every piece finish asks of its use; \`lint\` also warns (\`${CODE}\`) — bath: \`basin\` missing; finish fills only empty rooms`;
  it("a basin whose centre is in the next room, with no door to it", () => {
    expect(warns(reach())).toBe(1);
    const note = finish(reach(), { only: "furnish" }).unresolved.find((u) => u.room === "b");
    expect(note).toMatchObject({ reason: BASIN, codes: [CODE] });
  });
  it("and with an opening to it: neither asks", () => {
    const src = reach(
      "wall id=p partition thickness 100 { (3000,1000) (3000,3000) }",
      "opening id=o on p at 1000 width 900",
    );
    expect(warns(src)).toBe(0);
    expect(finish(src, { only: "furnish" }).unresolved.map((u) => u.room)).not.toContain("b");
  });
  it("a basin this run stands in the room next door is counted: the note is of the plan returned", () => {
    const src = reach(
      "room id=c at (-3000,0) size 3000x3000 uses wc",
      "wall id=q exterior thickness 100 { (0,3000) (-3000,3000) (-3000,0) (0,0) }",
      "opening id=o at (0,1500) width 800 wall w",
    );
    expect(warns(src)).toBe(1);
    const r = finish(src, { only: "furnish" });
    expect(r.changes.map((c) => c.text).join("\n")).toContain("furniture basin ");
    expect(warns(r.source)).toBe(0);
    expect(r.unresolved.map((u) => u.room)).not.toContain("b");
  });
  it("a warning the author expects is not named", () => {
    const src = plan([`expect ${CODE} reason "A wash room"`, ...bath(["wc", "basin"])]);
    expect(lint(src).find((d) => d.code === CODE)?.expectation).toBeDefined();
    expect(notes(src)).toEqual([]);
  });
  it("where the two lists agree, or only finish asks, the note is what it was", () => {
    const one = (use: string, piece: string) =>
      notes(plan([`room id=r at (0,0) size 5000x4000 uses ${use}`, `furniture ${piece} in r anchor top-left`]));
    const own = (what: string) => [
      `"r" holds furniture but not every piece its use requires — ${what} missing; finish fills only empty rooms`,
    ];
    expect(one("bedroom", "wardrobe")).toEqual(own("bedroom: `bed`"));
    expect(one("living", "floor_lamp")).toEqual(own("living: `sofa`"));
    expect(one("kitchen", "kitchen_sink")).toEqual(own("kitchen: `stove`, `counter`"));
  });
});

suite("a sheet note names the option as its door does", () => {
  const src = plan(["paper A4", "scale 1:10", "room id=r at (0,0) size 6000x5000 uses living"]);
  it("the library: `reissue: true`", () => {
    const [note] = finish(src, { only: "sheet" }).unresolved;
    expect(note!.reason).toMatch(/; rerun with `reissue: true` to let finish choose the sheet$/);
  });
  it("the reason of a replaced sheet, too", async () => {
    const opts = { only: "sheet", reissue: true } as const;
    expect(finish(src, opts).changes.map((c) => c.reason)).toContainEqual(expect.stringContaining("(`reissue: true`)"));
    const file = join(mkTmp("finish-"), "p.arch");
    writeFileSync(file, src);
    const args = ["finish", file, "--only", "sheet", "--reissue", "--dry-run"];
    for (const out of [(await runArch([...args, "--json"])).stdout, (await runArch(args)).stderr]) {
      expect(out).toContain("(`--reissue`)");
      expect(out).not.toContain("reissue: true");
    }
  });
  it("the CLI: `--reissue`, as JSON and as text", async () => {
    const file = join(mkTmp("finish-"), "p.arch");
    writeFileSync(file, src);
    const args = ["finish", file, "--only", "sheet", "--dry-run"];
    for (const out of [(await runArch([...args, "--json"])).stdout, (await runArch(args)).stderr]) {
      expect(out).toContain("; rerun with `--reissue` to let finish choose the sheet");
      expect(out).not.toContain("reissue: true");
    }
  });
});
