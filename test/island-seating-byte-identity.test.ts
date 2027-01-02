/**
 * `furniture island … seating …`: the byte-identity law. A plan that writes no `seating` clause renders, describes, lints,
 * diagnoses and exports to Plan JSON exactly as before the clause existed.
 *
 * Measured against the `src/` before the clause (1abfb5e3, by `git archive`) with these two digests and these rows: the
 * plans under `examples/` that hold an island, then programs whose own names are the clause's words. A digest here moving
 * is a finding to explain before it is a diff to re-measure. The two rows of kinds after `allow` are measured so against
 * `main` at 92e5dd90c, which has no clause either.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint, planToJson } from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { sha256 } from "./helpers/digest.js";
import { SEATING_NAMES } from "./tables/island-seating-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/furnished-flat.arch",
  "examples/hillside-villa.arch",
  "examples/showcase/riverside-house.arch",
  ["ids seating, stools, behind and edge", "12666408e18381da470df7c50c02e2a10c3f114d7a1c0f3758dad60b60900a6a"],
  ["component seating called after an island", "d490cde0c3432bda8ec19054550a8a6df24c59773d0662682213f909b8399243"],
  ["binding seating set after an island", "229765f9286745e7e5c0d82db9d3d8079d03db44f65da7e7f6492872f730ac7b"],
  [
    "bindings stools and behind in an island's clauses",
    "307ab691890cd79ed804ccbaa32d8a9cdd99d836020c070ec1c5e318f4038131",
  ],
  [
    "two sideboards with no id, a narrow way between them",
    // RM9.905 (was aadd2f8e). W_HABITABLE_NO_WINDOW hint only.
    "014c9e77595ee6bd98f1502847ee103fa6b8e1447c9bd02ad1f893000ddf5292",
  ],
  ["the kind seating after `allow`", "70dfcb8238656c57a22f45ca624385395d501e4fee8adf5b539fb7f21fb8e59e"],
  [
    "the kinds top, bottom, edge, from, to, stools, overhang and behind after `allow`",
    "2f3e73ca88d82b868703f942d8f68235c0818588969c5c8eabd28defdee6a5eb",
  ],
]);
const PLAN_JSON: [digest: string, row: string][] = [
  ["d513a50a2f5fbb78f048bfb2fbbc44caaf6e29689073908c39e4695fbcc504de", "examples/furnished-flat.arch"],
  // RM9.936 (RM-D487, was ba0b88d4): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  ["fda6d90c867799d36191398b66de642ec2a6c83c59eb4ccd5302652b87db7d3d", "examples/hillside-villa.arch"],
  // RM9.949 (was 2fcca709): a sliding door is read by its one moving panel, or the example door changed.
  // Was 775629a8…: two cased openings that write no `head` no longer carry the wall's 3000 (RM9.975), nothing else.
  ["381b0ad1564c83817caf24fd217788637dfb331f8d6f8cf3070923d152278ca1", "examples/showcase/riverside-house.arch"],
  ["bdb55bfaca560fdaa4d8606780dcbb7c8749ca914161da6ba2443c8c2135bb8e", "ids seating, stools, behind and edge"],
  ["acc4c9eb26f50c13ce1694b148590ae7849311a8f187b6782ae680a18dc9c095", "component seating called after an island"],
  ["9e74b6aac78ba732c33ef6776bb1b87b389fc4cc98d648d90623cc69a7c2309a", "binding seating set after an island"],
  [
    "46e16964cdd84c7ef68d0267e0402e88b29a1f06df7e6022ca62256934d46122",
    "bindings stools and behind in an island's clauses",
  ],
  [
    "3a8998f0343e4670fb0c28543199893bd11cccda0f9d7a4bb88408460b32eac2",
    "two sideboards with no id, a narrow way between them",
  ],
  ["682a9a2d75c64a154942530363141ac52be818040c51ed91e62b9be04c6f20bb", "the kind seating after `allow`"],
  [
    "756a6dc95aaadca540f465d21e68d4d32f6cea0755a0894135958f37e46a4c79",
    "the kinds top, bottom, edge, from, to, stools, overhang and behind after `allow`",
  ],
];

const read = (row: string) => {
  const inline = SEATING_NAMES[row];
  const file = join(ROOT, row);
  const src = inline ?? readFileSync(file, "utf8");
  expect(src).not.toMatch(/\bseating\s+(top|bottom|left|right|edge)\b/);
  return [src, inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {}] as const;
};

suite("an island with no `seating`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      expect(allStoreysDigestWithDiagnostics({ compile, describe: describePlan, lint }, ...read(row))).toBe(digest);
    },
    30_000,
  );

  it.each(PLAN_JSON)(
    "Plan JSON %s %s",
    (digest, row) => {
      expect(sha256(JSON.stringify(planToJson(...read(row))))).toBe(digest);
    },
    30_000,
  );

  it("pins every program that uses the words, and each compiles", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    for (const [name, src] of Object.entries(SEATING_NAMES)) {
      expect(rows, name).toContain(name);
      expect(compile(src).errors, name).toEqual([]);
    }
  });
});
