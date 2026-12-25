/**
 * What a failed key-frame comparison leaves behind (card TR49): two hashes say that two frames differ,
 * never where. It only writes files; the hash assertion beside each call decides the test.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { sha256 } from "../../../test/helpers/digest.js";

/** One render's key frames: their hashes, and the PNG taken of each right after it was hashed. */
export interface FrameSet {
  keyFrames: ReadonlyArray<{ label: string; t: number; sha256: string }>;
  pngs: ReadonlyMap<string, Uint8Array>;
}

/**
 * The difference of two PNGs of one size, exact (no tolerance): red where any channel differs, elsewhere the
 * first frame, faded. `box` is `[left, top, right, bottom]` of the differing pixels, in pixels, inclusive.
 */
export function framesDiff(a: Uint8Array, b: Uint8Array) {
  const pa = PNG.sync.read(Buffer.from(a));
  const pb = PNG.sync.read(Buffer.from(b));
  const { width, height } = pa;
  if (pb.width !== width || pb.height !== height)
    return { sizes: `${width}x${height} and ${pb.width}x${pb.height}` as const };
  const out = new PNG({ width, height });
  let differing = 0;
  let maxDelta = 0;
  const box: [number, number, number, number] = [width, height, -1, -1];
  for (let i = 0; i < pa.data.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs((pa.data[i + k] ?? 0) - (pb.data[i + k] ?? 0)));
    if (d > 0) {
      const x = (i / 4) % width;
      const y = Math.floor(i / 4 / width);
      differing++;
      maxDelta = Math.max(maxDelta, d);
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    for (let k = 0; k < 3; k++)
      out.data[i + k] = d > 0 ? (k === 0 ? 255 : 0) : 255 - Math.round((255 - (pa.data[i + k] ?? 0)) / 4);
    out.data[i + 3] = 255;
  }
  return { differing, total: width * height, maxDelta, box, png: new Uint8Array(PNG.sync.write(out)) };
}

/** SHA-256 of a PNG's RGBA pixels: the key frame's own hash, when the PNG shows the frame that was hashed. */
export const frameSha = (png: Uint8Array): string => sha256(PNG.sync.read(Buffer.from(png)).data);

/**
 * Write every key frame whose hash differs between `a` and `b` into `dir`, as `<label>.a.png`,
 * `<label>.b.png` and `<label>.diff.png`, and return one line about each. `dir` is emptied first, so it
 * never shows an earlier run's frames. Equal sets write nothing.
 */
export function keepDiffering(dir: string, a: FrameSet, b: FrameSet): string[] {
  rmSync(dir, { recursive: true, force: true });
  const lines: string[] = [];
  for (const ka of a.keyFrames) {
    const kb = b.keyFrames.find((k) => k.label === ka.label);
    if (kb?.sha256 === ka.sha256) continue;
    const pngA = a.pngs.get(ka.label);
    const pngB = b.pngs.get(ka.label);
    // Labels look like `stage:rooms`, and a colon is no file name on Windows.
    const file = join(dir, ka.label.replaceAll(/[^\w.-]/g, "-"));
    mkdirSync(dir, { recursive: true });
    if (pngA) writeFileSync(`${file}.a.png`, pngA);
    if (pngB) writeFileSync(`${file}.b.png`, pngB);
    let what = "drawn by one side only";
    if (pngA && pngB) {
      const d = framesDiff(pngA, pngB);
      if (d.png) {
        writeFileSync(`${file}.diff.png`, d.png);
        what =
          d.differing === 0
            ? "the two pictures are equal"
            : `${d.differing} of ${d.total} pixels differ, by at most ${d.maxDelta}, within [${d.box.join(", ")}]`;
      } else what = `the sizes differ: ${d.sizes}`;
    }
    // The picture is taken just after the hash, so a frame that changed in between is not the one hashed.
    if (pngA && frameSha(pngA) !== ka.sha256) what += "; a.png is not the frame that was hashed";
    if (pngB && kb && frameSha(pngB) !== kb.sha256) what += "; b.png is not the frame that was hashed";
    lines.push(`key frame ${ka.label} (t ${ka.t}): ${what}; see ${file}.*.png`);
  }
  return lines;
}
