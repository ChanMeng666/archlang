/** RM9.605: a `totalAreaM2` band's net verdict reads the plan's net floor before any rounding, never the sum of figures each rounded to 0.01 m². Expected areas are whole square millimetres counted here from the walls and rooms written, not read off the product. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe as suite, expect, it } from "vitest";
import { describe, type Intent, intentScope, validateIntent } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

/** A rectangle by its corners, in whole mm. */
type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
interface Storey {
  /** Exterior centreline rectangle and its thickness. */
  shell?: { at: Rect; t: number };
  /** Straight partitions as centreline ends (axis-parallel) and thickness. */
  parts?: { a: readonly [number, number]; b: readonly [number, number]; t: number }[];
  rooms: Rect[];
}

/** The mm² inside some room and no wall, by painting the plan's own coordinate grid in integers. */
function netMm2({ shell, parts = [], rooms }: Storey): number {
  const walls: Rect[] = parts.map(({ a, b, t }) => {
    const h = t / 2;
    return a[0] === b[0]
      ? [a[0] - h, Math.min(a[1], b[1]), a[0] + h, Math.max(a[1], b[1])]
      : [Math.min(a[0], b[0]), a[1] - h, Math.max(a[0], b[0]), a[1] + h];
  });
  if (shell) {
    const [x0, y0, x1, y1] = shell.at;
    const h = shell.t / 2;
    walls.push(
      [x0 - h, y0 - h, x1 + h, y0 + h],
      [x0 - h, y1 - h, x1 + h, y1 + h],
      [x0 - h, y0 - h, x0 + h, y1 + h],
      [x1 - h, y0 - h, x1 + h, y1 + h],
    );
  }
  const cuts = (i: 0 | 1) => [...new Set([...rooms, ...walls].flatMap((r) => [r[i], r[i + 2]!]))].sort((p, q) => p - q);
  const xs = cuts(0);
  const ys = cuts(1);
  const holds = (r: Rect, x: number, y: number) => r[0] <= x && x < r[2] && r[1] <= y && y < r[3];
  let sum = 0;
  for (let i = 1; i < xs.length; i++)
    for (let j = 1; j < ys.length; j++) {
      const x = xs[i - 1]!;
      const y = ys[j - 1]!;
      if (rooms.some((r) => holds(r, x, y)) && !walls.some((r) => holds(r, x, y))) sum += (xs[i]! - x) * (ys[j]! - y);
    }
  expect(Number.isSafeInteger(sum)).toBe(true);
  return sum;
}

const body = ({ shell, parts = [], rooms }: Storey, names?: string[]): string =>
  [
    ...(shell
      ? [
          `wall exterior thickness ${shell.t} { (${shell.at[0]},${shell.at[1]}) (${shell.at[2]},${shell.at[1]}) (${shell.at[2]},${shell.at[3]}) (${shell.at[0]},${shell.at[3]}) close }`,
        ]
      : []),
    ...parts.map((p) => `wall partition thickness ${p.t} { (${p.a.join()}) (${p.b.join()}) }`),
    ...rooms.map(
      ([x0, y0, x1, y1], i) =>
        `room id=r${i} at (${x0},${y0}) size ${x1 - x0}x${y1 - y0}${names ? ` label "${names[i % names.length]}"` : ""}`,
    ),
  ].join("\n");
const plan = (...storeys: Storey[]): string =>
  storeys.length === 1
    ? `plan "P" {\n${body(storeys[0]!)}\n}`
    : `plan "P" {\n${storeys.map((s, i) => `level ${i + 1} {\n${body(s)}\n}`).join("\n")}\n}`;

const m2 = (mm2: number) => mm2 / 1_000_000;
const read = (src: string, band: { min?: number; max?: number }) => {
  const intent: Intent = { totalAreaM2: { ...band, source: "the brief's words" } };
  const result = validateIntent(src, intent);
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const scope = intentScope(src, intent, result);
  return { result, scope, net: scope.bases[0]!.net_total!, verdict: scope.bases[0]!.net_total!.verdict };
};
/** The verdicts of a minimum 1 mm² under, at and 1 mm² over `mm2`, then of a maximum at the same three. */
const around = (src: string, mm2: number) => [
  ...[-1, 0, 1].map((d) => read(src, { min: m2(mm2 + d) }).verdict),
  ...[-1, 0, 1].map((d) => read(src, { max: m2(mm2 + d) }).verdict),
];
const EXACT = ["within", "within", "outside", "outside", "within", "within"];

/** The card's four rooms: 240 mm shell, 120 mm partitions, `clear` mm between faces, 8000 mm deep on centrelines. */
const four = (clear: number, depth = 8000): Storey => {
  const x = [0, clear + 180, 2 * clear + 300, 3 * clear + 420, 4 * clear + 600];
  return {
    shell: { at: [0, 0, x[4]!, depth], t: 240 },
    parts: [1, 2, 3].map((i) => ({ a: [x[i]!, 0], b: [x[i]!, depth], t: 120 })),
    rooms: [0, 1, 2, 3].map((i) => [x[i]!, 0, x[i + 1]!, depth]),
  };
};
/** The same storey with x and y swapped (a mirror and a quarter turn), moved off the origin. */
const turned = (s: Storey): Storey => {
  const r = ([a, b, c, d]: Rect): Rect => [b - 5000, a + 300, d - 5000, c + 300];
  const p = ([x, y]: readonly [number, number]) => [y - 5000, x + 300] as const;
  return {
    shell: { at: r(s.shell!.at), t: s.shell!.t },
    parts: s.parts!.map((w) => ({ a: p(w.b), b: p(w.a), t: w.t })),
    rooms: s.rooms.map(r).reverse(),
  };
};

const LOW = 86_943_040;
const HIGH = 87_098_240;

suite("the four rooms of the card (design/gr5-replay.md)", () => {
  it("counts the areas the card worked by hand", () => {
    expect([netMm2(four(2801)), netMm2(four(2806))]).toEqual([4 * 2801 * 7760, 4 * 2806 * 7760]);
    expect([netMm2(four(2801)), netMm2(four(2806))]).toEqual([LOW, HIGH]);
  });

  it("86.94304 m² falls short of 86.95 though its rows print 86.96", () => {
    const { result, scope, net } = read(plan(four(2801)), { min: 86.95 });
    expect(net).toEqual({ net_m2: 86.96, verdict: "outside" });
    expect(scope.holds).toBe(false);
    // The assertion itself reads wall centrelines: it passes, and scores, as it did.
    expect([result.ok, result.satisfied, result.total, scope.unmet]).toEqual([true, 1, 1, []]);
    expect(describe(plan(four(2801))).totals.net_floor_area_m2).toBe(86.96);
  });

  it("87.09824 m² meets 87.09 though its rows print 87.08", () => {
    const { result, scope, net } = read(plan(four(2806)), { min: 87.09 });
    expect(net).toEqual({ net_m2: 87.08, verdict: "within" });
    expect([scope.holds, result.ok, result.satisfied]).toEqual([true, true, 1]);
    expect(describe(plan(four(2806))).totals.net_floor_area_m2).toBe(87.08);
  });

  it("a ceiling is read the same way: 86.94304 m² is under 86.95", () => {
    expect(read(plan(four(2801)), { max: 86.95 }).net).toEqual({ net_m2: 86.96, verdict: "within" });
  });

  it("far from the bound, both answers stay plain", () => {
    const src = plan(four(2801));
    expect([read(src, { min: 80 }), read(src, { min: 89 })].map((r) => [r.verdict, r.scope.holds])).toEqual([
      ["within", true],
      ["outside", false],
    ]);
    expect(read(src, { min: 80, max: 100 }).scope.holds).toBe(true);
  });

  it("the same number is exact at the bound for every width, turned and mirrored too", () => {
    let misread = 0;
    for (let clear = 2795; clear <= 2810; clear++) {
      for (const s of [four(clear), turned(four(clear, 8010))]) {
        const mm2 = netMm2(s);
        expect(around(plan(s), mm2), `${clear}`).toEqual(EXACT);
        // How often the printed sum stands on the wrong side of a bound 0.005 m² off the floor.
        const printed = read(plan(s), { min: 1 }).net.net_m2!;
        if (Math.abs(printed - m2(mm2)) > 0.005) misread++;
      }
    }
    // The sweep is worth its name only while the printed sums really drift.
    expect(misread).toBeGreaterThanOrEqual(8);
  }, 30_000);
});

suite("the other ways a total is added up", () => {
  const ROOM: Storey = { shell: { at: [0, 0, 3601, 3523], t: 100 }, rooms: [[0, 0, 3601, 3523]] };
  /** Two rooms overlapping by 1003 mm, inside one shell. */
  const OVER: Storey = {
    shell: { at: [0, 0, 9001, 5003], t: 200 },
    rooms: [
      [0, 0, 5003, 5003],
      [4000, 0, 9001, 5003],
    ],
  };
  /** The overlapping pair, then three rooms of its row that touch and do not overlap. */
  const MIXED: Storey = {
    shell: { at: [0, 0, 18_010, 5003], t: 200 },
    rooms: [...OVER.rooms, [9001, 0, 12_004, 5003], [12_004, 0, 15_007, 5003], [15_007, 0, 18_010, 5003]],
  };

  it("one room", () => {
    expect(netMm2(ROOM)).toBe(3501 * 3423);
    expect(around(plan(ROOM), netMm2(ROOM))).toEqual(EXACT);
  });

  it("rooms with no wall read their own floors", () => {
    const s: Storey = { rooms: ROOM.rooms };
    expect(around(plan(s), 3601 * 3523)).toEqual(EXACT);
  });

  it("a floor of exactly 12 m² meets a minimum and a maximum of 12", () => {
    const s: Storey = { shell: { at: [0, 0, 4100, 3100], t: 100 }, rooms: [[0, 0, 4100, 3100]] };
    expect(read(plan(s), { min: 12, max: 12 }).verdict).toBe("within");
    expect(read(plan(s), { min: 12 }).scope.holds).toBe(true);
  });

  it("storeys: each one's rounding is left out of the building's sum", () => {
    const storeys = [four(2801), four(2801), ROOM];
    const mm2 = storeys.reduce((n, s) => n + netMm2(s), 0);
    const src = plan(...storeys);
    expect(around(src, mm2)).toEqual(EXACT);
    expect(read(src, { min: m2(mm2 + 20_000) }).net).toEqual({ net_m2: 185.9, verdict: "outside" });
  });

  it("overlapping rooms count their shared floor once", () => {
    const mm2 = netMm2(OVER);
    expect(mm2).toBe(8801 * 4803);
    expect(around(plan(OVER), mm2)).toEqual(EXACT);
  });

  it("overlapping rooms beside rooms that overlap nothing", () => {
    const mm2 = netMm2(MIXED);
    expect(mm2).toBe(17_810 * 4803);
    expect(around(plan(MIXED), mm2)).toEqual(EXACT);
    const { net_m2 } = read(plan(MIXED), { min: 1 }).net;
    // The printed sum drifts past half its own step here, so a single 0.005 m² could not cover it.
    expect(Math.abs(net_m2! - m2(mm2))).toBeGreaterThan(0.005);
  });

  it("two separate overlaps on each of two storeys", () => {
    const far = OVER.rooms.map(([a, b, c, d]): Rect => [a, b + 9007, c, d + 9007]);
    const s: Storey = { rooms: [...OVER.rooms, ...far] };
    expect(around(plan(s, s), 4 * 9001 * 5003)).toEqual(EXACT);
  });

  it("names never matter: empty, repeated and Chinese labels", () => {
    const src = (names: string[]) => `plan "P" {\n${body(MIXED, names)}\n}`;
    for (const names of [[""], ["Bed"], ["卧室", ""]]) expect(around(src(names), netMm2(MIXED))).toEqual(EXACT);
  });

  it("rooms from a loop and from a component placed twice", () => {
    const loop = 'plan "P" {\nfor i in 0..3 { room at (i * 2981, 0) size 2981x3337 }\n}';
    expect(read(loop, { min: 1 }).net.net_m2).toBeDefined();
    const n = describe(loop).rooms.length;
    expect(n).toBeGreaterThanOrEqual(3);
    expect(around(loop, n * 2981 * 3337)).toEqual(EXACT);
    const placed =
      'plan "P" {\ncomponent unit() { room id=a at (0,0) size 2981x3337 }\nplace unit() as u at (0,0)\nplace unit() as v at (2000,0)\n}';
    expect(around(placed, 4981 * 3337)).toEqual(EXACT);
  });
});

suite("what was not measured is never credited", () => {
  const pile = (n: number) =>
    Array.from({ length: n }, (_, i) => `room id=r${i} at (${i},${i}) size 4000x3000`).join("\n");

  const FAR = "room id=far at (20000,0) size 1000x1000";
  const reader = (src: string, printed: number) => (band: { min?: number; max?: number }) => {
    const { net, scope } = read(src, band);
    expect(net.net_m2).toBe(printed);
    return [net.verdict, scope.holds];
  };

  it("an overlap whose union was refused is known only between its largest room and its row sum", () => {
    // Each storey has half the plan's allowance, so the union of 250 distinct rooms of 12 m² is
    // refused and the printed total is their row sum. With the far room and the upper storey the
    // floor is at least 12 + 1 + 1 m² and at most 3000 + 1 + 1; it is really 14 + 249 × 6999 mm².
    const at = reader(
      `plan "P" {\nlevel 1 {\n${pile(250)}\n${FAR}\n}\nlevel 2 {\nroom id=t at (0,0) size 1000x1000\n}\n}`,
      3002,
    );
    expect(at({ min: 14 })).toEqual(["within", true]);
    expect(at({ min: 14.000001 })).toEqual(["undetermined", false]);
    expect(at({ min: 100 })).toEqual(["undetermined", false]);
    expect(at({ min: 3002 })).toEqual(["undetermined", false]);
    expect(at({ min: 3002.000001 })).toEqual(["outside", false]);
    expect(at({ max: 3002 })).toEqual(["within", true]);
    expect(at({ max: 3001 })).toEqual(["undetermined", false]);
    expect(at({ max: 13.9 })).toEqual(["outside", false]);
  }, 30_000);

  it("past the limit on naming the overlaps too, any room may overlap any other", () => {
    const at = reader(`plan "P" {\n${pile(650)}\n${FAR}\n}`, 7801);
    expect(at({ min: 12 })).toEqual(["within", true]);
    expect(at({ min: 12.000001 })).toEqual(["undetermined", false]);
    expect(at({ min: 7801.000001 })).toEqual(["outside", false]);
  }, 30_000);

  it("a net area past the net-area limits leaves the total unmeasured, on any storey", () => {
    // Three comb rooms of 60 teeth across 45 partitions: the third passes the storey's net-area total.
    const comb = (k: number) => {
      const x = 1000 + k * 4000;
      const pts = [[x, 400]];
      for (let j = 0; j < 60; j++) {
        const x0 = x + 100 + j * 60;
        pts.push([x0, 400], [x0, 15_000], [x0 + 30, 15_000], [x0 + 30, 400]);
      }
      pts.push([x + 3800, 400], [x + 3800, 300], [x, 300]);
      return `room id=c${k} polygon ${pts.map((p) => `(${p.join()})`).join(" ")}`;
    };
    const combs = [
      ...Array.from({ length: 45 }, (_, i) => {
        const y = 1000 + i * 300;
        return `wall partition thickness 20 { (500,${y}) (13500,${y}) }`;
      }),
      ...[0, 1, 2].map(comb),
    ].join("\n");
    for (const src of [
      `plan "P" {\n${combs}\n}`,
      `plan "P" {\nlevel 1 {\nroom id=a at (0,0) size 9000x9000\n}\nlevel 2 {\n${combs}\n}\n}`,
    ]) {
      const { net, scope, result } = read(src, { min: 1 });
      expect(result.ok).toBe(true);
      expect(net).toEqual({ verdict: "unmeasured" });
      expect(scope.holds).toBe(false);
    }
  }, 60_000);
});

suite("the CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "intent-net-total-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("validate --strict --intent: no diagnostic either way, and `scope.holds` tells the two apart", async () => {
    const got = [];
    for (const [clear, min] of [
      [2801, 86.95],
      [2806, 87.09],
    ] as const) {
      const s = four(clear);
      const doors = [1, 2, 3].map((i) => `door on p${i} at 4000 width 900`);
      const src = plan(s)
        .replace("wall exterior", "wall id=shell exterior")
        .split("wall partition")
        .reduce((a, b, i) => `${a}wall id=p${i} partition${b}`)
        .replace(/\}$/, `${doors.join("\n")}\ndoor on shell at 1500 width 1000\n}`);
      const file = join(dir, `${clear}.arch`);
      const brief = join(dir, `${clear}.json`);
      writeFileSync(file, src);
      writeFileSync(brief, JSON.stringify({ totalAreaM2: { min, source: `At least ${min} m2` } }));
      const r = await runArch(["validate", file, "--strict", "--intent", brief, "--json"]);
      const out = JSON.parse(r.stdout) as Record<string, any>;
      got.push([
        r.status,
        out.diagnostics?.length ?? 0,
        out.intent.ok,
        out.intent.scope.bases[0].net_total,
        out.intent.scope.holds,
      ]);
    }
    expect(got).toEqual([
      [0, 0, true, { net_m2: 86.96, verdict: "outside" }, false],
      [0, 0, true, { net_m2: 87.08, verdict: "within" }, true],
    ]);
  }, 60_000);
});
