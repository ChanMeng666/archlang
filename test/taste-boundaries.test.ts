/** Taste and profile boundaries under translation, reflection, room order and equivalent spellings. */
import { expect, it } from "vitest";
import { compile, lint, taste } from "../src/index.js";
import { tasteWithBudget, tasteWork } from "../src/taste/index.js";

it("compares clear widths after translation at drawing precision in each residential profile", () => {
  for (const [country, width] of [
    ["cn", 2000],
    ["uk", 2350],
    ["us", 2334],
  ] as const) {
    const profile = `${country}-residential-advisory`;
    for (const x of [0, 2200.4, -2200.4]) {
      const plan = (w: number) => `plan "Width" {
        room id=a at (${x},0) size ${w}x4500 uses bedroom
        walls from rooms exterior 200 partition 100
        door on a.bottom at center width 900
        window on a.top width 1200
      }`;
      expect(lint(plan(width), { profile })).toEqual([]);
      expect(lint(plan(width - 0.0005), { profile })).toEqual([]);
      expect(taste(plan(width), { profile }).advisory).toEqual([]);
      expect(lint(plan(width - 0.001), { profile }).map((d) => d.code)).toEqual(["W_ROOM_TOO_NARROW"]);
    }
  }
});

it("rounds translated half ticks and a custom width requirement on the same grid", () => {
  const check = (width: number, bedroom: number) => {
    const source = `plan "Edge" { room at (33123456.456,0) size ${width}x4500 uses bedroom }`;
    expect(compile(source).errors).toEqual([]);
    return lint(source, { ruleset: { minRoomShortSideByUseMm: { bedroom } } }).some(
      (d) => d.code === "W_ROOM_TOO_NARROW",
    );
  };
  expect(check(2149.9995, 2150)).toBe(false);
  expect(check(2150.0004, 2150.0004)).toBe(false);
  expect(check(2149.999, 2150)).toBe(true);
});

it("uses drawing precision for the parking bay, clear depth and vehicle opening", () => {
  const codes = (delta: number) => {
    const source = `plan "Garage" {
      grid 0
      room id=g at (0,4200.4) size ${2900 + delta}x${5200 + delta} uses garage
      walls from rooms exterior 200 partition 100
      door garage at (1350,4200.4) width ${2400 + delta}
    }`;
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const findings = lint(source);
    return findings.filter((d) => d.code?.startsWith("W_GARAGE")).map((d) => d.code);
  };
  const bay = lint('plan "Bay" { grid 0 room at (0,0) size 2650.6x6200 uses garage }');
  expect(bay.find((d) => d.code === "W_GARAGE_TOO_NARROW")?.message).toMatch(/2650 mm across.*50 mm short/);
  expect(codes(-0.0004)).toEqual([]);
  expect(codes(-0.001)).toEqual(["W_GARAGE_TOO_NARROW", "W_GARAGE_TOO_NARROW", "W_GARAGE_OPENING_UNDERSIZED"]);
});

function criterion(source: string, id: string, profile = "generic") {
  const report = taste(source, { profile });
  expect(report.ok).toBe(true);
  const row = report.criteria.find((c) => c.id === id);
  expect(row).toBeDefined();
  return row!;
}

it("R16 measures the jamb gap before rounding, including half ticks in a centred doorway", () => {
  const door = (y: number, h: number, station: string, width: number) =>
    criterion(
      `plan "Door" {
    grid 0
    room id=a at (0,${y}) size 3000x${h} uses living
    room id=b at (3000,${y}) size 3000x${h} uses hall
    walls from rooms exterior 200 partition 100
    door between a and b at ${station} width ${width}
  }`,
      "R16",
    );
  const near = door(0, 3000, "1050.001 from start", 900);
  expect(near.message).toContain("stands 600.001 mm");
  expect(near.evidence[0]?.fact).toContain("jamb 600.001 mm");
  const ordinary = door(0, 3000, "1050.6 from start", 900);
  expect(ordinary.message).toContain("stands 601 mm");
  expect(ordinary.evidence[0]?.fact).toContain("jamb 601 mm");
  expect(door(0, 3000, "1049.9 from start", 900).evidence[0]?.fact).toContain("jamb 600 mm");
  for (const y of [0, 0.0006, -2200.4]) {
    for (const end of ["start", "end"]) {
      expect(door(y, 3000, `1050.0006 from ${end}`, 900).score).toBe(0);
      expect(door(y, 3000, `1050.0004 from ${end}`, 900).score).toBe(1);
    }
    expect(door(y, 2100, "center", 900).score).toBe(1);
    expect(door(y, 2100, "center", 899.999).score).toBe(0);
    expect(door(y, 2100, "center", 899.998).score).toBe(0);
  }
});

function outlook(use: "living" | "hall", reverse = false, roof = "") {
  const a = `room id=a at (0,0) size 3000x3000 uses ${use}`;
  const b = "room id=b at (3000,0) size 3000x3000 uses bedroom";
  return `plan "Outlook" {
    ${(reverse ? [b, a] : [a, b]).join("\n")}
    wall id=x exterior thickness 200 { (0,0) (0,3000) }
    wall id=y partition thickness 100 { (3000,0) (3000,3000) }
    window id=outer on x at 70% width 1200
    window id=shared on y at 70% width 1200
    door on y at 20% width 900
    door on x at 20% width 900
    ${roof}
  }`;
}

it("R12 excludes indoor windows in either room order", () => {
  for (const reverse of [false, true]) {
    const source = outlook("living", reverse);
    // Only the west window looks out of the dwelling.
    const row = criterion(source, "R12");
    expect(row.score).toBe(0.5);
    expect(row.evidence).toEqual([{ ids: ["outer"], fact: "habitable windows face W" }]);
    // The bedroom's only window looks into a, so R7 finds it dark (RM9.936).
    expect(criterion(source, "R7").measured).toEqual({ num: 1, den: 2 });
    expect(taste(source).score).toBe(0.5);

    // With the outside window removed, the shared pane gives no aspect.
    const shared = source.replace("window id=outer on x at 70% width 1200", "");
    // The hall has the only exterior window, and the bedroom looks into the hall.
    const hall = outlook("hall", reverse);
    for (const [src, total] of [
      [shared, 0.5],
      [hall, 0.5],
    ] as const) {
      const inside = criterion(src, "R12");
      expect(inside.measured).toEqual({ num: 0, den: 1 });
      expect(inside.score).toBe(0);
      expect(inside.evidence).toEqual([{ ids: [], fact: "no habitable window faces outside" }]);
      expect(inside.message).toBe("No habitable room has a window facing outside: the dwelling has no aspect.");
      expect(taste(src).score).toBe(total);
    }
  }
});

it("R12 describes the bedroom roof window without denying the hall its exterior window", () => {
  const roof = `roof polygon (0,0) (6000,0) (6000,3000) (0,3000) ridge x pitch 35 eaves 2700
    roof_window at (4500,800) width 900 length 900`;
  expect(criterion(outlook("hall", false, roof), "R12")).toMatchObject({
    measured: { num: 0, den: 1 },
    score: 0,
    message: "The habitable rooms face outside only through windows in the roof: the dwelling has no aspect.",
    evidence: [{ ids: [], fact: "habitable rooms face outside only through roof windows" }],
  });
});

it("recognises a complete turn with one centre and radius, in either direction", () => {
  const plan = (shape: string) => `plan "Round" { room id=a ${shape} uses bedroom }`;
  for (const shape of [
    "circle at (3000,3000) radius 3000",
    "polygon (0,3000) arc (6000,3000) radius 3000 cw arc (0,3000) radius 3000 cw",
    "polygon (0,3000) arc (3000,6000) radius 3000 ccw arc (6000,3000) radius 3000 ccw arc (0,3000) radius 3000 ccw",
  ]) {
    const source = plan(shape);
    const report = taste(source);
    expect(report.score).toBe(0.5);
    expect(report.coverage.skipped).toContainEqual({ criterion: "R18", reason: "curved-room", room: "a" });
    expect(criterion(source, "R9").evidence[0]?.fact).toContain("aspect 1 of the circle");
    for (const row of tasteWork(source)) expect(row.work, row.id).toBeLessThanOrEqual(row.cost);
  }
  for (const shape of [
    "polygon (0,3000) arc (6000,3000) radius 3000 cw",
    "polygon (0,3000) arc (6000,3000) radius 3200 cw arc (0,3000) radius 3200 cw",
    "polygon (0,3000) arc (6000,3000) radius 3000 cw arc (0,3000) radius 3000.001 cw",
  ])
    expect(criterion(plan(shape), "R18").assessable).toBe(true);
});

it("R18 and R20 recognise 120° and 45° arcs with joins written to 0.001 mm", () => {
  const thirds =
    "polygon (6000,3000) arc (1500,5598.076) radius 3000 cw arc (1500,401.924) radius 3000 cw arc (6000,3000) radius 3000 cw";
  const eighths = `polygon (6000,3000)
    arc (5121.32,5121.32) radius 3000 cw arc (3000,6000) radius 3000 cw
    arc (878.68,5121.32) radius 3000 cw arc (0,3000) radius 3000 cw
    arc (878.68,878.68) radius 3000 cw arc (3000,0) radius 3000 cw
    arc (5121.32,878.68) radius 3000 cw arc (6000,3000) radius 3000 cw`;
  const bed = (shape: string) => `plan "P" { grid 0 room id=a ${shape} uses bedroom }`;
  for (const shape of [thirds, eighths]) {
    expect(criterion(bed(shape), "R18").assessable).toBe(false);
    expect(taste(bed(shape)).score).toBe(0.5);
    for (const [x, y, count] of [
      [8980, 3390, 2],
      [3000, 8998.999, 2],
      [3000, 8999, 0],
    ] as const) {
      const wet = `plan "Wet" { grid 0
        level 0 { room id=a ${shape} uses bath }
        level 1 { room id=b circle at (${x},${y}) radius 3000 uses bath }
      }`;
      expect(criterion(wet, "R20").measured).toEqual({ num: count, den: 2 });
      for (const row of tasteWork(wet)) expect(row.work, row.id).toBeLessThanOrEqual(row.cost);
    }
  }
  // Equal radii and a near-full turn alone do not put the displaced join on the circle.
  expect(criterion(bed(eighths.replace("5121.32,5121.32", "5121.325,5121.32")), "R18").assessable).toBe(true);
});

it("R20 compares round floors by centre distance with a strict 1 mm margin", () => {
  const stack = (x: number, y: number, radius = 3000, lower = "circle at (0,0) radius 3000") => {
    const source = `plan "Stack" {
      grid 0
      level 0 {
        room id=a ${lower} uses bath
        room id=c at (-7000,0) size 3000x3000 uses living
      }
      level 1 { room id=b circle at (${x},${y}) radius ${radius} uses bath }
    }`;
    const row = criterion(source, "R20");
    const diameter = Math.min(2 * radius, 3000 + radius - Math.hypot(x, y));
    expect(row.measured).toEqual({ num: diameter > 1 ? 2 : 0, den: 2 });
    return taste(source).score;
  };
  expect(stack(5980, 390)).toBe(0.5);
  expect(stack(5998, 0)).toBe(0.5);
  stack(-390, 5980);
  stack(5980, 390, 3000, "polygon (-3000,0) arc (3000,0) radius 3000 cw arc (-3000,0) radius 3000 cw");
  for (const x of [5998.999, 5999, 5999.001, 6000]) stack(x, 0);
  // A 3:4:5 triangle, unequal radii and the same margin away from the axes.
  stack(3000, 4000, 2001);
  stack(3000, 4000, 2001.001);
  stack(0, 0, 1000);
});

it("subtracts default warnings once per occurrence at a shared loop span", () => {
  const loop = 'plan "Loop" { for i in 1..3 { room at (i*4000,0) size (i*1200) x 2400 uses bedroom } }';
  const flat =
    'plan "Flat" { room at (4000,0) size 1200x2400 uses bedroom room at (8000,0) size 2400x2400 uses bedroom }';
  const code = "W_ROOM_TOO_SMALL";
  for (const profile of ["uk-residential-advisory", "us-residential-advisory"]) {
    for (const source of [loop, flat]) {
      // 2.88 m² misses both floors. 5.76 m² clears 4 m² but misses 6.5 and 7.5.
      expect(lint(source).filter((d) => d.code === code)).toHaveLength(1);
      expect(lint(source, { profile }).filter((d) => d.code === code)).toHaveLength(2);
      expect(taste(source, { profile }).advisory).toContainEqual({ code, warnings: 1 });
    }
    const small = loop.replace("(i*1200)", "1200");
    expect(taste(small, { profile }).advisory).toEqual([{ code: "W_ROOM_TOO_NARROW", warnings: 2 }]);
  }
});

it("counts rooms against the raw target even when their scores round to one", () => {
  const glazing = (w: number) => `plan "Light" {
    room id=a at (0,0) size 3200x4200 uses living
    walls from rooms exterior 200 partition 100
    window on a.top width ${w}
  }`;
  const aspect = (w: number) => `plan "Ratio" { room id=a at (0,0) size ${w}x3000 uses living }`;
  // A 10 m square missing a corner 5 m wide by just over 2 m tall.
  const shape = (y: number) => `plan "Shape" {
    room id=a polygon (0,0) (10000,0) (10000,${y}) (5000,${y}) (5000,10000) (0,10000) uses bedroom
  }`;
  for (const [id, miss, exact, direction] of [
    ["R7", glazing(799.99), glazing(800), "under"],
    ["R9", aspect(6000.1), aspect(6000), "over"],
    ["R18", shape(7999.99), shape(8000), "under"],
  ] as const) {
    const row = criterion(miss, id);
    expect(row.score).toBe(1);
    expect(row.measured).toEqual({ num: 0, den: 1 });
    expect(row.message).toContain("0 of 1");
    expect(row.message).toContain(`just ${direction}`);
    expect(criterion(exact, id).measured).toEqual({ num: 1, den: 1 });
  }
});

it("R17 does not claim every level meets the target when the mean rounds to one", () => {
  // With only halls R17 counts every room. The 100 pairs use 300 x axes and two y axes.
  // The last room fills a gap.
  // 302/201 exceeds 1.5, scoring 9975. With 49 perfect levels the mean is 9999.5.
  const grid = `for i in 0..2 {
    room at (i*3000,0) size 3000x3000 uses hall
    room at (i*3000,3000) size 3000x3000 uses hall
  }`;
  const source = `plan "Axes" {
    level 0 {
      for i in 0..100 {
        room at (i*9000,0) size 3000x3000 uses hall
        room at (i*9000+3000,0) size 3000x3000 uses hall
      }
      room at (6000,0) size 3000x3000 uses hall
    }
    ${Array.from({ length: 49 }, (_, i) => `level ${i + 1} { ${grid} }`).join("\n")}
  }`;
  const row = criterion(source, "R17");
  expect(row.score).toBe(1);
  expect(row.measured).toEqual({ num: 302 + 49 * 6, den: 201 + 49 * 4 });
  expect(row.message).toContain("distinct axes per room on level 0");
  expect(criterion(`plan "Grid" { ${grid} }`, "R17").message).toContain("1.5 axes per room at most");
});

it("R9 names a room missing its own target when two uses have the same aspect", () => {
  const row = criterion(
    `plan "Ratio" {
    room at (0,0) size 5000x2000 label "Washroom" uses wc
    room at (6000,0) size 5000x2000 label "Study" uses office
  }`,
    "R9",
  );
  expect(row.measured).toEqual({ num: 1, den: 2 });
  expect(row.message).toContain('"Study" is 2.5:1');
});

it("R12 reports the storey of each window while scoring all storeys together", () => {
  const floor = (n: number, side: string) => `level ${n} {
    room id=a at (0,0) size 3000x3000 uses living
    walls from rooms exterior 200 partition 100
    window id=w on a.${side} width 1000
  }`;
  const upper = floor(1, "top");
  const north = { level: 1, ids: ["w"], fact: "habitable windows face N" };
  expect(criterion(`plan "Upper" { level 0 {} ${upper} }`, "R12").evidence).toEqual([north]);
  const both = criterion(`plan "Both" { ${floor(0, "left")} ${upper} }`, "R12");
  expect(both.score).toBe(1);
  expect(both.evidence).toEqual([{ level: 0, ids: ["w"], fact: "habitable windows face W" }, north]);
  const many = Array.from({ length: 9 }, (_, i) => floor(i, "top")).join("\n");
  const capped = criterion(`plan "Many" { ${many} }`, "R12");
  expect(capped.evidence).toHaveLength(8);
  expect(capped.evidence_more).toBe(1);
});

it("R7 names the selected daylight target on both skip paths", () => {
  const source = 'plan "Empty" {}';
  for (const profile of ["generic", "uk-residential-advisory", "us-residential-advisory", "cn-residential-advisory"]) {
    const target = profile.startsWith("cn") ? "1/7" : "8 %";
    const skipped = criterion(source, "R7", profile);
    expect(skipped.reason).toBe("too-few-items");
    expect(skipped.message).toContain(`at least ${target} of`);
    const budget = tasteWithBudget(source, { profile }, 0).criteria.find((c) => c.id === "R7");
    expect(budget?.reason).toBe("taste-budget");
    expect(budget?.message).toContain(`at least ${target} of`);
  }
});

it("R16 uses the published two-decimal room area at 15 m²", () => {
  for (const [width, expected] of [
    [4998, 0],
    [4999, null],
    [5000, null],
  ] as const) {
    const source = `plan "Cutoff" {
      room id=a at (0,0) size ${width}x3000 uses living
      room id=b at (${width},0) size 2000x3000 uses hall
      walls from rooms exterior 200 partition 100
      door between a and b at center width 900
    }`;
    expect(criterion(source, "R16").score).toBe(expected);
  }
});
