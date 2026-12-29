import { run, ready } from "./lab.mjs";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import assert from "node:assert/strict";

import { multi } from "./building.mjs";

// This fixture has one rectangular centreline on each storey, in millimetres.
function roomArea(dxf) {
  const lines = dxf.trimEnd().split(/\r?\n/);
  const entities = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]),
      value = lines[i + 1].trim();
    if (code === 0) entities.push(new Map());
    const entity = entities.at(-1);
    if (!entity) continue;
    if (!entity.has(code)) entity.set(code, []);
    entity.get(code).push(value);
  }
  const rooms = entities.filter((e) => e.get(0)?.[0] === "LWPOLYLINE" && e.get(8)?.[0] === "A-AREA");
  assert.equal(rooms.length, 1);
  const r = rooms[0];
  assert.equal(Number(r.get(70)[0]) & 1, 1);
  assert.equal(r.has(42), false);
  const xs = r.get(10).map(Number),
    ys = r.get(20).map(Number);
  assert.equal(xs.length, 4);
  assert.equal(ys.length, 4);
  let twiceArea = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    twiceArea += xs[i] * ys[j] - xs[j] * ys[i];
  }
  return { room: JSON.parse(r.get(1000).join("")), m2: Math.abs(twiceArea) / 2000000 };
}
async function download(p, fmt) {
  await p.click("#share summary.hd-btn");
  const [d] = await Promise.all([
    p.waitForEvent("download", { timeout: 20000 }),
    p.click('[data-download="' + fmt + '"]'),
  ]);
  console.log("file", d.suggestedFilename());
  return readFile(await d.path());
}
await run(async (open) => {
  const p = await open(multi);
  const l = (s) => p.locator(s);
  console.log(
    "file inputs",
    await l("input[type=file]").count(),
    "JSON downloads",
    await l("[data-download=json]").count(),
  );
  for (const [level, id, label, area] of [
    [1, "a", "A", 12],
    [2, "b", "B", 6],
  ]) {
    if (level === 2) await l('[data-level="2"]').click();
    await l('[data-level="' + level + '"][aria-pressed=true]').waitFor();
    await ready(p);
    await l("#tab-facts").click();
    const raw = l(".describe-json pre");
    await raw.waitFor({ state: "attached" });
    const facts = JSON.parse(await raw.textContent());
    console.log("JSON", facts.rooms[0].id, facts.rooms[0].area_m2);
    assert.equal(facts.rooms[0].area_m2, area);
    await l("#tab-preview").click();
    await l(".cm-line")
      .filter({ hasText: level === 1 ? "status demolish" : "wall exterior" })
      .click();
    await l(".pg-wall-mark g path").first().waitFor({ state: "attached" });
    const svg = (await download(p, "svg")).toString();
    console.log("SVG wall overlay", svg.includes("pg-wall-mark"));
    assert.equal(svg.includes("pg-wall-mark"), false);
    console.log(
      "svg",
      svg.includes("data-span="),
      svg.includes('data-arch-id="' + id + '"'),
      svg.match(/viewBox="([^"]+)"/)[1],
    );
    const png = PNG.sync.read(await download(p, "png"));
    let ink = 0;
    for (let i = 0; i < png.data.length; i += 4) if (png.data[i + 3] > 0 && png.data[i] < 170) ink++;
    console.log("png", png.width, png.height, "nonwhite", ink > 0);
    const pdf = await download(p, "pdf");
    console.log(
      "pdf",
      pdf.toString("ascii", 0, 5),
      execFileSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" }).trim().replace(/\s+/g, " ").slice(0, 115),
    );
    const dxf = (await download(p, "dxf")).toString();
    const outline = roomArea(dxf);
    console.log("closed outline", outline);
    assert.deepEqual(outline, { room: [id, label], m2: area });
    console.log(
      "DXF",
      dxf.includes("AC1015"),
      dxf.includes("A-AREA"),
      dxf.includes(JSON.stringify([id, label])),
      dxf.trim().endsWith("EOF"),
    );
  }
  const posted = [];
  await p.route("**/api/share", (r) => {
    posted.push(inflateRawSync(Buffer.from(r.request().postData(), "base64url")).toString());
    return r.fulfill({ json: { id: "Local030" } });
  });
  await p.click("#share summary.hd-btn");
  await Promise.all([p.waitForResponse("**/api/share"), p.click("#copyShortLink")]);
  console.log("local short-link POSTs", posted.length, "same source", posted[0] === multi);
});
