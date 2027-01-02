/**
 * `dims auto walls` beside an outside wall slightly off square (RM9.1119): a partition is on a facade's chain only when
 * it reaches that facade. Read as an endless line, a wall nearly square to the facade was within reach of a partition
 * that stops metres short, and its two faces were marked on a wall it never meets.
 *
 * The partition is the one wall 100 mm thick, so the figure 100 counts the chains it is on.
 */

import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { sha256 } from "./helpers/digest.js";

type P = readonly [number, number];
type Turn = (p: P) => P;
const TURNS: readonly Turn[] = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]];
/** The house of the report: two wings, and between them a wall `off` mm out of square over 4 m. */
const house = (off: number): P[] => [[0, 0], [9000, 0], [9000, 4000], [5000 + off, 4000], [5000, 8000], [0, 8000]]; // biome-ignore format: a table
const at = (ps: readonly P[], f: Turn): string => ps.map((p) => `(${f(p).join(",")})`).join(" ");
const body = (off: number, x: number, end: number, f: Turn = (p) => p): string =>
  `wall exterior thickness 200 { ${at(house(off), f)} close }
  wall partition thickness 100 { ${at([[x, 0], [x, end]], f)} }`; // biome-ignore format: a table
const plan = (inner: string, units = ""): string => `plan "P" {\n  ${units}\n  dims auto walls\n  ${inner}\n}`;

/** The chain figures, page by page. */
const figures = (src: string): string[] => {
  const { scene, errors } = compile(src, { noCache: true });
  expect(errors, src).toEqual([]);
  return (scene as Scene).nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : []));
};
const chains = (src: string): number => figures(src).filter((t) => t === "100").length;

it("the plan of the report has the partition on the one facade it starts from", () => {
  const figs = figures(plan(body(7, 5003, 1500)));
  // The facade it stops short of, the left one, and the one it starts from, on which it stands at 5003.
  expect(figs.slice(0, 11)).toEqual(["200", "8800", "200", "200", "7800", "200", "200", "4853", "100", "3847", "200"]);
});

it("holds at each turn, mirrored, either way out of square, in a component and on each storey", () => {
  for (const mirror of [false, true])
    for (const turn of TURNS)
      for (const off of [1, 7, 300, -7]) {
        const f: Turn = ([x, y]) => turn([mirror ? -x : x, y]);
        const x = 5000 + off / 2;
        // Far short, and a millimetre short of the wall it heads for. Each meets one facade.
        for (const end of [1500, 3899]) expect(chains(plan(body(off, x, end, f))), `${off} ${end}`).toBe(1);
      }
  // Run to the corner, it meets the facade of the far wing too.
  for (const turn of TURNS) for (const end of [3900, 4000]) expect(chains(plan(body(7, 5003, end, turn)))).toBe(2);

  const comp = `component c() { ${body(7, 5003, 1500)} }\n  place c() as k at (300,500) rotate 90 mirror x`;
  expect(chains(plan(comp))).toBe(1);
  const storeys = plan(`level 1 { ${body(7, 5003, 1500)} }\n  level 2 { ${body(0, 5003, 1500)} }`);
  for (const level of [1, 2]) {
    const { scene } = compile(storeys, { noCache: true, level });
    const texts = (scene as Scene).nodes.flatMap((n) =>
      n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : [],
    );
    expect(texts.filter((t) => t === "100")).toHaveLength(1);
  }
  const feet =
    plan(`wall exterior thickness 8in { (0ft,0ft) (30ft,0ft) (30ft,13ft) (16ft1in,13ft) (16ft,26ft) (0ft,26ft) close }
  wall partition thickness 4in { (16ft0.5in,0ft) (16ft0.5in,5ft) }`);
  expect(figures(feet).filter((t) => t === "102")).toHaveLength(1);
});

it("moves nothing on a square house or a clearly sloped one", () => {
  const rows: string[] = [];
  for (const off of [0, 705, 1200, -900])
    for (const x of [5000, 5003, 5400])
      for (const end of [1500, 3900, 4000, 8000])
        for (const turn of TURNS) {
          const src = plan(body(off, x, end, turn));
          const out = compile(src, { noCache: true });
          rows.push(out.svg, JSON.stringify(out.diagnostics), JSON.stringify(describe(src)), JSON.stringify(lint(src)));
        }
  expect(rows).toHaveLength(4 * 3 * 4 * 4 * 4);
  // Taken with the compiler before RM9.1119.
  expect(sha256(rows.join("\n"))).toBe("a3d04d6c68b2cc442238b73a6059038592692da515678e0e79d8a163ae452d05");
});
