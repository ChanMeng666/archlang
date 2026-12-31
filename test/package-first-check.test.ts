/** Follow each packed README to the same editable window check in a clean offline install (AF109). */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { links } from "../site-shared/doors.json";
import { packedList } from "./helpers/npm-pack.js";
import { mkTmp } from "./helpers/tmp.js";

type Pack = { name: string; version: string; filename: string };
type Target = { name: string; heading?: string };

function npm(cwd: string, args: string[], dest: string) {
  return execFileSync("npm", [...args, "--offline", "--ignore-scripts", "--no-update-notifier"], {
    cwd,
    env: { ...process.env, npm_config_pack_destination: dest, npm_config_cache: join(dest, "cache") },
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: 20_000,
  });
}

// Follow the printed name, link and local instructions together. A different scope with the same
// basename must fail even if the label, URL, install command and path all agree with one another.
function fromPreview(text: string): Target {
  const link = /\[`(@[^`\n]+)`\]\(([^)\n]+)\)/.exec(text);
  if (!link || link[2] !== `https://www.npmjs.com/package/${link[1]}`) throw new Error("Broken npm link");
  const name = link[1]!;
  const packages = /npm install ([^`\r\n]+)/.exec(text)?.[1]?.split(" ");
  if (!packages?.includes(name)) throw new Error("Install command omits the core");
  const step = /\*\*([^*\n]+)\*\* in\s+`node_modules\/([^`\n]+)\/examples\/write-an-extension\.md`/.exec(text);
  if (!step || step[2] !== name) throw new Error("Missing local example pointer");
  const prose = text.replaceAll(/\s+/g, " ");
  expect(prose.includes("doesn't check your minimum window width"), "limits of the preview").toBe(true);
  const edit = "change `width 1200` to `width 1400` and rerun `node window.mjs`. Both minimums now pass.";
  expect(prose.includes(edit), "editable source and rerun command").toBe(true);
  return { name, heading: step[1]! };
}

function example(cwd: string, target: Target, core: Pack) {
  if (target.name !== core.name) throw new Error("Wrong core package");
  const installed = (file: string) => {
    const path = join(cwd, "node_modules", target.name, file);
    if (!existsSync(path)) throw new Error(`Core ${file} missing from the install`);
    return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  };
  const readme = installed("README.md");
  expect(readme.includes(`[${target.name}](${links.start})`), "core entry in the package list").toBe(true);
  const file = /\]\((examples\/[^)\s]+\.md)\)/.exec(readme)?.[1];
  expect(file, "the README's link to the offline programs").toBe("examples/write-an-extension.md");
  const page = installed(file!);
  const version = /Find its version in\s+`([^`\n]+)`/.exec(page)?.[1];
  expect(version).toBe(`node_modules/${target.name}/package.json`);
  expect(JSON.parse(readFileSync(join(cwd, version!), "utf8"))).toMatchObject({
    name: core.name,
    version: core.version,
  });

  const heading = /^# [^·\n]*· (Check [^\n]+?) or /m.exec(page)?.[1];
  if (!heading || (target.heading && target.heading !== heading)) throw new Error("Missing check heading");
  const section = page.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0];
  if (!section) throw new Error("Missing check section");
  expect(section).toContain("Save as `window.mjs` and run `node window.mjs`");
  expect(section).toContain("`1000 pass` and `1400 reject`");
  const program = section.split("```js\n")[1]?.split("\n```")[0];
  if (!program?.includes(`from "${target.name}"`)) throw new Error("Missing example importing the core");
  return program;
}

function run(cwd: string, program: string) {
  writeFileSync(join(cwd, "window.mjs"), program);
  return spawnSync(process.execPath, ["window.mjs"], { cwd, encoding: "utf8", timeout: 5000 });
}

describe.skipIf(!existsSync("dist/index.js"))("first check from packed README files", () => {
  let root: string;
  let project: string;
  let core: Pack;
  let web: Pack;
  let previews: Record<"3D" | "web", string>;

  beforeAll(() => {
    root = mkTmp();
    // Pack once. The preview READMEs need no workspace build. Only the core runs.
    const packs = packedList<Pack>(
      npm(".", ["pack", "--json", ".", "./packages/archlang-3d", "./packages/web-component"], root),
    );
    expect(packs).toHaveLength(3);
    core = packs[0]!;
    web = packs[2]!;
    const readme = (pkg: Pack) =>
      execFileSync("tar", ["-xOzf", pkg.filename, "package/README.md"], {
        cwd: root,
        encoding: "utf8",
        timeout: 5000,
      });
    previews = { "3D": readme(packs[1]!), web: readme(web) };
  }, 25_000);

  function install(pkg: Pack) {
    // Without npm init, npm would install in this parent project.
    const parent = mkTmp();
    const manifest = join(parent, "package.json");
    const original = '{"name":"parent","private":true}\n';
    writeFileSync(manifest, original);
    const cwd = join(parent, "example");
    mkdirSync(cwd);
    npm(cwd, ["init", "-y"], root);
    expect(existsSync(join(cwd, "package.json"))).toBe(true);

    // Disable automatic peer installation for the missing-core control. No shell metacharacters
    // or temporary paths go to npm.cmd on Windows.
    copyFileSync(join(root, pkg.filename), join(cwd, "local.tgz"));
    const flags = pkg === web ? ["--legacy-peer-deps"] : [];
    npm(cwd, ["install", "./local.tgz", "--omit=optional", "--no-audit", "--no-fund", ...flags], root);
    expect(readFileSync(manifest, "utf8")).toBe(original);
    expect(existsSync(join(parent, "node_modules"))).toBe(false);
    return cwd;
  }

  // One clean installation for all three routes. Each must find it by its full name, and
  // the missing-peer case below runs in a separate directory.
  beforeAll(() => {
    // Run the printed steps with the packed core in place of the registry name.
    expect(previews.web.replaceAll("\r\n", "\n")).toContain(`\nnpm init -y\nnpm install ${core.name}\n`);
    project = install(core);
  }, 25_000);

  it.each(["3D", "web", "core"] as const)(
    "checks both window width requirements from %s",
    (entry) => {
      const target = entry === "core" ? { name: core.name } : fromPreview(previews[entry]);
      const program = example(project, target, core);
      const original = run(project, program);
      expect(original.status, original.stderr).toBe(0);
      expect(original.stdout).toBe("light 1200 mm\n1000 pass\n1400 reject\n");
    },
    8000,
  );

  it("accepts the same window at the higher minimum after the documented edit", () => {
    const program = example(project, { name: core.name }, core);
    const edited = run(project, program.replace("width 1200", "width 1400"));
    expect(edited.status, edited.stderr).toBe(0);
    expect(edited.stdout).toBe("light 1400 mm\n1000 pass\n1400 pass\n");
  }, 8000);

  it.each(["3D", "web"] as const)("stops at a broken link or a namesake from %s", (entry) => {
    const text = previews[entry];
    const missing = text.replace("**Check a window**", "**Check a wall**");
    expect(() => example(project, fromPreview(missing), core)).toThrow("Missing check heading");
    const broken = text.replace("www.npmjs.com/package/", "www.npmjs.com/missing/");
    expect(() => fromPreview(broken)).toThrow("Broken npm link");
    // Leave the preview package's own name intact even when it starts with the core name.
    const namesake = `@other/${core.name.split("/").at(-1)}`;
    const other = text.replaceAll(/@[\w.-]+\/[\w.-]+/g, (pkg) => (pkg === core.name ? namesake : pkg));
    expect(() => example(project, fromPreview(other), core)).toThrow("Wrong core package");
  });

  it("stops at the missing core README when only the web component is installed", () => {
    const cwd = install(web);
    const text = readFileSync(join(cwd, "node_modules", web.name, "README.md"), "utf8");
    const target = fromPreview(text);
    expect(() => example(cwd, target, core)).toThrow("Core README.md missing from the install");
    const result = run(cwd, example(project, target, core));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ERR_MODULE_NOT_FOUND");
    expect(result.stderr).toContain(target.name);
    expect(result.stdout).toBe("");
  }, 25_000);
});
