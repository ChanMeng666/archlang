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
import { compile, describe as describePlan, lint, planFromJson, planToJson, resolvePlan } from "../src/index.js";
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

/** A `garage` door's panel and the moving panels of a `glazed_sliding` pair stand on the side of the building,
 *  read without a word of the author's. The oracle is the same door written in the plan. */
suite("a component's door that reads the inside of the building", () => {
  const ROOM = `room id=r at (0,0) size 4000x4000 label "Living"`;
  const WAYS = {
    clockwise: "(0,0) (4000,0) (4000,4000) (0,4000) close",
    anticlockwise: "(0,0) (0,4000) (4000,4000) (4000,0) close",
  };
  const SIDES = { top: "2000,0", right: "4000,2000", bottom: "2000,4000", left: "0,2000" };
  const twins = (door: string, way: keyof typeof WAYS, side: keyof typeof SIDES, frame = "") => {
    const shell = `wall id=shell exterior thickness 200 { ${WAYS[way]} }\n  ${ROOM}`;
    const at = SIDES[side];
    return {
      mine: placed(`door ${door.replace("AT", "at (0,0)")}`, shell, `place kit() as e at (${at}) ${frame}`),
      direct: plan(`${shell}\n  door ${door.replace("AT", `at (${at})`)}`),
    };
  };
  const facts = (src: string) => {
    const { doors, ...rest } = describePlan(src) as unknown as { doors: Any[] };
    return {
      svg: compile(src, { noCache: true }).svg!.replaceAll("e.door_1", "door_1"),
      swing: opening(src, src.includes("component") ? "e.door_1" : "door_1").swing,
      doors: doors.map(({ instance: _, ...d }) => ({ ...d, id: "door_1" })),
      rooms: (rest as Any).rooms,
      compile: compileCodes(src),
      lint: lintCodes(src),
    };
  };
  const KINDS = ["glazed_sliding AT width 2400 slide both", "garage AT width 2400"];
  const cases = KINDS.flatMap((k) =>
    (["clockwise", "anticlockwise"] as const).flatMap((w) =>
      (["top", "right", "bottom", "left"] as const).map((s) => [k, w, s] as const),
    ),
  );

  it.each(cases)("%s, walls drawn %s, %s side: as the plan's own door", (door, way, side) => {
    const turn = side === "right" || side === "left" ? "rotate 90" : "";
    for (const frame of [turn, `${turn} mirror x`, `${turn} mirror y`]) {
      const { mine, direct } = twins(door, way, side, frame);
      expect(facts(mine), frame).toEqual(facts(direct));
      expect(facts(mine).swing, frame).toBe(way === "clockwise" ? "in" : "out");
    }
  });

  it.each(["clockwise", "anticlockwise"] as const)("a hinged door with no `swing` keeps `in`, walls %s", (way) => {
    const { mine, direct } = twins("AT width 900", way, "top");
    expect(facts(mine)).toEqual(facts(direct));
    expect(facts(mine).swing).toBe("in");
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
      .map(({ _zone, _component, _instance, _hostLeft, span, ...e }) => ({ ...e, id: bare(e.id as string) }));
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

  it.each([false, true])(
    "a wall as near but too thin to reach the point is no tie, whichever is written first (swapped: %s)",
    (swap) => {
      const thick = "wall id=thick exterior thickness 400 { (0,0) (4000,0) }";
      const thin = "wall id=thin partition thickness 50 { (0,800) (4000,800) }";
      const s = placed("door at (2000, 400) width 900", swap ? `${thin}\n  ${thick}` : `${thick}\n  ${thin}`);
      expect(compileCodes(s)).toEqual([]);
      expect(hostOf(s, "e.door_1")).toBe("thick");
    },
  );

  it.each([false, true])(
    "a straight wall meeting a curved one is a tie at the joint, whichever is written first (swapped: %s)",
    (swap) => {
      const straight = "wall id=run exterior thickness 200 { (0,0) (2000,0) }";
      const bow = "wall id=bow exterior thickness 200 { (2000,0) arc (4000,0) radius 1000 cw }";
      const s = placed("door at (2000, 0) width 700", swap ? `${bow}\n  ${straight}` : `${straight}\n  ${bow}`);
      expect(compileCodes(s)).toEqual(["W_OPENING_HOST_TIE"]);
      expect(hostOf(s, "e.door_1")).toBeNull();
    },
  );

  it.each([false, true])(
    "two walls a fraction of a millimetre apart are not a tie: the nearer hosts (swapped: %s)",
    (swap) => {
      const a = "wall id=a exterior thickness 200 { (0,0) (4000,0) }";
      const b = "wall id=b exterior thickness 200 { (0,0.3) (4000,0.3) }";
      const s = `plan "t" {\n  component kit() {\n  door at (2000, 0.1) width 900\n  }\n  ${swap ? `${b}\n  ${a}` : `${a}\n  ${b}`}\n  place kit() as e at (0,0)\n}`;
      expect(compileCodes(s)).toEqual([]);
      expect(hostOf(s, "e.door_1")).toBe("a");
    },
  );

  it("walls of two categories: the hint's word, added to the component's statement, chooses", () => {
    const outer = `${SHELL}\n  wall id=p partition thickness 100 { (2000,0) (2000,3000) }`;
    const hint = compile(placed("door at (2000, 0) width 900", outer), { noCache: true }).diagnostics[0]!.hints![0]!;
    expect(hint).toBe("Add `wall exterior` or `wall partition` to the door to say which kind of wall it stands in.");
    for (const [word, wall] of [
      ["exterior", "shell"],
      ["partition", "p"],
    ] as const) {
      const fixed = placed(`door at (2000, 0) width 900 wall ${word}`, outer);
      expect(compileCodes(fixed)).toEqual([]);
      expect(hostOf(fixed, "e.door_1")).toBe(wall);
    }
  });

  it("walls derived from rooms are named by their rooms, and the hint's statement compiles", () => {
    const rooms = `room id=a at (0,0) size 4000x3000 label "A"\n  room id=b at (4000,0) size 3000x3000 label "B"\n  room id=c at (0,3000) size 4000x3000 label "C"\n  room id=d at (4000,3000) size 3000x3000 label "D"\n  walls from rooms exterior 200 partition 100`;
    const s = placed("opening at (4000, 3000) width 900", rooms);
    const d = compile(s, { noCache: true }).diagnostics.filter((x) => x.code === "W_OPENING_HOST_TIE");
    expect(d).toHaveLength(1);
    const ways = [...d[0]!.hints![0]!.matchAll(/`(between \S+ and \S+ at center)`/g)].map((m) => m[1]!);
    expect(ways).toHaveLength(2);
    expect(d[0]!.hints![0]).not.toContain("id=");
    for (const way of ways) {
      const fixed = plan(`${rooms}\n  opening ${way} width 900`);
      expect(compile(fixed, { noCache: true }).errors, way).toEqual([]);
      expect(compileCodes(fixed), way).not.toContain("W_OPENING_HOST_TIE");
    }
  });

  it("walls with no written id are named by the id they were given, which the plan can write", () => {
    const anon = "wall exterior thickness 200 { (0,0) (4000,0) }\n  wall exterior thickness 200 { (0,0) (4000,0) }";
    const hint = compile(placed("door at (2000, 0) width 900", anon), { noCache: true }).diagnostics[0]!.hints![0]!;
    expect(hint).toContain("with `wall exterior_1` after its width or `wall exterior_2` after its width");
    const fixed = plan(`${anon}\n  door at (2000, 0) width 900 wall exterior_2`);
    expect(hostOf(fixed, "door_1")).toBe("exterior_2");
  });
});

suite("a wall being demolished hosts nothing after placement", () => {
  const door = "door at (2000, 0) width 900";
  const OLD = "wall id=old exterior thickness 200 status demolish { (0,0) (4000,0) }";
  const NEW = "wall id=new exterior thickness 200 status new { (0,0) (4000,0) }";

  it.each([false, true])(
    "beside a new wall on its line, the new wall hosts: no tie and no error (swapped: %s)",
    (swap) => {
      const s = placed(door, swap ? `${NEW}\n  ${OLD}` : `${OLD}\n  ${NEW}`);
      expect(compileCodes(s)).toEqual([]);
      expect(hostOf(s, "e.door_1")).toBe("new");
    },
  );

  it("alone, it leaves the door as it was: the plan still compiles", () => {
    const s = placed(door, OLD);
    expect(compile(s, { noCache: true }).errors).toEqual([]);
    expect(compileCodes(s)).toEqual([]);
    expect(hostOf(s, "e.door_1")).toBeNull();
  });
});

suite("what the opening kept of the host its component gave it goes", () => {
  it("`wall exterior` in a component with walls of its own, none exterior: hosted, and `W_DOOR_OFF_WALL` withdrawn", () => {
    const s = placed(
      "wall id=own partition thickness 100 { (1000,1500) (3000,1500) }\n  door at (2000, 0) width 900 wall exterior",
    );
    expect(hostOf(s, "e.door_1")).toBe("shell");
    expect(cutsOf(s, "shell")).toEqual(["e.door_1"]);
    expect(compileCodes(s)).toEqual([]);
  });

  it("a head held to a low wall of its own, far off: read again against the wall that hosts it", () => {
    const inner =
      "wall id=own partition thickness 100 height 1800 { (0,9000) (4000,9000) }\n  door at (2000, 0) width 900\n  opening at (3000, 0) width 600";
    const s = placed(inner);
    expect(compileCodes(s)).toEqual([]);
    expect(opening(s, "e.door_1").head).toBe(2100);
    expect(opening(s, "e.opening_1").head).toBe(3000);
    // And the other way: the wall outside is the low one.
    const low = placed(inner.replace(" height 1800", ""), SHELL.replace("thickness 200", "thickness 200 height 1800"));
    expect(compileCodes(low)).toEqual(["E_OPENING_ABOVE_WALL"]);
  });

  it("a far curved wall's jambs and refusals", () => {
    const bow = "wall id=bow partition thickness 100 { (0,9000) arc (2000,9000) radius 1000 cw }";
    const inner = `${bow}\n  door sliding at (2000, 0) width 900\n  door at (4000, 0) width 2500\n  opening at (6000, 0) width 2500`;
    const s = placed(inner, "wall id=long exterior thickness 200 { (0,0) (8000,0) }");
    expect(compileCodes(s)).toEqual([]);
    for (const id of ["e.door_1", "e.door_2", "e.opening_1"]) {
      expect(hostOf(s, id)).toBe("long");
      expect(opening(s, id).jambs).toBeUndefined();
    }
    const cuts = opening(s, "long").openings as { jambs?: string }[];
    expect(cuts.map((c) => c.jambs)).toEqual([undefined, undefined, undefined]);
  });
});

suite("the nearest wall is asked whether it reaches, as in the plan", () => {
  // A 200 mm shell on y=0 reaches 300; a 100 mm partition on y=500 reaches 150. At y=300 the
  // partition is nearer (200) and does not reach.
  const walls = (first: "shell" | "p"): string => {
    const shell = "wall id=shell exterior thickness 200 { (0,0) (4000,0) }";
    const p = "wall id=p partition thickness 100 { (0,500) (4000,500) }";
    return first === "shell" ? `${shell}\n  ${p}` : `${p}\n  ${shell}`;
  };
  it.each(["door", "window", "opening"] as const)(
    "a nearer wall that does not reach is not passed over: %s",
    (kind) => {
      for (const first of ["shell", "p"] as const) {
        const statement = `${kind} at (2000,300) width 900`;
        const direct = plan(`${walls(first)}\n  ${statement}`);
        expect(compileCodes(direct)).toEqual([`W_${kind.toUpperCase()}_OFF_WALL`]);
        const s = placed(statement, walls(first));
        expect(hostOf(s, `e.${kind}_1`)).toBeNull();
        expect(cutsOf(s, "shell")).toEqual([]);
        expect(cutsOf(s, "p")).toEqual([]);
        // Asked for by category, the shell is the nearest of its kind, and reaches.
        const asked = placed(`${statement} wall exterior`, walls(first));
        expect(hostOf(asked, `e.${kind}_1`)).toBe("shell");
        expect(hostOf(plan(`${walls(first)}\n  ${statement} wall exterior`), `${kind}_1`)).toBe("shell");
      }
    },
  );
});

suite("`W_BOUNDARY_NO_WALL` quotes a partition only for a door it could host", () => {
  const rooms = `room id=a at (0,0) size 4000x4000 label "A"\n  room id=b at (4000,0) size 4000x4000 label "B"\n  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }`;
  const hint = (door: string): string =>
    lint(placed(door, rooms))
      .find((d) => d.code === "W_BOUNDARY_NO_WALL")
      ?.hints?.join(" ") ?? "";
  it("of any category, or of the partition's own", () => {
    expect(hint("door at (4000,2000) width 900")).toContain("`wall partition thickness");
    expect(hint("door at (4000,2000) width 900 wall partition")).toContain("`wall partition thickness");
  });
  it("never for one that asks for another category", () => {
    const h = hint("door at (4000,2000) width 900 wall exterior");
    expect(h).not.toContain("`wall partition thickness");
    expect(h).toContain(
      "a door on its line asks for another kind of wall (`wall exterior`), and would still stand on none: leave the `wall` out",
    );
    // The hint, followed: the door without its `wall` word gets the partition quoted, and pasted, it is clean.
    const bare = placed("door at (4000,2000) width 900", rooms);
    const quoted = /`(wall partition thickness [^`]*)`/.exec(hint("door at (4000,2000) width 900"))![1]!;
    const fixed = bare.replace(/}$/, `  ${quoted}\n}`);
    expect(compileCodes(fixed)).toEqual([]);
    expect(lintCodes(fixed)).not.toContain("W_BOUNDARY_NO_WALL");
    expect(lintCodes(fixed)).not.toContain("W_DOOR_OFF_WALL");
  });
});

suite("the law: a door written in a component stands as the same door written in the plan", () => {
  const WALLS: [string, string][] = [
    ["a plain shell", SHELL],
    ["a shell lower than a door", SHELL.replace("thickness 200", "thickness 200 height 1800")],
    ["a shell taller than the storey", SHELL.replace("thickness 200", "thickness 200 height 4200")],
    ["a low storey", `height 2000\n  ${SHELL}`],
    ["a thick wall beside a thin one", `${SHELL}\n  wall id=thin partition thickness 50 { (0,250) (4000,250) }`],
  ];
  const OPENINGS = [
    "door at (2000, 0) width 900",
    "door at (2000, 50) width 900 hinge right swing out",
    "door at (2000, 0) width 900 head 2400",
    "door at (2000, 0) width 900 wall exterior",
    "door sliding at (2000, 0) width 1200",
    "window at (4000, 1500) width 1200",
    "window at (4000, 1500) width 1200 sill 300 head 2600",
    "window at (4000, 1500) width 1200 sill 2500 head 2400",
    "opening at (0, 1500) width 1000",
    "opening at (0, 1500) width 1000 head 1900",
    "opening at (0, 1500) width 1000 head 99999999",
  ];
  /** Every component shape the rule reaches: nothing but the opening, or a far wall of its own. */
  const INNERS: [string, string][] = [
    ["alone", ""],
    ["with a far wall of its own", "wall id=own partition thickness 100 { (0,9000) (4000,9000) }\n  "],
  ];
  const bare = (id: string) => id.slice(id.indexOf(".") + 1);
  const facts = (src: string, inComponent: boolean) => {
    const r = resolvePlan(src);
    const own = (id: string) => (inComponent ? bare(id) : id);
    const els = (r.ir?.elements ?? []) as unknown as Any[];
    const stands = els
      .filter((e) => e.kind === "door" || e.kind === "window" || e.kind === "opening")
      .map(({ _zone, _component, _instance, _hostLeft, _flipHingeText, _slideSpan, span, ...e }) => ({
        ...e,
        id: own(e.id as string),
      }));
    const cuts = els
      .filter((e) => e.kind === "wall" && !(e.id as string).includes("."))
      .map((w) => [w.id, (w.openings as Any[]).map((o) => ({ ...o, ownerId: own(o.ownerId as string) }))]);
    const said = (list: readonly { code?: string; message: string; hints?: string[]; severity: string }[]) =>
      list.map((d) => [d.code, d.severity, d.message, d.hints]);
    const doors = (describePlan(src) as unknown as { doors?: Any[] }).doors?.map(({ id, instance, ...d }) => d);
    // A lint message names the door by its id in the plan.
    const named = said(lint(src)).map((row) => JSON.parse(JSON.stringify(row).replaceAll('\\"e.', '\\"')));
    return { stands, cuts, compile: said(r.diagnostics), lint: named, doors };
  };

  const cases = WALLS.flatMap(([w, walls]) =>
    OPENINGS.flatMap((o) => INNERS.map(([i, inner]) => [`${o}, ${i}, in ${w}`, walls, o, inner] as const)),
  );
  it.each(cases)("%s", (_, walls, statement, inner) => {
    const direct = plan(`${walls}\n  ${statement}`);
    const inside = placed(`${inner}${statement}`, walls);
    const want = facts(direct, false);
    const got = facts(inside, true);
    // A plan with an error resolves to no element: its reports are then the whole comparison.
    const refused = want.compile.some(([, severity]) => severity === "error");
    expect(want.stands).toHaveLength(refused ? 0 : 1);
    if (!refused) expect((want.stands[0] as Any).host).not.toBeNull();
    expect(got.stands).toEqual(want.stands);
    expect(got.cuts).toEqual(want.cuts);
    expect(got.compile).toEqual(want.compile);
    expect(got.doors).toEqual(want.doors);
    // The component's own far wall is the plan's to lint; nothing else differs.
    if (inner === "") expect(got.lint).toEqual(want.lint);
  });

  it("the cases reach every report the heights make", () => {
    const codes = new Set(cases.flatMap(([, walls, o]) => compileCodes(plan(`${walls}\n  ${o}`))));
    expect([...codes].sort()).toEqual(["E_HEIGHT_RANGE", "E_OPENING_ABOVE_WALL", "E_SILL_ABOVE_HEAD"]);
  });
});

suite("whether an opening has left its component's walls is read in the component's own frame", () => {
  // A 200 mm wall reaches exactly 300 mm: the door at 300 is on it, by the component's own numbers.
  const inner = "wall id=own partition thickness 200 { (0,0) (4000,0) }\n  door at (2000, 300) width 900";
  it.each([
    "at (0.1, 0.2)",
    "at (1000.7, 333.3) rotate 90",
    "at (0.3, 0.1) rotate 270 mirror x",
    "at (100000 / 3, 0.1 + 0.2)",
  ])("place … %s keeps the door on its own wall", (where) => {
    const s = plan(
      `component kit() {\n  ${inner}\n  }\n  wall id=out exterior thickness 400 { (-9000,300) (9000,300) }\n  wall id=up exterior thickness 400 { (-300,-9000) (-300,9000) }\n  place kit() as e ${where}`,
    ).replace("  grid 50\n", "");
    expect(hostOf(s, "e.door_1")).toBe("e.own");
    expect(compileCodes(s).filter((c) => c !== "W_ROOM_OVERLAP")).toEqual([]);
  });
});

suite("Plan JSON: a component's door that left its walls comes back on the plan's wall", () => {
  const inner = "wall id=own partition thickness 100 { (1000,1500) (3000,1500) }\n  door at (2000, 0) width 900";
  const back = (src: string): string => {
    const out = planToJson(src);
    const r = planFromJson(out.json);
    expect(r.diagnostics).toEqual([]);
    return r.source!;
  };

  it("writes no `wall` for it, and the round trip cuts the same wall", () => {
    const src = placed(inner);
    const json = planToJson(src).json as unknown as { components: { body: { openings: Any[] } }[] };
    expect(json.components[0]!.body.openings[0]!.wall).toBeUndefined();
    const again = back(src);
    expect(hostOf(again, "e.door_1")).toBe("shell");
    expect(cutsOf(again, "shell")).toEqual(["e.door_1"]);
    expect(compile(again, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(describePlan(again)).toEqual(describePlan(src));
  });

  it("keeps the category the statement wrote", () => {
    const outer = `${SHELL}\n  wall id=p partition thickness 100 { (0,150) (4000,150) }`;
    const src = placed("door at (2000, 100) width 900 wall exterior", outer);
    const json = planToJson(src).json as unknown as { components: { body: { openings: Any[] } }[] };
    expect(json.components[0]!.body.openings[0]!.wall).toBe("exterior");
    expect(hostOf(back(src), "e.door_1")).toBe("shell");
  });

  it.each([
    ["a category no wall of the storey has", "wall exterior", null, []],
    [
      "a category of the language the plan draws none of, with a wall of its own far off",
      "wall exterior",
      null,
      ["W_DOOR_OFF_WALL"],
    ],
    ["a name that is no wall's", "wall w1", null, ["W_DOOR_OFF_WALL"]],
    ["the name of the plan's wall", "wall p", null, ["W_DOOR_OFF_WALL"]],
  ] as const)("writes back the `wall` word of %s, and reads back as the source", (what, word, host, codes) => {
    const own = what.includes("of its own") ? "wall id=own glass thickness 100 { (0,9000) (4000,9000) }\n  " : "";
    const src = placed(
      `${own}door at (2000,0) width 900 ${word}`,
      "wall id=p partition thickness 100 { (0,0) (4000,0) }",
    );
    expect(hostOf(src, "e.door_1")).toBe(host);
    expect(compileCodes(src)).toEqual(codes);
    const out = planToJson(src);
    const json = out.json as unknown as { components: { body: { openings: Any[] } }[] };
    expect(json.components[0]!.body.openings[0]!.wall).toBe(word.slice(5));
    const r = planFromJson(out.json);
    expect(r.diagnostics).toEqual([]);
    expect(hostOf(r.source!, "e.door_1")).toBe(host);
    expect(cutsOf(r.source!, "p")).toEqual([]);
    expect(compileCodes(r.source!)).toEqual(codes);
  });

  it("a door on its component's own wall is written as before", () => {
    const src = placed("wall id=own partition thickness 100 { (0,100) (4000,100) }\n  door at (2000, 100) width 900");
    const json = planToJson(src).json as unknown as { components: { body: { openings: Any[] } }[] };
    expect(json.components[0]!.body.openings[0]!.wall).toBe("partition");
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
