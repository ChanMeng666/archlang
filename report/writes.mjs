import { count } from "./count.mjs";
// Only throwaway copies in a newly created temporary directory are written.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../dist/index.js";
import { cli } from "./cli.mjs";

const temp = mkdtempSync(join(tmpdir(), "arch-hunt37-"));
const room = "room id=a at (0,0) size 3000x3000";
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
const col = "column id=c at (100,200) size 300x300";
const ops = [
  ["fmt", [room], ["fmt", "--write"]],
  ["finish", [room], ["finish", "--only", "sheet"]],
  ["furnish", [room + " uses bedroom", "walls from rooms exterior 200 partition 100"], ["finish", "--only", "furnish"]],
  ["repair", [wall, "furniture bed at (500,0)"], ["repair"]],
  ["fix", [wall, "door at (1500,500) width 800"], ["fix"]],
  ["extract", [wall], ["fix", "--refactor", "extract-let:T=200@all"]],
  ["inline", ["let T = 200", wall.replace("200", "T")], ["fix", "--refactor", "inline-let:T"]],
  [
    "relative",
    [
      room,
      "room id=b at (3000,0) size 2200x3000",
      "walls from rooms exterior 200 partition 100",
      "door on a.left at center width 900",
      "door between a and b at center width 900",
    ],
    ["fix", "--refactor", "relative-room:b"],
  ],
  ["reroll", [0, 3000, 6000].map((x) => "room at (" + x + ",0) size 3000x3000"), ["reroll", "--write"]],
  ["transform", [room, wall, col], ["transform", "--scale", "2"]],
  ["edit", [room], ["edit", "--room", "a", "--set", "size.w=3500", "--old", "3000"]],
  ["md", [col], ["md", "--in-place"]],
];
const results = {};
const eols = { LF: ["\n"], CRLF: ["\r\n"], CR: ["\r"], mixed: ["\n", "\r\n"] };
const byName = new Map();
const problems = new Set();
let n = 0;
try {
  for (const [name, rows, flags] of ops) {
    const counts = {};
    results[name] = counts;
    for (const [style, breaks] of Object.entries(eols))
      for (const pad of ["", "  ", "\t"])
        for (const final of [false, true]) {
          const id = ++n;
          const isMd = name === "md";
          const target = join(temp, id + (isMd ? ".md" : ".arch"));
          const lines = ['plan "P" {', pad + "# start", ...rows.map((r) => pad + r), "", pad + "# end", "}"];
          if (isMd) {
            lines.unshift("~~~arch");
            lines.push("~~~");
          }
          const input = lines
            .map((line, k) => line + (!final && k === lines.length - 1 ? "" : breaks[k % breaks.length]))
            .join("");
          count(input);
          writeFileSync(target, input);
          const args = [flags[0], target, ...flags.slice(1)];
          if (name === "repair") args.push("-o", target + ".out");
          else args.push("--json");
          if (name === "edit") args.push("--expected-hash", (await cli(["fmt", target, "--json"])).json.source_hash);
          const result = await cli(args);
          const after = result.status
            ? input
            : name === "edit"
              ? result.json.source
              : readFileSync(name === "repair" ? target + ".out" : target, "utf8");
          const note = (key) => {
            counts[key] = (counts[key] ?? 0) + 1;
          };
          const fail = (key) => {
            problems.add(id);
            count(input, true);
            note(key);
            if (!byName.has(name + key))
              byName.set(name + key, {
                name,
                key,
                style,
                pad,
                final,
                input,
                after,
                status: result.status,
                blocks: result.json?.blocks,
                changed: result.json?.changed,
                reason: result.json?.reason,
              });
          };
          if (result.status) {
            fail("refusal");
            continue;
          }
          note("ok");
          if (input === after) fail("unchanged");
          if (!final && /[\n\r]$/.test(after)) note("addsFinal");
          if (style !== "mixed" && after.replaceAll(breaks[0], "").match(/[\n\r]/)) fail("foreignEol");
          if (after.split("# start").length !== 2 || after.split("# end").length !== 2) fail("markerCount");
          if (!/(\r\n|\n|\r)\1[ \t]*# end/.test(after) && !/(\r?\n)(\r?\n)[ \t]*# end/.test(after)) fail("gap");
          if (isMd || name === "fmt") {
            const next = await cli(args);
            if (next.status || readFileSync(target, "utf8") !== after) fail("unstable");
          }
          if (!isMd) {
            const a = compile(input),
              b = compile(after);
            if (a.errors.length || b.errors.length) fail("errors");
            if (["fmt", "extract", "inline", "relative", "reroll"].includes(name) && a.svg !== b.svg) fail("svg");
          }
          if (name === "edit" && (after !== input.replace("3000x", "3500x") || readFileSync(target, "utf8") !== input))
            fail("edit");
          if (
            name === "transform" &&
            after !== input.replace("3000x3000", "6000x6000").replace("4000,0", "8000,0").replace("100,200", "200,400")
          )
            fail("scale");
        }
  }
  console.log(JSON.stringify({ n, flagged: problems.size, results }));
  for (const row of byName.values()) console.log(JSON.stringify(row));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
