/** scripts/train-handover.mjs and .github/workflows/train.yml: where a train member's code runs, what it can reach, and where the token is. */
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as handover from "../scripts/train-handover.mjs";
import { mkTmp } from "./helpers/tmp.js";

const { BOX_SCRIPT, boxArgs, cloneForBox, IMAGE, parseBoxReport, stampOf } = handover;
const ROOT = resolve(__dirname, "..");

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
function repo() {
  const root = mkTmp("archlang-train-handover-");
  roots.push(root);
  const dir = join(root, "primary");
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "t");
  git(dir, "config", "user.email", "t@example.invalid");
  git(dir, "config", "commit.gpgsign", "false");
  git(dir, "config", "core.autocrlf", "false");
  for (const f of ["a.txt", "gone.txt"]) writeFileSync(join(dir, f), `${f}\n`);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return { root, dir, git, base: git(dir, "rev-parse", "HEAD") };
}

describe("the container the members' code runs in", { timeout: 60_000 }, () => {
  it("gets its own clone, main's scripts read-only, and nothing else: no network, variable, socket, root or capability", () => {
    const args = boxArgs({ box: "/t/box", main: "/w", user: "1001:1001" }) as string[];
    expect(args.map((a) => a.replaceAll("\\", "/"))).toEqual([
      "run",
      "--rm",
      "--network=none",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--pids-limit=2048",
      "--user=1001:1001",
      "--env=HOME=/tmp/home",
      "--volume=/t/box:/box",
      "--volume=/w/scripts:/main/scripts:ro",
      "--volume=/w/.claude/hooks:/main/.claude/hooks:ro",
      IMAGE,
      "bash",
      "-c",
      BOX_SCRIPT,
    ]);
    expect(IMAGE).toMatch(/^docker\.io\/library\/node:22-trixie@sha256:[0-9a-f]{64}$/);
    // The report is main's code; the train's own is `gen:all` and the guards that code starts.
    expect(BOX_SCRIPT.match(/\bnpm\b.*$/gm)).toEqual(["npm run gen:all"]);
    expect(BOX_SCRIPT.match(/\bnode\b.*$/gm)).toEqual(["node /main/scripts/train-handover.mjs report >&3"]);
  });

  it("its clone shares no file with the checkout, and stands at the base", () => {
    const r = repo();
    const box = join(r.root, "box");
    mkdirSync(box);
    const tree = cloneForBox({ primary: r.dir, box, base: r.base }) as string;
    expect(r.git(tree, "rev-parse", "HEAD", "refs/remotes/origin/main").split("\n")).toEqual([r.base, r.base]);
    const objects = join(tree, ".git", "objects");
    const files = readdirSync(objects, { recursive: true, encoding: "utf8" }).filter((f) =>
      statSync(join(objects, f)).isFile(),
    );
    expect(files.length).toBeGreaterThan(0);
    // A hard link would be the checkout's own object, for the container to overwrite.
    for (const f of files) expect(statSync(join(objects, f)).nlink, f).toBe(1);
    expect(files.filter((f) => f.includes("alternates"))).toEqual([]);
  });

  it("reports what gen:all changed, made and deleted, and the guards' verdict", () => {
    const r = repo();
    writeFileSync(join(r.dir, "a.txt"), "changed\n");
    writeFileSync(join(r.dir, "new.txt"), "new\n");
    rmSync(join(r.dir, "gone.txt"));
    const script = join(ROOT, "scripts", "train-handover.mjs");
    const text = execFileSync(process.execPath, [script, "report"], { cwd: r.dir, encoding: "utf8" });
    const b64 = (t: string) => Buffer.from(t).toString("base64");
    const files = { "a.txt": b64("changed\n"), "gone.txt": null, "new.txt": b64("new\n") };
    expect(JSON.parse(text)).toEqual({
      files,
      guards: { ran: 0, failures: [], unloaded: [], why: "this tree has none" },
    });
    expect(parseBoxReport(text, new Set(["a.txt", "gone.txt"]))).toMatchObject({
      files: { "a.txt": files["a.txt"], "gone.txt": null },
      stray: ["new.txt"],
    });
  });

  it("its report is cut and checked before anything reads it", () => {
    const g = { ran: 1, failures: [], unloaded: [] };
    const read = (v: unknown) => parseBoxReport(JSON.stringify(v), new Set(["a"]));
    const long = "x".repeat(300_000);
    const cut = read({ files: {}, guards: { ...g, failures: [{ file: "a", test: long, message: long, diff: long }] } });
    expect(cut.guards.failures.map((f: Record<string, string>) => Object.values(f).map((v) => v.length))).toEqual([
      [1, 500, 20_000, 200_000],
    ]);
    for (const v of [
      null,
      {},
      { files: null, guards: g },
      { files: [], guards: g },
      { files: {} },
      { files: {}, guards: { ...g, ran: "1" } },
      { files: {}, guards: { ...g, failures: {} } },
      { files: {}, guards: { ...g, failures: [{ file: 1 }] } },
      { files: {}, guards: { ...g, failures: [{ file: "/etc/passwd" }] } },
      { files: {}, guards: { ...g, unloaded: [{ file: "../x" }] } },
    ])
      expect(() => read(v), JSON.stringify(v)).toThrow(/report is malformed/);
  });
});

it("a train's name is its commits' date, and nothing else is one", () => {
  expect(stampOf("train/20261225-041542")).toBe(`@${Date.UTC(2026, 11, 25, 4, 15, 42) / 1000} +0000`);
  for (const b of [null, "main", "train/x", "train/20261325-041542", "train/20260230-000000", "train/20261225-246000"])
    expect(stampOf(b), String(b)).toBeNull();
});

describe("train.yml", () => {
  const yml = readFileSync(join(ROOT, ".github", "workflows", "train.yml"), "utf8").replace(/\r\n/g, "\n");
  const body = yml
    .slice(yml.indexOf("\njobs:\n") + 7)
    .replace(/^\s*#.*\n/gm, "")
    .replace(/ # .*$/gm, "");
  const jobs: Record<string, string> = Object.fromEntries(
    body.split(/\n(?= {2}[a-z]+:\n)/).map((block) => [block.trim().split(":")[0], block]),
  );
  const build = jobs.build as string;
  const push = jobs.train as string;
  const stepsOf = (job: string) =>
    job
      .slice(job.indexOf("\n    steps:\n"))
      .split(/\n(?= {6}- )/)
      .slice(1);
  const permissions = (job: string) =>
    /\n {4}permissions:\n((?: {6}.+\n)+)/
      .exec(job)?.[1]
      ?.trim()
      .split(/\s*\n\s*/);

  it("starts only by hand, and both jobs only for the owner on main's copy, re-runs included", () => {
    const triggers = yml.slice(yml.indexOf("\non:\n"), yml.indexOf("\npermissions:"));
    expect(triggers.match(/^ {2}\w+:/gm)).toEqual(["  workflow_dispatch:"]);
    expect(yml).toContain("\npermissions: {}\n");
    expect(Object.keys(jobs)).toEqual(["build", "train"]);
    for (const [name, job] of Object.entries(jobs)) {
      const cond = /^ {4}if: (.+)$/m.exec(job)?.[1] ?? "";
      for (const c of [
        "github.ref == 'refs/heads/main'",
        "github.actor == github.repository_owner",
        "github.triggering_actor == github.repository_owner",
      ])
        expect(cond, name).toContain(` && ${c}`);
      // Only the one group of alternatives, in parentheses, holds an `||`.
      expect(
        cond.replace(/\(\(inputs\.mode == 'build' [^()]*\) \|\| inputs\.mode != 'build'\)/, ""),
        name,
      ).not.toContain("||");
    }
    expect(push).toContain("(inputs.mode == 'build' && needs.build.result == 'success' && !inputs.dry_run)");
  });

  it("warns that drift executes generated sources imported by the manifest", () => {
    const manifest = readFileSync(join(ROOT, "src", "manifest.ts"), "utf8");
    for (const name of ["context-size", "spec-topics"]) {
      expect(manifest).toContain(`from "./${name}.js"`);
      expect(yml.slice(0, yml.indexOf("name: Merge train"))).toContain(`src/${name}.ts`);
    }
  });

  it("the build job cannot read the token and may only read", () => {
    expect(build).not.toMatch(/secrets\b|environment:|TRAIN_TOKEN|: write/);
    // The workflow's own `env` reaches both jobs.
    expect(yml.slice(yml.indexOf("\nenv:\n"), yml.indexOf("\njobs:\n"))).not.toMatch(/secrets\b|TOKEN/);
    expect(permissions(build)).toEqual(["contents: read", "pull-requests: read", "actions: read"]);
    expect(build).toContain("TRAIN_NODE_MODULES: container");
    expect(build).toContain('--hand-over "$RUNNER_TEMP/handover"');
    expect(build).not.toMatch(/--open|--land|--abandon/);
  });

  it("bounds the two gh commands the workflow itself runs", () => {
    const calls = body.split("\n").filter((line) => /\bgh (?:api|auth) /.test(line));
    expect(calls).toHaveLength(2);
    for (const line of calls) expect(line.trim()).toMatch(/^timeout -k 5s 60s gh /);
  });

  it("the job with the token runs none of the members' code", () => {
    expect(push).toMatch(/^ {4}environment: train$/m);
    expect(permissions(push)).toEqual(["contents: read", "pull-requests: read", "actions: read"]);
    // Every command is git, gh or main's merge-train.mjs; that script builds only from a hand-over here.
    expect(push).not.toMatch(/\bnpm\b(?!:)|\bnpx\b|gen:all|TRAIN_NODE_MODULES|--hand-over|working-directory|docker/);
    expect(push.match(/^ *node .*$/gm)?.map((l) => l.trim())).toEqual([
      'node scripts/merge-train.mjs "${args[@]}" 2>&1 | tee check.log',
      'node scripts/merge-train.mjs "${args[@]}" 2>&1 | tee train.log',
    ]);
    const steps = stepsOf(push);
    const at = (s: string) => steps.findIndex((x) => x.includes(s));
    const withToken = steps.flatMap((s, i) => (/GH_TOKEN: \$\{\{ secrets\.TRAIN_TOKEN \}\}/.test(s) ? [i] : []));
    // Once before anything is handed over, and in the last step.
    expect(withToken).toEqual([at("cannot read check runs"), steps.length - 1]);
    expect(withToken[0]).toBeLessThan(at("actions/download-artifact@"));
    // Besides those two, the token is only asked whether it is there.
    expect(body.match(/secrets\./g)).toHaveLength(3);
    expect(push).toContain("HAS_TOKEN: ${{ secrets.TRAIN_TOKEN != '' }}");
    const check = steps[at("--from ")] as string;
    expect(check).toContain("GH_TOKEN: ${{ github.token }}");
    expect(at("--from ")).toBeGreaterThan(at("actions/download-artifact@"));
    expect(steps.at(-1)).toContain('build) args=(--open "$RUNNER_TEMP/ready.json") ;;');
    expect(steps.at(-1)).not.toContain("handover");
  });

  it("checks out main alone, keeps no credential, downloads outside the checkout, and caches only main's npm ci", () => {
    for (const job of [build, push]) {
      expect(job.match(/actions\/checkout@/g)).toHaveLength(1);
      expect(job.match(/persist-credentials: false/g)).toHaveLength(1);
      expect(job).not.toMatch(/^\s*(?:ref|token|repository):/m);
      expect(job).toContain('if [ "$tip" != "$GITHUB_SHA" ]; then');
    }
    expect(push).toContain("path: ${{ runner.temp }}/handover");
    expect(push).toContain("package-manager-cache: false");
    expect(body.match(/^\s*cache: .*$/gm)?.map((l) => l.trim())).toEqual(["cache: npm"]);
    expect(build).toContain("cache: npm");
    expect(body).not.toContain("actions/cache");
    const uses = yml.match(/uses: .+$/gm) ?? [];
    expect(uses).toHaveLength(6);
    for (const u of uses) expect(u).toMatch(/^uses: actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  });

  it("a landing and an abandon keep their conditions, and need no build", () => {
    const last = stepsOf(push).at(-1) as string;
    expect(last).toContain('land) args=(--land "$PRS" --wait) ;;');
    expect(last).toContain('abandon) args=(--abandon "$PRS") ;;');
    expect(last).toContain(
      'if [ "$FIXES_RED_MAIN" = "true" ] && [ "$MODE" = "land" ]; then args+=(--fixes-red-main); fi',
    );
    expect(push).toContain("dry_run goes with mode=build");
    // A red main stops both halves of a build unless the dispatch says it is the fix.
    expect(body.match(/if \[ "\$FIXES_RED_MAIN" = "true" \]; then args\+=\(--fixes-red-main\); fi/g)).toHaveLength(2);
  });
});
