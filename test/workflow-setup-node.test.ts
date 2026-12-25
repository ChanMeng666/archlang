/**
 * Every `actions/setup-node` step in `.github/` carries `check-latest: true`: without it the step takes
 * the runner's tool cache, which lags a Node security release by days (the job log then prints no
 * `Attempting to download`). The scan reads each step's own block, so a new step without the flag fails.
 *
 * And none of them saves an npm cache off `main` (card TR14): a cache saved on another ref is read by that
 * ref alone, and 26 such Windows caches held 3.7 GB of the repository's 10 GB. Off `main`, `.github/actions/npm-cache`
 * restores `main`'s instead.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

function yamlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return yamlFiles(path);
    return /\.ya?ml$/.test(name) ? [path] : [];
  });
}

const indent = (line: string) => line.length - line.trimStart().length;

/** The 1-based line of each `actions/setup-node` step in `text` whose block lacks `check-latest: true`. */
function setupNodeWithoutCheckLatest(text: string): number[] {
  const lines = text.split(/\r?\n/);
  const out: number[] = [];
  lines.forEach((line, at) => {
    if (!/^\s*(?:-\s+)?uses:\s*actions\/setup-node@/.test(line)) return;
    // The step's own `- ` line: this one, or the nearest one above that is less indented.
    let start = at;
    while (start > 0 && !/^\s*-\s/.test(lines[start] ?? "")) start--;
    const stepIndent = indent(lines[start] ?? "");
    let end = start + 1;
    while (end < lines.length) {
      const l = lines[end] ?? "";
      if (l.trim() !== "" && !l.trimStart().startsWith("#") && indent(l) <= stepIndent) break;
      end++;
    }
    const block = lines.slice(start, end);
    if (!block.some((l) => /^\s*check-latest:\s*true\b/.test(l))) out.push(at + 1);
  });
  return out;
}

describe("every actions/setup-node step sets check-latest: true", () => {
  const files = yamlFiles(join(ROOT, ".github"));

  it("finds the workflows' setup-node steps", () => {
    const steps = files.flatMap((f) => readFileSync(f, "utf8").match(/actions\/setup-node@/g) ?? []);
    expect(steps.length).toBeGreaterThan(10);
  });

  it("no step lacks it", () => {
    const missing = files.flatMap((f) =>
      setupNodeWithoutCheckLatest(readFileSync(f, "utf8")).map(
        (line) => `${relative(ROOT, f).split(sep).join("/")}:${line}`,
      ),
    );
    expect(missing, "add `check-latest: true` under the step's `with:`").toEqual([]);
  });

  it("the scan flags a step without it and passes one with it", () => {
    const steps = [
      "jobs:",
      "  a:",
      "    steps:",
      "      - uses: actions/setup-node@v4",
      "        with:",
      "          node-version: 22",
      "      - name: Set up Node.js",
      "        uses: actions/setup-node@v4",
      "        with:",
      "          node-version: 22",
      "          check-latest: true",
      "      - name: Later step",
      "        run: echo check-latest: true",
    ].join("\n");
    expect(setupNodeWithoutCheckLatest(steps)).toEqual([4]);
  });
});

/** The npm cache on `main` only. GitHub's `cache` input takes an empty string as "no cache". */
const MAIN_ONLY = ["cache: $", "{{ github.ref == 'refs/heads/main' && 'npm' || '' }}"].join("");
/** The one bare `cache: npm`: train.yml is dispatched on `main`. */
const BARE = new Set(["train.yml"]);

/** The 1-based lines of `text` whose `cache:` input may save an npm cache off `main`. */
const cachesOffMain = (text: string): number[] =>
  text
    .split(/\r?\n/)
    .flatMap((line, at) => (/^\s*cache:\s*\S/.test(line) && line.trim() !== MAIN_ONLY ? [at + 1] : []));

describe("no setup-node step saves an npm cache off main (card TR14)", () => {
  const files = yamlFiles(join(ROOT, ".github"));

  it("every `cache:` input is the main-only expression", () => {
    const all = files.flatMap((f) => readFileSync(f, "utf8").split(MAIN_ONLY).slice(1));
    expect(all.length).toBeGreaterThan(10);
    const off = files
      .filter((f) => !BARE.has(basename(f)))
      .flatMap((f) => cachesOffMain(readFileSync(f, "utf8")).map((line) => `${basename(f)}:${line}`));
    expect(off, `write \`${MAIN_ONLY}\``).toEqual([]);
  });

  it("where a workflow runs off main, the step after it restores main's cache, under the same condition", () => {
    let seen = 0;
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      // `workflow_dispatch` can name any branch, unless the job itself asks for `main`.
      if (!/^ {2}(?:pull_request|workflow_dispatch):|^ {4}tags:/m.test(text)) continue;
      for (const job of text.split(/^ {2}(?=[\w-]+:$)/m)) {
        if (/^ {4}if: \$\{\{ github\.ref == 'refs\/heads\/main' && [^|]*\}\}$/m.test(job)) continue;
        const steps = job.split(/^ {6}- /m);
        steps.forEach((step, i) => {
          if (!step.includes(MAIN_ONLY)) return;
          const guard = (s: string) => /^ {8}if: (.*)$/m.exec(s)?.[1];
          const next = steps[i + 1] ?? "";
          expect(next, `${basename(f)}: the step after setup-node`).toMatch(
            /^ {8}uses: \.\/\.github\/actions\/npm-cache$/m,
          );
          expect(guard(next), basename(f)).toBe(guard(step));
          seen++;
        });
      }
    }
    expect(seen).toBeGreaterThan(30);
  });

  it("the restore action never saves, never runs on main, and warns when it finds nothing", () => {
    const yml = readFileSync(join(ROOT, ".github/actions/npm-cache/action.yml"), "utf8");
    expect([...yml.matchAll(/^ +uses: ([^@\s]+)@/gm)].map((m) => m[1])).toEqual(["actions/cache/restore"]);
    expect(yml.match(/^ {4}- name:/gm)).toHaveLength(3);
    expect(yml.match(/^ {6}if: github\.ref != 'refs\/heads\/main'$/gm)).toHaveLength(3);
    expect(yml).toMatch(/^ {6}id: restore$/m);
    expect(yml).toContain("MATCHED: $" + "{{ steps.restore.outputs.cache-matched-key }}");
    expect(yml).toContain("::warning::No npm cache");
  });

  it("package.json names no package manager, which would turn setup-node's automatic npm cache on", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.packageManager).toBeUndefined();
    expect(pkg.devEngines?.packageManager).toBeUndefined();
  });

  it("the scan flags a bare `cache: npm` and passes the expression", () => {
    expect(cachesOffMain(`  cache: npm\n  ${MAIN_ONLY}\n  cache: "npm"\n  cache-hit: x`)).toEqual([1, 3]);
  });

  it("CodeQL saves no TRAP cache, one of which every run on main used to add", () => {
    const yml = readFileSync(join(ROOT, ".github/workflows/codeql.yml"), "utf8");
    expect(yml).toMatch(/^ {10}trap-caching: false$/m);
  });
});
