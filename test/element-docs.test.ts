/**
 * The element texts hover and completion show (`src/element-docs.ts`, card RM9.489): off the path
 * every compile loads, and still on every definition the library exports.
 */

import { describe, expect, it, vi } from "vitest";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import {
  BUILTIN_REGISTRY,
  clearCache,
  compile,
  completion,
  createRegistry,
  definition,
  type ElementDef,
  hover,
} from "../src/index.js";
import { reach } from "./helpers/import-walk.js";

const TEXTS = "src/element-docs.ts";

describe("element texts", () => {
  it("no compile reaches them; the editor features do (the walk is live)", () => {
    for (const entry of ["src/compile-path.ts", "src/compile.ts", "src/describe-path.ts"])
      expect(reach(entry), entry).not.toContain(TEXTS);
    expect(reach("src/lsp.ts")).toContain(TEXTS);
  });

  it("are written on no element module, where every compile would load them", () => {
    expect(BUILTIN_DEFS.filter((d) => d.doc !== undefined || d.params !== undefined).map((d) => d.kind)).toEqual([]);
  });

  it("are on every built-in of both exported registries, which hold the same definitions", () => {
    for (const registry of [BUILTIN_REGISTRY, createRegistry()]) {
      expect(registry.order.map((d) => d.kind)).toEqual(BUILTIN_DEFS.map((d) => d.kind));
      registry.order.forEach((d, i) => {
        expect(d.doc, d.kind).toMatch(/\S/);
        expect(d.params?.length, d.kind).toBeGreaterThan(0);
        // The core tells a built-in from a plugin by the identity of `resolve` (`pluginDefOf`).
        expect(d.resolve, d.kind).toBe(BUILTIN_DEFS[i]!.resolve);
        expect(registry.byKind.get(d.kind), d.kind).toBe(BUILTIN_REGISTRY.order[i]);
        expect(registry.byKeyword.get(d.keyword), d.kind).toBe(BUILTIN_REGISTRY.order[i]);
      });
    }
  });

  it("reach hover and completion", () => {
    const listed = new Map(completion('plan "P" {\n  \n}', 13).map((c) => [c.label, c.doc]));
    for (const d of BUILTIN_REGISTRY.order) {
      const src = `plan "P" {\n  ${d.keyword} \n}`;
      const said = hover(src, src.indexOf(d.keyword) + 1)?.contents;
      expect(said, d.kind).toContain(d.doc);
      for (const p of d.params!) expect(said, d.kind).toContain(p.doc);
      expect(listed.get(d.keyword), d.kind).toBe(d.doc);
    }
  });

  it("the editor features read the parse `compile()` made of the same source, not one of their own", () => {
    const src = 'plan "P" { units mm grid 50 room id=r at (0,0) size 4000x3000 label "R"\n  zone west {}\n}';
    const fillAt = src.indexOf("{}");
    const defs = [BUILTIN_DEFS.find((d) => d.kind === "room")!, BUILTIN_REGISTRY.byKind.get("room")!];
    const spies = defs.map((d) => vi.spyOn(d, "parse"));
    const parses = () => spies.reduce((n, s) => n + s.mock.calls.length, 0);
    try {
      clearCache();
      compile(src);
      expect(parses()).toBe(1);
      const at = src.indexOf("room") + 1;
      expect(hover(src, at)).not.toBeNull();
      completion(src, src.length - 1);
      definition(src, at);
      expect(completion(src, fillAt)).toMatchObject([{ label: "fill" }]);
      expect(parses()).toBe(1);
      // The count is live: a registry of the caller's own is parsed with.
      hover(src, at, createRegistry());
      expect(parses()).toBe(2);
      expect(completion(src, fillAt, createRegistry())).toMatchObject([{ label: "fill" }]);
      expect(parses()).toBe(3);
    } finally {
      for (const s of spies) s.mockRestore();
      clearCache();
    }
  });

  it("a plugin's own texts are kept, and one with none is given none", () => {
    const room = BUILTIN_REGISTRY.byKind.get("room")!;
    const mine: ElementDef = { ...room, doc: "Mine." };
    const { doc: _doc, params: _params, ...bare } = room;
    expect(createRegistry([mine]).byKind.get("room")).toBe(mine);
    expect(createRegistry([bare]).byKind.get("room")).toBe(bare);
  });
});
