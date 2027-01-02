/**
 * `docs/passed-check.md` says what a passed check means (card AF120). Held here: the page is what its generator
 * writes, a rule family with no sentence stops the generator, each count agrees with a count made another way,
 * and the page's claims about `compile()` and about an SVG with warnings hold on real plans.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLAIMS_DIR,
  FAMILY_READS,
  familyTable,
  fillSlots,
  PASSED_CHECK_PAGE,
  PASSED_CHECK_TEMPLATE,
  passedCheckCounts,
  renderPassedCheck,
  SVG_ELEMENTS,
} from "../scripts/gen-passed-check.js";
import { compile, lint, lintWithCoverage } from "../src/index.js";
import { LINT_CODE_LAYERS, LINT_RULES } from "../src/lint.js";
import { runArch } from "./helpers/cli.js";
import { examples } from "./helpers/corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

const read = (f: string): string => readFileSync(f, "utf8").replaceAll("\r\n", "\n");
const page = read(PASSED_CHECK_PAGE);
/** The whole number before each `word` on the page. */
const printed = (word: string): number[] =>
  [...page.matchAll(new RegExp(`(\\d+)\\]? ${word}`, "g"))].map((m) => Number(m[1]));

describe("docs/passed-check.md", () => {
  it("is what its generator writes (run `npm run gen:passed-check`)", () => {
    expect(page).toBe(renderPassedCheck());
  });

  it("has one row for each family `lint --json` reports, in the same order", () => {
    const { coverage } = lintWithCoverage('plan "P" { room id=r at (0,0) size 3000x3000 }');
    const reported = coverage!.families.map((f) => f.family);
    const rows = [...page.matchAll(/^\| `([a-z]+)` \| .+ \| (\d+) \|$/gm)];
    expect(rows.map((m) => m[1])).toEqual(reported);
    // No code belongs to two families, so the column adds up to every code lint can raise.
    expect(rows.reduce((n, m) => n + Number(m[2]), 0)).toBe(Object.keys(LINT_CODE_LAYERS).length);
  });

  it("stops the generator at a new family with no sentence, and at a sentence with no family", () => {
    const added = [...LINT_RULES, { family: "acoustics", codes: ["W_NOISE"] }];
    expect(() => familyTable(added, FAMILY_READS)).toThrow(/no sentence for the lint family acoustics/);
    const gone = LINT_RULES.filter((r) => r.family !== "daylight");
    expect(() => familyTable(gone, FAMILY_READS)).toThrow(/describes daylight, which no rule declares/);
    // A code joins or leaves a family: the sentence is read again before the page is written.
    const grown = [...LINT_RULES, { family: "daylight", codes: ["W_NOISE"] }];
    expect(() => familyTable(grown, FAMILY_READS)).toThrow(/lint family daylight: W_NOISE is new\. Read its sentence/);
    const shrunk = LINT_RULES.filter((r) => !r.codes.includes("W_ROOF_CONFLICT"));
    expect(() => familyTable(shrunk, FAMILY_READS)).toThrow(/lint family enclosure: W_ROOF_CONFLICT is gone/);
    expect(() => fillSlots("{{rules}} {{new}}", { rules: "1" })).toThrow(/\{\{new\}\} has no value/);
    expect(() => fillSlots("{{rules}}", { rules: "1", codes: "2" })).toThrow(/no slot for codes/);
  });

  it("prints no typed count: each number before a counted noun comes from a slot", () => {
    const nouns = "rules|limits|warning codes|families|pairs|worked pairs|example plans|small plans";
    expect([...read(PASSED_CHECK_TEMPLATE).matchAll(new RegExp(`\\d+ (?:${nouns})\\b`, "g"))]).toEqual([]);
  });

  it("counts what git tracks", () => {
    const tracked = execFileSync("git", ["ls-files", "-z", "test", "examples", "tools"], { encoding: "utf8" }).split(
      "\0",
    );
    const defects = tracked.filter((f) => /^test\/defect-corpus\/.+\.arch$/.test(f));
    const twins = defects.filter((f) => f.endsWith(".clean.arch"));
    expect(printed("pairs of small plans")).toEqual([twins.length]);
    expect(defects.length).toBe(2 * twins.length);
    const waiting = defects.filter((f) => read(f).split("\n").includes("# status: todo")).length;
    const line = page.split("\n").find((l) => l.includes("pairs of small plans"))!;
    expect(line.match(/\d+/g)!.map(Number)).toEqual([twins.length, twins.length - waiting, waiting]);
    expect(printed("example plans")).toEqual([tracked.filter((f) => /^examples\/[^/]+\.arch$/.test(f)).length]);
    const shown = tracked.filter((f) => f.startsWith(`${CLAIMS_DIR}/`) && f.endsWith(".arch")).length;
    const words = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
    const said = /Small plans show (\w+) of the (\w+) limits above/.exec(page)!;
    expect(words.indexOf(said[1]!)).toBe(shown);
    expect(words.indexOf(said[2]!)).toBe(page.match(/^- \*\*L\d+\*\* /gm)!.length);
    expect(printed("rules raise")).toEqual([new Set(LINT_RULES.map((r) => r.name)).size]);
    // Each row of the shortcut table names the plan handed in at the start of its third cell.
    const rows = read("tools/editor-host/example/shortcuts/README.md").match(/^\|(?:[^|]+\|){2} `[a-z]+\.arch/gm)!;
    expect(printed("worked pairs")).toEqual([rows.length]);
    expect(Object.values(passedCheckCounts()).every((n) => n > 0)).toBe(true);
  }, 30_000);

  it("links to files that exist, says where its plain text is, and the README links to it", () => {
    const links = [...page.matchAll(/\]\(([^)#]+)[^)]*\)/g)].map((m) => m[1]!).filter((l) => !l.includes(":"));
    expect(links.length).toBeGreaterThan(15);
    expect(links.filter((l) => !existsSync(join(dirname(PASSED_CHECK_PAGE), l)))).toEqual([]);
    expect(page.split("\n## ")[0]).toContain("<https://archlang.uk/passed-check.md>");
    // The raw text and GitHub show no picture, so the sentence about the plan links to it.
    expect(page).toContain(
      `[a plan that passes](https://github.com/ChanMeng666/archlang/blob/main/${CLAIMS_DIR}/l1.arch)`,
    );
    expect(read("README.md")).toContain("](https://archlang.uk/passed-check)");
  });

  it("keeps clear of words the page may not use", () => {
    expect(page).toContain("the claim is **tested, not proven**.");
    for (const re of [
      /\bfirst-ever\b/i,
      /\bthe only\b/i,
      /\bcomplian/i,
      /\bguarantee/i,
      /\bbenchmark/i,
      /\bmillisecond|\d ms\b/i,
      /\bslow/i,
    ])
      expect(page, String(re)).not.toMatch(re);
  });
});

describe("what the page says of compile()", () => {
  it("writes the SVG elements the page lists, and each of them on some example", () => {
    const seen = new Set<string>();
    const scan = (svg: string): void => {
      for (const [, tag] of svg.matchAll(/<([A-Za-z][\w:-]*)/g)) seen.add(tag!);
    };
    for (const f of examples()) scan(compile(read(f), { accessible: true, annotate: true }).svg);
    scan(compile("plan", { onError: "svg" }).svg);
    expect([...seen].sort()).toEqual([...SVG_ELEMENTS].sort());
    expect(page).toContain(SVG_ELEMENTS.map((e) => `\`${e}\``).join(", "));
  }, 30_000);

  it("reads no file, network or clock: nothing under src/ outside the CLI names one", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".ts") && f !== "cli.ts" && !f.startsWith("cli/"));
    expect(files.length).toBeGreaterThan(300);
    const reach =
      /from "node:|import\("node:|\brequire\(|\bMath\.random\(|\bDate\.now\(|\bnew Date\(\)|\bperformance\.now\(|\bfetch\(|\bcrypto\./;
    const hits: string[] = [];
    for (const f of files)
      for (const line of read(`src/${f}`).split("\n"))
        if (reach.test(line) && !/^\s*(?:\*|\/\*|\/\/)/.test(line)) hits.push(`${f}: ${line.trim()}`);
    expect(hits).toEqual([]);
    expect(reach.test('import { readFileSync } from "node:fs";')).toBe(true);
  });
});

describe("what the page says can mislead", () => {
  const bare = 'plan "Box" { room id=r at (0,0) size 4000x4000 label "Bedroom" uses bedroom }';

  it("a drawing carries none of its plan's warnings", () => {
    const codes = lint(bare).map((d) => d.code);
    expect(codes).toContain("W_ROOM_DISCONNECTED");
    const { svg } = compile(bare);
    expect(svg).toContain("Bedroom");
    expect(svg).not.toMatch(/W_[A-Z]/);
  });

  it("`validate` leaves the coverage out and `lint` prints it; another text is refused with exit 4", async () => {
    await withTmpDir(async (dir) => {
      const file = join(dir, "plan.arch");
      writeFileSync(file, bare);
      const run = async (...args: string[]) => {
        const r = await runArch([...args, "--json", "--quiet"], { cwd: dir, uncaught: "throw" });
        return { status: r.status, json: JSON.parse(r.stdout) };
      };
      expect((await run("validate", file, "--strict")).json).not.toHaveProperty("coverage");
      expect((await run("lint", file)).json.coverage.families).toContainEqual(
        expect.objectContaining({ family: "privacy", status: "partial" }),
      );
      const { source_hash } = (await run("fmt", file)).json;
      writeFileSync(file, bare.replace("4000x4000", "4000x4100"));
      expect((await run("fix", file, "--dry-run", "--expected-hash", source_hash)).status).toBe(4);
    });
  });
});
