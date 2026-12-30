import { compile, describe } from "../dist/index.js";
import { browserRun, cli } from "./common.mjs";
import assert from "node:assert/strict";

const marks = ["กิ", "بَ", "בּ", "👩‍💻", "e\u0301", "カ\u3099"];
for (const m of marks) {
  const note = "i".repeat(m === "👩‍💻" ? 55 : 56) + m;
  const source = 'plan "Line" { notes "' + note + '" room at (0,0) size 4000x2000 }';
  const r = compile(source);
  assert.deepEqual(r.errors, []);
  const lines = r.scene.nodes
    .filter((x) => x.prim.t === "text")
    .map((x) => x.prim.value)
    .slice(-2);
  const offsets = Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(note), (s) => s.index);
  console.log(source, JSON.stringify(lines), "grapheme boundary", offsets.includes(lines[0].length));
  if (m === "กิ") {
    const svg = cli(source, "compile", "-o", "-");
    console.log(svg.split("\n").filter((x) => x.includes("ก") || x.includes("ิ")));
  }
}
await browserRun(async (browser) => {
  const p = await browser.newPage();
  for (const [letter, n, separator] of [
    ["é", 12, " "],
    ["e\u0301", 12, " "],
    ["é", 16, ""],
    ["e\u0301", 16, ""],
  ]) {
    const word = letter.repeat(n);
    const name = word + separator + word;
    const src =
      'plan "Fit" { room id=r at (0,0) size 4000x2000 label "' +
      name +
      '" walls from rooms exterior 200 partition 100 }';
    const r = compile(src, { annotate: true });
    const t = r.scene.nodes.find((x) => x.prim.t === "text").prim;
    assert.equal(describe(src).rooms[0].label, name);
    await p.setContent(r.svg);
    await p.evaluate(() => document.fonts.ready);
    const measured = await p.evaluate((name) => {
      // Measure a separate unbroken copy at the control's full font size.
      const t = document.querySelector("text[data-arch-id]");
      const unbroken = t.cloneNode(false);
      unbroken.textContent = name;
      unbroken.setAttribute("font-size", "126");
      t.after(unbroken);
      const box = unbroken.getBBox();
      return { x: box.x, right: box.x + box.width, width: unbroken.getComputedTextLength() };
    }, name);
    console.log(src, t.block?.lines.length ?? 1, t.size, measured);
    assert(measured.x > 100 && measured.right < 3900);
  }
});
