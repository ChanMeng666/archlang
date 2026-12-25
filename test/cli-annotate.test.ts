/**
 * `--annotate` (backlog A.7): `CompileOptions.annotate` on the CLI, so `--accessible --annotate`
 * gives the operable drawing that was reachable only from the library. Every case compares the
 * CLI's bytes with `compile()`'s for the same options, so the flag is one path to the option and
 * not a second model of it.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EXIT } from "../src/cli/io.js";
import { compile } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const STUDIO = "examples/studio.arch";
const src = readFileSync(STUDIO, "utf8");
const lib = (opts: Parameters<typeof compile>[1]): string => compile(src, { noCache: true, ...opts }).svg;
const count = (s: string, needle: string): number => s.split(needle).length - 1;

const dirs: string[] = [];
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "arch-annotate-"));
  dirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("compile --annotate", () => {
  it("alone stamps the source anchors and no control", async () => {
    const r = await runArch(["compile", STUDIO, "--annotate", "-o", "-"]);
    expect(r.status).toBe(EXIT.OK);
    expect(r.stdout).toBe(lib({ annotate: true }));
    expect(count(r.stdout, "data-arch-primary")).toBeGreaterThan(0);
    expect(r.stdout).toContain("data-span=");
    expect(r.stdout).not.toContain('role="button"');
    expect(r.stdout).not.toContain("<title");
  });

  it("with --accessible makes each element a named control", async () => {
    const r = await runArch(["compile", STUDIO, "--accessible", "--annotate", "-o", "-"]);
    expect(r.status).toBe(EXIT.OK);
    expect(r.stdout).toBe(lib({ annotate: true, accessible: true }));
    expect(count(r.stdout, 'role="button"')).toBe(count(r.stdout, "data-arch-primary"));
    expect(count(r.stdout, 'role="button"')).toBeGreaterThan(0);
    expect(r.stdout).toContain('aria-label="Room ');
  });

  it("--accessible alone still stops at the title and description", async () => {
    const r = await runArch(["compile", STUDIO, "--accessible", "-o", "-"]);
    expect(r.stdout).toBe(lib({ accessible: true }));
    expect(r.stdout).toContain('<title id="arch-title">');
    expect(r.stdout).not.toContain('role="button"');
    expect(r.stdout).not.toContain("data-arch-id");
  });

  it("--acc-id-prefix names the title and description ids, with or without --annotate", async () => {
    const r = await runArch(["compile", STUDIO, "--accessible", "--acc-id-prefix", "plan-7", "--annotate", "-o", "-"]);
    expect(r.stdout).toBe(lib({ annotate: true, accessible: { idPrefix: "plan-7" } }));
    expect(r.stdout).toContain('aria-labelledby="plan-7-title plan-7-desc"');
    const bare = await runArch(["compile", STUDIO, "--acc-id-prefix", "plan-7", "-o", "-"]);
    expect(bare.stdout).toBe(lib({}));
  });

  it("without the flag the drawing does not move", async () => {
    const r = await runArch(["compile", STUDIO, "-o", "-"]);
    expect(r.stdout).toBe(lib({}));
    expect(r.stdout).not.toContain("data-");
  });

  // The text renderer already compiles with `annotate`; the flag must not be a second path to it.
  it("is a no-op for -f txt", async () => {
    const plain = await runArch(["compile", STUDIO, "-f", "txt", "-o", "-"]);
    const flagged = await runArch(["compile", STUDIO, "-f", "txt", "--annotate", "-o", "-"]);
    expect(flagged.status).toBe(EXIT.OK);
    expect(flagged.stdout).toBe(plain.stdout);
    expect(plain.stdout.length).toBeGreaterThan(100);
  });

  it("is refused with -f json, which is no drawing", async () => {
    const r = await runArch(["compile", STUDIO, "-f", "json", "--annotate", "-o", "-"]);
    expect(r.status).toBe(EXIT.USAGE);
    expect(r.stderr).toContain("--annotate cannot be combined with -f json");
    expect(r.stdout).toBe("");
  });

  it("is refused where nothing would carry the attributes: pdf, png, dxf", async () => {
    for (const format of ["pdf", "png", "dxf"]) {
      const r = await runArch(["compile", STUDIO, "-f", format, "--annotate", "-o", "-"]);
      expect(r.status, format).toBe(EXIT.USAGE);
      expect(r.stderr, format).toContain(`--annotate cannot be combined with -f ${format}`);
      expect(r.stdout, format).toBe("");
    }
    // The format read from the output's extension is refused the same way, and no file is written.
    const out = join(tmp(), "studio.pdf");
    const byName = await runArch(["compile", STUDIO, "--annotate", "-o", out]);
    expect(byName.status).toBe(EXIT.USAGE);
    expect(existsSync(out)).toBe(false);
  });

  it("is refused with --view, whose projection draws no element to stamp", async () => {
    const r = await runArch(["compile", STUDIO, "--view", "iso", "--annotate", "-o", "-"]);
    expect(r.status).toBe(EXIT.USAGE);
    expect(r.stderr).toContain("--view cannot be combined with --annotate");
    expect(r.stdout).toBe("");
  });

  it("watch refuses the same combinations before it starts, and does not stay resident", async () => {
    // `runArch` returns only when the command does: a watcher left running would never come back.
    const out = join(tmp(), "studio.pdf");
    const r = await runArch(["watch", STUDIO, "-f", "pdf", "--annotate", "-o", out]);
    expect(r.status).toBe(EXIT.USAGE);
    expect(r.stderr).toContain("--annotate cannot be combined with -f pdf");
    expect(existsSync(out)).toBe(false);
  });
});

describe("batch --annotate", () => {
  it("writes the same operable drawing compile does", async () => {
    const dir = tmp();
    const r = await runArch(["batch", STUDIO, "--accessible", "--acc-id-prefix", "b", "--annotate", "--out", dir]);
    expect(r.status).toBe(EXIT.OK);
    expect(readFileSync(join(dir, "studio.svg"), "utf8")).toBe(lib({ annotate: true, accessible: { idPrefix: "b" } }));
    const plainDir = tmp();
    await runArch(["batch", STUDIO, "--out", plainDir]);
    expect(readFileSync(join(plainDir, "studio.svg"), "utf8")).toBe(lib({}));
  });
});

describe("md --annotate", () => {
  it("renders each block as an operable drawing", async () => {
    const dir = tmp();
    const md = join(dir, "in.md");
    const block = 'plan "A" { units mm room at (0,0) size 4000x3000 label "R" }';
    writeFileSync(md, `# T\n\n\`\`\`arch\n${block}\n\`\`\`\n`);
    const svgOf = (): string => {
      const f = readdirSync(dir).filter((n) => n.endsWith(".svg"));
      expect(f).toHaveLength(1);
      return readFileSync(join(dir, f[0]!), "utf8");
    };
    const want = (opts: Parameters<typeof compile>[1]): string => compile(block, { noCache: true, ...opts }).svg;
    const r = await runArch([
      "md",
      md,
      "--accessible",
      "--acc-id-prefix",
      "m",
      "--annotate",
      "--out",
      join(dir, "out.md"),
    ]);
    expect(r.status).toBe(EXIT.OK);
    const svg = svgOf();
    expect(svg).toBe(want({ annotate: true, accessible: { idPrefix: "m" } }));
    expect(svg).toContain('role="button" tabindex="-1" aria-label="Room R"');
  });
});
