/**
 * RM9.911: an opening that others are measured from takes them along. Every hint and fix that would
 * move or resize it names them, and each quoted place is pasted back and compiled.
 */
import { expect, it } from "vitest";
import { applyFixes, compile, describe, lint, repair, reroll, resolvePlan, suggestTopology } from "../src/index.js";
import type { Diagnostic } from "../src/index.js";

const plan = (body: string) => `plan "T" {\n${body}\n}`;
const wall = "wall id=w exterior thickness 200 { (0,0) (9000,0) }";
const tee = "wall id=p partition thickness 100 { (200,0) (200,3000) }";
const sky = "window id=sky on w at 500 width 800";
const next = "window id=next on w at 400 from sky.end to jamb width 800";

type Cut = { id: string; x: number; y: number; width: number };
function cuts(src: string): Map<string, Cut> {
  expect(compile(src).errors, src).toEqual([]);
  const out = new Map<string, Cut>();
  for (const e of resolvePlan(src).ir!.elements)
    if (e.kind === "door" || e.kind === "window" || e.kind === "opening")
      out.set(e.id, { id: e.id, x: e.at.x, y: e.at.y, width: e.width });
  return out;
}
/** How far each opening moved, in mm, leaving out those that did not. */
function moved(before: string, after: string): Record<string, number> {
  const b = cuts(after);
  const out: Record<string, number> = {};
  for (const c of cuts(before).values()) {
    const d = Math.hypot(b.get(c.id)!.x - c.x, b.get(c.id)!.y - c.y);
    if (d > 1e-6) out[c.id] = Math.round(d * 1000) / 1000;
  }
  return out;
}
const warning = (src: string, code: string): Diagnostic => {
  const d = lint(src).find((x) => x.code === code);
  expect(d, `${code}\n${src}`).toBeDefined();
  return d!;
};
const codes = (src: string) => lint(src).map((d) => d.code);
const clause = (hint: string) => /— `([^`]+)`/.exec(hint)![1]!;

it("quotes a move of the anchor and names what goes with it", () => {
  for (const gap of [400, 650]) {
    const src = plan([wall, tee, sky, next.replace("400", String(gap))].join("\n"));
    const hints = warning(src, "W_OPENING_AT_JUNCTION").hints!.filter((h) => h.startsWith("Move "));
    expect(hints).toHaveLength(1);
    expect(hints[0]).toContain('This also moves window "next" 250 mm, measured from its jamb');
    const pasted = src.replace("on w at 500", clause(hints[0]!));
    expect(moved(src, pasted)).toEqual({ sky: 250, next: 250 });
    expect(codes(pasted)).not.toContain("W_OPENING_AT_JUNCTION");
  }
});

it("moves far enough for the carried opening too, along a chain and on both sides", () => {
  const second = "wall id=q partition thickness 100 { (2600,0) (2600,3000) }";
  const far = "window id=far on w at 300 from next.end to jamb width 600";
  // At 750, where the anchor alone is clear, "next" would stand against the second wall.
  const src = plan([wall, tee, second, sky, next.replace("400", "700"), far].join("\n"));
  const hint = warning(src, "W_OPENING_AT_JUNCTION").hints!.find((h) => h.startsWith("Move "));
  expect(hint).toContain('window "next" and window "far"');
  const pasted = src.replace("on w at 500", clause(hint!));
  const d = moved(src, pasted);
  expect(Object.keys(d)).toEqual(["sky", "next", "far"]);
  expect(new Set(Object.values(d)).size).toBe(1);
  expect(codes(pasted)).not.toContain("W_OPENING_AT_JUNCTION");
});

it("says why when there is no place for all of them, and moves it alone once they are apart", () => {
  const short = wall.replace("9000", "2200");
  const src = plan([short, tee, sky, next.replace("400", "300")].join("\n"));
  const all = warning(src, "W_OPENING_AT_JUNCTION").hints!.join("\n");
  expect(all).toContain('No checked position is quoted for it. Moving the window also moves window "next"');
  expect(all).not.toMatch(/^Move /m);
  const apart = src.replace("300 from sky.end to jamb width 800", "1700 from start width 400");
  const hint = warning(apart, "W_OPENING_AT_JUNCTION").hints!.find((h) => h.startsWith("Move "))!;
  expect(moved(apart, apart.replace("on w at 500", clause(hint)))).toEqual({ sky: 250 });
});

it("gives the same move in a turned, mirrored or backwards frame", () => {
  const body = [wall, tee, sky, next, "window id=t on w at 400 from next.end to jamb width 700"];
  const back = [
    wall.replace("(0,0) (9000,0)", "(9000,0) (0,0)"),
    tee,
    sky.replace("500", "500 from end"),
    next.replace("sky.end", "sky.start"),
    "window id=t on w at 400 from next.start to jamb width 700",
  ];
  for (const lines of [body, back])
    for (const turn of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"]) {
      const src = plan(`component flat() {\n${lines.join("\n")}\n}\nplace flat() as p at (0,0) ${turn}`);
      const [, by, names] = /^Move .*? (\d+) mm along .* also moves (.*?) 250 mm/.exec(
        warning(src, "W_OPENING_AT_JUNCTION").hints![0]!,
      )!;
      expect([by, names]).toEqual(["250", expect.stringContaining('window "p.next"')]);
      const pasted = src.replace("at 500", "at 750");
      expect(codes(pasted), turn).not.toContain("W_OPENING_AT_JUNCTION");
      for (const d of Object.values(moved(src, pasted))) expect(d).toBe(250);
    }
});

// The room's edge runs on past the wall, so the anchor can hang over the wall's end and still be measured from.
const overhang = (grid: string, gap: number, more = "") =>
  plan(`${grid}room id=a at (0,0) size 9000x3600
wall id=w exterior thickness 200 { (0,0) (3000,0) }
${more}
window id=sky on w at 2500 width 1400
window id=next on a.top at ${gap} from sky.start to jamb width 600`);

it("checks a narrower width with what it pulls in, or gives none", () => {
  for (const grid of ["", "grid 100\n"])
    for (const gap of [300, 400]) {
      const src = overhang(grid, gap);
      const hint = warning(src, "W_OPENING_PAST_WALL_END").hints!.find((h) => h.startsWith("Or use width"))!;
      const width = Number(/width (\d+)/.exec(hint)![1]);
      expect(hint).toContain(`This also moves window "next" ${(1400 - width) / 2} mm`);
      const pasted = src.replace("width 1400", `width ${width}`);
      expect(moved(src, pasted)).toEqual({ next: (1400 - width) / 2 });
      expect(codes(pasted)).not.toContain("W_OPENING_PAST_WALL_END");
    }
  // The gap holds a wall: pulled in, "next" would run into it.
  const src = overhang("", 400, "wall id=q partition thickness 100 { (1550,0) (1550,3600) }");
  const hints = warning(src, "W_OPENING_PAST_WALL_END").hints!.join("\n");
  expect(hints).not.toContain("Or use width");
  expect(hints).toContain('Narrowing it also moves window "next"');
});

it("checks the width it gives an opening longer than its wall", () => {
  for (const at of [2200, 2300]) {
    const src = overhang("", 150)
      .replace("at 2500 width 1400", `at ${at} width 3200`)
      .replace("width 600", "width 300");
    const hint = warning(src, "W_OPENING_LONGER_THAN_WALL").hints![0]!;
    const width = Number(/^Use width (\d+)/.exec(hint)![1]);
    expect(hint).toContain(`This also moves window "next" ${(3200 - width) / 2} mm`);
    const pasted = src.replace("width 3200", `width ${width}`);
    expect(moved(src, pasted)).toEqual({ next: (3200 - width) / 2 });
    expect(codes(pasted).filter((c) => /^W_OPENING_(LONGER|PAST|AT)/.test(c ?? ""))).toEqual([]);
  }
});

it("never offers to part two openings by moving the one the other is measured from", () => {
  const src = plan([wall, sky.replace("500", "2000"), next.replace("400", "50")].join("\n"));
  const hints = warning(src, "W_OPENING_OVERLAP").hints!;
  expect(hints).toContain('Moving the window also moves window "next", so these two stay as far apart.');
  const quoted = hints.filter((h) => /^(Move|Or move)/.test(h));
  // Both move "next". The one past the anchor has no measured position to write.
  expect(quoted.every((h) => h.startsWith("Move this window"))).toBe(true);
  expect(quoted.filter((h) => h.includes("—")).map(clause)).toEqual(["at 100 from sky.end to jamb"]);
});

it("moves a blocked doorway with what is measured from it, and says so in the fix", () => {
  const src = plan(`${wall}
furniture bed at (1800,150) size 1400x1000
door id=d on w at 2400 width 800
door id=e on w at 300 from d.end to jamb width 700
window id=f on w at 300 from e.end to jamb width 900`);
  const fixes = warning(src, "W_DOORWAY_BLOCKED").fixes!;
  expect(fixes).toHaveLength(1);
  expect(fixes[0]!.title).toContain('this also moves door "e" and window "f"');
  const out = applyFixes(src, fixes, { maxApplicability: "maybe-incorrect" }).output;
  const d = moved(src, out);
  expect(Object.keys(d)).toEqual(["d", "e", "f"]);
  expect(new Set(Object.values(d)).size).toBe(1);
  expect(out).toContain("300 from d.end to jamb");
  expect(codes(out)).not.toContain("W_DOORWAY_BLOCKED");
});

it("never takes a carried opening into another room", () => {
  const rooms = (src: string) => describe(src).windows.map((w) => [w.id, w.room]);
  for (const kind of ["window", "opening"])
    for (const [from, to] of [
      ["(0,0)", "(9000,0)"],
      ["(9000,0)", "(0,0)"],
    ]) {
      const end = from === "(0,0)" ? "end" : "start";
      const src = plan(`room id=a at (0,0) size 4000x3600
room id=b at (4000,0) size 5000x3600
wall id=w exterior thickness 200 { ${from} ${to} }
wall id=p partition thickness 100 { (4000,0) (4000,3600) }
furniture bed at (700,150) size 1700x1000
door id=d on w at ${end === "end" ? 1400 : 7600} width 800
${kind} id=f on w at 300 from d.${end} to jamb width 900`);
      // At 3450 the door is clear and still in "a", with "f" at 4150 to 5050 in "b".
      const d = warning(src, "W_DOORWAY_BLOCKED");
      expect(d.fixes ?? []).toEqual([]);
      expect(d.hints!.join("\n")).toContain(`door "d" also moves ${kind === "window" ? "window" : "opening"} "f"`);
      // Without the second room the same move stands.
      const one = src.replace("size 4000x3600", "size 9000x3600").replace(/room id=b.*\n/, "");
      const fixes = warning(one, "W_DOORWAY_BLOCKED").fixes!;
      const out = applyFixes(one, fixes, { maxApplicability: "maybe-incorrect" }).output;
      expect(Object.keys(moved(one, out))).toEqual(["d", "f"]);
      expect(rooms(out)).toEqual(rooms(one));
    }
  // At width 1000 "next" would stand at 1700: still beside "n" when "n" ends at 2000, past it at 1600.
  const beside = (kind: string, x: number) =>
    overhang("", 200, `room id=n at (0,-3000) size ${x}x3000`)
      .replace("window id=next", `${kind} id=next`)
      .replace("width 600", "width 200");
  for (const kind of ["window", "opening"]) {
    const hints = (x: number) => warning(beside(kind, x), "W_OPENING_PAST_WALL_END").hints!.join("\n");
    expect(hints(2000)).toContain("Or use width 1000");
    expect(hints(1600)).not.toContain("Or use width");
    expect(hints(1600)).toContain(`Narrowing it also moves ${kind} "next"`);
  }
  // "f" stands across "a" and "b", and the move would put it wholly in "b".
  const across = plan(`room id=a at (0,0) size 3000x3600
room id=b at (3000,0) size 6000x3600
wall id=w exterior thickness 200 { (0,0) (9000,0) }
wall id=q partition thickness 100 { (1500,0) (1600,-2000) }
door id=d on w at 1900 width 800
window id=f on w at 500 from d.end to jamb width 600`);
  const hint = warning(across, "W_OPENING_AT_JUNCTION").hints!.join("\n");
  expect(hint).toContain("No checked position is quoted for it.");
  expect(hint).not.toContain("2250");
});

it("reads the approach of a carried cased opening wider than a doorway", () => {
  const src = (kind: string, width: number) =>
    plan(`${wall.replace("9000", "12000")}
furniture bed at (1800,150) size 1400x1000
door id=d on w at 2400 width 800
${kind} id=f on w at 300 from d.end to jamb width ${width}`);
  const titles = (s: string) =>
    lint(s).flatMap((d) => (d.code === "W_DOORWAY_BLOCKED" ? (d.fixes ?? []).map((f) => f.title) : []));
  // The move puts the near jamb of "f" at 2100, with the bed in front of it as far as 3200.
  expect(titles(src("window", 1500))).toEqual([expect.stringContaining("(`at 1400`)")]);
  expect(titles(src("opening", 1500))).toEqual([]);
  // A wider one keeps a doorway's width clear past the bed.
  expect(titles(src("opening", 3000))).toEqual([expect.stringContaining("(`at 1400`)")]);
});

it("keeps one pass from applying two fixes worked out from the same places", () => {
  const src = plan(`wall id=w exterior thickness 200 { (9000,0) (0,0) }
wall id=p0 partition thickness 100 { (7900,0) (7900,3000) }
furniture bed at (5800,300) size 1400x800
furniture sofa at (2800,300) size 1400x800
door id=sky on w at 4450 width 800 hinge left
door id=nx on w at 50 from sky.start to jamb width 900 hinge left
door id=q2 on w at 50 from nx.end to jamb width 900`);
  const fixes = lint(src).flatMap((d) => d.fixes ?? []);
  expect(fixes.length).toBeGreaterThan(1);
  const { output, skipped } = applyFixes(src, fixes, { maxApplicability: "maybe-incorrect" });
  expect(skipped.length).toBeGreaterThan(0);
  expect(compile(output).errors).toEqual([]);
});

it("adds the line to a rule that words its own move", () => {
  const src = plan(`${wall}
furniture bed at (2000,150) size 1400x1600
door id=d on w at 2400 width 800 swing in
window id=f on w at 300 from d.end to jamb width 900`);
  for (const code of ["W_SWING_OBSTRUCTED", "W_DOORWAY_BLOCKED"]) {
    const found = lint(src).find((x) => x.code === code);
    if (code === "W_DOORWAY_BLOCKED") expect(found).toBeDefined();
    if (found) expect(found.hints!.join("\n")).toMatch(/door "d" also moves window "f"/);
    // The same plan, measured from the start, gains nothing.
    const free = lint(src.replace("300 from d.end to jamb", "3550")).find((x) => x.code === code);
    if (free) expect(free.hints!.join("\n")).not.toContain("also moves");
  }
});

it("bounds what it prints for a long chain, a crowd and a long id", () => {
  const many = (from: (i: number) => string) =>
    plan(
      [
        wall.replace("9000", "200000"),
        tee,
        ...Array.from({ length: 150 }, (_, i) => `window id=q${i} on w at ${i ? from(i) : "500"} width 800`),
      ].join("\n"),
    );
  for (const src of [many((i) => `200 from q${i - 1}.end to jamb`), many((i) => `${i * 1000} from q0.end to jamb`)]) {
    const d = warning(src, "W_OPENING_AT_JUNCTION");
    expect(d.hints!.join("\n")).toMatch(/window "q1", window "q2", window "q3" and at least \d+ more/);
    expect(JSON.stringify(d).length).toBeLessThan(2000);
  }
  const id = "z".repeat(20000);
  const long = warning(plan([wall, tee, sky, next.replace("id=next", `id=${id}`)].join("\n")), "W_OPENING_AT_JUNCTION");
  expect(long.hints!.join("\n")).toContain("also moves");
  expect(JSON.stringify(long).length).toBeLessThan(3000);
});

it("names an opening with no id by where it stands", () => {
  const src = plan([wall, tee, sky, next.replace("id=next ", "")].join("\n"));
  expect(warning(src, "W_OPENING_AT_JUNCTION").hints![0]).toMatch(/also moves window "\w+" at \(1700, 0\) 250 mm/);
});

it("keeps the written relation and every place through reroll and suggest", () => {
  const src = plan(`${wall}
window id=sky on w at 900 width 800
${[200, 1200, 2200, 3200, 4200].map((g) => `window on w at ${g} from sky.end to jamb width 600`).join("\n")}`);
  const [s] = reroll(src);
  const rolled = src.slice(0, s!.span.start) + s!.replacement + src.slice(s!.span.end);
  expect(rolled).toContain("from sky.end to jamb");
  expect(moved(src, rolled)).toEqual({});
  const rooms = plan(`room id=a at (0,0) size 4000x3600 label "Living"
room id=b right-of a size 4000x3600 label "Bedroom"
walls from rooms exterior 200 partition 100
window id=sky on a.top at 600 from face end to jamb width 1200
window id=n on a.top at 400 from sky.start to jamb width 800
door id=d on a.left at 900 from start width 800`);
  const offers = suggestTopology(rooms).flatMap((x) => x.candidates.map((c) => c.insertText));
  expect(offers.length).toBeGreaterThan(1);
  for (const text of offers) expect(moved(rooms, rooms.replace(/}$/, `${text}\n}`))).toEqual({});
});

// A seeded sweep over random plans: each quoted move, each fix and repair is run and read back.
it("says every opening a hint, a fix or repair moves, on 200 random plans", { timeout: 30_000 }, () => {
  const seen = { plans: 0, moves: 0, carried: 0, fixes: 0, repaired: 0 };
  for (let seed = 1; seen.plans < 200; seed++) {
    expect(seed).toBeLessThan(900);
    let s = seed * 7919;
    const below = (n: number) => {
      s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
      return ((s ^ (s >>> 13)) >>> 0) % n;
    };
    const of = <T>(...xs: T[]): T => xs[below(xs.length)]!;
    const vertical = below(2) === 1;
    const pt = (u: number, v: number) => (vertical ? `(${v},${u})` : `(${u},${v})`);
    const lines = [
      of("", "grid 50"),
      `wall id=w exterior thickness 200 { ${below(2) ? `${pt(0, 0)} ${pt(9000, 0)}` : `${pt(9000, 0)} ${pt(0, 0)}`} }`,
    ];
    for (let i = 0; i < 2; i++) {
      const u = 100 * below(90);
      lines.push(`wall partition thickness 100 { ${pt(u, 0)} ${pt(u, 3000)} }`);
      lines.push(`furniture sofa at ${pt(100 * below(80), 200)} size ${vertical ? "800x1400" : "1400x800"}`);
    }
    const kinds = ["door", "window", "opening"];
    let rank = below(2);
    for (const [i, id] of ["sky", "n1", "n2", "n3"].entries()) {
      rank = Math.min(2, rank + of(0, 0, 0, 1));
      const at = i
        ? `${of(0, 50, 100, 300, 500)} from ${["sky", "n1", "n2"][below(i)]}.${of("start", "end")} to jamb`
        : 100 * below(90);
      lines.push(`${kinds[rank]} id=${id} on w at ${at} width ${of(600, 800)}`);
    }
    const src = plan(lines.join("\n"));
    if (compile(src).errors.length) continue;
    seen.plans++;
    const told = (after: string, text: string, own: string) => {
      const others = Object.keys(moved(src, after)).filter((id) => id !== own && !text.includes(`"${id}"`));
      expect(others, `${text}\n${src}`).toEqual([]);
    };
    for (const d of lint(src)) {
      for (const h of d.hints ?? []) {
        const at = /^(?:M|Or m)ove .*? — `(on w at [\d.]+|at [\d.]+ from \w+\.\w+ to jamb)`\.?/.exec(h)?.[1];
        const id = h.startsWith("Or")
          ? /the \w+ is "(\w+)"/.exec(d.hints!.at(-1)!)?.[1]
          : /(?:The|This) \w+ is "(\w+)"/.exec(d.hints!.at(-1)!)?.[1];
        if (!at || !id) continue;
        seen.moves++;
        if (h.includes("also moves")) seen.carried++;
        const text = at.startsWith("on") ? at : `on w ${at}`;
        told(src.replace(new RegExp(`(id=${id}) on w at .*? (?=width)`), `$1 ${text} `), h, id);
      }
      for (const f of d.fixes ?? []) {
        seen.fixes++;
        const own = /^\w+ id=(\w+)/.exec(src.slice(d.span!.start))?.[1] ?? "";
        told(applyFixes(src, [f], { maxApplicability: "maybe-incorrect" }).output, f.title, own);
      }
    }
    const fixed = repair(src).source;
    if (fixed !== src) seen.repaired++;
    expect(moved(src, fixed)).toEqual({});
    expect(fixed.match(/from \w+\.\w+ to jamb/g)).toEqual(src.match(/from \w+\.\w+ to jamb/g));
  }
  expect(seen.moves).toBeGreaterThan(150);
  expect(seen.carried).toBeGreaterThan(40);
  expect(seen.fixes).toBeGreaterThan(5);
  expect(seen.repaired).toBeGreaterThan(20);
});
