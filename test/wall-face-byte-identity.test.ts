/** A source without a measured wall preserves drawings, describe, lint, diagnostics, Scenes and steps (RM9.700). */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { link } from "../src/import.js";
import { compile, describe, lint } from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAll } from "../src/resolve-full.js";
import { NULL_WORLD } from "../src/world.js";
import { SCENE_AND_STEPS } from "./corpus-digests/scene-and-steps.js";
import { type LawApi, lawDigest } from "./helpers/law-digest.js";

const dir = fileURLToPath(new URL("../examples/", import.meta.url));
const api: LawApi = {
  compile,
  describe,
  lint,
  stepsOf(src, world = NULL_WORLD) {
    clearResolveCache();
    const ast = parse(src, BUILTIN_REGISTRY).plan!;
    return evaluationSteps(resolveAll(link(ast, world, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, world));
  },
};

// The room-clear law's shared pre-feature SHA-256 pins, also on 9ab95f778.
const examples = readdirSync(dir)
  .filter((f) => f.endsWith(".arch"))
  .sort();
// The one example added after that table, pinned separately by the room-clear law.
const extra = "examples/courtyard-family.arch";
it("pins the whole example list", () => {
  expect(examples.map((f) => "examples/" + f)).toEqual([...SCENE_AND_STEPS.names, extra].sort());
});
it.each(examples)("%s keeps its pre-face bytes and step count", (name) => {
  const source = readFileSync(join(dir, name), "utf8");
  expect(source).not.toMatch(/\bface[ \t]+(?:left|right)\s*\{/);
  const row = "examples/" + name;
  const digest =
    row === extra ? "17ecb639a09cac466cbf51df765581e03b7e994982ce59fe58764d2c798657e4" : SCENE_AND_STEPS.of(row);
  expect(lawDigest(api, source, makeNodeWorld(dir))).toBe(digest);
});
