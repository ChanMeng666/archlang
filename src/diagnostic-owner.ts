/**
 * The element a diagnostic was raised on (card RM2.3, PS4.6), kept beside the diagnostic and never in
 * it, so no report's bytes change. A leaf: the resolver and `lint()` record, and
 * `src/diagnostic-element.ts` reads.
 *
 * Keyed by the diagnostic's own `span` object, a copy made as it is raised: a diagnostic is spread
 * into new ones on its way out (a storey's number, a file, a reconciled fix) and each keeps the object.
 * One raised again from JSON has none, and is read by its text as before.
 */
import type { Span } from "./diagnostics.js";
import type { Expectation } from "./expectation-prefixes.js";
import type { RoomPlacement } from "./ir/types.js";
import type { FloorShape } from "./analyze/shared-floor.js";

/** What was recorded of a diagnostic as it was raised. */
export interface DiagnosticOwner {
  /** Owning level when the warning appears on another floor. */
  level?: number;
  /** The plan's id of the element it was raised on. */
  id?: string;
  /** Authorship facts for the lint footer, without retaining the resolved element. */
  kind?: string;
  placement?: RoomPlacement;
  derived?: boolean;
  /** The `expect` prefixes it already carries. */
  prefixed?: readonly Expectation[] | undefined;
  /** The snapped clause, or the zero-based index in the written polygon, for impact. */
  snapClause?: "at" | "width" | "radius" | "vertices" | "exterior" | "partition" | number;
  /** The id of the other element it names, for one about two (`W_ROOM_OVERLAP`). */
  other?: string;
  /** The non-owning member of a lint pair, regardless of declaration order. */
  pairedWith?: string;
  /** The narrow places a `W_PATH_TOO_NARROW` names. One warning stands for every room a place holds, so the room it
   *  is on can change while the place is the same. Absent where it names none, such as a pinch between furniture. */
  pinch?: readonly PinchPlace[];
  /** For a finding about a piece of floor, which only sits on an element beside it: that floor. */
  floor?: FloorShape;
}

/** A door or cased opening a walk is held at, the wall whose passage holds it, or a side of a narrow passage. */
export interface PinchPlace {
  /** The plan's id of that element. */
  id: string;
  /** What is wrong there: too narrow, shut by what stands across it, or which passage of a demolished wall,
   *  or which passage and the side across from it. */
  how: string;
}

const OWNERS = new WeakMap<Span, DiagnosticOwner>();

/** A copy of `span` that says what the diagnostic it goes into is about. */
export function ownedSpan(span: Span, owner: DiagnosticOwner): Span {
  const own = { ...span };
  // A snap already names its clause when the resolver adds the instance's plan id.
  const prior = OWNERS.get(span);
  OWNERS.set(own, prior ? { ...prior, ...owner } : owner);
  return own;
}

/** What was recorded with the diagnostic whose `span` this is. */
export const ownerOfSpan = (span: Span | undefined): DiagnosticOwner | undefined => span && OWNERS.get(span);
