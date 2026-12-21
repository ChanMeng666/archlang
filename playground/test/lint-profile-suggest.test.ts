import { describe, expect, it } from "vitest";
import { suggestLintProfile } from "../src/lint-profile-suggest.js";

describe("suggestLintProfile", () => {
  it("suggests residential-basic for a home", () => {
    const got = suggestLintProfile({
      rooms: [
        { uses: ["living", "kitchen"], label: "Living" },
        { uses: ["bedroom"], label: "Bedroom" },
        { uses: ["bath"], label: "Bath" },
      ],
    });
    expect(got?.profile).toBe("residential-basic");
    expect(got?.reason).toMatch(/home/i);
  });

  it("names a multi-storey home in the reason", () => {
    const got = suggestLintProfile({
      rooms: [{ uses: ["bedroom"] }, { uses: ["living"] }],
      storeys: [{}, {}],
    });
    expect(got?.profile).toBe("residential-basic");
    expect(got?.reason).toMatch(/multi-storey/i);
  });

  it("suggests nothing for a non-residential plan", () => {
    expect(
      suggestLintProfile({
        rooms: [
          { uses: ["office"], label: "Studio" },
          { uses: ["office"], label: "Meeting" },
        ],
      }),
    ).toBeNull();
  });

  it("suggests nothing for an empty plan", () => {
    expect(suggestLintProfile({ rooms: [] })).toBeNull();
  });
});
