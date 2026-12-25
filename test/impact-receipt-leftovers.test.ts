/** Leftovers of the reviews of `impact` and its lock (card RM9.509): each was wrong, or unsaid, before. */
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/index.js";

const sofa = (clauses: string, x = 500): string =>
  `plan "p" {\n  units mm\n  room id=r at (0,0) size 6000x5000\n  furniture sofa id=s at (${x},500) size 1800x900 ${clauses}\n}\n`;
const lockOf = (a: string, b: string) => impact(a, b, { lock: ["s"] }).lock!;

suite("a lock on a piece reads its written `clear`", () => {
  it.each([
    ["clear front 900", "clear front 600", "clear front 900 mm → 600 mm"],
    ["clear front 900", "", "clear front 900 mm → none"],
    ["", "clear sides 300", "clear sides none → 300 mm"],
    [
      "clear front 900 clear sides 300",
      "clear front 600 clear sides 400",
      "clear front 900 mm → 600 mm, clear sides 300 mm → 400 mm",
    ],
  ])("%s to %s", (a, b, detail) => {
    const lock = lockOf(sofa(a), sofa(b));
    expect(lock.ok).toBe(false);
    expect(lock.violations).toMatchObject([{ id: "s", kind: "furniture", change: "changed", detail }]);
    expect(lock.violations[0]!.message).toBe(`Locked furniture "s" ${detail}.`);
  });

  it("is said beside another change, and once", () => {
    const [v] = lockOf(sofa("clear front 900"), sofa("clear front 600", 700)).violations;
    expect(v).toMatchObject({ change: "moved" });
    expect(v!.detail).toBe("moved 200 mm right; clear front 900 mm → 600 mm");
    const labelled = lockOf(sofa("clear front 900"), sofa('label "Settee" clear front 600')).violations;
    expect(labelled.map((x) => x.detail)).toEqual(["clear front 900 mm → 600 mm"]);
  });

  it("holds when it is the same one written another way", () => {
    expect(lockOf(sofa("clear front 900"), sofa("clear front 0.9m")).ok).toBe(true);
    // They differ in the last digit of a double and print the same.
    expect(lockOf(sofa("clear front 0.3"), sofa("clear front (0.1 + 0.2)")).ok).toBe(true);
    expect(lockOf(sofa("clear front 900 clear sides 300"), sofa("clear sides 300 clear front 900")).ok).toBe(true);
  });

  it("a new label alone passes, as `docs/analysis.md` says", () => {
    expect(lockOf(sofa("clear front 900"), sofa('label "Settee" clear front 900')).ok).toBe(true);
  });
});

suite("a whole-plan mark when the lowest storey is another one", () => {
  const MARK = "  section A (0,2000)->(4000,2000) look north\n";
  const plan = (levels: number[], mark = MARK): string =>
    `plan "p" {\n  units mm\n${levels.map((n) => `  level ${n} {\n    room id=a${n} at (0,0) size 4000x4000\n  }\n`).join("")}${mark}}\n`;
  const marks = (a: string, b: string) => {
    const r = impact(a, b);
    expect(r.ok).toBe(true);
    return {
      changed: [...r.changed, ...(r.other_storeys ?? []).flatMap((s) => s.changed)]
        .filter((c) => c.kind === "section")
        .map((c) => c.change),
      ids: (r.id_deltas as { kind: string; status: string }[] | undefined)
        ?.filter((d) => d.kind === "section")
        .map((d) => d.status),
      text: r.summary.some((l) => l.includes("section")),
    };
  };

  it.each([
    ["added below", [1], [0, 1]],
    ["taken away", [0, 1], [1]],
    ["added below two", [1, 2], [0, 1, 2]],
  ])("a storey %s: the mark stayed", (_, a, b) => {
    const said = marks(plan(a), plan(b));
    expect(said.changed).toEqual([]);
    expect(said.ids ?? []).toEqual([]);
    expect(said.text).toBe(false);
  });

  it("`coverage` says that the other storeys do not read it, on a plan that has one", () => {
    const read = (a: string, b: string) => impact(a, b).coverage.other_storeys!.not_read;
    expect(read(plan([1]), plan([0, 1], ""))).toContain("section");
    expect(read(plan([1, 2], ""), plan([1, 2]))).toContain("section");
    expect(read(plan([1, 2], ""), plan([1, 2], ""))).not.toContain("section");
  });

  it("a mark that did change, or went, is said once", () => {
    expect(marks(plan([1]), plan([0, 1], MARK.replaceAll("2000", "1000"))).changed).toEqual(["changed"]);
    const gone = marks(plan([1]), plan([0, 1], ""));
    expect([gone.changed, gone.ids]).toEqual([["removed"], ["removed"]]);
    expect(marks(plan([1]), plan([1, 2], "")).changed).toEqual(["removed"]);
  });
});
