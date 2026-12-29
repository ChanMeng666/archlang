import { run, single, ready, shot } from "./lab.mjs";
await run(async (open) => {
  const refused = await open(single, {}, "&3d");
  await refused.locator(".p3d-message").waitFor();
  const inspect = refused.locator(".inspect-launch");
  console.log(
    "refused",
    await refused.locator(".p3d-message").innerText(),
    "Inspect visible",
    await inspect.isVisible(),
    "enabled",
    await inspect.isEnabled(),
  );
  if ((await inspect.isVisible()) && (await inspect.isEnabled())) {
    await inspect.click();
    await refused.waitForTimeout(300);
    console.log(
      "Inspect expanded",
      await inspect.getAttribute("aria-expanded"),
      "panel visible",
      await refused.locator(".inspect-dock").isVisible(),
    );
    await shot(refused, "refused", "#preview3d");
  }
  await refused.close();
  const plan = `plan "J" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  room id=a at (0,0) size 3000x2000
}`;
  for (const eol of ["\n", "\r\n"]) {
    const p = await open(plan.replaceAll("\n", eol), {}, "&3d");
    const l = (s) => p.locator(s);
    await l("#preview3d :is(canvas,.p3d-message):visible").first().waitFor();
    if (await l("#preview3d .p3d-message").isVisible()) {
      console.log("3D unavailable", await l("#preview3d .p3d-message").allTextContents());
      await p.close();
      continue;
    }
    await l(".inspect-launch").click();
    const menu = l('.inspect-dock select[aria-label="Inspect an element"]');
    await menu.waitFor();
    const room = await menu
      .locator("option")
      .evaluateAll((options) => options.find((o) => o.textContent.endsWith(" · a"))?.value);
    if (!room) throw new Error(await menu.innerText());
    await menu.selectOption(room);
    await p.getByRole("button", { name: "Show source", exact: true }).click();
    await l(".cm-content").waitFor();
    await ready(p);
    await p.waitForTimeout(450);
    console.log(
      eol.length === 1 ? "LF" : "CRLF",
      await p.evaluate(() => [
        document.activeElement.matches(".cm-content"),
        getSelection().toString(),
        document.querySelector(".cm-activeLine")?.textContent,
      ]),
    );
    if (eol.length === 2) await shot(p, "crlf");
    await p.close();
  }
});
