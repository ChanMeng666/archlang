/** Impact of turning a host, naming a room exterior and editing a keep (RM9.672). */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, diffPlans, impact, validateIntent } from "../src/index.js";
import { rng } from "./helpers/order-shuffle.js";

const plan = (body: string) => `plan "P" {\n${body}\n}`;

suite("locked wall closure", () => {
  it.each(["(0,0) (3000,0)", "(0,0) arc (3000,0) radius 1500 cw"])("ignores close on the two-point wall %s", (path) => {
    const wall = (end: string) => plan(`wall id=w exterior thickness 100 { ${path}${end} }`);
    const report = impact(wall(" close"), wall(""), { lock: ["w"] });
    expect(report.ok).toBe(true);
    expect(report.changed).toEqual([]);
    expect(report.lock).toMatchObject({ checked: true, ok: true, violations: [] });
  });

  it("attributes a broken offset only to the wall that moved", () => {
    const walls = (end: string, y: number) =>
      plan(`wall id=a partition thickness 100 { (0,0) (3000,0)${end} }
        wall id=b partition thickness 100 { (0,${y}) (3000,${y}) }
        keep offset b from a 2000`);
    const before = walls(" close", 2000);
    expect(impact(before, walls("", 2000)).keeps).toMatchObject({ held: [], unchanged_count: 1 });
    expect(impact(before, walls("", 2500)).keeps?.broke).toMatchObject([
      { changed: ["b"], residual_mm: { before: 0, after: 500 } },
    ]);
  });

  it("still detects a triangle losing its closing edge", () => {
    const wall = (end: string) => plan(`wall id=w exterior thickness 100 { (0,0) (3000,0) (3000,4000)${end} }`);
    const report = impact(wall(" close"), wall(""), { lock: ["w"] });
    expect(report.lock).toMatchObject({ checked: true, ok: false, violations: [{ id: "w" }] });
  });
});

suite("opening jambs in impact", () => {
  const run = "(0,0) (4000,0)";
  const pivot = "(2000,-2000) (2000,2000)";
  const host = (kind: string, line: string) =>
    `wall id=p partition thickness 100 { ${line} }\n${kind} id=d on p at 2000 width 900`;

  it.each(["door", "window", "opening"])("follows both jambs of a %s with a stationary centre", (kind) => {
    const before = plan(host(kind, run));
    const after = plan(host(kind, pivot));
    const r = impact(before, after, { lock: ["d"] });
    expect(r.ok).toBe(true);
    // (1550, 0) -> (2000, -450), while the midpoint stays at (2000, 0).
    const detail = "jamb moved 450 mm right, 450 mm up";
    expect(r.changed.find((c) => c.id === "d")).toMatchObject({
      kind,
      change: "changed",
      detail,
      why: [{ via: "host", name: "p", change: "resized" }],
    });
    expect(r.held).toEqual([]);
    expect(r.lock?.violations).toMatchObject([{ id: "d", change: "changed", detail }]);
    expect(diffPlans(before, after).openings).toEqual([]);
  });

  it.each(["door", "window", "opening"])("distinguishes extension, reversal and translation for a %s", (kind) => {
    const compare = (line: string) => impact(plan(host(kind, run)), plan(host(kind, line)), { lock: ["d"] });
    const longer = compare("(0,0) (5000,0)");
    expect(longer.lock?.ok).toBe(true);
    expect(longer.changed.map((c) => c.id)).toEqual(["p"]);
    expect(longer.held.map((c) => c.id)).toEqual(["d"]);
    const reversed = compare("(4000,0) (0,0)");
    // A door's hinge follows the direction of the host. A plain opening has no handed end.
    expect(reversed.lock?.ok).toBe(kind !== "door");
    expect(reversed.changed.some((c) => c.id === "d")).toBe(kind === "door");
    expect(reversed.held.some((c) => c.id === "d")).toBe(kind !== "door");
    const translated = compare("(0,20) (4000,20)");
    expect(translated.changed.find((c) => c.id === "d")).toMatchObject({ change: "moved", detail: "moved 20 mm down" });
    expect(translated.held).toEqual([]);
  });

  const reverseRun = "(4000,0) (0,0)";
  const garage = (line: string, lift: string) =>
    plan(`wall id=p partition thickness 100 { ${line} }\ndoor garage id=d on p at 2000 width 2400 ${lift}`);

  it("ignores a host reversal for a vertical garage door but still detects a turn", () => {
    const compare = (line: string) =>
      impact(garage(run, "lift vertical"), garage(line, "lift vertical"), { lock: ["d"] });
    const same = compare(reverseRun);
    expect(same.ok).toBe(true);
    expect(same.changed.map((c) => c.id)).toEqual(["p"]);
    expect(same.held.map((c) => c.id)).toEqual(["d"]);
    expect(same.lock).toMatchObject({ checked: true, ok: true, violations: [] });
    const turn = compare(pivot);
    expect(turn.ok).toBe(true);
    const detail = "jamb moved 1200 mm right, 1200 mm up";
    expect(turn.changed.find((c) => c.id === "d")).toMatchObject({ change: "changed", detail });
    expect(turn.lock?.violations).toMatchObject([{ id: "d", detail }]);
  });

  it.each(["", "lift standard head 2200", "lift high 500 head 2000"])(
    "reports the changed face of a projecting garage door (%s)",
    (lift) => {
      const r = impact(garage(run, lift), garage(reverseRun, lift), { lock: ["d"] });
      expect(r.ok).toBe(true);
      const detail = "overhead projection changed sides";
      expect(r.changed.find((c) => c.id === "d")).toMatchObject({ change: "changed", detail });
      expect(r.held).toEqual([]);
      expect(r.lock).toMatchObject({ checked: true, ok: false, violations: [{ id: "d", detail }] });
    },
  );

  it.each([
    ["door", "", "hinge changed sides"],
    ["window casement", " hinge right", "hinge changed sides"],
    ["door double", "", "swing changed sides"],
    ["door barn", " slide both", "panels changed sides"],
    ["door pocket", " slide left", "panel changed sides"],
  ])("names what changed on a reversed %s with fixed jambs", (kind, tail, detail) => {
    const r = impact(plan(host(kind, run) + tail), plan(host(kind, reverseRun) + tail), { lock: ["d"] });
    expect(r.ok).toBe(true);
    expect(r.changed.find((c) => c.id === "d")).toMatchObject({ change: "changed", detail });
    expect(r.lock?.violations).toMatchObject([{ id: "d", detail }]);
  });

  // Neither kind takes `swing`: the face each draws comes from the floor, which a reversed wall does not move.
  it.each(["door garage", "door garage lift", "door glazed_sliding slide both"])(
    "holds a %s whose wall is only written backwards, and says when its face changed (RM9.1063)",
    (form) => {
      const [, kind, tail] = /^(door \w+) ?(.*)$/.exec(form)!;
      const clause = tail === "lift" ? "lift standard head 2200" : tail;
      // The floor above the wall (y < 0) or below it, and the wall one way or the other, level or upright.
      const src = (line: string, floor: string, at: string): string =>
        plan(
          `wall id=p exterior thickness 100 { ${line} }\nroom id=r at ${floor} size 4000x4000\n${kind} id=d at ${at} wall p width 2400 ${clause}`,
        );
      const detail = kind === "door garage" ? "overhead projection changed sides" : "panels changed sides";
      for (const [there, back, one, other, at] of [
        ["(0,0) (4000,0)", "(4000,0) (0,0)", "(0,0)", "(0,-4000)", "(2000,0)"],
        ["(0,0) (0,4000)", "(0,4000) (0,0)", "(0,0)", "(-4000,0)", "(0,2000)"],
      ] as const) {
        const same = impact(src(there, one, at), src(back, one, at), { lock: ["d"] });
        expect(same.held.map((c) => c.id)).toContain("d");
        expect(same.lock).toMatchObject({ checked: true, ok: true, violations: [] });
        for (const line of [there, back]) {
          const r = impact(src(there, one, at), src(line, other, at), { lock: ["d"] });
          expect(r.changed.find((c) => c.id === "d")).toMatchObject({ change: "changed", detail });
          expect(r.lock?.violations).toMatchObject([{ id: "d", change: "changed", detail }]);
        }
        const wide = impact(src(there, one, at), src(back, one, at).replace("2400", "2500"), { lock: ["d"] });
        expect(wide.lock?.violations[0]?.detail).not.toMatch(/swing|sides/);
      }
      // A wall turned a little past the vertical about the door: the floor is on its right before and after,
      // whichever way each is written, so the jambs moved and the face did not.
      const [lean, other] = [
        ["(50,0) (-50,4000)", "(-50,4000) (50,0)"],
        ["(0,0) (0,4000)", "(0,4000) (0,0)"],
      ] as const;
      for (const [p, q] of [
        ...other.flatMap((a) => lean.map((b) => [a, b])),
        ...lean.flatMap((a) => other.map((b) => [a, b])),
      ]) {
        const r = impact(src(p!, "(0,0)", "(0,2000)"), src(q!, "(0,0)", "(0,2000)"), { lock: ["d"] });
        expect(r.changed.find((c) => c.id === "d")?.detail, `${p} to ${q}`).toMatch(/^jamb moved /);
        expect(r.lock?.violations.map((v) => v.detail)).toEqual([expect.stringMatching(/^jamb moved /)]);
      }
    },
  );

  it("keeps a pair of pocket leaves that slide into both ends of the same opening", () => {
    const source = (line: string) => plan(`${host("door pocket", line)} slide both`);
    const r = impact(source(run), source(reverseRun), { lock: ["d"] });
    expect(r.ok).toBe(true);
    expect(r.changed.map((c) => c.id)).toEqual(["p"]);
    expect(r.held.map((c) => c.id)).toEqual(["d"]);
    expect(r.lock?.ok).toBe(true);
  });

  it("compares the upper storey's own jambs under a reflected placement", () => {
    const two = (line: string) =>
      plan(`component unit() { ${host("window", line)} }
        level 0 { ${host("window", run)} }
        level 1 { place unit() as wing at (4000,0) mirror x }`);
    const r = impact(two(run), two(pivot));
    expect(r.ok).toBe(true);
    expect(r.changed).toEqual([]);
    expect(r.other_storeys).toMatchObject([{ level: 1, held: [] }]);
    expect(r.other_storeys?.[0]?.changed.find((c) => c.id === "wing.d")).toMatchObject({ change: "changed" });
  });
});

suite("a derived wall and the room called exterior", () => {
  const rooms = (id: string | null) =>
    `${id ? `room id=${id} at (0,0) size 3000x4000 label "甲"` : ""}
     room id=b at (3000,0) size 3000x4000 label "乙"`;
  const shell = (id: string | null, thickness = 200) =>
    plan(`${rooms(id)}
      walls from rooms exterior ${thickness} partition 100
      door id=d on b.top at center width 900`);
  const name = "the exterior wall derived from the rooms";

  it("reports the shell thickness and its stationary door separately from the room", () => {
    const r = impact(shell("exterior"), shell("exterior", 400));
    expect(r.ok).toBe(true);
    expect(r.changed).toMatchObject([{ name, kind: "wall", change: "rethickened", derived: true }]);
    expect(r.changed[0]).not.toHaveProperty("id");
    expect(r.held).toMatchObject([{ id: "d", because: [{ via: "host", name, change: "rethickened" }] }]);
    expect(r.totals?.net_area_m2).toMatchObject({ before: 21.66, after: 19.8 });
  });

  it("keeps the two instances' rooms, walls and hosts apart", () => {
    const pair = (t: number) =>
      plan(`component unit(T) {
        room id=exterior at (0,0) size 3000x4000 label ""
        walls from rooms exterior T partition 100
        window id=d on exterior.top at center width 800
      }
      place unit(200) as first at (0,0)
      place unit(${t}) as second at (10000,0) mirror x`);
    const r = impact(pair(200), pair(400));
    expect(r.ok).toBe(true);
    expect(r.changed).toMatchObject([{ kind: "wall", derived: true, change: "rethickened" }]);
    expect(r.held).toMatchObject([{ id: "second.d", because: [{ via: "host", change: "rethickened" }] }]);
    expect(JSON.stringify(r)).not.toContain("\\u0000");
  });

  it("reports deletion even when the shell survives and resizes", () => {
    const r = impact(shell("exterior"), shell(null));
    expect(r.ok).toBe(true);
    expect(r.changed.filter((c) => c.kind === "room")).toMatchObject([{ id: "exterior", change: "removed" }]);
    expect(r.changed.find((c) => c.name === name)).toMatchObject({ change: "resized" });
    expect(r.changed.find((c) => c.derived && c.change === "removed")).toMatchObject({
      name: 'the partition between "exterior" and "b"',
      why: [{ via: "on", name: "exterior", change: "removed" }],
    });
  });

  it("reports both room ids on a rename, with or without derived walls", () => {
    for (const source of [shell, (id: string) => plan(rooms(id))]) {
      const r = impact(source("exterior"), source("a"));
      expect(r.ok).toBe(true);
      expect(r.changed.map((c) => [c.kind, c.id, c.change])).toEqual([
        ["room", "a", "added"],
        ["room", "exterior", "removed"],
      ]);
      expect(r.held.some((c) => c.id === "d")).toBe(false);
    }
  });
});

suite("keep comparisons", () => {
  const fixed = (width: string, grade = "") =>
    plan(`room id=a at (0,0) size ${width}x4000\nkeep fixed a.right at 1000${grade}`);

  it.each([
    ["hard", "soft"],
    ["soft", "hard"],
  ])("reports %s to %s even when both sides hold", (before, after) => {
    const grade = (g: string) => fixed("1000", g === "hard" ? "" : " soft");
    const r = impact(grade(before), grade(after));
    expect(r.ok).toBe(true);
    expect(r.keeps).toMatchObject({
      held: [{ grade: { before, after }, residual_mm: { before: 0, after: 0 }, changed: [] }],
      broke: [],
      healed: [],
      unchanged_count: 0,
    });
    expect(r.summary).toContain(`  keep fixed a.right at 1000 (${before} → ${after}): residual 0 → 0 mm`);
    expect(impact(grade(before), grade(before)).keeps).toMatchObject({ held: [], unchanged_count: 1 });
  });

  it("preserves the occurrences of a repeated keep on a grade-only edit", () => {
    const repeated = (grade: string) =>
      plan(`room id=a at (0,0) size 3000x4000
        for i in 0..2 {
          keep fixed a.left at 0${grade}
        }`);
    const r = impact(repeated(""), repeated(" soft"));
    expect(r.keeps?.held.map((k) => k.occurrence)).toEqual([1, 2]);
    expect(r.keeps?.unchanged_count).toBe(0);
  });

  it.each([
    ["1000.0005", 0.001],
    ["999.9995", -0.001],
    ["1000.0015", 0.002],
    ["999.9985", -0.002],
    ["1000.0004999999999", 0],
    ["999.9995000000001", 0],
  ] as const)("rounds the signed difference once at width %s", (width, residual) => {
    const after = fixed(width);
    expect(describe(after).keeps).toMatchObject([{ holds: residual === 0, residual_mm: residual }]);
    const broken = compile(after).diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
    expect(broken).toHaveLength(residual === 0 ? 0 : 1);
    const r = impact(fixed("1000"), after);
    expect(r.ok).toBe(true);
    expect(r.keeps?.[residual ? "broke" : "held"]).toMatchObject([{ residual_mm: { before: 0, after: residual } }]);
    expect(r.keeps?.[residual ? "held" : "broke"]).toEqual([]);
    expect(r.diagnostics.broke.some((d) => d.code === "W_KEEP_VIOLATED")).toBe(false);
  });

  it.each([
    ["1000.0005", 0.001],
    ["999.9995", -0.001],
    ["1000.0004999999999", 0],
  ] as const)("applies the same edge rounding to the other keep forms at %s", (width, residual_mm) => {
    const room = (w: string) => `room id=a at (0,0) size ${w}x4000`;
    const comparisons = describe(
      plan(`${room("1000")}
      room id=b at (0,5000) size ${width}x4000
      keep align a.right b.right
      keep offset b.right from a.left 1000
      keep equal width a b`),
    );
    const levels = describe(
      plan(`level 0 { ${room("1000")} }
      level 1 { ${room(width)} }
      keep stacked a on levels 0 1`),
    );
    expect(comparisons.ok && levels.ok).toBe(true);
    const held = { holds: residual_mm === 0, residual_mm };
    expect(comparisons.keeps).toMatchObject(["align", "offset", "equal"].map((form) => ({ form, ...held })));
    expect(levels.keeps).toMatchObject([{ form: "stacked", ...held }]);
  });

  it("distinguishes the actual edge from the target when both print on the same lattice point", () => {
    const warning = compile(fixed("999.9995")).diagnostics.find((d) => d.code === "W_KEEP_VIOLATED");
    expect(warning?.message).toContain("at x 1000; it is at x 999.9995");
    expect(warning?.hints?.[0]).toContain("`a.right` at 999.9995, the keep says 1000");
    expect(compile(fixed("1000")).diagnostics.some((d) => d.code === "W_KEEP_VIOLATED")).toBe(false);
  });

  it("retains the double scale of centres and subtracts the offset before rounding", () => {
    const src = plan(`room id=a at (0,0) size 2000.0005x4000
      room id=b at (1000.0001,5000) size 1000x3000
      keep fixed a.cx at 1000
      keep offset a.right from b.left 999.9999
      keep offset b.left from a.right -999.9999
      keep fixed a.right at 2000.0004`);
    expect(describe(src).keeps?.map((k) => k.residual_mm)).toEqual([0.0005, 0.001, -0.001, 0]);
  });
});

suite("keep figures before rounding (RM9.683)", () => {
  const compare = (a: string, b: string) =>
    plan(`room id=a at (0,0) size ${a}x4000 label "室"
      room id=b at (0,5000) size ${b}x4000 label "室"
      keep align a.right b.right
      keep offset b.right from a.left ${a}
      keep equal width a b`);
  const warnings = (source: string) => {
    const result = compile(source);
    expect(result.errors).toEqual([]);
    return result.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
  };

  it.each([
    ["1000", "999.9995", "-0.001"], // same tick
    ["999.9995", "1000", "0.001"],
    ["1000.0004", "1000.0016", "0.001"], // two ticks, but only 0.0012 apart
  ])("quotes the values behind the difference between %s and %s", (a, b, delta) => {
    const src = compare(a, b);
    const hints = warnings(src).map((d) => d.hints?.[0]);
    expect(hints).toHaveLength(3);
    for (const hint of hints) expect(hint).toContain(`rounded residual ${delta} mm`);
    expect(hints[0]).toContain(`\`b.right\` at ${b}, \`a.right\` at ${a}.`);
    expect(hints[1]).toContain(`\`b.right\` at ${b}, \`a.left\` at 0, the keep says ${a} apart.`);
    expect(hints[2]).toContain(`\`b\` ${b}, \`a\` ${a}.`);
    expect(warnings(compare(a, a))).toEqual([]);
  });

  it("quotes all three operands of a negative offset, including the requested distance", () => {
    const src = plan(`room id=a at (0,0) size 1000.0004x3000
      room id=b at (2000,4000) size 1000x3000
      keep offset a.right from b.left -1000.0001`);
    const [d] = warnings(src);
    expect(d?.message).toContain("1000.0001 mm left of");
    expect(d?.hints?.[0]).toContain("rounded residual 0.001 mm");
    expect(d?.hints?.[0]).toContain("`a.right` at 1000.0004, `b.left` at 2000, the keep says -1000.0001 apart.");
    expect(warnings(src.replace("-1000.0001", "-999.9996"))).toEqual([]);
  });

  const minimum = (width: string, mm: string) =>
    plan(`room id=r at (30000,0) size ${width}x4000 label ""
      keep min clear r ${mm}`);

  it.each([
    ["1000", "1000", 0],
    ["999.9995000000001", "1000", 0],
    ["999.9995", "1000", -0.001],
    ["999.9994999999999", "1000", -0.001],
    ["1000.0004", "1000.0006", 0],
    ["1000.0005", "1000.001", -0.001],
    ["1000.001", "1000.0005", 0.001],
  ] as const)("subtracts the minimum from the bare span once (%s minus %s)", (width, mm, residual_mm) => {
    const src = minimum(width, mm);
    expect(describe(src).keeps).toMatchObject([{ holds: residual_mm >= 0, residual_mm }]);
    expect(warnings(src)).toHaveLength(residual_mm < 0 ? 1 : 0);
  });

  it("carries the shortfall through the warning and impact, and heals at the limit", () => {
    const broken = minimum("999.9995", "1000");
    const held = minimum("1000", "1000");
    const [d] = warnings(broken);
    expect(d?.message).toContain("999.9995 mm, 0.001 mm short after rounding");
    expect(d?.hints?.[0]).toContain("clear 999.9995 mm across x");
    const r = impact(broken, held);
    expect(r.ok).toBe(true);
    expect(r.keeps?.healed).toMatchObject([{ residual_mm: { before: -0.001, after: 0 } }]);
  });

  it("reads a run square only on the lattice the same from either end", () => {
    for (const line of ["(1000,0) (1000.00049,4000)", "(1000.00049,4000) (1000,0)"]) {
      const src = plan(`room id=r at (0,0) size 3000x4000
        wall partition thickness 100 { ${line} }
        keep min clear r 1950`);
      expect(describe(src).keeps).toMatchObject([{ holds: true, measured_mm: 1950, residual_mm: 0, skipped_walls: 0 }]);
      expect(warnings(src)).toEqual([]);
    }
  });

  it.each([
    ["200.000249", 0],
    ["200.00025", -0.0005],
    ["200.000251", -0.0005],
  ] as const)("subtracts both unrounded half-thicknesses of a %s mm shell", (thickness, residual_mm) => {
    // At x = 5000, subtracting the faces as doubles gives 999.9997500000009
    // on the tie. The same 1200 minus the two half thicknesses must still fail.
    for (const x of [0, 5000]) {
      const src = plan(`room id=r at (${x},0) size 1200x4000
        walls from rooms exterior ${thickness} partition 100
        keep min clear r 1000`);
      expect(describe(src).keeps).toMatchObject([{ holds: residual_mm === 0, residual_mm, skipped_walls: 0 }]);
      expect(warnings(src)).toHaveLength(residual_mm === 0 ? 0 : 1);
    }
  });

  it("quotes the two actual edges in a stacked warning", () => {
    const src = plan(`level 0 { room id=r at (0,0) size 1000x4000 }
      level 1 { room id=r at (0,0) size 999.9995x4000 }
      keep stacked r on levels 0 1`);
    const hint = warnings(src)[0]?.hints?.[0];
    expect(hint).toContain("rounded residual -0.001 mm");
    expect(hint).toContain("right edge at 999.9995 on level 1, 1000 on level 0");
    expect(warnings(src.replace("999.9995", "1000"))).toEqual([]);
  });

  it("quotes the outer face and requested setback even when both round to 1000", () => {
    // Exact binary fractions on either side of 1000, less than half a tick away.
    const src = plan(`site { street south boundary (0,0) (20000,0) (20000,30000) (0,30000) }
      wall exterior thickness 200 { (5000,1099.99951171875) (15000,1099.99951171875) (15000,20000) (5000,20000) close }
      keep site setback rear 1000.00048828125 hard`);
    const [d] = warnings(src);
    expect(d?.message).toContain("at least 1000.00048828125 mm");
    expect(d?.message).toContain("stand 999.99951171875 mm from it, 0.001 mm short after rounding");
    expect(d?.hints?.[0]).toContain("rear 999.99951171875 mm against 1000.00048828125 mm (rounded residual -0.001 mm");
    expect(warnings(src.replace("1000.00048828125", "999.99951171875"))).toEqual([]);
  });

  it("reports an uncut width on the same ordinary ticks as its margin", () => {
    expect(describe(minimum("3333.3333", "3000")).keeps).toMatchObject([
      { holds: true, measured_mm: 3333.333, residual_mm: 333.333 },
    ]);
  });

  it.each([false, true])("limits a joined wall's band to the part inside the room (turned: %s)", (turned) => {
    const point = (x: number, y: number) => (turned ? `(${y},${x})` : `(${x},${y})`);
    const src = (start: number) =>
      plan(`room id=r at (0,0) size ${turned ? "4000x3000" : "3000x4000"}
        wall partition thickness 100 { ${point(1000, 0)} ${point(1000, 4000)} }
        wall partition thickness 100 { ${point(1000.0004, start)} ${point(1000.0004, 8000)} }
        keep min clear r 1950`);
    expect(describe(src(4000)).keeps).toMatchObject([
      { holds: true, measured_mm: 1950, residual_mm: 0, skipped_walls: 0 },
    ]);
    expect(warnings(src(4000))).toEqual([]);
    // Even a fraction of a tick inside the room now contributes its own face.
    expect(describe(src(3999.9999)).keeps).toMatchObject([
      { holds: false, measured_mm: 1949.9995, residual_mm: -0.0005, skipped_walls: 0 },
    ]);
  });

  it("sees two 0.0006 mm intrusions before rounding the clear span", () => {
    const src = plan(`room id=r at (0,0) size 1000x4000
      wall partition thickness 200.0004 { (-99.9996,-100) (-99.9996,4100) }
      wall partition thickness 200.0004 { (1099.9996,-100) (1099.9996,4100) }
      keep min clear r 1000`);
    expect(describe(src).keeps).toMatchObject([
      { holds: false, measured_mm: 999.999, residual_mm: -0.001, skipped_walls: 0 },
    ]);
    // The raw 999.9988 misses 999.9991, even though its printed 999.999 would pass.
    const at = (mm: string) => src.replace("clear r 1000", `clear r ${mm}`);
    expect(describe(at("999.9991")).keeps).toMatchObject([{ holds: false, residual_mm: -0.0005 }]);
    expect(warnings(at("999.9988"))).toEqual([]);
  });

  it.each([
    ["200.000251", 1000, 999.9995, -0.0005],
    ["200.00025", 1000, 1000, -0.0005],
    ["200.000249", 1000, 1000, 0],
    ["200.0002", 1000.0001, 1000, -0.0005],
  ] as const)("uses the same raw span for a brief and a keep with a %s mm shell", (thickness, min, measured, delta) => {
    const building = `room id=r at (0,0) size 1200x4000
      walls from rooms exterior ${thickness} partition 100`;
    const src = plan(`${building}\nkeep min clear r ${min}`);
    const intent = { roomDimensions: [{ room: "r", clearSpanMm: { min, source: "shorter clear span" } }] };
    expect(describe(src).keeps).toMatchObject([{ holds: delta === 0, measured_mm: measured, residual_mm: delta }]);
    for (const input of [src, plan(building)]) {
      const result = validateIntent(input, intent);
      expect(result.measures).toMatchObject([{ pass: delta === 0, measured: [measured], residual: [delta] }]);
      if (delta !== 0) expect(result.violations[0]?.code).toBe("E_INTENT_ROOM_DIMENSION");
    }
  });

  it("also subtracts a brief's upper bound before rounding", () => {
    const src = plan(`room id=r at (0,0) size 1200x4000
      walls from rooms exterior 199.9998 partition 100`);
    const intent = { roomDimensions: [{ room: "r", clearSpanMm: { max: 999.9999, source: "at most" } }] };
    expect(validateIntent(src, intent).measures).toMatchObject([{ pass: false, measured: [1000], residual: [0.0005] }]);
  });
});

suite("decimal room edges in clear spans (RM9.683)", () => {
  const body = (segment: string) => `room id=r at (0,1000.4) size 4000x2100.8
    wall exterior thickness 200 { (0,1000.4) (4000,1000.4) (4000,3101.2) (0,3101.2) close }
    wall partition thickness 100 { ${segment} }
    keep min clear r 1900`;
  const brief = (src: string, room: string) =>
    validateIntent(src, { roomDimensions: [{ room, clearSpanMm: { min: 1900, source: "clear width" } }] });
  const clear = (src: string, room: string) => {
    expect(describe(src)).toMatchObject({
      ok: true,
      keeps: [{ holds: true, measured_mm: 1900.8, residual_mm: 0.8, skipped_walls: 0 }],
    });
    expect(brief(src, room)).toMatchObject({ ok: true, measures: [{ measured: [1900.8], residual: [0], pass: true }] });
  };

  it("adds 1000.4 and 2100.8 as written when a partition ends at 3101.2", () => {
    clear(plan(body("(2000,3101.2) (2000,6000)")), "r");
    const inside = plan(body("(2000,3101.1999) (2000,6000)"));
    expect(describe(inside)).toMatchObject({ ok: true, keeps: [{ skipped_walls: 1 }] });
    expect(brief(inside, "r").violations[0]?.code).toBe("E_INTENT_UNMEASURED");
  });

  it.each([
    "",
    "rotate 90",
    "rotate 180",
    "rotate 270",
    "mirror x",
    "rotate 90 mirror x",
    "rotate 180 mirror x",
    "rotate 270 mirror x",
  ])("distinguishes contact from 0.0001 mm inside on all four sides after %s", (transform) => {
    const placed = (segment: string) =>
      plan(`component unit() { ${body(segment)} }\nplace unit() as u at (6000.7,9000.4) ${transform}`);
    for (const [touching, inside] of [
      ["(2000,3101.2) (2000,6000)", "(2000,3101.1999) (2000,6000)"],
      ["(2000,1000.4) (2000,0)", "(2000,1000.4001) (2000,0)"],
      ["(0,2000) (-1000,2000)", "(0.0001,2000) (-1000,2000)"],
      ["(4000,2000) (5000,2000)", "(3999.9999,2000) (5000,2000)"],
    ] as const) {
      clear(placed(touching), "u.r");
      expect(describe(placed(inside))).toMatchObject({ ok: true, keeps: [{ skipped_walls: 1 }] });
    }
  });

  it("matches integer intersections for decimal wall ends and faces just outside, on and inside each edge", () => {
    const random = rng(9683);
    const unit = 10000;
    let checked = 0;
    for (let digits = 1; digits <= 4; digits++) {
      const quantum = 10 ** (4 - digits);
      const sample = (limit: number) => Math.floor((random() * limit * unit) / quantum) * quantum;
      for (const swap of [false, true]) {
        const point = (x: number, y: number) => (swap ? `(${y / unit},${x / unit})` : `(${x / unit},${y / unit})`);
        for (const sign of [-1, 1]) {
          for (const face of [false, true]) {
            const x = sample(40000) - 20000 * unit;
            const y = sample(40000) - 20000 * unit;
            const width = 2000 * unit + sample(5000);
            const height = 2000 * unit + sample(5000);
            const half = 50 * unit + sample(100);
            const edge = sign < 0 ? x : x + width;
            const size = swap ? `${height / unit}x${width / unit}` : `${width / unit}x${height / unit}`;
            for (const step of [-1, 0, 1]) {
              const start = edge + sign * ((face ? half : 0) - step);
              const end = face ? start : edge + sign * 500 * unit;
              // Along y the short wall is strictly inside. Intersect the two
              // x intervals in 1/10000 mm integers, before writing any decimals.
              const radius = face ? half : 0;
              const left = Math.max(x, Math.min(start, end) - radius);
              const right = Math.min(x + width, Math.max(start, end) + radius);
              const a = point(start, y + 500 * unit);
              const b = point(end, y + (face ? 1300 : 500) * unit);
              const src = plan(`room id=r at ${point(x, y)} size ${size}
                wall partition thickness ${(2 * half) / unit} { ${a} ${b} }
                keep min clear r 1900`);
              expect(describe(src), src).toMatchObject({ ok: true, keeps: [{ skipped_walls: Number(right > left) }] });
              checked++;
            }
          }
        }
      }
    }
    expect(checked).toBe(96);
  });
});

suite("derived partitions at decimal T-junctions (RM9.683)", () => {
  const below = `room id=r at (0,0.1) size 4000x3000.7
    room id=a below r size 2000x3000
    room id=b right-of a size 2000x3000`;
  const beside = `room id=r at (0.1,0) size 3000.7x4000
    room id=a right-of r size 3000x2000
    room id=b below a size 3000x2000`;
  const body = (rooms: string, wall = "") => `${rooms}
    walls from rooms exterior 200 partition 100
    ${wall}
    keep min clear r 1900`;
  const check = (src: string, room = "r") => {
    expect(describe(src), src).toMatchObject({
      ok: true,
      keeps: [{ holds: true, measured_mm: 2850.7, residual_mm: 950.7, skipped_walls: 0 }],
    });
    const brief = validateIntent(src, {
      roomDimensions: [{ room, clearSpanMm: { min: 1900, source: "clear width" } }],
    });
    expect(brief).toMatchObject({ ok: true, measures: [{ measured: [2850.7], residual: [0], pass: true }] });
  };

  it.each(["grid 0", "let t = 1000/3"])(
    "keeps a derived stem outside the shared edge on either axis with %s",
    (setup) => {
      for (const rooms of [below, beside]) check(plan(`units mm\n${setup}\n${body(rooms)}`));
    },
  );

  it.each([
    "",
    "rotate 90",
    "rotate 180",
    "rotate 270",
    "mirror x",
    "rotate 90 mirror x",
    "rotate 180 mirror x",
    "rotate 270 mirror x",
  ])("measures both placed junctions after %s", (transform) => {
    for (const rooms of [below, beside]) {
      check(
        plan(`units mm
          grid 0
          component unit() { ${body(rooms)} }
          place unit() as u at (6000.7,9000.4) ${transform}`),
        "u.r",
      );
    }
  });

  it("compares a written wall end with a derived edge on either side of half a clear tick", () => {
    const source = (at: string) =>
      plan(`grid 0\n${body(below, `wall partition thickness 100 { (1500,${at}) (1500,6000.8) }`)}`);
    for (const at of ["3000.8", "3000.7999996"]) check(source(at));
    for (const at of ["3000.7999994", "3000.7999"]) {
      expect(describe(source(at))).toMatchObject({
        ok: true,
        keeps: [{ measured_mm: 2850.7, skipped_walls: 1, skipped: { not_spanning: 1 } }],
      });
    }
  });

  it("uses the same wall face for a literal and a calculated coordinate in either order", () => {
    for (const line of ["(3050.0004,500) (x,2500)", "(x,2500) (3050.0004,500)"]) {
      const src = plan(`grid 0
        let x = 0.3 + 3049.7004
        room id=r at (0,0) size 3000.0004x4000
        wall partition thickness 100 { ${line} }
        keep min clear r 1900`);
      expect(describe(src)).toMatchObject({ ok: true, keeps: [{ measured_mm: 3000, skipped_walls: 0 }] });
    }
  });

  it.each([1, 2, 3, 4])("matches 50 integer layouts with %i decimal places", (digits) => {
    const random = rng(96830 + digits);
    const unit = 10000;
    const quantum = 10 ** (4 - digits);
    const sample = (base: number, range: number) =>
      base * unit + Math.floor((random() * range * unit) / quantum) * quantum;
    for (let i = 0; i < 50; i++) {
      // Work in 1/10000 mm, with r above a and b. Transpose only when writing
      // the source. The outside ring and the shared a+b partition span r.
      const x = sample(-10000, 20000);
      const y = sample(-10000, 20000);
      const a = sample(1500, 1800);
      const b = sample(1500, 1800);
      const h = sample(2200, 5000);
      const d = sample(2000, 2500);
      const right = x + a + b;
      const bottom = y + h;
      // Only the short partition between a and b can be skipped. Intersect
      // its 100 mm band with the open rectangle in integer coordinates.
      const stem = { left: x + a - 50 * unit, right: x + a + 50 * unit, top: y + h, bottom: y + h + d };
      const skipped = Number(
        Math.min(right, stem.right) > Math.max(x, stem.left) && Math.min(bottom, stem.bottom) > Math.max(y, stem.top),
      );
      const clear = Math.min(right - 100 * unit - (x + 100 * unit), bottom - 50 * unit - (y + 100 * unit));
      const measured = Math.round(clear / 5) / 2000;
      const swap = i % 2 === 1;
      const pair = (u: number, v: number, sep: string) =>
        swap ? `${v / unit}${sep}${u / unit}` : `${u / unit}${sep}${v / unit}`;
      const rooms = `room id=r at (${pair(x, y, ",")}) size ${pair(a + b, h, "x")}
        room id=a ${swap ? "right-of" : "below"} r size ${pair(a, d, "x")}
        room id=b ${swap ? "below" : "right-of"} a size ${pair(b, d, "x")}`;
      const src = plan(`units mm\ngrid 0\n${body(rooms)}`);
      expect(describe(src), src).toMatchObject({
        ok: true,
        keeps: [{ skipped_walls: skipped, measured_mm: measured }],
      });
    }
  });
});

suite("a written wall replaced by walls from rooms (RM9.683)", () => {
  const room = 'room id=r at (0,0) size 3000x4000 label "甲"';
  const written = (w: number, t = 200) =>
    `wall id=exterior exterior thickness ${t} { (0,0) (${w},0) (${w},4000) (0,4000) close }`;
  const derived = "walls from rooms exterior 200 partition 100";
  const source = (wall: string) => plan(`${room}\n${wall}`);

  it("attributes a paired ring to the changed statement only when the wall changed", () => {
    const after = source(derived);
    const r = impact(source(written(3500)), after);
    expect(r.ok).toBe(true);
    expect(r.changed).toMatchObject([
      {
        kind: "wall",
        derived: true,
        change: "resized",
        detail: "resized (15000 mm → 14000 mm long)",
        root: "edited",
        why: [],
      },
    ]);
    expect(r.summary).toContain("    why: the written wall was replaced by walls from rooms");
    expect(r.changed[0]).not.toHaveProperty("id");
    expect(impact(source(written(3000)), after)).toMatchObject({ ok: true, changed: [] });
    expect(impact(source(written(3000, 150)), after).changed).toMatchObject([
      { change: "rethickened", root: "edited", why: [] },
    ]);
  });

  it("does not infer replacement from an unrelated deletion or a room named exterior", () => {
    const before = source(written(3500).replace("id=exterior", "id=old"));
    const added = impact(before, source(derived));
    expect(added.ok).toBe(true);
    expect(added.changed.find((c) => c.derived)).toMatchObject({ change: "added", root: "edited", why: [] });
    // The statement is new, which is the cause (RM9.932), and nothing says it took a wall's place.
    expect(added.summary.join("\n")).not.toContain("was replaced by");
    const sameName = room.replace("id=r", "id=exterior");
    const r = impact(plan(sameName), plan(`${sameName}\n${derived}`));
    expect(r.ok).toBe(true);
    expect(r.changed).toMatchObject([{ kind: "wall", change: "added", root: "edited", why: [] }]);
    expect(r.summary.join("\n")).not.toContain("was replaced by");
  });

  it("uses the upper instance's own wall and leaves an untraced placement unexplained", () => {
    const upper = (wall: string, x = 4000) =>
      plan(`component unit() { ${room}\n${wall} }
        level 0 { ${room} }
        level 1 { place unit() as wing at (${x},0) mirror x }`);
    const r = impact(upper(written(3500)), upper(derived));
    expect(r).toMatchObject({
      ok: true,
      changed: [],
      other_storeys: [{ level: 1, changed: [{ derived: true, change: "resized", root: "edited", why: [] }] }],
    });
    const moved = impact(upper(derived), upper(derived, 5000));
    expect(moved.ok).toBe(true);
    expect(moved.other_storeys?.[0]?.changed.find((c) => c.derived)).toMatchObject({
      root: "unexplained",
      why: [{ via: "on", name: "wing.r", change: "moved 1000 mm right" }],
    });
  });

  it("prefers a resized room over the simultaneous replacement of its matching wall", () => {
    const before = source(written(3000));
    const after = plan(`${room.replace("3000", "3500")}\n${derived}`);
    const r = impact(before, after);
    expect(r.ok).toBe(true);
    expect(r.changed.find((c) => c.derived)).toMatchObject({
      change: "resized",
      root: "edited",
      why: [{ via: "on", name: "r", change: "resized" }],
    });
    expect(r.summary).toContain("    why: on r (resized); that statement was edited");
    expect(r.summary.join("\n")).not.toContain("was replaced");
  });

  it("does not attribute a thickness-only change to a room resized to fit the old ring", () => {
    const r = impact(source(written(3500, 150)), plan(`${room.replace("3000", "3500")}\n${derived}`));
    expect(r.ok).toBe(true);
    expect(r.changed.find((c) => c.derived)).toMatchObject({
      change: "rethickened",
      detail: "thickness 150 mm → 200 mm",
      root: "edited",
      why: [],
    });
    expect(r.summary).toContain("    why: the written wall was replaced by walls from rooms");
    expect(r.summary.join("\n")).not.toContain("on r (resized)");
  });

  it.each([
    [room.replace("(0,0)", "(200,0)"), "moved", "moved 200 mm right"],
    [room.replace("3000", "3500"), "resized", "resized"],
  ])("traces the geometry to %s and the new thickness to the replacement", (changedRoom, change, reason) => {
    const r = impact(source(written(3000, 150)), plan(`${changedRoom}\n${derived}`));
    expect(r.ok).toBe(true);
    expect(r.changed.find((c) => c.derived)).toMatchObject({
      change,
      root: "edited",
      why: [{ via: "on", name: "r", change: reason }],
    });
    expect(r.summary).toContain(
      `    why: on r (${reason}); that statement was edited; the thickness changed when the written wall was replaced by walls from rooms`,
    );
  });

  it("names the replacement at the end of a window's host chain", () => {
    const hosted = (wall: string) => source(`${wall}\nwindow id=d on exterior at center width 800`);
    const r = impact(hosted(written(3500)), hosted(derived));
    expect(r.ok).toBe(true);
    expect(r.changed.find((c) => c.id === "d")).toMatchObject({
      root: "edited",
      why: [{ via: "host", name: "the exterior wall derived from the rooms", change: "resized" }],
    });
    expect(r.summary).toContain(
      "    why: host the exterior wall derived from the rooms (resized); the written wall was replaced by walls from rooms",
    );
    expect(r.summary.join("\n")).not.toContain("that statement was edited");
  });
});
