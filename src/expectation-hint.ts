/** Shared by the parser and lint, only for codes the parser has admitted. */
import { expectationTargets } from "./expectation-targets.js";

export function expectationTargetHint(code: string): string {
  return `For ${code}, put the expect prefix before ${expectationTargets(code)!.join(" or ")}.`;
}
