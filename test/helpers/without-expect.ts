/** AF12b. Each moved row has one failed statement. Undo only the new
 * alternative in that error, once per compile or describe result; `later` names the words
 * added after it, each undone the same way (`floor_offset`, #2693). Leave
 * lint, steps, scenes, SVGs and all other diagnostic fields untouched. */
import type { Diagnostic } from "../../src/diagnostics.js";
import type { CompilerApi } from "./byte-identity-payload.js";

function strip<T extends { diagnostics: Diagnostic[] }>(result: T, word: string): T {
  let removed = 0;
  const diagnostics = result.diagnostics.map((d) => {
    if (d.code !== "E_PARSE" || !d.expected?.includes(word)) return d;
    const expected = d.expected.filter((w) => w !== word);
    removed += d.expected.length - expected.length;
    return { ...d, expected };
  });
  if (removed !== 1) throw new Error(`Expected one "${word}" in E_PARSE.expected, found ${removed}`);
  return { ...result, diagnostics };
}

export function withoutExpect<A extends CompilerApi>(api: A, later: readonly string[] = []): A {
  const undo = <T extends { diagnostics: Diagnostic[] }>(r: T): T => ["expect", ...later].reduce(strip, r);
  const compile: CompilerApi["compile"] = (src, opts) => undo(api.compile(src, opts));
  const describe: CompilerApi["describe"] = (src, opts) => undo(api.describe(src, opts));
  return { ...api, compile, describe };
}
