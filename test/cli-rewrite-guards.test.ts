/** Hard keeps, sheet fit and the bytes written by fix and transform. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { mkTmp } from "./helpers/tmp.js";

let cwd: string;
let file: string;
beforeEach(() => {
  cwd = mkTmp("arch-rewrite-");
  file = join(cwd, "p.arch");
});

async function json(args: string[], status = 0, input?: string) {
  const r = await runArch([...args, "--json"], { cwd, input });
  expect(r.status, r.stderr).toBe(status);
  return JSON.parse(r.stdout);
}

const doors = `plan "P" {
  wall id=w partition thickness 100 { (0,0) (5000,0) }
  door id=a at (1000,200) width 800 wall w
  door id=b at (3000,200) width 800 wall w
  keep offset a from w 200
  keep offset b from w 0
}
`;
const holds = async () => (await json(["describe", file])).keeps.map((k: { holds: boolean }) => k.holds);

it("fix cannot pay for one broken hard keep by healing the other", async () => {
  writeFileSync(file, doors);
  expect(await holds()).toEqual([true, false]);
  const report = await json(["fix", file, "--backup"]);
  expect(report).toMatchObject({ wrote: false, applied: [], stopReason: expect.stringContaining("hard keep") });
  expect(readFileSync(file)).toEqual(Buffer.from(doors));
  expect(existsSync(file + ".bak")).toBe(false);
  expect((await json(["fix", file, "--force"])).wrote).toBe(true);
  expect(readFileSync(file)).toEqual(
    Buffer.from(
      doors
        .replace("at (1000,200) width 800 wall w", "on w at 20% width 800")
        .replace("at (3000,200) width 800 wall w", "on w at 60% width 800"),
    ),
  );
  expect(await holds()).toEqual([false, true]);
});

it("fix checks both iterations of one keep at the same span", async () => {
  const src = doors.replace(
    "  keep offset a from w 200\n  keep offset b from w 0",
    "  for i in 0..2 { keep offset a from w i * 200 }",
  );
  writeFileSync(file, src);
  expect(await holds()).toEqual([false, true]);
  expect((await json(["fix", file])).stopReason).toContain("hard keep");
  expect(readFileSync(file)).toEqual(Buffer.from(src));
  expect((await json(["fix", file, "--force"])).wrote).toBe(true);
  expect(await holds()).toEqual([true, false]);
});

it("fix allows a soft failure and a shifted, already broken hard keep", async () => {
  const src = doors.replace("from w 200", "from w 200 soft").replace("from w 0", "from w 100");
  writeFileSync(file, src);
  expect(await holds()).toEqual([true, false]);
  expect((await json(["fix", file])).wrote).toBe(true);
  expect(readFileSync(file, "utf8")).toContain("door id=b on w at 60% width 800");
  expect(await holds()).toEqual([false, false]);
});

it("fix checks a hard keep even when earlier warnings fill the report", async () => {
  const src = doors.replace("keep offset a", "for i in 0..500 { keep offset b from w 100 }\n  keep offset a");
  writeFileSync(file, src);
  expect((await json(["fix", file])).stopReason).toContain("hard keep");
  expect(readFileSync(file)).toEqual(Buffer.from(src));
});

const switched = `plan "P" {
  let W = 6001
  room id=a at (0,0) size W x 6000
  if W > 6000 { keep fixed a.right at 6001 }
  else { keep fixed a.right at 6000 }
}
`;
const scale = ["transform", "p.arch", "--scale", "0.4"];

it("transform refuses a newly active failing hard keep before writing", async () => {
  writeFileSync(file, switched);
  expect(await holds()).toEqual([true]);
  const report = await json([...scale, "--backup"], 2);
  expect(report).toMatchObject({ reason: "keep-broken", wrote: false, ok: false });
  expect(report.impact.keeps).toMatchObject({
    broke: [],
    added: [{ grade: "hard", residual_mm: { after: -3600 } }],
    removed: [{ grade: "hard", residual_mm: { before: 0 } }],
  });
  expect(readFileSync(file)).toEqual(Buffer.from(switched));
  expect(existsSync(file + ".bak")).toBe(false);
});

it.each([
  ["6000 soft", false],
  ["2400", true],
] as const)("transform allows a newly active keep at %s", async (limit, held) => {
  const src = switched.replace("at 6000 }", `at ${limit} }`);
  writeFileSync(file, src);
  expect((await json(scale)).wrote).toBe(true);
  const expected = src.replace("W = 6001", "W = 2400").replace("W x 6000", "W x 2400").replace("W > 6000", "W > 2400");
  expect(readFileSync(file)).toEqual(Buffer.from(expected));
  expect(await holds()).toEqual([held]);
});

it("transform allows an already failing hard keep when its residual changes", async () => {
  const src = 'plan "P" { room id=a at (0,0) size 4000x3000 keep fixed a.right at 5000 }';
  writeFileSync(file, src);
  expect(await holds()).toEqual([false]);
  expect((await json(scale)).wrote).toBe(true);
  expect(readFileSync(file)).toEqual(Buffer.from(src.replace("4000x3000", "1600x1200")));
  expect(await holds()).toEqual([false]);
});

it("transform distinguishes a JSON stdin preview from writing the scaled source", async () => {
  const input = 'plan "P" { room at (0,0) size 4000x3000 }';
  const source = 'plan "P" { room at (0,0) size 8000x6000 }';
  const args = ["transform", "-", "--scale", "2"];
  const preview = await json(args, 0, input);
  expect(preview).toMatchObject({ changed: true, wrote: false, target: "-", source });
  expect(preview.written_hash).toBeUndefined();
  expect(await runArch(args, { cwd, input })).toMatchObject({ status: 0, stdout: source });
  expect(existsSync(file)).toBe(false);
  const write = await json([...args, "-o", file], 0, input);
  expect(write).toMatchObject({ changed: true, wrote: true, target: file, written_hash: preview.output_hash });
  expect(readFileSync(file)).toEqual(Buffer.from(source));
});
