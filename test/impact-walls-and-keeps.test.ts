/** Impact of turning a host, naming a room exterior and editing a keep (RM9.672). */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, diffPlans, impact } from "../src/index.js";

const plan = (body: string) => `plan "P" {\n${body}\n}`;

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
    expect(added.changed.find((c) => c.derived)).toMatchObject({ change: "added", root: "unexplained", why: [] });
    const sameName = room.replace("id=r", "id=exterior");
    const r = impact(plan(sameName), plan(`${sameName}\n${derived}`));
    expect(r.ok).toBe(true);
    expect(r.changed).toMatchObject([{ kind: "wall", change: "added", root: "unexplained", why: [] }]);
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
});
