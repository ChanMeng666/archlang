/** The same default compile/lint and circulation findings as the plan's Checks sheet. */
import type { Warning3D } from "@chanmeng666/archlang-3d";
import { reviewMessage, reviewSheetAndWarnings } from "archlang/review";
import type { Element3d, Span } from "./inspect-data.js";
import { worldFor } from "./lib-world.js";

export interface Finding {
  code: string;
  message: string;
  level: number;
  items: Element3d[];
  span?: Span;
}

export async function findings(
  source: string,
  elements: Element3d[],
  multiple: boolean,
  warnings: Warning3D[],
  current: () => boolean,
) {
  const result: Finding[] = [];
  for (const level of new Set(elements.map((e) => e.level))) {
    // Release the main thread between storeys. Never install a superseded result.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!current()) return [];
    const floor = elements.filter((e) => e.level === level);
    const options = worldFor(source);
    let r = reviewSheetAndWarnings(source, multiple ? { ...options, level } : options);
    if ("kind" in r && r.kind === "badLevel") r = reviewSheetAndWarnings(source, { ...options, level });
    if ("kind" in r) throw Error("Checks unavailable");
    for (const m of r.sheet.marks) {
      const items = floor.filter((e) =>
        m.ringed.some((ref) => ref.id === e.id && ref.kind === (e.kind === "floor" ? "room" : e.kind)),
      );
      // A finding on a repeated statement names its own copy in `ringed`. One that could not say which is
      // `repeated`, and is put on none: never a guess.
      if (!items.length && !m.file && m.span && !m.ringed.length && m.unringed?.reason !== "repeated") {
        const [a, b] = m.span;
        const match = floor.filter((e) => e.span && e.span[0] <= a && e.span[1] >= b);
        if (match.length === 1) items.push(...match);
      }
      result.push({ code: m.code, message: reviewMessage(m), level, items, span: m.file ? undefined : m.span });
    }
    for (const w of warnings) {
      if (w.level !== level) continue;
      const items = floor.filter((e) =>
        w.code === "W3D_FLOOR_OVERLAP"
          ? e.kind === "floor" && w.rooms.includes(e.id)
          : w.code === "W3D_MIXED_HEIGHT_JOINT" && e.kind === "wall" && (w.owner.id === e.id || w.notched.id === e.id),
      );
      result.push({ code: w.code, message: w.message, level, items, span: items[0]?.span });
    }
  }
  return result;
}
