// @ts-check
/**
 * The compiler's rule for shortening a name between whole letters (src/text-cuts.ts), for the page, its Worker and
 * `scripts/gen-static.mjs`. By path, since that script runs in Node, where no alias resolves `archlang/…`.
 */
export { clusterCut, cutPoints } from "../../dist/text-cuts.js";
