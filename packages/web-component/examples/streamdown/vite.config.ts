import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // <arch-plan> imports the whole core; it needs three exports (src/slim-core.ts).
      { find: /^@chanmeng666\/archlang$/, replacement: here("./src/slim-core.ts") },
      // An optional test-only import of the core's that no consumer installs (src/no-clipper.ts).
      { find: /^clipper2-wasm$/, replacement: here("./src/no-clipper.ts") },
    ],
  },
  // verify.mjs reads which chunks hold the element and the compiler from the manifest.
  build: { manifest: true },
});
