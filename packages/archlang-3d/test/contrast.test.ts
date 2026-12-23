/** RM8.14. Linear luminance of an opaque Lambert surface, before exposure and tone mapping.
 * Measure the actual default lights and theme colours. No canvas, snapshots or ambient occlusion. */
import { describe, expect, it } from "vitest";
import {
  FENCE_PALETTE,
  finishColour,
  GROUND_PLANE,
  LIGHT,
  replaySiteColour,
  siteColour,
  slotColour,
  TERRAIN_COLOUR,
  TERRAIN_PART,
  THEMES,
} from "../src/materials.js";
import { outdoorColour } from "../src/mesh/outdoor.js";

type Direction = readonly [number, number, number];
const up: Direction = [0, 1, 0];
const west: Direction = [-1, 0, 0];
const east: Direction = [1, 0, 0];
const south: Direction = [0, 0, 1];
const orientations = [up, west, east, south];

function channel(rgb: number, shift: number) {
  const c = ((rgb >>> shift) & 255) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string, n: Direction) {
  const diffuse = Number.parseInt(hex.slice(1), 16);
  const cosine = ([x, y, z]: Direction) => Math.max(0, (n[0] * x + n[1] * y + n[2] * z) / Math.hypot(x, y, z));
  const sky = (n[1] + 1) / 2;
  const key = LIGHT.key * cosine(LIGHT.keyFrom);
  const fill = LIGHT.fill * cosine(LIGHT.fillFrom);
  const reflected = (i: number) => {
    const hemi = LIGHT.hemi * (sky * channel(LIGHT.sky, i) + (1 - sky) * channel(LIGHT.ground, i));
    return (
      (channel(diffuse, i) * (hemi + key * channel(LIGHT.keyColour, i) + fill * channel(LIGHT.fillColour, i))) / Math.PI
    );
  };
  return 0.2126 * reflected(16) + 0.7152 * reflected(8) + 0.0722 * reflected(0);
}

it("only shades exposed terrain differently in the light viewer (RM9.466)", () => {
  const ground = { kind: "outdoor", part: TERRAIN_PART, colour: TERRAIN_COLOUR };
  const bare = replaySiteColour(ground, "light")!;
  // A level edge gets exactly the same light on both sides. Keep the path distinct too.
  expect(luminance(GROUND_PLANE.light, up) / luminance(bare, up)).toBeGreaterThanOrEqual(1.3);
  expect(luminance(bare, up) / luminance(outdoorColour("paving").srgb, up)).toBeGreaterThanOrEqual(1.2);
  expect(replaySiteColour(ground, "dark")).toBe(siteColour(TERRAIN_COLOUR, "dark", THEMES.dark.colors.floor!));
  expect(replaySiteColour({ kind: "outdoor", colour: TERRAIN_COLOUR }, "light")).toBe(TERRAIN_COLOUR);
  expect(replaySiteColour({ ...ground, kind: "fence" }, "light")).toBe(TERRAIN_COLOUR);
});

for (const theme of ["light", "dark"] as const) {
  const { colors } = THEMES[theme];
  const slot = (k: Parameters<typeof slotColour>[0]) => slotColour(k, theme, colors.furniture!);
  const floor = (k: Parameters<typeof finishColour>[0]) => finishColour(k, theme, colors.floor!);
  const site = (k: string) => siteColour(outdoorColour(k).srgb, theme, colors.floor!);
  const fence = (k: keyof typeof FENCE_PALETTE) => siteColour(FENCE_PALETTE[k].srgb, theme, colors.floor!);
  const swatches = {
    wood: slot("wood"),
    darkWood: slot("wood_dark"),
    fabric: slot("fabric"),
    cushion: slot("cushion"),
    ceramic: slot("ceramic"),
    metal: slot("metal"),
    wall: colors.wall!,
    timber: floor("timber"),
    tile: floor("tile"),
    neutral: floor("neutral"),
    lawn: site("lawn"),
    paving: site("paving"),
    driveway: site("driveway"),
    picket: fence("picket"),
    post: fence("post"),
    panel: fence("panel"),
  };
  describe(`default ${theme} Lambert contrast`, () => {
    it("separates the top, key side and opposite side on each material", () => {
      for (const [name, hex] of Object.entries(swatches)) {
        const key = luminance(hex, west);
        expect(luminance(hex, up) / key, name).toBeGreaterThanOrEqual(1.45);
        expect(key / luminance(hex, east), name).toBeGreaterThanOrEqual(1.45);
      }
    });

    it("keeps the west and south faces seen together by the default camera distinct", () => {
      // END_AZIMUTH puts the eye west (−X) and south (+Z) of its target.
      for (const [name, hex] of Object.entries(swatches)) {
        expect(luminance(hex, west) / luminance(hex, south), name).toBeGreaterThanOrEqual(1.5);
      }
    });

    it("keeps tile close to grey before the warm key and cool fill colour it", () => {
      const tile = Number.parseInt(swatches.tile.slice(1), 16);
      const channels = [16, 8, 0].map((shift) => channel(tile, shift));
      // Allow a slight cool or warm cast, at most two points of linear reflectance.
      expect(Math.max(...channels) - Math.min(...channels)).toBeLessThanOrEqual(0.02);
    });

    it("only the two named panel neighbours rely on hue at equal orientation", () => {
      // outdoor.test.ts locks the source colours. At equal orientation we rely on hue
      // alone here. Minimum linear light/dark ratios: lawn–panel 1.008/1.017,
      // paving–panel 1.174/1.112. Report a new exception even on a single face.
      const exceptions: string[] = [];
      for (const ground of ["lawn", "paving"] as const) {
        for (const style of ["picket", "post", "panel"] as const) {
          const ratios = orientations.map((face) => {
            const x = luminance(swatches[ground], face),
              y = luminance(swatches[style], face);
            return Math.max(x, y) / Math.min(x, y);
          });
          if (Math.min(...ratios) < 1.2) exceptions.push(`site.${ground} / fence.${style}`);
        }
      }
      expect(exceptions).toEqual(["site.lawn / fence.panel", "site.paving / fence.panel"]);
    });

    it("separates adjacent materials under the same illumination on all four faces", () => {
      const pairs: [keyof typeof swatches, keyof typeof swatches, number][] = [
        ["wood", "fabric", 1.6],
        ["wood", "cushion", 1.25],
        ["darkWood", "fabric", 1.3],
        ["darkWood", "cushion", 1.7],
        ["ceramic", "metal", 2.4],
        ["wall", "timber", 1.5],
        ["wall", "tile", 1.45],
        ["wall", "neutral", 1.4],
        ["timber", "tile", 1.2],
        ["timber", "neutral", 1.15],
        ["timber", "lawn", 1.2],
        ["timber", "paving", 1.35],
        ["tile", "paving", 1.4],
        ["neutral", "lawn", 1.25],
        ["neutral", "paving", 1.4],
        ["lawn", "picket", 1.55],
        ["lawn", "post", 2],
        ["paving", "picket", 1.75],
        ["paving", "post", 1.85],
        ["driveway", "panel", 1.3],
      ];
      for (const [a, b, minimum] of pairs) {
        for (const face of orientations) {
          const x = luminance(swatches[a], face),
            y = luminance(swatches[b], face);
          expect(Math.max(x, y) / Math.min(x, y), `${a} and ${b} on ${face}`).toBeGreaterThanOrEqual(minimum);
        }
      }
    });
  });
}
