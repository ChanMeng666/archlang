/**
 * `furniture tall_cabinet … sections height <mm> { … }`: the byte-identity law. A plan that writes no `sections` block
 * renders, describes, lints, diagnoses and exports to Plan JSON exactly as before the block existed.
 *
 * Measured against the `src/` before the block (a0ebec04, by a worktree) with these two digests and these rows:
 * plans under `examples/` that hold a tall cabinet, then programs whose own names are the block's words, one of them
 * broken. They were first measured at a4cca4f0, and the four Plan JSON rows that moved since say beside them what
 * moved them. A digest here moving is a finding to explain before it is a diff to re-measure.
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
import { SECTION_NAMES } from "./tables/cabinet-sections-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/showcase/cafe-bakery.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  [
    "ids sections, drawer, oven, microwave and cabinet",
    "2f54f91193b278d6e520f517f02ae673996d2453b94bd6b205b9b36fcdef045e",
  ],
  [
    "component sections called after a tall cabinet",
    "b6fd08f8a47bb78c36c308cf4d902ba329259aabfb75a7cd79c258710c6d0fb6",
  ],
  ["binding sections set after a tall cabinet", "8306ba4df1876699393df16c4d30afad4083a470e0c53da5ca7146910336133f"],
  ["binding sections in a tall cabinet's clauses", "10207223a62c0ada6584aa8daf1b4ddb2818db3f286b848f3d50678367a222ac"],
  ["the kind sections, placed and after `allow`", "f9fd3eab2d9f039c62d69716ac64a07ff6c97b244ff95ad2f2d032e55807ff16"],
  [
    "a broken plan: a word after a piece that is no clause",
    "48b46d0cb76ceeab52d85d02c5591220acf5aeac22c14226fd92062673d13817",
  ],
]);
const PLAN_JSON: [digest: string, row: string][] = [
  // These two moved with the document, not with `sections`. Card RM9.953 gave each `dims[]` row that came out of a loop
  // its `statement`, the number of the written statement: 11 rows of the first plan, 18 of the second,
  // and no other field. Old digests (a4cca4f0): 08652743fffb65f6aaad963fff9bd4f10732db6b529348ee6759ebc013963d44 and
  // d7e1b0eded68747d46a36cf763bc6452cd9d1459f09d7dd7dce3b2e79dd5cea7. The batch without this card (83c2a56d and
  // cf934038, a worktree of each) gives the new ones below, and the old ones again once `statement` is left out.
  ["e3922ab7556542f23a8b5654f796d240be8f757fd878a582bda98dd2421490a0", "examples/showcase/cafe-bakery.arch"],
  ["d7e0b8bc710973271fbc275fb1301e0a46e109796b304bab974586398380985a", "examples/showcase/garden-cottage.arch"],
  // These two moved with their plans: card RM9.949 rewrote the sliding and barn doors that had no room to slide. In the
  // first, `d_ens` is a `pocket` (`door_kind`); in the second, `d_shower` and `d_cloak` are hinged (`door_kind`, `slide`
  // and `open` go, `hinge` and `swing` are theirs, and `d_shower` moved 150 mm). Old digests (a4cca4f0):
  // 0244f3e699bb400401324ef30ab648eff6732e5aab66aa5e9074b3d0c42d2ee9 and
  // 2fcca709ec8cc239f1b4514e562f98636981196219489ef5ee62a814d5577131. The batch without this card (a0ebec04, by a
  // worktree) gives the new ones, and so does the compiler before RM9.949 (cf934038) on the rewritten plans.
  ["bcbdf88210dcdbc5f4f99567c665af360f657c0a633700108829cf04575c5768", "examples/showcase/renovation.arch"],
  ["775629a83562a9e59f3ca35ac290848c5ed66e731d0ffaa6fbbb2b39270215fe", "examples/showcase/riverside-house.arch"],
  [
    "f73e3acd02e51bff7e3e3cddfaba99870f89396ba077ce107277e35664bda9de",
    "ids sections, drawer, oven, microwave and cabinet",
  ],
  [
    "bfd838ca20267cbb1b1e2bda0ec17232dc23511128779d56acbe4d14932c53ca",
    "component sections called after a tall cabinet",
  ],
  ["7bb45189782f43109deb8300734062383dc9a23d9edf1b4673578a57f734347e", "binding sections set after a tall cabinet"],
  ["27230769eb20c9b3215d2d5e00eac595c818db24e0c7c3dd1a8a383d2ceb25d9", "binding sections in a tall cabinet's clauses"],
  ["d85491d01a0c3ebdfd1b39d793855b34d42ee620507aefe262b17cb52ea0845f", "the kind sections, placed and after `allow`"],
  [
    "9e3e0bc887feaca57803af6eb8a0d96653921f62655422fa744fb3f283554258",
    "a broken plan: a word after a piece that is no clause",
  ],
];

const read = (row: string) => {
  const inline = SECTION_NAMES[row];
  const file = join(ROOT, row);
  const src = inline ?? readFileSync(file, "utf8");
  expect(src).toMatch(/\b(tall_cabinet|pantry|larder|sections)\b/);
  expect(src).not.toMatch(/\bsections\s+height\b/);
  return [src, inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {}] as const;
};

suite("a tall cabinet with no `sections`: the byte-identity law", () => {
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

  it("pins every program that uses the words, and each compiles but the broken one", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    for (const [name, src] of Object.entries(SECTION_NAMES)) {
      expect(rows, name).toContain(name);
      expect(compile(src).errors.length > 0, name).toBe(name.startsWith("a broken plan"));
    }
  });
});
