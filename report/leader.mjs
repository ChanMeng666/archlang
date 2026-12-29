import { run, shot } from "./lab.mjs";
const src = `plan "G" {
  room id=a at (0,0) size 300x400 label "Equipment"
  room id=b at (300,0) size 4000x3000
  wall partition thickness 200 status demolish { (150,0) (150,1200) }
}`;
await run(async (open) => {
  const p = await open(src);
  const circle = p.locator('.pz-stage circle[data-arch-id="a"]');
  const pt = await circle.evaluate((el) => {
    const rect = el.getBoundingClientRect(),
      x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    return { x, y, dot: document.elementFromPoint(x, y) === el, span: el.getAttribute("data-span") };
  });
  console.log("dot", pt.dot, pt.span);
  await p.mouse.click(pt.x, pt.y);
  await p.locator(".pg-mark-line").first().waitFor();
  console.log("selected", await p.locator(".pg-mark-line").allTextContents());
  await p.mouse.move(100, 100);
  if (await p.locator(".rc-close").isVisible()) await p.click(".rc-close");
  await shot(p, "leader");
});
