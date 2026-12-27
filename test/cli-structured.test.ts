/** arch ast; arch compile --from-json; arch validate --graph; arch complete. */

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

/**
 * CLI integration for the T3 structured-IO commands: `arch ast`,
 * `arch compile --from-json`, `arch validate --graph`, and `arch complete`.
 * Runs the CLI in-process (`test/helpers/cli.ts`) and checks the agent
 * contract: `--json` parses on stdout, exit codes match the documented
 * convention (0 ok · 2 user-source · 3 usage), stdin (`-`) streams, and the
 * `--graph` file arg is read from disk.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}
function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

// A minimal but complete Plan JSON (RPLAN shape) for `--from-json`.
const PLAN_JSON = JSON.stringify({
  version: 1,
  plan: "P",
  units: "mm",
  rooms: [{ id: "r", room_type: "Room", x: 0, y: 0, width: 4000, height: 3000, label: "R" }],
  walls: [],
  openings: [],
  furniture: [],
});

// A two-room plan with an interior door on the partition (a↔b) plus a front door.
const TWO_ROOM = `plan "G" {
  units mm
  wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=part partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "A"
  room id=b at (4000,0) size 4000x5000 label "B"
  door id=d1 at (4000,2500) width 900 wall part
  door id=entry at (2000,0) width 900 wall ext
}`;

const SIMPLE = 'plan "P" { units mm room at (0,0) size 4000x3000 label "R" }';

describe("arch ast", () => {
  it("`ast - --json` prints the span-bearing AST, exit 0", async () => {
    const r = await run(["ast", "-", "--json"], SIMPLE);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.ast.kind).toBe("plan");
    expect(j.ast.name).toBe("P");
    expect(Array.isArray(j.ast.body)).toBe(true);
    // A room node carries its expression tree unexpanded (span-bearing projection).
    expect(j.ast.body[0].kind).toBe("room");
  }, 30000);

  it("non-json mode pretty-prints the same AST JSON to stdout", async () => {
    const r = await run(["ast", "-"], SIMPLE);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.kind).toBe("plan");
    expect(j.name).toBe("P");
  }, 30000);

  it("still emits a partial AST and exits 2 on a parse error", async () => {
    // Unterminated plan block — the parser recovers with a PlanNode.
    const r = await run(["ast", "-", "--json"], 'plan "P" { units mm room at (0,0) size 4000x3000 label "R"');
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.ast).toBeDefined();
    expect(j.diagnostics.length).toBeGreaterThan(0);
  }, 30000);
});

describe("arch compile --from-json", () => {
  it("`compile - --from-json -o -` compiles Plan JSON to SVG on stdout, exit 0", async () => {
    const r = await run(["compile", "-", "--from-json", "-o", "-"], PLAN_JSON);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("<svg");
  }, 30000);

  it("`--json` carries the describe() summary of the converted plan", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-fromjson-"));
    const out = join(dir, "out.svg");
    const r = await run(["compile", "-", "--from-json", "-o", out, "--json"], PLAN_JSON);
    rmSync(dir, { recursive: true, force: true });
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.summary.plan).toBe("P");
    expect(j.summary.totals.rooms).toBe(1);
  }, 30000);

  it("reports E_JSON_SCHEMA and exits 2 on a bad-shape Plan JSON", async () => {
    const bad = '{"plan":"x","rooms":[{"x":"nope"}],"walls":[],"openings":[],"furniture":[]}';
    const r = await run(["compile", "-", "--from-json", "--json"], bad);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.diagnostics.some((d: { code: string }) => d.code === "E_JSON_SCHEMA")).toBe(true);
  }, 30000);

  it("exits 2 on malformed JSON syntax", async () => {
    const r = await run(["compile", "-", "--from-json", "--json"], "{ not json ]");
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.diagnostics[0].message).toContain("invalid JSON");
  }, 30000);
});

it("names each stair in a multi-storey Plan JSON export and keeps the original ids in --json", async () => {
  const input = `plan "Floors" {
    level 0 { stair id=st at (0,0) size 1000x3000 dir up }
    level 1 { stair id=st at (0,0) size 1000x3000 dir up }
    level 2 { stair id=st at (0,0) size 1000x3000 dir up }
  }`;
  await withTmpDir(async (cwd) => {
    const args = ["compile", "-", "-f", "json"];
    const text = await runArch([...args, "-o", "floors.json"], { input, cwd });
    expect(text.status).toBe(0);
    expect(text.stderr).toContain("leaves out 3 stairs: L0/st, L1/st, L2/st (");
    const json = await runArch([...args, "--json"], { input, cwd });
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout).dropped).toEqual(
      expect.arrayContaining([0, 1, 2].map((level) => ({ clause: "stair", level, count: 1, ids: ["st"] }))),
    );
  });
});

it("qualifies wall ids across storeys, and keeps a single storey's note local", async () => {
  const wall = "wall id=shell exterior thickness 200 load_bearing { (0,0) (4000,0) (4000,3000) (0,3000) close }";
  const input = `plan "Walls" { level 0 { ${wall} } level 1 { ${wall} } }`;
  await withTmpDir(async (cwd) => {
    const args = ["compile", "-", "-f", "json", "-o", "walls.json"];
    const both = await runArch(args, { input, cwd });
    expect(both.status).toBe(0);
    expect(both.stderr).toContain("annotations: L0/shell, L1/shell (");
    const one = await runArch([...args, "--level", "1"], { input, cwd });
    expect(one.status).toBe(0);
    expect(one.stderr).toContain("annotation: shell (");
  });
});

describe("arch validate --graph", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "arch-graph-"));
    writeFileSync(join(dir, "match.json"), '{"a":["b"]}');
    writeFileSync(join(dir, "wrap.json"), '{"input_graph":{"a":["b"]}}');
    writeFileSync(join(dir, "extra.json"), '{"a":[]}');
    writeFileSync(join(dir, "missing.json"), '{"a":["ghost"]}');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("passes (exit 0) when the intended graph matches the plan's adjacency", async () => {
    const r = await run(["validate", "-", "--graph", join(dir, "match.json"), "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.graph.ok).toBe(true);
    expect(j.graph.missing_connections).toEqual([]);
    expect(j.graph.extra_connections).toEqual([]);
  }, 30000);

  it("accepts the `{ input_graph: {…} }` wrapper form", async () => {
    const r = await run(["validate", "-", "--graph", join(dir, "wrap.json"), "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).graph.ok).toBe(true);
  }, 30000);

  it("fails (exit 2) with extra_connections when the plan has an unrequested door", async () => {
    const r = await run(["validate", "-", "--graph", join(dir, "extra.json"), "--json"], TWO_ROOM);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.graph.ok).toBe(false);
    expect(j.graph.extra_connections).toEqual([["a", "b"]]);
  }, 30000);

  it("reports missing_rooms for an intent naming a room not in the plan", async () => {
    const r = await run(["validate", "-", "--graph", join(dir, "missing.json"), "--json"], TWO_ROOM);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.graph.missing_rooms).toContain("ghost");
  }, 30000);

  it("fails a connection to a shared label until an exact id is given", async () => {
    const source = TWO_ROOM.replaceAll('label "A"', 'label "Den"').replaceAll('label "B"', 'label "DEN"');
    const path = join(dir, "shared.json");
    writeFileSync(path, '{"Den":["b"]}');
    const args = ["validate", "-", "--graph", path];
    const bad = await run([...args, "--json"], source);
    expect(bad.status).toBe(2);
    expect(JSON.parse(bad.stdout).graph.ambiguous_rooms).toEqual([{ name: "Den", write: ["a", "b"] }]);
    expect((await run(args, source)).stderr).toContain('graph: "Den" matches 2 rooms. Write a or b');
    const fixed = await run(["validate", "-", "--graph", join(dir, "match.json"), "--json"], source);
    expect(fixed.status).toBe(0);
    expect(JSON.parse(fixed.stdout).graph.ok).toBe(true);
  }, 30_000);

  it("names a room id two storeys use, as data and in words (RM9.549)", async () => {
    const twice =
      'plan "P" { level 0 { room id=a at (0,0) size 3000x3000 } level 1 { room id=a at (0,0) size 3000x3000 } }';
    const r = await run(["validate", "-", "--graph", join(dir, "extra.json"), "--json"], twice);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.graph.ambiguous_rooms).toEqual([{ name: "a", write: ["L0/a", "L1/a"] }]);
    const human = await run(["validate", "-", "--graph", join(dir, "extra.json")], twice);
    expect(human.stderr).toContain('graph: "a" matches 2 rooms. Write L0/a or L1/a');
  }, 30000);

  it("is a usage error (exit 3) when a room's value is not an array, and keeps a room named `__proto__`", async () => {
    writeFileSync(join(dir, "word.json"), '{"a":"b"}');
    const r = await run(["validate", "-", "--graph", join(dir, "word.json")], TWO_ROOM);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('--graph: "a" must be an array of neighbouring rooms');
    writeFileSync(join(dir, "proto.json"), '{"a":["b"],"__proto__":[]}');
    const p = await run(["validate", "-", "--graph", join(dir, "proto.json"), "--json"], TWO_ROOM);
    expect(JSON.parse(p.stdout).graph.missing_rooms).toEqual(["__proto__"]);
  }, 30000);

  it("rejects a non-string neighbour at its zero-based position, also under input_graph", async () => {
    const file = join(dir, "bad-neighbour.json");
    const args = ["validate", "-", "--graph", file];
    writeFileSync(file, '{"a":["b",42]}');
    const human = await run(args, TWO_ROOM);
    expect(human.status).toBe(3);
    expect(human.stderr).toContain('--graph: ["a"][1] must be a string');
    writeFileSync(file, '{"input_graph":{"客厅":[null,"a"]}}');
    const json = await run([...args, "--json"], TWO_ROOM);
    expect(json.status).toBe(3);
    expect(JSON.parse(json.stdout)).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: '--graph: input_graph["客厅"][0] must be a string',
    });
    writeFileSync(file, JSON.stringify({ ["x".repeat(60_000)]: [false] }));
    const long = await run(args, TWO_ROOM);
    expect(long.status).toBe(3);
    expect(long.stderr).toContain('…"][0] must be a string');
    expect(long.stderr.length).toBeLessThan(160);
    writeFileSync(file, '{"input_graph":{"a":["b"]}}');
    const fixed = await run([...args, "--json"], TWO_ROOM);
    expect(fixed.status).toBe(0);
    expect(JSON.parse(fixed.stdout)).toMatchObject({
      ok: true,
      graph: { ok: true, missing_rooms: [], missing_connections: [], extra_connections: [] },
    });
  });

  it("is a usage error (exit 3) when the graph file cannot be parsed", async () => {
    writeFileSync(join(dir, "broken.json"), "{ not json");
    const r = await run(["validate", "-", "--graph", join(dir, "broken.json"), "--json"], TWO_ROOM);
    expect(r.status).toBe(3);
  }, 30000);
});

describe("arch complete", () => {
  it("`complete - --at <n> --json` returns in-scope items, exit 0", async () => {
    const r = await run(["complete", "-", "--at", "15", "--json"], SIMPLE);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(Array.isArray(j.items)).toBe(true);
    expect(j.items.length).toBeGreaterThan(0);
    // Every item carries a label and a completion kind.
    expect(j.items[0]).toHaveProperty("label");
    expect(j.items[0]).toHaveProperty("kind");
    // The element and keyword catalogs are always in scope.
    expect(j.items.some((i: { label: string }) => i.label === "room")).toBe(true);
  }, 30000);

  it("offers nothing in a comment, and only variables and functions in a label's `{…}` (RM9.561)", async () => {
    const src = 'plan "P" {\n  # note \n  let w = 3000\n  room at (0,0) size w x w label "{w}"\n}';
    const at = async (offset: number): Promise<{ kind: string }[]> =>
      JSON.parse((await run(["complete", "-", "--at", String(offset), "--json"], src)).stdout).items;
    expect(await at(src.indexOf("note") + 5)).toEqual([]);
    expect(new Set((await at(src.indexOf('"{') + 2)).map((i) => i.kind))).toEqual(new Set(["function", "variable"]));
  }, 30000);

  it("is a usage error (exit 3) when --at is missing", async () => {
    const r = await run(["complete", "-", "--json"], SIMPLE);
    expect(r.status).toBe(3);
  }, 30000);

  it("is a usage error (exit 3) when --at is not a number", async () => {
    const r = await run(["complete", "-", "--at", "abc", "--json"], SIMPLE);
    expect(r.status).toBe(3);
  }, 30000);
});

it("gives one complete --facts retry, keeping existing facts without repeating selected names", async () => {
  for (const current of [undefined, "quantities", "walls,syntax"]) {
    const base = ["describe", "-", "--json", "--select", "quantities,walls,quantities"];
    const rejected = await run([...base, ...(current ? ["--facts", current] : [])], SIMPLE);
    expect(rejected.status).toBe(3);
    expect(rejected.stderr).toContain(current ? "replace the existing --facts" : "add --facts");
    const list = /--facts ([\w,]+)\n/.exec(rejected.stderr)?.[1];
    expect(list).toBe(current === "walls,syntax" ? "quantities,walls,syntax" : "quantities,walls");
    for (const w of [4000, 5000]) {
      const retry = await run([...base, "--facts", list!], SIMPLE.replace("4000", String(w)));
      expect(retry.status).toBe(0);
      const json = JSON.parse(retry.stdout);
      expect(json.quantities.floor_area_net_m2).toBe(w === 4000 ? 12 : 15);
      expect(json.walls).toBeDefined();
    }
  }
});

it("includes the quantities fact needed for waste in the same retry", async () => {
  const args = ["describe", "-", "--select", "walls,rooms", "--waste", "10", "--json"];
  const r = await run([...args, "--facts", "syntax"], SIMPLE);
  expect(r.status).toBe(3);
  expect(r.stderr).toContain("replace the existing --facts list with --facts walls,quantities,syntax");
  expect((await run([...args, "--facts", "walls,quantities,syntax"], SIMPLE)).status).toBe(0);
});

it("bounds the retry to fact names even for a long repeated selection", async () => {
  const r = await run(["describe", "-", "--select", "walls,".repeat(10_000) + "quantities"], SIMPLE);
  expect(r.status).toBe(3);
  expect(r.stderr).toContain("add --facts walls,quantities");
  expect(Buffer.byteLength(r.stderr)).toBeLessThan(160);
});

it("rejects two impact stdin operands before reading and accepts a file on either side", async () => {
  let reads = 0;
  const r = await runArch(["impact", "-", "--against", "-", "--json"], {
    get input() {
      reads++;
      return SIMPLE;
    },
  });
  expect(reads).toBe(0);
  expect(r.status).toBe(3);
  expect(r.stderr).toContain("only one side of impact can be read from stdin");
  await withTmpDir(async (cwd) => {
    writeFileSync(join(cwd, "a.arch"), SIMPLE);
    writeFileSync(join(cwd, "b.arch"), SIMPLE.replace("4000", "5000"));
    for (const [a, b] of [
      ["-", "a.arch"],
      ["b.arch", "-"],
      ["b.arch", "a.arch"],
    ] as const) {
      const ok = await runArch(["impact", a, "--against", b, "--json"], { cwd, input: SIMPLE });
      expect(ok.status).toBe(0);
      expect(JSON.parse(ok.stdout).ok).toBe(true);
    }
  });
});
