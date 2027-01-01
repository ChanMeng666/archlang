/** Furniture in repeated component calls follows the surviving call through a change of automatic id. */
import { expect, it } from "vitest";
import { diffReport } from "../src/diff-report.js";
import { impact, makeVirtualWorld } from "../src/index.js";

const wing = "component wing(x) { furniture bed at (x,0) size 1500x2000 }";
const plan = (calls: string, w = 5000, definition = wing) =>
  `plan "P" {\n  units mm\n  let w = ${w}\n  ${definition}\n  ${calls}\n}`;
const before = plan("wing(0)\nwing(w)");
const after = plan("wing(w)", 5200);
const row = (id: string, change: string, detail = change) => ({ kind: "furniture", id, name: id, change, detail });
const right = "moved 200 mm right";
const left = "moved 200 mm left";
const uncertain = (id: string, change: string) =>
  row(id, change, change + " (cannot determine whether this piece moved)");
const gone = row("bed_1", "removed");
const kept = row("bed_1", "moved", right + " (previously bed_2)");

function check(a: string, b: string, expected: ReturnType<typeof row>[], unchanged = 0) {
  const r = impact(a, b);
  const d = diffReport(a, b);
  expect(r.ok).toBe(true);
  expect(d.ok).toBe(true);
  expect(r.changed).toMatchObject(expected);
  expect(d.furniture).toEqual({ changed: expected, unchanged });
  expect(r.summary).toContain(`Changed (${expected.length})${expected.length ? ":" : ": none"}`);
  expect(d.summary).toContain(
    `Furniture (${expected.length} changed, ${unchanged} unchanged)${expected.length ? ":" : ""}`,
  );
  for (const { name, detail } of expected) {
    const line = `  furniture ${name} ${detail}`;
    expect(r.summary).toContain(line);
    expect(d.summary).toContain(line);
  }
  return r;
}

it("follows wing(w) in both directions and names the old occupant of the reused id", () => {
  expect(check(before, after, [kept, gone]).changed[0]).toMatchObject({
    root: "let",
    why: [
      { name: "x", change: "reads w" },
      { name: "w", change: "5000 → 5200" },
    ],
  });
  check(after, before, [row("bed_1", "added"), row("bed_2", "moved", left + " (previously bed_1)")]);
  check(before, plan("wing(0)\nwing(w)", 5200), [row("bed_2", "moved", right)], 1);
  check(before, plan("wing(w)\nwing(0)"), [], 2);
  check(before, plan("wing(w)\nwing(0)", 5200), [kept], 1);
});

it("deletes the middle or last call and keeps the one that moved, even onto the old site", () => {
  const three = plan("wing(0)\nwing(5200)\nwing(w)");
  check(
    three,
    plan("wing(0)\nwing(w)", 5200),
    [row("bed_2", "moved", right + " (previously bed_3)"), row("bed_2", "removed")],
    1,
  );
  check(
    plan("wing(0)\nwing(w)\nwing(9000)"),
    plan("wing(0)\nwing(w)", 5200),
    [row("bed_2", "moved", right), row("bed_3", "removed")],
    1,
  );
  check(plan("wing(5000)\nwing(w)"), after, [kept, gone]);
});

it("leaves indistinguishable calls and replacements undecided in either direction", () => {
  for (const [a, b] of [
    [plan("wing(w)\nwing(w)"), after],
    [before, plan("wing(5200)")],
    [plan("wing(3000)\nwing(5000)"), plan("wing(5200)")],
  ] as const) {
    check(a, b, [uncertain("bed_1", "added"), uncertain("bed_1", "removed"), uncertain("bed_2", "removed")]);
    check(b, a, [uncertain("bed_1", "added"), uncertain("bed_1", "removed"), uncertain("bed_2", "added")]);
  }
  check(before, plan("wing(0)\nwing(5200)"), [uncertain("bed_2", "added"), uncertain("bed_2", "removed")], 1);
  check(plan("wing(w)\nwing(w)"), plan("wing(w)\nwing(w)"), [], 2);
  check(plan("wing(w)"), plan(""), [gone]);
});

it("keeps placed and written ids, including the same local name on different storeys", () => {
  const a = "place wing(0) as a at (0,0)\n";
  const b = "place wing(w) as b at (0,0)";
  for (const id of ["", "id=guest "]) {
    const def = wing.replace("bed at", id + "bed at");
    const name = id ? "guest" : "bed_1";
    check(plan(a + b, 5000, def), plan(b, 5200, def), [row("a." + name, "removed"), row("b." + name, "moved", right)]);
  }
  const building = (upper: string, w: number) => plan(`level 1 { wing(0) }\nlevel 2 { ${upper} }`, w);
  const old = building("wing(0)\nwing(w)", 5000);
  const next = building("wing(w)", 5200);
  const r = impact(old, next);
  expect(r.ok).toBe(true);
  expect(r.changed).toEqual([]);
  expect(r.other_storeys).toMatchObject([{ level: 2, changed: [kept, gone] }]);
  expect(diffReport(old, next).other_storeys).toMatchObject([
    { level: 2, furniture: { changed: [kept, gone], unchanged: 0 } },
  ]);
});

it("distinguishes outer calls, imported definitions, and scalar loop values across a split", () => {
  const nested = wing + "\ncomponent roomset(u) { wing(u) }";
  check(plan("roomset(0)\nroomset(w)", 5000, nested), plan("roomset(w)", 5200, nested), [kept, gone]);
  const world = makeVirtualWorld({ "beds.arch": plan("", 5000, wing) });
  const imported = (s: string) => s.replace(wing, "").replace("units mm", 'units mm\n import "beds.arch": wing');
  const r = impact(imported(before), imported(after), { world });
  expect(r.ok).toBe(true);
  expect(r.changed).toMatchObject([kept, gone]);
  const range = (xs: string) => `for i in [${xs}] { wing(i + w) }`;
  check(plan(range("0,3000,6000")), plan(range("6000") + "\n" + range("3000"), 5200), [
    row("bed_1", "moved", right + " (previously bed_3)"),
    gone,
    row("bed_2", "moved", right),
  ]);
});

it("does not let a newly written id pick one of two copies by number", () => {
  const written = plan("wing(w)", 5200, wing.replace("bed at", "id=bed_1 bed at"));
  check(before, written, [kept, gone]);
  check(written, before, [row("bed_1", "added"), row("bed_2", "moved", left + " (previously bed_1)")]);
  const duplicates = plan("wing(w)\nwing(w)");
  check(duplicates, written, [
    uncertain("bed_1", "added"),
    uncertain("bed_1", "removed"),
    uncertain("bed_2", "removed"),
  ]);
  const ambiguous = check(duplicates, plan("wing(w)\nwing(w)", 5200), [
    uncertain("bed_1", "added"),
    uncertain("bed_1", "removed"),
    uncertain("bed_2", "added"),
    uncertain("bed_2", "removed"),
  ]);
  expect(ambiguous.id_deltas).toMatchObject([
    { before: "bed_1", status: "undecided" },
    { before: "bed_2", status: "undecided" },
  ]);
});

it("follows the argument into a turned, reflected instance in plan coordinates", () => {
  const def = wing + "\ncomponent flat(s) { wing(0)\nwing(s) }";
  const place = "place flat(w) as u at (0.125,0) rotate 90 mirror x";
  check(plan(place, 5000.25, def), plan(place, 5200.25, def.replace("wing(0)\n", "")), [
    row("u.bed_1", "moved", "moved 200 mm up (previously u.bed_2)"),
    row("u.bed_1", "removed"),
  ]);
});

it("separates calls in opposite branches and does not identify a piece by its list index", () => {
  const arms = "if w == 5000 { wing(w) } else { wing(w) }";
  check(plan(arms), plan(arms, 5200), [uncertain("bed_1", "added"), uncertain("bed_1", "removed")]);
  const list = (xs: number[]) => plan(`let X = [${xs}]\nfor i in 0..${xs.length} { wing(X[i]) }`);
  check(list([0, 5000]), list([5200]), [
    uncertain("bed_1", "added"),
    uncertain("bed_1", "removed"),
    uncertain("bed_2", "removed"),
  ]);
  check(plan("for i in [0,w] { wing(i) }"), plan("for i in [w] { wing(i) }", 5200), [kept, gone]);
});

it("separates identically labelled beds and tracks a call with no parameters", () => {
  for (const label of ['""', '"卧室"']) {
    const def = wing.replace("2000", "2000 label " + label);
    check(plan("wing(0)\nwing(w)", 5000, def), plan("wing(w)", 5200, def), [kept, gone]);
  }
  const def = wing + "\ncomponent spare() { wing(w) }";
  check(plan("wing(0)\nspare()", 5000, def), plan("spare()", 5200, def), [kept, gone]);
});

it("keeps an isolated numeric argument correction but refuses a changed call with an identical peer", () => {
  const pair = plan("wing(0)\nwing(5000)");
  const corrected = plan("wing(0)\nwing(5200)");
  check(pair, corrected, [row("bed_2", "moved", right)], 1);
  check(corrected, pair, [row("bed_2", "moved", left)], 1);
  check(plan("wing(0)\nwing(0)"), corrected, [uncertain("bed_2", "added"), uncertain("bed_2", "removed")], 1);
  check(pair, plan("wing(3000)\nwing(5200)"), [
    uncertain("bed_1", "added"),
    uncertain("bed_1", "removed"),
    uncertain("bed_2", "added"),
    uncertain("bed_2", "removed"),
  ]);
});
