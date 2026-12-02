// The showcase plans' sources load on their first pick (card SR2, examples.ts `LAZY_SOURCES`): a
// gallery card opens the plan's own text, never an empty plan, and an unloaded plan matches nothing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXAMPLE_GROUPS, EXAMPLES, exampleNameFor, exampleSource } from "../src/examples.js";

const lf = (s: string) => s.replace(/\r\n?/g, "\n");
const file = (rel: string) => lf(readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8"));

describe("the showcase presets' lazy sources", () => {
  const items = EXAMPLE_GROUPS.flatMap((g) => g.items);
  const lazy = items.filter((i) => !(i.label in EXAMPLES));

  it("every preset has a source, now or on request, and EXAMPLES holds no empty one", () => {
    expect(lazy.length).toBeGreaterThan(0);
    for (const source of Object.values(EXAMPLES)) expect(source.trim()).not.toBe("");
  });

  it("an unloaded showcase plan matches no text, the empty one included", () => {
    expect(exampleNameFor("")).toBeUndefined();
  });

  it("each loads its own file (kit-of-parts its import-free twin), and is then an example word for word", async () => {
    for (const { label, name } of lazy) {
      const src = await exampleSource(label);
      const twin = name === "kit-of-parts" ? "kit-of-parts.inline" : name;
      expect(lf(src ?? ""), label).toBe(file(`examples/showcase/${twin}.arch`));
      expect(exampleNameFor(src ?? ""), label).toBe(name);
    }
    expect(await exampleSource("No such plan")).toBeUndefined();
  });
});
