/** Node-side 3D outputs refuse a symbolic link at the output path instead of following it. */
import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stageArtifact, writeArtifact } from "../src/artifact.js";

describe("3D artifact outputs", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-output-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes a new file and rewrites an existing one in place", () => {
    const out = join(dir, "plan.glb");
    writeArtifact(out, new Uint8Array([1, 2, 3]));
    expect([...readFileSync(out)]).toEqual([1, 2, 3]);
    writeArtifact(out, "scene\n");
    expect(readFileSync(out, "utf8")).toBe("scene\n");
  });

  // Creating symlinks is privilege-dependent on Windows.
  it.skipIf(process.platform === "win32")("refuses existing and dangling links, leaving their targets alone", () => {
    const victim = join(dir, "victim.txt");
    const direct = join(dir, "plan.glb");
    const dangling = join(dir, "plan.scene3d.json");
    const absent = join(dir, "outside.txt");
    writeFileSync(victim, "sentinel\n");
    symlinkSync(victim, direct);
    symlinkSync(absent, dangling);

    expect(() => writeArtifact(direct, new Uint8Array([1, 2, 3]))).toThrow(/symbolic link/);
    expect(() => writeArtifact(dangling, "scene\n")).toThrow(/symbolic link/);

    expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
    expect(existsSync(absent)).toBe(false);
    expect(lstatSync(direct).isSymbolicLink()).toBe(true);
    expect(lstatSync(dangling).isSymbolicLink()).toBe(true);
  });

  it.skipIf(process.platform === "win32" || !existsSync("/dev/null"))(
    "still writes to a device such as /dev/null",
    () => {
      expect(() => writeArtifact("/dev/null", "scene\n")).not.toThrow();
    },
  );

  // `/dev/fd/<n>` is a link on Linux; the output argument naming it exactly means the stream.
  it.skipIf(process.platform !== "linux")("writes through an output argument that is exactly /dev/fd/<n>", () => {
    const captured = join(dir, "captured.glb");
    const fd = openSync(captured, "w");
    try {
      writeArtifact(`/dev/fd/${fd}`, "scene\n");
    } finally {
      closeSync(fd);
    }
    expect(readFileSync(captured, "utf8")).toBe("scene\n");
  });

  it("commits an external producer's file over the destination", () => {
    const video = join(dir, "plan.mp4");
    writeFileSync(video, "old");
    const staged = stageArtifact(video);
    writeFileSync(staged.path, "video bytes");
    staged.commit();
    expect(readFileSync(video, "utf8")).toBe("video bytes");
  });

  it.skipIf(process.platform === "win32")("refuses to stage for a destination that is a link", () => {
    const victim = join(dir, "victim.txt");
    const video = join(dir, "plan.mp4");
    writeFileSync(victim, "sentinel\n");
    symlinkSync(victim, video);

    expect(() => stageArtifact(video)).toThrow(/symbolic link/);
    expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
    expect(lstatSync(video).isSymbolicLink()).toBe(true);
  });
});
