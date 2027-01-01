/** Sentences of the documentation that were wrong (RM9.937): each is quoted beside what the program does. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { buildManifest } from "../src/manifest.js";
import { REFERENCE_TEMPLATE, RESOURCE_DEFS } from "../packages/mcp/src/tools.js";
import { compile, diffPlans, finish, impact, lint, planToJson } from "../src/index.js";
import type { ScenePrim } from "../src/scene.js";
import { inkExtent, symbolExtent, textExtent } from "../src/text-layout.js";
import { taste } from "../src/taste/index.js";

/** A page's text on one line, so that a re-wrapped paragraph still holds its sentence. */
const page = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
    .replace(/\n> /g, " ")
    .replace(/\s+/g, " ");
const REFERENCE = page("docs/language-reference.md");
const codes = (src: string) => compile(src, { noCache: true }).diagnostics.map((d) => d.code);
const plan = (body: string) => `plan "P" {\n${body}\n}`;
const SHELL = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";

it("numbers an automatic wall id by its category", () => {
  const src = (id: string) =>
    plan(`component k() { wall exterior thickness 200 { (0,0) (3000,0) } }
place k() as west at (0,0)
door on west.${id} at 50% width 900`);
  expect(codes(src("exterior_1"))).not.toContain("E_ATTACH_WALL_REF");
  expect(codes(src("wall_1"))).toContain("E_ATTACH_WALL_REF");
  expect(REFERENCE).toContain("`west.exterior_1` / `east.exterior_1`");
  const second = (id: string) =>
    plan(`wall exterior thickness 200 { (0,0) (9000,0) }
wall partition thickness 100 { (4000,0) (4000,3000) }
door on ${id} at 50% width 800`);
  expect(codes(second("partition_2"))).not.toContain("E_ATTACH_WALL_REF");
  expect(codes(second("partition_1"))).toContain("E_ATTACH_WALL_REF");
  expect(REFERENCE).toContain("a partition after an exterior wall is `partition_2`");
  // Each storey counts its own.
  const storey = (n: number, id: string) =>
    `level ${n} {\nwall exterior thickness 200 { (0,0) (9000,0) }\ndoor on ${id} at 50% width 800\n}`;
  expect(codes(plan(`${storey(0, "exterior_1")}\n${storey(1, "exterior_1")}`))).not.toContain("E_ATTACH_WALL_REF");
  expect(codes(plan(`${storey(0, "exterior_1")}\n${storey(1, "exterior_2")}`))).toContain("E_ATTACH_WALL_REF");
  expect(REFERENCE).toContain("(outside one, of the storey)");
});

it("keeps a placement's own words with it", () => {
  const room = (tail: string) => plan(`room id=a at (0,0) size 1000x1000\nroom id=b right-of a ${tail}`);
  expect(codes(room("gap 100 size 1000x1000"))).not.toContain("E_PARSE");
  expect(codes(room("size 1000x1000 gap 100"))).toContain("E_PARSE");
  expect(REFERENCE).toContain("The words that belong to the placement stay with it");
});

it("wraps a room's name by a flat width a character", () => {
  const lines = (w: number) => {
    const { svg } = compile(
      plan(`room id=a at (0,0) size ${w}x6000 label "Dining Hall"\nroom at (${w},0) size 9000x6000`),
    );
    return [...svg.matchAll(/>(Dining Hall|Dining|Hall)</g)].map((m) => m[1]);
  };
  expect(lines(2000)).toEqual(["Dining", "Hall"]);
  expect(lines(2400)).toEqual(["Dining Hall"]);
  expect(REFERENCE).toContain("every character counts alike, at 0.62 of the label size");
});

it.each([
  ["(3000,1000)", "(0,1200)"],
  ["(0,1000)", "(3000,1200)"],
])("refuses a WC whose back would lie on its long side, facing from %s to %s", (at, to) => {
  const facing = (size: string) =>
    compile(plan(`furniture wc at ${at} ${size} facing q\nfurniture chair id=q at ${to} size 500x500`)).diagnostics;
  const d = facing("").find((x) => x.code === "E_FACING_TRANSPOSED");
  expect(d?.message).toMatch(
    /^Facing "q" puts the back of wc "\w+" on the wrong side of its footprint; write `size 700x400`$/,
  );
  expect(facing("size 700x400").map((x) => x.code)).not.toContain("E_FACING_TRANSPOSED");
  expect(ERROR_CATALOG.E_FACING_TRANSPOSED!.cause).toContain(
    "the footprint (`size`, or the catalogue's) lies the wrong way",
  );
  for (const path of ["docs/language-reference.md", "docs/furniture.md", "docs/adr/0029-furniture-relations.md"])
    expect(page(path), path).toContain("piece's back on the wrong side of its footprint");
});

it("warns of a placed roof word for the five the page names", () => {
  const roof = (word: string) =>
    codes(plan(`component ${word}(a) { column at (a,2000) size 300x300 }\n${SHELL}\nroof overhang 400 ${word}(1000)`));
  for (const word of ["eaves", "ceiling", "slope", "flat", "verge"])
    expect(roof(word), word).toContain("W_ROOF_WORD_PLACED");
  for (const word of ["ridge", "rise"]) expect(roof(word), word).not.toContain("W_ROOF_WORD_PLACED");
  expect(REFERENCE).toContain("For `eaves`, `ceiling`, `slope`, `flat` and `verge`, `W_ROOF_WORD_PLACED` says so");
});

it("finishes a plan that has another schedule with `schedule rooms`", () => {
  const out = finish(plan("schedule openings\nroom at (0,0) size 3000x3000"));
  expect(out.source).toContain("schedule rooms");
  expect(REFERENCE).toContain("the plan has no `schedule rooms` and has rooms");
});

it("narrows `levels[]` to the storey `--level` names", () => {
  const notes = JSON.stringify(buildManifest("0.0.0").commands.find((c) => c.name === "describe"));
  expect(notes).not.toContain("carries every storey");
  expect(notes).toContain("`levels[]` holds that storey alone");
});

it("counts R16 on doors between two rooms only", () => {
  const r16 = (body: string) => taste(plan(body)).criteria.find((c) => c.id === "R16")!;
  const one = "room id=r at (0,0) size 3200x3200 uses living\ndoor on w at 1600 width 800";
  expect(r16(`wall id=w exterior thickness 200 { (0,0) (3200,0) (3200,3200) (0,3200) close }\n${one}`).assessable).toBe(
    false,
  );
  expect(page("docs/analysis.md")).toContain("per door between two rooms, into one under 15 m²");
});

it("reports the `place` order Plan JSON cannot hold", () => {
  const A = "room id=a at (0,0) size 3000x3000";
  const P = "place k() as i at (5000,3000)";
  const D = "door id=e at (1000,0) width 800 wall z";
  const dropped = (rows: string[]) =>
    planToJson(
      plan(`component k() { room id=r at (0,0) size 2000x2000
wall id=w partition thickness 100 { (0,0) (2000,0) }
door id=d at (1000,0) width 800 wall w }
wall id=z exterior thickness 200 { (0,0) (9000,0) }
${rows.join("\n")}
room id=b at (20000,0) size 1000x1000`),
    ).dropped;
  expect(dropped([A, D, P])).toEqual([{ clause: "place order", count: 1, ids: ["i"] }]);
  expect(dropped([A, P, D])).toBeUndefined();
  expect(REFERENCE).toContain("(a room, a wall's door, the `place`, another room)");
});

it("reads a label's width by what it is held against", () => {
  const text = (value: string) =>
    ({ t: "text", at: { x: 0, y: 0 }, value, size: 100 }) as Extract<ScenePrim, { t: "text" }>;
  for (const [value, wider] of [
    ["WC", true],
    ["Hill", false],
  ] as const) {
    const [ink, flat] = [inkExtent(text(value)).w, textExtent(text(value)).w];
    expect(flat).toBeCloseTo(62 * value.length);
    expect(ink > flat, value).toBe(wider);
    expect(symbolExtent(text(value)).w).toBe(Math.max(ink, flat));
  }
  expect(REFERENCE).toContain("Against a wall, a door's swing or the floor's edge, where a label shrinks or moves");
  expect(REFERENCE).toContain("its width is an estimate covering two faces, character by character");
  expect(REFERENCE).toContain(
    "Against a symbol or a piece's own label the wider of that and the flat 0.62 a character counts.",
  );
  expect(REFERENCE).toContain("A `dims auto` number, and a room's label under one, use the flat 0.62.");
});

it("leaves a `while` that runs past its cap without a fix", () => {
  expect(ERROR_CATALOG.W_WHILE_DEPRECATED!.fix).toContain("runs past `while`'s 10,000-iteration limit");
});

it("compares an opening's placement rule, and leaves a move by its numbers alone to `impact` and a lock", () => {
  const src = (door: string) =>
    plan(`room id=a at (0,0) size 4000x3000
room id=b at (4000,0) size 4000x3000
walls from rooms exterior 200 partition 100
door id=e ${door} width 900`);
  const rows = (from: string, to: string) => diffPlans(src(from), src(to)).openings.map((o) => o.change);
  const center = "between a and b at center";
  expect(rows(center, "at (4000,1500)")).toEqual(["changed"]);
  expect(rows(center, "between a and b at 1500 from start")).toEqual(["changed"]);
  expect(rows("between a and b at 1500 from start", "between a and b at 1500 from end")).toEqual(["changed"]);
  for (const [from, to] of [
    ["between a and b at 1500 from start", "between a and b at 1400 from start"],
    ["at (4000,1500)", "at (4000,1000)"],
  ] as const) {
    expect(rows(from, to)).toEqual([]);
    expect(impact(src(from), src(to)).changed!.map((c) => c.change)).toEqual(["moved"]);
    expect(impact(src(from), src(to), { lock: ["e"] }).lock!.violations).toHaveLength(1);
  }
  expect(REFERENCE).toContain("A move that changes only the rule's numbers has no row");
});

it("lets a piece enter a doorway's clear floor by 1 mm", () => {
  const at = (gap: number) =>
    lint(
      plan(`${SHELL}
room id=a at (0,0) size 6000x4000 uses living
door on w at 3000 width 900 swing out
furniture bookcase at (2800,${100 + gap}) size 400x400`),
    ).map((d) => d.code);
  for (const [code, limit] of [
    ["W_DOORWAY_BLOCKED", 300],
    ["W_EXIT_APPROACH_BLOCKED", 914],
  ] as const) {
    expect(at(limit - 1), code).not.toContain(code);
    expect(at(limit - 2), code).toContain(code);
    expect(ERROR_CATALOG[code]!.cause).toContain("1 mm or less");
  }
});

it.each(["door", "window", "opening"])("says when `archlang fix` attaches a %s off its wall", (kind) => {
  const code = `W_${kind.toUpperCase()}_OFF_WALL` as "W_DOOR_OFF_WALL";
  const offered = (tail: string, more = "") =>
    compile(
      plan(
        `wall id=w exterior thickness 200 { (0,0) (4000,0) }\n${more}\nroom at (0,0) size 4000x1000\n${kind} at (2000,500) width 900${tail}`,
      ),
    ).diagnostics.find((x) => x.code === code)?.fixes?.[0]?.applicability;
  expect(offered(" wall w")).toBe("machine-applicable");
  // A wall the statement does not name, and two walls 500 mm away each, wait for `--unsafe`.
  expect(offered("")).toBe("maybe-incorrect");
  // So does a statement on two lines, though it names its wall.
  expect(offered("\nwall w")).toBe("maybe-incorrect");
  expect(offered("", "wall id=v exterior thickness 200 { (0,1000) (4000,1000) }")).toBe("maybe-incorrect");
  expect(ERROR_CATALOG[code]!.fix).toContain(
    "the statement is on one line and shows which wall it means, and nothing stands in the way. Any other fix needs `--unsafe`.",
  );
});

it("does not print a stale line on a page", () => {
  for (const [path, stale] of [
    ["docs-site/agents.md", "about 220 KB"],
    ["docs-site/agents.md", "a narrowed result says so"],
    ["docs/analysis.md", "a narrowed result marks itself"],
    ["docs/whats-new.md", "as a level landing for now"],
    ["docs/whats-new.md", "railing is not built yet"],
    ["docs/language-reference.md", "already at `while`'s 10,000-iteration cap"],
    ["docs/error-codes.md", "already caps out at `while`'s"],
    ["docs/furniture.md", "the back on the footprint's short side"],
    ["docs/language-reference.md", "piece's back on its short side"],
    ["docs/adr/0029-furniture-relations.md", "stretched across its short side"],
  ] as const)
    expect(page(path), path).not.toContain(stale);
});

it("names only the resources the MCP server serves", () => {
  const uris = (text: string) => text.match(/archlang:\/\/[a-z-]+/g) ?? [];
  const served = new Set([...RESOURCE_DEFS.map(([, uri]) => uri), REFERENCE_TEMPLATE].flatMap(uris));
  expect(served.size).toBe(RESOURCE_DEFS.length + 1);
  // The tracked pages: a docs build also writes copies of `docs/` beside them.
  const files = execFileSync("git", ["ls-files", "docs/*.md", "docs-site/*.md"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => /^docs(-site)?\/[^/]+\.md$/.test(f));
  expect(files.length).toBeGreaterThan(20);
  for (const path of [...files, "README.md", "llms.txt", "llms-full.txt", "spec.llm.md", "packages/mcp/README.md"])
    for (const uri of uris(page(path))) expect(served, `${path}: ${uri}`).toContain(uri);
  for (const uri of uris(JSON.stringify([ERROR_CATALOG, buildManifest("0.0.0")]))) expect(served, uri).toContain(uri);
}, 30_000);
