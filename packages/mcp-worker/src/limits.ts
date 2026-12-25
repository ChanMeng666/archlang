/**
 * The hosted server's caps — byte and work counts, checked BEFORE any compile work,
 * never a clock (docs/adr/0026-hosted-mcp-worker.md).
 *
 * INTERIM: 64 KiB of source is a placeholder until the per-tool CPU measurement on Cloudflare
 * (scripts/measure-cpu.mjs) sets it. The largest example is well under it, so no corpus plan is
 * refused.
 */

import { SOURCE_CAP_BYTES } from "@chanmeng666/archlang/share";

/**
 * The most UTF-8 bytes any one tool argument (`source`, `plan_json`, `intent`, …) may carry, and a
 * `/svg/<payload>` may inflate to: the share-link source cap, defined once in the core's
 * `@chanmeng666/archlang/share` (the playground's short-link Worker holds a stored plan to it too).
 */
export { SOURCE_CAP_BYTES };

/**
 * The most bytes a request body may carry, read before it is parsed. JSON-escaping a source can
 * grow it (a quote becomes two bytes, a control character six), so this sits well above
 * {@link SOURCE_CAP_BYTES}; a body past it is refused with the same diagnostic.
 */
export const BODY_CAP_BYTES = 4 * SOURCE_CAP_BYTES;

/**
 * The most JSON-RPC messages one `/mcp` request may contain. This bounds aggregate tool/resource
 * work, response expansion and telemetry before the server is constructed; each accepted message
 * is also charged separately to {@link MCP_PER_PERIOD}.
 */
export const MAX_BATCH_MESSAGES = 8;

/**
 * The longest `/svg/<payload>` accepted (`MCP_PAYLOAD_CAP_CHARS`, derived in the core from
 * {@link SOURCE_CAP_BYTES}): a cap-sized source that does not compress stays under it.
 */
export { MCP_PAYLOAD_CAP_CHARS } from "@chanmeng666/archlang/share";

/**
 * Per-address work rates, enforced by the Workers rate-limiting bindings declared in
 * wrangler.jsonc (`ratelimits`), whose `simple` blocks a test holds to these numbers. `/mcp`
 * explicitly charges its binding once per accepted JSON-RPC message; the other endpoints charge
 * once per request. The period is one of the two the binding allows (10 or 60 s).
 *
 * An ABUSE GUARD, not the spend bound, and set high on purpose: a connector platform (a chat
 * product calling this server for its users) reaches it from a few shared cloud egress addresses,
 * so every one of its users shares one bucket. One agent turn is 5–15 calls. The spend bound is
 * `limits.cpu_ms` plus the owner's billing alert (ADR 0026).
 */
export const RATE_PERIOD_SECONDS = 60;
/** Accepted `/mcp` JSON-RPC messages per address per period. */
export const MCP_PER_PERIOD = 600;
/**
 * `/svg/` and `/dxf/` cache MISSES per address per period, counted together (a hit compiles nothing
 * and is not counted). A `/dxf/` miss is a `/svg/` miss plus the DXF serializer, so the two share
 * one binding (`RATE_SVG`) and one bucket.
 */
export const SVG_PER_PERIOD = 3000;
/**
 * `POST /check` requests per address per period: one lint each, the same work as a `/mcp` `lint`
 * call, so the same ceiling. The public check set's runner sends two per case.
 */
export const CHECK_PER_PERIOD = 600;

/**
 * The work the `fix` calls of one request may spend together proving `while` rewrites, a batch's
 * included (`budget` of the core's `proveWhileFixes`, in the steps `reroll()` charges its proofs in). Each proof compiles,
 * describes and lints the plan again, so without it a source under {@link SOURCE_CAP_BYTES} that holds
 * many loops would outrun the CPU ceiling. A large plan, or one with many loops, may keep its `while`s,
 * and `fix` says how many it did not try. The npm server and the CLI try every loop. Set from the
 * costliest shapes measured (loops of thin walls): 1.1 to 1.6 s of a whole call, against 2.7 s at twice this.
 * `lint()`'s wall-collision and WC side-clearance checks note no steps, so the budget does not count them.
 * Measured (card RM9.537): it does not need to. The drawing's length, at 32 steps a code unit, stops the
 * proofs first: a long wall with 300 partitions, 40 pans against it and seven counted loops gets two proofs
 * and a whole `fix` call of about 0.4 s, and the heaviest plan those two checks admit (1,500 pans, both
 * checks at their step limit) gets no proof and takes about 1.1 s. Those times are of this Worker's
 * handler run in Node on one development machine, not of the deployed Worker: its CPU time on these
 * plans is still to be measured there.
 */
export const WHILE_PROOF_WORK = 10_000_000;
