/**
 * `compile(src, { drawingOnly: true })` (showcase-redesign card SR2b, owner ruling SR-D6): the plan
 * without its sheet furniture, for a picture shown beside something else (the 3D preview's plan
 * image, `packages/archlang-3d/scripts/gen-3d-assets.ts`).
 *
 * The laws, over every shipped plan (`examples/**`, the showcase set and its imports included):
 * - **Opt-in, byte for byte.** `drawingOnly: false` is the default to the byte, every storey. The
 *   option absent is the default by construction, and the corpus pins (`byte-identity-baseline.ts`,
 *   read by `test/iso-byte-identity.test.ts` and `test/height-byte-identity.test.ts`) hold that
 *   default to its measured digests, so a change to the ordinary path fails there.
 * - **The same drawing, cropped.** Its Scene nodes are the default's nodes with the sheet tables
 *   (schedules, legend, notes: the only nodes lowered after the chrome) cut off the end, in order
 *   and equal one by one; a plan with no tables draws the very same nodes. So the option can move
 *   the page and the chrome, never a wall, label or dimension.
 * - **No sheet furniture.** No paper sheet, no title block, no tables.
 * - **Blind summaries.** `describe()` and `lint()` take no such option, and a compile with it
 *   leaves them as they were (the Scene memo never keeps a Scene drawn with it).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import type { World } from "../src/world.js";

const EXAMPLES = resolvePath("examples");

function walk(dir: string): string[] {
  return readdirSync(dir)
    .flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith(".arch") ? [p] : [];
    })
    .sort();
}

/** A World over the plan's own directory, so the plans that `import` are covered too. */
const worldFor = (file: string): World => ({
  read: (p) => {
    try {
      return readFileSync(resolvePath(dirname(file), p), "utf8");
    } catch {
      return null;
    }
  },
});

// A component library under `lib/` is not a plan of its own.
const PLANS = walk(EXAMPLES).filter((f) => !relative(EXAMPLES, f).split(/[\\/]/).includes("lib"));

/** Every storey's drawing: `pages[]` in order, or the one drawing. */
const drawings = (r: ReturnType<typeof compile>) =>
  r.pages ? r.pages.map((p) => ({ svg: p.svg, scene: p.scene })) : [{ svg: r.svg, scene: r.scene }];

suite("drawingOnly: the drawing without its sheet furniture", () => {
  it("covers the shipped corpus, showcase set included (a law over an empty list is not a law)", () => {
    expect(PLANS.length).toBeGreaterThanOrEqual(60);
    expect(PLANS.some((f) => f.includes("showcase"))).toBe(true);
  });

  for (const file of PLANS) {
    const name = relative(EXAMPLES, file).split("\\").join("/");
    it(`${name}: opt-in to the byte, the same nodes less the tables, and no sheet`, () => {
      const src = readFileSync(file, "utf8");
      const world = worldFor(file);
      const full = compile(src, { world, noCache: true });
      expect(full.errors, name).toEqual([]);
      const off = compile(src, { world, noCache: true, drawingOnly: false });
      expect(drawings(off).map((d) => d.svg)).toEqual(drawings(full).map((d) => d.svg));
      const only = compile(src, { world, noCache: true, drawingOnly: true });
      expect(only.errors).toEqual([]);
      const a = drawings(full);
      const b = drawings(only);
      expect(b.length).toBe(a.length);
      for (let i = 0; i < a.length; i++) {
        const fs = a[i]!.scene!;
        const os = b[i]!.scene!;
        const n = os.nodes.length;
        expect(JSON.stringify(os.nodes), `storey ${i + 1}: the drawing's nodes`).toBe(
          JSON.stringify(fs.nodes.slice(0, n)),
        );
        if (!fs.chrome?.tables) expect(n, "no tables: every node").toBe(fs.nodes.length);
        expect(os.sheet).toBeUndefined();
        expect(os.chrome?.titleBlock ?? null).toBeNull();
        expect(os.chrome?.tables).toBeUndefined();
        // The size the root carries on a sheet (true paper millimetres) is gone with the sheet.
        expect(b[i]!.svg.slice(0, b[i]!.svg.indexOf(">"))).not.toMatch(/mm"/);
        // Never a bigger page than the sheet's.
        expect(os.width * os.height).toBeLessThanOrEqual(fs.width * fs.height);
      }
    });
  }

  it("drafting-sheets: the full sheet's title, schedules and notes are gone; every room label stays", () => {
    const file = join(EXAMPLES, "showcase", "drafting-sheets.arch");
    const src = readFileSync(file, "utf8");
    const world = worldFor(file);
    const full = compile(src, { world, noCache: true });
    const only = compile(src, { world, noCache: true, drawingOnly: true });
    expect(full.scene?.sheet).toBeDefined();
    expect(full.scene?.chrome?.tables).toBeDefined();
    expect(full.svg).toContain("Drafting Sheets");
    expect(only.svg).not.toContain("Drafting Sheets");
    expect(only.svg).not.toContain("do not scale from the drawing");
    const rooms = describePlan(src, { world }).rooms.map((r) => r.label ?? r.id);
    const drawn = rooms.filter((label) => full.svg.includes(`>${label}<`));
    expect(drawn.length, "room labels the full sheet draws").toBeGreaterThan(3);
    // A long name wraps in the plan ("Living /" over "Dining"), so it is found word by word.
    for (const label of drawn) for (const word of label.split(/\s+/)) expect(only.svg, label).toContain(word);
  });

  it("describe() and lint() are blind to it, and the compile cache keeps the two drawings apart", () => {
    for (const rel of ["showcase/drafting-sheets.arch", "showcase/riverside-house.arch", "hillside-villa.arch"]) {
      const file = join(EXAMPLES, rel);
      const src = readFileSync(file, "utf8");
      const world = worldFor(file);
      const before = [JSON.stringify(describePlan(src, { world })), JSON.stringify(lint(src, { world }))];
      const full = compile(src, { world }).svg;
      for (const annotate of [false, true]) compile(src, { world, annotate, drawingOnly: true });
      const only = compile(src, { world, drawingOnly: true }).svg;
      expect(only, rel).not.toBe(full);
      expect(compile(src, { world }).svg, rel).toBe(full);
      const after = [JSON.stringify(describePlan(src, { world })), JSON.stringify(lint(src, { world }))];
      expect(after, rel).toEqual(before);
    }
  });
});
