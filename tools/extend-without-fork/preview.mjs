// Copy beside survey_marker.mjs and node_modules. Run once per save.
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(import.meta.url);
const real = realpathSync.native;
function installedHost() {
  const resolved = real(fileURLToPath(import.meta.resolve("@chanmeng666/archlang")));
  const modules = join(dirname(real(script)), "node_modules");
  const root = real(join(modules, "@chanmeng666", "archlang"));
  if (real(modules) !== modules || !root.startsWith(modules + sep) || !resolved.startsWith(root + sep))
    throw new Error(`Expected a local install in ${modules}, resolved ${resolved}`);
  return { resolved, version: JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version };
}

// Both claiming and publishing take the same short lock. Checking a ticket and
// then renaming without it lets a newer claim slip between the two operations.
async function replace(output, svg, current = () => true) {
  const temp = `${output}.${randomUUID()}.tmp`;
  const lock = `${output}.lock`;
  writeFileSync(temp, svg, { flag: "wx" });
  let moved = false;
  try {
    for (let i = 0; ; i++) {
      try {
        mkdirSync(lock);
        break;
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
        // A killed run can leave the lock behind. Say where it is rather than wait forever.
        if (i === 200) throw new Error(`${lock} is still there. If no other preview is running, remove it.`);
        await delay(10);
      }
    }
    try {
      if (!current()) return false;
      renameSync(temp, output);
      moved = true;
      return true;
    } finally {
      rmdirSync(lock);
    }
  } finally {
    if (!moved) unlinkSync(temp);
  }
}

// Catch a save during compilation even before the author starts another run.
function revision(file) {
  const s = statSync(file, { bigint: true });
  return `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
}

// Load the author's trusted code only after retiring the previous drawing.
async function draw(source) {
  const { compileWithMarkers } = await import("./survey_marker.mjs");
  return compileWithMarkers(source);
}

export async function preview(file, { host = installedHost, compile = draw, io = console } = {}) {
  const input = resolve(file);
  const output = input + ".preview.svg";
  const run = randomUUID();
  const pending = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="70">
<text x="10" y="25">No current preview</text><text x="10" y="50">Run ${run}</text></svg>`;
  try {
    try {
      await replace(output, pending);
    } catch (e) {
      // Without the card, at least take the previous drawing away.
      try {
        unlinkSync(output);
      } catch {}
      throw e;
    }
    io.log(JSON.stringify({ run, input, output, ...host() }));
    const start = revision(input);
    const bytes = readFileSync(input);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    io.log(JSON.stringify({ run, bytes: bytes.length, sha256 }));
    const source = bytes.toString("utf8");
    const { diagnostics, svg } = await compile(source);
    const { formatDiagnostic } = await import("@chanmeng666/archlang");
    for (const d of diagnostics) {
      const span = d.span ? `[${d.span.start},${d.span.end})` : "no span";
      io.error(`${run} ${span} ${formatDiagnostic(source, d)}`);
    }
    if (!svg || diagnostics.some((d) => d.severity === "error")) throw new Error("Compilation failed");
    const stamped = `${svg}\n<!-- run ${run} sha256 ${sha256} -->\n`;
    const current = () => readFileSync(output, "utf8") === pending && revision(input) === start;
    if (!(await replace(output, stamped, current))) throw new Error("Superseded or input changed");
    io.log(`${run} wrote ${output}`);
    return 0;
  } catch (e) {
    io.error(`${run} no preview for this run of ${input}. Disregard any earlier SVG. ${String(e)}`);
    return 1;
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && real(process.argv[1]) === real(script)) {
  if (process.argv.length !== 3) {
    console.error("usage: node preview.mjs <plan.arch>");
    process.exitCode = 2;
  } else {
    process.exitCode = await preview(process.argv[2]);
  }
}
