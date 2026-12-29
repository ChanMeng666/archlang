/** Point-selected rooms, from source to the final storey (RM9.702). */
import { expect, it } from "vitest";
import { compile, format } from "../src/index.js";
import { completion } from "../src/lsp.js";
import { parse } from "../src/parser.js";

const plan = (body: string) => `plan "House" {\n${body}\n}\n`;

it("keeps a distinct seed span and prints the shape before the ordinary room tail", () => {
  const src = plan(
    'let x = 900\nroom id=walls from walls at (x+100,1000) label "房" at (900,900) uses hall floor tile',
  );
  const room = parse(src).plan?.body.find((s) => s.kind === "room");
  if (room?.kind !== "room" || !room.seed) throw new Error("Missing room seed");
  expect(src.slice(room.seed.span.start, room.seed.span.end)).toBe("(x+100,1000)");
  expect(src.slice(room.seed.clauseSpan.start, room.seed.clauseSpan.end)).toBe("from walls");
  expect(room.at).toBeUndefined();
  const printed = format(src);
  expect(printed).toContain('from walls at (x + 100, 1000) label "房" at (900, 900) uses hall floor tile');
  expect(format(printed)).toBe(printed);
  const prefix = 'plan "P" { room id=r fr';
  expect(completion(prefix, prefix.length)).toContainEqual(
    expect.objectContaining({ insertText: "from walls at (1000, 1000)" }),
  );
});

it("leaves old names and missing sizes alone and rejects mixed shapes and split phrases", () => {
  for (const name of ["from", "walls"]) {
    const src = plan(`let ${name} = 2\nroom id=${name} at (${name},0) size 2000x1000`);
    expect(compile(format(src)).errors).toEqual([]);
  }
  for (const body of [
    "room at (0,0)",
    "room id=r\nfrom walls at (1,2)",
    "room from\nwalls at (1,2)",
    "room from walls\nat (1,2)",
    ...["clear 3x4", "faces right exterior", "size 3x4", "right-of r", "at (1,2)", "circle at (1,2) radius 3"].map(
      (t) => `room from walls at (1,2) ${t}`,
    ),
  ])
    expect(parse(plan(body)).diagnostics.filter((d) => d.severity === "error").length, body).toBeGreaterThan(0);
});
