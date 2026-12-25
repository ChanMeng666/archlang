/**
 * How each CLI flag is run over the hostile-input table (card RM9.580; `test/hostile-inputs-cli-*.test.ts`).
 *
 * Commands and flags are never listed here: {@link cliReaders} takes them from `buildManifest()`.
 * A command is run when its declared input is a plan (`<file.arch…`, a list of them, or a Markdown
 * document); every flag of such a command becomes a reader, and a flag whose argument is a choice
 * (`<svg|dxf|…>`) becomes one reader per choice. What this file adds is only what the manifest
 * cannot say: the value to pass for a free argument ({@link VALUES}), the other flags a flag needs
 * or its command needs to mean anything ({@link WITH}, {@link COMMAND_NEEDS}), and the pairs that cannot be run at all ({@link NOT_RUN}), each
 * with its reason. A new flag with an argument this file has no value for fails the suite.
 */

import { sha256 } from "../helpers/digest.js";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildManifest, resolvePlan } from "../../src/index.js";
import { runArch } from "../helpers/cli.js";
import type { Reader } from "../helpers/hostile-laws.js";

/** What a value may read: the plan and the directory the run happens in. */
interface Ctx {
  readonly source: string;
  readonly dir: string;
}

const firstRoom = (c: Ctx): string => {
  const r = resolvePlan(c.source);
  const ir = r.levels[0]?.ir ?? r.ir;
  return ir?.elements.find((e) => e.kind === "room")?.id ?? "a";
};
const file = (c: Ctx, name: string, text: string): string => {
  writeFileSync(join(c.dir, name), text);
  return name;
};

/**
 * The value for a free argument, by `flag arg` or by `arg` alone. `text: true` marks an argument
 * the caller may write at any length: the suite also passes it tens of thousands of characters
 * and holds the output to the echo law.
 */
export const VALUES: Readonly<Record<string, { value: (c: Ctx) => string; text?: true }>> = {
  "<file|->": { value: () => "-" },
  "<out.png|->": { value: () => "out.png" },
  "<out.md|->": { value: () => "-" },
  "<dir>": { value: () => "." },
  "--out <dir>": { value: () => "out" },
  "<px>": { value: () => "800" },
  "<pct>": { value: () => "10" },
  "<offset>": { value: (c) => String(Math.floor(c.source.length / 2)) },
  "--level <n>": { value: () => "1" },
  "--scale <n>": { value: () => "2" },
  "--cols <n>": { value: () => "60" },
  "--jobs <n>": { value: () => "2" },
  "<sha256>": { value: (c) => sha256(c.source) },
  "<prefix>": { value: () => "p1-", text: true },
  "<graph.json>": { value: (c) => file(c, "graph.json", JSON.stringify({ [firstRoom(c)]: [] })) },
  "<intent.json>": { value: (c) => file(c, "intent.json", INTENT) },
  "<CODE[,CODE…]>": { value: () => "W_BEDROOM_NO_WINDOW,W_HABITABLE_NO_WINDOW", text: true },
  "<id[,id…]>": { value: firstRoom, text: true },
  "<id>": { value: firstRoom, text: true },
  "<path[,path…]>": { value: () => "none", text: true },
  "<key[,key…]>": { value: () => "rooms,doors,access", text: true },
  "<size.w=mm>": { value: () => "size.w=3100", text: true },
  "<mm>": { value: () => "3000", text: true },
  "<name>": { value: () => "w", text: true },
  "<NAME=value>": { value: () => "w=3100", text: true },
  "<old.arch>": { value: (c) => file(c, "old.arch", c.source) },
};

const EDIT = (c: Ctx): Record<string, string> => ({
  "--room": firstRoom(c),
  "--set": "size.w=3100",
  "--old": "3000",
  "--expected-hash": sha256(c.source),
});
const INTENT = JSON.stringify({ roomsInclude: [{ concept: "bedroom" }] });

/**
 * What a command refuses to run without, given the flag under test: the rest of an `edit`
 * request, an offset for `complete`, something to measure against for `score` and `impact`.
 */
export const COMMAND_NEEDS: Readonly<Record<string, (c: Ctx, flag: string) => string[]>> = {
  edit: (c, flag) =>
    Object.entries(EDIT(c))
      .filter(([k]) => k !== flag)
      .flat(),
  complete: (c, flag) => (flag === "--at" ? [] : ["--at", String(Math.floor(c.source.length / 2))]),
  score: (_c, flag) => (flag === "--brief" || flag === "--taste" ? [] : ["--taste", "generic"]),
  impact: (c, flag) => (flag === "--set" || flag === "--against" ? [] : ["--against", file(c, "old.arch", c.source)]),
};

/** The flags a pair needs beside it to do its work, by `command flag`. */
export const WITH: Readonly<Record<string, (c: Ctx) => string[]>> = {
  "compile --cols": () => ["--format", "txt"],
  "compile --charset": () => ["--format", "txt"],
  "compile --acc-id-prefix": () => ["--accessible"],
  "batch --acc-id-prefix": () => ["--accessible"],
  "md --acc-id-prefix": () => ["--accessible"],
  "batch --cols": () => ["--format", "txt"],
  "batch --charset": () => ["--format", "txt"],
  "preview --cols": () => ["--ascii"],
  "preview --charset": () => ["--ascii"],
  "preview --level": () => ["--ascii"],
  "preview --overlay": () => ["--ascii"],
  "preview --import-root": () => ["--ascii"],
  "preview --json": () => ["--ascii"],
  "preview --quiet": () => ["--ascii"],
  "describe --waste": () => ["--facts", "quantities"],
  "validate --feedback": (c) => ["--intent", file(c, "intent.json", INTENT)],
  "md --expected-hash": () => ["--in-place"],
};

/** Flags that say where the result goes themselves: the run adds no `--out -` beside them. */
const OWNS_OUTPUT: ReadonlySet<string> = new Set([
  "--out",
  "--json",
  "--in-place",
  "--expected-hash",
  "--write",
  "--backup",
  "--dry-run",
]);

/** Commands and pairs that are not run, with the reason. `command` alone covers all its flags. */
export const NOT_RUN: Readonly<Record<string, string>> = {
  watch:
    "stays resident until a signal: it cannot return a result to compare (`test/cli-watch*.test.ts` drives it as a process)",
  "compile --install": "installs an optional renderer from the network",
  "batch --install": "installs an optional renderer from the network",
  "md --install": "installs an optional renderer from the network",
  "preview --install": "installs an optional renderer from the network",
  "compile --from-json":
    "changes what the input is: Plan JSON, not a plan (`READERS.planFromJson` reads the same plan through it)",
  "preview --review": "writes a PNG through the optional rasteriser, absent on a default install",
  "preview --out": "writes a PNG through the optional rasteriser, absent on a default install",
  "preview --scale": "a raster setting of the optional PNG backend",
  "preview --width": "a raster setting of the optional PNG backend",
  "preview --error-svg": "only changes the PNG of a plan that fails to compile",
  "preview --theme": "colours the PNG; the text preview refuses it",
  "preview --view": "projects the PNG; the text preview refuses it",
  "lint --rules": "prints the ruleset and refuses a plan beside it",
};

/** Choices that need what a default install lacks, by `command flag=choice`. */
export const NOT_RUN_CHOICES: Readonly<Record<string, string>> = {
  "compile --format=pdf": "the PDF backend is an optional dependency",
  "compile --format=png": "the PNG backend is an optional dependency",
  "batch --format=pdf": "the PDF backend is an optional dependency",
  "batch --format=png": "the PNG backend is an optional dependency",
  "md --format=png": "the PNG backend is an optional dependency",
};

export interface CliReader {
  /** `cli <command> <flag>[=choice]`. */
  readonly name: string;
  readonly command: string;
  readonly flag: string;
  /** The reader: writes the plan to a fresh directory, runs the command there, returns what it printed and wrote. */
  readonly read: Reader;
  /** For a free-text argument: the same run with the argument replaced by `text`. */
  readonly readWith?: (source: string, text: string) => Promise<unknown>;
}

interface ManifestFlag {
  flag: string;
  arg?: string;
}

/** How a command takes the plan, from its declared input; undefined when it takes none. */
function inputOf(input: string): "plan" | "markdown" | undefined {
  if (input.startsWith("<file.arch") || input.startsWith("<a.arch")) return "plan";
  if (input.startsWith("<doc.md")) return "markdown";
  return undefined;
}

/** The choices of `<a|b|c>` or `<a|b|c>[,…]`, or nothing for a free argument. */
export function choicesOf(arg: string): string[] | undefined {
  const m = /^<([a-z0-9_.-]+(?:\|[a-z0-9_.:-]+)+)(?:\[,…\])?>(?:\[,…\])?$/.exec(arg);
  if (!m) return undefined;
  const parts = m[1]!.split("|");
  // `<file|->` and its kind are a path or stdout, not a choice.
  return parts.includes("-") ? undefined : parts;
}

async function run(
  command: string,
  kind: "plan" | "markdown",
  source: string,
  args: (c: Ctx) => string[],
): Promise<unknown> {
  const dir = mkdtempSync(join(tmpdir(), "archlang-hostile-"));
  const c: Ctx = { source, dir };
  const input = kind === "plan" ? "plan.arch" : "doc.md";
  writeFileSync(join(dir, input), kind === "plan" ? source : `# Plan\n\n\`\`\`arch\n${source}\`\`\`\n`);
  const argv = [command, input, ...args(c)];
  const given = new Set(readdirSync(dir));
  const r = await runArch(argv, { cwd: dir });
  const tidy = (s: string): string => s.split(dir).join("<dir>");
  let stdout: unknown = tidy(r.stdout);
  try {
    stdout = JSON.parse(stdout as string);
  } catch {
    // Not JSON: the text itself is the result.
  }
  const files: Record<string, unknown> = {};
  const walk = (rel: string): void => {
    for (const name of readdirSync(join(dir, rel)).sort()) {
      const path = rel ? `${rel}/${name}` : name;
      if (!rel && given.has(name) && name !== input) continue;
      if (statSync(join(dir, path)).isDirectory()) walk(path);
      else if (path !== input || readFileSync(join(dir, path), "utf8") !== (kind === "plan" ? source : ""))
        files[path] = tidy(readFileSync(join(dir, path), "utf8"));
    }
  };
  if (existsSync(dir)) walk("");
  return { status: r.status, stdout, stderr: tidy(r.stderr), files };
}

/** Every reader the manifest gives, and every pair left out with its reason. */
export function cliReaders(): { readers: CliReader[]; notRun: { pair: string; why: string }[]; noValue: string[] } {
  const readers: CliReader[] = [];
  const notRun: { pair: string; why: string }[] = [];
  const noValue: string[] = [];
  for (const cmd of buildManifest("0.0.0").commands) {
    const kind = inputOf(cmd.input);
    if (!kind) {
      notRun.push({ pair: cmd.name, why: `its input is ${JSON.stringify(cmd.input)}: it reads no plan` });
      continue;
    }
    if (NOT_RUN[cmd.name]) {
      notRun.push({ pair: cmd.name, why: NOT_RUN[cmd.name]! });
      continue;
    }
    for (const f of cmd.flags as readonly ManifestFlag[]) {
      const pair = `${cmd.name} ${f.flag}`;
      if (NOT_RUN[pair]) {
        notRun.push({ pair, why: NOT_RUN[pair]! });
        continue;
      }
      const beside = (c: Ctx): string[] => [
        ...(COMMAND_NEEDS[cmd.name]?.(c, f.flag) ?? []),
        ...(WITH[pair]?.(c) ?? []),
      ];
      const add = (name: string, value: ((c: Ctx) => string) | undefined, text: boolean): void => {
        const args = (c: Ctx, forced?: string): string[] => [
          ...beside(c),
          f.flag,
          ...(value ? [forced ?? value(c)] : []),
          // Results go to stdout unless the flag under test says where they go.
          ...(cmd.flags.some((x: ManifestFlag) => x.flag === "--out") &&
          !OWNS_OUTPUT.has(f.flag) &&
          cmd.name !== "batch" &&
          cmd.name !== "preview"
            ? ["--out", "-"]
            : []),
        ];
        readers.push({
          name,
          command: cmd.name,
          flag: f.flag,
          read: (source) => run(cmd.name, kind, source, (c) => args(c)),
          ...(text
            ? { readWith: (source: string, long: string) => run(cmd.name, kind, source, (c) => args(c, long)) }
            : {}),
        });
      };
      if (f.arg === undefined) add(`cli ${pair}`, undefined, false);
      else {
        const choices = choicesOf(f.arg);
        if (choices)
          for (const choice of choices) {
            const why = NOT_RUN_CHOICES[`${pair}=${choice}`];
            if (why) notRun.push({ pair: `${pair}=${choice}`, why });
            else add(`cli ${pair}=${choice}`, () => choice, false);
          }
        else {
          const v = VALUES[`${f.flag} ${f.arg}`] ?? VALUES[f.arg];
          if (!v) noValue.push(`${pair} ${f.arg}`);
          else add(`cli ${pair}`, v.value, v.text === true);
        }
      }
    }
  }
  return { readers, notRun, noValue };
}

/** Every `of`-th reader from `part`, by name, with the long-argument runs that belong to them. */
export function cliPart(
  part: number,
  of: number,
): { readers: Record<string, Reader>; withText: Record<string, (source: string, text: string) => Promise<unknown>> } {
  // Shifted by one each round, so a command whose flags repeat every `of` readers is still spread over the parts.
  const mine = cliReaders().readers.filter((_, i) => (i + Math.floor(i / of)) % of === part);
  return {
    readers: Object.fromEntries(mine.map((r) => [r.name, r.read])),
    withText: Object.fromEntries(mine.flatMap((r) => (r.readWith ? [[r.name, r.readWith] as const] : []))),
  };
}
