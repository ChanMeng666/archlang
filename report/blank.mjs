import { run, shot } from "./lab.mjs";
const src = `plan "H" {
  room id=a at (0,0) size 3000x2000 label ""
  wall exterior thickness 150 { (0,0) (3000,0) }
  door at (1500,0) width 900 wall exterior
}`;
await run(async (open) => {
  const p = await open(src);
  const l = (s) => p.locator(s);
  await l(".ri-toggle").press("Enter");
  console.log("Rooms", await l("#roomIndexList").innerText());
  await p.keyboard.press("Escape");
  await l("#tab-facts").click();
  const card = l(".ag-card-label");
  await card.waitFor({ state: "attached" });
  const row = l("#takeoffOutput table").filter({ hasText: "Rooms" }).locator("tbody tr");
  await row.waitFor();
  console.log("access", await card.allTextContents(), "takeoff", await row.locator("td").allTextContents());
  await shot(p, "blank");
  await l(".cm-content").focus();
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText(src.replace(' label ""', ""));
  await p.waitForFunction(
    () =>
      document.querySelector(".describe-json pre") &&
      !("label" in JSON.parse(document.querySelector(".describe-json pre").textContent).rooms[0]),
  );
  await row.waitFor();
  console.log("omitted", "access", await card.allTextContents(), "takeoff", await row.locator("td").allTextContents());
});
