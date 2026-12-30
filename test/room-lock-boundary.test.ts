/** RM9.751 protects the exact polygon boundary a room lock compares, including its curved edges. */
import { expect, it } from "vitest";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { impact } from "../src/impact.js";
import { roomAsRewritten } from "../src/room-rewriting.js";
import { runArch } from "./helpers/cli.js";

const room = (points: string) => `plan "P" { room id=r polygon ${points} }\n`;
const lock = ["r"];
const flat = "(0,0) (3000,0) (3000,3000) (0,3000)";
const middle = (y: string) => flat.replace("(3000,0)", `(1500,${y}) (3000,0)`);
const violation = { code: "E_LOCKED_ELEMENT_CHANGED", id: "r" };

function moved(a: string, b: string) {
  const report = impact(room(a), room(b), { lock });
  expect(report).toMatchObject({ ok: true, lock: { checked: true, ok: false, violations: [violation] } });
  expect(report.changed).toMatchObject([{ id: "r" }]);
}

function same(a: string, b: string) {
  expect(impact(room(a), room(b), { lock })).toMatchObject({
    ok: true,
    changed: [],
    lock: { checked: true, ok: true, violations: [] },
  });
}

it("refuses a 0.0009 mm bulge at the CLI", async () => {
  const input = `plan "P" {\nlet Y = 0\nroom id=r polygon ${middle("Y")}\n}\n`;
  const r = await runArch(["impact", "-", "--set", "Y=-0.0009", "--lock", "r", "--json"], { input });
  expect(JSON.parse(r.stdout)).toMatchObject({ lock: { checked: true, ok: false, violations: [violation] } });
  expect(r.status).toBe(2);
});

it("uses a strict 1e-6 mm boundary for a point on a straight edge", () => {
  same(flat, middle("0"));
  same(flat, middle("0.0000009"));
  moved(middle("0"), middle("0.000001"));
  moved(middle("-0.0009"), middle("0"));
  // The second sample is near the first but too far from the final edge.
  moved(flat, middle("0.0000009").replace("(3000,0)", "(1500,0.0000017) (3000,0)"));
});

it.each([-9.6, 9.6, -0.0096, 0.0096])("checks the entire closing run at scale %s", (bend) => {
  // The smaller bend peaks at 0.0024 mm. Every local chord misses by less than 1e-6 mm.
  const top = (scale: number) =>
    Array.from({ length: 99 }, (_, i) => {
      const t = (i + 1) / 100;
      return `(${30 * (i + 1)},${(scale * t * (1 - t)).toFixed(8)})`;
    });
  const outline = (scale: number) => [...top(scale), "(3000,0)", "(3000,3000)", "(0,3000)", "(0,0)"].join(" ");
  same(flat, outline(0));
  moved(outline(0), outline(bend));
});

it("reserves linear work even when a proposed shortcut has to be rejected", () => {
  const poly = Array.from({ length: 101 }, (_, i) => ({ x: i * 30, y: 0.00000096 * i * (100 - i) }));
  poly.push({ x: 3000, y: 3000 }, { x: 0, y: 3000 });
  const rewrite = () => roomAsRewritten({ kind: "room", id: "r", at: poly[0]!, size: { w: 3000, h: 3000 }, poly });
  const cost = 8 * poly.length;
  expect(withStepMeter(0, rewrite)).toMatchObject({
    used: cost,
    value: { poly: expect.arrayContaining([{ x: 1500, y: poly[50]!.y }]) },
  });
  expect(withStepMeter(MAX_EVAL_STEPS - cost + 1, rewrite)).toHaveProperty("signal");
});

const arc = (y: string, radius: number) => `(0,0) (4000,${y}) (4000,0) arc (4000,4000) radius ${radius} cw (0,4000)`;

it.each(["0.0005", "0.0000004"])("retains an arc after a neighbouring point %s mm away", (y) => {
  moved(arc(y, 2500), arc(y, 2503));
});

it("keeps the arc when the extra point merges into its start", () => {
  same("(0,0) (4000,0) arc (4000,4000) radius 2500 cw (0,4000)", arc("0.0000004", 2500));
  same("(0,4000) (4000,4000) arc (4000,0) radius 2500 ccw (0,0)", arc("0.0000004", 2500));
});
