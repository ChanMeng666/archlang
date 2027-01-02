/**
 * A `keep` in a component's body (plan-soundness PS4.8, ADR 0033): checked once in each `place`d
 * instance, in the component's own frame, and reported on that instance. The oracle is the body
 * compiled as a plan of its own: an instance measures what that plan measures, under every frame.
 */
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  impact,
  lint,
  makeVirtualWorld,
  nextDiagnostic,
  measuredKeeps,
  resolvePlan,
  parse,
  planFromJson,
  planToJson,
} from "../src/index.js";
import type { RDoor } from "../src/ir.js";
import { rename } from "../src/lsp.js";
import { blankKeeps } from "./helpers/keep-harness.js";

/** One keep of each form a component may write, some broken, on a body that is not symmetric. */
const BODY = `    wall id=s exterior thickness 200 { (0,0) (5000,0) (5000,3000) (0,3000) close }
    wall id=p partition thickness 100 { (3000,0) (3000,3000) }
    wall id=o partition thickness 100 { (0,4000) (3000,5000) }
    wall id=o2 partition thickness 100 { (0,4600) (3000,5600) }
    room id=r at (0,0) size 3000x3000 label "Den"
    room id=q at (3000,0) size 2000x2400 label "Nook"
    door id=d at (3000,1000) width 800 wall partition hinge left swing in
    window id=n at (1000,0) width 1200 wall exterior
    wall id=sl partition thickness 100 { (0,6000) (3000,7000) }
    wall id=cu partition thickness 100 { (6000,0) arc (9000,3000) radius 3000 }
    door id=ds at (1000,6300) width 800 wall sl
    door id=dc at (8100,900) width 800 wall cu
    furniture sofa id=f at (300,300) size 1800x800
    keep align r.right q.left p
    keep align r.bottom q.bottom
    keep fixed r.left at 100
    keep fixed q.bottom at 2400
    keep offset d from r.top 900
    keep offset q.right from r.left 5250 soft
    keep offset ds from r.left 990
    keep offset ds from sl 0
    keep offset dc from r.left 8100
    keep offset f from r.left 1200
    keep offset o2 from o 500
    keep equal width r q
    keep equal depth r q advisory
    keep equal width d n
    keep min clear q 1900
    keep min clear r 2000
`;
const placed = (places: string, body = BODY, rest = "") =>
  `plan "P" {\n  component bay() {\n${body}  }\n${places}\n${rest}}\n`;
const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y"].flatMap((f) =>
  f.includes("mirror") ? [f, `${f} rotate 90`] : [f],
);
const keeps = (src: string) => describe(src).keeps ?? [];
const broken = (src: string) => compile(src).diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");

/** Where a door stands once the plan has settled it on its wall, off the resolved plan. */
const at = (src: string, id?: string): { x: number; y: number } =>
  (resolvePlan(src).ir!.elements.find((e) => e.kind === "door" && (id === undefined || e.id === id)) as RDoor).at;

suite("a component's keeps, against the body compiled as a plan", () => {
  const alone = `plan "P" {\n${BODY}}\n`;
  const want = keeps(alone);

  it("the oracle has sixteen keeps, of both verdicts, and an opening the plan moves onto its wall", () => {
    expect(errors(alone)).toEqual([]);
    expect(want).toHaveLength(16);
    expect(at(alone, "ds")).not.toEqual({ x: 1000, y: 6300 });
    expect(want.find((k) => k.keep === "offset ds from r.left 990")).toMatchObject({ holds: true, residual_mm: 0 });
    expect(want.filter((k) => !k.holds).length).toBeGreaterThanOrEqual(6);
    expect(want.filter((k) => k.holds).length).toBeGreaterThanOrEqual(4);
  });

  it.each(FRAMES)("`place …%s`: the same residuals, each named by its instance", (frame) => {
    const src = placed(`  place bay() as u at (-7000,12000)${frame.replace(/( mirror .)( rotate 90)/, "$2$1")}`);
    expect(errors(src)).toEqual([]);
    expect(keeps(src)).toEqual(
      want.map(({ keep, form, grade, ...rest }) => ({ keep, form, grade, instance: "u", ...rest })),
    );
    expect(broken(src).map((d) => [d.instance, d.component])).toEqual(
      want.filter((k) => !k.holds && k.grade === "hard").map(() => ["u", "bay"]),
    );
  });

  it("says which way the difference runs on the page only where the instance is turned", () => {
    // `r.left` stands 100 left of where the keep holds it, in the component's own frame.
    const way = (frame: string) =>
      broken(
        placed(
          `  place bay() as u at (9000,9000)${frame}`,
          "    room id=r at (0,0) size 3000x3000\n    keep fixed r.left at 100\n",
        ),
      )[0]!.hints!.at(-1);
    expect(way("")).toMatch(/^Nothing was moved/);
    expect(way(" rotate 90")).toMatch(/the difference runs up\.$/);
    expect(way(" rotate 180")).toMatch(/the difference runs right\.$/);
    expect(way(" rotate 270")).toMatch(/the difference runs down\.$/);
    expect(way(" mirror x")).toMatch(/the difference runs right\.$/);
    expect(way(" mirror y")).toMatch(/the difference runs left\.$/);
  });

  it("draws and reads as the plan without its keeps", () => {
    const src = placed("  place bay() as u at (0,0)\n  place bay() as v at (9000,0) mirror x");
    const bare = blankKeeps(src);
    expect(compile(src).svg).toBe(compile(bare).svg);
    expect(lint(src)).toEqual(lint(bare));
    const { keeps: _, ...rest } = describe(src);
    // The report counts the keeps' own warnings; every other fact is the bare plan's.
    const facts = (d: object) => JSON.stringify({ ...d, diagnostics: 0, warnings: 0, summary: 0 });
    expect(facts(rest)).toBe(facts(describe(bare)));
  });
});

suite("which instance", () => {
  const two = (w: string, e: string) =>
    `plan "P" {
  component bay(w) {
    room id=r at (0,0) size w x 3000
    keep fixed r.right at 4000
  }
  place bay(${w}) as west at (0,0)
  place bay(${e}) as east at (9000,0)
}
`;

  it("one statement, two instances: only the one that breaks it is reported, at its own `place`", () => {
    const src = two("4000", "4500");
    const [d, ...more] = broken(src);
    expect(more).toEqual([]);
    expect(d).toMatchObject({ instance: "east", component: "bay" });
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("keep fixed r.right at 4000");
    expect(d!.relatedSpans!.map((r) => src.slice(r.span.start, r.span.end))).toEqual([
      "place bay(4500) as east at (9000,0)",
    ]);
    expect(keeps(src).map((k) => [k.instance, k.holds, k.residual_mm])).toEqual([
      ["west", true, 0],
      ["east", false, 500],
    ]);
    expect(nextDiagnostic({ diagnostics: compile(src).diagnostics })).toMatchObject({ instance: "east" });
  });

  it("the message names the room where the plan shows it", () => {
    const [w, e] = broken(two("4500", "4500"));
    expect(w!.message).toContain("the room on the left of the plan");
    expect(e!.message).toContain("the room on the right of the plan");
  });

  it("a broken soft keep of an instance is next, with its instance", () => {
    const src = two("4000", "4500").replace("at 4000\n", "at 4000 soft\n");
    expect(broken(src)).toEqual([]);
    expect(nextDiagnostic({ diagnostics: [], keeps: measuredKeeps(src)! })).toMatchObject({
      code: "W_KEEP_VIOLATED",
      instance: "east",
    });
  });

  it("impact tells the instances apart", () => {
    const r = impact(two("4000", "4000"), two("4000", "4500"));
    expect(r.keeps!.broke).toMatchObject([
      { instance: "east", occurrence: 1, residual_mm: { before: 0, after: 500 }, changed: ["east.r"] },
    ]);
    expect(r.keeps!.unchanged_count).toBe(1);
    expect(r.summary.join("\n")).toContain("(hard, in east)");
  });

  it("two storeys that place one component each measure their own", () => {
    const src = `plan "P" {
  component bay(w) {
    room id=r at (0,0) size w x 3000
    keep fixed r.right at 4000
  }
  level 1 { place bay(4000) as u at (0,0) }
  level 2 { place bay(4200) as u at (0,0) }
}
`;
    expect(keeps(src).map((k) => [k.level, k.instance, k.residual_mm])).toEqual([
      [1, "u", 0],
      [2, "u", 200],
    ]);
    expect(broken(src).map((d) => [d.level, d.instance])).toEqual([[2, "u"]]);
  });
});

suite("read as the plan shows it", () => {
  const door = (keep: string, place: string) =>
    placed(
      `  place bay() as u ${place}`,
      `    room id=r at (0,0) size 3000x3000 label "Den"
    wall id=w partition thickness 100 { (0,0) (3000,1000) }
    door id=d at (1000,300) width 800 wall w
    keep ${keep}
`,
      "  keep offset u.d from u.r.left 990\n",
    );

  it("an opening beside a slanted wall is measured where it is drawn, as at plan level", () => {
    const src = door("offset d from r.left 990", "at (0,0)");
    expect(at(src)).toEqual({ x: 990, y: 330 });
    expect(keeps(src).map((k) => [k.instance, k.residual_mm])).toEqual([
      ["u", 0],
      [undefined, 0],
    ]);
    expect(broken(src)).toEqual([]);
    expect(broken(door("offset d from r.left 1000", "at (0,0)")).map((d) => d.instance)).toEqual(["u"]);
  });

  it("so is one in an instance inside the instance", () => {
    const src = `plan "P" {
  component leaf() {
    wall id=w partition thickness 100 { (0,0) (3000,1000) }
    door id=d at (1000,300) width 800 wall w
  }
  component pair() {
    room id=r at (0,0) size 3000x3000
    place leaf() as b at (100,0)
    keep offset b.d from r.left 1090
  }
  place pair() as u at (7000,50) rotate 90 mirror y
}
`;
    expect(errors(src)).toEqual([]);
    expect(keeps(src)).toMatchObject([{ instance: "u", holds: true, residual_mm: 0 }]);
  });

  it("one a demolished wall gives to a standing wall is measured on that wall", () => {
    const body = `    room id=r at (0,0) size 3000x3000
    wall id=old partition thickness 100 status demolish { (0,3000) (3000,3000) }
    wall id=new partition thickness 100 status new { (0,3040) (3000,3040) }
    door id=d at (1500,3000) width 800
    keep offset d from r.top 3000
`;
    const src = placed("  place bay() as u at (100,200) rotate 90", body);
    const alone = `plan "P" {\n${body}}\n`;
    expect(errors(alone)).toEqual([]);
    expect(keeps(src).map((k) => k.residual_mm)).toEqual(keeps(alone).map((k) => k.residual_mm));
    expect(at(alone).y).toBe(3040);
    expect(keeps(src)[0]!.residual_mm).toBe(40);
  });

  // RM9.1058: the door has no wall in its component, so the host is the plan's. The oracle is the
  // same door on the same wall drawn by the component itself.
  it.each(FRAMES.map((f) => f.replace(/( mirror .)( rotate 90)/, "$2$1")))(
    "a door the plan's wall takes after placement is measured on that wall: `place …%s`",
    (frame) => {
      const slanted = (y: number) => `wall id=w exterior thickness 200 { (0,${y}) (3000,${y + 1000}) }`;
      // A component with no wall at all, then one whose own wall is not of the category the door asks for.
      const bare = (wall: string, door: string) => `    room id=r at (0,600) size 3000x3000 label "Den"
    ${wall}
    door id=d at ${door} width 800
    keep offset d from r.top 1
    keep offset d from r.left 1
`;
      const beside = (wall: string, door: string) => `    room id=r at (0,600) size 3000x3000 label "Den"
    wall id=f partition thickness 100 { (0,5000) (3000,6000) }
    ${wall}
    door id=d at ${door} width 800 wall exterior
    keep offset d from f 1
    keep offset d from r.left 1
`;
      const place = (name: string, as: string) => `  place ${name}() as ${as} at (-7000,12000)${frame}\n`;
      // On the wall's line as written; off it, so the plan moves the door; and on a line of thirds.
      for (const body of [bare, beside])
        for (const door of ["(1500,500)", "(1500,600)", "(1700,567)"]) {
          const own = placed(place("bay", "u"), body(slanted(0), door));
          const late = placed(
            place("bay", "u") + place("sh", "s"),
            body("", door),
            `  component sh() {\n    ${slanted(0)}\n  }\n`,
          );
          const host = (src: string) =>
            (resolvePlan(src).ir!.elements.find((e) => e.kind === "door") as RDoor).host?.wallId;
          expect([host(own), host(late)]).toEqual(["u.w", "s.w"]);
          expect(keeps(late)).toEqual(keeps(own));
          const told = (src: string) => broken(src).map((d) => [d.message, d.hints]);
          expect(told(own)).toHaveLength(2);
          expect(told(own)[0]![0]).toContain("exterior door into");
          expect(told(late)).toEqual(told(own));
        }
    },
  );

  it("a door or a partition between a room of the component and one of the plan names both", () => {
    const src = placed(
      "  place bay() as u at (0,0) rotate 90",
      `    room id=r at (0,0) size 3000x3000 label "Den"
    wall id=w partition thickness 100 { (3000,0) (3000,3000) }
    door id=d at (3000,1500) width 800 wall w
    keep offset d from r.left 1
    keep align r.left w
`,
      '  room at (-3000,3000) size 3000x3000 label "Hall"\n',
    );
    const [d, w] = broken(src);
    expect(d!.message).toMatch(/the door between "(Den" and "Hall|Hall" and "Den)"/);
    expect(w!.message).toMatch(/the partition between "(Den" and "Hall|Hall" and "Den)"/);
  });

  it('`label ""` is no name for a keep in a component either', () => {
    const said = (label: string) =>
      broken(
        placed(
          "  place bay() as u at (0,0) rotate 90",
          `    room id=r at (0,0) size 3000x3000${label}
    wall id=w partition thickness 100 { (3000,0) (3000,3000) }
    door id=d at (3000,1500) width 800 wall w
    keep offset d from r.left 1
    keep fixed r.right at 1
`,
          `  room id=h at (-3000,3000) size 3000x3000${label}\n`,
        ),
      ).map((d) => d.message);
    expect(said("")).toHaveLength(2);
    expect(said(' label ""')).toEqual(said(""));
  });

  it("a door between two rooms of one id, which the plan refuses, is no exterior door", () => {
    const src = `plan "P" {
  wall id=w partition thickness 100 { (3000,0) (3000,3000) }
  room id=a at (0,0) size 3000x3000 label "Den"
  room id=a at (3000,0) size 3000x3000 label "Hall"
  door id=d at (3000,1500) width 900 wall w
  keep offset d from w 1
}
`;
    expect(errors(src).map((d) => d.code)).toContain("E_DUP_ID");
    expect(broken(src)[0]!.message).toMatch(/the door between "(Den" and "Hall|Hall" and "Den)"/);
  });

  it("a clear span is told on the component's own axes, whichever way the copy is turned", () => {
    const hint = (frame: string) =>
      broken(
        placed(
          `  place bay() as u at (0,0)${frame}`,
          `    room id=r at (0,0) size 3000x2000
    wall exterior thickness 200 { (0,0) (0,2000) }
    keep min clear r 9000
`,
        ),
      )[0]!.hints!;
    for (const f of FRAMES.map((x) => x.replace(/( mirror .)( rotate 90)/, "$2$1"))) {
      expect(hint(f)[0]).toContain("clear 2900 mm across x and 2000 mm down y");
      expect(hint(f).at(-1)!.includes('component "bay"\'s own frame')).toBe(f !== "");
    }
  });
});

suite("scope", () => {
  it("a nested instance is read by its local name; the plan's own ids are not", () => {
    const nest = (target: string) => `plan "P" {
  component leaf() {
    room id=r at (0,0) size 2000x1000
    column id=c at (0,0) size 200x200
    door id=d at (500,0) width 800 wall w hinge left swing in
    wall id=w partition thickness 100 { (0,0) (2000,0) }
  }
  component pair() {
    place leaf() as a at (0,0)
    place leaf() as b at (3000,500) rotate 90
    keep offset ${target} from a.r.left 1000
  }
  place pair() as u at (10000,10000) mirror x
  room id=root at (0,0) size 3000x3000
}
`;
    expect(errors(nest("b.r.left"))).toEqual([]);
    // Turned a quarter, `leaf`'s 1000 of depth runs left of its origin: 2000 to 3000.
    expect(keeps(nest("b.r.left"))).toMatchObject([{ instance: "u", residual_mm: 1000 }]);
    // Its door stands at (500,0) of the leaf, so 3000 across.
    expect(keeps(nest("b.d"))).toMatchObject([{ instance: "u", residual_mm: 2000 }]);
    const [d, ...more] = errors(nest("root.left"));
    expect(more).toEqual([]);
    expect(d).toMatchObject({ code: "E_KEEP_TARGET", instance: "u" });
  });

  it("reads through an instance that draws nothing itself", () => {
    const src = `plan "P" {
  component leaf() { room id=r at (0,0) size 2000x1000 }
  component mid() { place leaf() as b at (0,300) }
  component top() {
    place mid() as a at (200,0) rotate 90
    keep fixed a.b.r.right at 0
    keep min clear a.b.r 1000
  }
  place top() as u at (0,0)
}
`;
    expect(errors(src)).toEqual([]);
    // (0,300) turned a quarter is (-300,0): the leaf's near edge stands at 200 - 300.
    expect(keeps(src).map((k) => [k.residual_mm, k.measured_mm])).toEqual([
      [-100, undefined],
      [0, 1000],
    ]);
  });

  it("min clear counts the plan's walls that cut the room, as the same keep at plan level does", () => {
    const src = `plan "P" {
  component bay() {
    room id=r at (0,0) size 4000x3000
    keep min clear r 2800
  }
  place bay() as u at (0,0) rotate 90
  wall exterior thickness 400 { (0,0) (0,4000) }
  keep min clear u.r 2800
}
`;
    const [a, b] = keeps(src);
    expect(a).toMatchObject({ instance: "u", measured_mm: 2800, residual_mm: 0 });
    expect(b).toMatchObject({ measured_mm: 2800, residual_mm: 0 });
  });

  it("a loop's passes and an `if` in the body are each measured, in order", () => {
    const src = placed(
      "  place bay() as u at (0,0)\n  place bay() as v at (9000,0)",
      `    room id=r at (0,0) size 3000x3000
    for i in 0..2 { keep fixed r.right at 3000 - 100 * i }
    if 1 > 2 { keep fixed r.right at 1 }
`,
      "  keep fixed u.r.left at 0\n",
    );
    expect(keeps(src).map((k) => [k.instance, k.residual_mm])).toEqual([
      ["u", 0],
      ["u", 100],
      ["v", 0],
      ["v", 100],
      [undefined, 0],
    ]);
  });

  it("a bare call's keep is the caller's: plan names, plan coordinates, no instance", () => {
    const src = `plan "P" {
  axes { x at 0, 4000 }
  component bay() {
    room id=r at (4000,0) size 3000x3000
    keep align axis 2 r.left
    keep fixed r.right at 7100
  }
  bay()
}
`;
    expect(errors(src)).toEqual([]);
    expect(keeps(src).map((k) => ["instance" in k, k.residual_mm])).toEqual([
      [false, 0],
      [false, -100],
    ]);
    expect(broken(src)[0]).not.toHaveProperty("instance");
  });

  it("a component nobody places checks nothing", () => {
    const src = placed("  room id=x at (0,0) size 3000x3000");
    expect(errors(src)).toEqual([]);
    expect("keeps" in describe(src)).toBe(false);
  });
});

suite("refusals", () => {
  const refused = (keep: string, plan = "") =>
    errors(
      `plan "P" {\n${plan}  component bay() {\n    room id=r at (0,0) size 3000x3000\n    room at (0,3000) size 3000x3000\n    ${keep}\n  }\n  place bay() as u at (0,0)\n  place bay() as v at (9000,0)\n}\n`,
    ).map((d) => [d.code, d.instance]);

  it.each(["keep stacked r on levels 1 2", "keep site coverage max 50%"])("%s, once, where it is written", (k) => {
    expect(refused(k)).toEqual([["E_KEEP_PLACEMENT", undefined]]);
  });
  it.each<[string, string]>([
    ["keep align axis 1 r.left", "E_KEEP_PLACEMENT"],
    ["keep fixed nobody.left at 0", "E_KEEP_TARGET"],
    ["keep fixed u.r.left at 0", "E_KEEP_TARGET"],
    ["keep fixed room_2.left at 0", "E_KEEP_TARGET"],
    ["keep fixed r.west at 0", "E_DATUM_COMPASS"],
    ["keep fixed r at 0", "E_KEEP_MEASURE"],
    ["keep min clear r 0", "E_KEEP_VALUE"],
  ])("%s, once for each instance", (k, code) => {
    expect(refused(k, "  north up\n  axes { x at 0 }\n")).toEqual([
      [code, "u"],
      [code, "v"],
    ]);
  });

  it("every instance counts toward the one limit of keeps", () => {
    const each = (n: number) =>
      placed(
        "  place bay() as u at (0,0)\n  place bay() as v at (9000,0)",
        `    room id=r at (0,0) size 3000x3000\n    for i in 0..${n} { keep fixed r.left at 0 }\n`,
      );
    expect(errors(each(500))).toEqual([]);
    expect(keeps(each(500))).toHaveLength(1000);
    expect(errors(each(501)).map((d) => d.code)).toEqual(["E_KEEP_LIMIT"]);
  });
});

suite("what reads a plan's keeps", () => {
  it("Plan JSON holds them in the component's body, and they come back measured alike", () => {
    const src = placed("  place bay() as u at (0,0)\n  place bay() as v at (9000,0) rotate 90 mirror x");
    const p = planToJson(src);
    expect("droppedKeeps" in p).toBe(false);
    expect("keeps" in p.json!).toBe(false);
    expect(p.json!.components!.map((c) => [c.body.keeps!.length, c.variants])).toEqual([[16, undefined]]);
    const back = planFromJson(p.json);
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(keeps(back.source!)).toEqual(keeps(src));
    expect(compile(back.source!).svg).toBe(compile(src).svg);
  });

  it("instances whose keeps differ are variants", () => {
    const src = `plan "P" {
  component bay(k) {
    room id=r at (0,0) size 3000x3000
    keep fixed r.right at k
  }
  place bay(3000) as u at (0,0)
  place bay(3100) as v at (9000,0)
}
`;
    const { json } = planToJson(src);
    expect(json!.instances!.map((i) => i.variant)).toEqual([undefined, 1]);
    expect(keeps(planFromJson(json).source!).map((k) => k.residual_mm)).toEqual([0, -100]);
  });

  it("`--facts depends` reads the instance's own elements, and claims nothing across frames", () => {
    const src = `plan "P" {
  let W = 3000
  component bay() {
    room id=r at (0,0) size 3000x3000
    keep fixed r.left at 0
    keep fixed r.left at 0
  }
  place bay() as u at (W,0)
  keep fixed u.r.left at 3000
}
`;
    const rows = describe(src, { facts: ["depends"] }).depends!.keeps!;
    expect(rows.map((k) => [k.instance, k.constrains, k.redundant?.by, k.conflicts])).toEqual([
      ["u", ["W"], undefined, undefined],
      ["u", ["W"], ["keep fixed r.left at 0 (in u)"], undefined],
      [undefined, ["W"], undefined, undefined],
    ]);
  });

  it("`constrains` names the plan's names: a parameter is not the plan's `let` of its spelling", () => {
    const names = (at: string, args: string, w = "3000 x 3000") =>
      describe(
        `plan "P" {
  let Q = 3000
  let k = Q
  component bay(k) {
    let j = k + 0
    room id=r at (0,0) size ${w}
    keep fixed r.right at ${at}
  }
  place bay(${args}) as u at (0,0)
}
`,
        { facts: ["depends"] },
      ).depends!.keeps![0]!;
    expect(names("k", "3000")).toMatchObject({ constrains: [], locked: true });
    expect(names("k", "3000", "k x 3000").constrains).toEqual([]);
    expect(names("k", "Q").constrains).toEqual(["Q"]);
    expect(names("k", "k").constrains).toEqual(["Q", "k"]);
    // The body's own `let` is a name it reads, and what that reads is the parameter.
    expect(names("j", "3000").constrains).toEqual(["j"]);
    expect(names("Q", "3000").constrains).toEqual(["Q"]);
  });

  /** `constrains` of the only keep, with `Q`, `W = Q` and `k = Q` bound in the plan. */
  const constrains = (component: string, body: string, world?: ReturnType<typeof makeVirtualWorld>) => {
    const src = `plan "P" {
  let Q = 3000
  let W = Q
  let k = Q
${component}
${body}
}
`;
    const errs = compile(src, { world }).diagnostics.filter((d) => d.severity === "error");
    expect(errs).toEqual([]);
    const rows = describe(src, { facts: ["depends"], world }).depends!.keeps!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.locked).toBe(rows[0]!.constrains.length === 0 ? true : undefined);
    return rows[0]!.constrains;
  };
  const R = "room id=r at (0,0) size 3000x3000";

  it.each<[string, string[]]>([
    [`let W = W + 0\n${R}`, ["Q", "W"]],
    [`W = W + 100\n${R}`, ["Q", "W"]],
    [`${R}\nif 1 > 0 { let W = 1 }`, ["Q", "W"]],
    [`let a = W\nlet W = a\n${R}`, ["Q", "W", "a"]],
    [`let W = 5\n${R}`, ["W"]],
    [`let W = 5\nif 1 > 0 { W = W + 1 }\n${R}`, ["W"]],
  ])("a name the body reads before it binds it is the plan's too: %s", (body, names) => {
    const keep = `component bay() {\n${body}\nkeep fixed r.right at W\n}`;
    expect(constrains(keep, "place bay() as u at (0,0)")).toEqual(names);
    expect(constrains(keep, "bay()")).toEqual(names);
  });

  it("a component called without `place` names what its arguments and the conditions round the call read", () => {
    const bay = `component bay(k) {\nroom id=r at (0,0) size k x 3000\nkeep fixed r.right at k\n}`;
    expect(constrains(bay, "bay(3000)")).toEqual([]);
    expect(constrains(bay, "bay(Q)")).toEqual(["Q"]);
    expect(constrains(bay, "bay(k)")).toEqual(["Q", "k"]);
    expect(constrains(bay, "if W > 1 { bay(3000) }")).toEqual(["Q", "W"]);
    // Called inside a placed one, whose parameter has the spelling of a plan's name as well.
    const outer = (arg: string) => `${bay}\ncomponent outer(W) { bay(${arg}) }`;
    expect(constrains(outer("W"), "place outer(3000) as u at (0,0)")).toEqual([]);
    expect(constrains(outer("W"), "place outer(Q) as u at (0,0)")).toEqual(["Q"]);
    expect(constrains(outer("k"), "place outer(3000) as u at (0,0)")).toEqual(["Q", "k"]);
    // And one that places another.
    const placing = bay.replace(/^/, "component mid(k) { place bay(k) as in at (0,0) }\n");
    expect(constrains(placing, "mid(3000)")).toEqual([]);
    expect(constrains(placing, "mid(Q)")).toEqual(["Q"]);
  });

  it("a component placed by an imported one is read by its own definition", () => {
    const world = makeVirtualWorld({
      "u.arch": `plan "U" {
  component bay(k) {
    ${R}
    keep fixed r.right at k
  }
  place bay(3000) as b at (0,0)
}
`,
    });
    expect(constrains('import "u.arch" as unit', "place unit() as u at (0,0)", world)).toEqual([]);
  });

  it("only the instances that stand are followed: 40 components that place the next twice", () => {
    const chain = Array.from({ length: 40 }, (_, i) => 40 - i).map(
      (i) =>
        `component c${i}() { ${i === 40 ? R : `if 1 > 2 { place c${i + 1}() as a at (0,0)\nplace c${i + 1}() as b at (0,0) }`} }`,
    );
    expect(constrains(chain.join("\n"), `place c1() as z at (0,0)\n${R}\nkeep fixed r.left at 0`)).toEqual([]);
  });

  it("renaming a component's room renames its keep, and the plan's room of that name leaves it", () => {
    const src = `plan "P" {
  component bay() {
    room id=main at (0,0) size 3000x3000 label "Bay"
    keep fixed main.left at 0
  }
  room id=main at (9000,0) size 3000x3000 label "Shed"
  place bay() as u at (0,0)
  place bay() as v at (4000,0)
}
`;
    const apply = (at: number) => {
      const edits = [...rename(src, at, "hall")!].sort((a, b) => b.span.start - a.span.start);
      return edits.reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
    };
    const inBody = apply(src.indexOf("main at (0,0)"));
    expect(inBody).toContain("keep fixed hall.left at 0");
    expect(inBody).toContain("room id=main at (9000,0)");
    const inPlan = apply(src.indexOf("main at (9000,0)"));
    expect(inPlan).toContain("keep fixed main.left at 0");
    expect(parse(inPlan).diagnostics).toEqual([]);
  });
});
