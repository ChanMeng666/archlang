// The showcase plans' sources load on their first pick (card SR2, examples.ts `LAZY_SOURCES`): a
// gallery card opens the plan's own text, never an empty plan, and an unloaded plan matches nothing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LARGE_EXAMPLES } from "../src/large-examples.js";
import { EXAMPLE_GROUPS, EXAMPLES, exampleNameFor, exampleSource, matchLargeExample } from "../src/examples.js";

const lf = (s: string) => s.replace(/\r\n?/g, "\n");
const file = (rel: string) => lf(readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8"));

describe("the gallery presets' lazy sources", () => {
  const items = EXAMPLE_GROUPS.flatMap((g) => g.items);
  const lazy = items.filter((i) => !(i.label in EXAMPLES));

  it("every preset has a source, now or on request, and EXAMPLES holds no empty one", () => {
    expect(lazy.length).toBeGreaterThan(0);
    for (const source of Object.values(EXAMPLES)) expect(source.trim()).not.toBe("");
  });

  it("an unloaded showcase plan matches no text, the empty one included", () => {
    expect(exampleNameFor("")).toBeUndefined();
  });

  it("keeps the library and aquarium sources off the first use", () => {
    expect(Object.keys(LARGE_EXAMPLES).sort()).toEqual(["aquarium", "library"]);
    for (const name of Object.keys(LARGE_EXAMPLES)) {
      expect(lazy.map((item) => item.name)).toContain(name);
      expect(exampleNameFor(file(`examples/${name}.arch`))).toBeUndefined();
    }
  });

  it("recognises the same drafts without a fingerprint table, including CRLF", async () => {
    for (const name of Object.keys(LARGE_EXAMPLES)) {
      const src = file(`examples/${name}.arch`).replaceAll("\n", "\r\n");
      expect(await matchLargeExample(src)).toBe(items.find((i) => i.name === name)!.label);
      expect(await matchLargeExample(src + "# edited")).toBeUndefined();
    }
  });

  it("each loads its own file, and is then an example word for word", async () => {
    for (const { label, name } of lazy) {
      const src = await exampleSource(label);
      const path = name in LARGE_EXAMPLES ? `examples/${name}.arch` : `examples/showcase/${name}.arch`;
      expect(lf(src ?? ""), label).toBe(file(path));
      expect(exampleNameFor(src ?? ""), label).toBe(name);
    }
    expect(await exampleSource("No such plan")).toBeUndefined();
  });

  it("kit-of-parts opens its own file, imports and all, never the import-free twin (card SR8.2)", async () => {
    const kit = items.find((i) => i.name === "kit-of-parts");
    expect(kit).toBeDefined();
    const src = lf((await exampleSource(kit!.label)) ?? "");
    expect(src).toBe(file("examples/showcase/kit-of-parts.arch"));
    expect(src).toMatch(/^\s*import\s+"lib\//m);
  });
});
