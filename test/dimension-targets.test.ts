/** Hand and automatic dimensions on short, open and curved walls. */
import { expect, it } from "vitest";
import { compile } from "../src/index.js";

function drawing(body: string) {
  const out = compile(`plan "Targets" {\n${body}\n}`);
  expect(out.errors).toEqual([]);
  const figures = out.scene!.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : []));
  return { figures, warnings: out.diagnostics.map((d) => d.code) };
}

it("projects to a crossing wall before a nearer end beyond the line in either direction", () => {
  for (const mode of ["faces", "clear"]) {
    const x = mode === "faces" ? -200 : 200;
    const end = mode === "faces" ? 5100 : 4900;
    const expected = { figures: [String(end - x)], warnings: [] };
    for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
      // Also start off the face. Preserving just an already projected endpoint would miss this case.
      for (const start of [x, x + 10]) {
        const a = `(${start},960)`;
        const b = `(${end},960)`;
        const walls = `wall exterior thickness 400 { (0,0) (0,1000) }
          wall partition thickness 100 { (${x},1100) (${x},2000) }
          wall exterior thickness 200 { (5000,0) (5000,1000) }`;
        for (const span of [`${a}->${b}`, `${b}->${a}`]) {
          expect(
            drawing(`component bay() { ${walls} dim ${mode} ${span} }
            place bay() as u at (0,0) ${frame}`),
          ).toEqual(expected);
        }
      }
    }
  }
});

it("includes exactly half a thickness at either end and keeps the proximity fallback", () => {
  for (const ends of ["(150,1000) (150,2000)", "(150,2000) (150,1000)"]) {
    const span = (y: number, cross: boolean) =>
      drawing(`wall partition thickness 100 { ${ends} }
        ${cross ? "wall exterior thickness 360 { (0,0) (0,3000) }" : ""}
        wall exterior thickness 200 { (5000,0) (5000,3000) }
        dim clear (150,${y})->(5000,${y})`);
    // At the cap use the nearer partition (x=200). One mm beyond it use the crossing wall.
    for (const y of [950, 2050]) expect(span(y, true)).toEqual({ figures: ["4700"], warnings: [] });
    for (const y of [949, 2051]) expect(span(y, true)).toEqual({ figures: ["4720"], warnings: [] });
    for (const y of [949, 2051]) expect(span(y, false)).toEqual({ figures: ["4700"], warnings: [] });
  }
});

it("leaves a point on the requested face even when a second crossing centreline is closer", () => {
  // The narrow wall ends 60 mm short of the thick wall's outer face. Its centreline is within reach.
  expect(
    drawing(`wall partition thickness 60 { (-290,0) (-290,1000) }
    wall exterior thickness 400 { (0,0) (0,1000) }
    wall exterior thickness 200 { (5000,0) (5000,1000) }
    dim faces (-200,960)->(5100,960)`),
  ).toEqual({ figures: ["5300"], warnings: [] });
});
