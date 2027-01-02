/** Room and doorway indexing leaves the complete describe and lint readings intact (RM9.688). */
import { expect, it } from "vitest";
import * as api from "../src/index.js";
import { semanticDigestWith } from "./helpers/byte-identity-digest.js";
import { sharedWall, wallCases } from "./helpers/shared-wall.js";

// semanticDigestWith on 0fe8f4526, before introducing the indexes.
it.each([
  // RM9.909 (was c4dcc4d6). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["rotated", "3fb91523a41229c03e065c5260a54a24338b630c5c62fbec154f9489f6a37c3e"],
  ["arc", "8b161b9280b629fb19ab3ddb2f5a8daefdf9293e3f803b8d1ade583d62f515f2"],
  // RM9.952 (was 62ba5d80): `W_OPENING_OVERLAP` also points at the other opening.
  // RM9.923 F1: the second room's `walkDistanceMm` 2900 -> 2800. RM-D488: its `detourRatio` 1.41 -> 1.4 (was ce95091d).
  ["polygon", "975ee122129d0f1768cb436278df7704633a710d95ac57e0dac29b84e678af43"],
] as const)("keeps the %s plan byte-identical", (key, digest) => {
  const src = wallCases[key];
  expect(api.describe(src).ok).toBe(true);
  expect(api.lint(src).length).toBeGreaterThan(0);
  expect(semanticDigestWith(api, src)).toBe(digest);
});

it("the width in the hint clears the row, as does a wider opening", () => {
  const path = api.lint(sharedWall(4)).find((d) => d.code === "W_PATH_TOO_NARROW");
  const width = Number(/`width (\d+)`/.exec(path?.hints?.[0] ?? "")?.[1]);
  expect(width).toBeGreaterThan(650);
  for (const w of [width, 900]) {
    const src = sharedWall(4, w);
    expect(api.compile(src).errors).toEqual([]);
    expect(api.lint(src).map((d) => d.code)).toEqual(Array(3).fill("W_BOUNDARY_NO_WALL"));
  }
});
