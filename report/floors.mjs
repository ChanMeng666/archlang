import { ready, shot } from "./lab.mjs";
export const floors = (n) =>
  'plan "T" {\n' +
  Array.from({ length: n }, (_, i) => "  level " + (i + 1) + " { room id=a at (0,0) size 3000x2000 }").join("\n") +
  "\n}";
export async function inspect(p) {
  await ready(p);
  const n = await p.locator("#storeys [data-level]").count();
  const dismiss = await p.locator(".shared-notice-dismiss").boundingBox();
  console.log("Dismiss", Math.round(dismiss.width), Math.round(dismiss.height));
  for (const v of ["plan", "facts", "3d"]) {
    await p.locator("button[data-mview='" + v + "']").click();
    if (v === "3d") await p.locator("#preview3d :is(canvas,.p3d-message):visible").first().waitFor();
    await ready(p);
    const info = await p.evaluate(() => {
      const group = document.querySelector("#storeys");
      const last = group.lastElementChild;
      const { left, right } = last.getBoundingClientRect();
      const seen = [...group.children].filter((b) => {
        const r = b.getBoundingClientRect();
        return b === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      });
      return [
        innerWidth,
        devicePixelRatio,
        last.textContent,
        Math.round(left),
        Math.round(right),
        "visible centers",
        seen.length + "/" + group.childElementCount,
        getComputedStyle(group).overflowX,
        document.body.scrollWidth,
      ];
    });
    console.log(v, ...info);
    if (v === "plan" && n === 10) await shot(p, "level-" + n);
  }
  await p.locator("button[data-mview=plan]").click();
  await p.locator("#storeys button").first().focus();
  for (let i = 1; i < n; i++) await p.keyboard.press("Tab");
  console.log(
    "Tab",
    await p.evaluate(() => [document.activeElement.textContent, document.activeElement.getBoundingClientRect().left]),
  );
  await p.keyboard.press("Enter");
  await p.waitForTimeout(400);
  console.log("Enter", await p.locator("#storeys .active").textContent());
}
