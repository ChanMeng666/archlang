/**
 * Whether this Node's zlib writes the bytes the compressed pins were taken with (card RM9.384).
 *
 * Deflate output is the implementation's. The Node builds of nodejs.org (18 to 26, and CI's) bundle
 * one zlib and agree byte for byte. A Node linked to the system's zlib, as distribution packages
 * often are, writes other bytes that inflate to the same content, so a pin over compressed bytes says
 * nothing about this repository there.
 *
 * The canary asks `node:zlib` alone, never an encoder under test, so no change to an encoder or a pin
 * can turn it off. CI always holds the pins, whatever the canary says; `test/share-codec.test.ts`
 * fails CI if the canary goes stale.
 */
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

/** Numbers and operators, a few kB: about what a drawing's page holds. */
const CANARY = Array.from({ length: 400 }, (_, i) => `${(i * 7919) % 1000}.${i % 10} ${i * 25} m ${i % 7} l S\n`).join(
  "",
);
const CANARY_SHA256 = "7719a2ad120ee015eb2a0ff5cefdbc01ea84a03112cef0e2eae0e2d19c53537f";

/** The canary's digest on this Node is the one the bundled zlib gives. */
export const CANARY_HOLDS = createHash("sha256").update(deflateRawSync(CANARY)).digest("hex") === CANARY_SHA256;

/** Pins over compressed bytes apply: always in CI, elsewhere where the canary holds. */
export const PINNED_ZLIB = Boolean(process.env.CI) || CANARY_HOLDS;
