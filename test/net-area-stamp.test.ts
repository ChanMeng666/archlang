/**
 * `schedule rooms net`: the room stamp names the measured net area.
 *
 * The default stamp uses the same measured net area. The explicit form keeps the named
 * stamp for a deduction. Both forms retain the schedule's separate outline and net figures.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { room } from "../src/elements/room.js";
import { compile, describe as describePlan, format, lint, planToJson, toDxf } from "../src/index.js";
import { areaNoteFooter } from "../src/chrome-layout.js";
import { inkExtent, textBox } from "../src/text-layout.js";
import type { RRoom } from "../src/ir.js";
import { renderSizes } from "../src/sheet.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import {
  MACRO,
  NET,
  NO_SCHEDULE,
  NO_WALLS,
  ROUND,
  SHAPES_NET,
  SHAPES_TWIN,
  TWIN,
} from "./helpers/net-area-stamp-fixtures.js";

const api = { compile, describe: describePlan, lint };

/** Every stamp's text, in document order. */
const stamps = (svg: string): string[] => [...svg.matchAll(/>([\d.]+ m²(?: net)?)</g)].map((m) => m[1]!);

/** The drawing with every stamp reduced to one token, so only the stamps can differ. */
const unstamped = (svg: string): string => svg.replace(/[\d.]+ m²(?: net)?</g, "A<");

suite("schedule rooms net: the byte law", () => {
  it("the default net stamps are pinned with and without a schedule", () => {
    // RM9.718 (was 8feeff63). W_HABITABLE_NO_WINDOW hint only.
    expect(allStoreysDigestWithDiagnostics(api, TWIN)).toBe(
      // RM9.905 (was e2f20544). W_HABITABLE_NO_WINDOW hint only.
      "2834acc2fe84a8f186e2f7fbb32160e36dc127c2df24b8d690a64fd0f6c2bea4",
    );
    // RM9.718 (was 8600d0f3). W_HABITABLE_NO_WINDOW hint only.
    expect(allStoreysDigestWithDiagnostics(api, NO_SCHEDULE)).toBe(
      // RM9.905 (was f6ae97e4). W_HABITABLE_NO_WINDOW hint only.
      "f430cb2b0e32a86b6250cb265af38eb725a90f1ba9584f52b1642667cdf4e931",
    );
    expect(allStoreysDigestWithDiagnostics(api, SHAPES_TWIN)).toBe(
      "1d69c73dbdb9dd61bcdeb20bad1f7619c5af122d14e188972301f712bfafb350",
    );
  });

  it("a macro call named net on the line after the schedule still parses (pin taken at e338eeac)", () => {
    expect(compile(MACRO, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(allStoreysDigestWithDiagnostics(api, MACRO)).toBe(
      "4486d12d62a6d27cbc13b1459aad4cf7816ab5b70d2de7e865f11731e89e772d",
    );
  });

  it("uses the bedroom's net figure on a 12 × 8 m plan and states the basis once", () => {
    const source = `plan "Two rooms" {
      wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
      wall partition thickness 100 { (4500,0) (4500,8000) }
      room id=bed at (0,0) size 4500x8000 label "Bedroom"
      room id=live at (4500,0) size 7500x8000 label "Living"
    }`;
    const { svg } = compile(source);
    expect(describePlan(source).rooms[0]).toMatchObject({ area_m2: 36, net_area_m2: 33.93 });
    expect(stamps(svg)[0]).toBe("33.9 m²");
    expect(svg.split("Room areas net of walls (* room outline)")).toHaveLength(2);
  });

  it("reserves the footer below a room stamp pinned past the shell", () => {
    const source = `plan "P" {
      wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=a at (0,0) size 6000x4000 label "Living" at (600,4850)
    }`;
    for (const plan of [source, source.replace("wall exterior", "paper A4 landscape scale 1:20 wall exterior")]) {
      const scene = compile(plan).scene!;
      const footer = areaNoteFooter(scene)!;
      const stamp = scene.nodes.find(({ prim }) => prim.t === "text" && prim.value === "22.0 m²")!.prim;
      if (stamp.t !== "text") throw new Error("missing room stamp");
      expect(textBox(stamp, inkExtent(stamp).w).box.maxY).toBeLessThan(footer.y - footer.size);
      expect(areaNoteFooter(compile(plan, { drawingOnly: true }).scene!)).toBeUndefined();
    }
    const paper = source.replace("wall exterior", "paper A4 landscape scale 1:30 wall exterior");
    const overflow = (src: string) => compile(src).diagnostics.some((d) => d.code === "W_DRAWING_OVERFLOW");
    expect(overflow(paper)).toBe(false);
    const outlying = paper.replace("4850", "7500");
    expect(overflow(outlying)).toBe(true);
    expect(overflow(outlying.replace("thickness 200", "thickness 200 status demolish"))).toBe(false);
  });

  it("the pin can fail: the word moves the digest", () => {
    expect(allStoreysDigestWithDiagnostics(api, NET)).not.toBe(allStoreysDigestWithDiagnostics(api, TWIN));
  });

  it("with the word only the stamps move: describe(), diagnostics and lint hold", () => {
    for (const [twin, net] of [
      [TWIN, NET],
      [SHAPES_TWIN, SHAPES_NET],
    ] as const) {
      const a = compile(twin, { noCache: true });
      const b = compile(net, { noCache: true });
      expect(unstamped(b.svg)).toBe(unstamped(a.svg));
      expect(JSON.stringify(b.diagnostics.map(({ span: _s, ...d }) => d))).toBe(
        JSON.stringify(a.diagnostics.map(({ span: _s, ...d }) => d)),
      );
      expect(JSON.stringify(describePlan(net))).toBe(JSON.stringify(describePlan(twin)));
      expect(lint(net).map((d) => d.code)).toEqual(lint(twin).map((d) => d.code));
    }
  });
});

suite("schedule rooms net: the stamp", () => {
  it("the default stamp shows the schedule's net area and the word names it", () => {
    for (const source of [TWIN, NO_SCHEDULE])
      expect(stamps(compile(source).svg).slice(0, 2)).toEqual(["10.4 m²", "10.4 m²"]);
    const rooms = describePlan(NET).rooms;
    expect(rooms.map((r) => r.net_area_m2)).toEqual([10.36, 10.36]);
    expect(stamps(compile(NET).svg).slice(0, 2)).toEqual(["10.4 m² net", "10.4 m² net"]);
  });

  it("prints the deducted polygon and the untouched circle at each output's precision", () => {
    // The L is 3.8 × 3.7 minus a 1.85 × 1.85 notch. The circle has radius 1.5 and clears the walls.
    expect(describePlan(SHAPES_NET).rooms.map((r) => r.net_area_m2)).toEqual([10.64, 7.07]);
    expect(stamps(compile(SHAPES_NET).svg).slice(0, 2)).toEqual(["10.6 m² net", "7.1 m²"]);
  });

  it("a direct element renderer can supply its own measurement without a sheet legend", () => {
    // `netAreaOf` answers undefined for a room the schedule could not measure (too many edges,
    // too much probe work, or an integral out of range): the element must then draw its own figure.
    const el = { kind: "room", id: "a", at: { x: 0, y: 0 }, size: { w: 3000, h: 4000 }, label: "Living" } as RRoom;
    const sizes = renderSizes(undefined, 6000, 4000, 1);
    const bounds = { minX: 0, minY: 0, maxX: 6000, maxY: 4000 };
    const texts = (netAreaOf?: (id: string) => number | undefined): string[] =>
      room
        .render(el, { theme: DEFAULT_THEME, sizes, bounds, fmt: String, netAreaOf })
        .flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
    expect(texts()).toEqual(["Living", "12.0 m²"]);
    expect(texts(() => undefined)).toEqual(["Living", "12.0 m²"]);
    expect(texts(() => 10.36)).toEqual(["Living", "10.4 m² net"]);
  });

  it("a narrow room's wider stamp goes through the fit passes, which read the printed string", () => {
    const hall = (schedule: string): string =>
      [
        'plan "narrow" {',
        "  units mm",
        "  paper A3 landscape",
        "  scale 1:50",
        `  ${schedule}`,
        "  wall id=w exterior thickness 100 { (0,0) (600,0) (600,4000) (0,4000) close }",
        '  room id=a at (0,0) size 600x4000 label "Hall"',
        "}",
        "",
      ].join("\n");
    const size = (svg: string, text: string): number =>
      Number(new RegExp(`font-size="([\\d.]+)"[^>]*>${text}</text>`).exec(svg)![1]);
    const plain = compile(hall("schedule rooms"), { noCache: true });
    const net = compile(hall("schedule rooms net"), { noCache: true });
    expect(size(net.svg, "2.0 m² net")).toBeLessThan(size(plain.svg, "2.0 m²"));
    expect(lint(hall("schedule rooms net")).filter((d) => d.code === "W_ANNOTATION_OVERLAP")).toEqual([]);
  });
});

suite("schedule rooms net: what the stamp claims", () => {
  it("distinguishes 9.4473 from 9.45 on both stamps even when the schedule reads 9.45", () => {
    expect(describePlan(ROUND).rooms[0]!.net_area_m2).toBe(9.45);
    expect(stamps(compile(ROUND).svg)[0]).toBe("9.5 m² net");
    const justBelow = ROUND.replaceAll("3800", "3799");
    expect(describePlan(justBelow).schedule![0]!.net_area_m2).toBe(9.45);
    expect(stamps(compile(justBelow).svg)[0]).toBe("9.4 m² net");
    expect(stamps(compile(justBelow.replace("schedule rooms net", "schedule rooms")).svg)[0]).toBe("9.4 m²");
    expect(stamps(compile(ROUND.replace("schedule rooms net", "schedule rooms")).svg)[0]).toBe("9.5 m²");
  });

  it("a room nothing was deducted from keeps the bare stamp", () => {
    expect(stamps(compile(NO_WALLS).svg).slice(0, 2)).toEqual(["12.0 m²", "12.0 m²"]);
  });

  it("omits the basis note in SVG and DXF when every stamp prints its outline figure", () => {
    for (const wall of [
      "",
      "wall partition thickness 100 { (9000,0) (9000,3000) }",
      "wall partition thickness 10 { (0,0) (0,1000) }",
    ]) {
      const source = `plan "P" { ${wall} room at (0,0) size 3000x3000 }`;
      const result = compile(source);
      expect(stamps(result.svg)).toEqual(["9.0 m²"]);
      expect(result.svg).not.toContain("Room areas net of walls");
      expect(areaNoteFooter(result.scene!)).toBeUndefined();
      expect(toDxf(result.scene!)).not.toContain("Room areas net of walls");
    }
  });

  it("Plan JSON says it left the word out", () => {
    expect(planToJson(NET).dropped).toContainEqual({ clause: "schedule rooms", count: 1, text: "schedule rooms net" });
    expect(planToJson(TWIN).dropped).toContainEqual({ clause: "schedule rooms", count: 1 });
  });
});

suite("schedule rooms net: the statement", () => {
  it("formats and re-parses", () => {
    const once = format(NET);
    expect(once).toContain("schedule rooms net");
    expect(format(once)).toBe(once);
    expect(format(TWIN)).not.toContain(" net");
  });

  it("applies to rooms only, and `net` stays a legal id", () => {
    const bad = compile(NET.replace("schedule rooms net", "schedule openings net"));
    expect(bad.diagnostics.some((d) => d.severity === "error")).toBe(true);
    const id = compile(TWIN.replace("room id=a ", "room id=net "));
    expect(id.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});
