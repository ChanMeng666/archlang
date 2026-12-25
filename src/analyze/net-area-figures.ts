/**
 * What `describe()`'s quantities and `lint()` read off a storey's net-area meter (`net-area-memo.ts`).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and a drawing
 * reads none of it.
 */

import type { NetAreaAdmit, NetAreaBand, NetAreaRoom } from "./net-area.js";
import { admitTo, decisionKey, meter, roomKey } from "./net-area-memo.js";

/**
 * A figure of room `r` that the memo does not hold (the takeoff's net perimeter, `tag`), computed
 * once per meter under the active one (`compute` is handed its admit), or outright, held to no
 * total, outside one.
 */
export function meteredRoomFigure(
  r: NetAreaRoom,
  bands: readonly NetAreaBand[],
  tag: string,
  compute: (admit: NetAreaAdmit | undefined) => number | undefined,
): number | undefined {
  const m = meter;
  if (m === null) return compute(undefined);
  const key = decisionKey(m, bands, `${tag}|${roomKey(r)}`);
  const had = m.decided.get(key);
  if (had) return had.value;
  let refused = false;
  const value = compute((u) => {
    if (!admitTo(m, u)) refused = true;
    return !refused;
  });
  m.decided.set(key, { value, byBudget: refused });
  return value;
}

/**
 * The active meter's admit, for a storey-level figure read once per meter (the takeoff's wall face
 * lengths, RM1.3d): each count is offered BEFORE the work it pays for, and a refusal closes the
 * meter as a room's does. `undefined` outside any meter, so such a read is held to no total.
 */
export function storeyFigureAdmit(): NetAreaAdmit | undefined {
  const m = meter;
  return m === null ? undefined : (u) => admitTo(m, u);
}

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
