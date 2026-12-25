/**
 * The size of an `impact` report (card RM9.513): it grows with the change, not with text it repeats.
 * A `let`'s text was written into every step of every row (8 kB of source gave a reply of 60 MB), and a
 * row listed every changed name it reads (6 kB gave 40 MB). Counts of characters, never time. What the
 * `depends` rows and keeps repeated besides their lists is here too.
 */
import { describe as suite, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { LET_TEXT_IN_LETS, MAX_LET_TEXT } from "../src/impact.js";
import { describe, type ElementDef, impact, type ParseCtx, registerElement, type ResolveCtx } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const seq = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("");
const size = (x: unknown): number => JSON.stringify(x).length;
const noErrors = (src: string) => {
  const s = describe(src, { facts: ["depends"] });
  expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return s.depends!;
};

/** `n` walls at `x`, which reads `T`. */
const walls = (text: string, n: number, x: string): string =>
  `plan "p" {\n  units mm\n  let T = ${text}\n  for i in 0..${n} { wall partition thickness 100 { (${x} + i * 400, 0) (${x} + i * 400, 1000) } }\n}\n`;
const long = `max(0, ${"0, ".repeat(800)}0)`;
const count = (text: string, part: string): number => text.split(part).length - 1;

suite("the text of a changed `let`", () => {
  for (const [name, x, part] of [
    ["the rows it moves", "T", "changed"],
    ["the rows that stay", "max(T, 9000)", "held"],
  ] as const)
    it(`is written once however many: ${name}`, () => {
      const r = impact(walls(long, 40, x), walls(`${long} + 500`, 40, x));
      expect(r.ok).toBe(true);
      expect(r[part]).toHaveLength(40);
      for (const row of r[part]) {
        const [step] = "why" in row ? row.why : row.because;
        expect(step).toEqual({ via: "param", name: "T", change: LET_TEXT_IN_LETS });
      }
      // Before and after, in `lets` and on the one line of the summary that names it.
      expect(r.lets).toEqual([{ name: "T", before: long, after: `${long} + 500` }]);
      expect(count(JSON.stringify(r), long)).toBe(4);
      const twice = impact(walls(long, 80, x), walls(`${long} + 500`, 80, x));
      expect(size(twice) - size(r)).toBeLessThan(40 * 600);
    });

  it("stays in the steps up to the limit, and leaves them one character past it", () => {
    const step = (after: string) => impact(walls("0", 1, "T"), walls(after, 1, "T")).changed[0]!.why[0]!.change;
    const at = (n: number): string => `500${" ".repeat(n - 7)} + 0`;
    const room = MAX_LET_TEXT - "0 → ".length;
    expect(step(at(room))).toBe(`0 → ${at(room)}`);
    expect(step(at(room + 1))).toBe(LET_TEXT_IN_LETS);
    expect(step("500")).toBe("0 → 500");
  });
});

/** Walls that each read the same `k` names; they stand still while the names are small. */
const reading = (d: number, k: number, n: number, wide = 0): string =>
  `plan "p" {\n  units mm\n${seq(k, (i) => `  let v${i} = ${(i % 2) + d}\n`)}  for i in 0..${n} { wall partition thickness 100 { (max(9000, ${Array.from({ length: k }, (_, i) => `v${i}`).join(", ")}) + i * 400, 0) (i * 400, 1000) } }\n  let W = ${3000 + wide}\n  room id=late at (0,5000) size W x 3000\n}\n`;

suite("the steps of a report are bounded together", () => {
  it("a row whose steps do not fit says so, is still named, and a later short one is whole", {
    timeout: 30_000,
  }, () => {
    const r = impact(reading(0, 300, 1000), reading(1, 300, 1000));
    expect(r.held).toHaveLength(1000);
    const full = r.held.filter((h) => !h.because_omitted);
    const left = r.held.filter((h) => h.because_omitted);
    expect(full.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    for (const h of full) expect(h.because).toHaveLength(300);
    for (const h of left) expect(h).toMatchObject({ because: [], because_omitted: "budget", kind: "wall" });
    const steps = r.held.reduce((n, h) => n + size(h.because), 0);
    expect(steps).toBeLessThan(MAX_EVAL_STEPS);
    expect(size(r)).toBeLessThan(1.5 * MAX_EVAL_STEPS);
    const line = "stayed; what it depends on changed (not listed: step budget exhausted)";
    expect(r.summary.filter((l) => l.includes(line))).toHaveLength(left.length);
  });

  it("the `why` rows share it, and a row without its chain is not said to be edited itself", {
    timeout: 30_000,
  }, () => {
    const id = "r".repeat(6000);
    const src = (w: number): string =>
      `plan "p" {\n  units mm\n  room id=${id} at (0,0) size ${w}x3000\n  for i in 0..600 { wall partition thickness 100 { (${id}.right + i * 400, 5000) (${id}.right + i * 400, 6000) } }\n}\n`;
    const r = impact(src(4000), src(4500));
    const rows = r.changed.filter((c) => c.kind === "wall");
    const left = rows.filter((c) => c.why_omitted);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(rows.length);
    for (const c of rows) expect(c.root).toBe("edited");
    for (const c of left) {
      expect(c).toMatchObject({ why: [], truncated: true, why_omitted: "budget" });
      expect(c.omitted).toBeUndefined();
    }
    expect(r.summary.filter((l) => l === "    why: not listed (step budget exhausted)")).toHaveLength(left.length);
    expect(size(r)).toBeLessThan(1.5 * MAX_EVAL_STEPS);
  });

  it("the storeys share one budget", { timeout: 30_000 }, () => {
    const storey = (d: number): string => reading(d, 300, 700).split("\n").slice(2, -2).join("\n");
    const lets = (d: number): string => seq(300, (i) => `  let v${i} = ${(i % 2) + d}\n`);
    const body = (d: number): string =>
      storey(d)
        .split("\n")
        .filter((l) => !/^ {2}let v/.test(l))
        .join("\n");
    const two = (d: number): string =>
      `plan "p" {\n  units mm\n${lets(d)}  level 1 {\n${body(d)}\n  }\n  level 2 {\n${body(d)}\n  }\n}\n`;
    const r = impact(two(0), two(1));
    expect(r.ok).toBe(true);
    const rows = [r, ...(r.other_storeys ?? [])].flatMap((s) => s.held);
    expect(rows.some((h) => h.because_omitted)).toBe(true);
    expect(rows.reduce((n, h) => n + size(h.because), 0)).toBeLessThan(MAX_EVAL_STEPS);
  });

  it("an ordinary report has neither field", () => {
    const r = JSON.stringify(impact(reading(0, 5, 20), reading(1, 5, 20, 500)));
    expect(r).not.toContain("_omitted");
    expect(r).not.toContain(LET_TEXT_IN_LETS);
  });
});

suite("what the rows of `depends` repeat besides their lists", () => {
  it("the host wall's name is paid for: a window may lose it, a roof never does", { timeout: 30_000 }, () => {
    const wall = "w".repeat(9000);
    const src = `plan "p" {\n  units mm\n  wall exterior id=${wall} thickness 200 { (0,0) (400000,0) (400000,9000) (0,9000) close }\n  for i in 0..900 { window on ${wall} at 400 + i * 400 width 300 }\n  roof overhang 500 wall ${wall}\n}\n`;
    const d = noErrors(src);
    const windows = d.elements.filter((e) => e.kind === "window");
    expect(windows).toHaveLength(900);
    expect(windows.some((w) => w.hostWallId === wall && !w.omitted)).toBe(true);
    const bare = windows.filter((w) => w.hostWallId === undefined);
    expect(bare.length).toBeGreaterThan(0);
    for (const w of bare) expect(w).toMatchObject({ on: [], omitted: "budget" });
    expect(d.elements.find((e) => e.kind === "roof")!.hostWallId).toBe(wall);
    // `on` names the wall as well, and is paid for too.
    expect(size(d)).toBeLessThan(1.2 * MAX_EVAL_STEPS);
  });

  it("a keep's targets and the statements it quotes are paid for", { timeout: 30_000 }, () => {
    const id = (i: number): string => `${"r".repeat(400)}${i}`;
    const src = `plan "p" {\n  units mm\n${seq(40, (i) => `  room id=${id(i)} at (${i * 1000},0) size 1000x3000\n`)}  for i in 0..400 { keep align ${Array.from({ length: 40 }, (_, i) => `${id(i)}.top`).join(" ")} }\n}\n`;
    const keeps = noErrors(src).keeps!;
    const full = keeps.filter((k) => !k.omitted);
    const left = keeps.filter((k) => k.omitted);
    expect(full.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    for (const k of full) expect(k.targets).toHaveLength(40);
    for (const k of left) {
      expect(k).toMatchObject({ omitted: "budget", targets: [], equations: 39 });
      for (const f of ["implied", "redundant", "conflicts"]) expect(k).not.toHaveProperty(f);
    }
    // The keep's own text identifies its row, as `describe().keeps` prints it.
    const beside = keeps.map(({ keep: _keep, ...rest }) => rest);
    expect(size(beside)).toBeLessThan(1.2 * MAX_EVAL_STEPS);
  });
});

suite("what was not read is said", () => {
  it("a second dependency the budget left out, beside one that was read", { timeout: 30_000 }, () => {
    // The sofa reads both `p.a`, which a `place` edited to a literal moved (nothing recorded says why), and
    // `z`, whose hundred long names no longer fit. Its chain takes the first; `z` could have led further.
    const names = Array.from({ length: 100 }, (_, i) => `n${i}_${"x".repeat(1000)}`);
    const src = (reads: string, place: number, w: number): string => `plan "p" {
  units mm
  let W = ${w}
${names.map((n) => `  let ${n} = 0\n`).join("")}  component c() { room id=a at (0,0) size 2000x3000 }
  for i in 0..60 { column at (max(${names.join(", ")}) - 5000 - i * 1000, -5000) size 300x300 }
  place c() as p at (${place},0)
  room id=z at (9000,0) size max(W, ${reads}) x 3000
  furniture sofa id=s at (p.a.left + 100, z.right - 8000) size 800x800
}
`;
    const all = names.join(", ");
    const r = impact(src(all, 0, 3000), src(all, 500, 3500));
    expect(r.ok).toBe(true);
    expect(r.unknown!.map((u) => u.id)).toContain("z");
    const sofa = r.changed.find((c) => c.id === "s")!;
    expect(sofa.why.map((w) => w.name)).toEqual(["p.a"]);
    expect(sofa).toMatchObject({ root: "unexplained", unread: "budget" });
    expect(r.changed.find((c) => c.id === "p.a")!.unread).toBeUndefined();
    expect(r.summary.join("\n")).toContain(
      "on p.a (moved 500 mm right); no recorded dependency reaches a change, but some of what it could follow was not listed (step budget exhausted)",
    );
  });

  it("a keep on an element nothing read is not called locked", () => {
    const column = (reads: boolean): ElementDef =>
      registerElement({
        kind: "column",
        keyword: "column",
        parse(ctx: ParseCtx) {
          const kw = ctx.eatKeyword("column");
          return { kind: "column", id: "c", at: ctx.parsePoint(), line: kw.line } as never;
        },
        idPrefix: () => "column",
        resolve: (node: { at: never; span: never }, ctx: ResolveCtx) =>
          ({
            kind: "column",
            id: ctx.id,
            at: ctx.snapPt(ctx.evalPt(node.at)),
            size: { w: 300, h: 300 },
            span: node.span,
          }) as never,
        bounds: () => [],
        render: () => [],
        ...(reads ? { reads: (n: { at: { x: never; y: never } }) => ({ exprs: [n.at.x, n.at.y] }) } : {}),
      } as never);
    const src =
      'plan "p" {\n  units mm\n  axes { x at 1000 y at 1000 }\n  let X = 850\n  column (X, 850)\n  keep on axis 1 c\n}\n';
    const keep = (reads: boolean, text = src) => {
      const s = describe(text, { plugins: [column(reads)], facts: ["depends"] });
      expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      return s.depends!.keeps![0]!;
    };
    expect(keep(false)).toMatchObject({ constrains: [], constrains_unknown: true });
    expect(keep(false)).not.toHaveProperty("locked");
    expect(keep(true)).toMatchObject({ constrains: ["X"] });
    expect(keep(true, src.replace("(X,", "(850,"))).toMatchObject({ constrains: [], locked: true });
    expect(keep(true)).not.toHaveProperty("constrains_unknown");
  });

  it("the text form of `describe --facts depends` counts the rows of every storey", { timeout: 30_000 }, async () => {
    // Level 1 fits; level 2's rows do not.
    const cut = (n: number): string =>
      `    walls from rooms exterior 200 partition 100\n    room id=a at (0,0) size ${n * 400 + 400}x4000\n${seq(n, (i) => `    wall exterior thickness 200 { (${i * 400 + 200},0) (${i * 400 + 300},0) }\n`)}`;
    const src = `plan "two" {\n  units mm\n  level 1 {\n${cut(480)}  }\n  level 2 {\n${cut(480)}  }\n}\n`;
    const { levels } = describe(src, { facts: ["depends"] });
    const left = levels!.map((l) => l.depends!.derived_walls.filter((w) => w.omitted).length);
    expect(left[0]).toBe(0);
    expect(left[1]).toBeGreaterThan(0);
    const r = await runArch(["describe", "-", "--facts", "depends"], { input: src });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`; ${left[1]} row(s) without their lists`);
  });
});
