/**
 * The counted-landing allowlist (`GET /api/r/<ref>`, landing-core.ts): one row per ref, each a
 * `ref` and the one page it leads to. Add one value per PR, merged before the link is posted. A
 * module rather than JSON, so wrangler, vitest and Node's own loader (the playground E2E) all
 * import it the same way. `playground/test/landing-worker.test.ts` holds every row to its shape.
 */
export const LANDING_ROWS: readonly { readonly ref: string; readonly to: string }[] = [
  { ref: "readme", to: "https://archlang.uk/" },
];
