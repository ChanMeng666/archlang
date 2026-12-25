/**
 * Which findings of the room rule (`src/lint/rules/per-room.ts`) rest on a ruleset number they do not cite
 * (card CR10b). The other rules, and what the lists are for, are in `test/cite-coverage.test.ts`; the room
 * rule is half of the audit's work, so it has a file of its own.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { LINT_RULES } from "../src/lint.js";
import { auditHalf, auditLists, isRoomRule, newAudit } from "./helpers/cite-audit.js";

/** Codes with an uncited finding that a ruleset number decides, and the numbers that do, as found on the
 *  plans the audit runs: another plan may show more of either. */
const GAPS: Readonly<Record<string, readonly string[]>> = {};

/**
 * Codes with an uncited finding whose rule reads numbers, none of which alone takes the finding away:
 * the number says which room or wall an opening is on (`tolMm`), is one of two the finding breaks
 * together, only words a hint, or is read for another code of the same rule. Found on the plans the audit
 * runs too: one nearer the limit could move a code to GAPS.
 */
const NONE_ALONE: readonly string[] = [
  "W_BEDROOM_NO_WINDOW",
  "W_GARAGE_OPENING_UNDERSIZED",
  "W_GARAGE_TOO_NARROW",
  "W_ROOM_DISCONNECTED",
  "W_ROOM_NO_FIXTURE",
];

/** Codes no plan the audit runs raises, so it says nothing of them. */
const UNRAISED: readonly string[] = [];

describe("cite() coverage, the room rule: the findings that rest on a number they do not cite", () => {
  const audit = newAudit(LINT_RULES.filter(isRoomRule));
  beforeAll(() => auditHalf(audit, 0), 120_000);

  describe("over both halves of the plans", () => {
    beforeAll(() => auditHalf(audit, 1), 120_000);

    it("GAPS lists each code with an uncited finding a number decides, and the numbers", () => {
      expect(auditLists(audit).gaps, "cite the number in the rule, or list the code here").toEqual(GAPS);
    });

    it("NONE_ALONE lists the others whose rule reads a number", () => {
      expect(auditLists(audit).noneAlone).toEqual(NONE_ALONE);
    });

    it("UNRAISED lists the codes the audit is blind to", () => {
      expect(auditLists(audit).unraised).toEqual(UNRAISED);
    });

    it("is not vacuous: a finding that cites its number is read as cited", () => {
      // Every W_ROOM_TOO_SMALL finding cites (`src/lint/rules/per-room.ts`).
      expect(audit.cited.has("W_ROOM_TOO_SMALL")).toBe(true);
      expect(audit.raised.has("W_ROOM_TOO_SMALL")).toBe(false);
    });
  });
});
