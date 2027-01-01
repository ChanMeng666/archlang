/** The probe the dormer suites share (card RM9.898) asks for a dormer only of a whole run, never of one test picked out. */
import { expect, it } from "vitest";
import { checkSeen } from "./helpers/dormer-preflight.js";

const ran = (...modes: string[]) => ({ tasks: modes.map((mode) => ({ mode })) });
const GABLE = 'plan "P" { roof overhang 500 ridge x pitch 40 eaves 1720 dormer up 2000 6000 eaves 2800 pitch 5 }';

it("lets one test without a dormer run alone", () => {
  expect(() => checkSeen(new Set(), ran("skip", "run", "skip"))).not.toThrow();
  expect(() => checkSeen(new Set(), { tasks: [ran("run", "skip")] })).not.toThrow();
});

it("fails a whole run that read no dormer, and a source the preflight misses in either", () => {
  expect(() => checkSeen(new Set(), ran("run", "run"))).toThrow();
  expect(() => checkSeen(new Set(), { tasks: [ran("run")] })).toThrow();
  expect(() => checkSeen(new Set([GABLE]), ran("run", "run"))).not.toThrow();
  for (const suite of [ran("run"), ran("run", "skip")])
    expect(() => checkSeen(new Set([GABLE.replace("dormer", "")]), suite)).toThrow();
});
