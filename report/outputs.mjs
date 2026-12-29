import { harness, roots, snapshot } from "./io.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";

const h = await harness(roots.merged);
const path = (s) => join(h.dir, s);
const file = path("test.arch");
async function watch(target) {
  const child = spawn(process.execPath, [join(roots.merged, "dist/cli.js"), "watch", file, "-o", target], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  const exit = once(child, "exit");
  try {
    let log = "";
    for await (const chunk of child.stderr) {
      log += chunk.toString();
      if (log.includes("watching ")) return;
    }
    throw new Error(log);
  } finally {
    child.kill();
    await exit;
  }
}
try {
  // These use an existing writer-matrix input. Check the input after each artifact.
  for (const [layout, breaks] of Object.entries({ LF: ["\n"], CR: ["\r"], CRLF: ["\r\n"], mixed: ["\n", "\r\n"] })) {
    const lines = [
      'plan "Write" {',
      "  units mm",
      "",
      "  # Keep α",
      "  column at (1m,200) size 200x200",
      "  column at (5000, 3500) size 200x200",
      "  # End",
      "}",
    ];
    const source = lines.map((s, i) => s + breaks[i % breaks.length]).join("");
    writeFileSync(file, source);
    const outputs = new Map();
    const md = path("test.md");
    const fence = "~~~arch" + breaks[0] + source + "~~~";
    writeFileSync(md, "Intro" + breaks[0] + fence + breaks[0] + "End");
    let afterMD;
    for (let i = 0; i < 2; i++) {
      for (const [cmd, output, flags] of [
        ["compile", "plan.svg", []],
        ["batch", "test.svg", []],
        ["preview", "plan.png", ["--width", "320"]],
        ["watch", "watch.svg", []],
      ]) {
        const target = path(output);
        if (cmd === "watch") await watch(target);
        else {
          const r = await h.cli([cmd, file, ...flags, "-o", cmd === "batch" ? h.dir : target, "--json"]);
          assert.equal(r.status, 0, JSON.stringify(r.json));
        }
        const buffer = readFileSync(target);
        if (i) assert.ok(buffer.equals(outputs.get(cmd)));
        outputs.set(cmd, buffer);
        assert.ok(readFileSync(file).equals(Buffer.from(source)));
      }
      const { json: r, status } = await h.cli(["md", md, "--in-place", "--json"]);
      assert.equal(status, 0);
      const saved = readFileSync(md, "utf8");
      assert.ok(saved.includes(fence));
      if (i) {
        assert.equal(saved, afterMD);
        assert.equal(r.changed, false);
      }
      afterMD = saved;
      console.log({ layout, pass: i + 1, blocks: r.blocks, changed: r.changed });
    }
  }
  // Fresh files only. A source generator has no original .arch lines.
  const model = JSON.stringify({
    id: "model",
    activeFloorId: "g",
    name: "Test",
    floors: [
      {
        id: "g",
        level: 0,
        name: "Ground",
        elevation: 0,
        walls: [{ id: "w", start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, thickness: 15, height: 250 }],
        doors: [],
        windows: [],
        furniture: [],
        rooms: [],
      },
    ],
  });
  for (const args of [["new"], ["import", "--from", "openplan3d", "-"]]) {
    let first;
    for (let i = 0; i < 2; i++) {
      const out = path(args[0] + i + ".arch");
      const r = await h.cli([...args, "-o", out, "--json"], model);
      assert.equal(r.status, 0, JSON.stringify(r.json));
      const text = readFileSync(out, "utf8");
      snapshot(h.core, text);
      if (i) assert.equal(text, first);
      first = text;
    }
    console.log(args[0], "stable");
  }
} finally {
  await h.close();
}
