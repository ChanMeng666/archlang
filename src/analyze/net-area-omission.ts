/**
 * Why a room has no net area, for lint's per-room rules.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { roomKey, meter, decisionKey } from "./net-area-memo.js";
import type { NetAreaBand, NetAreaRoom } from "./net-area.js";

/**
 * Why room `r`'s net area is omitted under the active meter, once {@link memoRoomNetAreaMm2} has
 * read it: `"budget"` when the storey's total refused it, `"cap"` when its own measurement did
 * (`MAX_NET_CURVES`, `MAX_NET_PROBE_WORK`, the consistency guard), `null` when it is measured or
 * was never read under this meter.
 */
export function netAreaOmission(r: NetAreaRoom, bands: readonly NetAreaBand[]): "budget" | "cap" | null {
  const m = meter;
  if (m === null) return null;
  const d = m.decided.get(decisionKey(m, bands, `room|${roomKey(r)}`));
  if (!d || d.value !== undefined) return null;
  return d.byBudget ? "budget" : "cap";
}
