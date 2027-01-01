/**
 * RM9.933. `finish` keeps its own list of what a room requires, and names as well each piece
 * `W_ROOM_MISSING_DEFINING` will still warn of: a room it says nothing of gets no such warning.
 * Its sheet notes name the option as the door that prints them calls it.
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
    expect(finish(src, { only: "furnish" })).toMatchObject({ changed: false, source: src });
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
