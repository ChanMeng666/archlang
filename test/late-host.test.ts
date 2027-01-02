/**
 * An opening with no wall of its own is hosted after placement (RM9.996, ADR 0016 §3's exception).
 *
 * A component that draws only a door had nothing to host it: the door cut no wall, was `between` no
 * `exterior`, and the plan reported `W_NO_ENTRANCE` beside it. These pin the rule the ADR states.
 *
 * ## The oracle is the resolver's other path
 *
 * A door on a wall of its OWN component is hosted in the component's frame and carried by the frame
 * (`src/frame.ts`), which this card does not touch. The same wall and the same door in two sibling
 * components, placed alike, must resolve to the same host, hinge, swing, cut and analysis: one is
 * found before the transform and one after it, by different code.
 *
 * ## The byte-identity law
 *
 * A plan in which every opening born in an instance lies on a wall its component could see is
 * unchanged. Only a plan that writes `place` can reach the pass, so the law's rows are every corpus
 * plan that writes one, read from the shared table (`test/corpus-digests/whole.ts`): every storey's
 * SVG, `describe()`, `lint()` and `compile().diagnostics`, measured before this card.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

const SHELL = `wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=main at (0,0) size 4000x3000 label "Main"`;
const plan = (body: string): string => `plan "t" {\n  grid 50\n  ${body}\n}`;
const placed = (inner: string, outer = SHELL, place = "place kit() as e at (0,0)"): string =>
  plan(`component kit() {\n  ${inner}\n  }\n  ${outer}\n  ${place}`);

type Any = Record<string, unknown>;
const elementsOf = (src: string): Any[] => (resolvePlan(src).ir?.elements ?? []) as unknown as Any[];
const opening = (src: string, id: string): Any => {
  const el = elementsOf(src).find((e) => e.id === id);
  if (!el) throw new Error(`no element "${id}"`);
  return el;
};
const hostOf = (src: string, id: string): string | null =>
  (opening(src, id).host as { wallId: string } | null)?.wallId ?? null;
const cutsOf = (src: string, wall: string): string[] =>
  (opening(src, wall).openings as { ownerId: string }[]).map((o) => o.ownerId);
const compileCodes = (src: string): string[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code ?? "");
const lintCodes = (src: string): string[] => lint(src).map((d) => d.code ?? "");
const doorsOf = (src: string): Any[] => (describePlan(src) as unknown as { doors: Any[] }).doors;

suite("a component's door on a wall outside it", () => {
  const src = placed("door at (2000, 0) width 900");
  const direct = plan(`${SHELL}\n  door at (2000, 0) width 900`);

  it("is hosted by that wall, which is cut", () => {
    expect(hostOf(src, "e.door_1")).toBe("shell");
    expect(cutsOf(src, "shell")).toEqual(["e.door_1"]);
  });

  it("is an entrance: `between` names the exterior and `W_NO_ENTRANCE` is gone", () => {
    expect(doorsOf(src)[0]!.between).toEqual(["exterior", "main"]);
    expect(lintCodes(src)).toEqual(lintCodes(direct));
    expect(lintCodes(src)).not.toContain("W_NO_ENTRANCE");
    expect(compileCodes(src)).toEqual([]);
  });

  it("draws what the same door written in the plan draws", () => {
    const svg = compile(src, { noCache: true }).svg!.replaceAll("e.door_1", "door_1");
    expect(svg).toBe(compile(direct, { noCache: true }).svg);
    const { instance: _, ...door } = doorsOf(src)[0]!;
    expect({ ...door, id: "door_1" }).toEqual(doorsOf(direct)[0]);
  });

  it("windows and cased openings are hosted the same way", () => {
    const s = placed("window at (1000, 3000) width 1200\n  opening at (4000, 1500) width 900");
    expect(hostOf(s, "e.window_1")).toBe("shell");
    expect(hostOf(s, "e.opening_1")).toBe("shell");
    expect(cutsOf(s, "shell").sort()).toEqual(["e.opening_1", "e.window_1"]);
  });

  it("placed twice, each instance finds the wall at its own point", () => {
    const s = placed(
      "door at (0, 0) width 900",
      `${SHELL}\n  wall id=mid partition thickness 100 { (0,1500) (4000,1500) }`,
      "place kit() as a at (1000,0)\n  place kit() as b at (3000,1500)",
    );
    expect(hostOf(s, "a.door_1")).toBe("shell");
    expect(hostOf(s, "b.door_1")).toBe("mid");
    expect(cutsOf(s, "shell")).toEqual(["a.door_1"]);
    expect(cutsOf(s, "mid")).toEqual(["b.door_1"]);
  });

  it("a door drawn by a loop in the component is hosted once per turn", () => {
    const s = placed("for i in 0..3 {\n    window at (600 + i * 1000, 0) width 500\n  }");
    expect(cutsOf(s, "shell")).toHaveLength(3);
  });

  it("finds the wall of a sibling instance and of the component that placed it", () => {
    const sibling = plan(
      `component sh() {\n  ${SHELL}\n  }\n  component kit() {\n  door at (2000, 0) width 900\n  }\n  place sh() as s at (500,500)\n  place kit() as e at (500,500)`,
    );
    expect(hostOf(sibling, "e.door_1")).toBe("s.shell");
    const nested = plan(
      `component kit() {\n  door at (2000, 0) width 900\n  }\n  component house() {\n  ${SHELL}\n  place kit() as k at (0,0)\n  }\n  place house() as h at (500,500) rotate 90`,
    );
    expect(hostOf(nested, "h.k.door_1")).toBe("h.shell");
    expect(cutsOf(nested, "h.shell")).toEqual(["h.k.door_1"]);
    expect(lintCodes(nested)).not.toContain("W_NO_ENTRANCE");
  });

  it("is hosted on an upper storey by that storey's wall", () => {
    const s = `plan "t" {\n  grid 50\n  component kit() {\n  window at (2000, 0) width 900\n  }\n  level 1 "G" {\n  ${SHELL}\n  door at (1000,0) width 900\n  }\n  level 2 "F" {\n  wall id=up exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=bed at (0,0) size 4000x3000 label "Bed"\n  place kit() as e at (0,0)\n  }\n}`;
    const upper = resolvePlan(s).levels.find((l) => l.level === 2)!.ir.elements as unknown as Any[];
    const win = upper.find((e) => e.id === "e.window_1")!;
    expect((win.host as { wallId: string }).wallId).toBe("up");
  });
});

suite("the frame carries a late-hosted opening as it carries one on the component's own wall", () => {
  const KIT = `door at (1400, 0) width 900 hinge right swing out
  window at (4000, 1000) width 1200
  opening at (2600, 3000) width 1000`;
  const FRAMES = [
    "",
    "rotate 90",
    "rotate 180",
    "rotate 270",
    "mirror x",
    "mirror y",
    "rotate 90 mirror x",
    "rotate 270 mirror y",
  ];
  /** What the plan resolves to, less the names that say which component drew what. */
  const facts = (src: string) => {
    const r = resolvePlan(src);
    const bare = (id: string) => id.slice(id.indexOf(".") + 1);
    const els = (r.ir!.elements as unknown as Any[])
      .filter((e) => e.kind === "door" || e.kind === "window" || e.kind === "opening")
      .map(({ _zone, _component, _instance, span, ...e }) => ({ ...e, id: bare(e.id as string) }));
    const cuts = (r.ir!.elements as unknown as Any[])
      .filter((e) => e.kind === "wall")
      .map((w) => (w.openings as Any[]).map((o) => ({ ...o, ownerId: bare(o.ownerId as string) })));
    const doors = doorsOf(src).map(({ id, instance, ...d }) => d);
    return { els, cuts, doors, compile: r.diagnostics.map((d) => d.code), lint: lintCodes(src) };
  };

  it.each(FRAMES)("place … %s", (frame) => {
    const own = plan(`component unit() {\n  ${SHELL}\n  ${KIT}\n  }\n  place unit() as u at (1000,2000) ${frame}`);
    const late = plan(
      `component sh() {\n  ${SHELL}\n  }\n  component kit() {\n  ${KIT}\n  }\n  place sh() as u at (1000,2000) ${frame}\n  place kit() as e at (1000,2000) ${frame}`,
    );
    const a = facts(own);
    expect(a.els).toHaveLength(3);
    expect(a.cuts.flat()).toHaveLength(3);
    expect(facts(late)).toEqual(a);
  });
});

suite("what the rule leaves alone", () => {
  it("too far from every wall: no host and no report, as before", () => {
    const s = placed("door at (2000, 1500) width 900");
    expect(hostOf(s, "e.door_1")).toBeNull();
    expect(compileCodes(s)).toEqual([]);
    expect(cutsOf(s, "shell")).toEqual([]);
  });

  it("just within the wall's reach is hosted, just past it is not", () => {
    // A 200 mm wall reaches 100 + 200 mm from its line.
    expect(hostOf(placed("door at (2000, 300) width 900"), "e.door_1")).toBe("shell");
    expect(hostOf(placed("door at (2000, 350) width 900"), "e.door_1")).toBeNull();
  });

  it("`wall <id>` names nothing outside the component", () => {
    const s = placed("door at (2000, 0) width 900 wall shell");
    expect(hostOf(s, "e.door_1")).toBeNull();
    expect(cutsOf(s, "shell")).toEqual([]);
  });

  it("`wall <category>` searches only walls of that category", () => {
    const outer = `${SHELL}\n  wall id=p partition thickness 100 { (0,150) (4000,150) }`;
    expect(hostOf(placed("door at (2000, 100) width 900", outer), "e.door_1")).toBe("p");
    expect(hostOf(placed("door at (2000, 100) width 900 wall exterior", outer), "e.door_1")).toBe("shell");
  });

  it("a door on its component's own wall keeps it, whatever stands outside", () => {
    const s = placed(
      "wall id=own partition thickness 100 { (0,100) (4000,100) }\n  door at (2000, 100) width 900",
      `${SHELL}\n  wall id=p partition thickness 100 { (0,100) (4000,100) }`,
    );
    expect(hostOf(s, "e.door_1")).toBe("e.own");
    expect(compileCodes(s)).toEqual([]);
  });

  it("a curved wall does not host after placement", () => {
    const s = placed(
      "door at (1000, 1000) width 700",
      "wall id=bow exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw }",
    );
    expect(hostOf(s, "e.door_1")).toBeNull();
    expect(compileCodes(s)).toEqual([]);
  });

  it("`on <wall>` outside the component is still refused", () => {
    expect(compileCodes(placed("door on shell at 50% width 900"))).toContain("E_ATTACH_WALL_REF");
  });
});

suite("a component that draws a wall, and a door off it", () => {
  const inner = "wall id=own partition thickness 100 { (1000,1500) (3000,1500) }\n  door at (2000, 0) width 900";

  it("withdraws `W_DOOR_OFF_WALL` when a wall outside hosts the door", () => {
    const s = placed(inner);
    expect(hostOf(s, "e.door_1")).toBe("shell");
    expect(cutsOf(s, "e.own")).toEqual([]);
    expect(compileCodes(s)).toEqual([]);
  });

  it.each(["door", "window", "opening"])(
    "withdraws it where the %s asks for a category its component has none of",
    (kind) => {
      const s = placed(
        `wall id=own partition thickness 100 { (1000,1500) (3000,1500) }\n  ${kind} at (2000,0) width 900 wall exterior`,
      );
      expect(hostOf(s, `e.${kind}_1`)).toBe("shell");
      expect(compileCodes(s)).toEqual([]);
      // Out of every exterior wall's reach it stays.
      const far = placed(
        `wall id=own partition thickness 100 { (1000,1500) (3000,1500) }\n  ${kind} at (2000,1000) width 900 wall exterior`,
      );
      expect(compileCodes(far)).toEqual([`W_${kind.toUpperCase()}_OFF_WALL`]);
    },
  );

  it("keeps it when no wall outside is near either", () => {
    const s = placed(inner, "wall id=far exterior thickness 200 { (0,9000) (4000,9000) }");
    expect(hostOf(s, "e.door_1")).toBe("e.own");
    expect(compileCodes(s)).toEqual(["W_DOOR_OFF_WALL"]);
  });

  it("keeps the other instance's warning when one of two is hosted", () => {
    const s = placed(inner, SHELL, "place kit() as a at (0,0)\n  place kit() as b at (9000,0)");
    const d = compile(s, { noCache: true }).diagnostics;
    expect(d.map((x) => [x.code, x.instance])).toEqual([["W_DOOR_OFF_WALL", "b"]]);
  });
});

suite("`wall <name>` in a component that draws no wall (RM9.1058)", () => {
  const said = (src: string) => compile(src, { noCache: true }).diagnostics;

  it.each([
    ["door", "W_DOOR_OFF_WALL", "Door"],
    ["window", "W_WINDOW_OFF_WALL", "Window"],
    ["opening", "W_OPENING_OFF_WALL", "Opening"],
  ])("a %s that names nothing is reported", (kind, code, noun) => {
    const src = placed(`${kind} at (2000,0) width 900 wall w1`);
    const d = said(src);
    expect(d.map((x) => [x.code, x.instance, x.component])).toEqual([[code, "e", "kit"]]);
    expect(d[0]!.message).toBe(`${noun} "e.${kind}_1" names \`wall w1\`, but its component draws no wall`);
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe(`${kind} at (2000,0) width 900 wall w1`);
    expect(d[0]!.hints![0]).toContain("Delete `wall w1`");
    // The hint, applied.
    const fixed = placed(`${kind} at (2000,0) width 900`);
    expect(said(fixed)).toEqual([]);
    expect(hostOf(fixed, `e.${kind}_1`)).toBe("shell");
  });

  it("so is the id of a wall outside it, in every instance and every turn of a loop", () => {
    const s = placed(
      "for i in 0..2 {\n    door at (1000 + i * 2000, 0) width 900 wall shell\n  }",
      SHELL,
      "place kit() as a at (0,0)\n  place kit() as b at (0,3000) mirror x",
    );
    expect(said(s).map((x) => [x.code, x.instance])).toEqual([
      ["W_DOOR_OFF_WALL", "a"],
      ["W_DOOR_OFF_WALL", "a"],
      ["W_DOOR_OFF_WALL", "b"],
      ["W_DOOR_OFF_WALL", "b"],
    ]);
  });

  it("where the plan draws no wall at all, and on an upper storey", () => {
    expect(compileCodes(placed("door at (2000,0) width 900 wall w1", "room id=main at (0,0) size 4000x3000"))).toEqual([
      "W_DOOR_OFF_WALL",
    ]);
    const s = `plan "t" {\n  component kit() {\n  door at (2000,0) width 900 wall w1\n  }\n  level 1 {\n  ${SHELL}\n  }\n  level 2 {\n  wall id=up exterior thickness 200 { (0,0) (4000,0) }\n  place kit() as e at (0,0)\n  }\n}`;
    expect(said(s).map((x) => [x.code, x.level])).toEqual([["W_DOOR_OFF_WALL", 2]]);
  });

  it("a category some wall of the plan has is a kind, near or far", () => {
    const glass = "wall id=g glass thickness 100 { (0,0) (4000,0) }";
    expect(compileCodes(placed("door at (2000,0) width 900 wall glass", glass))).toEqual([]);
    expect(compileCodes(placed("door at (2000,2000) width 900 wall glass", glass))).toEqual([]);
    // The language's own two words are kinds even where the plan draws none.
    expect(compileCodes(placed("door at (2000,0) width 900 wall partition", glass))).toEqual([]);
    expect(compileCodes(placed("door at (2000,0) width 900 wall exterior", glass))).toEqual([]);
    expect(compileCodes(placed("door at (2000,0) width 900 wall glas", glass))).toEqual(["W_DOOR_OFF_WALL"]);
  });

  it("a component that draws a wall, itself or in an instance inside it, reports once, as before", () => {
    const own = placed(
      "wall id=z partition thickness 100 { (0,9000) (4000,9000) }\n  door at (2000,0) width 900 wall w1",
    );
    expect(said(own).map((x) => x.message)).toEqual(['Door "door_1" does not lie on any wall']);
    const nested = plan(
      `component leaf() {\n  wall id=z partition thickness 100 { (0,9000) (4000,9000) }\n  }\n  component kit() {\n  place leaf() as l at (0,0)\n  door at (2000,0) width 900 wall w1\n  }\n  ${SHELL}\n  place kit() as e at (0,0)`,
    );
    expect(compileCodes(nested)).toEqual(["W_DOOR_OFF_WALL"]);
  });

  it("a wall refused under that name is its own error's, and is not said to be undrawn", () => {
    const s = placed("wall id=w1 partition thickness 0 { (0,0) (4000,0) }\n  door at (2000,0) width 900 wall w1");
    const codes = compileCodes(s);
    expect(codes.length).toBeGreaterThan(0);
    expect(said(s).filter((x) => x.message.includes("draws no wall"))).toEqual([]);
  });

  it("a long name many doors write is paid for before it is printed", () => {
    const name = `w${"x".repeat(60_000)}`;
    const d = said(placed(`for i in 0..1500 {\n    window at (i * 50, 0) width 50 wall ${name}\n  }`));
    expect(d.map((x) => x.code)).toContain("E_STEP_LIMIT");
    expect(JSON.stringify(d).length).toBeLessThan(6_000_000);
  }, 30_000);
});

suite("a demolished wall hosts nothing after placement (RM9.1058)", () => {
  const old = (y = 0) => `wall id=old exterior thickness 200 status demolish { (0,${y}) (4000,${y}) }`;
  const fresh = (y = 0) => `wall id=new exterior thickness 200 status new { (0,${y}) (4000,${y}) }`;
  const DOOR = "door at (2000, 0) width 900";

  it.each([DOOR, `${DOOR} wall exterior`])("alone it leaves the opening as it was: %s", (door) => {
    const s = placed(door, old());
    expect(hostOf(s, "e.door_1")).toBeNull();
    expect(compileCodes(s)).toEqual([]);
    expect(compile(s, { noCache: true }).svg).toContain("<svg");
  });

  it.each([
    ["the old wall first", `${old()}\n  ${fresh()}`],
    ["the new wall first", `${fresh()}\n  ${old()}`],
    ["the old wall nearer", `${old()}\n  ${fresh(50)}`],
  ])("beside a new wall it is no tie, and the new one is cut: %s", (_, walls) => {
    const s = placed(DOOR, walls);
    expect(hostOf(s, "e.door_1")).toBe("new");
    expect(cutsOf(s, "new")).toEqual(["e.door_1"]);
    expect(compileCodes(s)).toEqual([]);
    // As the same door written in the plan.
    const direct = plan(`${walls}\n  ${DOOR}`);
    expect(compileCodes(direct)).toEqual([]);
    expect(cutsOf(direct, "new")).toEqual(["door_1"]);
  });
});

suite("`W_OPENING_HOST_TIE`: two walls equally near", () => {
  const TWO =
    "wall id=a exterior thickness 200 { (0,0) (4000,0) }\n  wall id=b exterior thickness 200 { (0,0) (4000,0) }";

  it("hosts on neither and names both", () => {
    const s = placed("door at (2000, 0) width 900", TWO);
    const d = compile(s, { noCache: true }).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["W_OPENING_HOST_TIE"]);
    expect(d[0]!.message).toBe(
      'Door "e.door_1" stands equally near wall "a" and wall "b", outside its component, so it is hosted by neither',
    );
    expect(d[0]!.instance).toBe("e");
    expect(s.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("door at (2000, 0) width 900");
    expect(hostOf(s, "e.door_1")).toBeNull();
    expect(cutsOf(s, "a").concat(cutsOf(s, "b"))).toEqual([]);
  });

  it.each(["a", "b"])("the hint's statement, written in the plan, is hosted by wall %s", (id) => {
    const tied = placed("door at (1500, 0) width 900", TWO, "place kit() as e at (700,0)");
    const hint = compile(tied, { noCache: true }).diagnostics[0]!.hints![0]!;
    expect(hint).toContain("at (2200, 0)");
    expect(hint).toContain(`\`wall ${id}\``);
    const fixed = plan(`${TWO}\n  door at (2200, 0) width 900 wall ${id}`);
    expect(compileCodes(fixed)).toEqual([]);
    expect(hostOf(fixed, "door_1")).toBe(id);
  });

  it("a point on the joint of two walls is a tie", () => {
    const s = placed(
      "door at (2000, 0) width 900",
      `${SHELL}\n  wall id=p partition thickness 100 { (2000,0) (2000,3000) }`,
    );
    expect(compileCodes(s)).toEqual(["W_OPENING_HOST_TIE"]);
  });

  it("a corner of ONE wall is not: the wall is cut either way", () => {
    const s = placed("window at (4000, 0) width 600");
    expect(compileCodes(s)).not.toContain("W_OPENING_HOST_TIE");
    expect(hostOf(s, "e.window_1")).toBe("shell");
  });

  it("a second wall as near but too thin to reach the point is no tie", () => {
    const outer =
      "wall id=thick exterior thickness 400 { (0,0) (4000,0) }\n  wall id=thin partition thickness 50 { (0,800) (4000,800) }";
    const s = placed("door at (2000, 400) width 900", outer);
    expect(compileCodes(s)).toEqual([]);
    expect(hostOf(s, "e.door_1")).toBe("thick");
  });

  it("walls with no written id are named by the id they were given, which the plan can write", () => {
    const anon = "wall exterior thickness 200 { (0,0) (4000,0) }\n  wall exterior thickness 200 { (0,0) (4000,0) }";
    const hint = compile(placed("door at (2000, 0) width 900", anon), { noCache: true }).diagnostics[0]!.hints![0]!;
    expect(hint).toContain("`wall exterior_1` or `wall exterior_2`");
    const fixed = plan(`${anon}\n  door at (2000, 0) width 900 wall exterior_2`);
    expect(hostOf(fixed, "door_1")).toBe("exterior_2");
  });
});

suite("the pass is charged to the step meter", () => {
  it("many hostless openings against a long wall stop at the step budget", () => {
    const pts = Array.from({ length: 1500 }, (_, i) => `(${i * 100}, ${i % 2 === 0 ? 0 : 50})`).join(" ");
    const s = `plan "t" {\n  component kit() {\n  for i in 0..2400 {\n    window at (i * 50, 600) width 40\n  }\n  }\n  wall id=long exterior thickness 200 { ${pts} }\n  place kit() as e at (0,0)\n}`;
    const codes = compileCodes(s);
    expect(codes).toContain("E_STEP_LIMIT");
  }, 30_000);
});

suite("a tie's report is paid for by the names it prints", () => {
  it("two walls with very long names cannot multiply the source into an unbounded report", () => {
    const id = "w".repeat(30_000);
    const s = `plan "t" {\n  component kit() {\n  for i in 0..2000 {\n    window at (i * 50, 0) width 40\n  }\n  }\n  wall id=${id}a exterior thickness 200 { (0,0) (200000,0) }\n  wall id=${id}b exterior thickness 200 { (0,0) (200000,0) }\n  place kit() as e at (0,0)\n}`;
    const d = compile(s, { noCache: true }).diagnostics;
    expect(d.map((x) => x.code)).toContain("E_STEP_LIMIT");
    // Each report prints about four names; the step budget is five million.
    expect(JSON.stringify(d).length).toBeLessThan(6_000_000);
  }, 30_000);

  it("many ties stop at the diagnostic limit", () => {
    const TWO =
      "wall id=a exterior thickness 200 { (0,0) (200000,0) }\n  wall id=b exterior thickness 200 { (0,0) (200000,0) }";
    const codes = compileCodes(placed("for i in 0..1500 {\n    window at (i * 50, 0) width 50\n  }", TWO));
    expect(codes.filter((c) => c === "W_OPENING_HOST_TIE")).toHaveLength(500);
    expect(codes).toContain("W_DIAGNOSTIC_LIMIT");
  });
});

suite("the byte-identity law: a plan whose instances' openings all stand on their own walls", () => {
  const PLACES = /^\s*place\s/m;
  const named = new Set(WHOLE.names);
  const files = corpusFiles().filter((f) => PLACES.test(readFileSync(join(REPO_ROOT, f), "utf8")));
  const rows = WHOLE.digestFirst(files.filter((f) => named.has(f)));

  it("reads every corpus plan that writes `place`", () => {
    expect(files.length).toBeGreaterThanOrEqual(12);
    expect(files.filter((f) => !named.has(f))).toEqual([]);
  });

  it.each(rows)(
    "%s %s",
    (digest, file) => {
      const path = join(REPO_ROOT, file);
      const world = { world: makeNodeWorld(dirname(path)) };
      expect(allStoreysDigestWithDiagnostics(API, readFileSync(path, "utf8"), world)).toBe(digest);
    },
    30_000,
  );
});
