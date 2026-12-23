/**
 * A plan turned and mirrored in its own source text, for tests of roofs: every written point, the axis of each
 * `ridge` and each side word, so the result is a plan an author could write (a `place … rotate|mirror` is a frame
 * laid on a resolved piece). The source writes its rooms as `polygon`s, whole coordinates, and no other word
 * that names a side.
 */

type Turn = (x: number, y: number) => readonly [number, number];

/** The eight ways back onto the page's axes: four quarter turns, and each of them mirrored. */
export const TURNS: readonly (readonly [string, Turn])[] = [
  ["as written", (x, y) => [x, y]],
  ["a quarter turn", (x, y) => [-y, x]],
  ["a half turn", (x, y) => [-x, -y]],
  ["three quarter turns", (x, y) => [y, -x]],
  ["mirrored left to right", (x, y) => [-x, y]],
  ["mirrored top to bottom", (x, y) => [x, -y]],
  ["mirrored on one diagonal", (x, y) => [y, x]],
  ["mirrored on the other", (x, y) => [-y, -x]],
];

const SIDES = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
export type SideWord = keyof typeof SIDES;

export const turnedSide = (side: SideWord, turn: Turn): SideWord => {
  const [x, y] = turn(SIDES[side][0], SIDES[side][1]);
  return (Object.keys(SIDES) as SideWord[]).find((k) => SIDES[k][0] === x + 0 && SIDES[k][1] === y + 0)!;
};

export const turnedPlan = (source: string, turn: Turn): string =>
  source
    .replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => {
      const [a, b] = turn(Number(x), Number(y));
      return `(${a + 0},${b + 0})`;
    })
    .replace(/\bridge ([xy])\b/g, (_, axis) => `ridge ${(turn(1, 0)[0] === 0) === (axis === "x") ? "y" : "x"}`)
    .replace(/\b(up|down|left|right)\b/g, (side) => turnedSide(side as SideWord, turn));
