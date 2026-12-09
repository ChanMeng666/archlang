/**
 * Every `actions/setup-node` step in `.github/` carries `check-latest: true`: without it the step takes
 * the runner's tool cache, which lags a Node security release by days (the job log then prints no
 * `Attempting to download`). The scan reads each step's own block, so a new step without the flag fails.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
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
