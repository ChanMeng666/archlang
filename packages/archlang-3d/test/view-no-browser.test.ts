/**
 * `view --replay` with no browser on the machine. The HTML needs none and only `--video` does, which
 * is what the README says; `scripts/prove-pack.ts` proves it on the real tarball at publish. The
 * launch failure is simulated because these tests run on CI's Node 18 leg, where importing
 * playwright-core exits the process.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli/run.js";
import { readGlbNodes } from "../src/glb/write.js";
import { adaptPlan } from "../src/index.js";
import { PLAYWRIGHT_MISSING } from "../src/replay/chromium.js";
import { renderReplay } from "../src/replay/video.js";

vi.mock("../src/replay/video.js", async (actual) => {
  const real = await actual<typeof import("../src/replay/video.js")>();
  return { ...real, renderReplay: vi.fn() };
});

const PLAN = fileURLToPath(new URL("../../../examples/laneway-house.arch", import.meta.url));

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const e = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  try {
    return { code: await main(argv), out, err };
  } finally {
    o.mockRestore();
    e.mockRestore();
  }
}

describe("archlang3d view with no browser", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-no-browser-"));
    vi.mocked(renderReplay).mockRejectedValue(new Error("browserType.launch: Executable doesn't exist"));
  });
  afterEach(() => {
    vi.mocked(renderReplay).mockReset();
    rmSync(dir, { recursive: true, force: true });
  });

  it("writes the HTML, exits 0 and says the key frames were not measured", async () => {
    const html = join(dir, "plan.html");
    const r = await cli(["view", PLAN, "--replay", "-o", html, "--json"]);
    expect(r.code).toBe(0);
    expect(readFileSync(html, "utf8")).toContain("three.js");
    expect(r.err).toContain("key frames were not measured");
    const report = JSON.parse(r.out);
    expect(report).toMatchObject({ ok: true, html, rendered: false });
    expect(report.keyFrames).toBeUndefined();
  });

  const floor = `wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=r at (0,0) size 4000x3000 label ""`;
  const roof = "roof polygon (0,0) (4000,0) (4000,3000) (0,3000)";
  it.each([
    { where: "middle", bodies: [floor, roof, floor], n: 2, level: 1, skipped: "level 0" },
    { where: "top", bodies: [floor, floor, roof], n: 2, level: 0, skipped: "level 1" },
    { where: "bottom", bodies: [roof, floor, floor], n: 1, level: 0, skipped: "level -1" },
    { where: "two in a row", bodies: [floor, roof, roof, floor], n: 2, level: 2, skipped: "level 0, level 1" },
    { where: "none", bodies: [floor, floor], n: 2, level: 0, skipped: "" },
  ])("build and view select the same nodes with hidden roofs at $where", async ({ bodies, n, level, skipped }) => {
    const plan = join(dir, "storeys.arch");
    const levels = bodies.map((body, i) => `level ${i - 1} height 3000 { ${body} }`);
    writeFileSync(plan, `plan "Storeys" { units mm\n${levels.join("\n")}\n}`);
    const glb = join(dir, "part.glb");
    const html = join(dir, "part.html");
    const flags = ["--storey", String(n), "--json"];
    const build = await cli(["build", plan, "-o", glb, ...flags]);
    const view = await cli(["view", plan, "--replay", "--roof", "-o", html, ...flags]);
    expect(build.code, build.err).toBe(0);
    expect(view.code, view.err).toBe(0);
    expect(JSON.parse(build.out).scene.levels).toMatchObject([{ level }]);
    expect(JSON.parse(view.out)).toMatchObject({ storeys: 2, view: `storey:${n}` });
    const exported = await readGlbNodes(readFileSync(glb));
    expect(exported.levels).toEqual([`level:L${level}`]);
    const keys = exported.nodes.map((node) => node.key).sort();
    expect(keys).toContain(`L${level}/wall:w`);
    const rendered = vi.mocked(renderReplay).mock.calls[0]?.[0].events;
    expect(rendered?.map((event) => event.key).sort()).toEqual(keys);

    const note = `skipped ${skipped} (hidden roof nodes only)`;
    for (const result of [build, view]) {
      if (skipped) expect(result.err).toContain(note);
      else expect(result.err).not.toContain("skipped");
    }
    for (const [cmd, ...rest] of [["build"], ["view", "--replay"]] as const) {
      const out = join(dir, `past-${cmd}`);
      const past = await cli([cmd, plan, ...rest, "-o", out, "--storey", "3"]);
      expect(past.code).toBe(3);
      expect(past.err).toContain("--storey 3: the plan has 2 storeys");
      if (skipped) expect(past.err).toContain(note);
      else expect(past.err).not.toContain("skipped");
      expect(existsSync(out)).toBe(false);
    }
  });

  it("names up to twenty skipped levels, counting a roof with several parts once", async () => {
    const plan = join(dir, "many.arch");
    const out = join(dir, "past.glb");
    const roofs = Array.from({ length: 21 }, (_, i) => `level ${i + 1} height 3000 { ${roof} ridge x pitch 30 }`);
    writeFileSync(plan, `plan "Roofs" { units mm\nlevel 0 height 3000 { ${floor} }\n${roofs.join("\n")}\n}`);
    const result = await cli(["build", plan, "--storey", "2", "-o", out]);
    expect(result.code, result.err).toBe(3);
    expect(result.err).toContain("skipped level 1, level 2, level 3,");
    expect(result.err).toContain("level 20, and 1 more (hidden roof nodes only)");
    expect(result.err).not.toContain("level 21");
    expect(existsSync(out)).toBe(false);
  });

  it("still fails `--video`, which does need the browser", async () => {
    const mp4 = join(dir, "plan.mp4");
    const r = await cli(["view", PLAN, "--replay", "-o", join(dir, "plan.html"), "--video", mp4]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("rendering failed");
    expect(existsSync(mp4)).toBe(false);
  });

  // Card CG19: playwright-core is an optional peer, so a consumer may not have it at all. That is
  // no browser too: the HTML is written, exit 0, and the message says how to install it.
  it("treats a missing playwright-core as no browser, and says how to install it", async () => {
    vi.mocked(renderReplay).mockRejectedValue(new Error(PLAYWRIGHT_MISSING));
    const html = join(dir, "plan.html");
    const r = await cli(["view", PLAN, "--replay", "-o", html, "--json"]);
    expect(r.code).toBe(0);
    expect(existsSync(html)).toBe(true);
    expect(r.err).toContain(`key frames were not measured: ${PLAYWRIGHT_MISSING}`);
    expect(JSON.parse(r.out)).toMatchObject({ ok: true, html, rendered: false });
    const v = await cli(["view", PLAN, "--replay", "-o", html, "--video", join(dir, "plan.mp4")]);
    expect(v.code).toBe(1);
    expect(v.err).toContain(PLAYWRIGHT_MISSING);
  });

  it("does not excuse a replay that breaks with a browser present", async () => {
    vi.mocked(renderReplay).mockRejectedValue(new Error("page.evaluate: the replay threw"));
    const r = await cli(["view", PLAN, "--replay", "-o", join(dir, "plan.html")]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("rendering failed");
  });

  // Card RM8.10: the package's own warnings are written in the file `view --replay` writes. "a T of
  // two heights" is the fixture of test/wall-lines.test.ts; the second plan puts it on storey 1 only.
  const T_OF_TWO_HEIGHTS = `plan "TH" {\n  units mm\n  height 3000\n  wall id=s partition thickness 150 height 2000 { (3000,0) (3000,3000) }\n  wall id=t partition thickness 150 { (0,3000) (6000,3000) }\n}\n`;
  const JOINT_ON_STOREY_1 = `plan "TS" {
  units mm
  height 3000
  level 1 "Ground" {
    wall id=s partition thickness 150 height 2000 { (3000,0) (3000,3000) }
    wall id=t partition thickness 150 { (0,3000) (6000,3000) }
  }
  level 2 "First" {
    wall id=u partition thickness 150 { (3000,0) (3000,3000) }
    wall id=v partition thickness 150 { (0,3000) (6000,3000) }
  }
}
`;
  const jointMessage = (src: string): string => {
    const r = adaptPlan(src);
    if (!r.ok) throw new Error(r.refusal.code);
    const w = r.warnings.filter((x) => x.code === "W3D_MIXED_HEIGHT_JOINT");
    expect(w).toHaveLength(1);
    return (w[0] as { message: string }).message;
  };
  const replayOf = async (src: string, ...flags: string[]): Promise<string> => {
    const plan = join(dir, "plan.arch");
    const html = join(dir, `plan-${flags.join("")}.html`);
    writeFileSync(plan, src);
    const r = await cli(["view", plan, "--replay", "-o", html, ...flags]);
    expect(r.code, r.err).toBe(0);
    return readFileSync(html, "utf8");
  };

  it("writes a mixed-height joint's code and the warning's own message into the HTML", async () => {
    const html = await replayOf(T_OF_TWO_HEIGHTS);
    expect(html).toContain(`<p><code>W3D_MIXED_HEIGHT_JOINT</code> ${jointMessage(T_OF_TWO_HEIGHTS)}</p>`);
  }, 60_000);

  it("a plan of several storeys: the combined view names the storey, a storey's view shows only its own", async () => {
    const message = jointMessage(JOINT_ON_STOREY_1);
    const code = "<code>W3D_MIXED_HEIGHT_JOINT</code>";
    expect(await replayOf(JOINT_ON_STOREY_1), "the combined view").toContain(`<p>L1 · ${code} ${message}</p>`);
    expect(await replayOf(JOINT_ON_STOREY_1, "--storey", "1"), "storey 1").toContain(`<p>${code} ${message}</p>`);
    const upper = await replayOf(JOINT_ON_STOREY_1, "--storey", "2");
    expect(upper, "storey 2 has no joint").not.toContain("W3D_MIXED_HEIGHT_JOINT");
    expect(upper).not.toContain("archlang-notices");
  }, 120_000);
});
