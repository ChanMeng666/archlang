/** RM9.671: count assigned rooms, judge the building and keep decisions separate from display rounding. */
import { expect, it, vi } from "vitest";
import * as expr from "../src/expr.js";
import {
  type Intent,
  checkPredicates,
  compileIntent,
  describe,
  feedbackForResult,
  intentScope,
  makeVirtualWorld,
  validateIntent,
} from "../src/index.js";

const source = "brief";
const walls = "walls from rooms exterior 200 partition 100";
const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
const room = (size: string) => `room id=a at (0,0) size ${size}`;
const judge = (src: string, intent: Intent) => {
  const result = validateIntent(src, intent);
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return { result, scope: intentScope(src, intent, result), codes: result.violations.map((v) => v.code) };
};

it("reports each assigned bedroom and its own window count even when a window is missing", () => {
  const rooms = [
    'room id=a at (0,0) size 3000x4000 label "Bedroom"',
    'room id=b right-of a size 3000x4000 label "Bedroom"',
    'room id=c right-of b size 3000x4000 label "Bedroom"',
    walls,
  ];
  const entry = { concept: "bedroom", windows: { min: 1 } };
  const brief = { roomsInclude: [entry, entry, entry] };
  const found = [true, 'label: concept "bedroom" ok (found 1)'];
  const lit = [true, 'windows: concept "bedroom" ok (found 1)'];
  const dark = [false, 'windows: only 0 window(s) in room(s) matching "bedroom" (needed 1)'];
  const actual = expr.withStepMeter;
  for (const windows of [["window on a.top at center width 1000", "window on b.top at center width 1000"], []]) {
    const src = plan(...rooms, ...windows);
    const expected = windows.length ? [found, lit, found, lit, found, dark] : [found, dark, found, dark, found, dark];
    const { result } = judge(src, brief);
    expect(result.assertions.map((a) => [a.pass, a.detail])).toEqual(expected);
    expect(result.subscores.labels).toBe(windows.length ? 5 / 6 : 0.5);

    // A partly spent meter leaves enough work for a single matching and its checks.
    const summary = describe(src);
    const meter = vi
      .spyOn(expr, "withStepMeter")
      .mockImplementationOnce((used, fn, advice) => actual(expr.MAX_EVAL_STEPS - 600 + used, fn, advice));
    try {
      const checks = checkPredicates(compileIntent(brief), summary);
      expect(checks.map((a) => [a.pass, a.detail])).toEqual(expected);
    } finally {
      meter.mockRestore();
    }
  }
});

it("3. the same two distinct bedrooms answer the centreline and net questions", () => {
  const pair = (width: number) =>
    plan(`${room(width + "x4000")} label "卧室"`, 'room id=b right-of a size 3500x4000 label "卧室"', walls);
  const bed = { concept: "卧室", areaM2: { min: 12, source } };
  const brief = { roomsInclude: [bed, bed] };
  const { result, scope } = judge(pair(3000), brief);
  expect([result.satisfied, result.total]).toEqual([4, 4]);
  // One outer face and half the partition take 150 mm, the two ends take 200.
  expect(scope.bases.map((b) => b.net)).toEqual([
    [{ room: "a", net_m2: 2.85 * 3.8, verdict: "outside" }],
    [{ room: "b", net_m2: 12.73, verdict: "within" }],
  ]);
  expect(scope.holds).toBe(false);
  expect(judge(pair(3500), brief).scope.holds).toBe(true);
  expect(judge(pair(3000), { roomsInclude: [bed] }).scope.holds).toBe(true);
  // An entry with no area band still takes its room before the next entry.
  expect(judge(pair(3000), { roomsInclude: [{ concept: "b" }, bed] }).scope.holds).toBe(false);
  const levels = plan(
    "level 0 {",
    room("3000x4000") + ' label "卧室"',
    walls,
    "}",
    "level 1 {",
    room("3500x4000") + ' label "卧室"',
    walls,
    "}",
  );
  expect(judge(levels, brief).scope.bases.map((b) => b.net)).toEqual([
    [{ room: "a", net_m2: 10.64, verdict: "outside" }],
    [{ room: "a", net_m2: 12.54, verdict: "within" }],
  ]);
});

it("6. an entrance on either level serves the building, with a live stair", () => {
  const tower = (door: number, link = true) =>
    plan(
      ...[0, 1].flatMap((level) => [
        `level ${level} {`,
        room("4000x4000"),
        walls,
        ...(door === level ? ["door on a.top at center width 900"] : []),
        ...(link ? [`stair id=s at (500,700) size 900x2600 dir ${level ? "down" : "up"}`] : []),
        "}",
      ]),
    );
  const brief = { reachable: true };
  for (const level of [1, 0]) {
    const { result, codes } = judge(tower(level), brief);
    expect(codes).toEqual([]);
    expect(result.assertions[0]).toMatchObject({ pass: true, detail: "reachable: all 2 room(s) reachable" });
    const cut = judge(tower(level, false), brief);
    expect(cut.codes).toEqual(["E_INTENT_UNREACHABLE"]);
    expect(cut.result.assertions[0]!.detail).toContain(`no way into storey(s): ${1 - level}`);
    expect(cut.result.ok).toBe(true);
  }
  expect(judge(tower(-1), brief).codes).toEqual(["E_INTENT_NO_DOOR"]);
});

it("7. a union cap can hold even when the sum cannot", () => {
  const src = plan(`${room("3000x4000")} label "卧室"`, 'room id=b at (1500,0) size 3000x4000 label "卧室"');
  const at = (max: number) =>
    judge(src, {
      roomsInclude: [{ concept: "卧室", count: { min: 2 }, areaM2: { min: 12, source } }],
      totalAreaM2: { max, source },
    });
  const fit = at(18); // 12 + 12 − 1.5 × 4
  expect(fit.result.diagnostics.map((d) => d.code)).toContain("W_ROOM_OVERLAP");
  expect(fit.result.satisfied).toBe(3);
  expect(fit.codes).toEqual([]);
  expect(at(17.999).codes).toEqual(["E_INTENT_TOTAL_AREA"]);
  expect(at(11).codes).toEqual(["E_INTENT_INFEASIBLE", "E_INTENT_TOTAL_AREA"]);
});

it("9. an unresolved total is unmeasured, distinct from both a miss and a measured zero", () => {
  const src = plan(room("3000x4000"), "room at (5000,0) size missing x 3000");
  const brief = { totalAreaM2: { max: 1, source } };
  const r = validateIntent(src, brief);
  expect(r.diagnostics.map((d) => d.code)).toContain("E_UNKNOWN_REF");
  expect([r.satisfied, r.total, r.subscores.area]).toEqual([0, 1, 0]);
  expect(r.violations.map((v) => v.code)).toEqual(["E_INTENT_UNMEASURED"]);
  expect(r.assertions[0]!.detail).toContain("did not resolve");
  expect(feedbackForResult(r)[0]).toContain("resolve");
  const scope = intentScope(src, brief, r);
  expect(scope.unmeasured).toEqual(["/totalAreaM2"]);
  expect(scope.bases[0]!.net_total).toEqual({ verdict: "unmeasured" });
  expect(scope.holds).toBe(false);
  const fixed = src.replace("missing", "1000");
  expect(judge(fixed, brief).codes).toEqual(["E_INTENT_TOTAL_AREA"]);
  expect(judge(fixed, { totalAreaM2: { max: 15, source } }).scope.holds).toBe(true);
  expect(judge(plan(), brief).scope.bases[0]!.net_total).toEqual({ net_m2: 0, verdict: "within" });
});

it("11. width, depth and both orientations use the unrounded size and tolerance", () => {
  const src = plan(room("2999.999x4000"));
  const size = { w: 3000, h: 4000, source };
  const short = judge(src, { roomDimensions: [{ room: "a", widthMm: { min: 3000, source }, sizeMm: size }] });
  expect(short.codes).toEqual(["E_INTENT_ROOM_DIMENSION", "E_INTENT_ROOM_DIMENSION"]);
  expect(short.result.measures!.map((m) => [m.measured, m.residual])).toEqual([
    [[2999.999], [-0.001]],
    [
      [2999.999, 4000],
      [-0.001, 0],
    ],
  ]);
  for (const v of short.result.violations) expect(v.message).toContain("−0.001");
  const exact = { min: 2999.999, max: 2999.999, source };
  expect(judge(src, { roomDimensions: [{ room: "a", widthMm: exact }] }).codes).toEqual([]);
  const turned = (tolerance: number) =>
    judge(plan(room("4000x2999.999")), {
      roomDimensions: [{ room: "a", depthMm: exact, sizeMm: { ...size, tolerance } }],
    });
  expect(turned(0.001).result.measures![1]).toMatchObject({ pass: true, turned: true, residual: [-0.001, 0] });
  expect(turned(0.000999).codes).toEqual(["E_INTENT_ROOM_DIMENSION"]);
  expect(judge(plan(room("3000x4000")), { roomDimensions: [{ room: "a", sizeMm: size }] }).codes).toEqual([]);
});

it("11. translated rectangles keep their dimensions across fractional origins and chains", () => {
  const check = (src: string, room: string, w: number, h: number) =>
    judge(src, {
      roomDimensions: [
        {
          room,
          widthMm: { min: w, max: w, source },
          depthMm: { min: h, max: h, source },
          sizeMm: { w, h, source },
        },
      ],
    });
  const first = ["let w = 10000/3", room("w x 3000")];
  const chain = Array.from(
    { length: 12 },
    (_, i) => `room id=r${i} right-of ${i === 0 ? "a" : "r" + (i - 1)} size 3000x3000`,
  );
  const src = plan(...first, ...chain);
  for (const id of ["r0", "r1", "r4", "r11"]) {
    const { result, codes } = check(src, id, 3000, 3000);
    expect(codes).toEqual([]);
    expect(result.measures!.map((m) => m.residual)).toEqual([[0], [0], [0, 0]]);
  }
  for (const origin of ["1234.56,-9876.54", "-333333.33,999999.99", "28888888.88,-22222222.22"]) {
    const placed = (w: number) => plan(`room id=b at (${origin}) size ${w}x3000.01`);
    expect(check(placed(3000.01), "b", 3000.01, 3000.01).codes).toEqual([]);
    expect(check(placed(2999.999), "b", 3000, 3000.01).codes).toEqual([
      "E_INTENT_ROOM_DIMENSION",
      "E_INTENT_ROOM_DIMENSION",
    ]);
  }
});

const areaPasses = (src: string, max: number, pass: boolean) => {
  const areaM2 = { max, source };
  const brief = { roomsInclude: [{ concept: "bedroom", areaM2 }], totalAreaM2: areaM2 };
  const summary = describe(src);
  expect(summary.ok, src).toBe(true);
  const expected = [true, pass, pass];
  expect(
    validateIntent(src, brief).assertions.map((a) => a.pass),
    src,
  ).toEqual(expected);
  const replay = checkPredicates(compileIntent(brief), JSON.parse(JSON.stringify(summary)));
  expect(
    replay.map((a) => a.pass),
    src,
  ).toEqual(expected);
};

it("keeps both ceilings independent of the floor spelling and the printed hundredth", () => {
  for (const h of [8990, 9000, 9004.9999999, 9010]) {
    const ring = `(0,0) (1000,0) (1000,${h}) (0,${h})`;
    for (const shape of [
      `at (0,0) size 1000x${h}`,
      `polygon ${ring}`,
      `polygon (500,0) (1000,0) (1000,${h}) (0,${h}) (0,0)`,
    ]) {
      const src = plan("grid 0", `room ${shape} label "" uses bedroom`);
      areaPasses(src, 9, h <= 9000);
      areaPasses(src, Math.round(h * 1000) / 1e6, true);
    }
  }
});

it("identifies the bedroom whose printed area hides a shortfall", () => {
  const good = 'room id=east at (0,0) size 2000x2000 label "Bedroom"';
  const small = 'room id=west at (3000,0) size 1000x3995 label "Bedroom"';
  const brief = { roomsInclude: [{ concept: "bedroom", count: { min: 2 }, areaM2: { min: 4, source } }] };
  for (const src of [plan("grid 0", good, small), plan("grid 0", small, good)]) {
    expect(describe(src).rooms.map((r) => r.area_m2)).toEqual([4, 4]);
    const { codes, result } = judge(src, brief);
    expect(codes).toEqual(["E_INTENT_ROOM_AREA"]);
    expect(result.violations[0]?.message).toContain('only 1 room(s) matching "bedroom"');
    expect(result.violations[0]?.message).toContain('room "west" measured 3.995 m²');
    expect(feedbackForResult(result)[0]).toContain('room "west" measured 3.995 m²');
    expect(judge(src.replace("3995", "4000"), brief).codes).toEqual([]);
  }
});

it("distinguishes a hidden excess from a proved net pass", () => {
  const areaM2 = { max: 9, source };
  const brief = { roomsInclude: [{ concept: "a", areaM2 }], totalAreaM2: areaM2 };
  const read = (h: number) => judge(plan("grid 0", room(`1000x${h}`)), brief).scope.bases;
  const miss = read(9004.9997);
  expect(miss[0]?.net).toEqual([{ room: "a", net_m2: 9, verdict: "undetermined" }]);
  expect(miss[1]?.net_total).toEqual({ net_m2: 9, measured_m2: 9.005, verdict: "outside" });
  const met = read(9000);
  expect(met[0]?.net).toEqual([{ room: "a", net_m2: 9, verdict: "within" }]);
  expect(met[1]?.net_total).toEqual({ net_m2: 9, verdict: "within" });
});

it("keeps a semicircular end on the same side of a limit in all eight placements", () => {
  // The rectangle plus a half disk of radius 1000 mm falls just below
  // 9,004,999.5 mm². The schedule reads 9 m² at either location.
  const shape = "room polygon (0,0) arc (2000,0) radius 1000 cw (2000,3717.101586602551) (0,3717.101586602551)";
  for (const turn of [0, 90, 180, 270]) {
    for (const mirror of ["", " mirror x"]) {
      for (const at of [0, 33000000.1, -33000000.1]) {
        const src = plan(
          "grid 0",
          `component part() { ${shape} uses bedroom }`,
          `place part() as wing at (${at},${at}) rotate ${turn}${mirror}`,
        );
        expect(describe(src).rooms[0]?.area_m2).toBe(9);
        areaPasses(src, 9, false);
        areaPasses(src, 9.004999, true);
        areaPasses(src, 9.005, true);
      }
    }
  }
});

it("keeps the short side of a slender room at a distant origin", () => {
  // 30,000,000 × 0.30016666 = 9,004,999.8 mm².
  for (const shape of [
    "at (0,0) size 30000000x0.30016666",
    "polygon (0,0) (30000000,0) (30000000,0.30016666) (0,0.30016666)",
  ]) {
    const src = plan(
      "grid 0",
      `component cell() { room ${shape} uses bedroom }`,
      "place cell() as wing at (-33000000.1,33000000.1) mirror y",
    );
    areaPasses(src, 9, false);
    areaPasses(src, 9.005, true);
  }
});

it("retains fractional mm² on both sides of a slender floor's rounding point", () => {
  // The extra strip contributes 0.48 or 0.51 mm².
  for (const h of ["0.300000016", "0.300000017"]) {
    for (const shape of [`at (0,0) size 30000000x${h}`, `polygon (0,0) (30000000,0) (30000000,${h}) (0,${h})`]) {
      const src = plan("grid 0", `room ${shape} uses bedroom`);
      const pass = h === "0.300000016";
      areaPasses(src, 9, pass);
      for (const y of [-33000000.1, 33000000.1]) {
        const placed = plan(
          "grid 0",
          `component unit() { room ${shape} uses bedroom }`,
          `place unit() as a at (0,${y})`,
        );
        areaPasses(placed, 9, pass);
      }
      expect(judge(src, { totalAreaM2: { max: 9, source } }).scope.bases[0]?.net_total).toEqual(
        pass ? { net_m2: 9, verdict: "within" } : { net_m2: 9, measured_m2: 9.000001, verdict: "outside" },
      );
    }
  }
});

it("checks a floor found from walls against the same inclusive ceilings", () => {
  const src = plan(
    "grid 0",
    "wall exterior thickness 100 { (0,0) (3000,0) (3000,3001.5) (0,3001.5) close }",
    "room from walls at (500,500) uses bedroom",
  );
  expect(describe(src).rooms[0]?.area_m2).toBe(9);
  areaPasses(src, 9, false);
  areaPasses(src, 9.0045, true);
});

it("checks the measured floor in both copies of an imported component", () => {
  const world = makeVirtualWorld({
    "unit.arch": plan('component cell() { room id=r at (0,0) size 1000x9004.9997 label "卧室" }'),
  });
  const src = plan(
    "grid 0",
    'import "unit.arch": cell',
    "place cell() as a at (0,0)",
    "place cell() as b at (5000,0) rotate 90 mirror x",
  );
  const brief = (max: number) => ({
    roomsInclude: [{ concept: "卧室", count: { min: 2 }, areaM2: { max, source } }],
  });
  const miss = validateIntent(src, brief(9), { world });
  expect(miss.violations.map((v) => v.code)).toEqual(["E_INTENT_ROOM_AREA"]);
  expect(miss.violations[0]?.message).toContain("only 0 room(s)");
  expect(validateIntent(src, brief(9.005), { world }).ok).toBe(true);
});

it("sums the unrounded rooms across levels with and without a shared floor", () => {
  const cell = 'room id=a at (0,0) size 1000x9004.9997 label "卧室"';
  for (const other of ["", "room id=c at (5000,0) size 2000x2000"]) {
    const src = plan(
      "grid 0",
      `level 1 { ${cell} }`,
      `level 2 { ${cell} room id=b at (5000,0) size 2000x2000 ${other} }`,
    );
    expect(describe(src).totals.floor_area_all_levels_m2).toBe(22);
    const check = (max: number) => judge(src, { totalAreaM2: { max, source } }).codes;
    // 22,009,999.4 mm² rounds down once, even though each bedroom rounds up alone.
    expect(check(22.009998)).toEqual(["E_INTENT_TOTAL_AREA"]);
    expect(check(22.009999)).toEqual([]);
  }
});

it("13. half a square millimetre rounds up once for both area gates, including a JSON summary", () => {
  // 4,096,003 µm × 3,500 mm = 14,336,010.5 mm².
  const min = 14.336011;
  const check = (size: string, areaM2 = { min, source }) => {
    const src = plan(room(size));
    const brief = { roomsInclude: [{ concept: "a", areaM2 }], totalAreaM2: areaM2 };
    expect(describe(src).ok).toBe(true);
    return checkPredicates(compileIntent(brief), JSON.parse(JSON.stringify(describe(src)))).map((a) => a.pass);
  };
  expect(check("4096.003x3500")).toEqual([true, true, true]);
  expect(check("3500x4096.003")).toEqual([true, true, true]);
  const band = { min, max: min, source };
  const tie = judge(plan(room("4096.003x3500")), { totalAreaM2: band });
  expect(tie.scope.bases[0]!.net_total).toEqual({ net_m2: 14.34, verdict: "within" });
  const reflected = plan("room id=a at (-4096.003,-3500) size 4096.003x3500");
  expect(judge(reflected, { totalAreaM2: band }).codes).toEqual([]);
  const twice = plan(room("4096.003x3500"), "room id=b at (0,5000) size 4096.003x3500");
  // Two half ties together make one whole mm², not two.
  expect(judge(twice, { totalAreaM2: { min: 28.672021, max: 28.672021, source } }).codes).toEqual([]);
  expect(check("4096.002999x3500")).toEqual([true, false, false]);
  expect(check("4096.003001x3500")).toEqual([true, true, true]);
  expect(check("4096.003x3500", { min: 14.336012, source })).toEqual([true, false, false]);
});

it("RM9.762 D: translations preserve half-mm² room and total gates on the coordinate grid", () => {
  const up = Math.floor((20001 * 3005 + 5) / 10);
  const check = (src: string, expected: number) => {
    const summary = describe(src);
    expect(summary.ok, src).toBe(true);
    for (const areaM2 of [
      { min: up / 1e6, source },
      { max: (up - 1) / 1e6, source },
    ]) {
      const brief = { roomsInclude: [{ concept: "a", areaM2 }], totalAreaM2: areaM2 };
      const pass = "min" in areaM2 ? expected === up : expected < up;
      const verdicts = [true, pass, pass];
      expect(
        validateIntent(src, brief).assertions.map((a) => a.pass),
        src,
      ).toEqual(verdicts);
      const copy = JSON.parse(JSON.stringify(summary));
      expect(
        checkPredicates(compileIntent(brief), copy).map((a) => a.pass),
        src,
      ).toEqual(verdicts);
    }
  };
  const shifted = 'room id=a at (0.1,0) size 2000.1x3005 label ""';
  check(plan(shifted), up);
  check(plan("room id=a at (-2000.2,0) size 2000.1x3005"), up);
  check(plan("grid 0.1", "room id=a at (0,0.1) size 3005x2000.1"), up);
  check(plan("room id=a at (0.1,0) size 2000.099999x3005"), up - 1);
  check(plan("room id=a at (0.1,0) size 2000.100001x3005"), up);
  check(
    plan(
      'component c() { room id=a at (0.1,0) size 2000.1x3005 label "A" }',
      "place c() as t at (0,0) rotate 90 mirror x",
    ),
    up,
  );
  // The first ring has the same JSON as the translated size room. A full
  // coordinate tick either way is still visible, with or without a JSON replay.
  for (const [x, expected] of [
    ["2000.1999999999998", up],
    ["2000.199999", up - 1],
    ["2000.200001", up],
  ] as const) {
    check(plan(`room id=a polygon (0.1,0) (${x},0) (${x},3005) (0.1,3005)`), expected);
  }
  check(plan("room id=a polygon (0.1,0) (20,0) (2000.2,0) (2000.2,3005) (0.1,3005)"), up);
  // Two levels contribute two halves, rounded together.
  const both = plan("level 0 {", shifted, "}", "level 1 {", shifted, "}");
  const total = (20001 * 3005) / 5e6;
  expect(validateIntent(both, { totalAreaM2: { min: total, max: total, source } }).ok).toBe(true);
});

it("RM9.762 D: a placed polygon agrees with its JSON at a half mm²", () => {
  const src = plan(
    "component c() { room id=a polygon (0,0) (2000.1,0) (2000.1,3005) (0,3005) }",
    "place c() as t at (0.1,0)",
  );
  const brief = { totalAreaM2: { min: 6.010301, source } };
  expect(validateIntent(src, brief).ok).toBe(true);
  const summary = describe(src);
  expect(summary.ok).toBe(true);
  expect(summary.rooms[0]!.floor_polygon[1]!.x).toBe(0.1 + 2000.1);
  expect(checkPredicates(compileIntent(brief), JSON.parse(JSON.stringify(summary))).map((a) => a.pass)).toEqual([true]);
});

it("RM9.762 D: use the vertices for a placed triangle even at the edge of the model", () => {
  // Half of 2000.2 × 3005 is 3005300.5 mm².
  const min = Math.floor((20002 * 3005 + 10) / 20) / 1e6;
  const predicates = compileIntent({ totalAreaM2: { min, max: min, source } });
  for (const x of [0, 0.1, 390000.9, -31000000.2]) {
    const src = plan("component c() { room id=a polygon (0,0) (2000.2,0) (0,3005) }", `place c() as t at (${x},0)`);
    const summary = describe(src);
    expect(summary.ok, src).toBe(true);
    expect(
      checkPredicates(predicates, summary).map((a) => a.pass),
      src,
    ).toEqual([true]);
  }
});

it("RM9.762 D: add each overlap component once to the unrounded disjoint rooms", () => {
  for (const w of [1100099999, 1100100000, 1100100001]) {
    // One isolated room in millionths of a mm, then a 750 × 500 union.
    const total = (Math.floor((w * 3005 + 500000) / 1e6) + 750 * 500) / 1e6;
    const src = plan(
      room(`${w / 1e6}x3005`),
      "room id=b at (5000,0) size 500x500",
      "room id=c at (5250,0) size 500x500",
    );
    const summary = describe(src);
    expect(summary.ok).toBe(true);
    expect(summary.diagnostics.map((d) => d.code)).toContain("W_ROOM_OVERLAP");
    const brief = { totalAreaM2: { min: total, max: total, source } };
    expect(validateIntent(src, brief).ok).toBe(true);
    expect(checkPredicates(compileIntent(brief), JSON.parse(JSON.stringify(summary))).map((a) => a.pass)).toEqual([
      true,
    ]);
  }
});

it.each([0, 1, 2, 3])("RM9.762 D: translation preserves 50 placed polygon verdicts, transform %i", (turn) => {
  const pick = randomInt(97620 + turn);
  for (let i = 0; i < 50; i++) {
    const w = 10001 + 2 * pick(20000),
      h = 1005 + 10 * pick(400);
    const expected = Math.floor((w * h + 5) / 10) / 1e6;
    const predicates = compileIntent({ totalAreaM2: { min: expected, max: expected, source } });
    const read = (x: number, y: number) => {
      const src = plan(
        i % 2 ? "grid 0.1" : "",
        `component c() { room id=a polygon (0,0) (${w / 10},0) (${w / 10},${h}) (0,${h}) }`,
        `place c() as t at (${x},${y}) rotate ${90 * turn}${i % 3 ? " mirror x" : ""}`,
      );
      const summary = describe(src);
      expect(summary.ok, src).toBe(true);
      for (const data of [summary, JSON.parse(JSON.stringify(summary))]) {
        expect(
          checkPredicates(predicates, data).map((a) => a.pass),
          src,
        ).toEqual([true]);
      }
    };
    read(0, 0);
    read(pick(60000000) - 30000000 + 0.1, pick(60000000) - 30000000 + 0.7);
  }
});

it("14. the minimum uncertainty interval includes both ends and stops immediately outside them", () => {
  const src = plan(room("3200x4200"), walls); // 3 × 4 m clear
  const at = (min: number) => {
    const { scope } = judge(src, { roomsInclude: [{ concept: "a", areaM2: { min, source } }] });
    return [scope.bases[0]!.net![0]!.verdict, scope.holds];
  };
  expect(at(11.995)).toEqual(["undetermined", false]);
  expect(at(12.005)).toEqual(["undetermined", false]);
  expect(at(11.994999)).toEqual(["within", true]);
  expect(at(12.005001)).toEqual(["outside", false]);
});

it("14. a centreline ceiling met exactly also holds net", () => {
  const ceiling = (src: string, max: number) => {
    const { scope } = judge(src, { roomsInclude: [{ concept: "a", areaM2: { max, source } }] });
    return [scope.bases[0]!.net![0]!.verdict, scope.holds];
  };
  const bare = plan(room("3000x4000"));
  expect(ceiling(bare, 12)).toEqual(["within", true]);
  expect(ceiling(bare, 12.005)).toEqual(["within", true]);
  expect(ceiling(bare, 11.994999)).toEqual(["outside", false]);
  expect(ceiling(plan(room("3200x4200"), walls), 12.005)).toEqual(["within", false]);
  expect(ceiling(plan(room("3200x4200"), walls), 12.004999)).toEqual(["undetermined", false]);
  expect(ceiling(plan(room("3001.5x4000")), 12.006)).toEqual(["within", true]);
});

function randomInt(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
}

it("11. dimensions from decimal arithmetic agree with independent scaled integers", () => {
  const pick = randomInt(67111);
  const examples: [string, number][] = [["26787.74 - 24510.26", 2277.48]];
  for (let i = 0; i < 8; i++) {
    const a = 100000 + pick(400000),
      b = 100000 + pick(300000),
      c = 100 + pick(60);
    const big = 1000000 + pick(3000000000);
    examples.push(
      [`${(big + a) / 100} - ${big / 100}`, a / 100],
      [`${a / 100} + ${b / 100}`, (a + b) / 100],
      [`${a / 100} * ${c / 100}`, (a * c) / 10000],
    );
  }
  for (const [expr, w] of examples) {
    const src = plan(`let w = ${expr}`, room("w x 4816.61"));
    const summary = describe(src);
    expect(summary.ok, expr).toBe(true);
    const at = (value: number) =>
      checkPredicates(
        compileIntent({
          roomDimensions: [
            {
              room: "a",
              widthMm: { min: value, max: value, source },
              sizeMm: { w: value, h: 4816.61, source },
            },
          ],
        }),
        summary,
      ).map((r) => r.pass);
    expect(at(w), expr).toEqual([true, true]);
    expect(at(w + 0.001), expr).toEqual([false, false]);
  }
});

it("bounds matching by actual candidates and refuses an exhausted assignment without partial credit", () => {
  const base = describe(plan(room("3000x4000") + ' label ""'));
  expect(base.ok).toBe(true);
  const asks = compileIntent({ roomsInclude: [{ concept: "a", count: { min: Number.MAX_SAFE_INTEGER } }] });
  expect(checkPredicates(asks, base)[0]).toMatchObject({ pass: false, detail: expect.stringContaining("found 1") });
  const independent = compileIntent({
    rooms: 1,
    totalAreaM2: { max: 12, source },
    roomDimensions: [{ room: "a", widthMm: { min: 3000, source } }],
    reachable: true,
  });
  const dependent = compileIntent({
    roomsInclude: [
      { concept: "a", areaM2: { min: 12, source }, windows: { min: 1 }, fixtures: [{ category: "bed", min: 1 }] },
    ],
  });
  const control = checkPredicates(independent, base);
  const actual = expr.withStepMeter;
  // Start the shared meter partly spent. Later reads inherit its used count.
  const meter = vi
    .spyOn(expr, "withStepMeter")
    .mockImplementationOnce((used, fn, advice) => actual(expr.MAX_EVAL_STEPS - 40 + used, fn, advice));
  try {
    const results = checkPredicates([...dependent, ...independent], base);
    for (const r of results.slice(0, dependent.length)) expect(r).toMatchObject({ pass: false, unread: true });
    expect(results.slice(dependent.length)).toEqual(control);
    expect(results.slice(dependent.length).map((r) => r.pass)).toEqual([true, true, true, false]);
  } finally {
    meter.mockRestore();
  }
});
