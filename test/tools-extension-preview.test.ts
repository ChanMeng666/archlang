/** The one-shot extension preview retires old drawings before reading and rejects late results. */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
// @ts-expect-error copyable JavaScript example outside the TypeScript program
import { preview } from "../tools/extend-without-fork/preview.mjs";
// @ts-expect-error copyable JavaScript example outside the TypeScript program
import { compileWithMarkers } from "../tools/extend-without-fork/survey_marker.mjs";
import { withTmpDir } from "./helpers/tmp.js";

const plan = readFileSync("tools/extend-without-fork/example/markers.arch", "utf8").replace("Studio", "工作室");
const wider = plan.replace("r 250", "r 400");
const broken = wider.replace("r 400", "oops 400");

function project(dir: string) {
  const file = join(dir, "plot.arch");
  const save = (text: string) => writeFileSync(file, text);
  const svg = () => readFileSync(file + ".preview.svg", "utf8");
  const logs: string[] = [];
  const errors: string[] = [];
  const io = { log: (s: string) => logs.push(s), error: (s: string) => errors.push(s) };
  // Only the install metadata is synthetic. The package imports resolve to src through the test aliases.
  const host = () => ({ resolved: "src/index.ts", version: "test" });
  const run = (compile?: (source: string) => unknown): Promise<number> => preview(file, { host, compile, io });
  save(plan);
  return { file, save, svg, run, logs, errors };
}

it("ties the drawing to the actual bytes and replaces it on a syntax or read failure", async () => {
  await withTmpDir(async (dir) => {
    const { file, save, svg, run, logs, errors } = project(dir);
    expect(await run()).toBe(0);
    const sha256 = createHash("sha256").update(plan).digest("hex");
    const { run: id, ...info } = JSON.parse(logs[0]!);
    expect(info).toMatchObject({ input: file, resolved: "src/index.ts", version: "test" });
    expect(JSON.parse(logs[1]!)).toEqual({ run: id, bytes: Buffer.byteLength(plan), sha256 });
    expect(svg()).toContain(id);
    expect(svg()).toContain(sha256);
    expect(svg()).toContain('points="-600,-850 -350,-600 -600,-350 -850,-600"');

    save(broken);
    expect(await run()).toBe(1);
    const start = broken.indexOf("oops");
    expect(errors.join("\n")).toContain(`[${start},${start + 4}) error[E_PARSE]`);
    expect(svg()).toContain("No current preview");
    expect(svg()).not.toContain("<polygon");

    save(wider);
    expect(await run()).toBe(0);
    expect(svg()).toContain('points="-600,-1000 -200,-600 -600,-200 -1000,-600"');
    unlinkSync(file);
    expect(await run()).toBe(1);
    expect(errors.join("\n")).toContain("ENOENT");
    expect(svg()).toContain("No current preview");
    expect(svg()).not.toContain("<polygon");

    save(plan);
    expect(await run()).toBe(0);
    unlinkSync(file);
    mkdirSync(file); // stat succeeds, reading the plan fails
    expect(await run()).toBe(1);
    expect(errors.at(-1)).toContain("EISDIR");
    expect(svg()).toContain("No current preview");
    expect(svg()).not.toContain("<polygon");
  });
}, 15000);

it("lets the next run finish first, even on identical input or a failing save", async () => {
  await withTmpDir(async (dir) => {
    const { save, svg, run, errors } = project(dir);
    for (const next of [plan, wider, broken]) {
      save(plan);
      let winner = "";
      let status: number | undefined;
      const late = await run(async (source) => {
        const old = compileWithMarkers(source);
        // Leave the plan untouched in the first case. File stats and hashes cannot order these runs.
        if (next !== plan) save(next);
        status = await run();
        winner = svg();
        return old;
      });
      expect(status).toBe(next === broken ? 1 : 0);
      expect(winner).toContain(next === broken ? "No current preview" : next === wider ? "-600,-1000" : "-600,-850");
      expect(late).toBe(1);
      expect(errors.at(-1)).toContain("Superseded");
      expect(svg()).toBe(winner);
    }
  });
}, 15000);

it("refuses a changed input even before the next command starts", async () => {
  await withTmpDir(async (dir) => {
    const { run, save, svg } = project(dir);
    expect(await run()).toBe(0);
    let during = "";
    const status = await run((source) => {
      during = svg();
      save(broken);
      return compileWithMarkers(source);
    });
    expect(during).toContain("No current preview");
    expect(during).not.toContain("<polygon");
    expect(status).toBe(1);
    expect(svg()).toContain("No current preview");
    expect(svg()).not.toContain("<polygon");
  });
}, 15000);

it("names a lock left by a killed run and takes the previous drawing away", async () => {
  await withTmpDir(async (dir) => {
    const { file, svg, run, errors } = project(dir);
    expect(await run()).toBe(0);
    expect(svg()).toContain("<polygon");
    mkdirSync(file + ".preview.svg.lock");
    expect(await run()).toBe(1);
    expect(errors.join("\n")).toContain(file + ".preview.svg.lock is still there");
    expect(() => svg()).toThrow();
  });
}, 15000);
