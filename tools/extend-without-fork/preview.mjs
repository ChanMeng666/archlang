// Copy beside survey_marker.mjs and node_modules. Run once per save.
import { createHash, randomUUID } from "node:crypto";
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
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
async function locked(output, act, publishedWarning) {
  const lock = `${output}.lock`;
  // Waiting for a writer does not spend the retries for a transient Windows refusal.
  let waits = 0;
  let refusals = 0;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (e) {
      if (e.code === "EPERM" && refusals < 20) {
        refusals++;
        await delay(10);
        continue;
      }
      if (e.code !== "EEXIST") throw e;
      // A killed run, or one that could not remove it, leaves the lock. Name it rather than wait forever.
      if (waits === 200) throw new Error(`${lock} is still there. If no other preview is running, remove it.`);
      waits++;
      await delay(10);
    }
  }
  let result;
  let failed;
  try {
    result = await act();
  } catch (e) {
    failed = e;
  }
  // Another program can hold the folder for a moment, on Windows above all.
  for (let i = 0; ; i++) {
    try {
      rmdirSync(lock);
      break;
    } catch (e) {
      if (e.code === "ENOENT") break;
      if (i === 20) {
        const warning = `${lock} could not be removed (${e.code}). Remove it before the next run.`;
        if (result === true && publishedWarning) publishedWarning(warning);
        else failed ??= new Error(warning);
        break;
      }
      await delay(10);
    }
  }
  if (failed) throw failed;
  return result;
}

// Call it under the lock. The file is written there too, so any other one like it belongs to a run that was killed.
async function put(output, svg, current) {
  const name = basename(output);
  if (current && !current()) throw new Error("Superseded or input changed");
  for (const f of readdirSync(dirname(output))) {
    if (!f.startsWith(name + ".") || !/^[0-9a-f-]{36}\.tmp$/.test(f.slice(name.length + 1))) continue;
    try {
      unlinkSync(join(dirname(output), f));
    } catch {}
  }
  const temp = `${output}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, svg, { flag: "wx" });
    // On Windows even a reader can briefly prevent replacement. Keep the lock
    // throughout and never install a drawing after the ticket or input changed.
    for (let i = 0; ; i++) {
      if (current && !current()) throw new Error("Superseded or input changed");
      try {
        renameSync(temp, output);
        return true;
      } catch (e) {
        if (e.code !== "EPERM") throw e;
        if (current && !current()) throw new Error("Superseded or input changed");
        if (i === 20) throw e;
        await delay(10);
      }
    }
  } catch (e) {
    try {
      unlinkSync(temp);
    } catch {}
    throw e;
  }
}

const text = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

// Without the lock, take away only the drawing this run found (`old`). Moving it aside first
// means that a card another run puts there meanwhile is seen, and given back.
function retire(output, old) {
  if (old === undefined || text(output) !== old) return;
  const aside = `${output}.${randomUUID()}.aside`;
  renameSync(output, aside);
  try {
    if (text(aside) !== old) {
      // Neither restore may overwrite a still newer ticket. Prefer an atomic
      // link on the same volume, with an exclusive copy on filesystems without links.
      try {
        linkSync(aside, output);
      } catch (e) {
        if (e.code !== "EEXIST") copyFileSync(aside, output, constants.COPYFILE_EXCL);
      }
    }
  } catch (e) {
    if (e.code !== "EEXIST") throw new Error(`Could not restore another run's preview from ${aside}: ${e.code}`);
  }
  unlinkSync(aside);
}

const existing = (file) => {
  try {
    return revision(file);
  } catch {
    return undefined;
  }
};

// Put the "no preview" card in place of the previous drawing, or at least take that drawing away.
async function claim(output, card) {
  const old = text(output);
  const was = existing(output);
  let entered = false;
  try {
    await locked(output, async () => {
      entered = true;
      try {
        await put(output, card);
      } catch (e) {
        if (existsSync(output)) unlinkSync(output);
        throw e;
      }
    });
  } catch (error) {
    let e = error;
    try {
      if (!entered) retire(output, old);
    } catch (recovery) {
      e = new Error(`${String(e)} ${String(recovery)}`);
    }
    // The same file, whether or not this run may read it.
    const left = was !== undefined && existing(output) === was && text(output) === old;
    throw left ? new Error(`${String(e)} The previous drawing is STILL in ${output}. Delete it by hand.`) : e;
  }
}

// Catch a save during compilation even before the author starts another run.
function revision(file) {
  const s = statSync(file, { bigint: true });
  return `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
}

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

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
    await claim(output, pending);
    io.log(JSON.stringify({ run, input, output, ...host() }));
    const start = revision(input);
    const bytes = readFileSync(input);
    const sha256 = digest(bytes);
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
    // The bytes too: a FAT drive counts time in steps of 2 seconds, so a save of the same length can keep the revision.
    const current = () =>
      text(output) === pending && revision(input) === start && digest(readFileSync(input)) === sha256;
    await locked(
      output,
      () => put(output, stamped, current),
      (warning) => io.error(`${run} published, but ${warning}`),
    );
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
