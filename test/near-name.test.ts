/**
 * RM9.793: a wall, room or other id a statement names and the plan does not have is answered with the
 * nearest id it does have (`src/near-name.ts`), as a hint, and where one alone is nearest as a
 * `maybe-incorrect` fix on the name. Every suggestion here is pasted back and compiled: in the plan as
 * written, with the walls drawn backwards, and inside a component placed turned and mirrored.
 */
import { describe as suite, expect, it } from "vitest";
import type { Diagnostic } from "../src/diagnostics.js";
import { wall as wallDef } from "../src/elements/wall.js";
import { chargeSteps, currentSteps, indelDistance, withStepMeter } from "../src/expr.js";
import { applyFixes, compile, impact, lint, registerElement } from "../src/index.js";
import { didYouMean, nearNames, SEARCH_STEPS } from "../src/near-name.js";
import { makeVirtualWorld } from "../src/world.js";

const BODY = [
  'room id=living at (0,0) size 4000x3000 label "Living"',
  'room id=bedroom at (4000,0) size 3000x3000 label "Bedroom"',
  "room id=rotunda circle at (12000,1500) radius 1200",
  "wall id=outer exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }",
  "wall id=party partition thickness 100 { (4000,0) (4000,3000) }",
  "wall id=curve garden thickness 100 { (9000,5000) arc (12000,5000) radius 2000 }",
  "furniture id=lounge sofa at (300,1900) size 1800x900",
];
/** The same walls, each drawn from its other end. */
const BACKWARDS = BODY.map((l) =>
  l
    .replace("{ (0,0) (7000,0) (7000,3000) (0,3000) close }", "{ (0,3000) (7000,3000) (7000,0) (0,0) close }")
    .replace("{ (4000,0) (4000,3000) }", "{ (4000,3000) (4000,0) }")
    .replace("{ (9000,5000) arc (12000,5000)", "{ (12000,5000) arc (9000,5000)"),
);
const plan = (...body: string[]): string => ['plan "N" {', ...body.map((l) => `  ${l}`), "}", ""].join("\n");

/** `place` of the whole body, in a frame. */
const placed = (frame: string) => (body: string[], line: string) =>
  plan("component unit() {", ...body, line, "}", `place unit() as u at (20000,20000) ${frame}`);
const FRAMES: [string, (body: string[], line: string) => string][] = [
  ["as written", (b, l) => plan(...b, l)],
  ["placed", placed("")],
  ["turned 90", placed("rotate 90")],
  ["turned 180", placed("rotate 180")],
  ["mirrored", placed("mirror x")],
  ["turned and mirrored", placed("rotate 270 mirror y")],
];

const errors = (src: string): Diagnostic[] =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

/** `arch fix --unsafe`, one pass. */
const unsafe = (src: string): string =>
  applyFixes(
    src,
    errors(src).flatMap((d) => d.fixes ?? []),
    { maxApplicability: "maybe-incorrect" },
  ).output;

/** [what, statement with the name misspelt, code, the misspelt name, the name meant, does it carry a fix] */
const WRONG: [string, string, string, string, string, boolean][] = [
  ["an opening's wall", "door id=d on prty at 30% width 900", "E_ATTACH_WALL_REF", "prty", "party", true],
  [
    "an opening's wall, by category",
    "door id=d on partitoin at 30% width 900",
    "E_ATTACH_WALL_REF",
    "partitoin",
    "partition",
    true,
  ],
  [
    "a piece's room, at a point",
    "furniture chair at (2500,500) size 500x500 in livng",
    "E_FURN_ROOM",
    "livng",
    "living",
    true,
  ],
  [
    "a piece's room, anchored",
    "furniture chair in livng anchor top-left size 500x500",
    "E_PLACE_REF",
    "livng",
    "living",
    true,
  ],
  [
    "a piece's wall",
    "furniture wardrobe against wall prty offset 700 size 900x600 in bedroom",
    "E_FURN_AGAINST",
    "prty",
    "party",
    true,
  ],
  [
    "what a piece faces",
    "furniture armchair at (700,300) size 800x800 facing loung",
    "E_FACING_TARGET",
    "loung",
    "lounge",
    true,
  ],
  ["a curved wall's radius", "dim radius curv", "E_DIM_CURVE_REF", "curv", "curve", true],
  ["a round room's diameter", "dim diameter rotnda", "E_DIM_CURVE_REF", "rotnda", "rotunda", true],
];

suite("a misspelt name is answered with the nearest one, and writing it is the repair", () => {
  for (const [frame, wrap] of FRAMES)
    for (const [way, body] of [
      ["", BODY],
      [", walls drawn backwards", BACKWARDS],
    ] as const)
      it.each(WRONG)(`%s (${frame}${way})`, (_what, line, code, wrong, right, fixed) => {
        const src = wrap(body, line);
        const [d, ...more] = errors(src);
        expect(more).toEqual([]);
        expect([d!.code, d!.hints]).toEqual([code, [`did you mean \`${right}\`?`]]);
        // The hint, pasted: no error is left.
        const pasted = src.replace(` ${wrong}`, ` ${right}`);
        expect(errors(pasted)).toEqual([]);
        // The fix writes the same bytes, and only when asked for.
        expect(d!.fixes?.map((f) => f.applicability)).toEqual(fixed ? ["maybe-incorrect"] : undefined);
        if (!fixed) return;
        expect(applyFixes(src, d!.fixes!).output).toBe(src);
        expect(applyFixes(src, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output).toBe(pasted);
      });

  const ROOMS = ["room id=hall at (0,0) size 3000x3000", "room id=bath at (3000,0) size 2000x3000"];
  it.each([
    ["between", "walls from rooms exterior 200 partition 100 { between hal and bath thickness 150 }", "hal", "hall"],
    ["open between", "walls from rooms exterior 200 partition 100 { open between hall and bat }", "bat", "bath"],
    ["except", "walls from rooms exterior 200 partition 100 { except hal }", "hal", "hall"],
  ])("a room in `walls from rooms` `%s`", (_k, line, wrong, right) => {
    const src = plan(...ROOMS, line);
    const d = errors(src).find((x) => x.code === "E_WALL_BETWEEN_ROOM")!;
    expect(d.hints).toEqual([`did you mean \`${right}\`?`]);
    const out = applyFixes(src, d.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(out).toBe(src.replace(` ${wrong}`, ` ${right}`));
    expect(errors(out)).toEqual([]);
  });

  it("the other room a clause names is never offered for the misspelt one", () => {
    const d = errors(
      plan(...ROOMS, "walls from rooms exterior 200 partition 100 { between hal and hall thickness 150 }"),
    );
    expect(d[0]!.code).toBe("E_WALL_BETWEEN_ROOM");
    expect(d[0]!.hints).toBeUndefined();
  });

  it("a roof's wall, whatever way round it is drawn (a placed component draws no roof)", () => {
    for (const body of [BODY, BACKWARDS]) {
      const src = plan(...body, "roof overhang 300 wall outr");
      expect(errors(src).map((d) => [d.code, d.hints])).toEqual([["E_ROOF_WALL", ["did you mean `outer`?"]]]);
      expect(unsafe(src)).toBe(src.replace("outr", "outer"));
      expect(errors(unsafe(src))).toEqual([]);
    }
  });

  it("a listed roof wall, and a stair landing", () => {
    const ring = [
      "wall id=north exterior thickness 200 { (0,0) (6000,0) }",
      "wall id=east exterior thickness 200 { (6000,0) (6000,4000) }",
      "wall id=south exterior thickness 200 { (6000,4000) (0,4000) }",
      "wall id=west exterior thickness 200 { (0,4000) (0,0) }",
    ];
    const roof = plan(...ring, "roof overhang 300 wall (north,eastt,south,west)");
    expect(errors(roof).map((d) => [d.code, d.hints])).toEqual([["E_ROOF_WALL", ["did you mean `east`?"]]]);
    expect(unsafe(roof)).toBe(roof.replace("eastt", "east"));
    expect(errors(unsafe(roof))).toEqual([]);

    const stair = plan(
      "level -1 height 2350 {",
      "wall id=n exterior thickness 300 { (8000,150) (11000,150) }",
      "stair id=main dir up width 1000 {",
      "  flight at (8300,2000) size 1000x1300",
      "  landing at (8300,300) size 2260x1700",
      "  flight at (9560,2000) size 1000x1560",
      "}",
      "door id=front at (9430,150) width 1010 wall n on mainn.landing swing in",
      "}",
      "level 0 { room id=hall at (8000,0) size 3000x3000 }",
    );
    const d = errors(stair).filter((x) => x.code === "E_DOOR_LANDING");
    expect(d.map((x) => x.hints![0])).toEqual(["did you mean `main`?"]);
    expect(unsafe(stair)).toBe(stair.replace("mainn", "main"));
    expect(errors(unsafe(stair)).filter((x) => x.code === "E_DOOR_LANDING")).toEqual([]);
    // Where a number follows the landing, the hint alone.
    const numbered = errors(stair.replace("mainn.landing", "mainn.landing 1")).find(
      (x) => x.code === "E_DOOR_LANDING",
    )!;
    expect([numbered.hints![0], numbered.fixes]).toEqual(["did you mean `main`?", undefined]);
  });

  it("a `keep stacked` id one storey lacks is offered only a name every level it lists has", () => {
    const storeys = (a: string, b: string, kept: string): string =>
      plan(
        `level 1 height 3000 { room id=${a} at (0,0) size 3000x3000 }`,
        `level 2 height 3000 { room id=${b} at (0,0) size 3000x3000 }`,
        `keep stacked ${kept} on levels 1 2`,
      );
    const text = (src: string): string => JSON.stringify(compile(src, { noCache: true }).diagnostics);
    expect(text(storeys("core", "core", "cor"))).toContain("did you mean `core`?");
    expect(text(storeys("core", "cores", "core"))).not.toContain("did you mean");
    expect(text(storeys("core", "core", "core"))).not.toContain("E_KEEP_TARGET");
  });

  it("a lock", () => {
    const src = plan(...BODY);
    const r = impact(src, src, { lock: ["livng", "garage"] }).lock!;
    expect(r.refused.map((x) => x.hint.includes("did you mean `living`?"))).toEqual([true, false]);
    expect(impact(src, src, { lock: ["living"] }).lock!.ok).toBe(true);
  });

  it("a `theme` key, a `style` key and a `style` kind", () => {
    const warn = (line: string) =>
      compile(plan(...BODY, line), { noCache: true }).diagnostics.flatMap((d) =>
        d.code?.startsWith("W_UNKNOWN_") ? [[d.code, d.hints]] : [],
      );
    expect(warn('theme { wal: "#000" }')).toEqual([["W_UNKNOWN_THEME_KEY", ["did you mean `wall`?"]]]);
    expect(warn('style wall { fil "#fff" }')).toEqual([["W_UNKNOWN_STYLE_KEY", ["did you mean `fill`?"]]]);
    expect(warn('style wal { fill "#fff" }')).toEqual([["W_UNKNOWN_STYLE_KEY", ["did you mean `wall`?"]]]);
    expect(warn(`style wall { ${"f".repeat(65)} "#fff" }`)).toEqual([["W_UNKNOWN_STYLE_KEY", undefined]]);
    for (const ok of ['theme { wall: "#000" }', 'style wall { fill "#fff" }']) expect(warn(ok)).toEqual([]);
  });
});

suite("a name is offered only where writing it would do", () => {
  const door = (...walls: string[]) => errors(plan(...walls, "door id=d on prty at 50% width 900"))[0]!;
  const wall = (id: string, y: number, rest = "") =>
    `wall ${id ? `id=${id} ` : ""}garden thickness 100 { (0,${y}) (4000,${y}) }${rest}`;

  it("nothing near: no hint, no fix, and the same message", () => {
    const d = door(wall("kitchen", 0));
    expect([d.message, d.hints, d.fixes]).toEqual([
      'Door "d" is attached `on prty` but no wall has that id or category',
      undefined,
      undefined,
    ]);
  });

  it("two as near: both, in name order, with no fix, whatever order they are written in", () => {
    const a = wall("partx", 0);
    const b = wall("party", 2000);
    const two = (...w: string[]) => errors(plan(...w, "door id=d on part at 50% width 900"))[0]!;
    for (const d of [two(a, b), two(b, a)]) {
      expect(d.hints).toEqual(["did you mean `partx` or `party`?"]);
      expect(d.fixes).toBeUndefined();
    }
    for (const n of ["partx", "party"]) expect(errors(plan(a, b, `door id=d on ${n} at 50% width 900`))).toEqual([]);
  });

  it("a nearer one wins over one within the limit, and is the fix", () => {
    const d = door(wall("partyy", 0), wall("party", 2000));
    expect(d.hints).toEqual(["did you mean `party`?"]);
    expect(d.fixes).toHaveLength(1);
  });

  it("not a category two walls share, an id two walls share, or a wall coming out", () => {
    const shared = errors(plan(wall("a", 0), wall("b", 2000), "door id=d on gardn at 50% width 900"))[0]!;
    expect(shared.hints).toBeUndefined();
    const dup = errors(plan(wall("party", 0), wall("party", 2000), "door id=d on prty at 50% width 900"));
    expect(dup.find((d) => d.code === "E_ATTACH_WALL_REF")!.hints).toBeUndefined();
    const gone = "wall id=party garden thickness 100 status demolish { (0,0) (4000,0) }";
    expect(compile(plan(gone), { noCache: true }).diagnostics.filter((d) => d.code === "E_PARSE")).toEqual([]);
    expect(door(gone).hints).toBeUndefined();
  });

  it("not an id the compiler assigned", () => {
    const d = errors(plan(wall("", 0), "door id=d on gardn_1 at 50% width 900"))[0]!;
    expect([d.code, d.hints]).toEqual(["E_ATTACH_WALL_REF", undefined]);
    expect(errors(plan(wall("", 0), "door id=d on garden_1 at 50% width 900"))).toEqual([]);
  });

  it("only a round room for a diameter, a curved wall for a radius", () => {
    const rect = errors(plan("room id=hall at (0,0) size 3000x3000", "dim diameter hal"))[0]!;
    const straight = errors(plan(wall("party", 0), "dim radius prty"))[0]!;
    expect([rect.hints, straight.hints]).toEqual([undefined, undefined]);
  });

  it("a room of the piece's own instance, by the name it has there; the plan's by the dotted one", () => {
    const unit = ["component unit() {", "room id=hall at (0,0) size 3000x3000", "}"];
    const src = plan(...unit, "place unit() as u at (0,0)", "furniture chair at (500,500) size 500x500 in u.hal");
    const [d] = errors(src);
    expect([d!.code, d!.hints]).toEqual(["E_FURN_ROOM", ["did you mean `u.hall`?"]]);
    expect(errors(applyFixes(src, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output)).toEqual([]);
  });

  it("a component of an imported file: the hint, and a fix its importer never applies to itself", () => {
    const lib = plan(
      "component unit() {",
      "room id=hall at (0,0) size 3000x3000",
      "furniture chair at (500,500) size 500x500 in hal",
      "}",
    );
    const src = plan('import "lib.arch": unit', "place unit() as u at (0,0)");
    const d = compile(src, { noCache: true, world: makeVirtualWorld({ "lib.arch": lib }) }).diagnostics.find(
      (x) => x.code === "E_FURN_ROOM",
    )!;
    expect([d.file, d.hints]).toEqual(["lib.arch", ["did you mean `hall`?"]]);
    for (const f of d.fixes!) for (const e of f.edits) expect(lib.slice(e.span.start, e.span.end)).toBe("hal");
    for (const text of [src, lib])
      expect(applyFixes(text, d.fixes!, { maxApplicability: "maybe-incorrect" }).output).toBe(text);
  });

  it("a dotted name is looked up in its own instance, never in another", () => {
    const flats = [
      "component a() {",
      "room id=hall at (0,0) size 3000x3000",
      "}",
      "component b() {",
      "room id=bath at (0,0) size 3000x3000",
      "wall id=party partition thickness 100 { (0,0) (3000,0) }",
      "}",
      "place a() as flat_a at (0,0)",
      "place b() as flat_b at (9000,0) rotate 90 mirror x",
    ];
    const hint = (line: string) => {
      const [d, ...more] = errors(plan(...flats, line));
      expect(more).toEqual([]);
      return d!.hints;
    };
    expect(hint("furniture chair at (500,500) size 500x500 in flat_a.bath")).toBeUndefined();
    expect(hint("furniture chair in flat_a.bath anchor top size 500x500")).toBeUndefined();
    // Nothing of the kind asked for stands in that instance.
    expect(hint("door on flat_a.party at 50% width 900")).toBeUndefined();
    expect(hint("door on flat_b.prty at 50% width 900")).toEqual(["did you mean `flat_b.party`?"]);
    // The instance itself misspelt.
    expect(hint("furniture chair at (500,500) size 500x500 in flt_a.hall")).toEqual(["did you mean `flat_a.hall`?"]);
  });

  it("an opening a jamb is measured from; never a window to a door, which is placed first", () => {
    const wall1 = "wall id=north exterior thickness 200 { (0,0) (6000,0) }";
    const from = (kind: string, name: string) =>
      plan(
        wall1,
        "window id=first on north at 1000 from start width 600",
        `${kind} id=second on north at 500 from ${name}.end to jamb width 600`,
      );
    const [d] = errors(from("window", "frist"));
    expect([d!.code, d!.hints, d!.fixes]).toEqual(["E_UNKNOWN_REF", ["did you mean `first`?"], undefined]);
    expect(errors(from("window", "first"))).toEqual([]);
    expect(errors(from("door", "frist")).map((x) => x.hints)).toEqual([undefined]);
  });

  it("the room a door swings into: a warning, so the plan still compiles and draws the same", () => {
    const src = plan(
      "room id=hall at (0,0) size 4000x3000",
      "wall id=party partition thickness 100 { (0,0) (4000,0) }",
      "door on party at 50% width 900 swing into hal",
    );
    const { diagnostics, svg } = compile(src, { noCache: true });
    const d = diagnostics.find((x) => x.code === "W_SWING_ROOM_NOT_ADJACENT")!;
    expect(d.hints).toEqual(["did you mean `hall`?"]);
    expect(svg).toBe(compile(src.replace(" swing into hal", ""), { noCache: true }).svg);
    const fixed = applyFixes(src, d.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(fixed).toContain("swing into hall");
    expect(compile(fixed, { noCache: true }).diagnostics.map((x) => x.code)).not.toContain(d.code);
    expect(applyFixes(src, d.fixes!).output).toBe(src);
  });

  it("nothing a piece could not face is offered to `facing`", () => {
    const gate = (points: string) =>
      errors(
        plan(
          `wall id=c garden thickness 100 { ${points} }`,
          "door id=gate on c at 50% width 900",
          "furniture armchair at (1600,300) size 800x800 facing gatte",
        ),
      )[0]!;
    expect(gate("(0,5000) (4000,5000)").hints).toEqual(["did you mean `gate`?"]);
    expect(gate("(0,5000) arc (4000,5000) radius 3000").hints).toBeUndefined();
  });

  it("another case of the name", () => {
    const d = errors(plan(wall("Party", 0), "door id=d on party at 50% width 900"));
    expect(d.map((x) => x.hints)).toEqual([["did you mean `Party`?"]]);
  });
});

suite("the search is bounded", () => {
  const ids = (a: readonly string[]) => a.map((id) => ({ id }));
  const near = (name: string, a: readonly string[]) => {
    const all = nearNames(name, ids(a), (x) => [x.id]);
    return all.length ? { hints: [didYouMean(all)!], word: all.length === 1 ? all[0] : undefined } : undefined;
  };

  it("agrees with a brute-force reading of the distance, in any order", () => {
    // Every pair of short words over three letters: the hint is exactly the nearest within the limit.
    const words = ["a", "b", "c"].flatMap((x) =>
      ["a", "b", "c"].flatMap((y) => ["aab", "bca", "cc"].map((z) => x + y + z)),
    );
    let offered = 0;
    for (const name of [...words.map((w) => `${w}a`), ...words.map((w) => w.slice(1))]) {
      const set = words.filter((w) => w !== name);
      if (set.length !== words.length) continue;
      const window = Math.max(2, Math.floor(name.length * 0.34));
      const ok = set.filter(
        (w) => Math.abs(w.length - name.length) <= window && indelDistance(name, w) < Math.floor(name.length * 0.4) + 1,
      );
      const least = Math.min(...ok.map((w) => indelDistance(name, w)));
      const ties = ok.filter((w) => indelDistance(name, w) === least).sort();
      const want = ties.length ? [`did you mean \`${ties.slice(0, 3).join("` or `")}\`?`] : undefined;
      if (want) offered++;
      expect(near(name, set)?.hints).toEqual(want);
      expect(near(name, [...set].reverse())).toEqual(near(name, set));
      expect(near(name, set)?.word).toBe(ties.length === 1 ? ties[0] : undefined);
    }
    expect(offered).toBeGreaterThan(20);
  });

  it("a long name gets no hint, and at most three names are printed", () => {
    expect(near("x".repeat(64), ["x".repeat(65)])?.word).toHaveLength(65);
    expect(near("x".repeat(65), ["x".repeat(66)])).toBeUndefined();
    const many = Array.from({ length: 2000 }, (_, i) => `wall${String(i).padStart(4, "0")}x`);
    expect(near("wall0000", many)!.hints).toEqual(["did you mean `wall0000x`?"]);
    expect(near("wing", ["winga", "wingb", "wingc", "wingd", "winge"])!.hints).toEqual([
      "did you mean `winga` or `wingb` or `wingc`?",
    ]);
  });

  it("every search together stays under its share of the steps", () => {
    const many = ids(Array.from({ length: 5000 }, (_, i) => `room${i}`));
    const r = withStepMeter(0, () => {
      let made = 0;
      for (let i = 0; i < 400; i++) if (nearNames("romm1", many, (x) => [x.id]).length) made++;
      return [made, currentSteps()] as const;
    });
    const [made, used] = (r as { value: readonly [number, number] }).value;
    expect(made).toBeGreaterThan(0);
    expect(used).toBeLessThanOrEqual(SEARCH_STEPS);
    // Nothing is left to search with: not one step is spent.
    const spent = withStepMeter(0, () => {
      chargeSteps(SEARCH_STEPS);
      return [near("prty", ["party"]), currentSteps()];
    });
    expect((spent as { value: unknown }).value).toEqual([undefined, SEARCH_STEPS]);
  });

  it("a plan of wrong names keeps its own errors, and no step limit", () => {
    const n = 1500;
    const src = plan(
      ...Array.from(
        { length: n },
        (_, i) => `wall id=wall_a${i} garden thickness 100 { (0,${i * 500}) (4000,${i * 500}) }`,
      ),
      ...Array.from({ length: n }, (_, i) => `door on wal_b${i} at 50% width 900`),
    );
    const codes = new Set(errors(src).map((d) => d.code));
    expect([...codes].sort()).toEqual(["E_ATTACH_WALL_REF", "E_DIAGNOSTIC_LIMIT"]);
  }, 30_000);

  it("`lint` and `describe` read the same plan as before: a plan with no wrong name has no new word", () => {
    const src = plan(...BODY);
    expect(JSON.stringify(compile(src, { noCache: true }).diagnostics)).not.toContain("did you mean");
    expect(JSON.stringify(lint(src))).not.toContain("did you mean");
  });

  it("a plan setting that reads a room is still refused, not thrown, and a name of two letters is not guessed at", () => {
    const early = ['plan "N" {', "  height hall.bottom", "  room id=hall at (0,0) size 3000x3000", "}"].join("\n");
    expect(errors(early).map((d) => d.code)).toContain("E_DATUM_BEFORE_ROOMS");
    expect(near("ab", ["AB", "ac"])).toBeUndefined();
  });

  it("the search never hides the report it is for, where a plugin left the wall list short", () => {
    const plugin = registerElement({
      ...wallDef,
      resolve(node, ctx) {
        const result = wallDef.resolve(node, ctx);
        if (ctx.id === "west") Reflect.deleteProperty(result, "points");
        return result;
      },
    });
    const src = plan(
      "wall id=north exterior thickness 200 { (0,0) (6000,0) }",
      "wall id=east exterior thickness 200 { (6000,0) (6000,4000) }",
      "wall id=south exterior thickness 200 { (6000,4000) (0,4000) }",
      "wall id=west exterior thickness 200 { (0,4000) (0,0) }",
      "roof overhang 300 wall (north,south,eastt)",
    );
    const got = compile(src, { plugins: [plugin] }).diagnostics;
    expect(got.map((d) => [d.code, d.hints?.[0]])).toContainEqual(["E_ROOF_WALL", "did you mean `east`?"]);
  });

  it("keeps that name a wrong element stay that error, and never a step limit", () => {
    const listed = Array.from({ length: 64 }, (_, i) => i).join(" ");
    const src = plan(
      ...Array.from({ length: 400 }, (_, i) => `level ${i} { room id=shaft at (0,0) size 2000x2000 }`),
      ...Array.from({ length: 200 }, () => `keep stacked shfat on levels ${listed}`),
    );
    const found = errors(src);
    expect([...new Set(found.map((d) => d.code))]).toEqual(["E_KEEP_TARGET"]);
    expect(found).toHaveLength(200);
    expect(found[0]!.hints![0]).toContain("did you mean `shaft`?");
  }, 30_000);
});
