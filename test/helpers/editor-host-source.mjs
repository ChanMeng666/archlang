// Preloaded after tsx in the editor-host child process. Use the same file URL on Windows
// and POSIX, even when the package's dist/ export exists. Delegate loading the .ts file to tsx.
import * as nodeModule from "node:module";
import { isMainThread } from "node:worker_threads";

const source = new URL("../../src/index.ts", import.meta.url);

export function resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === "@chanmeng666/archlang" ? source.href : specifier, context);
}

// `registerHooks` where Node has it: a later Node prints that `register` is deprecated.
if (isMainThread) {
  if (nodeModule.registerHooks) nodeModule.registerHooks({ resolve });
  else nodeModule.register(import.meta.url);
}
