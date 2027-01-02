/**
 * `--help` on the long scripts prints the usage and runs nothing (card RM9.1056). `npm run check:quick -- --help` ran the
 * whole gate, `digest:preview` every file it selects and `gen:all` every generator.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { REPO_ROOT } from "./helpers/corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Every test here starts a process, slowly on Windows.
vi.setConfig({ testTimeout: 30_000 });

const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const run = (args: string[]) =>
  spawnSync(process.execPath, args, { cwd: REPO_ROOT, encoding: "utf8", timeout: 20_000 });

// The flags beside `--help` keep each run short where it is not heeded.
describe.each([
  ["check:quick", ["scripts/check-quick.mjs", "--list"], ["--only", "--base", "--max", "--no-drift", "--list"]],
  [
    "digest:preview",
    ["--import", tsx, "scripts/digest-preview.ts", "--list"],
    ["--only", "--base", "--jobs", "--all", "--no-replay"],
  ],
  ["size:embed", ["scripts/embed-path-size.mjs", "--no-build"], ["--no-build", "--reuse-dist", "--json", "--brief"]],
] as const)("npm run %s", (name, command, flags) => {
  it.each(["--help", "-h"])("%s prints the usage and runs nothing", (help) => {
    const r = run([...command, help]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(new RegExp(`^Usage: npm run ${name} -- `));
    for (const f of flags) expect(r.stdout).toContain(`  ${f}`);
    // A reader that looks for the gate's last line must not find one.
    expect(r.stdout).not.toContain("EXIT=");
    expect(r.stderr).toBe("");
  });
});

it("check:quick --help wins over --only, which takes no other flag", () => {
  const r = run(["scripts/check-quick.mjs", "--only", "test/script-help.test.ts", "--help"]);
  expect(r.status).toBe(0);
  expect(r.stdout).toMatch(/^Usage: /);
});

describe("npm run gen:all", () => {
  /** The real `gen:all`, its generators replaced by two that say they ran; the second can fail. */
  const gen = async (args: string[], env: NodeJS.ProcessEnv = {}) => {
    let out: { status: number | null; stdout: string; ran: string } | undefined;
    await withTmpDir((dir) => {
      const scripts = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).scripts as Record<
        string,
        string
      >;
      const log = (n: string) =>
        `node -e "require('fs').appendFileSync('ran','${n} ');process.exit(process.env.FAIL==='${n}'?3:0)"`;
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({
          scripts: {
            "gen:all": (scripts["gen:all"] as string).replaceAll(/npm run gen:\S+/g, log("a")),
            "gen:each": `${log("a")} && ${log("b")} && ${log("c")}`,
          },
        }),
      );
      mkdirSync(join(dir, "scripts"));
      const wrapper = join(REPO_ROOT, "scripts/gen-all.mjs");
      if (existsSync(wrapper)) copyFileSync(wrapper, join(dir, "scripts/gen-all.mjs"));
      const r = spawnSync(["npm", "run", "gen:all", ...args].join(" "), {
        cwd: dir,
        shell: true,
        encoding: "utf8",
        env: { ...process.env, ...env },
      });
      const ran = existsSync(join(dir, "ran")) ? readFileSync(join(dir, "ran"), "utf8").trim() : "";
      out = { status: r.status, stdout: r.stdout, ran };
    });
    return out!;
  };

  it("prints the usage and runs nothing for --help", async () => {
    const r = await gen(["--", "--help"]);
    expect(r).toMatchObject({ status: 0, ran: "" });
    expect(r.stdout).toMatch(/^Usage: npm run gen:all$/m);
  });

  it("refuses any other argument, which no generator would read", async () => {
    expect(await gen(["--", "--jobs", "4"])).toMatchObject({ status: 2, ran: "" });
  });

  it("runs every generator, and stops at the first that fails with its exit code", async () => {
    expect(await gen([])).toMatchObject({ status: 0, ran: "a b c" });
    expect(await gen([], { FAIL: "b" })).toMatchObject({ status: 3, ran: "a b" });
  });
});

it("gen:each holds every generator's own script, and no generator takes the name", () => {
  const { scripts } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const steps = (scripts["gen:each"] ?? "").split(" && ");
  expect(steps.length).toBeGreaterThan(25);
  for (const s of steps) expect(scripts[/^npm run (gen:\S+)$/.exec(s)?.[1] ?? ""], s).toBeTruthy();
});
