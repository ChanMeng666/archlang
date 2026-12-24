// Both site guards compare the entire config. Extra bindings, routes or request logging
// would expand the docs fallback beyond ADR 0034 and the site's privacy commitments.
export const DOCS_WORKER_CONFIG = {
  $schema: "../node_modules/wrangler/config-schema.json",
  name: "archlang-docs",
  main: "worker/index.ts",
  compatibility_date: "2026-09-05",
  observability: { enabled: false },
  workers_dev: false,
  assets: {
    directory: ".vitepress/dist",
    binding: "ASSETS",
    html_handling: "drop-trailing-slash",
    not_found_handling: "404-page",
  },
  routes: [{ pattern: "archlang.uk", custom_domain: true }],
};
