/**
 * RM9.1003: a warning about a narrow passage names every room the passage limits, and says the same whatever
 * order the rooms are written in and whichever way the page is turned.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

type Turn = { at: (x: number, y: number) => [number, number]; swap: boolean };
const W = 15000;
const H = 6000;
const TURNS: Turn[] = [
  { at: (x, y) => [x, y], swap: false },
  { at: (x, y) => [H - y, x], swap: true },
  { at: (x, y) => [W - x, H - y], swap: false },
  { at: (x, y) => [y, W - x], swap: true },
  { at: (x, y) => [W - x, y], swap: false },
  { at: (x, y) => [x, H - y], swap: false },
  { at: (x, y) => [y, x], swap: true },
  { at: (x, y) => [H - y, W - x], swap: true },
];

const NAMES = ["Study", "Bath", "浴室", "Bed", "Den"];

/** `count` rooms in a row behind one hall, whose door from outside is `front` wide and theirs `inner`. */
function plan(
  order: readonly number[],
  { turn = TURNS[0]!, front = 600, inner = 900, count = 5, names = NAMES as readonly string[], hall = "first" } = {},
): string {
  const w = W / count;
  const pt = (x: number, y: number) => `(${turn.at(x, y).join(",")})`;
  const room = (id: string, x: number, y: number, dx: number, dy: number, label: string) => {
    const [a, b] = [turn.at(x, y), turn.at(x + dx, y + dy)];
    const [sx, sy] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
    return `  room id=${id} at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${sx}x${sy} label "${label}"`;
  };
  const hallRoom = room("hall", 0, 3000, W, 3000, "Hall");
  const rows = order.map((i) => room(`r${i}`, i * w, 0, w, 3000, names[i]!));
  return [
    'plan "Row" {',
    "  units mm",
    `  wall id=shell exterior thickness 200 { ${pt(0, 0)} ${pt(W, 0)} ${pt(W, H)} ${pt(0, H)} close }`,
    `  wall id=mid partition thickness 100 { ${pt(0, 3000)} ${pt(W, 3000)} }`,
    ...Array.from(
      { length: count - 1 },
      (_, i) => `  wall partition thickness 100 { ${pt((i + 1) * w, 0)} ${pt((i + 1) * w, 3000)} }`,
    ),
    ...(hall === "first" ? [hallRoom, ...rows] : [...rows, hallRoom]),
    `  door id=front at ${pt(W / 2 + 400, H)} width ${front} wall shell`,
    ...order.map((i) => `  door id=d${i} at ${pt((i + 0.5) * w, 3000)} width ${inner} wall mid`),
    "}",
  ].join("\n");
}

const narrow = (src: string) => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
};
const on = (src: string, d: { span?: { start: number } }) => /id=(\w+)/.exec(src.slice(d.span!.start))![1];

const ORDERS = [
  [0, 1, 2, 3, 4],
  [4, 3, 2, 1, 0],
  [2, 0, 4, 1, 3],
];

suite("RM9.1003: a narrow passage names every room it limits", () => {
  it("names the first and counts the rest past four, whatever order the rooms are written in", () => {
    const said = new Set<string>();
    for (const order of ORDERS)
      for (const hall of ["first", "last"]) {
        const src = plan(order, { hall });
        const found = narrow(src);
        expect(found).toHaveLength(1);
        expect(on(src, found[0]!)).toBe("hall");
        said.add(found[0]!.message);
      }
    expect([...said]).toEqual([
      'The walk from the entrance to "Hall" squeezes to 540 mm (160 mm below the 700 mm minimum) — the bottleneck is the door from outside into "Hall", 540 mm clear. The walk to "Bath", "Bed", "Den" and 2 more meets the same bottleneck.',
    ]);
  });

  it("says the same on the page turned and mirrored", () => {
    const said = TURNS.map((turn, i) => narrow(plan(ORDERS[i % 3]!, { turn })).map((d) => d.message));
    expect(said[0]).toHaveLength(1);
    for (const s of said) expect(s).toEqual(said[0]);
  });

  it("names all of four, and says nothing more of a room alone", () => {
    expect(narrow(plan([3, 2, 1, 0], { count: 4 }))[0]!.message).toContain(
      '. The walk to "Bath", "Bed", "Study" and "浴室" meets the same bottleneck.',
    );
    for (const d of narrow(plan([1, 0], { count: 2, front: 900, inner: 600 })))
      expect(d.message).not.toContain("same bottleneck");
  });

  it("counts a room with a repeated or an empty label like any other", () => {
    const names = ["Bed", "", "Bed", "Bed", "Bed"];
    const said = ORDERS.map((order) => narrow(plan(order, { names })).map((d) => d.message));
    expect(said[0]![0]).toMatch(/and 2 more meets the same bottleneck\.$/);
    expect(said[1]).toEqual(said[0]);
    expect(said[2]).toEqual(said[0]);
  });

  it("tells rooms with no label, no id and one size apart by where they stand, not by the order written", () => {
    const said = ORDERS.map((order) =>
      narrow(plan(order, { names: ["", "", "", "", ""] }).replaceAll(/room id=r\d/g, "room")).map((d) => d.message),
    );
    expect(said[0]).toHaveLength(1);
    expect(said[0]![0]).toMatch(/and 2 more meets the same bottleneck\.$/);
    expect(said[1]).toEqual(said[0]);
    expect(said[2]).toEqual(said[0]);
  });

  it("goes away with the widths its hints give", () => {
    const [d] = narrow(plan(ORDERS[0]!));
    const width = Number(/to `width (\d+)`/.exec(d!.hints!.join(" "))![1]);
    expect(narrow(plan(ORDERS[0]!, { front: width }))).toEqual([]);
  });

  it("keeps one warning for each door of a chain, whichever room is written first", () => {
    const chain = (hallFirst: boolean) => {
      const hall = '  room id=hall at (0,3000) size 4000x3000 label "Hall"';
      const bed = '  room id=bed at (0,0) size 4000x3000 label "Bed"';
      return `plan "Chain" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,6000) (0,6000) close }
  wall id=mid partition thickness 100 { (0,3000) (4000,3000) }
${(hallFirst ? [hall, bed] : [bed, hall]).join("\n")}
  door id=front at (2000,6000) width 600 wall shell
  door id=inner at (2000,3000) width 600 wall mid
}`;
    };
    const messages = (src: string) =>
      narrow(src)
        .map((d) => d.message)
        .sort();
    expect(messages(chain(false))).toHaveLength(2);
    expect(messages(chain(false))).toEqual(messages(chain(true)));
  });

  it("names every room a stair across the door shuts off", () => {
    const shut = (order: readonly number[]) =>
      plan(order, { front: 900 }).replace(/\n}$/, "\n  stair id=st at (7200,3600) size 1400x2300 dir up\n}");
    const said = ORDERS.map((o) =>
      lint(shut(o))
        .filter((d) => d.code === "W_PATH_TOO_NARROW")
        .map((d) => d.message),
    );
    expect(said[0]).toHaveLength(1);
    expect(said[0]![0]).toMatch(
      /is blocked: .* The walk to "Bath", "Bed", "Den" and 2 more meets the same bottleneck\.$/,
    );
    expect(said[1]).toEqual(said[0]);
    expect(said[2]).toEqual(said[0]);
  });

  it("names every room past a passage a demolished wall left", () => {
    const gap = (order: readonly number[]) =>
      plan(order, { front: 900 })

        .replace(
          /\n}$/,
          [
            "",
            "  wall id=a partition thickness 100 { (0,4500) (7000,4500) }",
            "  wall id=out partition thickness 100 status demolish { (7000,4500) (7600,4500) }",
            "  wall id=b partition thickness 100 { (7600,4500) (15000,4500) }",
            "}",
          ].join("\n"),
        )
        .replace(
          / {2}room id=hall [^\n]*/,
          '  room id=hall at (0,3000) size 15000x1500 label "Hall"\n  room id=porch at (0,4500) size 15000x1500 label "Porch"',
        );
    const said = ORDERS.map((o) => narrow(gap(o)).map((d) => d.message));
    expect(said[0]).toHaveLength(1);
    expect(said[0]![0]).toMatch(
      /to "Hall" .*demolished wall stood.* The walk to "Bath", "Bed", "Den" and 2 more meets/,
    );
    expect(said[1]).toEqual(said[0]);
    expect(said[2]).toEqual(said[0]);
  });
});
