/** AF12b. Each moved row has one failed statement. Undo only the new
 * alternative in that error, once per compile or describe result. Leave
 * lint, steps, scenes, SVGs and all other diagnostic fields untouched. */
import type { Diagnostic } from "../../src/diagnostics.js";
import type { CompilerApi } from "./byte-identity-payload.js";

function strip<T extends { diagnostics: Diagnostic[] }>(result: T): T {
  let removed = 0;
  const diagnostics = result.diagnostics.map((d) => {
    if (d.code !== "E_PARSE" || !d.expected?.includes("expect")) return d;
    const expected = d.expected.filter((word) => word !== "expect");
    removed += d.expected.length - expected.length;
    return { ...d, expected };
  });
  if (removed !== 1) throw new Error(`Expected one "expect" in E_PARSE.expected, found ${removed}`);
  return { ...result, diagnostics };
}

export function withoutExpect<A extends CompilerApi>(api: A): A {
  const compile: CompilerApi["compile"] = (src, opts) => strip(api.compile(src, opts));
  const describe: CompilerApi["describe"] = (src, opts) => strip(api.describe(src, opts));
  return { ...api, compile, describe };
}
