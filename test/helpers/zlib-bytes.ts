/**
 * Whether this Node's zlib writes the bytes the compressed pins were taken with (card RM9.384).
 *
 * Deflate output is the implementation's. Measured on Linux x64: nodejs.org's builds of Node 18.20.8,
 * 20.20.2, 22.24.0, 24.24.0, 25.9.0 and 26.15.1, which bundle their own zlib, give one digest; Node 22.24.0
 * and 24.24.0 linked to zlib 1.3.1 or 1.3.2 give another. CI's Linux and Windows legs hold the pins. A Node linked to the system's zlib, as distribution packages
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
/** In base64url: 64 hex digits would read as a drawing's pin to `npm run digest:preview`. */
const CANARY_SHA256 = "dxmirRIO4BXrKg_1zv28AeqEoDESzvDi6uDi0ZxTU38";

/** The canary's digest on this Node is the one the bundled zlib gives. */
export const CANARY_HOLDS = createHash("sha256").update(deflateRawSync(CANARY)).digest("base64url") === CANARY_SHA256;

/** Pins over compressed bytes apply: always in CI, elsewhere where the canary holds. */
export const PINNED_ZLIB = Boolean(process.env.CI) || CANARY_HOLDS;
