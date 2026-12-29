import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import MarkdownIt from "markdown-it";
import { JSDOM } from "jsdom";
import { compile } from "../dist/index.js";
import { cases, log } from "./cases.mjs";

// Run only the local shell from each recipe in a disposable workspace.
// No runner, artifact upload, git operation or npm subprocess is needed.
const read = (file) => readFileSync(file, "utf8");
function step(file) {
  const body = read(file)
    .split("      run: |\n")[1]
    .split(/\n {4}- /)[0];
  return body.replace(/^ {8}/gm, "");
}
const { A, H, L, C } = cases;
const root = mkdtempSync(resolve("report", ".local-"));
const file = (name) => join(root, name);
function run(script, inputs) {
  const result = spawnSync("bash", ["-c", script], {
    cwd: root,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      LC_ALL: "C.UTF-8",
      GITHUB_WORKSPACE: root,
      GITHUB_OUTPUT: file("outputs"),
      GITHUB_STEP_SUMMARY: file("summary"),
      ...inputs,
    },
  });
  if (result.stderr) console.error(result.stderr);
  return result;
}
try {
  symlinkSync(resolve("src"), file("src"), "dir");
  const recipe = "actions/compile";
  const build = (patterns) =>
    run(step(recipe + "/action.yml"), {
      ARCH_ACTION_PATH: resolve(recipe),
      ARCH_USE_LOCAL: "true",
      ARCH_FILES: patterns,
    });
  for (const [name, src] of Object.entries({ "a b": A, "c#d": H, floor: L, "floor.L1": A })) {
    writeFileSync(file(name + ".arch"), src);
  }
  const result = build("*.arch");
  log("compile", { exit: result.status, line: result.stdout.trim().split("\n").at(-1) });
  assert.equal(result.status, 0);
  const paths = read(file("outputs"))
    .match(/svgs<<([^\n]+)\n([\s\S]*?)\n\1/)[2]
    .split("\n");
  const out = read(file("floor.L1.svg"));
  log("collision", {
    paths,
    disk: readdirSync(root).filter((f) => f.endsWith(".svg")),
    sameAsA: out === compile(A).svg,
    low: out.includes(">Low<"),
  });
  const md = new MarkdownIt();
  for (const block of read(file("summary")).matchAll(/```markdown\n([\s\S]+?)\n```/g)) {
    for (const line of block[1].split("\n")) {
      const doc = new JSDOM(md.render(line)).window.document;
      const image = doc.querySelector("img");
      const src = image?.getAttribute("src") ?? null;
      log("README", {
        snippet: line.split("](").slice(0, 2).join("](") + "]",
        src,
        path: src && new URL(src, "http://localhost/").pathname,
        level: doc.querySelector("a")?.hash.match(/level=([^&]+)/)?.[1] ?? null,
      });
    }
  }
  writeFileSync(file("bad.arch"), C);
  const bad = build("bad.arch");
  log("bad", { exit: bad.status, annotation: bad.stdout.split("\n").find((l) => l.startsWith("::error ")) });
  assert.equal(bad.status, 2);
  writeFileSync(file("a b.md"), "```arch\n" + A + "\n```\n");
  writeFileSync(file("c.md"), "```arch\n" + C.replaceAll("\r", "\n") + "\n```\n");
  const mdStep = step(".github/actions/arch-render/action.yml");
  const render = (pattern) =>
    run(mdStep, {
      INPUT_USE_LOCAL: "true",
      INPUT_COMMIT: "false",
      INPUT_FORMAT: "svg",
      INPUT_FILES: pattern,
      INPUT_IN_PLACE: "false",
      INPUT_ERROR_SVG: "true",
      INPUT_OUT_DIR: "",
    });
  for (const pattern of ["a*.md", "c.md"]) {
    const r = render(pattern);
    log(pattern, { exit: r.status, log: r.stdout.trim().split("\n") });
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
