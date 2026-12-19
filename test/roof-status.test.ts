/**
 * `status existing|demolish|new` on `roof` and `roof_window`: what becomes of a roof
 * and a roof window in a remodel, the vocabulary of a wall's status. The clause is the statement's
 * last, on its line; it is data (the IR, `describe().roof_windows[]`, `fmt`) and draws nothing. A
 * `status demolish` roof hosts only a `status demolish` roof window: any other window, found by
 * default, sits in the roof that stays; naming the demolished roof, it is `E_ROOF_WINDOW_HOST`. The byte-identity law is `roof-status-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  makeVirtualWorld,
  resolvePlan,
  type RRoof,
  type RRoofWindow,
} from "../src/index.js";

const plan = (body: string) => `plan "R" {\n  units mm\n  height 2600\n${body}\n}\n`;
const BOX =
  "  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n" +
  "  room id=attic at (100,100) size 7800x4800 uses bedroom\n";
const OLD = "  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 26";

function elementsOf(src: string) {
  const r = resolvePlan(src, { world: makeVirtualWorld({}) });
  return r.levels.length > 0 ? r.levels.flatMap((l) => l.ir.elements) : r.ir!.elements;
}
const roofs = (src: string) => elementsOf(src).filter((e): e is RRoof => e.kind === "roof");
const windows = (src: string) => elementsOf(src).filter((e): e is RRoofWindow => e.kind === "roof_window");
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");

suite("roof `status`", () => {
  it("rides on both spellings, after the planes or alone; absent unless written", () => {
    for (const st of ["existing", "demolish", "new"] as const) {
      const src = plan(`${BOX}${OLD} status ${st}\n  roof overhang 300 status ${st}`);
      expect(errors(src)).toEqual([]);
      expect(roofs(src).map((r) => r.status)).toEqual([st, st]);
    }
    expect(roofs(plan(`${BOX}${OLD}`))[0]!.status).toBeUndefined();
    expect("status" in roofs(plan(`${BOX}${OLD}`))[0]!).toBe(false);
  });

  it("draws exactly as the roof without it", () => {
    const a = compile(plan(`${BOX}${OLD}`)).svg;
    for (const st of ["existing", "demolish", "new"]) expect(compile(plan(`${BOX}${OLD} status ${st}`)).svg).toBe(a);
  });

  it("round-trips through fmt", () => {
    const src = plan(
      `${BOX}${OLD} status existing\n  roof_window id=rw at (2000,1500) width 680 length 1180 status new`,
    );
    const out = format(src);
    expect(out).toContain("ridge x pitch 26 status existing");
    expect(out).toContain("length 1180 status new");
    expect(format(out)).toBe(out);
  });

  it.each([
    "roof overhang 300 wall w ridge x pitch 30 status new",
    "roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave verge eave verge pitch 30 status demolish",
    `${OLD.trim()}\n  roof_window id=rw at (2000,1500) width 680 length 980 roof roof_1 status existing`,
  ])("fmt keeps the clause last: %s", (body) => {
    const src = plan(`${BOX}  ${body}`);
    expect(errors(src)).toEqual([]);
    expect(format(src)).toBe(src);
  });

  it("refuses another word", () => {
    const src = plan(`${BOX}${OLD} status old`);
    const e = errors(src);
    expect(e.map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(e[0]!.message).toContain("after `status`");
    expect(src.slice(e[0]!.span!.start, e[0]!.span!.end)).toBe("old");
  });
});

suite("roof window `status`, and the host of a remodel", () => {
  it("is carried to the IR and to describe().roof_windows[]", () => {
    const src = plan(`${BOX}${OLD}\n  roof_window id=rw at (2000,1500) width 680 length 1180 status new`);
    expect(windows(src)[0]!.status).toBe("new");
    expect(describePlan(src).roof_windows?.[0]?.status).toBe("new");
    const bare = plan(`${BOX}${OLD}\n  roof_window id=rw at (2000,1500) width 680 length 1180`);
    expect(describePlan(bare).roof_windows?.[0]).not.toHaveProperty("status");
  });

  it("a demolished roof hosts no window: the one that stays does", () => {
    const NEW = "  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 30 status new";
    const src = plan(`${BOX}${OLD} status demolish\n${NEW}\n  roof_window id=rw at (2000,1500) width 680 length 1180`);
    expect(errors(src)).toEqual([]);
    const [old, neu] = roofs(src);
    expect(windows(src)[0]!.roof).toBe(neu!.id);
    expect(windows(src)[0]!.roof).not.toBe(old!.id);
    // without the status the two roofs both stand over `at`
    const both = plan(
      `${BOX}${OLD}\n${NEW.replace(" status new", "")}\n  roof_window id=rw at (2000,1500) width 680 length 1180`,
    );
    expect(errors(both).map((d) => d.code)).toContain("E_ROOF_WINDOW_HOST");
  });

  it("naming a demolished roof is E_ROOF_WINDOW_HOST", () => {
    const src = plan(
      `${BOX}${OLD} status demolish\n  roof_window id=rw at (2000,1500) width 680 length 1180 roof roof_1`,
    );
    const e = errors(src);
    expect(e.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(e[0]!.message).toContain("status demolish");
  });

  const NEW = "  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 30 status new";
  const WIN = "  roof_window id=rw at (2000,1500) width 680 length 1180";

  it("a demolished window sits in the demolished roof, by its point and by name", () => {
    const alone = windows(plan(`${BOX}${OLD}\n${WIN}`))[0]!;
    for (const name of ["", " roof roof_1"]) {
      const src = plan(`${BOX}${OLD} status demolish\n${NEW}\n${WIN}${name} status demolish`);
      expect(errors(src)).toEqual([]);
      const w = windows(src)[0]!;
      expect([w.roof, w.sill, w.head]).toEqual(["roof_1", alone.sill, alone.head]);
    }
  });

  it("a demolished window comes out of a roof that stays", () => {
    const src = plan(`${BOX}${OLD} status existing\n${WIN} status demolish`);
    expect(errors(src)).toEqual([]);
    expect(windows(src)[0]!.roof).toBe("roof_1");
  });

  it("under a demolished roof alone, a window that stays is refused, and the message says why", () => {
    const e = errors(plan(`${BOX}${OLD} status demolish\n${WIN}`));
    expect(e.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(e[0]!.message).toContain('stands under roof "roof_1", which is marked `status demolish`');
  });
});
