// The three simulated demos (card RM9.244): asking for a plan in a chat, writing one in a code
// editor, and running the command-line tool, plus one still tile for drawing from a picture. Each is
// a component the site draws in code (components/SimDemo.vue), labelled "Demo": a simulation of the
// surface, never a recording of one and never a copy of a named product's window.
//
// The method is the /words and /features pages' (words.mjs, features.mjs): the script below
// (`DEMOS`) is the one hand-written part, saying who says what, which plan and which mistake; and
// everything the demos show a reader that a tool would print is produced here, at build time, by the
// real thing:
// - the drawings by `compile()`;
// - the chat's tool calls and answers in the shape the MCP server's `compile` and `lint` tools return
//   (packages/mcp/src/tools.ts: `{ ok, format, output, diagnostics, source_hash }` and
//   `{ ok, diagnostics, source_hash }`), built from the core functions those tools wrap; the tool
//   names are checked against the tool list the server serves (packages/mcp/capabilities.md, which
//   gen-capabilities writes from its `tools/list`), and test/docs-demos.test.ts calls the real tools
//   and holds every answer here equal to theirs;
// - the editor's underline, message and quick fix by what the editor extension calls
//   (editors/vscode/src/diagnostics.ts and handlers.ts): `compile()` and `lint()` for the
//   diagnostics, each message with its `help:` lines, and the core's `codeActions()` for the fix;
// - the command line's output by running the command-line tool itself (`run`, which sync-docs.mjs
//   points at the built `dist/cli.js` and the test at `runCli` on `src/`), in a fresh directory, and
//   the drawing shown is the file it wrote; each command and flag is checked against the manifest
//   the tool's help is made from (`buildManifest()`).
//
// `demosPage()` fails the build when the script no longer holds: an expected finding is no longer
// reported, a fix no longer clears it, a tool, command or flag it names no longer exists, a plan
// stops compiling, or the picture page stops saying that ArchLang does not read pictures.
//
// sync-docs.mjs writes the pictures (`/demo-pictures/`) and the theme's data module
// (`demos-data.js`) from `demosPage()`, and site-markdown.mjs writes each demo as plain text with
// `demoMarkdown()`, so the page, its Markdown copy and the test read one derivation.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STYLE, token, viewBoxOf } from "./words.mjs";

/** Where the demos' pictures are served (`docs-site/public/demo-pictures/`). */
export const DEMO_PICTURES = "/demo-pictures";

/** The longest a demo plays, from its first step to its last, in milliseconds (the card asks for about 12 s). */
export const MAX_PLAY_MS = 12000;

/** The longest pause between two steps. */
const MAX_STEP_MS = 1800;

/** The tool list both MCP servers serve, as gen-capabilities writes it from `tools/list`. */
export const MCP_TOOLS_FILE = "packages/mcp/capabilities.md";

/**
 * What the editor demo says of its drawing, in the demo itself, on /vs-code and on the /features tile:
 * the VS Code extension does not draw a `.arch` file (its README: "The extension edits; the `archlang`
 * CLI renders."). It does draw a plan in a Markdown file's preview, so the sentence is about the
 * `.arch` file only, and the demo's caption names that preview.
 */
export const EDITOR_NO_ARCH_DRAWING = "The editor does not draw .arch files.";

/** The line under each demo that says what it is. */
const NOTE = {
  chat: "A simulation. The chat's words are written for it; every tool answer and drawing is ArchLang's real output.",
  editor: `A simulation. The text is a real plan; the message and the fix are ArchLang's real output. ${EDITOR_NO_ARCH_DRAWING}`,
  cli: "A simulation. The commands ran when this site was built, and what they print is their real output.",
  image:
    "A still. With a real photo, the plan is a starting point to check against the building, not a copy of the picture.",
};

/** The picture tile's captions: the sketch says what it is, so it is not read as a photo reproduced. */
const IMAGE_CAPTIONS = {
  start: "A sketch made from the finished plan, standing in for your photo",
  end: "What ArchLang draws from the text",
};

/** An `<img>`'s intrinsic width for a drawing; the height keeps the drawing's proportions. */
const PICTURE_WIDTH = 800;

/**
 * The demos, by key. Each names the page it plays on first (`page`, the detail page in its first
 * screen) and what a reader sees:
 * - `chat`: `turns` of the person, the assistant and the assistant's calls of an ArchLang tool. A
 *   call names the `tool`, its arguments other than the plan (`args`) and which plan it sends:
 *   `draft` (`plan` without the line `drop`) or `fixed` (`plan` as written). `expect` is the codes
 *   its answer must carry, in order (none: a clean answer); `picture` is the alt text of the drawing
 *   the answer's `output` holds. An assistant line may quote the message of the finding the call
 *   before it got (`{message}`).
 * - `editor`: `plan` with `mistake` (`[from, to]`, one change on one line) as typed; `code` is the
 *   one problem the editor must underline, and its quick fix must give back `plan` as written.
 * - `cli`: `plan` copied into an empty folder as its own file name, then each command of `runs`
 *   (`{file}` is that name, `{stem}` the name without `.arch`); `drawing` is the file the first
 *   command writes, shown beside the output.
 * - `image`: the worked example on `doc` (its one `arch` block) as the end, and a sketch drawn from it
 *   for this page as the start; `between` says what does the step in between, and `doc` must say
 *   `says` in its words.
 */
export const DEMOS = [
  {
    key: "chat",
    label: "In a chat",
    page: "/mcp",
    plan: "examples/showcase/first-room.arch",
    drop: "furniture double_bed",
    turns: [
      { who: "person", text: "Please draw me a bedroom with a door, a window and some furniture." },
      { who: "assistant", text: "I will write it as an ArchLang plan and ask ArchLang to draw it." },
      {
        tool: "compile",
        plan: "draft",
        picture: "The bedroom the assistant drew: a wardrobe, two bedside tables and an armchair, but no bed.",
      },
      { who: "assistant", text: "Here it is. Now I will ask ArchLang to check it." },
      { tool: "lint", plan: "draft", expect: ["W_ROOM_MISSING_DEFINING"] },
      { who: "assistant", text: "The check says: {message} I will add a double bed." },
      {
        tool: "compile",
        plan: "fixed",
        args: { strict: true },
        picture: "The same bedroom with a double bed against the top wall.",
      },
      { who: "assistant", text: "Done. With the bed in, the check finds nothing wrong." },
    ],
  },
  {
    key: "editor",
    label: "In a code editor",
    page: "/vs-code",
    plan: "docs/lessons/words/house.arch",
    mistake: ["window on living.top", "windw on living.top"],
    code: "E_PARSE",
    picture:
      "The small house the fixed text describes: a living room and a guest room, with two doors and two windows.",
  },
  {
    key: "cli",
    label: "On the command line",
    page: "/cli",
    plan: "examples/tiny-house.arch",
    runs: [
      ["compile", "{file}", "-o", "{stem}.svg"],
      ["lint", "{file}", "--json"],
    ],
    picture: "The drawing the command wrote: a tiny house with its rooms, furniture and measurements.",
  },
  {
    key: "image",
    label: "From a picture",
    page: "/from-an-image",
    doc: "docs/from-an-image.md",
    says: "ArchLang does not read images.",
    between:
      "Your AI assistant looks at the picture and writes the plan as text. ArchLang reads the text, never the picture.",
    start: "A rough pencil sketch of three rooms, made from the finished plan, in place of your photo.",
    end: "The plan ArchLang drew from the text: a living room that is also the bedroom, an entry and a bath.",
  },
];

/** The demo with `key`, or a thrown error naming it (a tile or page that names no demo). */
export function demoOf(key, table = DEMOS) {
  const d = table.find((x) => x.key === key);
  if (!d) throw new Error(`demos: no demo ${key}`);
  return d;
}

/** The one `arch` block of a page (a block marked `arch static` is a fragment, not a plan). */
function pagePlan(md, extractArchBlocks) {
  const fences = extractArchBlocks(md).filter((b) => b.info.trim() === "arch");
  return fences.length === 1 ? fences[0].source : undefined;
}

/**
 * The plan a demo ends on, as its last frame draws it: the chat's and the editor's plan as written
 * (the fix gives it back), the plan the command line compiles, the picture page's worked example.
 * The /features tile draws it as its picture (features.mjs).
 */
export function finalSource(repo, key, extractArchBlocks, table = DEMOS) {
  const d = demoOf(key, table);
  const read = (p) => readFileSync(join(repo, p), "utf8").replace(/\r\n/g, "\n");
  if (d.doc) {
    const source = pagePlan(read(d.doc), extractArchBlocks);
    if (source === undefined) throw new Error(`demos: ${d.doc} has no single arch fence`);
    return source;
  }
  return read(d.plan);
}

/** The names of the tools both MCP servers serve, from their generated list. */
export function mcpTools(repo) {
  const text = readFileSync(join(repo, MCP_TOOLS_FILE), "utf8").replace(/\r\n/g, "\n");
  const at = text.indexOf("\n## Tools on both servers");
  const end = text.indexOf("\n## ", at + 1);
  if (at < 0) return [];
  return [...text.slice(at, end < 0 ? undefined : end).matchAll(/^- `([a-z_]+)`:/gm)].map((m) => m[1]);
}

/** A string shortened for a chat bubble: its first line, at most `max` characters, then `…`. */
const short = (s, max = 40) => {
  const line = s.split("\n")[0];
  return line.length > max || line !== s ? `${line.slice(0, max)}…` : s;
};

/**
 * A tool's arguments or answer, shortened for the chat and printed as JSON: every key in its own
 * order; the plan's text as its `plan "<name>" {…}` head; a drawing as `<svg …>`; the source hash cut
 * to its first 12 characters; each diagnostic as its code and message, then `…` for its other
 * fields, and each check that did not run as its family and status. The test holds this of the real tools' answers equal to the demo's.
 */
export function excerpt(value) {
  const str = (s) => JSON.stringify(s);
  const field = (key, v) => {
    if (key === "source" && typeof v === "string") {
      const head = /^plan "[^"\n]*" \{/m.exec(v);
      return str(head ? `${head[0]} … }` : short(v));
    }
    if (key === "output" && typeof v === "string" && v.startsWith("<svg")) return str("<svg …>");
    if (key === "source_hash" && typeof v === "string") return str(`${v.slice(0, 12)}…`);
    if (key === "diagnostics" && Array.isArray(v))
      return v.length === 0
        ? "[]"
        : `[${v.map((d) => `{ "code": ${str(d.code)}, "message": ${str(d.message)}, … }`).join(", ")}]`;
    if (key === "skipped_checks" && Array.isArray(v))
      return `[${v.map((c) => `{ "family": ${str(c.family)}, "status": ${str(c.status)}, … }`).join(", ")}]`;
    if (typeof v === "string") return str(short(v));
    return JSON.stringify(v);
  };
  return `{ ${Object.entries(value)
    .map(([k, v]) => `${str(k)}: ${field(k, v)}`)
    .join(", ")} }`;
}

/** An `<img>`'s intrinsic size from a drawing's `viewBox`. */
function sizeOf(svg) {
  const box = viewBoxOf(svg);
  if (!box || !(box[2] > 0) || !(box[3] > 0)) return undefined;
  return { width: PICTURE_WIDTH, height: Math.round((PICTURE_WIDTH * box[3]) / box[2]) };
}

/** 1-based line and column of a UTF-16 offset (the editor's own count, `offsetToPosition`, plus one). */
function lineCol(text, offset) {
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, col: before[before.length - 1].length + 1 };
}

/** `source` with each edit (`{ span: { start, end }, newText }`) applied, the last first. */
function applyEdits(source, edits) {
  let out = source;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start))
    out = out.slice(0, e.span.start) + e.newText + out.slice(e.span.end);
  return out;
}

/**
 * The drawing as a rough pencil sketch: no text, no fills, every line one grey pencil stroke made a
 * little unsteady by an SVG turbulence filter. Every line is the compiler's; nothing is moved by hand.
 */
function sketch(svg, ink) {
  const defs =
    '<defs><filter id="demo-pencil" x="-5%" y="-5%" width="110%" height="110%">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.004" numOctaves="2" seed="7"/>' +
    '<feDisplacementMap in="SourceGraphic" scale="60"/></filter></defs>';
  const css =
    "svg>g{filter:url(#demo-pencil)}svg text{display:none}" +
    `svg :is(polygon,path,line,polyline,rect,circle,ellipse){fill:none!important;stroke:${ink}!important;stroke-width:14px!important;stroke-dasharray:none!important}`;
  return svg.replace(/(<svg\b[^>]*>)/, `$1${defs}<style>${css}</style>`);
}

/**
 * Every demo, ready for the component, and the files its pictures are served from.
 *
 * @param {string} repo the repository root
 * @param {{
 *   compile: (source: string, opts?: object) => { svg: string, diagnostics: Array<{ severity: string, code?: string, message: string, hints?: string[], span?: { start: number, end: number } }>, pages?: unknown[] },
 *   lint: (source: string) => Array<{ severity: string, code: string, message: string, hints?: string[], span?: { start: number, end: number } }>,
 *   lintAfterCompile: (source: string) => Array<{ severity: string, code: string, message: string }>,
 *   resolvePlan: (source: string) => { diagnostics: Array<{ severity: string }> },
 *   diagnosticToJson: (source: string, d: object, opts?: object) => object,
 *   diagnosticRule?: unknown,
 *   diagnosticOverprint?: unknown,
 *   codeActions: (source: string, span: { start: number, end: number }) => Array<{ title: string, isPreferred?: boolean, diagnostic: { code?: string }, edits: Array<{ span: { start: number, end: number }, newText: string }> }>,
 *   extractArchBlocks: (md: string) => Array<{ source: string, info: string }>,
 *   buildManifest: (version: string) => { invoke: string, commands: Array<{ name: string, flags: Array<{ flag: string, alias?: string }> }>, globalFlags: Array<{ flag: string, alias?: string }> },
 * }} core the compiler, as the caller has it built
 * @param {(argv: string[], cwd: string) => Promise<{ status: number | null, stdout: string, stderr: string, failure?: string }>} run
 *   runs the command-line tool with `argv` in the folder `cwd`; `failure` says why a run did not
 *   finish (a time-out, a signal, a process that would not start)
 * @param {typeof DEMOS} [table] the script (the tests plant broken ones)
 */
export async function demosPage(repo, core, run, table = DEMOS) {
  const {
    compile,
    lint,
    lintAfterCompile,
    resolvePlan,
    diagnosticToJson,
    codeActions,
    extractArchBlocks,
    buildManifest,
  } = core;
  const failures = [];
  const fail = (why) => failures.push(why);
  const read = (p) => readFileSync(join(repo, p), "utf8").replace(/\r\n/g, "\n");
  const files = {};
  const demos = {};
  const tools = mcpTools(repo);
  if (tools.length === 0) fail(`${MCP_TOOLS_FILE} lists no tools`);

  /** The drawing of `source` as `compile()` returns it, or a failure naming `what`. */
  const drawn = (source, what) => {
    const out = compile(source, { noCache: true });
    const err = out.diagnostics.find((d) => d.severity === "error");
    if (err || !out.svg) fail(`${what} does not compile: ${err ? `${err.code ?? ""} ${err.message}` : "no SVG"}`);
    return out;
  };
  /** Serve `svg` as `<key>.<part>.svg` and return the picture the component shows. */
  const picture = (key, part, svg, alt, what) => {
    const file = `${key}.${part}.svg`;
    if (files[file] !== undefined) fail(`${key}: two pictures are named ${file}`);
    files[file] = svg;
    const size = sizeOf(svg);
    if (!size) fail(`${what}: the drawing has no viewBox on its root`);
    if (!alt) fail(`${what}: no alt text`);
    return { src: `${DEMO_PICTURES}/${file}`, ...(size ?? { width: PICTURE_WIDTH, height: PICTURE_WIDTH }), alt };
  };
  /** How long each step waits, so the whole demo plays in at most MAX_PLAY_MS. */
  const timing = (steps) => ({
    steps,
    stepMs: Math.min(MAX_STEP_MS, Math.floor(MAX_PLAY_MS / Math.max(1, steps - 1))),
  });

  for (const d of table) {
    const { key } = d;
    if (!d.page?.startsWith("/")) fail(`${key}: no page of this site to play on`);

    if (d.turns) {
      // The chat: the draft (the plan without one line) and the plan as written.
      const source = read(d.plan);
      const lines = source.split("\n");
      const draft = lines.filter((l) => !l.trimStart().startsWith(d.drop)).join("\n");
      if (lines.length - draft.split("\n").length !== 1) fail(`${key}: \`${d.drop}\` is not one line of ${d.plan}`);
      const plans = { draft, fixed: source };
      const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
      const turns = [];
      let last;
      for (const [i, t] of d.turns.entries()) {
        if (!t.tool) {
          let text = t.text;
          if (text.includes("{message}")) {
            const m = last?.diagnostics?.[0]?.message;
            if (!m) fail(`${key}: turn ${i + 1} quotes a finding, but the call before it found nothing`);
            // A replacer function: the message is inserted as it is, `$&` and the like included.
            text = text.replace("{message}", () => m ?? "");
          }
          turns.push({ step: i, who: t.who, text });
          continue;
        }
        if (!tools.includes(t.tool)) fail(`${key}: the MCP servers serve no tool ${t.tool}`);
        const plan = plans[t.plan];
        if (plan === undefined) fail(`${key}: turn ${i + 1} sends no plan (draft or fixed)`);
        const args = { source: plan ?? "", ...(t.args ?? {}) };
        // The answer, as the tool builds it from the core (packages/mcp/src/tools.ts).
        let answer;
        if (t.tool === "compile") {
          const out = drawn(args.source, `${key}: the ${t.plan} plan`);
          const diagnostics = out.diagnostics.map((x) => diagnosticToJson(args.source, x));
          const checked = args.strict ? lintAfterCompile(args.source) : [];
          if (out.pages) fail(`${key}: the ${t.plan} plan has several storeys; the chat shows one drawing`);
          if (checked.length > 0 || (args.strict && diagnostics.length > 0))
            fail(`${key}: strict compile of the ${t.plan} plan reports ${checked.map((x) => x.code).join(", ")}`);
          answer = { ok: true, format: "svg", output: out.svg ?? "", diagnostics, source_hash: sha(args.source) };
        } else if (t.tool === "lint") {
          const errors = resolvePlan(args.source).diagnostics.filter((x) => x.severity === "error");
          if (errors.length > 0) fail(`${key}: the ${t.plan} plan does not resolve`);
          const opts = {
            rule: core.diagnosticRule,
            overprint: core.diagnosticOverprint,
            values: core.diagnosticValues,
          };
          const diagnostics = lint(args.source).map((x) => diagnosticToJson(args.source, x, opts));
          // The checks that did not fully run, each with its reasons once.
          const skipped = (core.lintReport(args.source).coverage?.families ?? [])
            .filter((f) => f.status !== "ran")
            .map(({ family, status, skipped: why = [] }) => ({
              family,
              status,
              skipped: [
                ...new Map(why.map((w) => [`${w.reason}|${w.why}`, { reason: w.reason, why: w.why }])).values(),
              ],
            }));
          answer = {
            ok: true,
            diagnostics,
            ...(skipped.length > 0 ? { skipped_checks: skipped } : {}),
            source_hash: sha(args.source),
          };
        } else fail(`${key}: the chat cannot show a ${t.tool} call`);
        const codes = (answer?.diagnostics ?? []).map((x) => x.code);
        const want = t.expect ?? [];
        if (codes.join(",") !== want.join(","))
          fail(
            `${key}: ${t.tool} on the ${t.plan} plan reports ${codes.join(", ") || "nothing"}, not ${want.join(", ") || "nothing"}`,
          );
        last = answer;
        const turn = {
          step: i,
          who: "tool",
          tool: t.tool,
          call: excerpt(args),
          answer: excerpt(answer ?? {}),
          ok: answer?.ok === true,
          findings: codes.length,
        };
        if (t.picture)
          turn.picture = picture(key, `${t.plan}`, answer?.output ?? "", t.picture, `${key} turn ${i + 1}`);
        turns.push(turn);
      }
      demos[key] = { key, label: d.label, page: d.page, kind: "chat", ...timing(d.turns.length), turns };
    } else if (d.mistake) {
      // The editor: the plan as typed, with one mistake; its problem, its quick fix and the plan after.
      const source = read(d.plan);
      const [from, to] = d.mistake;
      const at = source.indexOf(from);
      if (at < 0 || source.indexOf(from, at + 1) >= 0) fail(`${key}: \`${from}\` is not once in ${d.plan}`);
      const typed = source.slice(0, at) + to + source.slice(at + from.length);
      // What the extension publishes (lspDiagnostics): the compile's, then lint's.
      const problems = [...compile(typed, { noCache: true }).diagnostics, ...lintAfterCompile(typed)];
      const problem = problems[0];
      if (problems.length !== 1 || problem.code !== d.code)
        fail(
          `${key}: the typed plan has ${problems.map((p) => p.code).join(", ") || "no problem"}, not ${d.code} alone`,
        );
      const span = problem?.span;
      if (problem && !span) fail(`${key}: ${d.code} points at no text`);
      const action = span
        ? codeActions(typed, span)
            .filter((a) => a.diagnostic.code === d.code)
            .sort((a, b) => Number(b.isPreferred === true) - Number(a.isPreferred === true))[0]
        : undefined;
      if (!action) fail(`${key}: ${d.code} offers no quick fix`);
      const fixed = action ? applyEdits(typed, action.edits) : typed;
      if (fixed !== source) fail(`${key}: the quick fix does not give back ${d.plan} as written`);
      const left = [...compile(fixed, { noCache: true }).diagnostics, ...lintAfterCompile(fixed)];
      if (left.length > 0) fail(`${key}: after the quick fix, ${left.map((p) => p.code).join(", ")} remain`);
      const where = span ? lineCol(typed, span.start) : { line: 1, col: 1 };
      const end = span ? lineCol(typed, span.end) : where;
      if (end.line !== where.line) fail(`${key}: ${d.code} underlines more than one line`);
      const typedLines = typed.split("\n");
      const fixedLines = fixed.split("\n");
      if (typedLines.length !== fixedLines.length) fail(`${key}: the quick fix adds or removes a line`);
      const changed = typedLines.findIndex((l, i) => l !== fixedLines[i]);
      if (changed !== where.line - 1) fail(`${key}: the quick fix changes another line than the underlined one`);
      const name = d.plan.split("/").pop();
      // The editor does not draw .arch files: the drawing beside it is the command line's, and the demo says so,
      // naming a command the command-line tool has.
      const manifest = buildManifest("demo");
      if (!manifest.commands.some((c) => c.name === "compile"))
        fail(`${key}: the command-line tool has no command compile, which the drawing's caption names`);
      demos[key] = {
        key,
        label: d.label,
        page: d.page,
        kind: "editor",
        ...timing(4),
        // The mistake underlined, then listed, the quick fix offered, then applied. The drawing is
        // outside the editor and the same at every step: it does not answer the fix.
        at: { problem: 1, offer: 2, fixed: 3 },
        outside: {
          note: `Not shown in the editor. ${EDITOR_NO_ARCH_DRAWING}`,
          how: "ArchLang draws this from the fixed text when you run",
          command: `${manifest.invoke} compile ${name}`,
          rest: ", or in the preview of a Markdown file that holds the plan.",
        },
        file: name,
        lines: fixedLines.length > 0 && fixedLines[fixedLines.length - 1] === "" ? fixedLines.slice(0, -1) : fixedLines,
        mark: {
          line: where.line,
          col: where.col,
          start: where.col - 1,
          end: end.col - 1,
          typed: typedLines[where.line - 1] ?? "",
        },
        problem: {
          severity: problem?.severity ?? "error",
          code: problem?.code ?? "",
          // As the editor shows it: the message, then each hint as `help: …` (messageWithHints).
          message: problem ? [problem.message, ...(problem.hints ?? []).map((h) => `help: ${h}`)].join("\n") : "",
        },
        fix: { title: action?.title ?? "" },
        picture: picture(key, "plan", drawn(fixed, `${key}: the fixed plan`).svg ?? "", d.picture, key),
      };
    } else if (d.runs) {
      // The command line: each command run in an empty folder holding the plan.
      const source = read(d.plan);
      const file = d.plan.split("/").pop();
      const stem = file.replace(/\.arch$/, "");
      // The version only stamps the manifest; its commands and flags do not depend on it.
      const manifest = buildManifest("demo");
      const dir = mkdtempSync(join(tmpdir(), "archlang-demo-"));
      const runs = [];
      let drawing;
      try {
        writeFileSync(join(dir, file), source);
        for (const [i, argv0] of d.runs.entries()) {
          // Replacer functions: a file name is inserted as it is, `$&` and the like included.
          const argv = argv0.map((a) => a.replace("{file}", () => file).replace("{stem}", () => stem));
          const cmd = manifest.commands.find((c) => c.name === argv[0]);
          if (!cmd) fail(`${key}: the command-line tool has no command ${argv[0]}`);
          const flags = [...(cmd?.flags ?? []), ...manifest.globalFlags].flatMap((f) => [f.flag, f.alias]);
          for (const a of argv.slice(1).filter((x) => x.startsWith("-")))
            if (!flags.includes(a)) fail(`${key}: \`${manifest.invoke} ${argv[0]}\` has no flag ${a}`);
          const r = await run(argv, dir);
          // A run that did not finish (a time-out, a signal, a process that would not start).
          if (r.failure) fail(`${key}: \`${manifest.invoke} ${argv.join(" ")}\` did not finish: ${r.failure}`);
          else if (r.status !== 0)
            fail(`${key}: \`${manifest.invoke} ${argv.join(" ")}\` exits ${r.status}: ${r.stderr.trim()}`);
          if (r.stdout && r.stderr)
            fail(`${key}: \`${argv.join(" ")}\` writes to both streams; the order would be a guess`);
          const output = (r.stdout || r.stderr).replace(/\r\n/g, "\n").replace(/\n$/, "");
          if (output.includes(dir) || output.includes(repo) || /[A-Za-z]:\\|\/tmp\//.test(output))
            fail(`${key}: \`${argv.join(" ")}\` prints a path of this machine`);
          if (argv.includes("--json")) {
            try {
              const answer = JSON.parse(output);
              if (answer.ok !== true) fail(`${key}: \`${argv.join(" ")}\` does not answer ok`);
              // The demo shows a clean plan: a finding here means the plan is not the one it was.
              const codes = (answer.diagnostics ?? []).map((x) => x.code);
              if (codes.length > 0) fail(`${key}: \`${argv.join(" ")}\` reports ${codes.join(", ")}`);
            } catch {
              fail(`${key}: \`${argv.join(" ")}\` prints no JSON`);
            }
          }
          runs.push({ step: 2 * i + (i > 0 ? 1 : 0), command: `${manifest.invoke} ${argv.join(" ")}`, output });
          const out = argv.indexOf("-o");
          if (i === 0) {
            if (out < 0) fail(`${key}: the opening command writes no drawing (-o)`);
            else
              try {
                drawing = readFileSync(join(dir, argv[out + 1]), "utf8");
              } catch {
                fail(`${key}: \`${argv.join(" ")}\` wrote no ${argv[out + 1]}`);
              }
          }
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      // What the /features tile draws (finalSource) is compile()'s drawing: the file must be that.
      if (drawing !== undefined && drawing !== drawn(source, `${key}: ${d.plan}`).svg)
        fail(`${key}: the drawing the command wrote is not compile()'s`);
      demos[key] = {
        key,
        label: d.label,
        page: d.page,
        kind: "cli",
        ...timing(2 * runs.length + 1),
        // Each command, then its output a step later; the drawing appears after the one that wrote it.
        runs: runs.map((r) => ({ ...r, outputStep: r.step + 1 })),
        drawingStep: 2,
        picture: picture(key, "plan", drawing ?? "", d.picture, key),
      };
    } else if (d.doc) {
      // From a picture: the page's worked example, its sketch and its drawing.
      const md = read(d.doc);
      if (!md.includes(d.says)) fail(`${key}: ${d.doc} no longer says "${d.says}"`);
      const source = pagePlan(md, extractArchBlocks);
      if (source === undefined) fail(`${key}: ${d.doc} has no single arch fence`);
      const plan = source ?? "";
      const found = lint(plan);
      if (found.length > 0) fail(`${key}: ${d.doc}'s plan has findings: ${found.map((x) => x.code).join(", ")}`);
      const { svg = "" } = drawn(plan, `${key}: ${d.doc}'s plan`);
      const lines = compile(plan, { noCache: true, drawingOnly: true }).svg ?? "";
      const ink = token(read(STYLE), "ink-muted");
      demos[key] = {
        key,
        label: d.label,
        page: d.page,
        kind: "image",
        ...timing(1),
        start: picture(key, "sketch", sketch(lines, ink), d.start, `${key} sketch`),
        between: d.between,
        end: picture(key, "plan", svg, d.end, `${key} plan`),
        captions: IMAGE_CAPTIONS,
      };
    } else fail(`${key}: unknown demo ${JSON.stringify(Object.keys(d))}`);
  }
  for (const d of Object.values(demos)) {
    if (d.stepMs * (d.steps - 1) > MAX_PLAY_MS) fail(`${d.key}: plays longer than ${MAX_PLAY_MS} ms`);
    // What the demo is, under it and in the Markdown copy: a simulation, or the picture tile's still.
    d.note = NOTE[d.kind];
  }
  if (failures.length > 0) throw new Error(`demos: ${failures.join("; ")}`);
  return { files, demos };
}

/**
 * A demo as plain text, for a page's Markdown copy: what it shows, in order, with the label that
 * says it is a demo. Code and tool output go in fences.
 */
export function demoMarkdown(d) {
  const img = (p) => `![${p.alt}](${p.src})`;
  const fence = (lang, body) => `\`\`\`${lang}\n${body}\n\`\`\``;
  const head = `**Demo: ${d.label.toLowerCase()}.** ${d.note}`;
  if (d.kind === "chat")
    return [
      head,
      ...d.turns.map((t) =>
        t.who === "tool"
          ? [
              `The assistant calls the ArchLang tool \`${t.tool}\`:`,
              fence("json", `${t.call}\n${t.answer}`),
              ...(t.picture ? [img(t.picture)] : []),
            ].join("\n\n")
          : `**${t.who === "person" ? "You" : "Assistant"}:** ${t.text}`,
      ),
    ].join("\n\n");
  if (d.kind === "editor")
    return [
      head,
      `In \`${d.file}\`, line ${d.mark.line} reads \`${d.mark.typed.trim()}\`, and the editor underlines it:`,
      fence("text", `${d.problem.severity} ${d.problem.code}, line ${d.mark.line}: ${d.problem.message}`),
      `Quick fix: ${d.fix.title}. The text after it:`,
      fence("arch", d.lines.join("\n")),
      "No problems left.",
      `${d.outside.note} ${d.outside.how} \`${d.outside.command}\`${d.outside.rest}`,
      img(d.picture),
    ].join("\n\n");
  if (d.kind === "cli")
    return [head, fence("console", d.runs.map((r) => `$ ${r.command}\n${r.output}`).join("\n")), img(d.picture)].join(
      "\n\n",
    );
  return [head, `${d.captions.start}:`, img(d.start), d.between, `${d.captions.end}:`, img(d.end)].join("\n\n");
}
