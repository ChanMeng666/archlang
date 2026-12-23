/**
 * The plan reported in #2067 (card RM9.461): a wall dormer on the main roof whose far end runs `to` under the roof of
 * the wing beside it. The wing's roof starts at x 4650, its outer wall face stands at x 4850.
 */
export const dormerAtWing = (to = 4850): string => `plan "Dormer that ends at a wing" {
  units mm
  level 1 "Upper floor" height 2600 clear 2400 {
    wall id=main exterior thickness 300 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (5000,0) (9000,0) (9000,4000) (5000,4000) close }
    wall id=mid partition thickness 100 { (0,7500) (9000,7500) }
    wall id=side partition thickness 100 { (5000,4000) (5000,7500) }
    room id=bed at (5000,0) size 4000x4000 label "Bedroom" uses bedroom
    room id=bath at (5000,4000) size 4000x3500 label "Bath" uses bath
    room id=study at (0,4000) size 5000x3500 label "Study" uses office
    room id=living at (0,7500) size 9000x3500 label "Living" uses living
    door id=front at (0,9500) width 900
    door id=d1 at (2500,7500) width 800
    door id=d2 at (7000,7500) width 800
    door id=d3 at (7000,4000) width 800
    window id=w1 at (2500,4000) width 1600 sill 900 head 2200
    window id=w2 at (7000,0) width 1600 sill 900 head 2200
    roof overhang 400 wall main ridge x pitch 40 eaves 1720 ceiling 1500 flat 2400 dormer up 1000 ${to} eaves 2800 pitch 5 ceiling 2400
    roof overhang 200 wall wing ridge y pitch 22 eaves 2800 ceiling 2399 flat 2400
  }
}
`;

/** A main house and its wings on the centrelines of 300 mm walls: the main eaves wall on y 4000, the ridge on y 7500. */
export interface DormerCase {
  /** The main wall's length; it stands from y 4000 to 11000. */
  width: number;
  /** `dormer up` on the main roof: its two coordinates, eaves and pitch. */
  dormer: { from: number; to: number; eaves: number; pitch: number; ceiling?: number };
  /** Each wing's two side walls, its slope word, pitch and eaves; it stands from y 0 to 4000. */
  wings: { x: [number, number]; slope: "ridge y" | "rise down"; pitch: number; eaves: number; ceiling?: number }[];
}
const GABLE = { slope: "ridge y", pitch: 22, eaves: 2800 } as const;
const LOW = { eaves: 2800, pitch: 5 };

export const DORMER_CASES: Record<string, DormerCase> = {
  "a wing on the right": {
    width: 9000,
    dormer: { from: 1000, to: 4850, ...LOW },
    wings: [{ x: [5000, 9000], ...GABLE }],
  },
  "a wing on the left": { width: 9000, dormer: { from: 4150, to: 8000, ...LOW }, wings: [{ x: [0, 4000], ...GABLE }] },
  "an end deep under the wing": {
    width: 9000,
    dormer: { from: 1000, to: 6000, ...LOW },
    wings: [{ x: [5000, 9000], ...GABLE }],
  },
  "a dormer through the whole wing": {
    width: 9000,
    dormer: { from: 1000, to: 8500, ...LOW },
    wings: [{ x: [3000, 7000], ...GABLE }],
  },
  "a wing on each side": {
    width: 12000,
    dormer: { from: 3500, to: 8500, ...LOW },
    wings: [
      { x: [0, 4000], ...GABLE },
      { x: [8000, 12000], ...GABLE },
    ],
  },
  "a narrow dormer inside a wing": {
    width: 9000,
    dormer: { from: 4200, to: 5400, eaves: 3300, pitch: 5 },
    wings: [{ x: [3000, 7000], ...GABLE }],
  },
  "a dormer higher than the wing's ridge": {
    width: 9000,
    dormer: { from: 1000, to: 8500, eaves: 3900, pitch: 2 },
    wings: [{ x: [3000, 7000], slope: "ridge y", pitch: 5, eaves: 2400 }],
  },
  "a mono-pitch wing": {
    width: 9000,
    dormer: { from: 1000, to: 5000, ...LOW },
    wings: [{ x: [3000, 7000], slope: "rise down", pitch: 15, eaves: 1900 }],
  },
  "a mono-pitch wing whose lining meets the main one": {
    width: 9000,
    dormer: { from: 1000, to: 5000, eaves: 2300, pitch: 20, ceiling: 1900 },
    wings: [{ x: [3000, 7000], slope: "rise down", pitch: 10, eaves: 1700, ceiling: 1295 }],
  },
};

/** The case as a plan `turnedPlan` can turn: the overhangs are 400 and 200, the main roof rises at 40° from 1720. */
export const dormerCase = ({ width, dormer: d, wings }: DormerCase): string => `plan "Case" {
  units mm
  level 1 "Upper floor" height 2600 clear 2400 {
    wall id=main exterior thickness 300 { (0,4000) (${width},4000) (${width},11000) (0,11000) close }
    room id=hall polygon (0,4000) (${width},4000) (${width},11000) (0,11000)
    ${wings
      .map(
        (
          { x: [a, b], slope, pitch, eaves, ceiling = eaves - 401 },
          i,
        ) => `wall id=w${i} exterior thickness 300 { (${a},0) (${b},0) (${b},4000) (${a},4000) close }
    room id=r${i} polygon (${a},0) (${b},0) (${b},4000) (${a},4000)
    roof overhang 200 wall w${i} ${slope} pitch ${pitch} eaves ${eaves} ceiling ${ceiling}${slope === "ridge y" ? ` flat ${Math.min(2400, eaves - 251)}` : ""}`,
      )
      .join("\n    ")}
    roof overhang 400 wall main ridge x pitch 40 eaves 1720 ceiling 1500 flat 2400 dormer up ${d.from} ${d.to} eaves ${d.eaves} pitch ${d.pitch} ceiling ${d.ceiling ?? 2400}
  }
}
`;

/** `turnedPlan` turns a dormer's side word; the two coordinates along its eave are turned here. */
export const turnDormers = (src: string, turn: (x: number, y: number) => readonly [number, number]): string =>
  src.replace(/dormer (\w+) (\d+) (\d+)/g, (_, side, from, to) => {
    const along = (v: number): number => turn(v, 0)[0] + turn(v, 0)[1] + 0;
    const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
    return `dormer ${side} (${a}) (${b})`;
  });
