/** `describe(src, { sources: true })` / `describe --sources` (RM9.1033): each element with the span and the file of the text that wrote it. */

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  DESCRIBE_FACTS,
  describe,
  describeKeys,
  type ElementSource,
  planToJson,
  type SceneSummary,
} from "../src/index.js";
import { describeWithoutClearHeights } from "../src/describe.js";
import { makeVirtualWorld } from "../src/world.js";
import { runArch } from "./helpers/cli.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";

const memo = new Map<string, SceneSummary>();
/** An example described with its sources, once for the two sweeps that read it. */
const asked = (rel: string): SceneSummary => {
  const s = memo.get(rel) ?? describe(EXAMPLE_FILES[rel]!, { sources: true, world: EXAMPLES_WORLD });
  memo.set(rel, s);
  return s;
};
const storeysOf = (s: SceneSummary) => s.levels ?? [s];
const textOf = (
  files: Record<string, string>,
  main: string,
  r: { span?: { start: number; end: number }; file?: string },
) => (r.file === undefined ? main : files[r.file]!).slice(r.span!.start, r.span!.end);
const read = (src: string, files: Record<string, string> = {}) => {
  const s = describe(src, { sources: true, world: makeVirtualWorld(files) });
  expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const row = (id: string, level?: number): ElementSource =>
    (level === undefined ? s : s.levels!.find((l) => l.level === level)!).sources!.elements.find((e) => e.id === id)!;
  return { s, row, text: (r: Parameters<typeof textOf>[2]) => textOf(files, src, r) };
};

suite("the default is unchanged", () => {
  it("asking only adds `sources`, over every second example", () => {
    for (const [rel, src] of Object.entries(EXAMPLE_FILES).filter((_, i) => i % 2 === 0)) {
      const opts = { world: EXAMPLES_WORLD };
      const plain = JSON.stringify(describe(src, opts));
      expect(plain, rel).not.toContain('"sources":');
      const s = structuredClone(asked(rel));
      delete s.sources;
      for (const l of s.levels ?? []) delete l.sources;
      expect(JSON.stringify(s), rel).toBe(plain);
    }
  }, 60_000);

  it("the playground's build, which has no reader of them, refuses to be asked", () => {
    const opts = { sources: true } as unknown as Parameters<typeof describeWithoutClearHeights>[1];
    expect(() => describeWithoutClearHeights("", opts)).toThrow(/no reader of sources/);
  });

  it("is the same whether or not `provenance` is asked for beside it", () => {
    const src = EXAMPLE_FILES["two-storey.arch"]!;
    expect(describe(src, { sources: false })).toEqual(describe(src));
    const both = describe(src, { sources: true, facts: DESCRIBE_FACTS, world: EXAMPLES_WORLD });
    expect(both.sources).toEqual(describe(src, { sources: true, world: EXAMPLES_WORLD }).sources);
    expect(both.provenance).toEqual(describe(src, { facts: ["provenance"], world: EXAMPLES_WORLD }).provenance);
  });
});

suite("over every example the span holds the statement, in the file it names", () => {
  it("starts with the element's own word and writes its id", () => {
    const seen = { statement: 0, strip: 0, "open-between": 0, imported: 0, ids: 0, placed: 0, derived: 0 };
    for (const [rel, src] of Object.entries(EXAMPLE_FILES)) {
      const s = asked(rel);
      if (!s.ok) continue;
      for (const l of storeysOf(s)) {
        const lists = [l.rooms, l.doors, l.windows, l.openings, l.furniture];
        const ids = new Set(l.sources!.elements.map((e) => e.id));
        for (const e of lists.flat()) expect(ids.has(e.id), `${rel} ${e.id} has a row`).toBe(true);
        for (const e of l.sources!.elements) {
          const where = `${rel} ${e.kind} ${e.id}`;
          expect(e.written_as, where).not.toBe("unknown");
          const text = textOf(EXAMPLE_FILES, src, e);
          const words = { statement: [e.kind], strip: ["room"], "open-between": ["open"], unknown: [] }[e.written_as!];
          expect(words, `${where}: ${text}`).toContain(/^\w+/.exec(text)![0]);
          seen[e.written_as as "strip"]++;
          if (e.file !== undefined) seen.imported++;
          const id = /\bid\s*=\s*(\w+)/.exec(text)?.[1];
          if (id !== undefined) {
            seen.ids++;
            expect(e.id.split(".").at(-1), where).toBe(id);
          }
          if (e.placement) {
            seen.placed++;
            expect(textOf(EXAMPLE_FILES, src, { file: e.file, span: e.placement }), where).toMatch(
              /^(at|on|in|between|against)\b/,
            );
            expect(e.placement.start).toBeGreaterThan(e.span!.start);
            expect(e.placement.end).toBeLessThanOrEqual(e.span!.end);
          }
        }
        for (const w of l.sources!.derived_walls) {
          seen.derived++;
          expect(textOf(EXAMPLE_FILES, src, w), `${rel} ${w.name}`).toMatch(/^walls\s+from\s+rooms/);
        }
        for (const i of l.sources!.instances ?? [])
          expect(textOf(EXAMPLE_FILES, src, i), `${rel} ${i.name}`).toMatch(/^(place\b|\w+\s*\()/);
      }
    }
    expect(seen.statement).toBeGreaterThan(1000);
    expect(seen.ids).toBeGreaterThan(300);
    expect(seen.placed).toBeGreaterThan(300);
    for (const k of ["strip", "open-between", "imported", "derived"] as const) expect(seen[k], k).toBeGreaterThan(0);
  }, 60_000);
});

suite("generated elements", () => {
  it("a loop's copies share one statement and say so", () => {
    const { s, row, text } = read(`plan "L" {
      room id=r at (0,0) size 9000x4000 label ""
      for i in 0..3 { column at (1000 + i * 2000, 1000) size 300x300 }
      furniture id=one chair at (500,3000) size 400x400
    }`);
    const cols = s.sources!.elements.filter((e) => e.kind === "column");
    expect(cols).toHaveLength(3);
    for (const c of cols) {
      expect(c).toEqual({ ...cols[0], id: c.id });
      expect(c.repeats).toBe(true);
      expect(text(c)).toBe("column at (1000 + i * 2000, 1000) size 300x300");
    }
    expect(row("one").repeats).toBeUndefined();
    expect(row("r").repeats).toBeUndefined();
  });

  it("a component's element points into the component, and each instance at its own `place`", () => {
    const { s, row, text } = read(`plan "C" {
      component unit(w) { room id=a at (0,0) size w x 3000 label "客厅" furniture id=b chair at (100,100) size 400x400 }
      place unit(4000) as west at (0,0)
      place unit(5000) as east at (9000,0) rotate 90
    }`);
    expect(row("west.b")).toEqual({ ...row("east.b"), id: "west.b" });
    expect(row("west.b").repeats).toBe(true);
    expect(text(row("east.a"))).toBe('room id=a at (0,0) size w x 3000 label "客厅"');
    expect(s.sources!.instances!.map((i) => [i.name, text(i)])).toEqual([
      ["west", "place unit(4000) as west at (0,0)"],
      ["east", "place unit(5000) as east at (9000,0) rotate 90"],
    ]);
  });

  it("walls, strips and `open between` name the text that makes them", () => {
    const { s, row, text } = read(`plan "W" {
      strip right at (0,0) gap 0 height 3000 { room id=a size 4000 label "A"\n room id=b size 3000 label "B"\n room id=c size 2000 label "C" }
      walls from rooms exterior 200 partition 100 { open between a and b }
    }`);
    expect(row("b").written_as).toBe("strip");
    expect(text(row("b"))).toBe('room id=b size 3000 label "B"');
    const open = s.sources!.elements.find((e) => e.kind === "opening")!;
    expect(open.written_as).toBe("open-between");
    expect(text(open)).toBe("open between a and b");
    expect(s.sources!.derived_walls.length).toBe(s.derived_walls!.length);
    for (const w of s.sources!.derived_walls) expect(text(w)).toMatch(/^walls from rooms .*\}$/);
  });

  it("the same id on two storeys has the span of its own storey", () => {
    const { s, row, text } = read(`plan "S" {
      level 1 { room id=r at (0,0) size 4000x3000 label "Low" }
      level 2 { room id=r at (0,0) size 4000x3000 label "High" }
    }`);
    expect([1, 2].map((l) => text(row("r", l)))).toEqual([
      'room id=r at (0,0) size 4000x3000 label "Low"',
      'room id=r at (0,0) size 4000x3000 label "High"',
    ]);
    expect(s.sources).toEqual(s.levels![0]!.sources);
  });
});

suite("what `repeats` says of a `place` and a derived wall", () => {
  const src = `plan "N" {
    component inner() { room id=r at (0,0) size 3000x3000 label "R"
      walls from rooms exterior 200 partition 100 }
    component outer() { place inner() as b at (500,500) }
    place outer() as x at (0,0)
    place outer() as y at (9000,0)
    room id=own at (20000,0) size 3000x3000 label "Own"
    walls from rooms exterior 200 partition 100
  }`;

  it("a `place` inside a component placed twice repeats, and the two outer ones do not", () => {
    const { s, row, text } = read(src);
    const by = new Map(s.sources!.instances!.map((i) => [i.name, i]));
    expect([...by.keys()].sort()).toEqual(["x", "x.b", "y", "y.b"]);
    expect(text(by.get("x.b")!)).toBe("place inner() as b at (500,500)");
    expect(by.get("x.b")).toEqual({ ...by.get("y.b"), name: "x.b" });
    expect(by.get("x.b")!.repeats).toBe(true);
    for (const n of ["x", "y"]) expect(by.get(n)).not.toHaveProperty("repeats");
    expect(row("x.b.r").repeats).toBe(true);
    // What the page says: the inner `place` moves both copies, an outer one its own alone.
    const at = (plan: string, id: string) => describe(plan).rooms.find((r) => r.id === id)!.bbox;
    const moved = (span: { start: number; end: number }, from: string, to: string) =>
      src.slice(0, span.start) + src.slice(span.start, span.end).replace(from, to) + src.slice(span.end);
    const both = moved(by.get("x.b")!.span!, "(500,500)", "(600,500)");
    const one = moved(by.get("x")!.span!, "(0,0)", "(100,0)");
    for (const id of ["x.b.r", "y.b.r"]) expect(at(both, id)).not.toEqual(at(src, id));
    expect(at(one, "x.b.r")).not.toEqual(at(src, "x.b.r"));
    expect(at(one, "y.b.r")).toEqual(at(src, "y.b.r"));
  });

  it("a wall derived inside a component repeats, and one of the plan's own does not", () => {
    const walls = read(src).s.sources!.derived_walls;
    const own = walls.filter((w) => !w.name.includes("."));
    expect(own.length).toBeGreaterThan(0);
    expect(walls.length).toBeGreaterThan(own.length);
    for (const w of walls) expect(w.repeats, w.name).toBe(own.includes(w) ? undefined : true);
  });

  it("a `place` in a loop repeats, and a statement in an `if` does not", () => {
    const { s, row, text } = read(`plan "I" {
      let wide = 1
      if wide == 1 { room id=a at (0,0) size 4000x3000 label "A" } else { room id=a at (0,0) size 2000x3000 label "A" }
      component u() { room id=r at (0,0) size 2000x2000 }
      for i in 0..1 { place u() as p at (9000,0) }
    }`);
    expect(text(row("a"))).toBe('room id=a at (0,0) size 4000x3000 label "A"');
    expect(row("a")).not.toHaveProperty("repeats");
    expect(s.sources!.instances!.map((i) => [i.name, i.repeats])).toEqual([["p", true]]);
  });
});

suite("offsets are UTF-16 units of the source as given", () => {
  const body =
    'room id=r at (0,0) size 5000x4000 label "😀客厅"\n  furniture id=t desk at (500,500) size 1200x600\n  walls from rooms exterior 200 partition 100';
  it.each([
    ["LF", "\n", ""],
    ["CRLF", "\r\n", ""],
    ["a character outside the basic plane before it", "\n", "# 😀𠮷🛋️\n"],
    ["both", "\r\n", "# 😀𠮷🛋️\n"],
  ])("%s", (_name, eol, before) => {
    const src = `${before}plan "😀" {\n  ${body}\n}`.replaceAll("\n", eol);
    const { s, row, text } = read(src);
    expect(text(row("r"))).toBe('room id=r at (0,0) size 5000x4000 label "😀客厅"');
    expect(text(row("t"))).toBe("furniture id=t desk at (500,500) size 1200x600");
    expect(text({ span: row("t").placement })).toBe("at (500,500)");
    for (const w of s.sources!.derived_walls) expect(text(w)).toMatch(/^walls from rooms .*100$/);
  });
});

it("a piece `against wall` or drawn with `polygon` has its statement and no placement", () => {
  const { row, text } = read(`plan "P" {
    wall id=w exterior thickness 200 { (0,0) (6000,0) }
    room id=r at (0,0) size 6000x5000 label "R"
    furniture id=a desk against wall w offset 3000 size 1200x600 in r
    furniture id=p counter polygon (1000,3000) (2000,3000) (2000,3600) (1000,3600)
  }`);
  expect(text(row("a"))).toMatch(/^furniture id=a /);
  expect(text(row("p"))).toMatch(/^furniture id=p /);
  for (const id of ["a", "p"]) expect(row(id)).not.toHaveProperty("placement");
});

suite("several files", () => {
  const wing = {
    "wing.arch":
      'plan "W" { room id=w at (0,0) size 3000x3000 label "Wing" walls from rooms exterior 200 partition 100 door id=d on w.left at center width 900 }',
  };

  it("an imported plan's elements, walls and door name that file; the importer's own name none", () => {
    const main =
      'plan "M" { import "wing.arch" as wing room id=m at (0,0) size 3000x3000 label "Main" walls from rooms exterior 200 partition 100 place wing() as n at (9000,0) }';
    const { s, row, text } = read(main, wing);
    expect(row("m").file).toBeUndefined();
    expect(text(row("m"))).toMatch(/^room id=m /);
    expect(row("n.w").file).toBe("wing.arch");
    expect(text(row("n.w"))).toMatch(/^room id=w /);
    expect(text({ file: row("n.d").file, span: row("n.d").placement })).toBe("on w.left at center");
    const walls = s.sources!.derived_walls;
    expect(new Set(walls.map((w) => w.file))).toEqual(new Set([undefined, "wing.arch"]));
    for (const w of walls) {
      expect(w.file).toBe(w.name.startsWith("n.") ? "wing.arch" : undefined);
      expect(text(w)).toMatch(/^walls from rooms/);
    }
    // The `place` is the importer's, though what it places is not.
    expect(s.sources!.instances).toHaveLength(1);
    expect(s.sources!.instances![0]!.file).toBeUndefined();
    expect(text(s.sources!.instances![0]!)).toBe("place wing() as n at (9000,0)");
  });

  it("an `open between` in an imported file names that file, though the importer has one too", () => {
    const halves = (a: string, b: string) =>
      `room id=${a} at (0,0) size 3000x3000 label "A" room id=${b} at (3000,0) size 3000x3000 label "B" walls from rooms exterior 200 partition 100 { open between ${a} and ${b} }`;
    const { s, text } = read(
      `plan "M" { import "two.arch" as two ${halves("m1", "m2")} place two() as n at (20000,0) }`,
      {
        "two.arch": `plan "Two" { ${halves("c", "d")} }`,
      },
    );
    const opens = s.sources!.elements.filter((e) => e.written_as === "open-between");
    expect(opens.map((o) => [o.file, text(o), o.repeats])).toEqual([
      [undefined, "open between m1 and m2", undefined],
      ["two.arch", "open between c and d", true],
    ]);
  });

  it("an import of an import names the inner file", () => {
    const chain = {
      "mid.arch":
        'plan "Mid" { import "deep/leaf.arch" as leaf room id=mid at (0,0) size 3000x3000 place leaf() as l at (4000,0) }',
      "deep/leaf.arch": 'plan "Leaf" { room id=leafroom at (0,0) size 2000x2000 }',
    };
    const { s, row, text } = read('plan "Top" { import "mid.arch" as mid place mid() as m at (0,0) }', chain);
    expect(row("m.mid").file).toBe("mid.arch");
    expect(row("m.l.leafroom").file).toBe("deep/leaf.arch");
    expect(text(row("m.l.leafroom"))).toBe("room id=leafroom at (0,0) size 2000x2000");
    expect(s.sources!.instances!.map((i) => [i.name, i.file, text(i)])).toEqual([
      ["m", undefined, "place mid() as m at (0,0)"],
      ["m.l", "mid.arch", "place leaf() as l at (4000,0)"],
    ]);
  });
});

suite("writing back", () => {
  it.each([
    ["at (500,500)", "at (1200,900)"],
    ["in r anchor top-left", "in r anchor bottom-right"],
    ["against r.left offset 900", "against r.left offset 2000"],
  ])("`placement` of `%s` is replaced and the piece moves", (from, to) => {
    const src = `plan "P" { room id=r at (0,0) size 5000x4000 label "é" furniture id=t desk ${from} size 1200x600 label "x" }`;
    const { row, text } = read(src);
    const p = row("t").placement!;
    expect(text({ span: p })).toBe(from);
    const next = describe(src.slice(0, p.start) + to + src.slice(p.end), { sources: true });
    expect(next.ok).toBe(true);
    const moved = src.slice(0, p.start) + to + src.slice(p.end);
    const corner = (x: string) => planToJson(x).json!.furniture.map((f) => [f.x, f.y]);
    expect(corner(moved)).not.toEqual(corner(src));
    expect(compile(src.slice(0, p.start) + to + src.slice(p.end)).diagnostics).toEqual(compile(src).diagnostics);
  });
});

suite("bounds", () => {
  it("a file name too long to repeat on every row runs the budget out, and the rows say so", () => {
    const name = `${"d".repeat(60_000)}.arch`;
    const main = `plan "B" { import "${name}" as u for i in 0..200 { u() } }`;
    const files = { [name]: 'plan "U" { room at (0,0) size 2000x2000 }' };
    const s = describe(main, { sources: true, world: makeVirtualWorld(files) });
    expect(s.ok).toBe(true);
    const rows = s.sources!.elements;
    expect(rows).toHaveLength(200);
    expect(s.sources!.omitted).toBe("budget");
    const spent = rows.filter((r) => r.omitted);
    expect(spent.length).toBeGreaterThan(0);
    for (const r of spent) expect(Object.keys(r).sort()).toEqual(["id", "kind", "omitted"]);
    expect(JSON.stringify(s.sources).length).toBeLessThan(6_000_000);
  }, 30_000);

  it("a plan that does not resolve has no `sources`", () => {
    expect(describe('plan "X" { room at (0,0) size', { sources: true }).sources).toBeUndefined();
  });
});

suite("describe --sources", () => {
  it("gives what the library gives, survives --select and follows --level", async () => {
    const src = EXAMPLE_FILES["two-storey.arch"]!;
    const lib = describe(src, { sources: true, world: EXAMPLES_WORLD });
    const json = async (...args: string[]) =>
      JSON.parse((await runArch(["describe", "examples/two-storey.arch", "--json", ...args])).stdout);
    expect((await json()).sources).toBeUndefined();
    expect((await json("--sources")).sources).toEqual(lib.sources);
    const picked = await json("--sources", "--select", "rooms");
    expect(Object.keys(picked).sort()).toEqual(["diagnostics", "ok", "plan", "rooms", "sources", "units"]);
    const top = lib.levels!.at(-1)!;
    expect((await json("--sources", "--level", String(top.level))).sources).toEqual(top.sources);
    const text = (await runArch(["describe", "examples/two-storey.arch", "--sources"])).stdout;
    const rows = lib.levels!.reduce((n, l) => n + l.sources!.elements.length, 0);
    expect(text).toContain(`sources: ${rows} element(s) on ${lib.levels!.length} storeys`);
  }, 30_000);

  it("`--select` takes `sources` beside the flag and refuses it without, and the library keeps it as the flag does", async () => {
    const file = "examples/two-bed.arch";
    const picked = await runArch(["describe", file, "--sources", "--select", "sources", "--json"]);
    expect(picked.status).toBe(0);
    expect(Object.keys(JSON.parse(picked.stdout)).sort()).toEqual(["diagnostics", "ok", "plan", "sources", "units"]);
    const alone = await runArch(["describe", file, "--select", "rooms,sources", "--json"]);
    expect(alone.status).toBe(3);
    expect(alone.stderr).toContain("--select sources requires --sources");
    const src = EXAMPLE_FILES["two-bed.arch"]!;
    const keys = (o: SceneSummary) => Object.keys(describeKeys({ ...o }, ["rooms"])).sort();
    expect(keys(describe(src, { sources: true }))).toEqual(["diagnostics", "ok", "plan", "rooms", "sources", "units"]);
    expect(keys(describe(src))).not.toContain("sources");
  }, 30_000);

  it("names an imported file as the import does, from disk", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang-sources-"));
    writeFileSync(join(dir, "wing.arch"), 'plan "W" { room id=w at (0,0) size 3000x3000 }');
    writeFileSync(join(dir, "main.arch"), 'plan "M" { import "wing.arch" as wing place wing() as n at (0,0) }');
    const r = await runArch(["describe", join(dir, "main.arch"), "--sources", "--json"]);
    const [row] = JSON.parse(r.stdout).sources.elements;
    expect(row).toMatchObject({ id: "n.w", file: "wing.arch", written_as: "statement", repeats: true });
  });
});
