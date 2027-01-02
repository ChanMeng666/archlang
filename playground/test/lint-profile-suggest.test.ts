import { describe as facts, lint } from "archlang";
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

  // The judgement is the default rules' own (src/analyze/dwelling.ts, RM9.1056): a plan they read as no home is
  // offered no rule set that says it is one.
  const plan = (label: string, other = 'label "Kitchen" uses kitchen') => `plan "P" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 5000x4000 ${other}
  room id=b at (5000,0) size 4000x4000 ${label}
  door on a.top at center width 900
}`;
  const picked = (source: string) => suggestLintProfile({ rooms: facts(source).rooms })?.profile;
  const codes = (source: string, profile?: "residential-basic") =>
    lint(source, profile ? { profile } : {}).map((d) => d.code);

  it.each(['label "Staff room"', 'label "Cafe"', 'label "Café seating"', 'label "Waiting area"'])(
    "suggests nothing for a kitchen beside a room with %s",
    (label) => {
      expect(codes(plan(label)), "the default rules leave the kitchen alone").not.toContain("W_HABITABLE_NO_WINDOW");
      expect(codes(plan(label), "residential-basic")).toContain("W_HABITABLE_NO_WINDOW");
      expect(picked(plan(label))).toBeUndefined();
    },
  );

  it("reads a room with no label, or an empty one, by its id, as the rules do", () => {
    const byId = (label: string) => plan(label).replace("id=b", "id=cafe");
    for (const label of ["", 'label ""']) expect(picked(byId(label)), label).toBeUndefined();
    expect(picked(byId('label "Store"'))).toBe("residential-basic");
  });

  it("still suggests for a home whose rooms share a word with a shop or an office", () => {
    for (const label of ["Entrance Lobby", "Reception room", "Study"])
      expect(picked(plan(`label "${label}"`, 'label "Living"')), label).toBe("residential-basic");
  });
});
