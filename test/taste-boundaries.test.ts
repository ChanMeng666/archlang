import { expect, it } from "vitest";
import { compile, lint, taste } from "../src/index.js";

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
      expect(taste(plan(width), { profile }).advisory).toEqual([]);
      expect(lint(plan(width - 0.001), { profile }).map((d) => d.code)).toEqual(["W_ROOM_TOO_NARROW"]);
    }
  }
});

it("uses drawing precision for the parking bay, clear depth and vehicle opening", () => {
  const codes = (delta: number) => {
    const source = `plan "Garage" {
      grid 0
      room id=g at (0,4200.4) size ${2700 + delta}x${5200 + delta} uses garage
      walls from rooms exterior 200 partition 100
      door garage at (1350,4200.4) width ${2400 + delta}
    }`;
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const findings = lint(source);
    return findings.filter((d) => d.code?.startsWith("W_GARAGE")).map((d) => d.code);
  };
  expect(codes(-0.0004)).toEqual([]);
  expect(codes(-0.001)).toEqual(["W_GARAGE_TOO_NARROW", "W_GARAGE_TOO_NARROW", "W_GARAGE_OPENING_UNDERSIZED"]);
});
