/**
 * `keep` through Plan JSON (plan-soundness PS4.10, ADR 0033): every keep the document can hold comes
 * back, is checked again and measures the same; what it cannot hold is counted; a plan with no keep
 * exports the bytes it always did; and no row can carry anything but a keep into the source.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, planFromJson, planToJson } from "../src/index.js";
import type { KeepJson, PlanJson } from "../src/index.js";
import { blankKeeps, KEEP_CORPUS_DIR } from "./helpers/keep-harness.js";

const NOTE = /"keeps?"/;
const errors = (json: unknown): string[] =>
  planFromJson(json)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.message);

/** What a keep measured, without its text (a length written `0.1 + 0.2` comes back as its value). */
const measured = (src: string) => describePlan(src).keeps?.map(({ keep: _, ...row }) => row);

const corpus = readdirSync(KEEP_CORPUS_DIR)
  .filter((f) => f.endsWith(".arch"))
  .map((f) => [f, readFileSync(`${KEEP_CORPUS_DIR}/${f}`, "utf8")] as const);

describe("round trip", () => {
  /** The corpus plans every keep of which the document holds, with nothing else dropped. */
  const whole = corpus.filter(([, src]) => {
    const p = planToJson(src);
    return p.json?.keeps !== undefined && p.dropped === undefined;
  });

  it("covers every carried form, both ways of a residual, and each grade", () => {
    expect(whole.length).toBeGreaterThanOrEqual(13);
    const rows = whole.flatMap(([, src]) => planToJson(src).json!.keeps!);
    expect([...new Set(rows.map((r) => r.form))].sort()).toEqual(["align", "equal", "fixed", "min clear", "offset"]);
    expect([...new Set(rows.map((r) => r.grade))].sort()).toEqual(["advisory", "soft", undefined]);
    const holds = whole.flatMap(([, src]) => describePlan(src).keeps!.map((k) => k.holds));
    expect(new Set(holds)).toEqual(new Set([true, false]));
  });

  it.each(whole)("%s: the same keeps, residuals, compile warnings and drawing", (_, src) => {
    const { json } = planToJson(src);
    const back = planFromJson(JSON.parse(JSON.stringify(json)));
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(measured(back.source!)).toEqual(measured(src));
    expect(compile(back.source!).svg).toBe(compile(src).svg);
    const broken = (s: string) =>
      compile(s).diagnostics.flatMap((d) => (d.code === "W_KEEP_VIOLATED" ? [d.message] : []));
    expect(broken(back.source!)).toEqual(broken(src));
    // And the document of the way back is the document.
    expect(planToJson(back.source!).json).toEqual(json);
  });

  it("the document differs from the keep-free plan's by `keeps` alone, and a keep-free plan has no key", () => {
    for (const [name, src] of whole) {
      const { keeps, ...rest } = planToJson(src).json!;
      expect(keeps!.length, name).toBeGreaterThan(0);
      const bare = planToJson(blankKeeps(src));
      expect(JSON.stringify(rest), name).toBe(JSON.stringify(bare.json));
      expect(JSON.stringify(bare.json), name).not.toMatch(NOTE);
    }
  });
});

describe("what is left out is counted", () => {
  const src = `plan "P" {
  axes { x at 0, 4000 }
  level 1 {
    wall id=p partition thickness 100 { (4000,0) (4000,3000) }
    room id=a at (0,0) size 4000x3000
    keep fixed a.left at 0
    keep align axis 2 a.right
    keep on axis 2 p soft
  }
  level 2 {
    room id=a at (0,0) size 4000x3000
    keep equal width a b
    room id=b at (4000,0) size 4000x3000
  }
  keep stacked a on levels 1 2
}
`;
  it("an axis, another storey: dropped; each storey's own: on its page", () => {
    const p = planToJson(src);
    expect(p.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(p.pages!.map((x) => x.json.keeps)).toEqual([
      [{ form: "fixed", targets: ["a.left"], mm: 0 }],
      [{ form: "equal", measure: "width", targets: ["a", "b"] }],
    ]);
    expect(p.droppedKeeps).toBe(3);
    expect(p.dropped![0]).toEqual({ clause: "keep", count: 3 });
  });

  it("a keep on an instance the document carries travels; on one it flattens it is counted", () => {
    const inst = (nested: boolean) => `plan "P" {
  component inner() { room id=r at (0,0) size 3000x3000 }
  component outer() { place inner() as i at (0,0) }
  place ${nested ? "outer" : "inner"}() as u at (0,0)
  room id=x at (5000,0) size 3000x3000
  keep align u.${nested ? "i." : ""}r.top x.top
  keep fixed x.left at 5000
}
`;
    const flat = planToJson(inst(true));
    expect(flat.json!.keeps).toEqual([{ form: "fixed", targets: ["x.left"], mm: 5000 }]);
    expect(flat.droppedKeeps).toBe(1);
    const carried = planToJson(inst(false));
    expect(carried.json!.keeps!.map((k) => k.targets)).toEqual([["u.r.top", "x.top"], ["x.left"]]);
    expect("droppedKeeps" in carried).toBe(false);
  });
});

describe("a row in", () => {
  const base: PlanJson = {
    version: 1,
    plan: "P",
    units: "mm",
    rooms: [
      { id: "a", room_type: "LivingRoom", x: 0, y: 0, width: 3000, height: 3000 },
      { id: "soft", room_type: "LivingRoom", x: 3000, y: 0, width: 3000, height: 3000 },
    ],
    walls: [],
    openings: [],
    furniture: [],
  };
  const withKeep = (k: unknown) => ({ ...base, keeps: [k] });

  it("is checked by compile: a broken one is W_KEEP_VIOLATED", () => {
    const k: KeepJson = { form: "offset", targets: ["soft.left", "a.left"], mm: -2500 };
    const { source, diagnostics } = planFromJson(withKeep(k));
    expect(diagnostics).toEqual([]);
    expect(source).toContain("\n  keep offset soft.left from a.left -2500\n");
    expect(compile(source!).diagnostics.map((d) => d.code)).toContain("W_KEEP_VIOLATED");
    expect(describePlan(source!).keeps).toMatchObject([{ holds: false, residual_mm: 5500 }]);
  });

  it.each<[string, unknown, string]>([
    ["not an object", "align a b", "/keeps/0: expected an object"],
    ["an unknown form", { form: "on axis", targets: ["a", "b"] }, "/keeps/0/form"],
    ["no targets", { form: "align" }, "/keeps/0/targets: expected an array"],
    ["one target to align", { form: "align", targets: ["a.left"] }, "two targets or more"],
    ["three to offset", { form: "offset", targets: ["a", "a.left", "soft"], mm: 1 }, "two targets: what is held"],
    ["no length", { form: "fixed", targets: ["a.left"] }, "/keeps/0/mm: expected a number"],
    ["a length align does not take", { form: "align", targets: ["a.left", "soft.left"], mm: 5 }, "takes no length"],
    ["no measure", { form: "equal", targets: ["a", "soft"] }, "/keeps/0/measure"],
    ["a measure align does not take", { form: "align", measure: "width", targets: ["a.left", "a.cx"] }, "only `equal`"],
    ["a bad grade", { form: "align", targets: ["a.left", "a.cx"], grade: "firm" }, "/keeps/0/grade"],
    ["a second statement", { form: "align", targets: ["a.left", "a.cx\n  room id=z at (0,0) size 1x1"] }, "/targets/1"],
    ["a comment", { form: "align", targets: ["a.left", "a.cx #"] }, "/targets/1"],
    ["an axis", { form: "align", targets: ["a.left", "axis 1"] }, "/targets/1"],
    ["a target read as the word axis", { form: "align", targets: ["a.left", "axis", "a.cx"] }, "does not read"],
    ["a target read as a grade", { form: "equal", measure: "width", targets: ["a", "soft"] }, "does not read"],
  ])("%s is refused with its path", (_, k, text) => {
    const found = errors(withKeep(k));
    expect(found.join("\n")).toContain(text);
    expect(planFromJson(withKeep(k)).source).toBeUndefined();
  });

  it("a room named by a grade word is a target by its edge, and an unknown key is named", () => {
    expect(errors(withKeep({ form: "align", targets: ["a.right", "soft.left"] }))).toEqual([]);
    const { diagnostics } = planFromJson(withKeep({ form: "align", target: ["a"], targets: ["a.left", "a.cx"] }));
    expect(diagnostics.map((d) => d.code)).toEqual(["W_JSON_UNKNOWN_KEY"]);
  });

  it("`keeps` that is no list is refused, in a component's body too", () => {
    expect(errors({ ...base, keeps: {} })[0]).toContain("/keeps: expected an array");
    const body = { rooms: base.rooms, walls: [], openings: [], furniture: [], keeps: [{ form: "align" }] };
    const doc = {
      ...base,
      rooms: [],
      components: [{ name: "c", body }],
      instances: [{ name: "i", component: "c", at: { x: 0, y: 0 } }],
    };
    expect(errors(doc)[0]).toContain("/components/0/body/keeps/0/targets");
  });
});
