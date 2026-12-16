/** Node-side 3D outputs replace hostile leaf links instead of following them. */
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stageArtifact, writeArtifact } from "../src/artifact.js";

describe("3D artifact replacement", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-output-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("replaces existing and dangling links while normal writes remain readable", () => {
    if (process.platform === "win32") return; // Creating symlinks is privilege-dependent there.
    const victim = join(dir, "victim.txt");
    const direct = join(dir, "plan.glb");
    const dangling = join(dir, "plan.scene3d.json");
    const absent = join(dir, "outside.txt");
    writeFileSync(victim, "sentinel\n");
    symlinkSync(victim, direct);
    symlinkSync(absent, dangling);

    writeArtifact(direct, new Uint8Array([1, 2, 3]));
    writeArtifact(dangling, "scene\n");

    expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
    expect(existsSync(absent)).toBe(false);
    expect(lstatSync(direct).isSymbolicLink()).toBe(false);
    expect(lstatSync(dangling).isSymbolicLink()).toBe(false);
    expect([...readFileSync(direct)]).toEqual([1, 2, 3]);
    expect(readFileSync(dangling, "utf8")).toBe("scene\n");
  });

  it("commits an external producer through the same replacement boundary", () => {
    if (process.platform === "win32") return; // Creating symlinks is privilege-dependent there.
    const victim = join(dir, "victim.txt");
    const video = join(dir, "plan.mp4");
    writeFileSync(victim, "sentinel\n");
    symlinkSync(victim, video);

    const staged = stageArtifact(video);
    writeFileSync(staged.path, "video bytes");
    staged.commit();

    expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
    expect(lstatSync(video).isSymbolicLink()).toBe(false);
    expect(readFileSync(video, "utf8")).toBe("video bytes");
  });
});
