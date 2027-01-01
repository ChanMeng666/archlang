/**
 * RM9.712 and RM9.897: the change report states what the two drafts settle, and keeps
 * `cannot determine` for what they do not. Every form runs in both directions, with a look-alike
 * that stays undecided.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { scaleSource } from "../src/cli/transform.js";
import { diffReport } from "../src/diff-report.js";
import { impactOf } from "../src/impact.js";
import { compile, describe, impact, makeVirtualWorld, renameOutcome } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const wing = "component wing(x) { furniture bed at (x,0) size 1500x2000 }";
const plan = (calls: string, definition = wing) => `plan "P" {\n  units mm\n  ${definition}\n  ${calls}\n}`;
const beds = (a: string, b: string): string[] => {
  const r = impact(a, b);
  expect(r.ok).toBe(true);
  const rows = r.changed.filter((c) => c.kind === "furniture");
  // `diff` prints the same rows.
  expect(diffReport(a, b).furniture.changed.map((c) => `${c.id} ${c.detail}`)).toEqual(
    rows.map((c) => `${c.id} ${c.detail}`),
  );
  return rows.map((c) => `${c.id} ${c.detail}`);
};
const unsure = (n: number, change = "added") => `bed_${n} ${change} (cannot determine whether this piece moved)`;
const undecided = (...ns: number[]) => ns.flatMap((n) => [unsure(n), unsure(n, "removed")]);
const moved =
  (by: number, ...ns: number[]) =>
  (way: string) =>
    ns.map((n) => `bed_${n} moved ${by} mm ${way}`);

const X = "let X = [0,3000,6000,9000]\n";
const Y = "let Y = [[0,1],[3000,2],[6000,3]]\n";

suite("RM9.897: an edit the drafts settle", () => {
  it.each<[string, string, string, (way: string) => string[]]>([
    ["one offset in the only such call", "let W = 1000\nwing(W+300)", "let W = 1000\nwing(W+500)", moved(200, 1)],
    ["an offset taken away", "let W = 9000\nwing(W-500)", "let W = 9000\nwing(W-300)", moved(200, 1)],
    [
      "one offset beside another call",
      "let W = 1000\nwing(W+300)\nwing(W+9000)",
      "let W = 1000\nwing(W+500)\nwing(W+9000)",
      moved(200, 1),
    ],
    [
      "one offset in a repeated call",
      "let W = 1000\nfor i in 0..3 { wing(3000*i+W+300) }",
      "let W = 1000\nfor i in 0..3 { wing(3000*i+W+500) }",
      moved(200, 1, 2, 3),
    ],
    [
      "a computed subscript",
      `${X}let D = 0\nfor i in 0..3 { wing(X[i+1]+D) }`,
      `${X}let D = 200\nfor i in 0..3 { wing(X[i+1]+D) }`,
      moved(200, 1, 2, 3),
    ],
    [
      "a column of a table",
      `${Y}let D = 0\nfor i in 0..3 { wing(Y[i][0]+D) }`,
      `${Y}let D = 200\nfor i in 0..3 { wing(Y[i][0]+D) }`,
      moved(200, 1, 2, 3),
    ],
    [
      "a computed subscript with a written offset",
      `${X}for i in 0..3 { wing(X[2-i]+300) }`,
      `${X}for i in 0..3 { wing(X[2-i]+500) }`,
      moved(200, 1, 2, 3),
    ],
    [
      "one number of the second of two loops",
      "for x in [0,3000] { wing(x) }\nfor x in [6000,9000] { wing(x) }",
      "for x in [0,3000] { wing(x) }\nfor x in [6000,9200] { wing(x) }",
      moved(200, 4),
    ],
    [
      "one number of the first of two loops on a storey",
      "level 1 { for x in [0,3000] { wing(x) }\nfor x in [6000,9000] { wing(x) } }",
      "level 1 { for x in [200,3000] { wing(x) }\nfor x in [6000,9000] { wing(x) } }",
      moved(200, 1),
    ],
  ])("%s", (_name, a, b, want) => {
    expect(beds(plan(a), plan(b))).toEqual(want("right"));
    expect(beds(plan(b), plan(a))).toEqual(want("left"));
  });

  it("reads the offset through a turned, reflected placement", () => {
    const flat = (d: number) =>
      plan("place flat() as u at (0,0) rotate 90 mirror x", `${wing}\ncomponent flat() { let W = 1000\nwing(W+${d}) }`);
    expect(beds(flat(300), flat(500))).toEqual(["u.bed_1 moved 200 mm up"]);
    expect(beds(flat(500), flat(300))).toEqual(["u.bed_1 moved 200 mm down"]);
  });
});

suite("RM9.897: a look-alike stays undecided", () => {
  it.each<[string, string, string, number[]]>([
    [
      "two offsets changed",
      "let W = 1000\nwing(W+300)\nwing(W+5000)",
      "let W = 1000\nwing(W+500)\nwing(W+5200)",
      [1, 2],
    ],
    ["two offsets in one call", "let W = 1000\nwing(W+300+10)", "let W = 1000\nwing(W+500+20)", [1]],
    ["the name changed too", "let W = 1000\nlet V = 1000\nwing(W+300)", "let W = 1000\nlet V = 1000\nwing(V+500)", [1]],
    ["the number is a factor", "let W = 1000\nwing(W*3)", "let W = 1000\nwing(W*4)", [1]],
    ["the number picks the entry", `${X}wing(X[0+1])`, `${X}wing(X[0+2])`, [1]],
    ["the number is an argument", "let at(i) = i * 3000\nwing(at(1))", "let at(i) = i * 3000\nwing(at(2))", [1]],
    [
      "the shift picks the entry",
      `${X}let D = 0\nfor i in 0..2 { wing(X[i+D]) }`,
      `${X}let D = 2\nfor i in 0..2 { wing(X[i+D]) }`,
      [1, 2],
    ],
    [
      "the table changed with the offset",
      `${Y}let D = 0\nfor i in 0..2 { wing(Y[i][0]+D) }`,
      `${Y.replace("3000", "4000")}let D = 200\nfor i in 0..2 { wing(Y[i][0]+D) }`,
      [1, 2],
    ],
    [
      "a number changed in each loop",
      "for x in [0,3000] { wing(x) }\nfor x in [6000,9000] { wing(x) }",
      "for x in [0,3200] { wing(x) }\nfor x in [6000,9200] { wing(x) }",
      [2, 4],
    ],
    ["two plain numbers, as a scale would leave them", "wing(3000)\nwing(5000)", "wing(3600)\nwing(6000)", [1, 2]],
  ])("%s", (_name, a, b, ns) => {
    expect(beds(plan(a), plan(b))).toEqual(undecided(...ns));
    expect(beds(plan(b), plan(a))).toEqual(undecided(...ns));
  });

  it("refuses a loop entry that another loop has as well, both ways", () => {
    const loops = (n: number) => plan(`for x in [0,5000] { wing(x) }\nfor x in [7000,${n}] { wing(x) }`);
    expect(beds(loops(9000), loops(5000))).toEqual(undecided(4));
    expect(beds(loops(5000), loops(9000))).toEqual(undecided(4));
  });
});

suite("RM9.897: a rewritten position function", () => {
  const row = (n: number, body: string) => plan(`let pos(i) = ${body}\nfor i in 0..${n} { wing(pos(i)) }`);
  it("follows each turn while the turns are the same", () => {
    expect(beds(row(3, "i * 3000"), row(3, "i * 3000 + 200"))).toEqual(moved(200, 1, 2, 3)("right"));
    expect(beds(row(3, "i * 3000 + 200"), row(3, "i * 3000"))).toEqual(moved(200, 1, 2, 3)("left"));
  });
  it("does not when a turn went too: the first bed may be the one taken away", () => {
    const [a, b] = [row(3, "i * 3000"), row(2, "(i + 1) * 3000 + 200")];
    expect(beds(a, b)).toEqual([...undecided(1, 2), unsure(3, "removed")]);
    expect(beds(b, a)).toEqual([...undecided(1, 2), unsure(3)]);
  });
  it("sees the rewritten function behind a name, and one function behind another", () => {
    const via = (n: number, body: string) =>
      plan(`let base(i) = ${body}\nlet pos(i) = base(i)\nfor i in 0..${n} { let p = pos(i)\nwing(p) }`);
    expect(beds(via(2, "i * 3000"), via(1, "i * 3000 + 200"))).toEqual([...undecided(1), unsure(2, "removed")]);
    expect(beds(via(1, "i * 3000 + 200"), via(2, "i * 3000"))).toEqual([...undecided(1), unsure(2)]);
  });
  // [what was rewritten, the definitions and the call before, and after]
  it.each<[string, [string, string], [string, string]]>([
    ["a number of the call", [wing, "wing(i*3000+300)"], [wing, "wing(i*3000+3500)"]],
    ["a number beside a subscript", [`${wing}\n${X}`, "wing(X[i]+300)"], [`${wing}\n${X}`, "wing(X[i]+3500)"]],
    [
      "a function the component calls",
      ["let pos(i) = i * 3000\ncomponent wing(i) { furniture bed at (pos(i),0) size 1500x2000 }", "wing(i)"],
      ["let pos(i) = (i+1) * 3000 + 200\ncomponent wing(i) { furniture bed at (pos(i),0) size 1500x2000 }", "wing(i)"],
    ],
    [
      "a `let` in the component",
      ["component wing(x) { let p = x + 100\nfurniture bed at (p,0) size 1500x2000 }", "wing(i*3000)"],
      ["component wing(x) { let p = x + 3300\nfurniture bed at (p,0) size 1500x2000 }", "wing(i*3000)"],
    ],
    [
      "the statement in the component",
      [wing, "wing(i*3000)"],
      ["component wing(x) { furniture bed at (x+3200,0) size 1500x2000 }", "wing(i*3000)"],
    ],
  ])("does not follow a turn when %s was rewritten and a turn went, both ways", (_what, before, after) => {
    const src = (n: number, [definition, call]: [string, string]) => plan(`for i in 0..${n} { ${call} }`, definition);
    expect(beds(src(3, before), src(2, after))).toEqual([...undecided(1, 2), unsure(3, "removed")]);
    expect(beds(src(2, after), src(3, before))).toEqual([...undecided(1, 2), unsure(3)]);
    // With every turn still there, each is followed.
    const all = beds(src(3, before), src(3, after));
    expect(all).toHaveLength(3);
    for (const row of all) expect(row).toMatch(/moved 3200 mm right/);
  });
  it("reads a `let` made in the turn as it reads the function", () => {
    const local = (n: number, body: string) => plan(`for i in 0..${n} { let p = ${body}\nlet q = p\nwing(q) }`);
    expect(beds(local(2, "i * 3000"), local(1, "(i + 1) * 3000 + 200"))).toEqual([
      ...undecided(1),
      unsure(2, "removed"),
    ]);
    expect(beds(local(1, "(i + 1) * 3000 + 200"), local(2, "i * 3000"))).toEqual([...undecided(1), unsure(2)]);
    expect(beds(local(2, "i * 3000"), local(2, "i * 3000 + 200"))).toEqual(moved(200, 1, 2)("right"));
  });
  it("still follows a call written outside the loop", () => {
    const beside = (n: number, body: string) =>
      plan(`let pos(i) = ${body}\nwing(pos(9))\nfor i in 0..${n} { wing(i * 3000) }`);
    expect(beds(beside(3, "i * 3000"), beside(2, "i * 3000 + 200"))).toEqual([
      ...moved(200, 1)("right"),
      "bed_4 removed",
    ]);
  });
  it("keeps the turn when the function stayed as it was", () => {
    expect(beds(row(3, "i * 3000"), row(2, "i * 3000"))).toEqual(["bed_3 removed"]);
    expect(beds(row(2, "i * 3000"), row(3, "i * 3000"))).toEqual(["bed_3 added"]);
  });
});

suite("RM9.897: a name from outside the loop, which also lost a turn", () => {
  // [how the offset reaches the call, the plan by its value and the number of turns]
  it.each<[string, (w: number, n: number) => string]>([
    ["itself", (w, n) => `let W = ${w}\nfor i in 0..${n} { wing(i*3000+W) }`],
    ["behind other names", (w, n) => `let A = ${w}\nlet B = A + 0\nlet W = B\nfor i in 0..${n} { wing(i*3000+W) }`],
    ["in a function", (w, n) => `let W = ${w}\nlet pos(i) = i*3000 + W\nfor i in 0..${n} { wing(pos(i)) }`],
    ["in a `let` of the turn", (w, n) => `let W = ${w}\nfor i in 0..${n} { let p = i*3000 + W\nwing(p) }`],
    ["as a number made in the turn", (w, n) => `for i in 0..${n} { let d = ${w}\nwing(i*3000+d) }`],
    ["beside a subscript", (w, n) => `${X}let W = ${w}\nfor i in 0..${n} { wing(X[i]+W) }`],
    ["on an upper storey", (w, n) => `let W = ${w}\nlevel 2 { for i in 0..${n} { wing(i*3000+W) } }`],
  ])("does not follow the turns when the offset comes %s, both ways", (_how, body) => {
    const src = (w: number, n: number) => plan(body(w, n));
    expect(beds(src(300, 3), src(3500, 2))).toEqual([...undecided(1, 2), unsure(3, "removed")]);
    expect(beds(src(3500, 2), src(300, 3))).toEqual([...undecided(1, 2), unsure(3)]);
    // The turns as they were: each is followed.
    expect(beds(src(300, 3), src(3500, 3))).toEqual(moved(3200, 1, 2, 3)("right"));
    expect(beds(src(3500, 3), src(300, 3))).toEqual(moved(3200, 1, 2, 3)("left"));
    // A turn less and the offset as it was: the others stand where they stood.
    expect(beds(src(300, 3), src(300, 2))).toEqual(["bed_3 removed"]);
    expect(beds(src(300, 2), src(300, 3))).toEqual(["bed_3 added"]);
  });

  it("reads an imported function, a name the component reads and a parameter round the loop", () => {
    const both = (src: (w: number, n: number) => [string, Record<string, string>], id = "bed_") => {
      const rows = (x: [string, Record<string, string>], y: [string, Record<string, string>]) => {
        const r = impact(x[0], y[0], { beforeWorld: makeVirtualWorld(x[1]), world: makeVirtualWorld(y[1]) });
        expect(r.ok).toBe(true);
        return r.changed.filter((c) => c.kind === "furniture").map((c) => `${c.id} ${c.detail}`.replace(id, "bed_"));
      };
      expect(rows(src(300, 3), src(3500, 2))).toEqual([...undecided(1, 2), unsure(3, "removed")]);
      expect(rows(src(3500, 2), src(300, 3))).toEqual([...undecided(1, 2), unsure(3)]);
      expect(rows(src(300, 3), src(3500, 3))).toEqual(moved(3200, 1, 2, 3)("right"));
      expect(rows(src(3500, 3), src(300, 3))).toEqual(moved(3200, 1, 2, 3)("left"));
    };
    both((w, n) => [
      `plan "P" {\n import "beds.arch": wing\n for i in 0..${n} { wing(i*3000) }\n}`,
      {
        "beds.arch": `plan "B" {\n let W = ${w}\n component wing(x) { furniture bed at (x+W,0) size 1500x2000 }\n}`,
      },
    ]);
    both((w, n) => [
      `plan "P" {\n import "row.arch" as row\n row()\n}`,
      { "row.arch": `plan "R" {\n ${wing}\n let W = ${w}\n for i in 0..${n} { wing(i*3000+W) }\n}` },
    ]);
    both((w, n) => [
      plan(
        `for i in 0..${n} { wing(i*3000) }`,
        `let W = ${w}\ncomponent wing(x) { furniture bed at (x+W,0) size 1500x2000 }`,
      ),
      {},
    ]);
    both((w, n) => [
      plan(`let W = ${w}\nrow(W)`, `${wing}\ncomponent row(w) { for i in 0..${n} { wing(i*3000+w) } }`),
      {},
    ]);
    both(
      (w, n) => [
        plan(
          `let W = ${w}\nplace row(W) as u at (0,0)`,
          `${wing}\ncomponent row(w) { for i in 0..${n} { wing(i*3000+w) } }`,
        ),
        {},
      ],
      "u.bed_",
    );
  });

  it("follows the turns when one edit changed the count and the pitch", () => {
    const row = (n: number, w = 12000) =>
      plan(`let W = ${w}\nlet N = ${n}\nlet P = W / N\nfor i in 0..N { wing(i*P) }`);
    expect(beds(row(3), row(4))).toEqual(["bed_2 moved 1000 mm left", "bed_3 moved 2000 mm left", "bed_4 added"]);
    expect(beds(row(4), row(3))).toEqual(["bed_2 moved 1000 mm right", "bed_3 moved 2000 mm right", "bed_4 removed"]);
    // Two edits: the pitch was written apart from the count.
    expect(beds(row(3), row(4, 24000))).toEqual([...undecided(2, 3), unsure(4)]);
    expect(beds(row(4, 24000), row(3))).toEqual([...undecided(2, 3), unsure(4, "removed")]);
    // One word changed here, and the module beside it as well.
    const files = (w: number, n: number) =>
      [
        `plan "P" {\n import "b.arch": wing\n for i in 0..${n} { wing(i*3000) }\n}`,
        makeVirtualWorld({
          "b.arch": `plan "B" {\n let W = ${w}\n component wing(x) { furniture bed at (x+W,0) size 1500x2000 }\n}`,
        }),
      ] as const;
    const [[a, beforeWorld], [b, world]] = [files(300, 3), files(3500, 2)];
    expect(impact(a, b, { beforeWorld, world }).changed.map((c) => `${c.id} ${c.detail}`)).toEqual([
      ...undecided(1, 2),
      unsure(3, "removed"),
    ]);
  });

  // `far` in one draft is what `near` was in the other, and the loop lost a turn.
  it.each<[string, (far: boolean, n: number) => string]>([
    ["a switch", (f, n) => `let far = ${f}\nfor i in 0..${n} { wing(i*3000 + if far {3500} else {300}) }`],
    [
      "a switch behind a function",
      (f, n) => `let far = ${f}\nlet pos(i) = i*3000 + if far {3500} else {300}\nfor i in 0..${n} { wing(pos(i)) }`,
    ],
    [
      "a word",
      (f, n) =>
        `let side = "${f ? "far" : "near"}"\nfor i in 0..${n} { wing(i*3000 + if side == "far" {3500} else {300}) }`,
    ],
    [
      "the length of a list",
      (f, n) => `let L = [${f ? "1,2,3" : "1,2"}]\nfor i in 0..${n} { wing(i*3000 + len(L)*3200 - 6100) }`,
    ],
    [
      "a name assigned again",
      (f, n) => `let far = ${f}\nlet W = 300\nif far { W = W + 3200 }\nfor i in 0..${n} { wing(i*3000+W) }`,
    ],
    [
      "a name a loop added to",
      (f, n) => `let K = ${f ? 35 : 3}\nlet W = 0\nfor k in 0..K { W = W + 100 }\nfor i in 0..${n} { wing(i*3000+W) }`,
    ],
    [
      "a name read before it was assigned again",
      (f, n) => `let W = ${f ? 3500 : 300}\nlet pos(i) = i*3000 + W\nW = 0\nfor i in 0..${n} { wing(pos(i)) }`,
    ],
    [
      "one function or another",
      (f, n) =>
        `let far = ${f}\nlet a(i) = i*3000+300\nlet b(i) = i*3000+3500\nlet pos = a\nif far { pos = b }\nfor i in 0..${n} { wing(pos(i)) }`,
    ],
    [
      "a name of the turn a loop added to",
      (f, n) => `let K = ${f ? 35 : 3}\nfor i in 0..${n} { let d = 0\nfor k in 0..K { d = d + 100 }\nwing(i*3000+d) }`,
    ],
    [
      "the item of a loop inside",
      (f, n) => `let W = ${f ? 3500 : 300}\nfor i in 0..${n} { for w in [W] { wing(i*3000+w) } }`,
    ],
  ])("does not follow the turns when the offset hangs on %s, both ways", (_how, body) => {
    const src = (far: boolean, n: number) => plan(body(far, n));
    expect(beds(src(false, 3), src(true, 2))).toEqual([...undecided(1, 2), unsure(3, "removed")]);
    expect(beds(src(true, 2), src(false, 3))).toEqual([...undecided(1, 2), unsure(3)]);
    expect(beds(src(false, 3), src(true, 3))).toEqual(moved(3200, 1, 2, 3)("right"));
    expect(beds(src(true, 3), src(false, 3))).toEqual(moved(3200, 1, 2, 3)("left"));
    expect(beds(src(false, 3), src(false, 2))).toEqual(["bed_3 removed"]);
    expect(beds(src(false, 2), src(false, 3))).toEqual(["bed_3 added"]);
  });

  it("still follows a position the turns add up, when only their number changed", () => {
    const sum = (d: number, n: number) => plan(`let x = 0\nfor i in 0..${n} { wing(x)\nx = x + ${d} }`);
    expect(beds(sum(3000, 3), sum(3000, 2))).toEqual(["bed_3 removed"]);
    expect(beds(sum(3000, 2), sum(3000, 3))).toEqual(["bed_3 added"]);
  });

  suite("one word changed, and the imported file read the same", () => {
    const module = (pitch = "") =>
      `plan "B" {\n component wing(x) { furniture bed at (x${pitch},0) size 1500x2000 }\n}`;
    const main = (n: number) =>
      `plan "P" {\n units mm\n import "b.arch": wing\n let N = ${n}\n let P = 12000 / N\n for i in 0..N { wing(i*P) }\n}`;
    const followed = ["bed_2 moved 1000 mm left", "bed_3 moved 2000 mm left", "bed_4 added"];
    const other = [...undecided(1, 2, 3), unsure(4)];
    const rows = (changed: readonly { name: string; detail: string }[]) => changed.map((c) => `${c.name} ${c.detail}`);
    const world = (text: string) => makeVirtualWorld({ "b.arch": text });

    it("by impact(), with one World or two", () => {
      const of = (opts: object) => rows(impact(main(3), main(4), opts).changed);
      expect(of({ world: world(module()) })).toEqual(followed);
      expect(of({ beforeWorld: world(module()), world: world(module()) })).toEqual(followed);
      expect(of({ beforeWorld: world(module()), world: world(module("+500")) })).toEqual(other);
    });

    it("by diffReport()", () => {
      const of = (opts: object) => rows(diffReport(main(3), main(4), opts).furniture.changed);
      expect(of({ world: world(module()) })).toEqual(followed);
      expect(of({ beforeWorld: world(module()), world: world(module()) })).toEqual(followed);
      expect(of({ beforeWorld: world(module()), world: world(module("+500")) })).toEqual(other);
    });

    it("by `impact --against` and `diff`, each file with the module beside it", async () => {
      const cwd = mkdtempSync(join(tmpdir(), "archlang-one-word-"));
      try {
        for (const [dir, n, text] of [
          ["old", 3, module()],
          ["new", 4, module()],
          ["moved", 4, module("+500")],
        ] as const) {
          mkdirSync(join(cwd, dir));
          writeFileSync(join(cwd, dir, "b.arch"), text);
          writeFileSync(join(cwd, dir, "main.arch"), main(n));
        }
        const run = async (...args: string[]) => JSON.parse((await runArch([...args, "--json"], { cwd })).stdout);
        for (const [dir, expected] of [
          ["new", followed],
          ["moved", other],
        ] as const) {
          const [a, b] = ["old/main.arch", `${dir}/main.arch`];
          expect(rows((await run("impact", b, "--against", a)).changed)).toEqual(expected);
          expect(rows((await run("diff", a, b)).furniture.changed)).toEqual(expected);
        }
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    });
  });

  it("knows the turns of a list written out behind a name or a parameter, or with sums in it", () => {
    const followed = [...moved(200, 1, 2)("right"), "bed_3 removed"];
    const row = `${wing}\ncomponent row(xs, w) { for x in xs { wing(x+w) } }`;
    const forms: ((w: number, last: boolean) => string)[] = [
      (w, l) => plan(`let W = ${w}\nlet XS = [0,3000${l ? ",6000" : ""}]\nlet YS = XS\nfor x in YS { wing(x+W) }`),
      (w, l) => plan(`let W = ${w}\nlet XS = [0,3000${l ? ",6000" : ""}]\nrow(XS, W)`, row),
      (w, l) => plan(`let W = ${w}\nlet B = 6000\nfor x in [0,B/2${l ? ",B" : ""}] { wing(x+W) }`),
      (w, l) => plan(`let W = ${w}\nlet B = 6000\nlet XS = [0,B/2${l ? ",B*1" : ""}]\nfor x in XS { wing(x+W) }`),
    ];
    for (const src of forms) {
      expect(beds(src(300, true), src(500, false))).toEqual(followed);
      expect(beds(src(500, false), src(300, true))).toEqual([...moved(200, 1, 2)("left"), "bed_3 added"]);
    }
    // Written in the call itself, the list makes it another call.
    const inCall = (w: number, xs: string) => plan(`let W = ${w}\nrow([${xs}], W)`, row);
    expect(beds(inCall(300, "0,3000,6000"), inCall(500, "0,3000"))).toEqual([...undecided(1, 2), unsure(3, "removed")]);
    // Two entries that give one number in turn are two entries.
    for (const item of ["A*1,B*1", "A,B"]) {
      const list = (w: number, a: number, b: number, xs: string) =>
        plan(`let W = ${w}\nlet A = ${a}\nlet B = ${b}\nlet XS = [${xs}]\nfor x in XS { wing(x+W) }`);
      const only = item.split(",")[1]!;
      expect(beds(list(300, 3000, 6000, item), list(500, 0, 3000, only)).join()).not.toContain("moved 200");
    }
  });

  it("still follows what does not hang on the turn", () => {
    // Written out, the item taken away is the one that is gone.
    const items = (w: number, xs: string) => plan(`let W = ${w}\nfor x in [${xs}] { wing(x+W) }`);
    expect(beds(items(300, "0,3000,6000"), items(500, "0,3000"))).toEqual([
      ...moved(200, 1, 2)("right"),
      "bed_3 removed",
    ]);
    const named = (w: number, xs: string) => plan(`let W = ${w}\nlet XS = [${xs}]\nfor x in XS { wing(x+W) }`);
    expect(beds(named(300, "0,3000,6000"), named(500, "0,3000"))).toEqual([
      ...moved(200, 1, 2)("right"),
      "bed_3 removed",
    ]);
    // A call beside the loop, a loop that kept its turns, and a list that lost an item round one.
    const beside = (w: number, n: number) =>
      plan(`let W = ${w}\nwing(W+20000)\nfor i in 0..${n} { wing(i*3000) }\nfor k in 0..1 { wing(k*3000+W+40000) }`);
    expect(beds(beside(300, 2), beside(500, 1))).toEqual([
      ...moved(200, 1)("right"),
      "bed_3 moved 200 mm right (previously bed_4)",
      "bed_3 removed",
    ]);
    const round = (w: number, ys: string) =>
      plan(`let W = ${w}\nfor y in [${ys}] { for i in 0..2 { wing(y+i*3000+W) } }`);
    expect(beds(round(300, "0,20000"), round(500, "0"))).toEqual([
      ...moved(200, 1, 2)("right"),
      "bed_3 removed",
      "bed_4 removed",
    ]);
    // Only its size follows the name.
    const size = (s: number, n: number) =>
      plan(
        `let S = ${s}\nfor i in 0..${n} { wing(i*3000) }`,
        `component wing(x) { furniture bed at (x,0) size S x 2000 }`,
      );
    expect(beds(size(1500, 2), size(1600, 1)).join()).not.toContain("cannot determine");
  });
});

suite("RM9.897: a proven rewrite of the numbers", () => {
  it.each([
    ["called twice", "wing(3000)\nwing(5000)"],
    ["written twice", "furniture bed at (3000,0) size 1500x2000\nfurniture bed at (5000,0) size 1500x2000"],
    [
      "on an upper storey",
      "level 2 { furniture bed at (3000,0) size 1500x2000\nfurniture bed at (5000,0) size 1500x2000 }",
    ],
  ])("names where every bed %s went, both ways", (_name, body) => {
    const a = plan(body);
    const draft = scaleSource(a, "1.2");
    if (!draft.ok) throw new Error(draft.error);
    const rows = (x: string, y: string) =>
      impactOf(x, y, { numbersOnly: true }).changed.map((c) => `${c.id} ${c.detail}`);
    expect(rows(a, draft.source)).toEqual(["bed_1 moved 600 mm right", "bed_2 moved 1000 mm right"]);
    expect(rows(draft.source, a)).toEqual(["bed_1 moved 600 mm left", "bed_2 moved 1000 mm left"]);
  });
  it("is what `transform --scale` reports, and a hand edit to the same text does not", async () => {
    const a = plan("wing(3000)\nwing(5000)");
    const r = JSON.parse((await runArch(["transform", "-", "--scale", "1.2", "--json"], { input: a })).stdout);
    expect(r.ok).toBe(true);
    expect(r.impact.changed.map((c: { detail: string }) => c.detail)).toEqual([
      "moved 600 mm right",
      "moved 1000 mm right",
    ]);
    expect(beds(a, r.source)).toEqual(undecided(1, 2));
  });
  it("falls back to the evidence when the two hold other pieces", () => {
    const r = impactOf(plan("wing(3000)\nwing(5000)"), plan("wing(3600)"), { numbersOnly: true });
    expect(r.changed.map((c) => `${c.id} ${c.detail}`)).toEqual([...undecided(1), unsure(2, "removed")]);
  });
});

suite("RM9.712: a room named like an outdoor or position word", () => {
  const pair = (w: number, id = "exterior", tail = "") =>
    `plan "Pair" {\n room id=${id} at (0,0) size ${w}x3000\n room id=b right-of ${id} size 3000x3000\n walls from rooms exterior 200 partition 100\n${tail}}`;

  it("keeps the room's dependants in `depends` and explains their move", () => {
    const row = (src: string, id: string) =>
      describe(src, { facts: ["depends"] }).depends!.elements.find((e) => e.id === id)!;
    expect(row(pair(3000), "b").on).toEqual(["exterior"]);
    for (const [from, to] of [
      [3000, 3400],
      [3400, 3000],
    ] as const) {
      const b = impact(pair(from), pair(to)).changed.find((c) => c.id === "b");
      expect(b).toMatchObject({ root: "edited", why: [{ via: "on", name: "exterior", change: "resized" }] });
    }
    // The ring itself is still never in `on`: only its own row and `hostWallId` name it.
    const ring = pair(3000, "a", " window on exterior at 800 width 600\n dim radius x1\n").replace(
      " dim radius x1\n",
      "",
    );
    expect(row(ring, "window_1")).toMatchObject({ on: [], hostWallId: "exterior" });
    const both = pair(3000, "exterior", " window on exterior at 800 width 600\n window on exterior.top width 600\n");
    expect(row(both, "window_1")).toMatchObject({ on: [], hostWallId: "exterior" });
    expect(row(both, "window_2")).toMatchObject({ on: ["exterior"], hostWallId: "exterior" });
  });

  it("follows a window on the room's own edge to the room and to the ring", () => {
    const edge = (w: number) => pair(w, "exterior", " window on exterior.top width 600\n");
    const w = impact(edge(3000), edge(3400)).changed.find((c) => c.id === "window_1");
    expect(w).toMatchObject({ root: "edited", why: [{ via: "on", name: "exterior", change: "resized" }] });
  });

  it("counts the unchanged shell beside a room that takes its name", () => {
    const one = (id: string) =>
      `plan "Box" {\n room id=${id} at (0,0) size 3000x3000\n walls from rooms exterior 200 partition 100\n}`;
    for (const [a, b] of [
      ["a", "exterior"],
      ["exterior", "a"],
    ] as const)
      expect(diffReport(one(a), one(b)).walls).toEqual({ changed: [], unchanged: 1 });
  });

  const apply = (src: string, at: number, to: string) => {
    const r = renameOutcome(src, at, to);
    if (!r || "refused" in r) return r;
    return [...r.edits]
      .sort((p, q) => q.span.start - p.span.start)
      .reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
  };
  const forms: [string, string, (id: string) => string][] = [
    ["center", "at center", (id) => `window on ${id}.top at center width 800`],
    ["end", "from end", (id) => `window on ${id}.top at 800 from end width 800`],
    ["start", "from start", (id) => `window on ${id}.bottom at 800 from start width 800`],
    ["from", "the word from", (id) => `window on ${id}.top at 800 from ${id}.left width 800`],
    ["at", "the word at", (id) => `window on ${id}.top at 800 from end width 800`],
    ["center", "a cased opening's twin edge", (id) => `opening on ${id}.left at center width 800`],
    [
      "corner",
      "at corner",
      (id) => `window on ${id}.top at corner ${id}.left width 800\n window on ${id}.left at corner ${id}.top width 800`,
    ],
  ];
  it.each(forms)("renames a room called `%s` beside `%s`, both ways", (word, _what, body) => {
    const src = (id: string) =>
      `plan "Box" {\n room id=${id} at (0,0) size 3000x3000\n walls from rooms exterior 200 partition 100\n ${body(id)}\n}`;
    for (const [from, to] of [
      [word, "zz"],
      ["zz", word],
    ] as const) {
      const s = src(from);
      expect(compile(s).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      // From the declaration and from the use.
      expect(apply(s, s.indexOf("id=") + 3, to)).toBe(src(to));
      expect(apply(s, s.lastIndexOf(`${from}.`), to)).toBe(src(to));
    }
  });
  it("still refuses a name that would capture another reference", () => {
    const s = `plan "Box" {\n room id=center at (0,0) size 3000x3000\n room id=end at (3000,0) size 3000x3000\n walls from rooms exterior 200 partition 100\n window on center.top at 800 from end width 800\n}`;
    expect(apply(s, s.indexOf("id=") + 3, "end")).toEqual({ refused: '"end" is already declared in the same scope' });
  });
});

suite("RM9.712: a room whose walls changed and whose outline did not", () => {
  const step = (w: number, t = 300) =>
    `plan "Step" {\n room id=a at (0,0) size ${w}x3000\n room id=b below a size 5000x3000\n walls from rooms exterior ${t} partition 100\n}`;
  const line = "  room b 12.96 m² → 13.16 m² (+0.2 m²)";

  it("states the net area beside the rows, in `impact` and `diff`, both ways", () => {
    const [x, y] = [step(3000), step(5000)];
    const r = impact(x, y);
    const want = [{ name: "b", id: "b", net_area_m2: { before: 12.96, after: 13.16, delta: 0.2 } }];
    expect(r.net_areas).toEqual(want);
    expect(diffReport(x, y).net_areas).toEqual(want);
    expect(r.changed.map((c) => c.id)).not.toContain("b");
    expect(r.held.map((h) => h.id)).toContain("b");
    for (const s of [r.summary, diffReport(x, y).summary]) {
      const k = s.indexOf("Net area changed, outline the same (1):");
      expect(s[k + 1]).toBe(line);
    }
    // The rows and this list account for the whole change of the net total.
    const sum = [...r.changed, ...r.net_areas!].reduce((n, c) => n + (c.net_area_m2?.delta ?? 0), 0);
    expect(sum).toBeCloseTo(r.totals!.net_area_m2!.delta, 9);
    expect(impact(y, x).net_areas).toEqual([
      { name: "b", id: "b", net_area_m2: { before: 13.16, after: 12.96, delta: -0.2 } },
    ]);
    expect(impact(y, x).summary).toContain("  room b 13.16 m² → 12.96 m² (-0.2 m²)");
  });
  it("gives an upper storey its own list, and no list where nothing changed", () => {
    const two = (t: number) =>
      `plan "T" {\n level 1 { room id=g at (0,0) size 3000x3000\n walls from rooms exterior 300 partition 100 }\n level 2 { room id=u at (0,0) size 3000x3000\n walls from rooms exterior ${t} partition 100 }\n}`;
    const r = impact(two(300), two(200));
    expect(r).not.toHaveProperty("net_areas");
    expect(r.other_storeys).toMatchObject([{ level: 2, net_areas: [{ id: "u" }] }]);
    expect(diffReport(two(300), two(200)).other_storeys).toMatchObject([{ level: 2, net_areas: [{ id: "u" }] }]);
    expect(r.summary).toContain("Net area changed on level 2, outline the same (1):");
    expect(diffReport(two(300), two(200)).summary).toContain("  Net area changed, outline the same (1):");
  });
  it("leaves a room that moved within the 10 mm tolerance to its own row", () => {
    const r = impact(step(3000).replace("size 5000x3000", "size 5000x3008"), step(3000));
    expect(r.changed.map((c) => c.id)).toEqual(["b"]);
    expect(r).not.toHaveProperty("net_areas");
  });
  it("has no entry for a room with its own row, or one that only looks affected", () => {
    const moved = (x: number, t: number) =>
      `plan "M" {\n room id=a at (${x},0) size 3000x3000\n walls from rooms exterior ${t} partition 100\n}`;
    expect(impact(moved(0, 300), moved(500, 200))).not.toHaveProperty("net_areas");
    // The wall moved along its own line: the floor it covers in the room is the same.
    const wall = (x: number) =>
      `plan "W" {\n room id=a at (0,0) size 6000x3000\n wall partition thickness 100 { (${x},0) (${x},3000) }\n}`;
    const r = impact(wall(2000), wall(4000));
    expect(r.changed).toHaveLength(1);
    expect(r).not.toHaveProperty("net_areas");
  });
});
