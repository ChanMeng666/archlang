/**
 * `describe --facts clearances`: each piece of furniture carries the front clearance the catalogue
 * lists for its category (`furniture[].catalogue_front_mm`), read through the `frontClearanceMm`
 * that `W_FURN_CLEARANCE` reads. It is what the catalogue lists, not a building standard and not
 * proof the piece fits: whether a freestanding piece stands in front is the rule's to say (`blocked_by` is a
 * doorway's, `doorways[].approach`, not furniture's), so a piece can carry a number and still be
 * blocked, or be clear and carry none.
 */
import { describe as suite, expect, it } from "vitest";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { frontClearanceMm } from "../src/fixtures-catalog-facts.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, lint } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string) => `plan "F" {\n units mm\n${body}\n}`;
const facts = (src: string) => {
  const s = describe(src, { facts: ["clearances"] });
  expect(s.ok).toBe(true);
  return s.clearances!.furniture ?? [];
};
const row = (src: string, id: string) => facts(src).find((r) => r.id === id)!;

suite("catalogue front clearance on the clearances fact", () => {
  it("equals frontClearanceMm for every catalogue category; absent, never 0, where none is listed", () => {
    let listed = 0;
    let none = 0;
    for (const category of CATALOG_CATEGORIES) {
      const src = plan(`room id=r at (0,0) size 6000x6000\nfurniture id=p ${category} at (2000,2000) size 600x600`);
      const r = row(src, "p");
      const want = frontClearanceMm(category);
      if (want > 0) {
        listed++;
        expect(r.catalogue_front_mm, category).toBe(want);
      } else {
        none++;
        expect("catalogue_front_mm" in r, category).toBe(false);
      }
    }
    expect(listed).toBeGreaterThan(5);
    expect(none).toBeGreaterThan(0);
  });

  it("is the number the W_FURN_CLEARANCE message quotes", () => {
    const src = plan(
      `room id=r at (0,0) size 4000x4000\nfurniture id=w wc against r.top size 400x700\nfurniture id=b bin at (1800,900) size 400x400`,
    );
    expect(row(src, "w").catalogue_front_mm).toBe(frontClearanceMm("wc"));
    const warn = lint(src).filter((d) => d.code === "W_FURN_CLEARANCE");
    expect(warn.length).toBeGreaterThan(0);
    expect(warn[0]!.message).toContain(`needs ${frontClearanceMm("wc")} mm of clear space`);
  });

  it("reads the same in a concave room, turned, and mirrored inside a component", () => {
    const src = plan(
      `room id=r polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)
furniture id=a basin at (500,500) size 600x450
furniture id=b basin at (4000,500) size 450x600 rotate 90
furniture id=n basin at (4500,4500) size 600x450
component unit() {
  furniture id=s basin at (0,0) size 600x450
}
place unit() as m at (1500,4500) mirror x`,
    );
    const rows = facts(src);
    // The catalogue's number, written out: the field does not depend on how the piece stands.
    const basin = { category: "basin", catalogue_front_mm: 450 };
    expect(rows).toEqual([
      { id: "a", ...basin, room: "r" },
      { id: "b", ...basin, room: "r" },
      // It stands in the notch, outside the room's floor.
      { id: "n", ...basin },
      { id: "m.s", ...basin, room: "r" },
    ]);
  });

  it("stays the catalogue's where the author declares a deeper `clear front`, which the rule then leaves", () => {
    const src = plan(
      `room id=r at (0,0) size 4000x4000\nfurniture id=w wc against r.top size 400x700 clear front 900\nfurniture id=b bin at (1800,900) size 400x400`,
    );
    expect(row(src, "w").catalogue_front_mm).toBe(frontClearanceMm("wc"));
    const codes = lint(src).map((d) => d.code);
    expect(codes).toContain("W_FURN_CLEAR_FRONT");
    expect(codes).not.toContain("W_FURN_CLEARANCE");
  });

  it("lists each storey's own furniture", () => {
    const s = describe(
      plan(
        `level 1 {\n room id=a at (0,0) size 4000x4000\n furniture id=p basin at (500,500) size 600x450\n}\nlevel 2 {\n room id=b at (0,0) size 4000x4000\n furniture id=q wc at (500,500) size 400x700\n}`,
      ),
      { facts: ["clearances"] },
    );
    expect(s.levels!.map((l) => l.clearances!.furniture!.map((f) => f.id))).toEqual([["p"], ["q"]]);
  });

  it("a category with no clearance gets a row without the key", () => {
    const src = plan(`room id=r at (0,0) size 4000x4000\nfurniture id=h hedge at (1000,1000) size 600x600`);
    expect(frontClearanceMm("hedge")).toBe(0);
    expect(row(src, "h")).toEqual({ id: "h", category: "hedge", room: "r" });
  });

  it("is absent without the opt-in, and a plan with no furniture has no key", () => {
    const src = plan(`room id=r at (0,0) size 4000x4000\nfurniture id=w wc against r.top size 400x700`);
    expect(describe(src).clearances).toBeUndefined();
    expect(JSON.stringify(describe(src))).not.toContain("catalogue_front_mm");
    expect(
      describe(plan(`room id=r at (0,0) size 4000x4000`), { facts: ["clearances"] }).clearances,
    ).not.toHaveProperty("furniture");
  });

  it("the human summary counts the furniture rows and says the number is listed, not measured", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "furn-front-")), "p.arch");
    writeFileSync(file, plan(`room id=r at (0,0) size 4000x4000\nfurniture id=w wc against r.top size 400x700`));
    const r = await runArch(["describe", file, "--facts", "clearances"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(
      "; 1 piece(s) of furniture, each with the catalogue's front clearance where it lists one (a listed number, not a measure)",
    );
    const none = join(mkdtempSync(join(tmpdir(), "furn-front-")), "p.arch");
    writeFileSync(none, plan(`room id=r at (0,0) size 4000x4000`));
    const bare = await runArch(["describe", none, "--facts", "clearances"]);
    expect(bare.status).toBe(0);
    expect(bare.stdout).toContain("stair(s) measured (--json for the figures)");
    expect(bare.stdout).not.toContain("piece(s) of furniture");
  }, 60_000);
});
