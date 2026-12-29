export async function point(p, x, y) {
  const pt = await p.locator(".pz-stage svg").evaluate(
    (svg, [x, y]) => {
      const a = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      const hit = document.elementFromPoint(a.x, a.y);
      return {
        x: a.x,
        y: a.y,
        hit: hit?.closest("[data-arch-kind]")?.getAttribute("data-arch-kind") || hit?.closest("g")?.id,
      };
    },
    [x, y],
  );
  await p.mouse.click(pt.x, pt.y);
  return pt.hit;
}
