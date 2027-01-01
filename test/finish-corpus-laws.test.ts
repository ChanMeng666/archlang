/** finish — the corpus is not empty; finish law 1 — fixpoint; finish law 3 — an already-sheeted plan is a byte no-op; finish law 5 — a sheet finish wrote holds the drawing. Split out of `finish.test.ts` (FT3c). */

import { describe as suite, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { compile, finish, lint } from "../src/index.js";
import { NAMES, overflows as measureOverflows, srcOf, world, wroteSheet } from "./helpers/finish-shared.js";

// Share the first pass on a shipped example only. Keep the options distinct, and
// always run the fixpoint check and the independent corpus count on fresh calls.
const firstPasses = new Map<string, ReturnType<typeof finish>>();
function firstPass(name: string, reissue?: boolean) {
  const key = `${reissue}:${name}`;
  let pass = firstPasses.get(key);
  if (!pass) {
    pass = finish(srcOf(name), reissue === undefined ? { world } : { world, reissue });
    firstPasses.set(key, pass);
  }
  return structuredClone(pass);
}

const overflowCodes = new Map<string, readonly string[]>();
function overflows(src: string) {
  let found = overflowCodes.get(src);
  if (!found) {
    found = Object.freeze(measureOverflows(src));
    overflowCodes.set(src, found);
  }
  return found;
}

suite("finish law 1 — fixpoint: finishing a finished plan changes nothing", () => {
  for (const name of NAMES)
    it(`${name}: finish(finish(s)) === finish(s), with and without reissue`, async () => {
      for (const reissue of [false, true]) {
        const once = firstPass(name, reissue);
        const twice = finish(once.source, { world, reissue });
        expect(twice.source).toBe(once.source);
        expect(twice.changed).toBe(false);
        expect(twice.changes).toEqual([]);
        expect(once.unresolved.map((u) => u.reason).join("\n")).not.toContain("did not settle");
        await yieldToEventLoop();
      }
    }, 120000);
});

suite("finish law 3 — an already-sheeted plan is a byte no-op for the sheet stage", () => {
  const SHEETED = NAMES.filter((n) => {
    const s = srcOf(n);
    return ["paper ", "scale ", "schedule ", "legend", "title "].every((w) => new RegExp(`^\\s*${w}`, "m").test(s));
  });

  it("some shipped example carries every sheet statement (the law is not vacuous)", () => {
    expect(SHEETED.length).toBeGreaterThan(0);
  });

  for (const name of SHEETED)
    it(`${name}: comes back byte-identical, changed: false`, () => {
      const src = srcOf(name);
      const r = finish(src, { world, only: "sheet" });
      expect(r.source).toBe(src);
      expect(r.changed).toBe(false);
      expect(r.changes).toEqual([]);
      expect(firstPass(name).changes.filter((c) => c.stage === "sheet")).toEqual([]);
    }, 120000);

  it("a multi-storey plan that finish has completed is a byte no-op, pages and all", () => {
    for (const name of ["two-storey", "townhouse"]) {
      const done = firstPass(name).source;
      expect(compile(done, { world, noCache: true }).pages?.length).toBeGreaterThan(1);
      const again = finish(done, { world });
      expect(again.source).toBe(done);
      expect(again.changed).toBe(false);
      expect(again.unresolved.filter((u) => u.stage === "sheet")).toEqual([]);
    }
  }, 120000);
});

suite("finish names each room lint still says lacks a piece (RM9.933)", () => {
  for (const name of NAMES)
    it(name, () => {
      const r = firstPass(name);
      const named = r.unresolved.filter((u) => u.room !== undefined && u.scope === undefined).length;
      const warned = lint(r.source, { world }).filter(
        (d) => d.code === "W_ROOM_MISSING_DEFINING" && d.expectation === undefined,
      ).length;
      expect(warned).toBeLessThanOrEqual(named);
    }, 120000);
});

suite("finish law 5 — a sheet finish wrote holds the drawing", () => {
  for (const name of NAMES)
    it(`${name}: no W_SCALE_OVERFLOW / W_DRAWING_OVERFLOW once finish has written paper or scale`, () => {
      const r = firstPass(name);
      if (wroteSheet(r)) expect(overflows(r.source)).toEqual([]);
      // Without `reissue` an authored sheet is kept, so an overflow can only be one the
      // input already had — and then it is reported, never passed over in silence.
      if (overflows(r.source).length > 0) {
        expect(measureOverflows(srcOf(name))).toEqual(overflows(r.source));
        expect(r.unresolved.some((u) => u.reason.includes("`reissue: true`"))).toBe(true);
      }
    }, 120000);

  for (const name of NAMES)
    it(`${name}: with reissue no example is left overflowing`, () => {
      expect(overflows(firstPass(name, true).source)).toEqual([]);
    }, 120000);

  // Since fix/examples-sound (2026-10-27) no shipped example overflows as authored, so the
  // overflowing half is exercised on `materials` as it was: its old A3 sheet put back, with the
  // legend it then drew. Since SR7.34 a plain `legend` lists no fixture, and with that shorter
  // legend the A3 holds the drawing; `legend all` is the old one. Since card SR7.1e the fit no
  // longer reserves the sheet margin under the title block and tables, and the A3 holds even that
  // legend, so the sheet put back is one size down, A4 landscape (reissued, it is A3 landscape).
  it("the overflowing half: materials one size down (A4) is reported, then reissued to fit", () => {
    expect(NAMES.filter((n) => overflows(srcOf(n)).length > 0)).toEqual([]);
    const asWas = srcOf("materials")
      .replace("  paper A2 landscape", "  paper A4 landscape")
      .replace(/^ {2}legend$/m, "  legend all");
    expect(asWas).toContain("\n  legend all\n");
    expect(asWas).not.toBe(srcOf("materials"));
    expect(overflows(asWas).length).toBeGreaterThan(0);
    const kept = finish(asWas, { world });
    expect(measureOverflows(kept.source)).toEqual(overflows(asWas));
    expect(kept.unresolved.some((u) => u.reason.includes("`reissue: true`"))).toBe(true);
    expect(overflows(finish(asWas, { world, reissue: true }).source)).toEqual([]);
  }, 120000);
});

suite("finish — a run on a derived edge survives both stages", () => {
  const kitchen = `plan "Kitchen" {
  units mm
  room id=k at (700,300) size 5000x3200 uses kitchen
  walls from rooms exterior 200 partition 100
  window on k.bottom at 900 from start width 1000
  door on k.bottom at center width 900 swing into k
}
`;
  for (const reissue of [false, true])
    it(`writes the run before the sheet and reaches a fixpoint (reissue: ${reissue})`, async () => {
      const once = finish(kitchen, { reissue });
      const written = once.changes.filter((c) => c.stage === "furnish");
      expect(written.map((c) => c.text)).toEqual([
        "furniture kitchen_sink against k.top offset 500 in k",
        "furniture counter against k.top offset 1200 in k",
        "furniture stove against k.top offset 1800 in k",
        "furniture counter against k.top offset 2400 in k",
        "furniture fridge against k.top offset 3000 in k",
      ]);
      expect(once.changes[written.length]?.stage).toBe("sheet");
      expect(once.unresolved).toEqual([]);
      expect(compile(once.source).diagnostics).toEqual([]);
      const strict = await runArch(["validate", "-", "--strict", "--json"], { input: once.source });
      expect(strict.status, strict.stdout).toBe(0);
      expect(overflows(once.source)).toEqual([]);
      expect(finish(once.source, { reissue })).toMatchObject({ source: once.source, changes: [], changed: false });
    });
});

// Run the whole-corpus count after the per-example laws, with an independent call for every input.
suite("finish — the corpus is not empty", () => {
  it("reads every shipped example, and most of them have something to add", async () => {
    await settleWorkerRpc();
    expect(NAMES.length).toBeGreaterThanOrEqual(30);
    const changed: string[] = [];
    for (const name of NAMES) {
      if (finish(srcOf(name), { world }).changed) changed.push(name);
      await yieldToEventLoop();
    }
    expect(changed.length).toBeGreaterThan(NAMES.length / 2);
  }, 120000);
});
