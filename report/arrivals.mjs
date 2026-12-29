import { run, ready, shot } from "./lab.mjs";
const src = `plan "S" {
  level 1 {
    room id=a at (0,0) size 5000x5000
    wall exterior thickness 150 { (0,0) (5000,0) }
    door id=inlet at (1200,0) width 900 wall exterior
    stair id=s at (2000,1000) size 1000x3000 dir up
  }
  level 2 {
    room id=b at (0,0) size 5000x5000
    stair id=s at (2000,1000) size 1000x3000 dir down
  }
}`;
await run(async (open) => {
  const p = await open(src);
  const l = (s) => p.locator(s);
  await l("#tab-facts").click();
  await l(".ag-card").first().waitFor();
  console.log("L1", await l(".ag-card").allTextContents());
  await l('[data-level="2"]').click();
  await l('[data-level="2"][aria-pressed=true]').waitFor();
  await ready(p);
  await l(".describe-json summary").click();
  const pre = l(".describe-json pre");
  const raw = JSON.parse(await pre.textContent());
  console.log("L2", JSON.stringify(raw.access));
  console.log("cards", await l(".ag-card").count(), await l(".ag-wrap").innerText());
  await pre.evaluate((el) => {
    const n = el.textContent.split('"depthFromEntrance"')[0].split("\n").length;
    el.scrollTop = (n - 6) * parseFloat(getComputedStyle(el).lineHeight);
  });
  await shot(p, "stairs");
});
