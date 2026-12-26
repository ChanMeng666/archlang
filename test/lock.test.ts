/**
 * The lock check (preview-and-remodel card B1, decision D6): `impact(before, after, { lock })`
 * and `arch impact --against old.arch --lock <id,…>`. No syntax: the lock is a CLI/library
 * argument, and a lock names only an element whose `id=` its author wrote (README §2 principle 6).
 *
 * Laws: identity (a plan against itself breaks no lock), symmetry (a lock that sees an element
 * vanish one way sees it appear the other way, with the spans swapped), and the PS0.23
 * auto-id shift refused. The acceptance pair: the exterior ring, the entry door and two windows
 * locked; an interior partition moves (exit 0), then a locked window moves 100 mm (exit 2, both
 * spans).
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { ERROR_CATALOG, impact, type ImpactLock, parseLockList } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const FX = "test/fixtures";
const read = (p: string): string => readFileSync(p, "utf8");
const BEFORE = read(`${FX}/lock-before.arch`);
const LOCKS = ["shell", "entry", "w1", "w2"];
const lockOf = (a: string, b: string, ids: readonly string[] = LOCKS): ImpactLock => impact(a, b, { lock: ids }).lock!;
const plan = (body: string): string => `plan "t" {\n  units mm\n  grid 50\n${body}\n}\n`;
const slice = (src: string, s: { span: [number, number] } | undefined): string =>
  s ? src.slice(s.span[0], s.span[1]) : "";

suite("B1 — acceptance: the exterior ring, the entry door and two windows locked", () => {
  it("an interior partition moves: the locks hold", () => {
    const l = lockOf(BEFORE, read(`${FX}/lock-partition-moved.arch`));
    expect(l).toEqual({ ok: true, checked: true, locked: LOCKS, violations: [], refused: [] });
  });

  it("a locked window moves 100 mm: one violation with both spans", () => {
    const after = read(`${FX}/lock-window-moved.arch`);
    const l = lockOf(BEFORE, after);
    expect(l.ok).toBe(false);
    expect(l.refused).toEqual([]);
    expect(l.violations).toHaveLength(1);
    const v = l.violations[0]!;
    expect(v).toMatchObject({
      code: "E_LOCKED_ELEMENT_CHANGED",
      id: "w2",
      kind: "window",
      change: "moved",
      detail: "moved 100 mm right",
    });
    expect(slice(BEFORE, v.before)).toBe("window id=w2 on shell at 6000 width 1500");
    expect(slice(after, v.after)).toBe("window id=w2 on shell at 6100 width 1500");
  });
});

suite("B1 — laws", () => {
  it("identity: a plan against itself breaks no lock (every written id of three examples)", () => {
    for (const f of ["laneway-house", "furnished-flat", "relational"]) {
      const src = read(`examples/${f}.arch`);
      const ids = [...src.matchAll(/\bid=([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]!);
      expect(ids.length, f).toBeGreaterThan(3);
      const l = lockOf(src, src, ids);
      expect(l.checked, f).toBe(true);
      expect(l.violations, f).toEqual([]);
    }
  });

  it("symmetry: vanished one way is appeared the other, with the spans swapped", () => {
    const gone = BEFORE.replace("  window id=w1 on shell at 2500 width 1500\n", "");
    const ab = lockOf(BEFORE, gone);
    const ba = lockOf(gone, BEFORE);
    expect(ab.violations.map((v) => [v.id, v.change])).toEqual([["w1", "vanished"]]);
    expect(ba.violations.map((v) => [v.id, v.change])).toEqual([["w1", "appeared"]]);
    expect(ab.violations[0]!.before).toEqual(ba.violations[0]!.after);
    expect(ab.violations[0]!.after).toBeUndefined();
    expect(ba.violations[0]!.before).toBeUndefined();
  });

  it("symmetry: the same ids break both ways for every change class", () => {
    const variants = [
      read(`${FX}/lock-window-moved.arch`),
      BEFORE.replace("door id=entry on shell at 1000 width 900", "door id=entry on shell at 1000 width 900 swing out"),
      BEFORE.replace("w1 on shell at 2500 width 1500", "w1 on shell at 2500 width 1200"),
      BEFORE.replace("wall id=shell exterior thickness 200", "wall id=shell exterior thickness 250"),
    ];
    for (const after of variants) {
      const ab = lockOf(BEFORE, after).violations.map((v) => v.id);
      const ba = lockOf(after, BEFORE).violations.map((v) => v.id);
      expect(ab.length).toBe(1);
      expect(ba).toEqual(ab);
    }
  });

  it("PS0.23: a lock on an auto-id is refused, because the id shifts", () => {
    // Before: the window at 6000 is the second window, `window_2`. Inserting a window ahead
    // of it shifts it to `window_3` and gives `window_2` to the new one, so a lock on the
    // name would follow another window. Refused on either side, whatever the geometry says.
    const before = plan(
      '  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n  room id=r at (0,0) size 8000x5000 label "R"\n  door id=d on s at 500 width 900\n  window on s at 2500 width 1200\n  window on s at 6000 width 1200',
    );
    const after = before.replace(
      "  window on s at 2500 width 1200\n",
      "  window on s at 2500 width 1200\n  window on s at 4200 width 1200\n",
    );
    for (const [a, b] of [
      [before, after],
      [before, before],
    ] as const) {
      const l = lockOf(a, b, ["window_2"]);
      expect(l.ok).toBe(false);
      expect(l.violations).toEqual([]);
      expect(l.refused.map((r) => r.code)).toEqual(["E_LOCK_UNNAMED"]);
      expect(l.refused[0]!.hint).toContain("id=");
    }
  });
});

suite("B1 — change classes and refusals", () => {
  const one = (after: string, ids: string[] = LOCKS) => {
    const l = lockOf(BEFORE, after, ids);
    expect(l.violations).toHaveLength(1);
    return l.violations[0]!;
  };

  it("a move under a new id loses the old lock and gains the new one, in either direction", () => {
    const room = (id: string, x: number) => plan(`  room id=${id} at (${x},0) size 4000x3000 label "Hall"`);
    const a = room("hall", 0);
    const b = room("entry", 500);
    for (const [x, y, oldId, newId] of [
      [a, b, "hall", "entry"],
      [b, a, "entry", "hall"],
    ] as const) {
      const r = impact(x, y, { lock: [oldId, newId] });
      expect(r.changed.some((c) => c.kind === "room" && c.change === "moved")).toBe(true);
      const vs = r.lock!.violations;
      expect(vs.map((v) => [v.id, v.change, v.detail])).toEqual([
        [oldId, "vanished", "vanished"],
        [newId, "appeared", "appeared"],
      ]);
      expect(slice(x, vs[0]!.before)).toContain(`id=${oldId}`);
      expect(slice(y, vs[1]!.after)).toContain(`id=${newId}`);
      expect([vs[0]!.after, vs[1]!.before]).toEqual([undefined, undefined]);
    }
  });

  it("qualifies a successful lock when another storey also has that id", () => {
    const floors = (id: string, size: number) =>
      plan(`  level 1 { room id=a at (0,0) size 4000x3000 }
  level 2 { room id=${id} at (0,0) size ${size}x3000 }`);
    const a = floors("a", 4000);
    const b = floors("a", 3000);
    for (const upper of [a, b, floors("b", 3000)]) {
      const r = impact(a, upper, { lock: ["a"] });
      expect(r.lock).toMatchObject({ ok: true, checked: true, lowest_only: ["a"] });
      expect(r.coverage.elements.not_compared).toEqual({ before: [2], after: [2] });
      expect(r.summary.at(-1)).toBe("  Checked only on the lowest storey (also present above): a");
    }
    const unique = floors("b", 4000);
    const single = impact(unique, unique, { lock: ["a"] });
    expect(single.lock).not.toHaveProperty("lowest_only");
    expect(single.summary.at(-1)).toBe("Locked (1): none changed");
    const moved = impact(a, b.replace("4000x3000", "3500x3000"), { lock: ["a"] });
    expect(moved.lock?.violations).toMatchObject([{ id: "a", change: "resized" }]);
  });

  it("a door's swing", () => {
    const v = one(
      BEFORE.replace("door id=entry on shell at 1000 width 900", "door id=entry on shell at 1000 width 900 swing out"),
    );
    expect([v.id, v.change, v.detail]).toEqual(["entry", "swing", "swing left in → left out"]);
  });

  it("a window's width, a wall's thickness, a re-hosted door", () => {
    expect(one(BEFORE.replace("w1 on shell at 2500 width 1500", "w1 on shell at 2500 width 1200")).change).toBe(
      "resized",
    );
    expect(
      one(BEFORE.replace("wall id=shell exterior thickness 200", "wall id=shell exterior thickness 250")).change,
    ).toBe("rethickened");
    const r = one(BEFORE.replace("door id=inner on p at 2500 width 800", "door id=inner on shell at 3000 width 800"), [
      "inner",
    ]);
    expect(r.change).toBe("rehosted");
  });

  it("a relabel is not a change", () => {
    const l = lockOf(BEFORE, BEFORE.replace('label "Living"', 'label "Lounge"'), ["living"]);
    expect(l.ok).toBe(true);
  });

  it("a name no element carries is refused; a duplicate in the list is checked once", () => {
    const l = lockOf(BEFORE, BEFORE, ["nope", "w1", "w1"]);
    expect(l.locked).toEqual(["nope", "w1"]);
    expect(l.refused.map((r) => [r.code, r.id])).toEqual([["E_LOCK_UNNAMED", "nope"]]);
  });

  it("an element above the lowest storey is refused (impact compares the lowest storey)", () => {
    const src = plan(
      '  level 0 {\n    wall id=g exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }\n    room id=a at (0,0) size 4000x4000 label "A"\n  }\n  level 1 {\n    wall id=u exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }\n    room id=b at (0,0) size 4000x4000 label "B"\n  }',
    );
    const l = lockOf(src, src, ["g", "u"]);
    expect(l.refused.map((r) => r.id)).toEqual(["u"]);
    expect(l.refused[0]!.message).toContain("above the lowest storey");
  });

  it("a side that does not resolve checks nothing and is not ok", () => {
    const l = lockOf(BEFORE, "plan {", ["w1"]);
    expect(l).toMatchObject({ ok: false, checked: false, violations: [], refused: [] });
  });

  it("without a lock the report has no lock section", () => {
    expect("lock" in impact(BEFORE, BEFORE)).toBe(false);
  });

  it("parseLockList splits, trims, drops empties and duplicates", () => {
    expect(parseLockList(" a, b ,,a,c ")).toEqual(["a", "b", "c"]);
    expect(parseLockList(" , ")).toEqual([]);
  });

  it("both codes are catalogued", () => {
    expect(ERROR_CATALOG.E_LOCKED_ELEMENT_CHANGED?.severity).toBe("error");
    expect(ERROR_CATALOG.E_LOCK_UNNAMED?.fix).toContain("id=");
  });
});

suite("locks on resolved geometry below the diff tolerance", () => {
  const source = (body: string) => `plan "P" {\n units mm\n grid 1\n ${body}\n}`;
  const wall = "wall id=follow partition thickness 100 { (4000,0) (4000,3000) }";
  const before = source(wall);
  const nudge = (d: number) => source(wall.replaceAll("4000", String(4000 + d)));
  const locked = (after: string) => lockOf(before, after, ["follow"]);

  it("reports the actual move on both sides of 10 mm, without changing the unlocked report", () => {
    for (const d of [1, 5, 10, 11]) {
      const after = nudge(d);
      const plain = impact(before, after);
      if (d <= 10) expect(plain).toEqual(impact(before, before));
      const { lock, summary, ...rest } = impact(before, after, { lock: ["follow"] });
      expect(plain.changed.map((c) => c.change)).toEqual(d === 11 ? ["moved"] : []);
      expect(plain.held).toEqual([]);
      expect({ ...rest, summary: summary.slice(0, plain.summary.length) }).toEqual(plain);
      expect(lock?.ok).toBe(false);
      expect(lock?.violations).toHaveLength(1);
      const v = lock!.violations[0]!;
      expect(v).toMatchObject({
        code: "E_LOCKED_ELEMENT_CHANGED",
        kind: "wall",
        id: "follow",
        change: "moved",
        detail: `moved ${d} mm right`,
      });
      expect(slice(before, v.before)).toBe(wall);
      expect(slice(after, v.after)).toBe(wall.replaceAll("4000", String(4000 + d)));
    }
  });

  it("distinguishes length, thickness and height, ignoring floating noise", () => {
    const edit = (from: string, to: string) => locked(before.replace(from, to));
    expect(edit("100 {", "105 {").violations).toMatchObject([
      { change: "rethickened", detail: "thickness 100 mm → 105 mm" },
    ]);
    expect(edit("100 {", "100 height 3000.0001 {").ok).toBe(true);
    expect(edit("3000)", "3005)").violations).toMatchObject([
      { change: "resized", detail: "resized (3000 mm → 3005 mm long)" },
    ]);
    expect(edit("4000,3000", "4005,3000").violations[0]?.detail).toContain("vertex moved 5 mm right");
    expect(edit("100 {", "100 height 3005 {").violations).toMatchObject([
      { change: "resized", detail: "height 3000 mm → 3005 mm" },
    ]);
  });

  it("follows the written id across statement reordering and ignores changes to hosted openings", () => {
    const other = "wall id=other partition thickness 100 { (0,0) (0,3000) }";
    const win = "window id=w on follow at 1000 width 800";
    const a = source([wall, other, win].join("\n "));
    const b = source([other, wall, win.replace("1000", "1005")].join("\n "));
    expect(lockOf(a, b, ["follow"]).ok).toBe(true);
    expect(lockOf(a, b.replaceAll("4000", "3995"), ["follow"]).violations).toMatchObject([
      { detail: "moved 5 mm left" },
    ]);
  });

  it("reads a curved wall in the rotated instance's plan coordinates", () => {
    const curve = wall.replace(" (4000,3000)", " arc (4000,3000) radius 2000");
    const a = source(`component wing() {\n ${curve}\n }\n place wing() as w at (5000,0) rotate 90`);
    expect(lockOf(a, a.replaceAll("4000", "4005"), ["w.follow"]).violations).toMatchObject([
      { id: "w.follow", change: "moved", detail: "moved 5 mm down" },
    ]);
  });

  it("checks the floor even when a relabel hides its move", () => {
    for (const shape of [
      "at (1000,0) size 3000x3000",
      "polygon (1000,0) (4000,0) (4000,3000) (1000,3000)",
      "circle at (1000,2000) radius 800",
    ]) {
      const a = source(`room id=r ${shape} label "A"`);
      const b = a.replace('"A"', '"B"');
      expect(lockOf(a, b, ["r"]).ok).toBe(true);
      const moved = b.replaceAll("1000,", "1005,").replaceAll("4000,", "4005,");
      expect(lockOf(a, moved, ["r"]).violations).toMatchObject([{ detail: "moved 5 mm right" }]);
    }
  });

  it("checks jambs when the wall turns about the opening, ignoring a longer host", () => {
    for (const kind of ["door", "window", "opening"]) {
      const a = source(
        `wall id=s partition thickness 100 { (0,1000) (8000,1000) }\n ${kind} id=t at (4000,1000) width 800 wall s`,
      );
      expect(lockOf(a, a.replace("8000", "8005"), ["t"]).ok).toBe(true);
      const pivot = a.replace("(0,1000) (8000,1000)", "(0,995) (8000,1005)");
      expect(lockOf(a, pivot, ["t"]).violations).toMatchObject([{ id: "t", kind, change: "changed" }]);
    }
  });

  it("a host only written the other way turns a door about, not a plain window or opening", () => {
    for (const [body, holds] of [
      ["window id=t at (4000,1000) width 800 wall s", true],
      ["opening id=t at (4000,1000) width 800 wall s", true],
      ["door id=t at (4000,1000) width 800 wall s hinge left swing in", false],
    ] as const) {
      const a = source(`wall id=s partition thickness 100 { (0,1000) (8000,1000) }\n ${body}`);
      const b = a.replace("(0,1000) (8000,1000)", "(8000,1000) (0,1000)");
      expect(lockOf(a, b, ["t"]).ok).toBe(holds);
      expect(lockOf(a, b.replace("(4000,1000)", "(4005,1000)"), ["t"]).ok).toBe(false);
    }
  });

  it("sees a reversed run or a mirrored fixture in an unchanged footprint", () => {
    // Turned about by `rotate 180` a stair is boarded at the same end, and its break line leans the other
    // way: the mirror is a second change of the drawing (RM9.546). An escalator and a lift draw both alike.
    for (const [body, detail] of [
      ["stair id=t at (0,0) size 900x3000 dir up", "entry bottom → top; mirrored"],
      ["escalator id=t at (0,0) size 900x3000 dir up", "entry bottom → top"],
      ["elevator id=t at (0,0) size 2000x3000", "entry bottom → top"],
    ] as const) {
      const a = source(`component c() {\n ${body}\n }\n place c() as w at (0,0)`);
      const b = a.replace("as w at (0,0)", "as w at (0,3000) mirror y");
      expect(lockOf(a, b, ["w.t"]).violations).toMatchObject([{ id: "w.t", detail }]);
    }
    const piece = "furniture id=t sofa_l at (0,0)";
    expect(lockOf(source(piece), source(`${piece} mirror`), ["t"]).violations).toMatchObject([{ detail: "mirrored" }]);
  });
});

async function run(args: string[]): Promise<{ status: number | null; stdout: string }> {
  const r = await runArch(args);
  return { status: r.status, stdout: r.stdout };
}

suite("B1 — `arch impact --lock`", () => {
  const lock = ["--lock", LOCKS.join(",")];

  it("the partition pair exits 0; the window pair exits 2 with both spans in --json", async () => {
    const ok = await run(["impact", `${FX}/lock-partition-moved.arch`, "--against", `${FX}/lock-before.arch`, ...lock]);
    expect(ok.status).toBe(0);
    const bad = await run([
      "impact",
      `${FX}/lock-window-moved.arch`,
      "--against",
      `${FX}/lock-before.arch`,
      ...lock,
      "--json",
    ]);
    expect(bad.status).toBe(2);
    const j = JSON.parse(bad.stdout);
    expect(j).toMatchObject({ ok: false, lock: { ok: false, checked: true } });
    expect(j).not.toHaveProperty("error_kind");
    expect(j.lock.violations).toEqual(lockOf(BEFORE, read(`${FX}/lock-window-moved.arch`)).violations);
    expect(j.lock.violations[0].before.span).toHaveLength(2);
    expect(j.lock.violations[0].after.span).toHaveLength(2);
  });

  it("the human report names both locations", async () => {
    const r = await run(["impact", `${FX}/lock-window-moved.arch`, "--against", `${FX}/lock-before.arch`, ...lock]);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain('E_LOCKED_ELEMENT_CHANGED: Locked window "w2" moved 100 mm right.');
    expect(r.stdout).toContain(`w2: ${FX}/lock-before.arch:11:3 → ${FX}/lock-window-moved.arch:11:3`);
  });

  it.each([
    ["entry", true, 0],
    ["missing", false, 2],
  ] as const)("reports the verdict on an unchanged plan locked on %s", async (id, ok, status) => {
    const f = `${FX}/lock-before.arch`;
    const r = await run(["impact", f, "--against", f, "--lock", id, "--json"]);
    expect(r.status).toBe(status);
    const out = JSON.parse(r.stdout);
    expect(out).toMatchObject({ ok, lock: { ok, locked: [id] }, changed: [] });
    expect(out).not.toHaveProperty("error_kind");
  });

  it("a refused lock exits 2; an empty --lock is a usage error (exit 3)", async () => {
    const f = `${FX}/lock-before.arch`;
    expect((await run(["impact", f, "--against", f, "--lock", "living,room_9"])).status).toBe(2);
    expect((await run(["impact", f, "--against", f, "--lock", ","])).status).toBe(3);
  });
});
