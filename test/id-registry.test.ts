/**
 * Every id prefix in use is registered in `docs/agents/ids.md` (card, backlog item, ruling, finding), every
 * registered prefix is still in use, and every home path exists. The scanner and the id shape are
 * `test/helpers/id-registry.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GENERATORS } from "../scripts/generators.js";
import { homeExists, idOfLine, parseRegistry, scanFiles, scanIds, skippedGenerated } from "./helpers/id-registry.js";

const ROOT = join(__dirname, "..");
const registry = parseRegistry(readFileSync(join(ROOT, "docs/agents/ids.md"), "utf8"));
const registered = new Set(registry.map((r) => r.key));

describe("docs/agents/ids.md registers every id prefix", () => {
  const seen = scanIds(ROOT);

  it("the scan reads the backlog, the plans and the test index", () => {
    const files = scanFiles(ROOT);
    expect(files.length).toBeGreaterThan(20);
    expect(seen.size).toBeGreaterThan(50);
    expect(registry.length).toBeGreaterThan(50);
    expect(new Set(registry.map((r) => r.key)).size, "duplicate registry rows").toBe(registry.length);
  });

  it("no prefix is used that the registry does not list", () => {
    const missing = [...seen].filter(([k]) => !registered.has(k)).map(([k, v]) => `${k} (${v.id} in ${v.file})`);
    expect(missing).toEqual([]);
  });

  it("no registered prefix is unused", () => {
    expect([...registered].filter((k) => !seen.has(k))).toEqual([]);
  });

  it("every home path exists", () => {
    const gone = registry.flatMap((r) => r.homes.filter((h) => !homeExists(ROOT, h)).map((h) => `${r.key}: ${h}`));
    expect(gone).toEqual([]);
    expect(registry.every((r) => r.homes.length > 0)).toBe(true);
  });

  it("a file skipped for its GENERATED marker is an output of scripts/generators.ts", () => {
    const outputs = new Set(GENERATORS.flatMap((g) => g.artifacts));
    const skipped = skippedGenerated(ROOT);
    expect(skipped.length).toBeGreaterThan(0);
    expect(skipped.filter((f) => !outputs.has(f))).toEqual([]);
  });

  it("SR is registered in all three of its forms", () => {
    for (const form of ["card", "backlog", "ruling"]) expect(registered.has(`${form}:SR`), form).toBe(true);
  });
});

describe("the id detector", () => {
  it("reads the four forms", () => {
    expect(idOfLine("### RM4.2 · title")).toMatchObject({ prefix: "RM", form: "card" });
    expect(idOfLine("| SR5c.1 | x |")).toMatchObject({ prefix: "SR", form: "card" });
    expect(idOfLine("- **SR.27** x")).toMatchObject({ prefix: "SR", form: "backlog" });
    expect(idOfLine("- **SR-D10** x")).toMatchObject({ prefix: "SR", form: "ruling" });
    expect(idOfLine("### PS-F1 · x")).toMatchObject({ prefix: "PS", form: "finding" });
    expect(idOfLine("| D9 | x |")).toMatchObject({ prefix: "D", form: "ruling" });
    expect(idOfLine("### EMB.4 · x")).toMatchObject({ prefix: "EMB", form: "card" });
    expect(idOfLine("### ZZ9 · a new programme")).toMatchObject({ prefix: "ZZ", form: "card" });
  });

  it("skips what is not an id", () => {
    for (const l of [
      "SHA-256 of x",
      "UTF-8 text",
      "## A11y of the drawing",
      "M4(2) dwellings",
      "Plain prose 12",
      "RM is a prefix",
    ]) {
      expect(idOfLine(l), l).toBeUndefined();
    }
  });
});
