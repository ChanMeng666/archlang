/**
 * What only `dims auto` runs on a side of a building that an arc has to tell (`src/facade-arcs.ts`) is not in the
 * compiler chunk but in the opening reader's. Here the page's forwarder stands in its place, as in the build: no
 * example asks for the reader, a plan that needs it ends with `OPENING_FAILED` and is read again once it is in, and
 * then gives what `compile()`, `describe()` and `lint()` give.
 */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

const asked = vi.hoisted(() => ({ times: 0 }));
vi.mock("../../src/facade-arcs.js", async () => {
  const { readArcs } = await import("../src/opening-reader.js");
  const counted: typeof readArcs = (...args) => {
    asked.times++;
    return readArcs(...args);
  };
  return { readArcs: counted };
});

import * as core from "../../src/index.js";
import { corpusFiles } from "../../test/helpers/corpus.js";
import { installOpenings, OPENING_FAILED, withOpeningRetry } from "../src/opening-reader.js";

/** A house with a round bay, and one rectangular room as wide as `room`: the whole house, or only what is behind the bay. */
const plan = (room: string) => `plan "p" {
  dims auto overall
  wall exterior thickness 200 {
    (0,0) (1500,0) arc (4500,0) radius 1500 cw (6000,0) (6000,4000) (0,4000) close
  }
  room ${room}
}`;
const BEHIND = plan("at (1500,0) size 3000x4000");
const WHOLE = plan("at (0,0) size 6000x4000");
const readAll = (source: string, from: typeof core = core) =>
  JSON.stringify([from.compile(source).svg, from.describe(source), from.lint(source)]);

it("draws every example without the reader, whatever chains it is asked for", { timeout: 60_000 }, () => {
  asked.times = 0;
  // Only an arc can lead there. The rest of the examples draw none.
  const curved = corpusFiles()
    .map((name) => ({ name, source: readFileSync(name, "utf8") }))
    .filter(({ source }) => /\barc\b/.test(source));
  expect(curved.length).toBeGreaterThan(5);
  for (const { name, source } of curved) {
    const at = source.indexOf("{") + 1;
    for (const text of [source, `${source.slice(0, at)}\n  dims auto all\n${source.slice(at)}`]) {
      core.clearCache();
      core.compile(text);
      expect(asked.times, name).toBe(0);
    }
  }
});

it("draws a house the probe can read without the reader, and one only the bay can tell not without it", () => {
  core.clearCache();
  asked.times = 0;
  expect(core.compile(WHOLE).svg).toContain(">6200<");
  expect(asked.times).toBe(0);
  core.clearCache();
  let thrown: unknown;
  try {
    core.compile(BEHIND);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBe(OPENING_FAILED);
});

it("reads the plan again once the reader is in, as the whole library reads it", async () => {
  const body = await vi.importActual<typeof import("../../src/facade-arcs.js")>("../../src/facade-arcs.js");
  core.clearCache();
  const got = withOpeningRetry(
    () => readAll(BEHIND),
    () => {
      installOpenings("test", body as never);
      return readAll(BEHIND);
    },
  );
  expect(got).toContain(">6200<");
  expect(got).toContain(">4200<");
  vi.doUnmock("../../src/facade-arcs.js");
  vi.resetModules();
  const whole = await import("../../src/index.js");
  expect(got).toBe(readAll(BEHIND, whole));
});
