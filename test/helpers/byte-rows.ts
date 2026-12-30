/** Compare a whole table without losing the individual pin checks used by digest:preview. */
import { expect } from "vitest";

export type ByteRow = readonly [name: string, pinned: string | number | undefined, measured: string | number];

export function expectByteRows(rows: readonly ByteRow[]): void {
  if (rows.length === 0) throw new Error("No byte rows to compare");
  const changes: string[] = [];
  for (const [name, pinned, measured] of rows) {
    // The preview records a moved digest here and returns. Vitest throws on each mismatch.
    try {
      expect(measured, name).toBe(pinned);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AssertionError")) throw error;
      changes.push(`${name}  old: ${pinned}  new: ${measured}`);
    }
  }
  if (changes.length) throw new Error(changes.join("\n"));
}
