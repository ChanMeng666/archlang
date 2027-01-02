/** A drawing that travels with its sources (AF148): what was cleared arrives byte for byte, redraws the same files in a new process with no network and takes the next edit as agreed. Each quiet swap is named. */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, expect, it } from "vitest";
import { compile, toDxf } from "../src/index.js";
import { sha256 } from "./helpers/digest.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
// @ts-expect-error plain Node example outside the TypeScript program
import * as tool from "../tools/editor-host/interchange/source-set.mjs";

const { badPath, handTo, main, pack, receive, write } = tool;
type Json = any;
const installed = JSON.parse(readFileSync("package.json", "utf8")).version;
const example = (name: string) =>
  readFileSync(`tools/editor-host/interchange/${name}`, "utf8").replaceAll("\r\n", "\n");
const roboto = readFileSync("assets/fonts/Roboto-Regular.ttf");

const base = mkdtempSync(join(tmpdir(), "source-set-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
let made = 0;
const fresh = () => join(base, `f${++made}`);
const project = (files: Record<string, string | Buffer>) => {
  const dir = fresh();
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
};
const swap = (source: string, from: string, to: string) => {
  expect(source.split(from).length, from).toBe(2);
  return source.replace(from, to);
};

// One file, and a plan that reaches its desk through two levels of import.
const single = example("centred.arch");
const nested = {
  "plan.arch": swap(
    example("room-centred.arch"),
    "  scale 1:50\n",
    '  scale 1:50\n  import "lib/study.arch": study_desk\n',
  ).replace(/\}\s*$/, "  place study_desk() as desk at (1000,2500)\n}\n"),
  "lib/study.arch": `plan "Study" {\n  units mm\n  import "../parts/table.arch": table\n  component study_desk() {\n    table(1400)\n  }\n}\n`,
  "parts/table.arch": `plan "Table" {\r\n  units mm\r\n  component table(w) {\r\n    furniture desk at (0,0) size w x 700\r\n  }\r\n}\r\n`,
};
const release = (more: object = {}) => ({
  entry: "plan.arch",
  sources: ["plan.arch"],
  comments: false,
  levels: [],
  resources: [],
  font: null,
  options: {},
  products: ["svg", "dxf"],
  next: { width: 8000 },
  ...more,
});
const nestedRelease = release({
  sources: Object.keys(nested),
  resources: ["brief.json"],
  font: "fonts/face.ttf",
  products: ["svg", "dxf", "pdf"],
});
const nestedProject = { ...nested, "brief.json": '{"width":8000}\n', "fonts/face.ttf": roboto };

/** Pack a project, write the set and take the project away. */
async function sent(files: Record<string, string | Buffer>, given: object) {
  const from = project(files);
  const set = await pack(from, given, { installed });
  const folder = fresh();
  write(folder, set);
  rmSync(from, { recursive: true });
  return { ...set, folder };
}
const whole = await sent(nestedProject, nestedRelease);
const copy = (from = whole.folder) => {
  const to = fresh();
  cpSync(from, to, { recursive: true });
  return to;
};
/** Change the set, then work out every digest and size in its list again, as a careful forger would. */
function forge(change: (folder: string, list: Json) => void, from = whole.folder) {
  const folder = copy(from);
  const list = JSON.parse(readFileSync(join(folder, "set.json"), "utf8"));
  change(folder, list);
  for (const row of list.files)
    if (!badPath(row.path) && existsSync(join(folder, row.path))) {
      const bytes = readFileSync(join(folder, row.path));
      Object.assign(row, { size: bytes.length, digest: sha256(bytes) });
    }
  writeFileSync(join(folder, "set.json"), JSON.stringify(list));
  return folder;
}
const edit = (folder: string, path: string, change: (text: string) => string) =>
  writeFileSync(join(folder, path), change(readFileSync(join(folder, path), "utf8")));
const look = (folder: string, order: Json = whole.order) => receive(folder, order, { installed });
const answers = (r: Json) => [r.answer, r.sources.status, r.redraw.status, r.nextEdit.status];
const product = (r: Json, path: string) => r.redraw.products.find((p: Json) => p.path === path);

it("takes a single file and its next edit across", async () => {
  const set = await sent({ "plan.arch": single }, release());
  const report = await look(set.folder, set.order);
  expect(answers(report)).toEqual(["complete", "yes", "yes", "yes"]);
  expect(report.findings).toEqual([]);
  expect(readFileSync(join(set.folder, "plan.arch"), "utf8")).toBe(single);
  // By hand: the room is 6000 wide and W1 is centred. East to 8000 gives 4000, west to -2000 gives 2000.
  expect(report.nextEdit.openings).toEqual([
    { id: "W1", side: "east", agreed: [4000, 0], got: [4000, 0], status: "yes" },
    { id: "W1", side: "west", agreed: [2000, 0], got: [2000, 0], status: "yes" },
  ]);
});

it("brings back every source of a nested import byte for byte, and nothing that was not cleared", async () => {
  const files = { ...nestedProject, "private.arch": 'plan "Private" {\n}\n' };
  const set = await sent(files, { ...nestedRelease, sources: [...nestedRelease.sources, "private.arch"] });
  for (const [path, body] of Object.entries(nestedProject))
    expect(readFileSync(join(set.folder, path)).equals(Buffer.from(body)), path).toBe(true);
  const list = readFileSync(join(set.folder, "set.json"), "utf8");
  expect(JSON.parse(list).files.map((f: Json) => [f.use, f.path])).toEqual([
    ["source", "plan.arch"],
    ["source", "lib/study.arch"],
    ["source", "parts/table.arch"],
    ["resource", "brief.json"],
    ["font", "fonts/face.ttf"],
    ["product", "drawing.svg"],
    ["product", "drawing.dxf"],
    ["product", "drawing.pdf"],
  ]);
  // Cleared, and the plan does not import it: it stays at home and the sender is told.
  expect(set.unused).toEqual(["private.arch"]);
  expect(existsSync(join(set.folder, "private.arch"))).toBe(false);
  expect(answers(await look(set.folder, set.order))).toEqual(["complete", "yes", "yes", "yes"]);
});

// The source loader, so that the second process needs no build.
const loader = ["--import", new URL("./helpers/editor-host-source.mjs", import.meta.url).href];
// Loaded first: the process stops at the first connection or name lookup, or if a variable came along.
const offline = `import net from "node:net"; import dns from "node:dns";
if (process.env.SOURCE_SET_SECRET) process.exit(3);
const stop = () => process.exit(4);
const connect = net.Socket.prototype.connect;
// tsx talks to itself over a local pipe, which has a path and no host.
net.Socket.prototype.connect = function (...args) {
  const [to] = Array.isArray(args[0]) ? args[0] : args;
  return to?.path ? connect.apply(this, args) : stop();
};
dns.lookup = stop; globalThis.fetch = stop;`;
const sealed = ["--import", `data:text/javascript,${encodeURIComponent(offline)}`];

it.each(["one file", "two levels of import"])(
  "replays %s in a new process without network or project",
  async (name) => {
    await settleWorkerRpc();
    const set = name === "one file" ? await sent({ "plan.arch": single }, release()) : whole;
    const cwd = fresh();
    mkdirSync(cwd);
    process.env.SOURCE_SET_SECRET = "ours";
    try {
      // tsx is found from here, so its loader goes in as a file.
      const execArgv = [
        ...sealed,
        "--import",
        pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href,
        ...loader,
      ];
      const report = handTo(set.folder, set.order, { cwd, execArgv });
      expect(report.answer, JSON.stringify(report)).toBe("complete");
      expect(report).toEqual(await look(set.folder, set.order));
      expect(readdirSync(cwd)).toEqual([]);
    } finally {
      delete process.env.SOURCE_SET_SECRET;
    }
  },
  30_000,
);

it("would notice a network call or a variable that came along", () => {
  // In one module with the seal: Node 18 loads several `--import`s side by side, so a second one could run first.
  const code = `${offline}\nnet.connect(9, "127.0.0.1"); await new Promise(() => {});`;
  const probe = ["--import", `data:text/javascript,${encodeURIComponent(code)}`];
  expect(handTo(whole.folder, whole.order, { execArgv: probe })).toMatchObject({ found: 4 });
  const env = { ...process.env, SOURCE_SET_SECRET: "ours" };
  expect(spawnSync(process.execPath, [...sealed, "-e", "0"], { env }).status).toBe(3);
}, 30_000);

it("names another source that draws the same sheet", async () => {
  // AF146's pair: centred, and 3000 from the west end. Every drawing stays the same.
  const folder = forge((dir) => edit(dir, "plan.arch", (s) => swap(s, "at center", "at 3000 from start")));
  const report = await look(folder);
  expect(answers(report)).toEqual(["refused", "no", "yes", "no"]);
  expect(report.findings).toEqual([{ code: "differs-from-order", path: "plan.arch", use: "source", listAgrees: true }]);
  expect(report.nextEdit.openings).toEqual([
    { id: "W1", side: "east", agreed: [4000, 0], got: [3000, 0], status: "no" },
    { id: "W1", side: "west", agreed: [2000, 0], got: [1000, 0], status: "no" },
  ]);
});

it("names a source that differs only in its line ends", async () => {
  const report = await look(forge((dir) => edit(dir, "parts/table.arch", (s) => s.replaceAll("\r\n", "\n"))));
  expect(answers(report)).toEqual(["refused", "no", "yes", "yes"]);
  expect(report.findings).toMatchObject([{ code: "differs-from-order", path: "parts/table.arch" }]);
});

it("names a module left out at either level, also when the list leaves it out too", async () => {
  for (const path of ["lib/study.arch", "parts/table.arch"]) {
    const report = await look(forge((dir) => rmSync(join(dir, path))));
    expect(answers(report)).toEqual(["refused", "no", "unknown", "unknown"]);
    expect(report.findings).toEqual([{ code: "missing", path, use: "source" }]);
    const quiet = await look(
      forge((dir, list) => {
        rmSync(join(dir, path));
        list.files = list.files.filter((f: Json) => f.path !== path);
      }),
    );
    expect(quiet.findings).toEqual([
      { code: "not-listed", path, use: "source" },
      { code: "missing", path, use: "source" },
    ]);
  }
});

it("names a module the swapped entry asks for and nobody sent", async () => {
  for (const [spec, code, path] of [
    ["lib/other.arch", "module-missing", "lib/other.arch"],
    ["../outside.arch", "path-leaves-folder", "../outside.arch"],
  ] as const) {
    const report = await look(forge((dir) => edit(dir, "plan.arch", (s) => swap(s, "lib/study.arch", spec))));
    expect(report.findings).toContainEqual({ code, path, use: "source" });
    expect(answers(report)).toEqual(["refused", "no", "unknown", "unknown"]);
  }
});

/** The same face with every letter set wider, which moves text in the PDF. */
function wider(font: Buffer) {
  const out = Buffer.from(font);
  const table = (tag: string) => {
    for (let i = 0; i < out.readUInt16BE(4); i++)
      if (out.toString("latin1", 12 + i * 16, 16 + i * 16) === tag) return out.readUInt32BE(20 + i * 16);
    throw new Error(tag);
  };
  const [hmtx, count] = [table("hmtx"), out.readUInt16BE(table("hhea") + 34)];
  for (let i = 0; i < count; i++) out.writeUInt16BE(out.readUInt16BE(hmtx + i * 4) + 200, hmtx + i * 4);
  return out;
}

it("names a changed font, and the one drawing that holds it", async () => {
  const report = await look(forge((dir) => writeFileSync(join(dir, "fonts/face.ttf"), wider(roboto))));
  expect(answers(report)).toEqual(["refused", "no", "no", "yes"]);
  expect(report.findings).toMatchObject([{ code: "differs-from-order", path: "fonts/face.ttf", use: "font" }]);
  expect(report.redraw.products).toEqual([
    { path: "drawing.svg", status: "same" },
    { path: "drawing.dxf", status: "same" },
    { path: "drawing.pdf", status: "different" },
  ]);
  const gone = await look(forge((dir) => rmSync(join(dir, "fonts/face.ttf"))));
  expect(gone.findings).toEqual([{ code: "missing", path: "fonts/face.ttf", use: "font" }]);
  expect(product(gone, "drawing.pdf")).toMatchObject({ status: "not run", reason: "the font is missing" });
});

const storeys = `plan "House" {
  units mm
  level 1 "Ground" {
    room id=hall at (0,0) size 4000x3000 label "Hall"
  }
  level 2 "Attic" {
    room id=loft at (0,0) size 5000x3000 label "Loft"
  }
}
`;

it("names a drawing of another storey, by its bytes or by its label", async () => {
  const set = await sent({ "plan.arch": storeys }, release({ levels: [1, 2] }));
  const good = await look(set.folder, set.order);
  // AF146 reads one storey, so the next edit of this plan is left open and not called good.
  expect(answers(good)).toEqual(["unknown", "yes", "yes", "unknown"]);
  expect(good.nextEdit.reason).toMatch(/one storey/);
  const other = await look(
    forge((dir) => cpSync(join(dir, "drawing.L1.dxf"), join(dir, "drawing.L2.dxf")), set.folder),
    set.order,
  );
  expect(other.findings).toMatchObject([{ code: "differs-from-order", path: "drawing.L2.dxf", use: "product" }]);
  expect(other.sources.status).toBe("yes");
  expect(product(other, "drawing.L2.dxf")).toEqual({ path: "drawing.L2.dxf", status: "different", level: 2, shows: 1 });
  const label = await look(
    forge((_dir, list) => (list.files.find((f: Json) => f.path === "drawing.L2.dxf").level = 1), set.folder),
    set.order,
  );
  expect(label.findings).toEqual([{ code: "wrong-storey", path: "drawing.L2.dxf", use: "product", level: 2 }]);
});

it("names a DXF changed after the fact although the set agrees with itself", async () => {
  const folder = forge((dir) => edit(dir, "drawing.dxf", (s) => s.replace("Studio", "Studlo")));
  const report = await look(folder);
  expect(answers(report)).toEqual(["refused", "yes", "no", "yes"]);
  expect(report.findings).toEqual([
    { code: "differs-from-order", path: "drawing.dxf", use: "product", listAgrees: true },
  ]);
  expect(product(report, "drawing.dxf").status).toBe("different");
  expect(product(report, "drawing.svg").status).toBe("same");
});

it("opens nothing when a path is listed twice, in any spelling", async () => {
  for (const path of ["plan.arch", "Plan.ARCH", "LIB/study.arch", "set.json"]) {
    const report = await look(forge((_dir, list) => list.files.push({ path, use: "source" })));
    expect(report.findings).toEqual([{ code: "path-twice", path }]);
    expect(answers(report)).toEqual(["refused", "unknown", "unknown", "unknown"]);
  }
  // One letter written two ways.
  const both = ["caf\u00e9.json", "cafe\u0301.json"];
  const report = await look(forge((_dir, list) => list.files.push(...both.map((path) => ({ path, use: "resource" })))));
  expect(report.findings).toEqual([{ code: "path-twice", path: both[1] }]);
});

it("opens nothing when a path leaves the folder or means another file elsewhere", async () => {
  for (const [path, code] of [
    ["../plan.arch", "path-leaves-folder"],
    ["lib/../../plan.arch", "path-leaves-folder"],
    ["/etc/hostname", "path-leaves-folder"],
    ["C:\\plan.arch", "path-leaves-folder"],
    ["..\\plan.arch", "path-leaves-folder"],
    ["lib\\study.arch", "path-not-plain"],
    ["./plan.arch", "path-not-plain"],
    ["lib//study.arch", "path-not-plain"],
    ["plan.arch:note", "path-not-plain"],
    ["plan.arch.", "path-not-plain"],
    ["nul.arch", "path-not-plain"],
    ["", "path-not-plain"],
    [7, "path-not-plain"],
  ] as const) {
    const report = await look(forge((_dir, list) => list.files.push({ path, use: "source" })));
    expect(report.findings, String(path)).toEqual([{ code, path: String(path) }]);
    expect(report.sources.status).toBe("unknown");
  }
  for (const path of ["图/平面图.arch", "a b/c-1.arch", "..a.arch"]) expect(badPath(path), path).toBe(null);
});

// A Windows account may make no links.
it.skipIf(process.platform === "win32")("follows no link out of the folder", async () => {
  const outside = project({ "study.arch": nested["lib/study.arch"] });
  const file = forge((dir) => {
    rmSync(join(dir, "lib/study.arch"));
    symlinkSync(join(outside, "study.arch"), join(dir, "lib/study.arch"));
  });
  const folder = forge((dir) => {
    rmSync(join(dir, "lib"), { recursive: true });
    symlinkSync(outside, join(dir, "lib"));
  });
  for (const [dir, path] of [
    [file, "lib/study.arch"],
    [folder, "lib"],
  ] as const) {
    const report = await look(dir);
    expect(report.findings).toContainEqual({ code: "link", path });
    expect(answers(report)).toEqual(["refused", "no", "unknown", "unknown"]);
  }
});

it("names a file nobody listed and one the order does not know", async () => {
  const extra = await look(forge((dir) => writeFileSync(join(dir, "lib/notes.txt"), "for us only")));
  expect(extra.findings).toEqual([{ code: "file-not-listed", path: "lib/notes.txt" }]);
  const listed = await look(
    forge((dir, list) => {
      writeFileSync(join(dir, "extra.json"), "{}");
      list.files.push({ path: "extra.json", use: "resource" });
    }),
  );
  expect(listed.findings).toEqual([{ code: "not-in-order", path: "extra.json" }]);
  expect(listed.answer).toBe("refused");
});

it("names a list that tells of another tool, entry, option or gap", async () => {
  for (const [change, code] of [
    [{ tool: "0.0.1" }, "wrong-tool"],
    [{ entry: "lib/study.arch" }, "wrong-entry"],
    [{ options: { drawingOnly: true } }, "wrong-options"],
    [{ withheld: [{ use: "source", reason: "comments" }] }, "gaps-changed"],
  ] as const) {
    const report = await look(forge((_dir, list) => Object.assign(list, change)));
    expect(report.findings).toEqual([{ code, path: "set.json" }]);
    // The order decides what is drawn, so the rest still holds.
    expect(answers(report)).toEqual(["refused", "yes", "yes", "yes"]);
  }
  const use = await look(forge((_dir, list) => (list.files[0].use = "resource")));
  expect(use.findings).toEqual([{ code: "wrong-use", path: "plan.arch", use: "source" }]);
  for (const text of ["", "[]", "null", "[".repeat(50_000)]) {
    const folder = copy();
    writeFileSync(join(folder, "set.json"), text);
    expect((await look(folder)).findings).toEqual([{ code: "list-unreadable", path: "set.json" }]);
  }
});

it("does not redraw with another version and does not call that a difference", async () => {
  const report = await receive(whole.folder, whole.order, { installed: "0.0.1" });
  expect(answers(report)).toEqual(["unknown", "yes", "unknown", "yes"]);
  expect(report.redraw.products[0].reason).toContain("0.0.1");
  // Another zlib excuses a PDF alone.
  const order = { ...whole.order, zlib: "0" };
  const list = (_dir: string, l: Json) => (l.zlib = "0");
  expect((await look(forge(list), order)).answer).toBe("complete");
  const pdf = forge((dir, l) => {
    list(dir, l);
    writeFileSync(join(dir, "drawing.pdf"), "%PDF-1.3\n");
  });
  const changed = await look(pdf, order);
  expect(product(changed, "drawing.pdf").status).toBe("not run");
  expect(changed.answer).toBe("refused");
});

it("draws with the options it was cleared for", async () => {
  const set = await sent({ "plan.arch": single }, release({ options: { width: 900, drawingOnly: true } }));
  const svg = readFileSync(join(set.folder, "drawing.svg"), "utf8");
  expect(svg).toBe(compile(single, { width: 900, drawingOnly: true }).svg);
  expect(svg).not.toBe(compile(single).svg);
  expect((await look(set.folder, set.order)).answer).toBe("complete");
});

// ---- What was not cleared ----

/** Every byte of a set and of its order. */
const everything = (set: Json) =>
  Buffer.concat([...set.files.values(), Buffer.from(JSON.stringify([set.list, set.order]))]).toString("utf8");

it("holds back every source when one has a comment nobody cleared, and hands over the drawing", async () => {
  const secret = "# the owner sells in May";
  for (const path of ["plan.arch", "parts/table.arch"]) {
    const files = {
      ...nestedProject,
      [path]: nested[path as keyof typeof nested].replace("units mm", `units mm ${secret}`),
    };
    const set = await sent(files, nestedRelease);
    expect(set.stopped).toEqual([{ path, reason: "comments", count: 1, line: 2 }]);
    const text = everything(set);
    for (const word of ["sells in May", "study.arch", "table.arch", "plan.arch"]) expect(text).not.toContain(word);
    expect([...set.files.keys()]).toEqual([
      "brief.json",
      "fonts/face.ttf",
      "drawing.svg",
      "drawing.dxf",
      "drawing.pdf",
    ]);
    expect(set.list.withheld).toEqual([{ use: "source", reason: "comments" }]);
    const report = await look(set.folder, set.order);
    expect(answers(report)).toEqual(["drawings only", "unknown", "unknown", "unknown"]);
    expect(report.withheld).toEqual(set.list.withheld);
    // A changed drawing is still found.
    const forged = forge((dir) => edit(dir, "drawing.dxf", (s) => s.replace("Studio", "Studlo")), set.folder);
    const changed = await look(forged, set.order);
    expect(changed.answer).toBe("refused");
    expect(changed.findings).toMatchObject([{ code: "differs-from-order", path: "drawing.dxf" }]);
    // The same file with the comment cleared travels whole.
    const cleared = await sent(files, { ...nestedRelease, comments: true });
    expect(readFileSync(join(cleared.folder, path), "utf8")).toContain(secret);
    expect((await look(cleared.folder, cleared.order)).answer).toBe("complete");
  }
  // A "#" inside a label is no comment.
  const label = await pack(project({ "plan.arch": swap(single, '"Studio P1"', '"Studio #1"') }), release(), {
    installed,
  });
  expect(label.stopped).toEqual([]);
});

it("holds back a storey nobody cleared, with the source that has it", async () => {
  const set = await sent({ "plan.arch": storeys }, release({ levels: [1] }));
  expect(set.stopped).toEqual([{ path: "plan.arch", reason: "levels", levels: [2] }]);
  expect([...set.files.keys()]).toEqual(["drawing.L1.svg", "drawing.L1.dxf"]);
  const text = everything(set);
  for (const word of ["Loft", "Attic", "5000"]) expect(text).not.toContain(word);
  const page = compile(storeys).pages!.find((p) => p.level === 1)!;
  expect(readFileSync(join(set.folder, "drawing.L1.dxf"), "utf8")).toBe(toDxf(page.scene));
  expect(answers(await look(set.folder, set.order))).toEqual(["drawings only", "unknown", "unknown", "unknown"]);
});

it("holds back the sources when an imported file was not cleared, and names it to the sender alone", async () => {
  const given = { ...nestedRelease, sources: ["plan.arch", "lib/study.arch"] };
  const set = await sent(nestedProject, given);
  expect(set.stopped).toEqual([{ path: "parts/table.arch", reason: "file" }]);
  expect(set.list.withheld).toEqual([{ use: "source", reason: "file" }]);
  expect(everything(set)).not.toContain("table.arch");
});

it("packs nothing from a release with a gap or a path that leaves the project", async () => {
  const from = project({ ...nestedProject, "two.arch": storeys });
  const full = nestedRelease as Json;
  for (const field of Object.keys(full)) {
    const { [field]: _gone, ...rest } = full;
    await expect(pack(from, rest, { installed }), field).rejects.toThrow(`does not say ${field}`);
  }
  for (const [change, message] of [
    [{ comment: true }, /unknown field/],
    [{ comments: "no" }, /true or false/],
    [{ sources: ["../plan.arch"] }, /not a plain path/],
    [{ resources: ["lib/study.arch"] }, /is a source/],
    [{ resources: ["brief.json", "Brief.json"] }, /./],
    [{ resources: ["brief.json", "brief.json"] }, /named twice/],
    [{ resources: ["gone.json"] }, /gone\.json: missing/],
    [{ products: ["png"] }, /products must/],
    [{ options: { annotate: true } }, /options/],
    [{ entry: "lib/study.arch" }, /the entry is a file name/],
    [{ entry: "two.arch", sources: ["two.arch"] }, /no storey is cleared/],
    [{ entry: "two.arch", sources: ["two.arch"], levels: [1, 3] }, /no storey 3/],
  ] as const)
    await expect(pack(from, { ...full, ...change }, { installed }), JSON.stringify(change)).rejects.toThrow(message);
  const out = project({ "plan.arch": swap(nested["plan.arch"], "lib/study.arch", "../other/study.arch") });
  await expect(pack(out, release(), { installed })).rejects.toThrow("leaves the project: ../other/study.arch");
});

it("leaves the next edit open where the source gives no reason", async () => {
  const at = swap(single, "W1 on north at center", "W1 at (3000,0)");
  const set = await sent({ "plan.arch": at }, release());
  const report = await look(set.folder, set.order);
  expect(answers(report)).toEqual(["unknown", "yes", "yes", "unknown"]);
  expect(report.nextEdit.openings[0]).toEqual({
    id: "W1",
    side: "east",
    agreed: null,
    got: [3000, 0],
    status: "no agreement",
  });
});

it("compares places to the same 1 mm on both sides", async () => {
  // By hand: half of 8001 is 4000.5, and the plan's 1 mm grid puts the window on 4001.
  const plan = swap(single, "units mm", "units mm\n  grid 1");
  const set = await sent({ "plan.arch": plan }, release({ next: { width: 8001 } }));
  const report = await look(set.folder, set.order);
  expect(report.nextEdit.openings[0]).toEqual({
    id: "W1",
    side: "east",
    agreed: [4000.5, 0],
    got: [4001, 0],
    status: "yes",
  });
  expect(answers(report)).toEqual(["complete", "yes", "yes", "yes"]);
  // One more millimetre than that is another place.
  const order = structuredClone(set.order);
  order.next.edits[0].openings[0].centre = [3999.9, 0];
  expect((await look(set.folder, order)).nextEdit.status).toBe("no");
});

it("compares each folder's name too, in the release and in the list", async () => {
  for (const [first, second] of [
    ["Lib/a.json", "lib/b.json"],
    ["x/Sub/a.json", "x/sub/b.json"],
    ["Lib", "lib/x.json"],
    ["lib/x.json", "Lib"],
    ["Set.json/x.json", ""],
  ] as const) {
    const paths = [first, second].filter(Boolean);
    const last = paths.at(-1);
    const set = await sent({ "plan.arch": single }, release());
    const folder = forge(
      (_dir, list) => list.files.push(...paths.map((path) => ({ path, use: "resource" }))),
      set.folder,
    );
    const report = await look(folder, set.order);
    expect(report.findings, paths.join()).toEqual([{ code: "path-twice", path: last }]);
    expect(report.sources.status).toBe("unknown");
  }
  // Two files of one folder are no clash.
  const both = { "plan.arch": single, "lib/a.json": "1", "lib/b.json": "2" };
  const set = await sent(both, release({ resources: ["lib/a.json", "lib/b.json"] }));
  expect((await look(set.folder, set.order)).answer).toBe("complete");
  // On one of these systems the two folders are one, so the sender is stopped on each.
  const split = { "plan.arch": single, "Lib/a.json": "1", "lib/b.json": "2" };
  const given = release({ resources: ["Lib/a.json", "lib/b.json"] });
  await expect(pack(project(split), given, { installed })).rejects.toThrow("lib/b.json is named twice");
});

it("names every line of the list that differs from the order while the files are right", async () => {
  const change = async (edit: (list: Json) => void) => {
    const folder = copy();
    const list = JSON.parse(readFileSync(join(folder, "set.json"), "utf8"));
    edit(list);
    writeFileSync(join(folder, "set.json"), JSON.stringify(list));
    return look(folder);
  };
  for (const [i, { path, use }] of whole.list.files.entries())
    for (const [field, value, code] of [
      ["digest", "0".repeat(64), "wrong-digest"],
      ["size", 1, "wrong-size"],
      ["note", "approved", "list-differs"],
    ] as const) {
      const report = await change((list) => (list.files[i][field] = value));
      expect(report.findings).toEqual([{ code, path, use }]);
      expect(answers(report)).toEqual(["refused", "yes", "yes", "yes"]);
    }
  for (const field of ["zlib", "note", "next"]) {
    const report = await change((list) => (list[field] = "other"));
    expect(report.findings).toEqual([{ code: "list-differs", path: "set.json" }]);
  }
});

it("lets no source out as a font or a resource", async () => {
  const secret = 'plan "Private" {\n  # the owner sells in May\n}\n';
  const from = project({ "plan.arch": single, "private.arch": secret, "P.ARCH": secret });
  for (const path of ["private.arch", "P.ARCH"])
    for (const change of [{ font: path }, { resources: [path] }])
      await expect(pack(from, release(change), { installed }), path).rejects.toThrow(/is a source/);
  // An import may have any ending, and holds its comment whatever it is called.
  const files = {
    "plan.arch": swap(nested["plan.arch"], "lib/study.arch", "study.txt"),
    "study.txt":
      'plan "S" {\n  # the owner sells in May\n  component study_desk() { furniture desk at (0,0) size 1400x700 }\n}\n',
  };
  for (const change of [{ font: "study.txt" }, { resources: ["study.txt"] }])
    await expect(pack(project(files), release(change), { installed })).rejects.toThrow(/study\.txt is a source/);
});

it("bounds what a hostile set can print", async () => {
  const many = await look(
    forge((_dir, list) => (list.files = Array.from({ length: 5000 }, (_, i) => ({ path: `../${i}`, use: "source" })))),
  );
  expect(many.findings).toEqual([{ code: "too-many-files", path: "set.json" }]);
  const long = await look(forge((_dir, list) => list.files.push({ path: "a".repeat(60_000), use: "source" })));
  expect(JSON.stringify(long).length).toBeLessThan(2000);
  const files = copy();
  for (let i = 0; i < 300; i++) writeFileSync(join(files, `n${i}`), "");
  expect((await look(files)).findings).toEqual([{ code: "too-many-files", path: "." }]);
  const imports = Array.from({ length: 1000 }, (_, i) => `  import "m${i}.arch": a${i}\n`).join("");
  const asks = await look(forge((dir) => edit(dir, "plan.arch", (s) => swap(s, "  scale 1:50\n", imports))));
  expect(asks.findings.length).toBeLessThan(80);
});

it("runs from the command line and keeps the order out of the set", async () => {
  const [folder, outputs, errors] = [fresh(), [] as string[], [] as string[]];
  const run = (...args: string[]) =>
    main(
      args,
      (s: string) => outputs.push(s),
      (s: string) => errors.push(s),
      { installed },
    );
  const dir = "tools/editor-host/interchange";
  expect(await run("collect", dir, `${dir}/release.json`, folder), errors.join()).toBe(0);
  const order = `${folder}-order.json`;
  writeFileSync(order, outputs.pop()!);
  expect(await run("receive", folder, order)).toBe(0);
  expect(JSON.parse(outputs.pop()!).answer).toBe("complete");
  const inside = join(folder, "order.json");
  renameSync(order, inside);
  expect(await run("receive", folder, inside)).toBe(2);
  expect(errors.pop()).toContain("outside the set");
  // A set is never written over something.
  expect(await run("collect", dir, `${dir}/release.json`, folder)).toBe(2);
  expect(await run("receive", folder)).toBe(2);
  expect(errors.pop()).toContain("usage");
});
