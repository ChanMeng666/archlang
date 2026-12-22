/** Deterministic, tileable finish swatches. UVs are in plan space across room boundaries. */
import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Mesh } from "three";

const wave = (t: number) => Math.sin(2 * Math.PI * t);
export function swatch(finish: string) {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  const timber = finish === "timber" || finish === "deck";
  const stone = finish === "stone";
  for (let j = 0; j < size; j++) {
    const y = j / size;
    const row = Math.floor(y * 16);
    for (let i = 0; i < size; i++) {
      const x = i / size;
      let tone = 246;
      if (timber) {
        const grain = y * 96 + 0.6 * wave(x + 0.18 * wave(32 * y)) + 0.23 * wave(4 * x + 8 * y);
        tone =
          241 + 6 * wave(grain) + 4 * wave(2 * grain) + 7 * wave(row * 0.31 + Math.floor(x * 2 + row * 0.38) * 0.5);
        if (j % 32 === 0 || (i + row * 97) % 256 === 0) tone -= 48;
      } else if (stone) {
        const vein = wave(3 * x + 2 * y + 0.19 * wave(3 * y - x) + 0.06 * wave(x * 8 + y * 5) + 0.018 * wave(31 * y));
        tone = 243 + 8 * vein - 26 * Math.exp(-55 * vein * vein);
        if (i % 128 === 0 || j % 128 === 0) tone -= 28;
      } else if (i % 64 === 0 || j % 64 === 0) tone = 176;
      const k = (i + j * size) * 4;
      pixels[k] = pixels[k + 1] = pixels[k + 2] = Math.round(Math.min(255, tone));
      pixels[k + 3] = 255;
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function floorUV(mesh: Mesh) {
  const geo = mesh.geometry;
  if (geo.hasAttribute("uv")) return;
  const pos = geo.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[2 * i] = pos.getX(i) / 3200;
    uv[2 * i + 1] = pos.getZ(i) / 3200;
  }
  geo.setAttribute("uv", new BufferAttribute(uv, 2));
}
