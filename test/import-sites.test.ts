/** Multi-file diagnostics point to the statement in its own source (RM9.740). */
import { expect, it } from "vitest";
import { compile, makeVirtualWorld } from "../src/index.js";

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
