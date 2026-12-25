/**
 * The reusable wet room and bedroom (`tools/reusable-parts/`, card AF40): every right and wrong input and
 * every candidate of the task replayed through the command line, and what `check.mjs` measures at the ends of
 * each part's range, in every turn and reflection, on two storeys and beside walls it cannot measure.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { lint, makeVirtualWorld, parse } from "../src/index.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { checkParts, PARTS, readFiles } from "../tools/reusable-parts/check.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { apply, CASES, judge, present, problems, replay, TASK } from "../tools/reusable-parts/replay.mjs";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const DIR = fileURLToPath(new URL("../tools/reusable-parts/", import.meta.url));
const PAIR = "guest-pair.arch";
/** The list with one entry changed. */
const put = <T>(list: T[], at: number, next: T) => list.map((x, i) => (i === at ? next : x));
const pair: Record<string, string> = readFiles(DIR, PAIR);
const run = (args: string[], cwd: string) => runArch(args, { cwd });
const codes = (files: Record<string, string>, entry: string, options = {}): string[] =>
  checkParts(files, entry, options).map((f: { code: string }) => f.code);
/** One plan around the two parts, as a caller would hold it. */
const plan = (body: string) => ({
  ...pair,
  "p.arch": `plan "P" {\n  units mm\n  import "parts/wet-room.arch": wet_room\n  import "parts/bedroom.arch": bedroom\n${body}\n}`,
});
const findings = (files: Record<string, string>) =>
  lint(files["p.arch"]!, { world: makeVirtualWorld(files) }).map((d) => d.code);

suite("the replay", () => {
  it("gives results.txt through the command line, away from the repository", async () => {
    // One at a time: the in-process command line changes the process directory.
    const results = await withTmpDir((dir) => replay(dir, run, 1));
    expect(problems(results)).toEqual([]);
    expect(present(results)).toBe(readFileSync(join(DIR, "results.txt"), "utf8").replaceAll("\r\n", "\n"));
  }, 60_000);

  it("reports a wrong input that nothing caught, a right one that failed and a changed refusal", () => {
    const row = { exit: 0, codes: [], check: [], misplaced: [] };
    const cases = CASES.cases.map((c: { name: string; correct: boolean }) => ({
      ...row,
      name: c.name,
      check: c.correct ? [] : ["size"],
    }));
    const candidates = TASK.candidates.map((c: { name: string; expect: string[] }) => ({
      name: c.name,
      reasons: c.expect,
    }));
    expect(problems({ cases, candidates })).toEqual([]);
    const wrong = cases.findIndex((c: { name: string }) => c.name === "size-of-a-smaller-room");
    expect(problems({ cases: put(cases, wrong, { ...cases[wrong], check: [] }), candidates })).toEqual([
      "size-of-a-smaller-room",
    ]);
    expect(problems({ cases: put(cases, 0, { ...cases[0], misplaced: ["bath_a.wc"] }), candidates })).toHaveLength(1);
    expect(problems({ cases, candidates: put(candidates, 0, { ...candidates[0], reasons: ["x"] }) })).toEqual([
      "task one-number",
    ]);
  });

  it("locks every named object of the start but the three the task may change", () => {
    const ids = [...pair[PAIR]!.matchAll(/^ {2}(?:room|door|window) id=(\w+)/gm)].map((m) => m[1]);
    const placed = [...pair[PAIR]!.matchAll(/^ {2}place (\w+)\(.*\) as (\w+)/gm)].flatMap(([, part, name]) =>
      [...PARTS[part!].ids, ...PARTS[part!].optional].map((id: string) => `${name}.${id}`),
    );
    const free = ["sleep_a.bed", "sleep_a.near", "sleep_a.far"];
    expect([...TASK.locked].sort()).toEqual([...ids, ...placed].filter((id) => !free.includes(id!)).sort());
  });

  it("judges a candidate by its text around the one number, whatever its line ends", async () => {
    const good = apply(pair, [{ file: PAIR, old: "let bed_a = 1600", new: "let bed_a = 1800" }]);
    const crlf = Object.fromEntries(Object.entries(good).map(([p, t]) => [p, (t as string).replaceAll("\n", "\r\n")]));
    const twice = apply(good, [{ file: PAIR, old: "  room id=hall_a", new: "  let spare = 1\n  room id=hall_a" }]);
    await withTmpDir(async (dir) => {
      expect(await judge(crlf, join(dir, "crlf"), run)).toEqual([]);
      expect(await judge(twice, join(dir, "twice"), run)).toEqual([`outside-scope ${PAIR}`]);
    });
  }, 30_000);
});

/** A room of one clear size with one part in it, its door on the side the part is entered from. */
function single(part: string, w: number, d: number, args: string, how: { rotate: number; mirror?: "x" | "y" }) {
  const E = 200;
  const turned = how.rotate % 180 !== 0;
  const [W, D] = turned ? [d, w] : [w, d];
  // The clear room is (100,100) to (100 + W, 100 + D). Find where the part's corners go without a move.
  const map = (x: number, y: number) => {
    let [u, v] = [how.mirror === "x" ? -x : x, how.mirror === "y" ? -y : y];
    for (let t = 0; t < how.rotate; t += 90) [u, v] = [-v, u];
    return [u, v] as const;
  };
  const corners = [map(0, 0), map(w, d)];
  const at = [0, 1].map((k) => 100 - Math.min(corners[0]![k]!, corners[1]![k]!)) as [number, number];
  // The leaf opens by the wet room's basin and by the bedroom's wardrobe side, clear of both.
  const [dx, dy] = map(part === "wet_room" ? 500 : w - 500, -100);
  const [px, py] = [at[0] + dx, at[1] + dy];
  const side = px === 0 ? "left" : px === W + E ? "right" : py === 0 ? "top" : "bottom";
  const from = side === "left" || side === "right" ? py : px;
  const start = side === "left" || side === "right" ? "top" : "left";
  const use = part === "wet_room" ? "bath" : "bedroom";
  const spin = `${how.rotate ? ` rotate ${how.rotate}` : ""}${how.mirror ? ` mirror ${how.mirror}` : ""}`;
  return plan(`  room id=r at (0,0) size ${W + E}x${D + E} label "Room" uses ${use}
  walls from rooms exterior ${E} partition 100
  place ${part}(${w}, ${d}${args}) as it at (${at[0]}, ${at[1]})${spin}
  door id=in on r.${side} at ${from} from r.${start} width 800 swing inward`);
}

suite("what check.mjs measures", () => {
  const frames = [0, 90, 180, 270].flatMap((rotate) => [{ rotate }, { rotate, mirror: "x" as const }]);
  it.each([
    ["wet_room", ", true", []],
    ["bedroom", ", 1800, true", ["W_BEDROOM_NO_WINDOW"]],
  ])("%s fits at both ends of its range, in every turn and reflection", (part, args, known) => {
    const { w, d } = PARTS[part].clear;
    for (const wide of w)
      for (const deep of d)
        for (const how of frames) {
          const files = single(part, wide, deep, args, how);
          const where = `${wide}x${deep} ${JSON.stringify(how)}`;
          expect(codes(files, "p.arch"), where).toEqual([]);
          expect(findings(files), where).toEqual(known);
        }
  });

  it("refuses a room one millimetre outside the range", () => {
    for (const part of ["wet_room", "bedroom"]) {
      const { w, d } = PARTS[part].clear;
      const args = part === "bedroom" ? ", 1600, true" : ", true";
      for (const [wide, deep] of [
        [w[0] - 1, d[0]],
        [w[1] + 1, d[0]],
        [w[0], d[0] - 1],
        [w[0], d[1] + 1],
      ])
        expect(codes(single(part, wide, deep, args, { rotate: 0 }), "p.arch"), `${wide}x${deep}`).toEqual([
          "out-of-range",
        ]);
    }
  });

  it("finds a part made for a room that is wider, narrower, deeper or shallower than this one", () => {
    const files = single("wet_room", 2600, 1900, ", true", { rotate: 90, mirror: "x" });
    const size = "wet_room(2600, 1900, true)";
    expect(files["p.arch"]).toContain(size);
    for (const other of ["2610, 1900", "2590, 1900", "2600, 1910", "2600, 1890"]) {
      const wrong = { ...files, "p.arch": files["p.arch"]!.replace(size, `wet_room(${other}, true)`) };
      expect(codes(wrong, "p.arch"), other).toEqual(["size"]);
    }
  });

  const share = { sameWetWall: [["bath_a", "bath_b"]] };
  it("reads every storey, and pairs wet walls on one storey only", () => {
    const [head, body] = [pair[PAIR]!.indexOf("  room id=hall_a"), pair[PAIR]!.lastIndexOf("}")];
    const storey = (n: number, text: string) => `  level ${n} {\n${text}  }\n`;
    const [lets, rest] = [pair[PAIR]!.slice(0, head), pair[PAIR]!.slice(head, body)];
    const moved = rest.replace("(X + p, 2 * Y - B - p) mirror y", "(X + p, Y + p)");
    expect(moved).not.toBe(rest);
    const two = (upper: string) => ({ ...pair, [PAIR]: `${lets}${storey(1, rest)}${storey(2, upper)}}` });
    expect(parse(two(rest)[PAIR]!).diagnostics).toEqual([]);
    expect(codes(two(rest), PAIR, share)).toEqual([]);
    expect(codes(two(moved), PAIR, share)).toEqual(["entry", "wet-wall"]);
  });

  it("does not take a wall beside the shared one, or a name that is not there, for a shared wet wall", () => {
    expect(codes(pair, PAIR, { sameWetWall: [["bath_a", "sleep_a"]] })).toEqual(["wet-wall"]);
    expect(codes(pair, PAIR, { sameWetWall: [["bath_a", "bath_c"]] })).toEqual(["wet-wall"]);
  });

  const room = (walls: string, r = "at (0,0) size 2650x2100") =>
    plan(`  room id=r ${r} uses bath
  ${walls}
  place wet_room(2450, 1900, true) as it at (100, 100)`);
  it("says not-measured where walls leave a side open or curved, and for a room that is no rectangle", () => {
    const ring = "wall id=s exterior thickness 200 { (0,0) (2650,0) (2650,2100) (0,2100) close }";
    expect(codes(room(ring), "p.arch")).toEqual(["entry"]);
    // No closing run, a run that stops short, a gap between two walls, a curved run, and no wall at all.
    for (const walls of [
      ring.replace(" close", ""),
      "wall id=s exterior thickness 200 { (0,1000) (0,0) (2650,0) (2650,2100) (0,2100) (0,1200) }",
      ring.replace("(0,2100)", "arc (0,2100) radius 4000"),
      "",
    ])
      expect(codes(room(walls), "p.arch"), walls).toEqual(["not-measured"]);
    const cut = "polygon (0,0) (2000,0) (2000,300) (2650,300) (2650,2100) (0,2100)";
    expect(codes(room("walls from rooms exterior 200 partition 100", cut), "p.arch")).toEqual(["not-measured"]);
  });

  it("measures a side of two thicknesses to the thicker wall's face, as the cabin does", () => {
    const cabin = readFiles(DIR, "cabin.arch");
    expect(codes(cabin, "cabin.arch")).toEqual([]);
    const thin = {
      ...cabin,
      "cabin.arch": cabin["cabin.arch"].replace("bedroom(W - X - E,", "bedroom(W - X - e - p,"),
    };
    expect(codes(thin, "cabin.arch")).toEqual(["size"]);
  });

  it("never passes a plan it did not compare", () => {
    expect(codes(plan("  room id=r at (0,0) size 3000x3000"), "p.arch")).toEqual(["no-parts"]);
    expect(codes(plan("  room id="), "p.arch")).toEqual(["cannot-resolve"]);
  });
});

it("each part file carries its source, author, licence and contact, and only the parts are imported", () => {
  expect(
    readdirSync(join(DIR, "parts"))
      .map((f) => `parts/${f}`)
      .sort(),
  ).toEqual(
    Object.values(PARTS as Record<string, { file: string }>)
      .map((p) => p.file)
      .sort(),
  );
  for (const [name, part] of Object.entries(
    PARTS as Record<string, { file: string; ids: string[]; optional: string[] }>,
  )) {
    const text = pair[part.file]!;
    for (const field of ["# Source:", "# Author:", "Licence: MIT.", "# Corrections and withdrawal:"])
      expect(text).toContain(field);
    expect(text).toContain(`component ${name}(`);
    // Every piece has a written id, and parts.json lists them all.
    const pieces = text.split("\n").filter((line) => line.trimStart().startsWith("furniture "));
    expect(pieces.map((line) => line.trim().split(" ")[1])).toEqual(
      [...part.ids, ...part.optional].map((id) => `id=${id}`),
    );
  }
});
