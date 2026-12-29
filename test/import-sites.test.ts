/** Multi-file diagnostics point to the statement in its own source (RM9.740). */
import { expect, it } from "vitest";
import { compile, lint, makeVirtualWorld } from "../src/index.js";

const plan = (body: string) => `plan "P" {\n${body}\n}\n`;
const place = "place c() as u at (0,0)";
const first = "room id=r at (0,0) size 2000x3000";

function checkSite(code: string, statement: string, body: string, whole = false) {
  const component = `component c() {\n${body}\n}`;
  const module = plan(whole ? body : component);
  const main = plan(`import "a.arch"${whole ? " as c" : ": c"}\n${place}`);
  const inline = plan(`${component}\n${place}`);
  for (const file of [undefined, "a.arch"]) {
    const source = file ? module : inline;
    const start = source.indexOf(statement);
    expect(start).toBeGreaterThan(0);
    const result = file ? compile(main, { world: makeVirtualWorld({ [file]: module }) }) : compile(inline);
    const hits = result.diagnostics.filter((d) => d.code === code);
    expect(hits.map((d) => [d.file, d.span])).toEqual([[file, { start, end: start + statement.length }]]);
  }
}

it("D1 names the file of the duplicate declaration", () => {
  const second = "room id=r at (3000,0) size 1000x2000";
  checkSite("E_DUP_ID", second, `${first}\n${second}`);
});

it("D2 names the file of the second overlapping room", () => {
  const second = "room id=t at (0,0) size 1000x2000";
  checkSite("W_ROOM_OVERLAP", second, `${first}\n${second}`);
});

it("D3 names the file of furniture referencing an unknown room", () => {
  const bed = "furniture bed at (0,0) in r";
  checkSite("E_FURN_ROOM", bed, `\n${bed}`, true);
});

it.each([
  ["E_ROOM_CLEAR_EDGE", "", "faces top partition"],
  ["E_ROOM_CLEAR", " { except a }", "3000x3000"],
])("%s points into the room even when another file derives its walls", (code, except, clause) => {
  const room = "room id=a at (0,0) clear 3000x3000 faces top partition";
  const walls = `walls from rooms exterior 200 partition 100${except}`;
  const call = 'import "a.arch" as c\nc()';
  for (const [main, body, file] of [
    [plan(`${room}\n${walls}`), "", undefined],
    [plan(`${call}\n${walls}`), plan(room), "a.arch"],
    [plan(`${room}\n${call}`), plan(walls), undefined],
  ] as const) {
    const world = makeVirtualWorld({ "a.arch": body });
    const hits = compile(main, { world }).diagnostics.filter((d) => d.code === code);
    expect(hits.map((d) => d.file)).toEqual([file]);
    const { start, end } = hits[0]!.span!;
    expect((file ? body : main).slice(start, end)).toBe(clause);
  }
});

it("D5 keeps each storey when a foreign token falls inside the root keep offsets", () => {
  const keep = "keep stacked r on levels 1 2";
  const levels = [1, 2]
    .map((n) => `level ${n} { room id=r at (0,0) size 3000x2000\nplace c() as u at (4500,0) }`)
    .join("\n");
  const room = "room at (0,0) size bad x 3000";
  for (const body of [undefined, room, `# padding\n${room}`]) {
    const file = body ? "a.arch" : undefined;
    const decl = body ? 'import "a.arch" as c' : `component c() {\n${room}\n}`;
    const main = plan(`${keep}\n${decl}\n${levels}`);
    const world = makeVirtualWorld({ "a.arch": plan(body ?? "") });
    const start = (body ? plan(body) : main).indexOf("bad");
    const hits = compile(main, { world }).diagnostics.filter((d) => d.code === "E_UNKNOWN_REF");
    expect(hits.map((d) => [d.level, d.file, d.span])).toEqual([
      [1, file, { start, end: start + 3 }],
      [2, file, { start, end: start + 3 }],
    ]);
  }
});

it("a derived opening keeps its clause's file through placement", () => {
  const clause = "open between a and b width 2700";
  const body = [
    "room id=a at (0,0) size 3000x3000",
    "room id=b right-of a size 3000x3000",
    `walls from rooms exterior 200 partition 100 { ${clause} }`,
  ].join("\n");
  const world = makeVirtualWorld({ "a.arch": plan(body) });
  for (const file of [undefined, "a.arch"]) {
    const decl = file ? 'import "a.arch" as c' : `component c() {\n${body}\n}`;
    const main = plan(`${decl}\n${place}`);
    const hits = lint(main, { world }).filter((d) => d.code === "W_OPENING_AT_JUNCTION");
    expect(hits.map((d) => d.file)).toEqual([file]);
    const { start, end } = hits[0]!.span!;
    expect((file ? plan(body) : main).slice(start, end)).toBe(clause);
  }
});
