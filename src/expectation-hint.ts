/** Shared by the parser and lint, only for codes the parser has admitted. */
import { expectationTargets } from "./expectation-targets.js";

export function expectationTargetHint(code: string): string {
  return `Use ${code} on ${expectationTargets(code)!.join(" or ")}.`;
}
