/**
 * One vitest suite that holds a set of readers to the hostile-input laws (card RM9.580): a test
 * per reader, then the ones that read all of them together (the id law, the known list, and
 * whether each reader ever did its work). `test/hostile-inputs-*.test.ts` and
 * `packages/mcp/test/hostile-inputs-*.test.ts` each call {@link hostileSuite} with the readers
 * they derive.
 */

import { describe, expect, it } from "vitest";
import { ID_MAPS, ID_RULES } from "../tables/hostile-id-rules.js";
import { hostilePlans } from "../tables/hostile-inputs.js";
import { knownKeys, reorders } from "../tables/hostile-known.js";
import { RELATIVE_FIELDS } from "../tables/hostile-move-rules.js";
import { yieldToEventLoop } from "./event-loop.js";
import {
  argumentEcho,
  type Finding,
  findingKey,
  type IdSample,
  PHASES,
  type LawOptions,
  type Reader,
  runLaws,
  unknownIds,
} from "./hostile-laws.js";

export interface SuiteOptions extends Pick<LawOptions, "noMove" | "noAcross" | "fruitful"> {
  /** At least this many fields must turn out to hold ids, so the id law cannot pass by reading nothing. */
  readonly minIdFields: number;
  /** Readers that take a free-text argument: the same call with that argument replaced by a long text. */
  readonly withText?: Readonly<Record<string, (source: string, text: string) => unknown>>;
  /**
   * Readers that answer no row of the table with a result, by name or by a prefix ending in `*`,
   * each with the reason. Every other reader must answer at least one row; a reader listed here
   * that does answer one fails the suite until its row is deleted.
   */
  readonly barren?: Readonly<Record<string, string>>;
}

const named = (table: Readonly<Record<string, string>>, reader: string): boolean =>
  Object.keys(table).some((p) => (p.endsWith("*") ? reader.startsWith(p.slice(0, -1)) : reader === p));

/**
 * Define the suite. `readers` maps a name (the one the known list uses) to the reader; a reader
 * is run over every row of the table at three positions, over every scaled row at four sizes and
 * over the sources that cannot be drawn, in four tests (`PHASES`) so that the slowest reader's
 * longest test stays a few seconds here.
 */
export function hostileSuite(title: string, readers: Readonly<Record<string, Reader>>, opts: SuiteOptions): void {
  describe(title, () => {
    const findings: Finding[] = [];
    const samples: IdSample[] = [];
    const answered = new Map<string, string[]>();
    const phases = new Map<string, number>();

    for (const [name, call] of Object.entries(readers))
      for (const phase of PHASES)
        it(`${name}: ${phase}`, { timeout: 120_000 }, async () => {
          const run = await runLaws(
            { [name]: call },
            { ...opts, phase, pause: yieldToEventLoop, relative: (field) => field in RELATIVE_FIELDS, reorders },
          );
          findings.push(...run.findings);
          samples.push(...run.samples);
          answered.set(name, [...(answered.get(name) ?? []), ...(run.answered.get(name) ?? [])]);
          phases.set(name, (phases.get(name) ?? 0) + 1);
        });

    for (const [name, call] of Object.entries(opts.withText ?? {})) {
      it(`${name}: a 60 thousand character argument is not copied onto every element`, {
        timeout: 120_000,
      }, async () => {
        const f = await argumentEcho(name, call, yieldToEventLoop);
        if (f) findings.push(f);
      });
    }

    it("no reader and no part of the table was skipped", () => {
      expect(Object.fromEntries(phases)).toEqual(
        Object.fromEntries(Object.keys(readers).map((r) => [r, PHASES.length])),
      );
    });

    it("every reader did its work on some row: a run that is refused every time tests nothing", () => {
      const barren = [...answered].filter(([, rows]) => rows.length === 0).map(([name]) => name);
      const listed = Object.keys(readers).filter((r) => named(opts.barren ?? {}, r));
      expect(
        barren.filter((r) => !listed.includes(r)),
        "answered no row with a result: give it a row it can work on, or a reason in the barren table",
      ).toEqual([]);
      expect(
        listed.filter((r) => !barren.includes(r)),
        "listed as answering nothing, and it answers a row now: delete it from the barren table",
      ).toEqual([]);
    });

    it("every row is answered by some reader", () => {
      const rows = new Set([...answered.values()].flat());
      expect(
        hostilePlans()
          .map((p) => p.name)
          .filter((r) => !rows.has(r)),
      ).toEqual([]);
    });

    it("the broken laws are exactly the known ones (fix one: delete its row in test/tables/hostile-known.ts)", () => {
      const found = new Map(findings.map((f) => [findingKey(f), f.detail]));
      const known = knownKeys(Object.keys(readers));
      const fresh = [...found].filter(([k]) => !known.has(k)).map(([k, detail]) => `${k}: ${detail}`);
      const fixed = [...known.keys()].filter((k) => !found.has(k));
      expect(fresh, "a law is broken that the known list does not name").toEqual([]);
      expect(fixed, "a known finding no longer happens: delete its row").toEqual([]);
    });

    it("every id a result names is an id of the plan", () => {
      const { idFields, violations } = unknownIds(samples, ID_RULES, ID_MAPS);
      expect(idFields.length, `fields that hold ids: ${idFields.join(", ")}`).toBeGreaterThanOrEqual(opts.minIdFields);
      expect(violations).toEqual([]);
    });
  });
}
