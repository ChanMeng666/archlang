/**
 * What was left of the review of RM9.56 (card RM9.271): a finding follows its piece out of a loop that was only split, a
 * labelled piece put where another was taken away is itself, and the pairing branches no test had reached.
 */
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/index.js";

const plan = (...body: string[]): string => `plan "t" {\n  units mm\n  grid 50\n${body.join("\n")}\n}\n`;
const table = (x: number, more = "", size = "800x800", id = ""): string =>
  `furniture ${id}table at (${x},0) size ${size} ${more}`;
const chair = (x: number): string => `furniture chair at (${x},0) size 500x500`;
const chairs = (xs: string): string => `for x in [${xs}] { furniture chair at (x,0) size 500x500 }`;

/** The healed findings that say no piece of their loop (RM2.3): the code, and the pieces each could be about. */
const healedAmong = (a: string, b: string) =>
  impact(a, b)
    .diagnostics.healed.filter((d) => d.element === undefined)
    .map((d) => [d.code, d.among, d.among_count]);

const rows = (a: string, b: string): string[] =>
  impact(a, b)
    .changed.map((c) => `${c.id}: ${c.detail}`)
    .sort();
const findings = (a: string, b: string) => {
  const r = impact(a, b);
  expect(r.ok).toBe(true);
  const name = (xs: typeof r.diagnostics.broke) => xs.map((d) => `${d.code} ${d.element}`);
  return {
    broke: name(r.diagnostics.broke),
    healed: name(r.diagnostics.healed),
    unchanged: r.diagnostics.unchanged_count,
  };
};

suite("a finding on a loop that was split", () => {
  const loop = "for i in 0..4 { furniture chair at (i*1000,0) size 500x500 }";
  const rest = "for i in 1..4 { furniture chair at (i*1000,0) size 500x500 }";
  const split = `${chair(0)}\n${rest}`;

  it("is unchanged on the piece that got a statement of its own, and back", () => {
    const [a, b] = [plan(table(0), loop), plan(table(0), split)];
    const count = findings(a, a).unchanged;
    expect(count).toBeGreaterThan(0);
    expect(findings(a, b)).toEqual({ broke: [], healed: [], unchanged: count });
    expect(findings(b, a)).toEqual({ broke: [], healed: [], unchanged: count });
  });

  it("is unchanged in a storey, and in a part placed twice, turned and mirrored", () => {
    const storey = (body: string) =>
      plan(`level 1 {\n${table(0)}\n${body}\n}`, "level 2 { room id=b at (0,0) size 4000x4000 }");
    const part = (body: string) =>
      plan(
        `component c() {\n${table(0)}\n${body}\n}`,
        "place c() as p at (0,0)",
        "place c() as q at (0,9000) rotate 90 mirror x",
      );
    for (const of of [storey, part])
      expect(findings(of(loop), of(split))).toEqual({
        broke: [],
        healed: [],
        unchanged: findings(of(loop), of(loop)).unchanged,
      });
  });

  it("is one healed and one broke when a piece went too: only an edit that changes no piece is read further", () => {
    const a = plan(table(3000), chairs("0,1000,2000,3000"));
    const b = plan(table(3000), chairs("1000,2000"), chair(3000));
    // The loop's finding does not say which of its four chairs it was on, so it names none of them.
    expect(findings(a, b)).toMatchObject({
      broke: ["W_FURNITURE_OVERLAP chair_4"],
      healed: ["W_FURNITURE_OVERLAP undefined"],
    });
    expect(healedAmong(a, b)).toEqual([["W_FURNITURE_OVERLAP", ["chair_2", "chair_3", "chair_4", "chair_5"], 4]]);
  });

  it("does not pass a new finding for an old one, whatever it says", () => {
    const bed = (x: number) => `furniture bed at (${x},0) size 1000x2000`;
    const [before, after] = [chairs("0,1000,2000"), `${chairs("0,1000")}\n${chair(2000)}`];
    const overlap = (a: string, b: string, was: string, now: string) => {
      const { broke, healed } = impact(a, b).diagnostics;
      const of = (xs: typeof broke) => xs.filter((d) => d.code === "W_FURNITURE_OVERLAP").map((d) => d.message);
      expect(of(broke)).toEqual([`Furniture "chair" overlaps "${now}".`]);
      expect(of(healed)).toEqual([`Furniture "chair" overlaps "${was}".`]);
    };
    // The table leaves the first chair and the bed arrives on the third; then the table itself goes there.
    overlap(plan(table(0), bed(8000), before), plan(table(5000), bed(2000), after), "table", "bed");
    overlap(plan(table(0), before), plan(table(2000), after), "table", "table");
  });

  it("does not hide one more finding", () => {
    const r = findings(plan(table(0), loop), plan(table(0), table(2000), split));
    // Which of the two is the new one is not recorded: a finding does not say its piece.
    expect(r.broke.filter((d) => d.startsWith("W_FURNITURE_OVERLAP"))).toHaveLength(1);
    expect(r.healed).toEqual([]);
  });

  it("does not take a new one on a statement none of the loop's pieces went to", () => {
    const bed = "furniture bed at (0,0) size 1000x2000";
    const [a, b] = [plan(table(0), chairs("0,1000,2000")), plan(table(0), chair(5000), chairs("1000,2000"), bed)];
    const r = findings(a, b);
    expect(r.broke).toEqual(["W_FURNITURE_OVERLAP bed_5"]);
    // The loop's finding names none of its three chairs.
    expect(r.healed).toEqual(["W_FURNITURE_OVERLAP undefined"]);
    expect(healedAmong(a, b)).toEqual([["W_FURNITURE_OVERLAP", ["chair_2", "chair_3", "chair_4"], 3]]);
  });

  it("leaves a statement with one successor its own when another could go elsewhere", () => {
    const both = [table(2000), table(3000)];
    const a = plan(...both, chairs("0,1000,2000"), chair(3000));
    const b = plan(...both, chairs("0,1000,3000"), chair(2000));
    expect(findings(a, b)).toEqual({ broke: [], healed: [], unchanged: findings(a, a).unchanged });
  });

  it("matches what each finding says, not the first one left", () => {
    const sofa = (x: number) => `furniture sofa at (${x},0) size 1000x500`;
    const same = (a: string, b: string) =>
      expect(findings(a, b)).toEqual({ broke: [], healed: [], unchanged: findings(a, a).unchanged });
    // One loop on a table and on a sofa: the statement that keeps most of it keeps the sofa.
    const both = [table(0), sofa(2000)];
    same(plan(...both, chairs("0,1000,2000")), plan(...both, chair(0), chairs("1000,2000")));
    // Two loops that each gave a piece to the second statement below, where only the sofa's chair stands on something.
    const far = [table(3000), sofa(12000)];
    same(
      plan(...far, chairs("0,1000,2000,3000"), chairs("10000,11000,12000,13000,14000")),
      plan(
        ...far,
        chairs("0,1000"),
        chairs("2000,12000"),
        chair(3000),
        chairs("10000,11000"),
        chair(13000),
        chair(14000),
      ),
    );
  });

  it("reads the largest loop split into single statements", () => {
    // 5,000 pieces, the most a plan can hold, in 2,500 overlapping pairs; then the same pieces drawn apart.
    const pairs = "for i in 0..2500 { for k in 0..2 { furniture chair at (i*1000 + k*100,0) size 500x500 } }";
    const singles = (step: number) =>
      plan(...Array.from({ length: 5000 }, (_, i) => chair(Math.floor(i / 2) * 1000 + (i % 2) * step)));
    const overlaps = (r: ReturnType<typeof findings>) => ({ ...r, broke: r.broke.length, healed: r.healed.length });
    expect(overlaps(findings(plan(pairs), singles(100)))).toEqual({ broke: 0, healed: 0, unchanged: 2500 });
    expect(overlaps(findings(plan(pairs), singles(500)))).toEqual({ broke: 0, healed: 2500, unchanged: 0 });
  }, 30_000);
});

suite("a loop split into a statement for each of its pieces, no two findings saying the same", () => {
  /** A row of beds, each short by a length of its own (with no `grid` to round them alike). */
  const bare = (...body: string[]) => plan(...body).replace("  grid 50\n", "");
  const loop = (n: number) => bare(`for i in 0..${n} { furniture bed at (i*2000,0) size (1000) x (1200+i) }`);
  const split = (n: number) =>
    bare(...Array.from({ length: n }, (_, i) => `furniture bed at (${i * 2000},0) size 1000x${1200 + i}`));
  /** How many findings are looked up by what they say while `impact` compares the two. */
  const lookups = (a: string, b: string): number => {
    let n = 0;
    const get = Map.prototype.get;
    Map.prototype.get = function (this: Map<unknown, unknown>, k: unknown) {
      if (typeof k === "string" && k.startsWith("lint\u0000")) n++;
      return get.call(this, k);
    };
    try {
      impact(a, b);
    } finally {
      Map.prototype.get = get;
    }
    return n;
  };

  it("follows each to its own piece, and looks each up as often however many there are", () => {
    const [few, many] = [40, 160];
    expect(findings(loop(many), split(many))).toEqual({ broke: [], healed: [], unchanged: many });
    expect(lookups(loop(many), split(many)) / many).toBeLessThan((1.5 * lookups(loop(few), split(few))) / few);
  });
});

suite("a labelled piece put where another was taken away", () => {
  const [A, B, C] = ['label "A"', 'label "B"', 'label "C"'];

  it("moved, and the other is the one that went", () => {
    expect(rows(plan(table(0, A), table(5000, B)), plan(table(0, B)))).toEqual([
      "table_1: moved 5000 mm left",
      "table_1: removed",
    ]);
    expect(rows(plan(table(0, B)), plan(table(0, A), table(5000, B)))).toEqual([
      "table_1: added",
      "table_2: moved 5000 mm right",
    ]);
  });

  it("each of a row that closed up moved", () => {
    expect(rows(plan(table(0, A), table(5000, B), table(9000, C)), plan(table(0, B), table(5000, C)))).toEqual([
      "table_1: moved 5000 mm left",
      "table_1: removed",
      "table_2: moved 4000 mm left",
    ]);
  });

  it("also when another was added elsewhere", () => {
    const old = plan(table(0, A), table(5000, B));
    expect(rows(old, plan(table(0, B), table(2000, 'label "D"', "700x700")))).toEqual([
      "table_1: moved 5000 mm left",
      "table_1: removed",
      "table_2: added",
    ]);
  });

  it("leaves the pairs of the pieces beside them as they are", () => {
    const old = plan(table(0, A), table(5000, B), table(9000, "", "1400x800"), table(12000, "", "1000x800"));
    expect(rows(old, plan(table(0, B), table(9000, "", "1000x800")))).toEqual([
      "table_1: moved 5000 mm left",
      "table_1: removed",
      "table_2: resized (1400 mm × 800 mm → 1000 mm × 800 mm)",
      "table_4: removed",
    ]);
  });

  it("is a label edited in place where every place is still taken", () => {
    const old = plan(table(0, A), table(5000, B));
    expect(rows(old, plan(table(0, B), table(5000, C)))).toEqual(["table_1: changed", "table_2: changed"]);
  });

  it("a label edited in place, or exchanged between two sizes, moved nothing", () => {
    const old = plan(table(0, A), table(5000, B, "1400x800"));
    expect(rows(old, plan(table(0, C), table(5000, B, "1400x800")))).toEqual(["table_1: changed"]);
    expect(rows(old, plan(table(0, B), table(5000, A, "1400x800")))).toEqual(["table_1: changed", "table_2: changed"]);
    // B's looks are not there either, so what stands in A's place is still A.
    expect(rows(old, plan(table(0, B)))).toEqual(["table_1: changed", "table_2: removed"]);
  });
});

suite("branches of the pairing", () => {
  it("a new automatic id spelled like an old written one is not that piece", () => {
    const old = plan(table(0, "", "800x800", "id=table_1 "), table(3000));
    expect(rows(old, plan(table(3000)))).toEqual(["table_1: removed"]);
    expect(rows(plan(table(3000)), old)).toEqual(["table_1: added"]);
  });

  it("pairs by looks and by place what the two do not dispute, when neither tells them all", () => {
    const old = plan(table(0), table(2000, "", "900x900"), table(4000, "", "950x950"), table(6000, "", "990x990"));
    const next = plan(table(0, "", "700x700"), table(2500, "", "900x900"), table(8000, "", "600x600"));
    expect(rows(old, next)).toEqual([
      "table_1: resized (800 mm × 800 mm → 700 mm × 700 mm)",
      "table_2: moved 500 mm right",
      "table_3: added",
      "table_3: removed",
      "table_4: removed",
    ]);
  });

  it("does not pair the last two when their labels differ, and does when one has none", () => {
    const old = plan(table(0, 'label "A"'));
    expect(rows(old, plan(table(3000, 'label "B"')))).toEqual(["table_1: added", "table_1: removed"]);
    expect(rows(old, plan(table(3000)))).toEqual(["table_1: moved 3000 mm right"]);
  });

  it("pairs within one placed instance, whatever the order they are placed in", () => {
    const part = `component c() {\n${table(0)}\n${table(3000)}\n}`;
    const [p, q] = ["place c() as p at (0,0)", "place c() as q at (0,5000) rotate 90"];
    expect(rows(plan(part, p, q), plan(part, q, p))).toEqual([]);
    expect(rows(plan(part, p, q), plan(part, q, "place c() as p at (100,0)"))).toEqual([
      "p.table_1: moved 100 mm right",
      "p.table_2: moved 100 mm right",
    ]);
    // Another instance's equal piece is no partner: p's went, r's came.
    expect(rows(plan(part, p), plan(part, "place c() as r at (0,0)"))).toEqual([
      "p.table_1: removed",
      "p.table_2: removed",
      "r.table_1: added",
      "r.table_2: added",
    ]);
  });
});
