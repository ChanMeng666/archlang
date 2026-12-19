// Preloaded after tsx in the editor-host child process. Use the same file URL on Windows
// and POSIX, even when the package's dist/ export exists. Delegate loading the .ts file to tsx.
import { register } from "node:module";
import { isMainThread } from "node:worker_threads";

if (isMainThread) register(import.meta.url);

const source = new URL("../../src/index.ts", import.meta.url);

export function resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === "@chanmeng666/archlang" ? source.href : specifier, context);
}
