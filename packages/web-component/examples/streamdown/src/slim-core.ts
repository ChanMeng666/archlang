/**
 * What `<arch-plan>` takes from the compiler, and nothing else: vite.config.ts points the
 * element's `import("@chanmeng666/archlang")` here, so the chunk a first plan loads holds only
 * what `compile`, `diagnosticToJson` and `THEMES` reach (the rest of the core shakes out).
 */
export { compile, diagnosticToJson, THEMES } from "../node_modules/@chanmeng666/archlang/dist/index.js";
