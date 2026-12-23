/**
 * The docs site's install page (`docs-site/install.md`) says what the packages do, and is found.
 *
 * The page is hand-written, for a reader who writes plans in an editor without AI, so its commands
 * and names could fall behind. Each is held to its source: the Node version to `package.json`'s
 * `engines`, the package and its two commands to its `name` and `bin`, the optional packages to the
 * manifest's formats, the extension to its own manifest, and every `archlang` command in a code block
 * is run here on the page's own plan. The menu, the sidebar, `/start`, `/guide` and `/cli` all link to it,
 * and the outlines of /reference and /cli list individual elements and commands.
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";
import { buildManifest } from "../src/manifest.js";
import { runArch } from "./helpers/cli.js";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const page = read("docs-site/install.md");
const pkg = JSON.parse(read("package.json")) as {
  name: string;
  bin: Record<string, string>;
  engines: { node: string };
  optionalDependencies: Record<string, string>;
};
const manifest = buildManifest("0.0.0");

/** The bodies of the page's fenced blocks whose info string is `info`. */
function fences(info: string): string[] {
  const out: string[] = [];
  let body: string[] | null = null;
  for (const line of page.split("\n")) {
    if (body) {
      if (line === "```") {
        out.push(body.join("\n"));
        body = null;
      } else body.push(line);
    } else if (line === `\`\`\`${info}`) body = [];
  }
  return out;
}

/** Every command line in the page's bash blocks, exactly as a reader pastes it. */
const commands = fences("bash").flatMap((b) => b.split("\n").filter(Boolean));
const plan = `${fences("arch static")[0]}\n`;

describe("the install page", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "archlang-install-"));
    writeFileSync(join(dir, "plan.arch"), plan);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("names the Node version, the package, its two commands and the extension as their manifests do", () => {
    const major = /^>=(\d+)$/.exec(pkg.engines.node)?.[1];
    expect(major).toBeDefined();
    expect(page).toContain(`version ${major} or later`);
    expect(commands).toContain(`npm i -g ${pkg.name}`);
    expect(page).toContain(`npx -y ${pkg.name}`);
    expect(Object.keys(pkg.bin).sort()).toEqual(["arch", "archlang"]);
    const ext = JSON.parse(read("editors/vscode/package.json")) as { name: string; publisher: string };
    expect(commands).toContain(`code --install-extension ${ext.publisher}.${ext.name}`);
  });

  it("can be pasted block by block: no comment, and never update and remove together", () => {
    // zsh and Windows cmd pass a trailing `# …` to the command.
    for (const c of commands) expect(c).not.toContain("#");
    for (const [cmd, name] of [
      ["i", `${pkg.name}@latest`],
      ["rm", pkg.name],
    ])
      expect(fences("bash")).toContain(`npm ${cmd} -g ${name}`);
  });

  it("gives Windows and macOS readers the commands they need before pasting", () => {
    expect(page).toContain("`cd /d`");
    expect(page).toContain("Shell Command: Install 'code' command in PATH");
  });

  it("shows a complete npx invocation and distinguishes the global export dependencies", () => {
    expect(page).toContain(`\`npx -y ${pkg.name} compile plan.arch\``);
    expect(page.split("## Other file formats")[1]?.split("\n## ")[0]).toContain("global install");
  });

  it("names the optional package of each format that needs one, and says the others need none", () => {
    const optional = manifest.formats.flatMap((f) => (f.zeroDep ? [] : [f.optionalDep!]));
    expect(optional.length).toBeGreaterThan(0);
    const local = commands.find((c) => c.startsWith(`npm install ${pkg.name} `));
    for (const dep of optional) {
      expect(page).toContain(`\`${dep}\``);
      expect(local?.split(" "), dep).toContain(dep);
      expect(
        commands.find((c) => c.startsWith("npm i -g ") && c.split(" ").includes(dep)),
        dep,
      ).toBeDefined();
      expect(pkg.optionalDependencies, "npm installs it with the package, as the page says").toHaveProperty([dep]);
    }
    for (const id of ["svg", "dxf"]) expect(manifest.formats.find((f) => f.id === id)?.zeroDep, id).toBe(true);
  });

  it("shows a plan with no error and no warning, and the edit it suggests compiles too", () => {
    expect(fences("arch static")).toHaveLength(1);
    const [was, now] = ["5000x4000", "6000x4000"];
    expect(page).toContain(`Change \`${was}\` to \`${now}\``);
    expect(plan.split(was)).toHaveLength(2);
    for (const source of [plan, plan.replace(was, now)]) {
      expect(compile(source, { noCache: true }).diagnostics).toEqual([]);
      expect(lint(source)).toEqual([]);
    }
  });

  it("runs every archlang command it shows, on its own plan", { timeout: 30_000 }, async () => {
    const ran = commands.filter((c) => c.startsWith("archlang ")).map((c) => c.split(/\s+/).slice(1));
    expect(ran.length).toBeGreaterThan(4);
    for (const args of ran) {
      if (args[0] === "watch") {
        // Resident: test/cli-commands.test.ts drives the process. Here, that it exists and what it reads.
        expect(manifest.commands.find((c) => c.name === "watch")?.input).toBe("<file.arch>");
        continue;
      }
      const r = await runArch(args, { cwd: dir });
      expect(r.status, `archlang ${args.join(" ")}\n${r.stderr}`).toBe(0);
      if (args[0] !== "compile") continue;
      const o = args.indexOf("-o");
      expect(statSync(join(dir, o < 0 ? "plan.svg" : args[o + 1]!)).size, args.join(" ")).toBeGreaterThan(0);
    }
  });

  it("is linked from /start, /guide, /cli, the Docs menu and the sidebar", () => {
    for (const p of ["docs-site/start.md", "docs-site/guide.md"]) expect(read(p), p).toContain("](/install)");
    expect(read("docs/cli-reference.md")).toContain("](https://archlang.uk/install)");
    const config = read("docs-site/.vitepress/config.ts");
    expect(config.split('link: "/install"')).toHaveLength(3);
  });
});

describe("the outline of /reference", () => {
  it("goes down to the third heading level, where each element has its own heading", () => {
    const config = read("docs-site/.vitepress/config.ts");
    expect(/const DEEP_OUTLINE[^=]*= new Set\(\[([^\]]*)\]\)/.exec(config)?.[1]).toContain('"/reference"');
    expect(config).toContain("outline: [2, 3]");
    const headings = read("docs/language-reference.md")
      .split("\n")
      .filter((l) => /^#{2,3} /.test(l));
    const elements = headings.indexOf("## Elements");
    expect(elements).toBeGreaterThan(-1);
    for (const h of ["### Wall", "### Room", "### Door"]) expect(headings.indexOf(h), h).toBeGreaterThan(elements);
  });
});

describe("the outline of /cli", () => {
  it("includes the command headings below Commands", () => {
    const config = read("docs-site/.vitepress/config.ts");
    expect(/const DEEP_OUTLINE[^=]*= new Set\(\[([^\]]*)\]\)/.exec(config)?.[1]).toContain('"/cli"');
    const section = read("docs/cli-reference.md").split("\n## Commands\n")[1]?.split("\n## ")[0];
    for (const cmd of ["compile", "watch", "describe"]) expect(section).toContain(`### \`archlang ${cmd}\``);
  });
});
