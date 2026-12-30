/** Offline window swings (RM9.412a) use a named sash, a sourced axis and an explicit opening face. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { type PlanJson, compile, describe, lint, planToJson } from "../src/index.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error Plain Node recipe outside the TypeScript program.
import { main, replay } from "../tools/window-swing/check.mjs";

const folder = fileURLToPath(new URL("../tools/window-swing/", import.meta.url));
const file = join(folder, "w.arch");
const input = join(folder, "host.json");
const example = readFileSync(file, "utf8");
const host = JSON.parse(readFileSync(input, "utf8"));
const trial = (value: unknown) => ({ value, source: "Independent trial" });
const plan = (body: string) => `plan "W" {\n${body}\n}`;
const wall = "wall id=s exterior thickness 200 { (0,0) (4000,0) }";
const run = (kind: string, hand: string) => `${wall}\nwindow id=w ${kind} on s at 50% width 1200 hinge ${hand}`;
const layer = '<g id="window-swing"';

// Measure the path in the new layer only. Check the SVG sweep flag too: the other
// small arc has the same endpoints and radius but goes around a different centre.
function arc(
  svg: string,
  px: number,
  py: number,
  cx: number,
  cy: number,
  x: number,
  y: number,
  sweep: number,
  r = 1000,
) {
  const parts = svg.split(layer);
  expect(parts).toHaveLength(2);
  const group = parts[1]!.split("</g>")[0]!;
  expect(group.match(/<path /g)).toHaveLength(1);
  expect(group).toContain("stroke-dasharray=");
  const d = /<path d="([^"]+)"/.exec(group)![1]!.split(" ");
  expect(d.slice(0, 8)).toEqual(["M", `${cx},${cy}`, "A", String(r), String(r), "0", "0", String(sweep)]);
  const [tx, ty] = d[8]!.split(",").map(Number);
  expect(tx).toBeCloseTo(x, 7);
  expect(ty).toBeCloseTo(y, 7);
  expect(Math.hypot(tx! - px, ty! - py)).toBeCloseTo(r, 7);
  expect(group).toContain(`<line x1="${px}" y1="${py}" x2="${tx}" y2="${ty}"`);
  expect(group).toContain(`<circle cx="${px}" cy="${py}"`);
}

it("keeps the original chevron, door, Plan JSON and analytical readings apart from a hypothetical turn", () => {
  const original = compile(example);
  expect(original.errors).toEqual([]);
  const annotated = compile(example, { annotate: true }).svg.split("\n");
  const marks = annotated.filter((s) => s.includes('data-arch-id="w" data-arch-kind="window"'));
  expect(marks.filter((s) => s.includes('x1="1400" y1="0" x2="1550"'))).toHaveLength(2);
  expect(marks.some((s) => s.includes(" A "))).toBe(false);
  const door = annotated.find((s) => s.includes('data-arch-kind="door"') && s.includes(" A 900 900 "));
  expect(door).toBeDefined();
  const row = (planToJson(example).json as PlanJson).openings!.find((o) => o.id === "w");
  expect(row).toMatchObject({ window_kind: "casement", hinge: "left", x: 2000, y: 0, width: 1200 });
  expect(row).not.toHaveProperty("swing");
  const before = describe(example);
  expect(before.windows[0]).toMatchObject({ id: "w", facing: "N", width: 1200 });
  expect(before.windows[0]).not.toHaveProperty("hinge");
  const off = replay(example, host);
  expect(off.report.overlay).toBe(false);
  expect(off.svg).toBe(original.svg);
  const on = replay(example, host, true);
  expect(on.report).toMatchObject({
    status: "modelled",
    overlay: true,
    host,
    plan: {
      kind: "casement",
      hinge: "left",
      openingMm: 1200,
      centreMm: { x: 2000, y: 0 },
      fromMm: { x: 0, y: 0 },
      toMm: { x: 4000, y: 0 },
    },
    geometryMm: { pivot: { x: 1450, y: 0 }, radius: 1000, closed: { x: 2450, y: 0 }, sweep: 1 },
  });
  expect(on.svg).toContain(" A 900 900 ");
  arc(on.svg, 1450, 0, 2450, 0, 2157.10678119, 707.10678119, 1);
  expect(compile(example, { noCache: true }).svg).toBe(original.svg);
  expect(describe(example)).toEqual(before);
  expect(lint(example)).toEqual([]);
});

for (const kind of ["casement", "tilt_turn"]) {
  // Wall, hand, pivot x, closed tip x, 45° tip x, right-face y sign, right-face sweep.
  it.each([
    ["east", "left", 1450, 2450, 2157.10678119, 1, 1],
    ["east", "right", 2550, 1550, 1842.89321881, 1, 0],
    ["west", "left", 2550, 1550, 1842.89321881, -1, 1],
    ["west", "right", 1450, 2450, 2157.10678119, -1, 0],
    ["mirror x", "left", 2550, 1550, 1842.89321881, -1, 1],
    ["mirror x", "right", 1450, 2450, 2157.10678119, -1, 0],
    ["mirror y", "left", 1450, 2450, 2157.10678119, 1, 1],
    ["mirror y", "right", 2550, 1550, 1842.89321881, 1, 0],
  ] as const)(
    `${kind} on %s, hinge %s, both faces at 45 and 90 degrees`,
    (frame, hand, px, closed, diagonal, sign, sweep) => {
      let body = run(kind, hand);
      const placed = frame.startsWith("mirror");
      if (frame === "west") body = body.replace("(0,0) (4000,0)", "(4000,0) (0,0)");
      if (placed) body = `component c() { ${body} }\nplace c() as i at (${frame === "mirror x" ? 4000 : 0},0) ${frame}`;
      const src = plan(body);
      expect(compile(src).errors).toEqual([]);
      for (const right of [true, false]) {
        const request = { ...host, id: placed ? "i.w" : "w", face: trial(right ? "right" : "left") };
        const dy = right ? sign : -sign;
        const flag = right ? sweep : 1 - sweep;
        arc(replay(src, request, true).svg, px, 0, closed, 0, diagonal, dy * 707.10678119, flag);
        arc(replay(src, { ...request, angleDeg: trial(90) }, true).svg, px, 0, closed, 0, px, dy * 1000, flag);
      }
    },
  );
}

it("follows the actual oblique run and a rotated second instance on the selected page", () => {
  const body = run("casement", "left");
  const request = { ...host, angleDeg: trial(90) };
  const slant = plan(body.replace("(4000,0)", "(4000,3000)"));
  // 3:4:5 run, pivot 1950 along, closed at 2950, open 600 left and 800 down.
  arc(replay(slant, request, true).svg, 1560, 1170, 2360, 1770, 960, 1970, 1);
  const multi = plan(`component c() { ${body} }
    level 1 { place c() as b at (0,0) }
    level 2 { place c() as a at (0,0)
      place c() as b at (8000,0) rotate 90 }`);
  const page = compile(multi).pages![1]!;
  const second = { ...request, level: 2, id: "b.w" };
  expect(replay(multi, second).svg).toBe(page.svg);
  arc(replay(multi, second, true).svg, 8000, 1450, 8000, 2450, 7000, 1450, 1);
  expect(replay(multi, { ...second, id: "w" }, true).report.status).toBe("unverified");
  expect(replay(multi, { ...second, level: 3 }, true).report.status).toBe("unverified");
  expect(replay(multi, { ...second, level: undefined }, true).report.status).toBe("unverified");
});

function untouched(source: string, request: unknown, status = "unverified") {
  const base = compile(source);
  expect(base.errors).toEqual([]);
  const result = replay(source, request, true);
  expect(result.report.status).toBe(status);
  expect(result.report).not.toHaveProperty("geometryMm");
  expect(result.svg).toBe(base.svg);
  expect(result.svg).not.toContain(layer);
}

it("never supplies missing values or evidence from the opening, north or hinge marks", () => {
  for (const key of ["mode", "face", "angleDeg", "sashMm", "centrelineInsetMm"]) {
    const { [key]: fact, ...rest } = host;
    untouched(example, rest);
    untouched(example, { ...rest, [key]: { ...fact, source: " " } });
  }
  untouched(example, { level: 1, id: "w" });
  untouched(example.replace(" hinge left", ""), host);
  untouched(example.replace("casement", "tilt_turn").replace(" hinge left", ""), host);
  untouched(example.replace("casement ", "").replace(" hinge left", ""), host);
  untouched(example.replace("casement", "tilt_turn"), { ...host, mode: trial("tilt") }, "not-applicable");
  for (const kind of ["fixed", "tilt", "sliding"]) {
    untouched(example.replace("casement", kind).replace(" hinge left", ""), host, "not-applicable");
  }
});

it("needs a sourced tilt mode but no hinge to rule out a plan swing", () => {
  const src = example.replace("casement", "tilt_turn").replace(" hinge left", "");
  const target = { level: 1, id: "w" };
  untouched(src, { ...target, mode: trial("tilt") }, "not-applicable");
  untouched(src, { ...target, mode: { value: "tilt", source: "" } });
});

it("leaves curved glass arcs and corner legs alone", () => {
  const curve = plan(run("casement", "left").replace("(4000,0)", "arc (8000,0) radius 6000"));
  expect(
    compile(curve, { annotate: true })
      .svg.split("\n")
      .some((s) => s.includes('data-arch-kind="window"') && s.includes(" A ")),
  ).toBe(true);
  untouched(curve, host);
  const corner = example.replace(
    "at center width 1200 hinge left",
    `at corner r.right width 1200 hinge left
    window id=e casement on r.right at corner r.top width 1200 hinge right`,
  );
  untouched(corner, host);
  untouched(example.replace('plan "W" {', 'plan "W" {\n paper A4 landscape\n scale 1:50'), host);
});

it("does not guess a generated, repeated or missing identity", () => {
  const loop = plan(`${wall}\nfor i in 0..2 { window casement on s at 1000+i*2000 width 1200 hinge left }`);
  untouched(loop, { ...host, id: "window_1" });
  const duplicate = plan(`${run("casement", "left")}\nwindow id=w casement on s at 80% width 500 hinge right`);
  expect(compile(duplicate).errors.length).toBeGreaterThan(0);
  expect(replay(duplicate, host, true).report.status).toBe("unverified");
  untouched(example, { ...host, id: "door_1" });
});

it("checks the supported values and both edges of the available span", () => {
  for (const [key, value] of [
    ["mode", "tilt"],
    ["face", "in"],
    ["angleDeg", 0],
    ["angleDeg", 89.99],
    ["angleDeg", "45"],
    ["sashMm", 0],
    ["sashMm", 1150.01],
    ["sashMm", Number.NaN],
    ["centrelineInsetMm", -1],
    ["centrelineInsetMm", 600],
  ] as const)
    untouched(example, { ...host, [key]: trial(value) });
  const full = { ...host, centrelineInsetMm: trial(0), sashMm: trial(1200), angleDeg: trial(90), face: trial("left") };
  const { svg } = replay(example, full, true);
  arc(svg, 1400, 0, 2600, 0, 1400, -1200, 0, 1200);
  expect(Number(/viewBox="[^ ]+ ([^ ]+)/.exec(svg)![1])).toBeLessThan(-1200);
  const exact = { ...host, angleDeg: trial(90), sashMm: trial(1150) };
  arc(replay(example, exact, true).svg, 1450, 0, 2600, 0, 1450, 1150, 1, 1150);
  expect(replay(example, { ...host, style: "other" }, true).report.status).toBe("unverified");
});

it("writes a separate overlay only on request and reports bounded work", async () => {
  await withTmpDir((dir) => {
    const output = join(dir, "out.svg");
    const other = join(dir, "other.json");
    expect(main([file, input]).overlay).toBe(false);
    expect(() => main([file, input, "--unknown", output])).toThrow(/Usage/);
    writeFileSync(other, JSON.stringify({ level: 1, id: "w" }));
    expect(main([file, other, "--overlay", output]).status).toBe("unverified");
    expect(existsSync(output)).toBe(false);
    writeFileSync(other, JSON.stringify({ ...host, face: { value: "right", source: "<script/>" } }));
    const report = main([file, other, "--overlay", output]);
    expect(report.host.face.source).toBe("<script/>");
    const svg = readFileSync(output, "utf8");
    expect(svg).not.toContain("<script/>");
    arc(svg, 1450, 0, 2450, 0, 2157.10678119, 707.10678119, 1);
    expect(() => main([file, input, "--overlay", output])).toThrow(/EEXIST/);
    const large = "x".repeat(60000);
    const skipped = replay(example, { ...host, face: { value: "left", source: large } }, true);
    expect(skipped.report.status).toBe("unverified");
    expect(JSON.stringify(skipped.report).length).toBeLessThan(128);
  });
});
