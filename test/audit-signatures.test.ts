/**
 * The nightly signature audit (`scripts/audit-signatures.mjs`) passes over one error only: ETARGET for
 * the root package's own version while npm does not have it. Another package, another version, another
 * error or an unreadable registry stays red, and after the expected error the other packages are still
 * audited: npm stops at its first error, so the second run is the verdict. npm itself is a stub here.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { npmPrinted } from "./helpers/npm-pack.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { auditSignatures as audit } from "../scripts/audit-signatures.mjs";

type Reply = { status: number | null; stdout?: string; stderr?: string };
const auditSignatures = audit as (o: {
  root: string;
  run: (args: string[]) => Reply;
  log: (s: string) => void;
}) => number;

const NAME = "@chanmeng666/archlang";
const root = mkdtempSync(join(tmpdir(), "archlang-audit-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const file = join(root, "package.json");
/** Unusual spacing on purpose: the file must come back byte for byte. */
const TEXT = `{ "name": "${NAME}",\n    "version": "1.62.0", "private": false }\n`;

const CLEAN: Reply = { status: 0, stdout: "audited 579 packages in 6s\n" };
/** npm 10's own text (issue #776). */
const etarget = (spec: string): Reply => ({
  status: 1,
  stderr:
    `npm error code ETARGET\nnpm error notarget No matching version found for ${spec}.\n` +
    "npm error notarget In most cases you or one of your dependencies are requesting\n" +
    "npm error notarget a package version that doesn't exist.\n",
});
const VERSIONS: Reply = { status: 0, stdout: '["1.60.0", "1.61.0"]' };
const dates = (...versions: string[]): Reply => ({
  status: 0,
  stdout: JSON.stringify(Object.fromEntries(["created", "modified", ...versions].map((v) => [v, "2026-11-14"]))),
});
const TIME = dates("1.60.0", "1.61.0");

/** Run the audit against stubbed replies: `audits` in order, then the version list and the publish dates. */
function night(audits: Reply[], versions: Reply = VERSIONS, time: Reply = TIME, text = TEXT) {
  writeFileSync(file, text);
  const roots: string[] = [];
  const log: string[] = [];
  let views = 0;
  const exit = auditSignatures({
    root,
    run: (args) => {
      if (args[0] === "view") {
        views++;
        expect(args).toEqual(["view", NAME, views === 1 ? "versions" : "time", "--json"]);
        return views === 1 ? versions : time;
      }
      expect(args).toEqual(["audit", "signatures"]);
      roots.push(JSON.parse(readFileSync(file, "utf8")).version);
      const reply = audits[roots.length - 1];
      if (!reply) throw new Error("an audit too many");
      return reply;
    },
    log: (s) => log.push(s),
  });
  expect(readFileSync(file, "utf8")).toBe(text);
  return { exit, roots, views, log: log.join("\n") };
}

describe("the nightly signature audit", () => {
  it("expects the root's own unpublished version, says so, and audits the rest at a published one", () => {
    const r = night([etarget(`${NAME}@1.62.0`), CLEAN]);
    expect(r.exit).toBe(0);
    expect(r.roots).toEqual(["1.62.0", "1.61.0"]);
    expect(r.log).toContain(`EXPECTED: ${NAME}@1.62.0 is this repository's own version and was never on npm`);
    expect(r.log).toContain("audited 579 packages");
  });

  it("a clean audit runs once and asks nothing more", () => {
    expect(night([CLEAN])).toMatchObject({ exit: 0, roots: ["1.62.0"], views: 0 });
  });

  it("stays red when the second run finds a bad signature or another missing version", () => {
    const invalid: Reply = { status: 1, stdout: "1 package has an invalid registry signature:\n\nleft-pad@1.3.0\n" };
    const r = night([etarget(`${NAME}@1.62.0`), invalid]);
    expect(r.exit).toBe(1);
    // The heading claims nothing about the result: this second run failed.
    const heading = `second audit, with the root at 1.61.0, because ${NAME}@1.62.0 is not on npm yet:`;
    expect(r.log.split("\n")[0]).toBe(`audit-signatures: ${heading}`);
    // The issue quotes the first 2,000 bytes: the finding comes before the expected error.
    expect(r.log.indexOf("left-pad@1.3.0")).toBeGreaterThan(-1);
    expect(r.log.indexOf("left-pad@1.3.0")).toBeLessThan(r.log.indexOf("EXPECTED"));
    expect(r.log.indexOf("EXPECTED")).toBeLessThan(r.log.indexOf("npm error code ETARGET"));
    expect(night([etarget(`${NAME}@1.62.0`), etarget("left-pad@9.9.9")]).exit).toBe(1);
    // A second run that was killed has no exit code; that is no pass.
    expect(night([etarget(`${NAME}@1.62.0`), { status: null }]).exit).toBe(1);
  });

  it.each([
    ["another package", "left-pad@1.62.0"],
    ["a package whose name starts with the root's", `${NAME}-mcp@1.62.0`],
    ["the root at another version", `${NAME}@1.61.9`],
    ["the root at a version that starts with its own", `${NAME}@1.62.0-rc.1`],
  ])("stays red on ETARGET for %s", (_, spec) => {
    const r = night([etarget(spec)]);
    expect(r).toMatchObject({ exit: 1, roots: ["1.62.0"], views: 0 });
    expect(r.log).not.toContain("EXPECTED");
  });

  it.each<[string, Reply]>([
    ["a 404 for the root", { status: 1, stderr: `npm error code E404\nnpm error 404 ${NAME}@1.62.0 is not here\n` }],
    ["a network error", { status: 1, stderr: "npm error code ECONNRESET\nnpm error network reset\n" }],
    ["an invalid signature", { status: 1, stdout: "1 package has an invalid registry signature:\n" }],
    ["a second error beside it", { status: 1, stderr: `${etarget(`${NAME}@1.62.0`).stderr}npm error code E401\n` }],
    ["no output", { status: 1 }],
  ])("stays red on %s", (_, reply) => {
    expect(night([reply])).toMatchObject({ exit: 1, roots: ["1.62.0"], views: 0 });
  });

  it("stays red when npm does have the version, or its version list cannot be read", () => {
    const own = etarget(`${NAME}@1.62.0`);
    expect(night([own], { status: 0, stdout: '["1.61.0", "1.62.0"]' })).toMatchObject({ exit: 1, views: 1 });
    expect(night([own], { status: 0, stdout: '"1.62.0"' }).exit).toBe(1);
    expect(night([own], { status: 1, stderr: "npm error code E500\n" }).exit).toBe(1);
    expect(night([own], { status: 0, stdout: "<html>" }).exit).toBe(1);
    expect(night([own], { status: 0, stdout: "[]" }).exit).toBe(1);
  });

  it("reads the version list and the dates as npm 10, 12.0 and 12.2 printed them", () => {
    const ok = (name: string): Reply => ({ status: 0, stdout: npmPrinted(name) });
    const unpublished = TEXT.replace("1.62.0", "99.0.0");
    for (const [versions, time] of [
      ["view-versions.npm-10", "view-time.npm-10"],
      ["view-versions.npm-12.0", "view-time.npm-12"],
      ["view-versions.npm-12.2", "view-time.npm-12"],
    ] as const) {
      const r = night([etarget(`${NAME}@99.0.0`), CLEAN], ok(versions), ok(time), unpublished);
      expect(r, versions).toMatchObject({ exit: 0, roots: ["99.0.0", "1.77.0"] });
      // The root's own version is on npm: nothing is excused.
      const on = night([etarget(`${NAME}@1.62.0`)], ok(versions), ok(time));
      expect(on, versions).toMatchObject({ exit: 1, roots: ["1.62.0"] });
      expect(on.log).toContain("1.62.0 is on npm");
    }
    // npm's error for a version it does not have, exit 1, is no list.
    const missing = { status: 1, stdout: npmPrinted("view-missing.npm-12") };
    expect(night([etarget(`${NAME}@99.0.0`)], missing, TIME, unpublished).exit).toBe(1);
  });

  it("reads a takedown from dates npm 12 wraps", () => {
    const { "1.62.0": _gone, ...rest } = JSON.parse(npmPrinted("view-time.npm-12"))[0] as Record<string, string>;
    expect(_gone).toBeDefined();
    const left: Reply = { status: 0, stdout: JSON.stringify([Object.keys(rest).slice(2)]) };
    const down = night([etarget(`${NAME}@1.62.0`)], left, { status: 0, stdout: npmPrinted("view-time.npm-12") });
    expect(down).toMatchObject({ exit: 1, roots: ["1.62.0"] });
    expect(down.log).toContain("was published and then taken down");
  });

  it("stays red when the version was published and then taken down, or the dates cannot be read", () => {
    const own = etarget(`${NAME}@1.62.0`);
    const r = night([own], VERSIONS, dates("1.60.0", "1.61.0", "1.62.0"));
    expect(r).toMatchObject({ exit: 1, roots: ["1.62.0"], views: 2 });
    expect(r.log).toContain("was published and then taken down");
    expect(r.log).not.toContain("EXPECTED");
    const unreadable = [
      { status: 1 },
      { status: 0, stdout: "" },
      { status: 0, stdout: "{}" },
      { status: 0, stdout: "null" },
    ];
    for (const time of unreadable) expect(night([own], VERSIONS, time)).toMatchObject({ exit: 1, roots: ["1.62.0"] });
  });

  it("puts package.json back when the second run throws", () => {
    // `night` hands out one reply, so the second audit throws from inside the script.
    expect(() => night([etarget(`${NAME}@1.62.0`)])).toThrow("an audit too many");
    expect(readFileSync(file, "utf8")).toBe(TEXT);
  });

  it("is what the nightly job runs, and its exit code still sets the status", () => {
    const yml = readFileSync(join(__dirname, "..", ".github", "workflows", "nightly.yml"), "utf8");
    expect(yml).toMatch(/node scripts\/audit-signatures\.mjs > audit-signatures\.txt 2>&1\r?\n\s+sigs=\$\?/);
    expect(yml).toContain('if [ "$deps" -ne 0 ] || [ "$sigs" -ne 0 ]; then status=advisories; fi');
  });
});
