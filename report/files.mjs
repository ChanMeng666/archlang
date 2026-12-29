import { run, ready } from "./lab.mjs";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import assert from "node:assert/strict";

export const multi = `plan "B" {
  level 1 "Lower" {
    room id=a at (0,0) size 4000x3000 label "A" floor timber
    wall partition thickness 200 status demolish { (0,900) (4000,900) }
  }
  level 2 "Upper" {
    room id=b at (0,0) size 3000x2000 label "B"
    wall exterior thickness 150 { (0,0) (3000,0) }
  }
}`;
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
    const svg = (await download(p, "svg")).toString();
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
  await p.click("#copyShortLink");
  await p.waitForTimeout(650);
  console.log("local short-link POSTs", posted.length, "same source", posted[0] === multi);
});
