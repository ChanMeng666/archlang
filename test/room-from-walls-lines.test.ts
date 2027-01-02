/** `room … from walls at (x,y)` broken over several lines (RM9.1104, #2613). */
import { expect, it } from "vitest";
import { compile, describe as describePlan, format, lint, resolvePlan } from "../src/index.js";
import { completion, hover } from "../src/lsp.js";
import { parse } from "../src/parser.js";

const shell = "wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const plan = (body: string) => `plan "House" {\n${body}\n}\n`;

/** Everything a reader of the plan gets, with the places in the source taken out. */
const read = (src: string) => {
  const drawn = compile(src, { noCache: true });
  const facts = JSON.stringify([describePlan(src), lint(src), drawn.diagnostics], (k, v: unknown) =>
    k === "span" || k === "line" ? undefined : v,
  );
  return { errors: drawn.errors.map((d) => d.message), svg: drawn.svg, facts };
};
const errors = (src: string) =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => [d.message, d.span && src.slice(d.span.start, d.span.end)]);

const tail = (point: string) => ["from", "walls", "at", point, 'label "Flur"', "uses hall"];
/** The room on one line, then broken at each gap alone, by each kind of break, then at every gap. */
const broken = (w: string[]): { one: string; rest: string[] } => {
  const gaps = w.slice(1).map((_, i) => i + 1);
  const join = (at: (i: number) => boolean, by: string) =>
    w.map((t, i) => (i && at(i) ? by : i ? " " : "") + t).join("");
  const breaks = ["\n    ", "\r\n", "\n\n", " # from walls at (1,2)\n  # walls\n  "];
  return {
    one: join(() => false, ""),
    rest: breaks.flatMap((by) => [...gaps.map((g) => join((i) => i === g, by)), join(() => true, by)]),
  };
};

const point = "(72cm + 1cm, 72cm +1cm)";
const hall = ["room", "id=flur", ...tail(point)];
const places: [string, string[], (room: string) => string][] = [
  ["a plan", hall, (room) => plan(`${shell}\n${room}`)],
  ["a plan, under a comment line", hall, (room) => plan(`${shell}\n  # the hall\n${room}`)],
  [
    "a component placed twice",
    hall,
    (room) =>
      plan(
        `component wing() {\n${shell}\n${room}\n}\nplace wing() as west at (0,0)\nplace wing() as east at (12000,0) rotate 90`,
      ),
  ],
  [
    "a for loop",
    // A name in a loop would be declared twice, so `from` follows `room` itself.
    ["room", ...tail("(i*3000 + 1000,1000)")],
    (room) => plan(`${shell}\nwall partition thickness 100 { (3000,0) (3000,4000) }\nfor i in 0..2 {\n${room}\n}`),
  ],
];

it.each(places)("reads the same room wherever the line breaks, in %s", (_, room, wrap) => {
  const { one, rest } = broken(room);
  const expected = read(wrap(one));
  expect(expected.errors).toEqual([]);
  expect(expected.svg).toContain("Flur");
  expect(expected.facts).toContain("W_NO_ENTRANCE");
  expect(rest).toHaveLength(room.length * 4);
  for (const lines of rest) expect(read(wrap(lines)), lines).toEqual(expected);
});

it("formats a broken room to text that reads back the same, comments kept", () => {
  for (const room of broken(hall).rest) {
    const src = plan(`${shell}\n${room}`);
    const printed = format(src);
    expect(read(printed), room).toEqual(read(src));
    expect(format(printed), room).toBe(printed);
    expect(printed.split("#").length, room).toBe(src.split("#").length);
    if (!room.includes("#")) expect(printed).toContain('from walls at (720 + 10, 720 + 10) label "Flur" uses hall');
  }
});

it("hovers and completes the clause on its new line", () => {
  const src = plan(`${shell}\nroom id=a\n  from\n  walls at (1000,1000)`);
  for (const word of ["from", "walls at"]) {
    const tip = hover(src, src.indexOf(word) + 1);
    expect(tip?.contents).toContain("from walls at (x, y)");
    expect(src.slice(tip?.span?.start, tip?.span?.end)).toBe("from\n  walls");
  }
  const offered = (head: string) =>
    completion(`plan "P" { ${head}`, 11 + head.length).find((c) => c.label === "from walls at")?.insertText;
  for (const head of ["room\n  ", "room id=r\n  ", "room id=r\n  fr", "room id=r # why\n  fr"]) {
    const text = offered(head);
    expect(text, head).toBe("from walls at (1000, 1000)");
    expect(errors(plan(`${shell}\n${head.replace(/fr$/, "")}${text}`))).toEqual([]);
  }
  for (const head of ["room at (0,0) size 3000x2000\n  ", "room id=r from walls at (1,2)\n  fr", "let room = 2\n  "])
    expect(offered(head), head).toBeUndefined();
});

it("leaves a name `from` or `walls` after an unfinished room to its own statement", () => {
  const post = (name: string) => `component ${name}(x,y) { column at (x,y) size 300x300 }`;
  const needs = (found: string) => [
    `Expected "at" or a relational direction (right-of|left-of|below|above) but found "${found}"`,
    found,
  ];
  // Each keeps the one error, on the word that stands where the room's place should.
  for (const [body, found] of [
    [`${post("from")}\nroom id=a\nfrom(3000,2000)`, "from"],
    [`${post("walls")}\nroom id=a\nwalls(3000,2000)`, "walls"],
    [`${post("walls")}\nroom id=a from\nwalls(3000,2000)`, "from"],
    ["let from = 1\nroom id=a\nfrom = 2", "from"],
    ["let walls = 1\nroom id=a from\nwalls = 2", "from"],
    ["room id=b at (0,0) size 3000x2000\nroom id=a\nwalls from rooms exterior 200 partition 100", "walls"],
    ["room id=b at (0,0) size 3000x2000\nroom id=a from\nwalls from rooms exterior 200 partition 100", "from"],
  ] as const)
    expect(errors(plan(body)), body).toEqual([needs(found)]);
  // The statement after a whole room stands by itself, a component named `at` included.
  for (const next of [
    `${post("from")}#from(3000,2000)`,
    `${post("walls")}#walls(3000,2000)`,
    `${post("at")}#at(3000,2000)`,
  ]) {
    const [made, call] = next.split("#");
    const src = plan(`${shell}\n${made}\nroom id=a\nfrom walls at (1000,1000)\n${call}`);
    expect(errors(src)).toEqual([]);
    expect(
      resolvePlan(src).ir?.elements.filter((e) => e.kind === "column"),
      next,
    ).toHaveLength(1);
  }
});

it("refuses a second shape on the point's line wherever the clause began", () => {
  for (const head of ["room id=a from walls at", "room id=a\nfrom\nwalls\nat"])
    for (const second of ["at (1,2)", "clear 3x4", "faces right exterior"])
      expect(parse(plan(`${head} (1000,1000) ${second}`)).diagnostics[0], `${head} ${second}`).toMatchObject({
        code: "E_PARSE",
        message: "A room from walls takes only one shape",
      });
});
