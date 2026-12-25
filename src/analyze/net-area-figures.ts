/**
 * The takeoff's figures held to the active net-area meter (`net-area-memo.ts`).
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { roomKey, meter, admitTo, decisionKey } from "./net-area-memo.js";
import type { NetAreaAdmit, NetAreaBand, NetAreaRoom } from "./net-area.js";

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
