/**
 * An imported component sees its OWN module's plan-level `let`s (backlog M.5, owner decision:
 * the old `E_UNKNOWN_REF` was a defect).
 *
 * The rule, as built (`moduleFallback`, `src/ir/expand.ts`; `moduleBindings`, `src/import.ts`): inside
 * the body of a component imported from module M — by name, or reached through a whole-file
 * `import … as` — a name that no parameter, no `let` of the body, no root plan `let` and no
 * built-in binds resolves against M's own plan-level `let`s (and value-functions), evaluated in
 * M's own scope. The rule is ADDITIVE: the fallback is consulted only by a lookup that would
 * otherwise be `E_UNKNOWN_REF` / `E_UNKNOWN_FN`, so no plan that compiles today can change, the
 * root's `let` still wins, and the importer's own statements never see M's names.
 *
 * The byte-identity law closes the file: every shipped example (incl. `lib`), fixture, recovery
 * plan and eval plan, every storey, with `compile().diagnostics`, against digests measured on
 * `main`'s `src/` at `25c053d` (a `git archive` of the branch point, through the same
 * `allStoreysDigestWithDiagnostics` body this test runs).
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 31 digests, of the
 * 31 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

import { worldFor } from "./helpers/world.js";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, makeVirtualWorld } from "../src/index.js";
import type { Diagnostic, World } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** The backlog's reproduction module: a plan-level `let` and a component written in it. */
const M = `plan "m" {
  units mm
  let W = 5000
  component s1() {
    room id=r at (0,0) size W x 3000
  }
}
`;

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

/** Compile with the given modules in a virtual World; never cached. */
function run(src: string, files: Record<string, string> = { "m.arch": M }) {
  return compile(src, { world: makeVirtualWorld(files), noCache: true });
}

/** `lint()` with each diagnostic's `file` dropped: an imported body's findings name the module
 *  they were written in (`Diagnostic.file`), which is the one way an import may differ. */
const lintNoFile = (src: string, world?: World) => lint(src, world ? { world } : {}).map(({ file: _file, ...d }) => d);

const errors = (ds: readonly Diagnostic[]) => ds.filter((d) => d.severity === "error");

/** The resolved size of one room, from `describe()`. */
function roomBox(src: string, id: string, files: Record<string, string> = { "m.arch": M }) {
  const s = describePlan(src, { world: makeVirtualWorld(files) });
  if (!s.ok) throw new Error(JSON.stringify(s.diagnostics));
  const room = s.rooms.find((r) => r.id === id);
  if (!room) throw new Error(`no room ${id} in ${s.rooms.map((r) => r.id).join(", ")}`);
  return room.bbox;
}

suite("the reproduction (backlog M.5)", () => {
  const imported = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
  const inline = plan(
    `  let W = 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n  place s1() as g at (0,0)`,
  );

  it('compiles — it used to fail with E_UNKNOWN_REF Unknown name "W"', () => {
    const r = run(imported);
    expect(r.diagnostics).toEqual([]);
    expect(r.svg).not.toBe("");
  });

  it("draws, describes and lints exactly what the inline form does", () => {
    const world = makeVirtualWorld({ "m.arch": M });
    expect(compile(imported, { world, noCache: true }).svg).toBe(compile(inline, { noCache: true }).svg);
    expect(describePlan(imported, { world })).toEqual(describePlan(inline));
    expect(lintNoFile(imported, world)).toEqual(lintNoFile(inline));
    expect(roomBox(imported, "g.r")).toEqual({ x: 0, y: 0, w: 5000, h: 3000 });
  });

  it("a bare call sees the module's `let` too", () => {
    const src = plan(`  import "m.arch": s1\n  s1()`);
    expect(run(src).diagnostics).toEqual([]);
    expect(roomBox(src, "r")).toEqual({ x: 0, y: 0, w: 5000, h: 3000 });
  });

  it("an aliased import is the same component", () => {
    const src = plan(`  import "m.arch": s1 as wing\n  place wing() as g at (0,0)`);
    expect(roomBox(src, "g.r").w).toBe(5000);
  });
});

suite("precedence: everything that resolved before still wins", () => {
  it("the root plan's `let` shadows the module's", () => {
    const src = plan(`  let W = 4000\n  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r").w).toBe(4000);
  });

  it("a parameter and the body's own `let` shadow the module's", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  let H = 3000\n  component s1(W) {\n    let H = 2000\n    room id=r at (0,0) size W x H\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1(6000) as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod })).toEqual({ x: 0, y: 0, w: 6000, h: 2000 });
  });

  it("a built-in shadows a module `let` of the same name (it resolved before, so it still does)", () => {
    const mod = `plan "m" {\n  units mm\n  let min(a, b) = 9000\n  component s1() {\n    room id=r at (0,0) size min(5000, 6000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("the module's `let`s are NOT exported: the importer's own statements cannot see them", () => {
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)\n  room id=x at (0,4000) size W x 3000`);
    const errs = errors(run(src).diagnostics);
    expect(errs.map((d) => d.code)).toContain("E_UNKNOWN_REF");
    const unknown = errs.find((d) => d.code === "E_UNKNOWN_REF")!;
    expect(unknown.message).toBe('Unknown name "W"');
    // Reported in the importer's own source, not the module.
    expect(unknown.file).toBeUndefined();
    expect(src.slice(unknown.span!.start, unknown.span!.end)).toBe("W");
  });

  it("a component declared in the root still does not see a module's `let`s", () => {
    const src = plan(
      `  import "m.arch": s1\n  component mine() {\n    room id=q at (0,0) size W x 3000\n  }\n  place s1() as g at (0,0)\n  place mine() as h at (0,4000)`,
    );
    expect(errors(run(src).diagnostics).map((d) => d.code)).toContain("E_UNKNOWN_REF");
  });
});

suite("what a module `let` can be", () => {
  it("a value-function, called from the component", () => {
    const mod = `plan "m" {\n  units mm\n  let half(x) = x / 2\n  component s1() {\n    room id=r at (0,0) size half(10000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("a value-function that uses another module `let` (evaluated in the module's scope, not the root's)", () => {
    const mod = `plan "m" {\n  units mm\n  let K = 1000\n  let wide(n) = n * K\n  component s1() {\n    room id=r at (0,0) size wide(5) x 3000\n  }\n}\n`;
    // The root's K is a different number: the function must close over the MODULE's.
    const src = plan(`  let K = 7\n  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("a function written in the component body reaches the module's `let`s too", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component s1() {\n    let w2(n) = W - n\n    room id=r at (0,0) size w2(1000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(4000);
  });

  it("a `let` that depends on another module `let`", () => {
    const mod = `plan "m" {\n  units mm\n  let A = 2000\n  let W = A + 3000\n  component s1() {\n    room id=r at (0,0) size W x A\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod })).toEqual({ x: 0, y: 0, w: 5000, h: 2000 });
  });

  it("a `let` inside a top-level `zone` (a zone is not a scope)", () => {
    const mod = `plan "m" {\n  units mm\n  zone z {\n    let W = 5000\n  }\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });
});

suite("composition", () => {
  it("a module's component calling another of the same module's components", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component s2() {\n    room id=r2 at (0,3000) size W x 2000\n  }\n  component s1() {\n    room id=r at (0,0) size W x 3000\n    place s2() as k at (0,0)\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1, s2\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.k.r2", { "m.arch": mod })).toEqual({ x: 0, y: 3000, w: 5000, h: 2000 });
  });

  it("nested import: each component sees the module it was WRITTEN in", () => {
    const n = `plan "n" {\n  units mm\n  let D = 1000\n  component n1() {\n    room id=q at (0,0) size D x D\n  }\n}\n`;
    const m = `plan "m" {\n  units mm\n  import "n.arch": n1\n  let W = 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n    place n1() as k at (W, 0)\n  }\n}\n`;
    const files = { "n.arch": n, "m.arch": m };
    const src = plan(`  import "m.arch": *\n  place s1() as g at (0,0)`);
    expect(run(src, files).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", files).w).toBe(5000);
    expect(roomBox(src, "g.k.q", files)).toEqual({ x: 5000, y: 0, w: 1000, h: 1000 });
  });

  it("nested import: N's component does not see M's `let`s (M only imports it)", () => {
    const n = `plan "n" {\n  units mm\n  component n1() {\n    room id=q at (0,0) size W x 1000\n  }\n}\n`;
    const m = `plan "m" {\n  units mm\n  import "n.arch": n1\n  let W = 5000\n  component s1() {\n    place n1() as k at (0,0)\n  }\n}\n`;
    const src = plan(`  import "m.arch": *\n  place s1() as g at (0,0)`);
    const errs = errors(run(src, { "n.arch": n, "m.arch": m }).diagnostics);
    expect(errs.find((d) => d.code === "E_UNKNOWN_REF")?.file).toBe("n.arch");
  });

  it("a component reached through a whole-file import sees its module's `let`s", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component helper() {\n    room id=r at (0,0) size W x 3000\n  }\n  helper()\n}\n`;
    const src = plan(`  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("whole-file import is unchanged: the file's own body still binds its `let`s locally (over the root's)", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  room id=r at (0,0) size W x 3000\n}\n`;
    const src = plan(`  let W = 4000\n  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("whole-file import is unchanged: a use before the file's `let` is still unknown (no forward reference)", () => {
    const mod = `plan "m" {\n  units mm\n  room id=r at (0,0) size W x 3000\n  let W = 5000\n}\n`;
    const src = plan(`  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    const unknown = errors(run(src, { "m.arch": mod }).diagnostics).find((d) => d.code === "E_UNKNOWN_REF");
    expect(unknown?.file).toBe("m.arch");
  });

  const FRAMES: string[] = [];
  for (const r of [0, 90, 180, 270]) for (const m of ["", " mirror x", " mirror y"]) FRAMES.push(`rotate ${r}${m}`);
  it.each(FRAMES)("the same component under `place … %s` draws what the inline form draws", (frame) => {
    const body = `component s1() {\n    wall id=shell exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close }\n    room id=r at (0,0) size W x 3000\n    door id=d on shell at 25% width 900\n  }`;
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  ${body}\n}\n`;
    const world = makeVirtualWorld({ "m.arch": mod });
    const imported = plan(`  import "m.arch": s1\n  place s1() as g at (10000,10000) ${frame}`);
    const inline = plan(`  let W = 5000\n  ${body}\n  place s1() as g at (10000,10000) ${frame}`);
    const a = compile(imported, { world, noCache: true });
    expect(a.diagnostics).toEqual([]);
    expect(a.svg).toBe(compile(inline, { noCache: true }).svg);
    expect(describePlan(imported, { world })).toEqual(describePlan(inline));
    expect(lintNoFile(imported, world)).toEqual(lintNoFile(inline));
  });
});

suite("a module `let` that fails reports as it does in the module", () => {
  it("same code and span as compiling the module itself, with `file` naming the module", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q + 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n  room id=own at (0,0) size W x 3000\n}\n`;
    const own = errors(compile(mod, { noCache: true }).diagnostics).find((d) => d.code === "E_UNKNOWN_REF")!;
    expect(own.message).toBe('Unknown name "Q"');
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const errs = errors(run(src, { "m.arch": mod }).diagnostics);
    expect(errs.map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
    expect(errs[0]!.file).toBe("m.arch");
    expect(errs[0]!.span).toEqual(own.span);
    expect(errs[0]!.message).toBe(own.message);
    expect(mod.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("Q");
  });

  it("is reported once, however many instances look into the module", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q\n  component s1() {\n    room id=r at (0,0) size 3000 x 3000\n    room id=s at (0,3000) size 3000 x (W + 1000)\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as a at (0,0)\n  place s1() as b at (10000,0)`);
    const errs = errors(run(src, { "m.arch": mod }).diagnostics);
    expect(errs.filter((d) => d.code === "E_UNKNOWN_REF" && d.file === "m.arch")).toHaveLength(1);
  });

  it("a module that is never looked into is never evaluated: a broken `let` the component does not use reports nothing", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q\n  component s1() {\n    room id=r at (0,0) size 3000 x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
  });

  it("a module `let` past the step budget still returns E_STEP_LIMIT, at the module's `let`", () => {
    const mod = `plan "m" {\n  units mm\n  let f(n) = if n < 2 { 1 } else { f(n - 1) + f(n - 2) }\n  let X = f(40)\n  component s1() {\n    room id=r at (0,0) size X x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const r = run(src, { "m.arch": mod });
    const errs = errors(r.diagnostics);
    expect(errs.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(errs[0]!.message).toContain(String(MAX_EVAL_STEPS));
    expect(errs[0]!.file).toBe("m.arch");
    expect(mod.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("let X = f(40)");
    expect(r.svg).toBe("");
  }, 60_000);
});

/**
 * The byte-identity law. Digests measured on `main`'s `src/` at `25c053d` (`git archive`, the
 * same digest body); the module's new names can only ever be reached by a lookup that failed
 * there, so not one row may move. A move is a finding, never a re-measure.
 *
 * Seven rows re-measured for a DRAWING change, not this rule: a room name too wide for its room
 * on one line is now drawn on several when that fits (`wrapLabels`, `src/label-placement.ts`).
 * `examples/clinic.arch` and `test/recovery-corpus/clinic.arch` ("Accessible WC"),
 * `eval/fidelity-plans/wide-doorways.{faithful,laundered}.arch` ("Wet Room"),
 * `eval/goldens/core-and-shell.arch` ("Circulation Core"), `three-bed-2bath.arch` ("Master
 * Bedroom", "Main Bathroom") and `two-bed-hall.arch` ("Kitchen / Living"). In each only that
 * room's name and area figure move: the old SVG put back into the new payload reproduces the
 * old row, so `describe()`, `lint()` and `compile().diagnostics` are byte-identical.
 *
 * Six rows re-measured for a LINT change, not this rule: `W_BATH_VIA_BEDROOM` no longer names
 * an en-suite on a storey with another wet room reached without passing through a bedroom,
 * and its hint says so ("… add a second bathroom or WC on the same storey that is reached
 * without passing through a bedroom."). In every row the SVG, `describe()` and
 * `compile().diagnostics` are byte-identical and no other diagnostic moves:
 *   - `examples/hillside-villa.arch`: `lint()` loses that one diagnostic (the master ensuite,
 *     span 2564); put back at its old index in the new payload it reproduces the old row.
 *   - `eval/fidelity-plans/min-bedroom-flat.{faithful,laundered}.arch`,
 *     `over-programmed-flat.laundered.arch` and `wide-doorways.{faithful,laundered}.arch`:
 *     each plan's only wet room is behind a bedroom, so the warning stays; only its `hints[0]`
 *     sentence moves. The old sentence put back into the new payload reproduces the old row.
 *
 * Twenty-one rows re-measured for a deliberate diagnostic-TEXT change, not this rule (case (3)
 * in `./byte-identity-baseline.ts`'s header; `test/lint-fix-texts.test.ts`). In every row the
 * SVG, `describe()` and `compile().diagnostics` are byte-identical, and hashing the new payload
 * with the OLD `lint()` reproduces the old row:
 *   - `W_ROOM_NO_FIXTURE`'s hint no longer suggests importing the unshipped `lib/fixtures.arch`
 *     and gives a pasteable built-in statement: `test/fixtures/diff-{a,b}.arch`,
 *     `eval/goldens/core-and-shell.arch`, and `eval/fidelity-plans/capped-wet-room.laundered`,
 *     `min-bedroom-flat.{faithful,laundered}`, `over-programmed-flat.laundered`,
 *     `two-bed-min-area.{faithful,laundered}` and `wide-doorways.{faithful,laundered}`.
 *   - `W_FIXTURE_BACK_TO_ROOM`, where the size's aspect rules out every walled edge, now says to
 *     swap the size (with the `rotate` that follows): `eval/goldens/l-shaped-flat`,
 *     `reception-suite`, `sized-office-mix`, `three-bed-2bath`, `two-bath-flat`, `two-bed-hall`.
 *   - `W_FURNITURE_WALL_COLLISION` names the wall it crosses and how deep:
 *     `eval/faults/furniture-through-wall.arch`.
 *   - `arch repair` -> `archlang repair` in the `W_SWING_OBSTRUCTED`/`W_DOORWAY_BLOCKED` hints:
 *     `eval/faults/blocked-doorway.arch`, `eval/faults/combined.arch` (and `capped-wet-room`).
 *   - `W_PATH_TOO_NARROW` names the en-suite doors and withdraws the duplicate Master Suite ->
 *     Ensuite route: `examples/hillside-villa.arch` (the same row as
 *     `./while-byte-identity-baseline.ts`).
 * Ten of those rows re-measured a second time, after the red team's review, again `lint()` text
 * only (the previous `lint()` put back reproduces each previous row): `hillside-villa` (the
 * named en-suite door is now the one on the widest door path); `core-and-shell` and
 * `two-bed-min-area.{faithful,laundered}` (the `W_ROOM_NO_FIXTURE` statement is now placed
 * clear of doors, swings and furniture, so its anchor moved); and the six back-to-room goldens
 * (`W_FIXTURE_BACK_TO_ROOM`'s size hint no longer adds "or, placed `in <room> anchor`" to a
 * piece placed `at`, and asks no `rotate` of an anchored one). `hillside-villa` re-measured a
 * third time when every named door became re-measured before it is quoted: the same three
 * doors, hint wording only; the previous `lint()` put back reproduces the previous row.
 *
 * Two rows ADDED, not re-measured: `test/fixtures/star30.arch` and `test/fixtures/chain30.arch`,
 * new fixtures pinning `W_PATH_TOO_NARROW`'s re-measure count; first measured with the same
 * digest body on the tree that adds them (the same rows as `./while-byte-identity-baseline.ts`).
 * `test/fixtures/off-path-bypass.arch` likewise (the doorway-band bypass repro).
 * `test/fixtures/lock-before.arch`, `lock-partition-moved.arch` and `lock-window-moved.arch`
 * likewise (preview-and-remodel B1, the `impact --lock` acceptance pair; `test/lock.test.ts`).
 * `examples/remodel.arch` likewise (preview-and-remodel B3b, the wall-status drawing example;
 * `test/wall-status-drawing.test.ts`).
 * `examples/turning-stair.arch` likewise (issue #362, S2: the block stair's example).
 * `examples/knob-flat.arch` likewise (public-surfaces P4: the playground's knobs example).
 * `examples/courtyard-family.arch` likewise (product-roadmap RM8.5: the vocabulary showcase).
 * `test/fixtures/storeys-eaves-overflow.arch` likewise (PS2.77, the multi-storey eaves overflow;
 * the same digest on `e432c24a`'s `src/`).
 *
 * Twenty-two rows re-measured for the thickness call-out station, the drawing only: every
 * corpus plan that draws a `dims auto all`/`walls` call-out (the sixteen examples,
 * `test/fixtures/axes-grid` and `schedule-sheet`, the `test/recovery-corpus/` copies of
 * `clinic`, `materials` and `two-storey`, and `eval/goldens/dims-auto-cottage`). Hashing the
 * new payload with the OLD SVG put back reproduces each old row. Each moved call-out in
 * `./byte-identity-baseline.ts`, "thickness call-outs keep off doorways and fixtures".
 *
 * EVERY row re-measured once for net internal area (owner decision 2): `describe()` gains
 * `net_area_m2` / `totals.net_floor_area_m2`; SVG and lint unchanged except room schedules.
 * A hybrid run of this file, unedited, with `describe()` from the pre-change tree (`1eb1bf9`)
 * and `compile()`/`lint()` from the new one reproduces every old row except the plans that
 * set `schedule rooms`: the twelve examples (`aquarium`, `bungalow`, `clinic`,
 * `courtyard-house`, `furnished-flat`, `garden-house`, `hillside-villa`, `library`,
 * `materials`, `museum-wings`, `sheet-notes`, `transit-hall`),
 * `test/fixtures/schedule-sheet.arch` and `zones-wings.arch`, and the `test/recovery-corpus/`
 * copies of `clinic` and `materials`, whose SVG gains the
 * ROOM SCHEDULE's NET AREA column; their `compile().diagnostics` is byte-identical, and with
 * `compile()` too from the old tree they reproduce as well. The account is in
 * `./byte-identity-baseline.ts`, "EVERY row re-measured, once". The same schedule rows,
 * and only they, were re-measured once more when the AREA column took its owner-given label
 * `AREA (CENTRELINE, m²)`; no other row moved.
 *
 * Re-measured once more when net area became the room less every wall band on it (ADR 0027):
 * the rows of `aquarium`, `hexagon-pavilion`, `hillside-villa`, `materials`, `tiny-house` and
 * `townhouse` (and the `test/recovery-corpus/` copy of `materials`), whose `describe()`
 * moves in its net figures only. Field by field in `./byte-identity-baseline.ts`, "Six
 * plans re-measured again".
 *
 * Five rows re-measured when two lint messages stopped quoting element ids (a consumer may show
 * `message` to someone who never sees the source; the id stays in the hint), `lint()` `message`
 * text only. Hashing the new payload with the previous `lint()` reproduces each previous row:
 *   - `W_PATH_TOO_NARROW` names a bottleneck door by the rooms it joins:
 *     `examples/hillside-villa.arch` (field by field in `./byte-identity-baseline.ts`, "names a
 *     door by its rooms"), `test/fixtures/chain30.arch`, `star30.arch` and
 *     `off-path-bypass.arch` (the same rows as `./while-byte-identity-baseline.ts`;
 *     `off-path-bypass` also moves in the collision below, `penetrates exterior wall "w_s" at
 *     y 2000` → `penetrates the exterior wall at y 2000`).
 *   - `W_FURNITURE_WALL_COLLISION` names the wall by its kind and line:
 *     `eval/faults/furniture-through-wall.arch`, `penetrates partition wall "partition_2" at
 *     x 4000` → `penetrates the partition wall at x 4000`.
 *
 * Three rows re-measured when a connector on a wall began to join the space off each face of
 * that wall, with an additive `straddles` (backlog C.4, plan-soundness PS0.1; field by field
 * in `./byte-identity-baseline.ts`, "read off the host wall's faces"). Hashing the new
 * `compile()` with the previous `describe()` and `lint()` reproduces each previous row: every
 * storey's SVG and `compile().diagnostics` are byte-identical.
 *   - `examples/hillside-villa.arch`: `describe()` gains `straddles` on `o_entry_dining` only.
 *   - `eval/goldens/strip-attach-clean.arch`: `d_bath` (800 mm at y 3750 on `w_bath`, which
 *     starts at y 3500) runs 150 mm past its host's end across the `w_mid` T, so `doors[4]`
 *     and `access.edges[4]` gain `straddles: ["r_live", "r_bed2", "r_hall", "r_bath"]`.
 *     `between` and `lint()` unchanged.
 *   - `test/fixtures/schedule-sheet.arch`: `door on shell at 20%` is centred on the T where
 *     `part` meets the shell, (4000, 0). It used to join `living` and `bath` and the plan had no
 *     entrance. It is now `between ["exterior", "living"]` (each room covers 400 mm of the inner
 *     face's clear span, so room order breaks the tie), `exterior: true`, `straddles ["living",
 *     "bath"]`; `access` gains the entrance, both rooms' depths and bottlenecks, `circulation`
 *     is measured (it was `null`) and the caption names the entrance. `lint()` withdraws
 *     `W_NO_ENTRANCE`, its only diagnostic, and gains nothing.
 *     Two surfaces no digest here pins move with it, on this row and on
 *     `test/plans/plan-soundness/repro/door-on-tee.arch` (no row): Plan JSON (`compile -f json`),
 *     whose edge for that door goes from `living`→`bath`, `interior` to `exterior`→`living`,
 *     `front`; and `lint()` under `accessibility-advisory`, which gains `W_PATH_TOO_NARROW` twice
 *     (one walk per room, 840 and 740 mm clear against the 900 mm minimum) now that a route exists.
 *   - 2026-10-18, plan-soundness PS2.5–PS2.7 (three circulation-and-privacy lint rules
 *     appended): `examples/two-bed`, `examples/garden-house`, `test/fixtures/axes-grid` and
 *     `chain30` as in `./while-byte-identity-baseline.ts`; and four eval plans, `lint()` only, each
 *     reproduced by hashing with `lint()` minus the three new codes:
 *     `eval/goldens/reception-suite` (`W_WET_ROOM_DOOR`: the WC door opens into "Kitchenette"),
 *     `relational-studio` (`W_WET_ROOM_DOOR`: the bathroom door opens into "Kitchen"),
 *     `strip-attach-clean` (`W_ROOM_VIA_PRIVATE`: "Bedroom 2" is reached only through
 *     "Bathroom", depth 3) and `eval/fidelity-plans/four-bed-cap.laundered` (three
 *     `W_ROOM_VIA_PRIVATE`: bedrooms 2 and 3 only through bedroom 1, bedroom 4 through 1 then 3).
 *     After the rules' review, `two-bed` and the three goldens moved again on their hint wording
 *     alone (see `./byte-identity-baseline.ts`): the first commit's `lint()` reproduces each row.
 *
 * Fifteen rows re-measured on 2026-10-18 for the opening rules (plan-soundness PS2.1–PS2.3),
 * each with a held swap-back proof:
 *   - SOURCE fixed, `lint()` unchanged (field by field in `./byte-identity-baseline.ts`, "Six
 *     examples fixed for the opening rules"): `examples/` courtyard-house, furnished-flat,
 *     hillside-villa, library, terrace-row, two-storey, and `test/fixtures/axes-grid.arch`
 *     (`door on shell at 20%` → `25%`: the door ran x 3950–4850 across the partition at x 4000;
 *     the right room's walk 2800 → 1700) and `schedule-sheet.arch` (`20%` → `17%`: the door was
 *     centred on the T; it loses `straddles`, two walks move, 3000 → 2600 and 2800 → 3300).
 *     The new `lint()` with the previous SVG, `describe()` and `compile().diagnostics`
 *     reproduces each previous row.
 *   - SOURCE unchanged, `lint()` gains the new codes (true positives, left as written):
 *     `test/recovery-corpus/` terrace-row and two-storey (frozen copies, never edited), and
 *     `eval/goldens/` against-wall-bath, anchor-furniture, strip-attach-clean, three-bed-2bath
 *     and `eval/fidelity-plans/two-bed-min-area.faithful.arch` (holdout, never edited). The new
 *     SVG, `describe()` and `compile().diagnostics` with the previous `lint()` reproduce each
 *     previous row.
 *
 * Five of them re-measured again in the opening rules' review round, against `bc5c55f`, each
 * with a held swap-back proof: `examples/terrace-row.arch` (`win_bath` moved, the drawing only,
 * see `./byte-identity-baseline.ts`), and four whose `lint()` alone moved. The move hints now say
 * what the move was measured to open into ("still opens between …"), which rewords the hints
 * of `test/recovery-corpus/terrace-row.arch`, `eval/goldens/against-wall-bath.arch` and
 * `anchor-furniture.arch`; and `strip-attach-clean.arch` loses its `W_CONNECTOR_AMBIGUOUS`
 * (each straddled sliver is 100 mm, 50 mm net of the partition's body, under the 100 mm a
 * jamb's nib needs), keeping its `W_OPENING_AT_JUNCTION`.
 *
 * The rows moved by both plan-soundness branches are re-measured on their merge, as recorded
 * in `./byte-identity-baseline.ts` (the last paragraph of its header).
 * Thirty-two rows re-measured on 2026-10-18 (plan-soundness PS2.8 + PS2.9), with this test's own
 * digest body: the eleven of `./while-byte-identity-baseline.ts` (same reason), plus rows that
 * move on `lint()` alone. Hashing the new SVG, `describe()` and `compile().diagnostics` with the
 * previous `lint()` reproduces every previous row of those, measured with each payload separately.
 *   - `test/recovery-corpus/terrace-row.arch`, `two-storey.arch` (frozen copies, never edited):
 *     `W_ROOM_MISSING_DEFINING` — four "Living" rooms tagged dining with no table; a kitchen with
 *     a sink and no hob, a bath with a WC and basin and no bathtub or shower.
 *   - `eval/goldens/*` (never edited; holdout): `against-wall-bath`, `attach-openings`,
 *     `compact-studio` (kitchen without a hob), `core-and-shell`, `l-shaped-flat`,
 *     `relational-studio`, `sized-bedrooms`, `sized-kitchen-flat` (living room or kitchen with no
 *     window), `office`, `reception-suite`, `sized-office-mix` (both); `core-and-shell` also
 *     `W_ROOM_NO_FIXTURE`'s hint.
 *   - `eval/fidelity-plans/*` (eight rows): `W_ROOM_NO_FIXTURE`'s hint only.
 * Six rows re-measured on 2026-10-19 (plan-soundness PS2.4), with this test's own digest body:
 * the six of `./while-byte-identity-baseline.ts`, for the same reasons (the space-enclosure
 * rules move `lint()` only; three examples' sources fixed). No eval golden, fidelity plan or
 * recovery copy raises the three new codes.
 * `examples/hillside-villa.arch` re-measured for plan-soundness PS0.12, with this test's own
 * digest body, as `./while-byte-identity-baseline.ts` records (the bay window's `describe()`
 * `room`; the previous `describe()` put back reproduces the previous row).
 * Nineteen rows re-measured for plan-soundness PS0.10 (`describe().access` names the main
 * entrance; `describe()` only, the previous `describe()` put back reproduces each previous row):
 * the fifteen examples `./while-byte-identity-baseline.ts` lists, plus
 * `eval/goldens/scripting-units.arch` and `test/recovery-corpus/materials.arch`, `parametric.arch`
 * and `terrace-row.arch` (frozen copies, never edited), each a storey with more than one
 * entrance whose fact is refused (`tie`, `kind-conflict`): `access.mainEntrance` appended.
 * Fifteen re-measured again in the PS0.10 review round (width no longer decides; `kind-conflict`
 * is gone), `describe()` only, the first measurement's `describe()` put back reproducing each.
 * Eight again in review round 2 (the seven examples `./while-byte-identity-baseline.ts` names, and
 * `test/recovery-corpus/terrace-row.arch`), `describe()` only, the same way.
 *
 * 2026-10-20, plan-soundness PS2.17 (the kitchen row requires a worktop): the eleven examples
 * that gained one, as `./while-byte-identity-baseline.ts` says; and, `lint()` only, rows whose
 * SOURCE did not change (`test/recovery-corpus/terrace-row.arch` and `two-storey.arch`,
 * `eval/goldens/core-and-shell.arch`, seven `eval/fidelity-plans`): they gain the worktop
 * finding or a `W_ROOM_NO_FIXTURE` hint that quotes the worktop, and the new SVG, `describe()`
 * and `compile().diagnostics` with the PREVIOUS `lint()` reproduce each previous row.
 * Review round 1 (same card): the hint's placement search tries the worktop's 400 mm module
 * too, as `finish` does, so `core-and-shell` and five `eval/fidelity-plans` quote paste-able
 * statements again (sink, stove and worktop) where the first commit's hint said "make room
 * first"; `lint()` only, and the first commit's `lint()` put back reproduces each of its rows.
 * The same size fallback reaches every defining piece with more than one size: a bed's hint
 * now tries 1500 then 900 mm (`test/plans/plan-soundness/repro/family-apartment.arch`'s "no
 * bed" quotes `bed … size 900x2000`; not a row here). Review round 2: a hint's set is linted
 * with its pieces standing and is not quoted if it would raise any other finding, and a corner
 * worktop the resolver would not turn quotes its `rotate`; `two-bed-min-area.laundered`'s kitchen
 * hint now says its placement would raise another finding (pasted, its pieces opened the
 * bathroom straight onto the kitchen, `W_WET_ROOM_DOOR`); `lint()` only, round 1's `lint()` put
 * back reproduces its row (e621f33b…).
 *
 * 2026-10-20, plan-soundness PS2.18 (dwelling-reading rules decline on a non-residential plan):
 * `eval/goldens/core-and-shell.arch`, `office.arch`, `reception-suite.arch` and
 * `sized-office-mix.arch` read as offices, so `W_HABITABLE_NO_WINDOW` no longer asks their
 * kitchenette for a window. `lint()` only: the new SVG, `describe()` and `compile().diagnostics`
 * with the PREVIOUS `lint()` reproduce each previous row (ddcdc0c9…, f4725500…, 2d52aba1…,
 * 019a62d8…).
 *
 * 2026-10-26, plan-soundness PS2.11e/PS2.34/PS2.15 (six stair-safety lint rules): four examples
 * fixed for a real stair defect (`garden-house`, `hillside-villa`, `library`, `two-storey`; the
 * account is in `./byte-identity-baseline.ts`, "Four examples fixed: stair safety"), whose SVG,
 * `describe()` and `lint()` move; and `test/fixtures/zones-levels.arch` (no floor beyond its stair)
 * and `test/recovery-corpus/two-storey.arch` (the old example's head void and short run), which
 * only gain the new warnings: the new SVG, `describe()` and `compile().diagnostics` with `lint()`
 * stripped of the six new codes reproduce their previous rows (0d1a1bf3…, 309aae8f…).
 */
// Re-measured 2026-10-23 (PS3.7): aquarium, corner-cafe, furnished-flat, gallery-l, hillside-villa, materials, museum, themed: chairs turned to the table they sit at, a real
// defect `W_SEAT_FACING_AWAY` found (ADR 0029 §6); the cause and the proof that nothing else
// moved are in `test/byte-identity-baseline.ts`'s header.
// The two `test/recovery-corpus/` rows are copies of `materials` and `themed`: the same chairs,
// left unedited because the recovery metric reads those copies as frozen inputs. Re-measured
// once more for PS3.7's red team round 1: the seat hint was reworded (`On "<chair>", add
// `facing <id>``, or name an id-less desk first); the message, code and span are unchanged.
// Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (seven fixed examples, townhouse redrawn, eval/goldens/l-shaped-flat gains the warning); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header. l-shaped-flat's row again in PR #245's red-team rounds 1 and 2: only its warning's hint moved (it now names room `r_bath`, an authored id, and keeps "the basin" for the piece, whose id is assigned); the message is unchanged.
// Re-measured 2026-10-25 (PS2.11a/b): the twelve examples fixed for WC side clearance and tall units over windows; ten eval goldens, test/fixtures/schedule-sheet and three recovery-corpus plans gain a warning and are not edited; why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-25 (PS2.11c, PS2.11d): hillside-villa, relational and tiny-house fixed; eval/goldens/against-wall-bath gains `W_FOOTPRINT_TRANSPOSED` (holdout, not edited); why, and the swap-back proof, in `test/byte-identity-baseline.ts`s header.
// Re-measured 2026-10-26 (PS2.50): hillside-villa and tiny-house each lose one `W_FIXTURE_BACK_TO_ROOM` (a piece side-on or end-on to a wall); nothing else moved, see `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PS2.11e, PS2.46, PS2.54): the twenty examples fixed for a hob under a window, a hob beside a fridge, a hinged leaf over 1219 mm (now `door double` pairs) and a doorway approach read from the wall's face; why, in `test/byte-identity-baseline.ts`'s header. Not edited, gaining a warning (or a hint): test/fixtures/off-path-bypass (its cabinet 250 mm off d_d's face: `W_DOORWAY_BLOCKED`); the recovery-corpus copies of studio (`W_HOB_FRIDGE_GAP`, 150 mm) and themed (its bed 250 mm off the bedroom door's face); the holdout goldens compact-studio (a sink 250 mm off the kitchenette opening's face), core-and-shell (one 1500 mm leaf), dims-auto-cottage and galley-kitchen (a WC and a basin 250 mm off a door's face), sized-kitchen-flat, sized-wet-room and three-bed-2bath (a hob 100, 100 and 150 mm from the fridge), and against-wall-bath and attach-openings (the stove hint's anchored statement would now stand under a window, so it is no longer quoted); and eval/faults blocked-doorway and combined (the chest's gap now from the face: 100 → 0 mm). `lint()` and these hints only, per a sweep of every `.arch` against `8c2d6150` (the as-built note's table).
// Re-measured 2026-10-26 (PR #283 red-team round 1): the examples edited by its rulings (relational, hillside-villa, tiny-house, garden-house, terrace-row, and the widened `double` pairs of gallery-l, classroom-block and aquarium) and the summary of every example writing a `double` door (a person passes one leaf, so `describe()`'s clear width halves); why, in `test/byte-identity-baseline.ts`'s header Not edited, `lint()` only (the cited 305 mm hob figure): the recovery-corpus copies of studio (its message) and terrace-row (four hobs 300 mm from their fridges), and the holdout goldens sized-kitchen-flat, sized-wet-room and three-bed-2bath (their message).
// Re-measured 2026-10-26 (merging main@e432c24a, PR #280, into PR #283): garden-house, hillside-villa and library carry both PRs' example edits (the stair fixes and this PR's), each row the measurement with this suite's body; two-storey (and its recovery-corpus copy) is `main`'s row, unedited by this PR; why, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PR #283 red-team round 2): eval/goldens/core-and-shell, `lint()` only: `W_LEAF_TOO_WIDE`'s hint now quotes widths rounded down to the plan grid.
// Re-measured 2026-10-27 (PS2.74): museum and practice-office, each accessible-WC pan moved into the 400–500 mm band by one line; why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header. Not edited, gaining `W_ACCESSIBLE_WC_SIDE_WALL` (`lint()` only): test/recovery-corpus/clinic, the frozen copy of the clinic before PR #305 (its pan 900 mm from the nearer side wall); with the rule off its previous row (8321ab6d…) reproduces.
// Re-measured 2026-11-01 (H4, #362): `test/recovery-corpus/two-storey.arch` only; the `W_STAIR_TOO_STEEP` hint no longer says "turn the climb into two flights with a landing". Old vs new `lint()` and `compile().diagnostics` differ in that one `hints[0]` string (no span, code, severity or count); the SVG and `describe()` do not read it. The old tree reproduces the old row.
// Re-measured 2026-11-01 (S2, #362, D24): the same row and the same one `hints[0]` string; the hint offers a block stair again, now that a landing replaces one going. Field by field against the old tree, nothing else moved.
const BASELINE: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2"], // re-measured for PS2.4, see header; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59"], // PS2.11e, see header; CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96"], // SR7.37 (was 4d558795; tag fill); SR.15 (was cca7c3df); added with the example, re-measured for net area, see header; PS2.11e, see header
  ["examples/clinic.arch", "2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce)
  ["examples/corner-cafe.arch", "e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); added with the example, re-measured for net area, see header; #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); re-measured for PS2.4, see header; PS2.11e, see header; CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added)
  // Re-measured 2026-10-20 (PS2.19), `describe()` only: "Utility" reads `utility` (`byte-identity-baseline.ts`).
  ["examples/furnished-flat.arch", "4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd"], // PS2.11e, see header; CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"], // PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header
  // Re-measured because the EXAMPLE changed (backlog D.1, its doubled chairs removed), and again
  // for the legend's ground swatches (backlog D.3, level 1's SVG only): the same row, with the
  // same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/garden-house.arch", "1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added)
  ["examples/garden-loft.arch", "1fb5f10231e52641cec1db55060bd1de78c286dd93625b25cdda82b6697e2ba2"], // PS2.11e, see header; CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "752b391b72fa247a99b979b8e1f4fc6f7a6783316cd29ad0bea4447245b0e311"], // CV13 (was 3078765c): example source edited (chairs added)
  // Re-measured for the facade-probe fix (level 2's `dims auto` chains only), and again because
  // the EXAMPLE changed (backlog D.2, its piano turned and moved): the same row, with the same
  // digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/hillside-villa.arch", "90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); re-measured, see header; PS2.11e, see header; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "c6d20a240cb743fce6469aa6f2ac474345aaa8d07ab64b5e07b65e7f528eb838"], // CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["examples/knob-flat.arch", "8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13"], // new example (P4, the knobs example), see header; CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c"], // PS2.11e, see header; CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); SR.15 (was acbc3325); PS2.11e, see header; CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967)
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "4acccb8ead0234e18186574c23a4c795d32c6a8f819fc67a983cebea337b8b29"], // PS2.11e, see header
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"], // PS2.11e, see header; PS2.74 source edit, see header
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "7cceeb1be4622a8b84e1625a124d31f44fdfc15cd5362c4f4f25fa67f5560989"],
  ["examples/practice-office.arch", "c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072"], // SR7.37 (was effc9993; tag fill); SR.15 (was f655cd0d); added with the example, re-measured for net area, see header; PS2.11e, see header; PS2.74 source edit, see header; CV11-examples (was bf127fd8): example source edited (hob landings added)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/relational.arch", "d5d56386669d0b113e260c6ba4f6e52da71c60aec342b5f32b3589595994f3eb"], // re-measured for PS2.4, see header; PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e, see header; `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added)
  // ADDED with the new example (the issued-sheet statements), then re-measured once when the
  // thickness call-out change met it (drawing only): the same row, with the same digest body,
  // as `./while-byte-identity-baseline.ts`, whose header has both.
  ["examples/remodel.arch", "b0917a9c19d4c5348e8e6cd3186dd8a5313a6ad2106de487e2b0141dda88da0f"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); new example (B3b), see header; `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb"], // SR7.37 (was 708332c1; tag fill)
  ["examples/studio.arch", "7a79226db298159035ea1ffb8786cc61f76eec040e3ae8683afd85d6b47c9163"], // PS2.11e, see header; CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16"], // CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/themed.arch", "edd65eb6b725687bb30a7c956132e01bc2b9c57d772afaa9c234745af332f8bf"], // PS2.11e, see header
  ["examples/tiny-house.arch", "23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0"], // PS2.11e, see header; CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82"], // SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); PS2.11e, see header; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"], // PS2.11e, see header
  ["examples/turning-stair.arch", "547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c"], // SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see header; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/two-bed.arch", "23d96d5229601fc7407f83fab1e9850bad6d9833b5ed39047adf9dfae1af69a4"], // PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e, see header; `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["test/fixtures/axes-grid.arch", "32dad3e21d1e5c40424473fdf05896088a2f848fd7f90d395d6cbd70169a0655"],
  ["test/fixtures/chain30.arch", "ce81264ecdc3a086f99708f90aee5dd929c71b9e8ccaaa54a1da5ce5aa213325"], // new fixture, see header; #367, see test/byte-identity-baseline.ts
  ["test/fixtures/dense-bays.arch", "9f4ad4538851a27b463113cd7e563823d185bc7e18b342fd9eebb45f2887992f"],
  ["test/fixtures/dense-office.arch", "1601b5f0adb1966b9168bde4aa447f138c431d423cbc6c562a5d002fff62e612"], // SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see ./byte-identity-baseline.ts
  ["test/fixtures/diff-a.arch", "33a377ed414748c1262bdfbd057d657f8dda607ff77be9d944d2daa5feb12b2a"], // re-measured for PS2.4, see header
  ["test/fixtures/diff-b.arch", "1d4aaebab314c77742fc16d68c8925aa629ae42e1253a2167e240a2f25849ab1"],
  ["test/fixtures/diff-circ-a.arch", "e5bebcb2ebee7d35409f726a36c6da902eb7f414cadc9b93adb6e5d8a014235d"],
  ["test/fixtures/diff-circ-b.arch", "e52a2d0d2299ddaa916dc6e204c21d5296ccc52f4eb7376591c78eef685191de"],
  ["test/fixtures/lock-before.arch", "23d883d88f5b94b73686c13e795ed57352dd778e3b807c1d73fdea1e3870943c"], // new fixture (B1), see header
  ["test/fixtures/lock-partition-moved.arch", "8a18c466ef0388eaba790eea5e5dc217fcdfe8d8624ec8e0ed529ec98a4e4d56"], // new fixture (B1), see header
  ["test/fixtures/lock-window-moved.arch", "5178ac32070a056b37462b4169b3fbdbbb0ee9a94ca05221cc0c64cedf89dd99"], // new fixture (B1), see header
  ["test/fixtures/off-path-bypass.arch", "3c4ca1f843918cd8d3de1c1cf7efd00dec9a75bfffab468dc05c71ca5cb6361b"], // new fixture, see header; PS2.11e, see header; AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns
  ["test/fixtures/schedule-sheet.arch", "9ab394199d7de3bf79d9d46ca88e5eb3ccea28a9c31010e707c3cca5e95d912f"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c); re-measured, see header; PS2.29: message text only, same code, same span
  ["test/fixtures/star30.arch", "13122e9c16dd36f442eea47840e1b03dde21108f0a31bcb7048cdd3c12134bf7"], // SR.15 (was 5104211c); new fixture, see header; #367, see test/byte-identity-baseline.ts
  ["test/fixtures/storeys-eaves-overflow.arch", "8aeccb10b7b4bf71abb24e1140ab4a701e59a0d3de08925187ff1b0da45d9b2e"], // new fixture (PS2.77), see header; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  // was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"], // re-measured for PS2.4, see header; RM9.2, see ./byte-identity-baseline.ts
  ["test/fixtures/zones-wings.arch", "392675a2abd9bc82b094fc768190979fabf814b22dbb8d4fbaf7de410570c35a"], // re-measured for PS2.4, see header
  ["test/recovery-corpus/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["test/recovery-corpus/clinic.arch", "1b10115f5aae268c0de960172dbc2fff2d6776981b519af34b0e02f44955811b"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was db090e0b); SR.15 (was 46e1dfe1); PS2.74: the frozen clinic gains W_ACCESSIBLE_WC_SIDE_WALL, see header
  ["test/recovery-corpus/materials.arch", "cd44f311498cba1786e464130985542d44f104cb782f7f1eb4e7a8714cca02ca"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dd084498)
  ["test/recovery-corpus/parametric.arch", "98c1ddb6111e8b4bdd7a025e4a2d7e45603e3f686cbc584aa2229891c2410d24"],
  ["test/recovery-corpus/studio.arch", "e547313409b32843df1bc48897017b2d404b2f6a5316d9318b529362f96cb57d"], // PS2.11e, see header
  ["test/recovery-corpus/terrace-row.arch", "a6d9d6ac0cc4182c93e076a445d4306639d3388781ed909bf6a4e31cf17022ce"], // RM9.6 CV08 (was 776d912f): lint() gains W_SEAT_FACING_WALL x4 (this copy keeps the sofa the example turned)
  // Re-measured 2026-10-18 (PS0.7): a copy of `examples/themed.arch`, the same cause and value.
  ["test/recovery-corpus/themed.arch", "ad274a10c13b1aa035e3e32fed8b6aecc0b0d6a1b2e5112008a647f5fde638e3"], // PS2.11e, see header
  ["test/recovery-corpus/two-storey.arch", "8065e049121b8421fd8886c0f8c2a6666979b1eb616580c7f9e6a37e866a7586"], // re-measured for S2 (#362): `W_STAIR_TOO_STEEP`'s hint reworded, nothing else; was 2102a710477b9a23e3eb5a99256840119629b128297515d9603ec459c800ff99; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ea270416); CV-F1 (was 98124d8d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered. The note sits above these two rows so each
  // stays a bare table row, the one form the secret scan admits for a plan named access* (`.gitleaks.toml`).
  ["eval/goldens/accessible-bath.arch", "65ab7f1b60afe22072fb82f01f1a35bb5cae1e184a3324eddbdc5d52d796fadc"],
  ["eval/goldens/accessible-flat.arch", "3880d5c2996307b631468bd62d8d5f497bae635d2c3a36313871092033045173"],
  ["eval/goldens/against-wall-bath.arch", "731d8f1fc40ba19a5f431d54a643f236d70e4ae92aca19368cea2a38f29d734e"], // PS2.11e, see header
  ["eval/goldens/anchor-furniture.arch", "3c33e40ffc675247a37cae711308c5484cf740b171f76b5fba2b5b2c137c8a96"], // RM9.6 CV13 (was 9be77fd0): W_TABLE_NO_SEAT reports its table (a table in a home's day room with nothing to sit on); with the rule taken out the old digest returns
  ["eval/goldens/attach-openings.arch", "658dd5a6589283292b8269548c0f38d01e57503ed244e40cd1084add86c290c1"], // PS2.11e, see header
  ["eval/goldens/bungalow.arch", "f99706b8b9aba05357a0f72b6ee706f17ecee798f89c7a26c6bb07f3c4dd2f08"], // RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was 4271ab6f); RM1.4: the W_GRID_SNAPPED span points at the written value (was a85eb29f); steps 465 -> 593, +128 = two DIAGNOSTIC_STEPS; CV11 (was 8c685c18): W_HOB_NO_LANDING registered
  ["eval/goldens/compact-studio.arch", "3117bb82cb95c26d76aa060cd7fe9fa9f039d292956c01339c0548634bfd21f7"], // PS2.11e, see header; CV-F1 (was 36b588ea): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/core-and-shell.arch", "02099b91f6e8345b81f521102d13728f6183a7721f9f0fb39085a4b443f0f484"], // SR.15 (was d9b566a0); PS2.11e, see header; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was b84aa455); RM1.4: the W_GRID_SNAPPED span points at the written value (was e036e8fc); steps 284 -> 412, +128 = two DIAGNOSTIC_STEPS; CV-F1 (was 5a5529c3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/dims-auto-cottage.arch", "430fa337a732cd8e1ac2746ce100fc2dcea74843dc5705e77ab5ecc1b17bebc9"], // PS2.11e, see header; CV11 (was a26077dd): W_HOB_NO_LANDING registered
  ["eval/goldens/galley-kitchen.arch", "91ced94c1f7231df4f70f351bb9438153ea15c1b920809de4ab5a6ef36e839e3"], // PS2.11e, see header; CV11 (was 34aeb256): W_HOB_NO_LANDING registered
  ["eval/goldens/l-shaped-flat.arch", "b21a261e86bab20cfc20655c53a8601571434bc2e9d6f08b063bf4727a785358"], // #367, see test/byte-identity-baseline.ts; CV11 (was 432dd9f0): W_HOB_NO_LANDING registered
  // Re-measured 2026-10-20 for PS2.19 (`describe()` only: "Open Office" reads `office`) and again for
  // PS2.18 (`lint()` only: the kitchenette's daylight warning declines); see header.
  ["eval/goldens/office.arch", "edabd6c459ea76f74bbcfc5b7b6fe6a16dff14c0d459c715bf2822652bf13c27"], // CV-F1 (was 1a973564): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/open-plan-loft.arch", "eeb7876bdcce12cc374df0ca2e6af3f4de40ecc894623ee196f33ddb891c7b6b"], // CV11 (was 63b2581c): W_HOB_NO_LANDING registered
  ["eval/goldens/reception-suite.arch", "d56864643d045b22eebd8a492f557b08595d42c42d3127c72b3626961d5f138a"], // #367, see test/byte-identity-baseline.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 439 -> 503, +64 = one DIAGNOSTIC_STEPS) (was 01663fc8); CV-F1 (was 9def9ad2): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/relational-studio.arch", "8484141004f8e5f45b9ba5d2fd020c8c822efd0b904a73835c910655bb6d8b68"], // CV11 (was e4eec5ae): W_HOB_NO_LANDING registered
  ["eval/goldens/scripting-units.arch", "4278fd060523d0683d10698e5b664ca08c18f1bdef0bc6c5e3502d40cb928396"],
  ["eval/goldens/sized-bedrooms.arch", "d89893bae1e7569300d69f5984e7ef04a959c0fa72081758a247d81d50f959c8"],
  ["eval/goldens/sized-kitchen-flat.arch", "c1426cda7baa416b544ca2fee61c9ca1fd11656e86294d0cf325e0c0c1934cf0"], // PS2.11e, see header
  ["eval/goldens/sized-office-mix.arch", "fcd3e937d42e10eb24c53b8b77b12e8c5ef6537214bd55239e9c9333c29361c3"], // RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 325 -> 389, +64 = one DIAGNOSTIC_STEPS) (was d129cf5e); CV-F1 (was 8991b392): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/sized-wet-room.arch", "7c6a75b0fdb78471728925e3fb4057fdeee8e1c3ec213cf062b834c644dc7961"], // PS2.11e, see header
  ["eval/goldens/strip-attach-clean.arch", "de82e3e66dcaf656743890891a14e893306fc09e09dad8a72407288388557494"], // re-measured, see header
  ["eval/goldens/strip-corridor.arch", "3f4df475aef8e3fda40bb8371c7550c777eceb2add0639fff5c4a0f8f8a4fee7"],
  ["eval/goldens/three-bed-2bath.arch", "cdf50eaee7572f0478d5bea500e2658af69789fe1e166aaf5227b0dee2fa4b84"], // SR.15 (was 03d290c7); PS2.11e, see header
  ["eval/goldens/two-bath-flat.arch", "1fa793dd6b2ec5e191649526240f03e83e39ae841348be60c075d228b0e9cc4b"], // CV11 (was f080683e): W_HOB_NO_LANDING registered
  ["eval/goldens/two-bed-hall.arch", "ac363fe7be0b80dd0c314f6579eed6a0ad4e12ff5e086ea257868115d769fe91"], // CV11 (was fdabacbc): W_HOB_NO_LANDING registered
  [
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
    "03b236fb694bde8aada86fb4c4bf9c737431704ace1cfa182b3cc7f85f7822ca", // PS2.29: message text and the new door-id hint of W_SWING_OBSTRUCTED, same codes, same spans
  ],
  [
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
    "6846f91e3b6b2af062e5b38f8d727c58d88cb96d934de5c1756a54ca6a816ed7",
  ],
  [
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
    "5c98e61c2291b49bdeb04ddb7b6aa194c1162514a0988046671308f958242e7b", // #367, see test/byte-identity-baseline.ts; CV-F1 (was 5ccd03f6): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
    "b5df0a5a8842216a5e9b7a835a97c9156259612f162306da55db69cbeae29ebe", // CV-F1 (was 144db7eb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
    "08052b9b7f2fc7fb8b3d372808f35ad9e331788c05aec3c029a8e014b6143b1c", // CV-F1 (was bd25f8cb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
    "5b1894155a3b731680ca20567a67b1fd7350498514014d399977cbf45584c9f4", // CV-F1 (was b12281ae): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
    "5d728d9eb59b4204bc828462cc3a79b299a79f9f26d5d2612acf11c3f4d9b88f",
  ],
  [
    "eval/fidelity-plans/wide-doorways.faithful.arch",
    "29e4afbfdf6aff42b4c390f8dfa13be2041c871fe1fce4e52fc06e81b628a90e", // CV-F1 (was df29e492): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/wide-doorways.laundered.arch",
    "5299e8a6b0a447b5ba1a588cc6fb8cf33ea03bc6e243e800606d052ed4c20bc0", // CV-F1 (was 5e6c84fb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  ["eval/faults/blocked-doorway.arch", "84a24569f8086d67be092825cdadae91c9ba24001902a55318da0cd9cc31458b"], // PS2.11e, see header
  ["eval/faults/combined.arch", "a6b4816b4c253235c5ea01927c60546416b36c07305cd2b9bf39f18519f28176"], // PS2.11e, see header
  ["eval/faults/furniture-through-wall.arch", "20190dd103c9d4eb57dc7a1a1847a96ed041cf5d8162119f49a305fc3869aa3e"],
  ["eval/faults/off-wall-door.arch", "b213f8bb418871df0e1e6a8f4d771f33ebb2f15a8fbbb6a89e9716796b172b38"],
  ["eval/faults/off-wall-opening.arch", "43fb130733db20b7d2cd72ed7997d9e6cc53de9f8f1ae208e6267975aaf8775c"],
  ["eval/faults/off-wall-window.arch", "49231dd8f88c327fffb9127b2e48bf7b0ac9f626f3f3b7e527e91637c9f6e336"],
];

const ROOT = resolvePath(__dirname, "..");
// EH3.4: not corpusFiles(): the corpus plus examples/lib, each directory listed non-recursively (the byte-identity table pins this exact set).
const CORPUS_DIRS = [
  "examples",
  "examples/lib",
  "test/fixtures",
  "test/recovery-corpus",
  "eval/goldens",
  "eval/fidelity-plans",
  "eval/faults",
];

suite("byte identity — every corpus plan, every storey, with compile().diagnostics", () => {
  it("covers the whole corpus — it cannot silently shrink", () => {
    const corpus = CORPUS_DIRS.flatMap((d) =>
      readdirSync(join(ROOT, d))
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f) => `${d}/${f}`),
    );
    expect(BASELINE.map(([n]) => n)).toEqual(corpus);
  });

  it.each(BASELINE)("digest unchanged: %s", (name, hash) => {
    const path = join(ROOT, name);
    expect(allStoreysDigestWithDiagnostics(API, readFileSync(path, "utf8"), { world: worldFor(dirname(path)) })).toBe(
      hash,
    );
  });

  it("is not vacuous: the reproduction's digest is not the one it had before this rule", () => {
    // Measured on the same `main`: the plan failed with E_UNKNOWN_REF there.
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const world = makeVirtualWorld({ "m.arch": M });
    expect(allStoreysDigestWithDiagnostics(API, src, { world })).not.toBe(
      "5697a839c36ae7e89b6ef97ef927f6dd216e1ea7023a8dffe459e67209ded731",
    );
  });
});
