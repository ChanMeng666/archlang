/**
 * Wall-face byte identity (RM9.700). The whole corpus shares the existing lawDigest
 * check in room-clear-byte-identity.test.ts. Here the contextual word itself is an
 * old name, in a call, reassignment, expression, room id and wall category.
 */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { type LawApi, lawDigest } from "./helpers/law-digest.js";
import { oldNames } from "./helpers/wall-survey.js";

const api: LawApi = {
  compile,
  describe,
  lint,
  stepsOf(src) {
    clearResolveCache();
    return evaluationSteps(resolveAll(parse(src).plan!));
  },
};

// Measured with this helper on src/ at 9ab95f778 and f405442b7. Each spends 74 steps and has
// one W_REASSIGN_DEPRECATED at the same UTF-16 offsets for either separator.
it.each([" ", "\n"])("preserves every byte when face follows %j", (join) => {
  const src = oldNames(join);
  expect(compile(src).errors).toEqual([]);
  expect(lawDigest(api, src, undefined)).toBe("8045ed4a26c5b4797a626680f51b5e1f5dafbb23010d390b395aaecd620a7f0b");
});
