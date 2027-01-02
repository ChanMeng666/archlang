/**
 * Which lint findings rest on a ruleset number they do not cite (card CR10b): the gaps in `cite()`
 * (`src/lint/rule-ref.ts`), as lists held both ways, for every rule but the room rule
 * (`test/cite-coverage-rooms.test.ts`, half of the work). How a gap is found: `test/helpers/cite-audit.ts`.
 *
 * The public check set puts a case in a column by the number its finding cites, so a finding that
 * reads a `convention` number and cites none sits in the default column (`test/check-set/README.md`).
 * These files find those rules by running them, and pin the list. They add no citation: a gap closed in
 * `src/lint/rules/` leaves its row here, and a new rule that reads a number without citing it needs one.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { LINT_RULES } from "../src/lint.js";
import { auditHalf, auditLists, isRoomRule, newAudit } from "./helpers/cite-audit.js";

/** Codes with an uncited finding that a ruleset number decides, and the numbers that do, as found on the
 *  plans the audit runs: another plan may show more of either. */
const GAPS: Readonly<Record<string, readonly string[]>> = {
  W_CONNECTOR_AMBIGUOUS: ["junctionNibThicknessRatio", "minStraddleCoverMm"],
  W_FIXTURE_BACK_TO_ROOM: ["fixtureWallTolMm"],
  W_FLOOR_UNASSIGNED: ["minFaceCoverRatio", "minUnassignedM2"],
  W_FURNITURE_OVER_WINDOW: ["fixtureWallTolMm"],
  W_HOB_UNDER_WINDOW: ["fixtureWallTolMm"],
  W_LEAF_ACROSS_DOORWAY: ["doorwayLandingMm", "minDoorWidthMm"],
  W_SEAT_DRAWN_TWICE: ["seatTableReachMm"],
  W_SEAT_FACING_AWAY: ["seatTableReachMm"],
  W_STAIR_SIDE_ENTRY: ["minDoorWidthMm", "minPathClearWidthMm"],
  W_STAIR_TOO_STEEP: ["stairMaxPitchRatio", "stairMaxRiseMm", "stairMinGoingMm"],
};

/**
 * Codes with an uncited finding whose rule reads numbers, none of which alone takes the finding away:
 * the number says which room or wall an opening is on (`tolMm`), is one of two the finding breaks
 * together, only words a hint, or is read for another code of the same rule. Found on the plans the audit
 * runs too: one nearer the limit could move a code to GAPS.
 */
const NONE_ALONE: readonly string[] = [
  "W_ACCESSIBLE_WC_NO_SEAT",
  "W_ANNOTATION_OVERLAP",
  "W_BATH_VIA_BEDROOM",
  "W_BED_UNDERSIZED",
  "W_CORRIDOR_DRAWN_INSIDE",
  "W_DOOR_ONTO_VOID",
  "W_ENTRANCE_INTO_PRIVATE",
  "W_EXTERIOR_DOOR_ONTO_ROOF",
  "W_EXTERIOR_RING_OPEN",
  "W_FIXTURE_FLOATING",
  "W_FURN_CLEARANCE",
  "W_HABITABLE_NO_WINDOW",
  "W_LABEL_PIECE_MISSING",
  "W_NO_ENTRANCE",
  "W_OPENING_ABOVE_LINING",
  "W_OPENING_ABOVE_ROOF",
  "W_OPENING_AT_JUNCTION",
  "W_OPENING_NOT_DIMENSIONED",
  "W_OPENING_OVERLAP",
  "W_OPENING_PAST_WALL_END",
  "W_ROOM_MISSING_DEFINING",
  "W_ROOM_PAST_ROOF",
  "W_ROOM_UNREACHABLE",
  "W_ROOM_VIA_PRIVATE",
  "W_STAIR_PAST_ROOF",
  "W_SWING_OBSTRUCTED",
  "W_SWING_OVER_STAIR",
  "W_WET_ROOM_DOOR",
];

/** Codes no plan the audit runs raises, so it says nothing of them. */
const UNRAISED: readonly string[] = [
  "W_DIM_INSIDE",
  "W_FIXTURE_WRONG_ROOM",
  "W_FURNITURE_WALL_COLLISION",
  "W_ROOM_NOT_EQUATOR_FACING",
  "W_ROOM_NO_CLEAR_PATH",
  "W_STAIR_NO_TRANSFER",
];

describe("cite() coverage: the findings that rest on a number they do not cite", () => {
  const audit = newAudit(LINT_RULES.filter((r) => !isRoomRule(r)));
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
  });
});
