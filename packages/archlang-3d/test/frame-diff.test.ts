/** What a failed replay comparison leaves on disk (`frame-diff.ts`, card TR49). */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type FrameSet, framesDiff, keepDiffering, frameSha } from "./frame-diff.js";

/** A white 4 × 3 frame with the given pixels `[x, y, red]` changed. */
function frame(marks: ReadonlyArray<[number, number, number]> = [], width = 4): Uint8Array {
  const p = new PNG({ width, height: 3 });
  p.data.fill(255);
  for (const [x, y, red] of marks) p.data[(y * width + x) * 4] = red;
  return new Uint8Array(PNG.sync.write(p));
}
/** Frames whose hashes are their pictures' own, but for the labels given another in `hashes`. */
const set = (frames: Record<string, Uint8Array>, hashes: Record<string, string> = {}): FrameSet => ({
  keyFrames: Object.entries(frames).map(([label, png]) => ({ label, t: 0.5, sha256: hashes[label] ?? frameSha(png) })),
  pngs: new Map(Object.entries(frames)),
});

let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "archlang3d-frames-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("framesDiff", () => {
  it("counts a difference of one step in one channel, the first and last pixel included", () => {
    const d = framesDiff(
      frame(),
      frame([
        [0, 0, 254],
        [3, 2, 250],
      ]),
    );
    expect(d).toMatchObject({ differing: 2, total: 12, maxDelta: 5, box: [0, 0, 3, 2] });
    const px = PNG.sync.read(Buffer.from(d.png as Uint8Array)).data;
    expect([...px.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...px.subarray(4, 8)]).toEqual([255, 255, 255, 255]);
  });

  it("says so when the sizes differ", () => {
    expect(framesDiff(frame(), frame([], 5))).toEqual({ sizes: "4x3 and 5x3" });
  });
});

describe("keepDiffering", () => {
  it("keeps the two frames as given and their difference, for the frames that differ only", () => {
    const dir = join(root, "out");
    const [a, b] = [frame(), frame([[1, 1, 0]])];
    const lines = keepDiffering(dir, set({ "stage:rooms": a, end: a }), set({ "stage:rooms": b, end: a }));
    expect(readdirSync(dir).sort()).toEqual(["stage-rooms.a.png", "stage-rooms.b.png", "stage-rooms.diff.png"]);
    expect(new Uint8Array(readFileSync(join(dir, "stage-rooms.a.png")))).toEqual(a);
    expect(new Uint8Array(readFileSync(join(dir, "stage-rooms.b.png")))).toEqual(b);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("stage:rooms (t 0.5): 1 of 12 pixels differ, by at most 255, within [1, 1, 1, 1]");
    expect(lines[0]).not.toContain("hashed");
  });

  it("says when a picture is not the frame that was hashed, and prints no box for equal pictures", () => {
    const [line] = keepDiffering(join(root, "out"), set({ end: frame() }), set({ end: frame() }, { end: "0" }));
    expect(line).toContain("end (t 0.5): the two pictures are equal; b.png is not the frame that was hashed; see");
  });

  it("equal sets leave nothing, not even an earlier run's frames", () => {
    const dir = join(root, "out");
    mkdirSync(dir);
    writeFileSync(join(dir, "old.a.png"), "");
    const same = set({ end: frame() });
    expect(keepDiffering(dir, same, same)).toEqual([]);
    expect(existsSync(dir)).toBe(false);
  });

  it("a frame one side lacks, or of another size, is reported and does not throw", () => {
    const lines = keepDiffering(join(root, "out"), set({ gone: frame(), end: frame() }), set({ end: frame([], 5) }));
    expect(lines[0]).toContain("gone (t 0.5): drawn by one side only");
    expect(lines[1]).toContain("end (t 0.5): the sizes differ: 4x3 and 5x3");
  });
});
