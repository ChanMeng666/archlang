/**
 * The showcase set covers the language (showcase-redesign ruling SR-D3, card SR2).
 *
 * `examples/showcase/` is the set the public surfaces show: the plans, their theme variants and
 * the component library `kit-of-parts` imports (`examples/showcase/lib/`). Taken together they
 * must use every element the registry knows, every canonical fixture family, every door, window
 * and outdoor kind, every fence style, every floor and wall material, every built-in theme, and
 * the forms SR-D3 names (`level`, stair flights and winders, `void … rail`, `section`,
 * `component`, `place`, `mirror`, `for`, `if`, `import`, relational placement, `keep`,
 * `status`). `while` is not among them: it is deprecated (`W_WHILE_DEPRECATED`), so a plan that
 * writes it fails `validate --strict`, and the showcase is strict-clean.
 *
 * EVERY LIST IS READ FROM ITS SOURCE OF TRUTH, never retyped: the registry's element defs
 * (`BUILTIN_DEFS`), the fixture family table (`CANONICAL_FIXTURES`, `canonicalFixture`), the
 * grammar's kind tables (`DOOR_KINDS`, `WINDOW_KINDS`, `OUTDOOR_KINDS`, `FENCE_STYLES`), the hatch
 * tables (`FLOOR_MATERIALS`, `KNOWN_MATERIALS`) and `THEMES`. A word added to any of them without
 * a showcase plan that uses it turns this test red.
 *
 * READ FROM THE PARSE TREE, never from the text: each file is parsed (`parse`, the parse-stage
 * `PlanNode`), and every statement of its body, of its control-flow and `level` bodies and of the
 * components it declares is walked. A word in a comment or a label never counts. The library
 * modules are parsed as files of their own, so a family a component draws counts once, where it
 * is written.
 *
 * Defaults count where the language draws them unnamed: a door with no kind is `hinged`, and a
 * wall with no `material` is drawn in `poche` (`DEFAULT_MATERIAL`). Nothing else is inferred.
 *
 * `KNOWN_GAPS` lists what the set does not use yet, each with its reason. It is closed both ways:
 * a gap the set now covers must leave the list, so the list cannot hide coverage that is no
 * longer missing, and every other word must be covered.
 *
 * The second half holds the import-free twin to its claim: `kit-of-parts.inline.arch` (what the
 * playground and every `#z=` link open, since a host without a World cannot resolve `import`)
 * compiles to the same SVG pages and the same `describe()` as `kit-of-parts.arch` with its imports.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlanNode, Statement } from "../src/ast.js";
import { OUTDOOR_KINDS, FENCE_STYLES } from "../src/ast.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { canonicalFixture } from "../src/elements/fixture-families.js";
import { DOOR_KINDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
import { DEFAULT_MATERIAL, FLOOR_MATERIALS, KNOWN_MATERIALS } from "../src/hatches.js";
import { compile, describe as describePlan } from "../src/index.js";
import { parse } from "../src/parser.js";
import { THEMES } from "../src/theme.js";
import { walkFiles } from "./helpers/corpus.js";

const SHOWCASE = "examples/showcase";
const files = walkFiles(SHOWCASE).map((p) => p.replace(/\\/g, "/"));

/** The statement lists a statement can hold: a block's (`level`, `for`, `zone`) body, an `if`'s branches. */
const CHILD_LISTS = ["body", "then", "else"] as const;

function* walk(list: readonly Statement[] | undefined): Generator<Statement> {
  for (const s of list ?? []) {
    if (!s || typeof s !== "object" || typeof (s as { kind?: unknown }).kind !== "string") continue;
    yield s;
    for (const key of CHILD_LISTS) {
      const child = (s as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) yield* walk(child as Statement[]);
    }
  }
}

/** Every statement a file writes: its body and its own components' bodies, recursively. */
function statementsOf(plan: PlanNode): Statement[] {
  const own = [...plan.components.values()].flatMap((c) => [...walk(c.body)]);
  return [...walk(plan.body), ...own];
}

/** What the whole set uses, by category; each value is the set of words used and the files using them. */
type Seen = Map<string, Map<string, Set<string>>>;
const seen: Seen = new Map();
function note(category: string, word: string, file: string): void {
  const cat = seen.get(category) ?? new Map<string, Set<string>>();
  seen.set(category, cat);
  const where = cat.get(word) ?? new Set<string>();
  cat.set(word, where);
  where.add(file);
}

const parseErrors: string[] = [];
for (const file of files) {
  const { plan, diagnostics } = parse(readFileSync(file, "utf8")) as unknown as {
    plan: PlanNode;
    diagnostics?: { severity: string; message: string }[];
  };
  for (const d of diagnostics ?? []) if (d.severity === "error") parseErrors.push(`${file}: ${d.message}`);
  if (!plan) continue;
  if (plan.themeBase) note("theme", plan.themeBase, file);
  if (plan.imports.length > 0) note("form", "import", file);
  if (plan.components.size > 0) note("form", "component", file);
  for (const s of statementsOf(plan)) {
    note("element", s.kind, file);
    switch (s.kind) {
      case "furniture": {
        const family = canonicalFixture(s.category);
        if (family) note("family", family, file);
        break;
      }
      case "door":
        note("door", s.doorKind ?? "hinged", file);
        break;
      case "window":
        if (s.windowKind) note("window", s.windowKind, file);
        break;
      case "outdoor":
        note("outdoor", s.surface, file);
        break;
      case "fence":
        note("fence", s.style, file);
        break;
      case "room":
        if (s.floor) note("floor", s.floor.word, file);
        if (s.rel) note("form", "relational", file);
        break;
      case "wall":
        note("wall-material", s.material ?? DEFAULT_MATERIAL, file);
        if (s.status) note("form", "status", file);
        break;
      case "walls":
        if (s.status) note("form", "status", file);
        break;
      case "stair":
        for (const p of s.pieces ?? []) {
          if (p.kind === "flight") note("form", "flights", file);
          if (p.winders !== undefined) note("form", "winders", file);
        }
        break;
      case "void":
        if (s.rail && s.rail.length > 0) note("form", "void rail", file);
        break;
      case "place":
        if (s.mirror) note("form", "mirror", file);
        break;
      default:
        break;
    }
    if (["level", "section", "place", "for", "if", "keep"].includes(s.kind)) note("form", s.kind, file);
  }
}

/** The forms SR-D3 names, by the key this test notes them under. */
const FORMS = [
  "level",
  "flights",
  "winders",
  "void rail",
  "section",
  "component",
  "place",
  "mirror",
  "for",
  "if",
  "import",
  "relational",
  "keep",
  "status",
] as const;

/** Each category's full vocabulary, read from its source of truth. */
const VOCABULARY: Record<string, readonly string[]> = {
  element: BUILTIN_DEFS.map((d) => d.kind),
  family: CANONICAL_FIXTURES,
  door: DOOR_KINDS,
  window: WINDOW_KINDS,
  outdoor: OUTDOOR_KINDS,
  fence: FENCE_STYLES,
  floor: FLOOR_MATERIALS,
  "wall-material": KNOWN_MATERIALS,
  theme: Object.keys(THEMES),
  form: FORMS,
};

/**
 * What the showcase set does not use yet, by `category:word`, each with its reason. Closed both
 * ways (see the header): add an entry only with a reason that would survive review.
 *
 * Empty since card SR2c: `ferry-terminal` rides an escalator pair up its 5 m ground storey, paves
 * its quayside loggia (`floor paving`), decks the viewing deck above it (`floor deck`) and edges
 * that deck with a glass balustrade drawn plain, with no hatch (`material none`).
 */
const KNOWN_GAPS: Record<string, string> = {
  // RM9.79 ships the form; a showcase site plan that draws its routes is a follow-up, since writing one
  // into a showcase plan re-measures that plan's row in every corpus byte-identity law.
  "element:route": "RM9.79: add to a showcase plan",
  // RM9.146 likewise: a roof window in a showcase plan re-measures that plan in every corpus law.
  "element:roof_window": "RM9.146: add to a showcase plan",
  // RM9.1031 likewise: a squat WC in a showcase plan re-measures that plan in every corpus law.
  "family:squat_wc": "RM9.1031: add to a showcase plan",
};

const missing = (category: string): string[] => {
  const used = seen.get(category) ?? new Map();
  return VOCABULARY[category]!.filter((w) => !used.has(w)).map((w) => `${category}:${w}`);
};

describe("the showcase set (SR-D3)", () => {
  it("is non-trivial and parses with no error", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(parseErrors).toEqual([]);
  });

  it("every vocabulary list is read from source and non-empty", () => {
    for (const [category, words] of Object.entries(VOCABULARY)) {
      expect(words.length, category).toBeGreaterThan(0);
    }
    // The defaults this test counts are real words of their lists.
    expect(DOOR_KINDS).toContain("hinged");
    expect(KNOWN_MATERIALS).toContain(DEFAULT_MATERIAL);
  });

  for (const category of Object.keys(VOCABULARY)) {
    it(`uses every ${category} (bar the recorded gaps)`, () => {
      const gaps = missing(category).filter((k) => !(k in KNOWN_GAPS));
      expect(gaps, `the showcase set uses no ${gaps.join(", ")}`).toEqual([]);
    });
  }

  it("every recorded gap is still a gap, and names a real word", () => {
    for (const key of Object.keys(KNOWN_GAPS)) {
      const [category, word] = key.split(":") as [string, string];
      expect(VOCABULARY[category], key).toBeDefined();
      expect(VOCABULARY[category], key).toContain(word);
      expect(missing(category), `${key} is covered now: remove it from KNOWN_GAPS`).toContain(key);
    }
  });

  it("does not write `while` (deprecated, so not strict-clean)", () => {
    expect([...(seen.get("element")?.keys() ?? [])]).not.toContain("while");
  });
});

describe("kit-of-parts.inline.arch is kit-of-parts.arch with its imports pasted in", () => {
  const withImports = join(SHOWCASE, "kit-of-parts.arch");
  const inline = join(SHOWCASE, "kit-of-parts.inline.arch");
  const world = makeNodeWorld(dirname(withImports));

  it("the original imports and the twin does not", () => {
    const a = parse(readFileSync(withImports, "utf8")).plan as PlanNode;
    const b = parse(readFileSync(inline, "utf8")).plan as PlanNode;
    expect(a.imports.length).toBeGreaterThan(0);
    expect(b.imports).toEqual([]);
  });

  it("compiles to the same pages and the same describe()", () => {
    const a = compile(readFileSync(withImports, "utf8"), { world, noCache: true });
    const b = compile(readFileSync(inline, "utf8"), { noCache: true });
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(b.svg).toBe(a.svg);
    expect((b.pages ?? []).map((p) => p.svg)).toEqual((a.pages ?? []).map((p) => p.svg));
    expect(describePlan(readFileSync(inline, "utf8"))).toEqual(
      describePlan(readFileSync(withImports, "utf8"), { world }),
    );
  });
});
