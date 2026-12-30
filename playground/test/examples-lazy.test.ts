// The showcase plans' sources load on their first pick (card SR2, examples.ts `LAZY_SOURCES`): a
// gallery card opens the plan's own text, never an empty plan, and an unloaded plan matches nothing.
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { readExampleRows, showcaseDigests } from "../scripts/example-rows.mjs";
import { LARGE_EXAMPLES } from "../src/large-examples.js";
import { EXAMPLE_GROUPS, EXAMPLES, builtInLabelFor, exampleNameFor, exampleSource } from "../src/examples.js";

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

  it("keeps the four large top-level sources off the first use", () => {
    expect(Object.keys(LARGE_EXAMPLES).sort()).toEqual(["aquarium", "courtyard-house", "garden-house", "library"]);
    for (const name of Object.keys(LARGE_EXAMPLES)) {
      expect(lazy.map((item) => item.name)).toContain(name);
      expect(exampleNameFor(file(`examples/${name}.arch`))).toBeUndefined();
    }
  });

  it("recognises both homes before a pick, including pasted CRLF text, but never a one-character edit", async () => {
    vi.resetModules();
    vi.stubGlobal("crypto", webcrypto);
    try {
      const fresh = await import("../src/examples.js");
      const builtIns = showcaseDigests(".", readExampleRows("."), Object.keys(LARGE_EXAMPLES));
      for (const name of ["courtyard-house", "garden-house"]) {
        const src = file(`examples/${name}.arch`).replaceAll("\n", "\r\n");
        const changed = "!" + src.slice(1);
        expect(await fresh.exampleNameForText(src, builtIns, "edit")).toBe(name);
        expect(await fresh.exampleNameForText(src, builtIns, "event")).toBe(name);
        expect(await fresh.exampleNameForText(changed, builtIns, "edit")).toBeUndefined();
        expect(await fresh.builtInLabelFor(changed, builtIns)).toBeUndefined();
        expect(fresh.exampleNameFor(src)).toBeUndefined();
        expect(await fresh.builtInLabelFor(src, builtIns)).toBe(items.find((i) => i.name === name)!.label);
      }
      // A cold showcase still needs a visit or pick to be named in the gallery after an edit.
      const showcase = file("examples/showcase/first-room.arch");
      expect(await fresh.exampleNameForText(showcase, builtIns, "edit")).toBeUndefined();
      expect(await fresh.exampleNameForText(showcase, builtIns, "event")).toBe("first-room");
      expect(await fresh.builtInLabelFor(showcase, builtIns)).toBe("First Room");
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("falls back to exact home text without Web Crypto and leaves unrelated deferred plans cold", async () => {
    vi.resetModules();
    vi.stubGlobal("crypto", undefined);
    try {
      const fresh = await import("../src/examples.js");
      const home = file("examples/garden-house.arch");
      expect(await fresh.exampleNameForText(home, {}, "edit")).toBe("garden-house");
      expect(await fresh.exampleNameForText(home + " ", {}, "edit")).toBeUndefined();
      expect(await fresh.exampleNameForText(file("examples/courtyard-house.arch"), undefined, "event")).toBe(
        "courtyard-house",
      );
      expect(fresh.exampleNameFor(file("examples/library.arch"))).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("recognises the library even if the aquarium cannot load", async () => {
    // Start with neither source cached. Only the aquarium request fails.
    vi.resetModules();
    const fail = vi.fn().mockRejectedValue(new Error("offline"));
    vi.doMock("../src/large-examples.js", () => ({ LARGE_EXAMPLES: { ...LARGE_EXAMPLES, aquarium: fail } }));
    try {
      const fresh = await import("../src/examples.js");
      const label = items.find((item) => item.name === "library")!.label;
      expect(await fresh.builtInLabelFor(file("examples/library.arch"), undefined)).toBe(label);
      expect(fail).toHaveBeenCalledOnce();
      expect(fresh.exampleNameFor(file("examples/aquarium.arch"))).toBeUndefined();
    } finally {
      vi.doUnmock("../src/large-examples.js");
      vi.resetModules();
    }
  });

  it("recognises the same drafts without a fingerprint table, including CRLF", async () => {
    for (const name of Object.keys(LARGE_EXAMPLES)) {
      const src = file(`examples/${name}.arch`).replaceAll("\n", "\r\n");
      expect(await builtInLabelFor(src, undefined)).toBe(items.find((i) => i.name === name)!.label);
      expect(await builtInLabelFor(src + "# edited", undefined)).toBeUndefined();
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
