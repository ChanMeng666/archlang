/**
 * Card EMB.4: the "Image to share" credit band's geometry (social-png.ts). The band sits UNDER
 * the raster, never over it, and stays one quiet line from a phone-sized raster to the largest.
 */
import { describe, expect, it } from "vitest";
import { MAX_RASTER_EDGE } from "../src/raster-export.js";
import { CREDIT_LINE, creditBand, IMAGE_NOTE } from "../src/social-png.js";

describe("creditBand", () => {
  it("is about 3.5 % of the width, held between 24 and 64 px", () => {
    expect(creditBand(1000).band).toBe(35);
    expect(creditBand(200).band).toBe(24);
    expect(creditBand(MAX_RASTER_EDGE).band).toBe(64);
  });

  it("sets the text well inside the band", () => {
    for (const width of [1, 200, 800, 1600, MAX_RASTER_EDGE]) {
      const { band, font, inset } = creditBand(width);
      expect(font).toBeGreaterThanOrEqual(10);
      expect(font).toBeLessThan(band / 2);
      expect(inset).toBeGreaterThan(0);
    }
  });
});

describe("the words", () => {
  it("credit ArchLang in one line and say what the image does not carry", () => {
    expect(CREDIT_LINE).toBe("Drawn with ArchLang · archlang.uk");
    expect(IMAGE_NOTE).toMatch(/not the plan's source/);
  });
});
