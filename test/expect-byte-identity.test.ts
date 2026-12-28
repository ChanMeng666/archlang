/** AF12b. All 38 shipped examples, imports included, were measured at d459309bc
 * before editing src/ with this exact digest and World. Every SHA-256 already
 * had a WHOLE row. Each example is a separate test so the slowest sets the cost. */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD, SHIPPED_EXAMPLES } from "./helpers/d4-oracle.js";

it.each(SHIPPED_EXAMPLES)("expect preserves every page, facts, lint and compile diagnostics of %s", (name) => {
  const api = { compile, describe, lint };
  const digest = allStoreysDigestWithDiagnostics(api, EXAMPLE_FILES[name]!, { world: EXAMPLES_WORLD });
  expect(digest).toBe(WHOLE.of(`examples/${name}`));
});
