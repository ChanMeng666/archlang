/**
 * One vitest suite that holds a set of readers to the hostile-input laws (card RM9.580): a test
 * per reader, then the two that read all of them together (the id law and the known list).
 * `test/hostile-inputs-*.test.ts` and `packages/mcp/test/hostile-inputs.test.ts` each call
 * {@link hostileSuite} with the readers they derive.
 */

import { describe, expect, it } from "vitest";
import { ID_MAPS, ID_RULES } from "../tables/hostile-id-rules.js";
import { knownKeys } from "../tables/hostile-known.js";
import { yieldToEventLoop } from "./event-loop.js";
import {
  argumentEcho,
  type Finding,
  findingKey,
  type IdSample,
  type LawOptions,
  type Reader,
  runLaws,
  unknownIds,
} from "./hostile-laws.js";

export interface SuiteOptions extends Pick<LawOptions, "noMove" | "noAcross"> {
  /** At least this many fields must turn out to hold ids, so the id law cannot pass by reading nothing. */
  readonly minIdFields: number;
  /** Readers that take a free-text argument: the same call with that argument replaced by a long text. */
  readonly withText?: Readonly<Record<string, (source: string, text: string) => unknown>>;
}

/**
 * Define the suite. `readers` maps a name (the one the known list uses) to the reader; a reader
 * is run over every row of the table at three positions and over every scaled row at four sizes.
 */
export function hostileSuite(title: string, readers: Readonly<Record<string, Reader>>, opts: SuiteOptions): void {
  describe(title, () => {
    const findings: Finding[] = [];
    const samples: IdSample[] = [];
    const ran = new Set<string>();

    for (const [name, call] of Object.entries(readers)) {
      it(`${name}: runs over the table`, { timeout: 120_000 }, async () => {
        const run = await runLaws({ [name]: call }, { ...opts, pause: yieldToEventLoop });
        findings.push(...run.findings);
        samples.push(...run.samples);
        ran.add(name);
        // A reader that produced nothing on every row was not tested: each row compiles.
        expect(
          run.samples.length + run.findings.length,
          `${name} gave a result or a finding on some row`,
        ).toBeGreaterThan(0);
      });
    }

    for (const [name, call] of Object.entries(opts.withText ?? {})) {
      it(`${name}: a 60 thousand character argument is not copied onto every element`, {
        timeout: 120_000,
      }, async () => {
        const f = await argumentEcho(name, call);
        if (f) findings.push(f);
      });
    }

    it("no reader was skipped", () => {
      expect([...ran].sort()).toEqual(Object.keys(readers).sort());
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
