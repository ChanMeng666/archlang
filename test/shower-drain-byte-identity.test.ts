/**
 * `furniture shower … drain channel …`: the byte-identity law. A plan that writes no such clause draws, describes, lints,
 * diagnoses, exports to Plan JSON and formats exactly as before it existed. The digests are from the source before the
 * clause (5a93848f): one that moves is a finding to explain before it is a value to measure again. The corpus itself is
 * held by `test/corpus-digests/whole.ts` and `test/tables/back-line-digests.ts`, which the clause left alone.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";
import { everyOutputDigest } from "./helpers/plain-plan-digest.js";
import { SHOWER_DRAIN_NAMES } from "./tables/shower-drain-names.js";

const CLAUSE = /\bdrain\s+channel\s+(?:top|right|bottom|left)\b/;

const BEFORE: readonly (readonly [digest: string, row: string])[] = [
  [
    "6d4c3a7074c8d8d8462d6cb67e7ad7bd5831b91b21c15d83dc394e6a5b2589dc",
    "bindings drain, channel and length in every clause",
  ],
  ["f6d1ca147bc7e6453109e814600872f48106356aa6a4113692d450222f4f49cb", "bindings drain and channel set after a shower"],
  ["a857a14553fb01d0901a404a94facf4337838c44df1d5ab8224c069dc584e137", "ids drain, channel and top"],
  ["228de2f47b73c0b425bb3fe3aa6da7901aaa73cfd423a4aec057657218e24457", "kinds drain and channel"],
  ["aad60efe19858b4daae3a54f2d245a02c7df26e18429dcb5fbfc1e63cf736e2c", "component drain called after a shower"],
  ["02e9b051b376198e4413bc0d479d45891fe2fb14909df4a2237ef3d896b0aa59", "a shower in every placement"],
  ["e24ce77563da20e8f5e4f93d4053bfd05ee5ef393c5b493b75943bbbc422bf12", "a shower in inches"],
];

suite("a plan with no `drain channel`: the byte-identity law", () => {
  it("has a row for every program of the table, and each compiles", () => {
    expect(BEFORE.map(([, row]) => row)).toEqual(Object.keys(SHOWER_DRAIN_NAMES));
    for (const [name, src] of Object.entries(SHOWER_DRAIN_NAMES)) {
      expect(src, name).not.toMatch(CLAUSE);
      expect(compile(src).errors, name).toEqual([]);
    }
  });

  it("finds the clause in no plan of the corpus, so the corpus digests hold this law too", () => {
    const files = corpusFiles();
    expect(files.length).toBeGreaterThan(50);
    for (const file of files) expect(readFileSync(join(REPO_ROOT, file), "utf8"), file).not.toMatch(CLAUSE);
  });

  it.each(BEFORE)("%s %s", (digest, row) => {
    expect(everyOutputDigest(SHOWER_DRAIN_NAMES[row]!)).toBe(digest);
  });
});
