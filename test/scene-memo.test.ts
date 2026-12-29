/**
 * The Scene memo (`src/scene-memo.ts`, engineering-health EH2.6): `lint()`'s `annotation-overlap`
 * reads the annotated Scene the compile already drew, and nothing a caller does to
 * `compile().scene` can reach lint through it.
 *
 * Byte identity over the corpus is the sweep's (SVG, `compile().diagnostics`, `describe()`,
 * `lint()` with the compile's Scene and without); this file pins the memo's own contract: a hit
 * is reached (with `noCache`, as the playground compiles), a hit equals a fresh draw, the key
 * holds every option that changes the Scene, and a mutated public Scene changes no finding.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe as suite, expect, it } from "vitest";
import { clearCache, compile, lint } from "../src/index.js";
import type { ResolvedPlan } from "../src/ir.js";
import { BUILTIN_RUNTIME } from "../src/registry.js";
import {
  offerScene,
  SCENE_MEMO_MAX,
  SCENE_MEMO_MAX_NODES,
  SCENE_MEMO_MAX_SCENE_NODES,
  sceneMemoStats,
} from "../src/scene-memo.js";
import { memoScene } from "../src/scene-memo-read.js";
import { toScene } from "../src/to-scene.js";
import { AREA_BASIS_NOTE, type Scene } from "../src/scene.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
/** 31 `W_ANNOTATION_OVERLAP` findings, so lint's answer depends on the Scene it reads. */
const STAR = read("test/fixtures/star30.arch");
const STOREYS = read("examples/townhouse.arch");
const ANNOTATED = { noCache: true, annotate: true } as const;

/** The same plan as another source text (a trailing comment): a new parse and new IR objects, the same spans. */
const variant = (src: string, tag: string): string => `${src}\n# ${tag}\n`;
const hits = (): number => sceneMemoStats().hits;
const overlapCount = (src: string): number => lint(src).filter((d) => d.code === "W_ANNOTATION_OVERLAP").length;

beforeEach(() => clearCache());
afterEach(() => clearCache());

suite("lint reuses the compile's Scene", () => {
  it("is reached with noCache, as the playground compiles, once lint has asked for that Scene", {
    timeout: 60_000,
  }, () => {
    const cold = lint(STAR);
    expect(cold.filter((d) => d.code === "W_ANNOTATION_OVERLAP")).toHaveLength(31);
    // Another source text, so the hit below can only come from the compile's offer.
    const other = variant(STAR, "other");
    compile(other, ANNOTATED);
    const before = hits();
    expect(lint(other)).toEqual(cold);
    expect(hits()).toBe(before + 1);
  });

  it("keeps nothing for a compile no lint has asked for (a compile-only caller never pays the copy)", () => {
    compile(STAR, ANNOTATED);
    expect(sceneMemoStats().size).toBe(0);
  });

  it("reaches every storey of a multi-storey plan", () => {
    lint(STAR); // ask
    const pages = compile(STOREYS, ANNOTATED).pages ?? [];
    expect(pages.length).toBeGreaterThan(1);
    const before = hits();
    lint(STOREYS);
    expect(hits()).toBe(before + pages.length);
  });

  it("a memo copy and a flat scene spread carry the same translated sheet note as a miss", () => {
    const src =
      'plan "P" { sheet text { area_basis "Room outlines" } wall partition thickness 200 { (0,0) (900,0) } room at (0,0) size 3000x3000 }';
    const miss = memoScene(resolvePlan(variant(src, "miss")).ir!, ANNOTATED);
    expect(miss[AREA_BASIS_NOTE]).toBe("Room outlines");
    const offered = compile(src, ANNOTATED).scene!;
    expect({ ...offered }[AREA_BASIS_NOTE]).toBe(miss[AREA_BASIS_NOTE]);
    const before = hits();
    const hit = memoScene(resolvePlan(src).ir!, ANNOTATED);
    expect(hits()).toBe(before + 1);
    expect(hit[AREA_BASIS_NOTE]).toBe(miss[AREA_BASIS_NOTE]);
  });

  // The full sweep can exceed 60 s under coverage even with a yield per file.
  const names = readdirSync(new URL("../examples/", import.meta.url)).filter((f) => f.endsWith(".arch"));
  const middle = Math.ceil(names.length / 2);
  const batches = [{ files: names.slice(0, middle) }, { files: names.slice(middle) }];
  it.each(batches)(
    "a hit is the Scene a miss draws, field for field, on every example (batch %#)",
    async ({ files }) => {
      let compared = 0;
      for (const name of files) {
        await yieldToEventLoop();
        const src = read(`examples/${name}`);
        clearCache();
        lint(variant(STAR, "ask")); // ask for the annotated Scene
        const res = compile(src, ANNOTATED); // offer each storey
        if (res.errors.length > 0) continue;
        const { ir, levels } = resolvePlan(src); // the very IR objects the compile drew
        for (const storey of levels.length > 0 ? levels.map((l) => l.ir) : [ir!]) {
          const before = hits();
          const shared = memoScene(storey, { annotate: true });
          expect(hits(), name).toBe(before + 1);
          // The copy leaves out `walls`, the lazy DXF projection no lint reads.
          const { walls: _walls, ...drawn } = toScene(storey, { annotate: true });
          expect("walls" in shared, name).toBe(false);
          expect(shared, name).toStrictEqual(drawn);
          compared++;
        }
      }
      // Require the original floor across the sweep, with neither half able to cover for the other.
      expect(compared).toBeGreaterThan(30 / batches.length);
    },
    60_000,
  );
});

suite("a caller's Scene never reaches lint", () => {
  it("mutating compile().scene after the compile changes no lint finding", () => {
    const cold = lint(STAR);
    clearCache();
    lint(variant(STAR, "ask")); // ask, as the playground's previous render did
    const first = compile(STAR, ANNOTATED);
    const svg = first.svg;
    const scene = first.scene as Scene;
    // What annotation-overlap reads of the nodes: their text, their shapes, their element.
    for (const n of scene.nodes) {
      if (n.prim.t === "text") n.prim.value = "";
      if (n.prim.t === "hatch") n.prim.region.length = 0;
      n.elementId = undefined;
    }
    scene.nodes.length = 0;
    const before = hits();
    expect(lint(STAR)).toEqual(cold);
    expect(hits(), "the lint read the memo, so the mutation was really tested").toBe(before + 1);
    // And a recompile draws the same bytes.
    expect(compile(STAR, ANNOTATED).svg).toBe(svg);
  });

  it("mutating a lint's own diagnostics changes nothing in the next lint", () => {
    const first = lint(STAR);
    const snapshot = JSON.stringify(first);
    for (const d of first) (d as { message: string }).message = "";
    expect(JSON.stringify(lint(STAR))).toBe(snapshot);
  });
});

suite("the key holds every option that changes the Scene", () => {
  it("an accessible compile does not serve lint (its Scene carries a name and caption)", () => {
    lint(STAR); // ask, and keep lint's own Scene
    const res = compile(STAR, { ...ANNOTATED, accessible: true });
    expect(res.scene?.caption).toBeDefined();
    expect(sceneMemoStats().size).toBe(1);
    const before = hits();
    lint(STAR);
    expect(hits()).toBe(before + 1); // lint's own Scene from the ask, not the accessible one
  });

  it("a compile without annotate, with the overlay or under an API theme is not kept for lint", () => {
    lint(variant(STAR, "ask"));
    compile(STAR, { noCache: true });
    compile(STAR, { ...ANNOTATED, overlays: ["circulation"] });
    compile(STAR, { ...ANNOTATED, theme: { wallStroke: "#123456" } });
    expect(sceneMemoStats().size).toBe(1);
    const before = hits();
    expect(overlapCount(STAR)).toBe(31);
    expect(hits()).toBe(before);
  }, 60_000);

  it("clearCache() empties it, and a fresh resolve reads no Scene drawn for another plan object", () => {
    lint(STAR);
    clearCache();
    expect(sceneMemoStats()).toEqual({ size: 0, nodes: 0, hits: 0 });
    lint(STAR);
    expect(hits()).toBe(0);
  });
});

suite("the memo is bounded by count and by weight (hosted isolates have 128 MB)", () => {
  const ANNOTATE = { annotate: true } as const;
  /** A storey of its own (a new IR object) and a synthetic Scene of `n` nodes drawn for it. */
  const heavy = (tag: string, n: number): { ir: ResolvedPlan; scene: Scene } => {
    const ir = resolvePlan(variant(STAR, tag)).ir!;
    const drawn = toScene(ir, ANNOTATE);
    return {
      ir,
      scene: { ...drawn, nodes: Array.from({ length: n }, (_, i) => drawn.nodes[i % drawn.nodes.length]!) },
    };
  };

  it("keeps at most SCENE_MEMO_MAX Scenes", () => {
    expect(SCENE_MEMO_MAX).toBe(4);
    for (let i = 0; i < 12; i++) lint(variant(STAR, `n${i}`));
    expect(sceneMemoStats().size).toBe(SCENE_MEMO_MAX);
  }, 30_000);

  it("never keeps a Scene of more than SCENE_MEMO_MAX_SCENE_NODES nodes", () => {
    expect(SCENE_MEMO_MAX_SCENE_NODES).toBe(60_000);
    lint(variant(STAR, "ask"));
    const kept = sceneMemoStats();
    const over = heavy("over", SCENE_MEMO_MAX_SCENE_NODES + 1);
    offerScene(over.ir, ANNOTATE, BUILTIN_RUNTIME, over.scene);
    expect(sceneMemoStats()).toEqual(kept);
    const at = heavy("at", SCENE_MEMO_MAX_SCENE_NODES);
    offerScene(at.ir, ANNOTATE, BUILTIN_RUNTIME, at.scene);
    expect(sceneMemoStats().size).toBe(kept.size + 1);
    expect(sceneMemoStats().nodes).toBe(kept.nodes + SCENE_MEMO_MAX_SCENE_NODES);
  });

  it("drops the oldest until the nodes kept are at most SCENE_MEMO_MAX_NODES", () => {
    expect(SCENE_MEMO_MAX_NODES).toBe(150_000);
    lint(variant(STAR, "ask")); // the oldest entry: a real Scene of a few hundred nodes
    const ask = sceneMemoStats().nodes;
    expect(ask).toBeGreaterThan(0);
    const parts = ["a", "b", "c"].map((tag) => heavy(tag, 50_000));
    for (const p of parts) offerScene(p.ir, ANNOTATE, BUILTIN_RUNTIME, p.scene);
    // 3 × 50,000 + the ask's: over by the ask's, so the ask's Scene went first.
    expect(sceneMemoStats()).toMatchObject({ size: 3, nodes: 150_000 });
    const d = heavy("d", 10);
    offerScene(d.ir, ANNOTATE, BUILTIN_RUNTIME, d.scene);
    expect(sceneMemoStats()).toMatchObject({ size: 3, nodes: 100_010 });
    // "a" was the oldest: asking for it again draws it afresh.
    const before = hits();
    memoScene(parts[0]!.ir, ANNOTATE);
    expect(hits()).toBe(before);
    memoScene(parts[1]!.ir, ANNOTATE);
    expect(hits()).toBe(before + 1);
  }, 60_000);
});
