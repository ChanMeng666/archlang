/**
 * `describe --facts clearances`: a piece that is not on the floor says where it is (`furniture[].sits`, RM9.1036),
 * with the word `fixtureSizes()` gives for its category. Nothing says so unless the fact is asked for.
 */
import { describe as suite, expect, it } from "vitest";
import { describe, fixtureSizes, lint } from "../src/index.js";

const plan = (body: string) => `plan "S" {\n units mm\n${body}\n}`;
const ROOM = "room id=r at (0,0) size 20000x20000\n";
const rows = (src: string) => {
  const s = describe(src, { facts: ["clearances"] });
  expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
  return s.clearances!.furniture!;
};

suite("furniture[].sits on the clearances fact", () => {
  it("is the catalogue's word for every category, left out for a piece on the floor", () => {
    const { fixtures } = fixtureSizes();
    const body = fixtures.map(
      (f, i) => `furniture id=p${i} ${f.category} at (${(i % 20) * 900},${Math.floor(i / 20) * 900}) size 600x600`,
    );
    const got = rows(plan(ROOM + body.join("\n")));
    expect(got).toHaveLength(fixtures.length);
    let off = 0;
    for (const [i, f] of fixtures.entries()) {
      const row = got.find((r) => r.id === `p${i}`)!;
      if (f.sits === "floor") expect(row, f.category).not.toHaveProperty("sits");
      else {
        off++;
        expect(row.sits, f.category).toBe(f.sits);
      }
    }
    expect(off).toBeGreaterThan(5);
  });

  it("does not depend on the turn, the mirror, the loop, the storey, the label or the outline", () => {
    const src = plan(`component c() {
  furniture id=h range_hood at (0,0) size 900x500 label "油烟机"
}
level 1 {
  ${ROOM}
  place c() as a at (500,500)
  place c() as b at (3000,500) mirror x
  furniture id=m rug polygon (500,3000) (2500,3000) (2500,4000) (1500,5000) label ""
}
level 2 {
  ${ROOM}
  for i in 0..2 { furniture wall_cabinet at (1000 + i * 900, 1000) size 350x600 rotate 90 }
  furniture id=t tv at (5000,5000)
  furniture id=s sofa at (8000,8000) size 2000x900
}`);
    const s = describe(src, { facts: ["clearances"] });
    expect(s.ok, JSON.stringify(s.diagnostics)).toBe(true);
    const by = (i: number) => s.levels![i]!.clearances!.furniture!.map((f) => [f.category, f.sits]);
    expect(by(0)).toEqual([
      ["range_hood", "overhead"],
      ["range_hood", "overhead"],
      ["rug", "underlay"],
    ]);
    expect(by(1)).toEqual([
      ["wall_cabinet", "overhead"],
      ["wall_cabinet", "overhead"],
      ["tv", "hung"],
      ["sofa", undefined],
    ]);
  });

  it("says nothing of a word the catalogue does not have, and nothing at all unless asked", () => {
    const src = plan(
      `${ROOM}furniture id=x manifold at (500,500) size 800x150\nfurniture id=m rug at (0,2000) size 800x900`,
    );
    expect(rows(src)).toEqual([
      { id: "x", category: "manifold", room: "r" },
      { id: "m", category: "rug", room: "r", sits: "underlay" },
    ]);
    expect(JSON.stringify([describe(src), lint(src)])).not.toMatch(/"sits"|underlay/);
  });
});
