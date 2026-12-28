/** RM9.671: count assigned rooms, judge the building and keep decisions separate from display rounding. */
import { expect, it } from "vitest";
import {
  type Intent,
  checkPredicates,
  compileIntent,
  describe,
  feedbackForResult,
  intentScope,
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

it("2. a hall required by label, id or use cannot excuse an extra bedroom", () => {
  const hall = `${room("2000x4000")} label "过厅" uses hall`;
  const bedroom = "room id=b right-of a size 3000x4000 uses bedroom";
  const extraHall = 'room id=c right-of a size 2000x4000 label "过厅" uses hall';
  for (const concept of ["过厅", "a", "hall"]) {
    const brief = { rooms: 1, roomsInclude: [{ concept }] };
    expect(judge(plan(hall, bedroom), brief).codes).toEqual(["E_INTENT_ROOM_COUNT"]);
    expect(judge(plan(hall), brief).codes).toEqual([]);
    // Only one hall is needed. The other can account for the surplus.
    expect(judge(plan(hall, extraHall), brief).codes).toEqual([]);
  }
  expect(judge(plan(hall, bedroom), { rooms: 1, roomsInclude: [{ concept: "bedroom" }] }).codes).toEqual([]);
});

it("2. reserve a spare hall whenever a full assignment can leave one free", () => {
  const hall = 'room id=h at (0,0) size 3000x4000 label "Living hall"';
  const living = 'room id=l at (3000,0) size 3000x4000 label "Living room"';
  const bed = 'room id=b at (6000,0) size 3000x4000 label "Bedroom"';
  const roomsInclude = [{ concept: "living-room" }, { concept: "bedroom" }];
  for (const order of [
    [hall, living, bed],
    [living, hall, bed],
  ]) {
    const spare = judge(plan(...order), { rooms: 2, roomsInclude });
    expect(spare.codes).toEqual([]);
    expect(spare.scope.holds).toBe(true);
  }
  // A room held aside as surplus cannot also prove an area requirement.
  const needsLargeLiving = [{ concept: "living-room", areaM2: { min: 13, source } }, { concept: "bedroom" }];
  const largeHall = hall.replace("3000x4000", "3000x5000");
  const largeLiving = living.replace("3000x4000", "3000x5000");
  const conflict = judge(plan(largeHall, living, bed), { rooms: 2, roomsInclude: needsLargeLiving });
  expect(conflict.scope.holds).toBe(false);
  expect(conflict.codes).toEqual(["E_INTENT_ROOM_COUNT"]);
  expect(judge(plan(largeHall, largeLiving, bed), { rooms: 2, roomsInclude: needsLargeLiving }).scope.holds).toBe(true);
  // The only spare is obtained by moving living to l, then bedroom to b.
  const shared = living.replace("Living room", "Living bedroom");
  for (const entries of [roomsInclude, [...roomsInclude].reverse()]) {
    expect(judge(plan(hall, shared, bed), { rooms: 2, roomsInclude: entries }).codes).toEqual([]);
    expect(
      judge(plan(hall, shared, bed.replace("Bedroom", "Kitchen")), { rooms: 2, roomsInclude: entries }).codes,
    ).toEqual(["E_INTENT_ROOM_COUNT"]);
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

it("3. allocate the room that meets the area band in either requirement order", () => {
  const a = 'room id=a at (0,0) size 3000x4000 label "卧室"';
  const b = 'room id=b at (3000,0) size 3500x4000 label "卧室"';
  const plain = { concept: "卧室" };
  const large = { ...plain, areaM2: { min: 12, source } };
  for (const src of [plan(a, b, walls), plan(b, a, walls)]) {
    for (const roomsInclude of [
      [large, plain],
      [plain, large],
    ]) {
      const { result, scope } = judge(src, { roomsInclude });
      expect(result.satisfied).toBe(3);
      expect(scope.holds).toBe(true);
      expect(scope.bases[0]!.net).toEqual([{ room: "b", net_m2: 12.73, verdict: "within" }]);
    }
    const small = { ...plain, areaM2: { max: 12, source } };
    for (const roomsInclude of [
      [large, small],
      [small, large],
    ]) {
      const { scope } = judge(src, { roomsInclude });
      expect(scope.holds).toBe(true);
      expect(scope.bases.map((v) => v.net![0]!.room)).toEqual(roomsInclude.map((e) => (e === large ? "b" : "a")));
    }
    // No room clears this minimum net. The centreline band still has a witness.
    const tight = { ...plain, areaM2: { min: 14, source } };
    const miss = judge(src, { roomsInclude: [tight, plain] });
    expect(miss.result.satisfied).toBe(3);
    expect(miss.scope.holds).toBe(false);
    expect(miss.scope.bases[0]!.net).toEqual([{ room: "b", net_m2: 12.73, verdict: "outside" }]);
  }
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
  expect(ceiling(plan(room("3001.5x4000")), 12.006)).toEqual(["within", true]);
});

it("bounds matching by actual candidates and refuses an exhausted assignment without partial credit", () => {
  const base = describe(plan(room("3000x4000") + ' label ""'));
  expect(base.ok).toBe(true);
  const asks = compileIntent({ roomsInclude: [{ concept: "a", count: { min: 1_000_000 } }] });
  expect(checkPredicates(asks, base)[0]).toMatchObject({ pass: false, detail: expect.stringContaining("found 1") });
  const rooms = Array.from({ length: 1600 }, (_, i) => ({ ...base.rooms[0]!, id: `r${i}`, label: "卧室" }));
  const demand = compileIntent({ roomsInclude: [{ concept: "卧室", count: { min: 1600 } }] });
  const independent = compileIntent({
    rooms: rooms.length,
    totalAreaM2: { max: rooms.length * 12, source },
    roomDimensions: [{ room: "r0", widthMm: { min: 3000, source } }],
    reachable: true,
  });
  const summary = { ...base, rooms, totals: { ...base.totals, rooms: rooms.length, floor_area_m2: 12 * rooms.length } };
  const dependent = compileIntent({
    roomsInclude: [
      {
        concept: "卧室",
        count: { min: rooms.length },
        areaM2: { min: 12, source },
        windows: { min: 1 },
        fixtures: [{ category: "bed", min: 1 }],
      },
    ],
  });
  expect(dependent[0]).toEqual(demand[0]);
  const results = checkPredicates([...dependent, ...independent], summary);
  for (const r of results.slice(0, dependent.length)) expect(r).toMatchObject({ pass: false, unread: true });
  expect(results.slice(dependent.length)).toEqual(checkPredicates(independent, summary));
  expect(results.slice(dependent.length).map((r) => r.pass)).toEqual([true, true, true, false]);
}, 30_000);
