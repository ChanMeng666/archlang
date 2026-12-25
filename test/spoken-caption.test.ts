/**
 * The accessible drawing's `<desc>` is read aloud, so it names no element by its id (backlog A.3):
 * a way in is "the door to Hall", an unnamed room is "Room 1" as its control's `aria-label` says.
 * `describe().caption`, the agent-facing field, keeps the ids, and every figure is the same in both.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";

const unescapeXml = (s: string): string =>
  s.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
/** The `<desc>` text of an accessible SVG, decoded. */
function descOf(svg: string): string {
  const open = '<desc id="arch-desc">';
  const from = svg.indexOf(open);
  expect(from).toBeGreaterThan(-1);
  return unescapeXml(svg.slice(from + open.length, svg.indexOf("</desc>", from)));
}
/** The entrance clause of a caption: from `entrance` to the `.` or `)` that closes it; "" when none. */
function entranceClause(caption: string): string {
  const m = /entrances? via /.exec(caption);
  if (!m) return "";
  const rest = caption.slice(m.index);
  const building = caption.includes("-level floor plan");
  return rest.slice(0, building ? rest.indexOf("):") : rest.length - 1);
}

const WALLS = `  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }`;
const UNNAMED = `plan "U" {
  units mm
${WALLS}
  room id=a at (0,0) size 3000x4000
  room id=b at (3000,0) size 3000x4000 label "Bed"
  room id=c at (6000,0) size 10x10
  door id=d_front at (1500,4000) width 900 wall s hinge left swing in
  opening id=o_side at (6000,2000) width 900 wall s
  door id=d_in at (3000,2000) width 900 wall p hinge left swing in
}`;

describe("the spoken caption", () => {
  it("names each way in by its kind and the room it leads to, and an unnamed room by its number", () => {
    const { svg } = compile(UNNAMED, { noCache: true, accessible: true, annotate: true });
    expect(descOf(svg)).toBe(
      '"U" — a 3-room floor plan, 24 m² on room outlines total: Room 1 (10.83 m² net), Bed (10.83 m² net), Room 2 (0 m²); 2 doors, entrances via the door to Room 1, the opening to Bed.',
    );
    // The same numbers the rooms' controls carry, so the sentence and the controls agree by ear.
    const labels = [...svg.matchAll(/aria-label="(Room[^"]*)"/g)].map((m) => m[1]);
    expect(labels).toEqual(["Room 1", "Room Bed", "Room 2"]);
  });

  it("leaves describe()'s caption with the ids an agent addresses", () => {
    const caption = describePlan(UNNAMED, { captionAreaBasis: true }).caption;
    expect(caption).toBe(
      '"U" — a 3-room floor plan, 24 m² on room outlines total: a (10.83 m² net), Bed (10.83 m² net), c (0 m²); 2 doors, entrances via d_front, o_side.',
    );
  });

  it("says more than two ways in as the caption does: two, then the count of the rest", () => {
    const src = UNNAMED.replace(
      "  door id=d_in",
      "  door id=d_back at (4500,0) width 900 wall s hinge left swing in\n  door id=d_in",
    );
    expect(describePlan(src).caption).toContain("entrances via d_front, d_back, and 1 more.");
    expect(descOf(compile(src, { noCache: true, accessible: true }).svg)).toContain(
      "entrances via the door to Room 1, the door to Bed, and 1 more.",
    );
  });

  it("an authored accDescr is still the whole description", () => {
    const src = UNNAMED.replace("units mm", 'accDescr "d_front is the way in"');
    expect(descOf(compile(src, { noCache: true, accessible: true }).svg)).toBe("d_front is the way in");
  });

  it("on every storey of a building, each page's own way in", () => {
    const src = `plan "H" {
  level 1 "Ground" {
${WALLS}
    room id=a at (0,0) size 3000x4000 label "Hall"
    room id=b at (3000,0) size 3000x4000
    door id=front at (1500,4000) width 900 wall s hinge left swing in
  }
  level 2 {
${WALLS}
    room id=c at (0,0) size 3000x4000
    room id=d at (3000,0) size 3000x4000 label "Den"
    door id=balcony at (4500,0) width 900 wall s hinge left swing in
  }
}`;
    const pages = compile(src, { noCache: true, accessible: true }).pages!.map((p) => descOf(p.svg));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("entrance via the door to Hall): Hall (");
    expect(pages[0]).toContain("), Room 1 (");
    // The count of unnamed rooms starts again on each storey, as each page's controls do.
    expect(pages[1]).toContain("entrance via the door to Den): Room 1 (");
    const captions = describePlan(src, { captionAreaBasis: true }).levels!.map((l) => l.caption);
    expect(captions[0]).toContain("entrance via front)");
    expect(captions[1]).toContain("entrance via balcony)");
  });

  // The law over the corpus: the two sentences differ only where an id stood.
  const dir = join(__dirname, "..", "examples");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort();
  it("over every example: no id in the <desc>, and every other character is describe()'s", { timeout: 60_000 }, () => {
    let withEntrance = 0;
    let moved = 0;
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      const c = compile(src, { noCache: true, accessible: true });
      if (c.svg === "") continue;
      const s = describePlan(src, { captionAreaBasis: true });
      const pages = c.pages ? c.pages.map((p) => p.svg) : [c.svg];
      const storeys = s.levels ? s.levels : [s];
      expect(pages.length, f).toBe(storeys.length);
      for (const [i, svg] of pages.entries()) {
        const storey = storeys[i]!;
        const desc = descOf(svg);
        // An authored `accDescr` is the author's sentence; nothing here is derived.
        if (/^\s*accDescr\b/m.test(src)) continue;
        const want = storey.caption;
        const said = entranceClause(desc);
        const ids = entranceClause(want);
        expect(said === "", `${f}: both or neither has a way in`).toBe(ids === "");
        if (ids !== "") {
          withEntrance++;
          const parts = said.replace(/^entrances? via /, "").split(", ");
          for (const part of parts)
            expect(part, f).toMatch(/^(the (door|opening) to .+|an? (door|opening)|and \d+ more)$/);
          for (const id of storey.access.entrances) expect(parts, f).not.toContain(id);
          expect(parts.length, f).toBe(ids.replace(/^entrances? via /, "").split(", ").length);
          if (said !== ids) moved++;
        }
        // Outside the entrance clause the sentence is the caption, but for an unnamed room's id.
        const rest = (t: string, clause: string): string => (clause === "" ? t : t.replace(clause, "<ways in>"));
        let expected = rest(want, ids);
        let n = 0;
        for (const r of storey.rooms)
          if (r.label === undefined) expected = expected.replace(`${r.id} (`, `Room ${++n} (`);
        expect(rest(desc, said), f).toBe(expected);
      }
    }
    // Positive control: the sweep read real entrances, and the wording did change for them.
    expect(withEntrance).toBeGreaterThan(20);
    expect(moved).toBe(withEntrance);
  });
});
