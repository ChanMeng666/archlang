/**
 * The plans `test/metering-residue.test.ts` measures (card RM9.135): each is the worst shape found for
 * one piece of work, at a size a test can afford.
 */

/**
 * `wide` openings `width` long stacked on one wall, and one more narrow one than that on another, so
 * the median cut is narrow and sets the cut index's cell (25 mm): each wide cut then fills
 * `(width / 25 + 1) × 11` cells of it.
 */
export const wideCuts = (wide: number, width = 36000): string =>
  [
    'plan "P" {',
    "  units mm",
    `  wall id=a exterior thickness 250 { (0,0) (${width + 2000},0) }`,
    `  wall id=b exterior thickness 200 { (0,10000) (${width + 2000},10000) }`,
    `  for i in 0..${wide} { window at (${width / 2 + 1000} + i, 0) width ${width} wall a }`,
    `  for i in 0..${wide + 1} { window at (1000 + i * 20, 10000) width 10 wall b }`,
    "}",
  ].join("\n");

/**
 * `n` walls `length` long drawn over one another, 50 mm thick, and one 100 mm stub, its ends free, that makes the
 * median edge an end cap: every long face then fills `length / 50` cells of the split's index and
 * shares each of them with every other.
 */
export const longPile = (n: number, length: number): string =>
  [
    'plan "P" {',
    "  units mm",
    `  for i in 0..${n} { wall exterior thickness 50 { (-25,0) (${length + 25},0) } }`,
    "  wall exterior thickness 50 { (-25,5000) (75,5000) }",
    "}",
  ].join("\n");

/** `n` windows on one wall of a two-room plan, each `step` mm along from the last (0: at one place). */
export const stackedWindows = (n: number, step: number, grid?: number): string =>
  [
    'plan "P" {',
    "  units mm",
    ...(grid ? [`  grid ${grid}`] : []),
    `  wall id=w exterior thickness 200 { (0,0) (${12000 + n * step},0) (${12000 + n * step},6000) (0,6000) close }`,
    "  wall id=t partition thickness 100 { (5000,0) (5000,6000) }",
    '  room id=r at (0,0) size 5000x6000 label "Room" uses living',
    `  room id=q at (5000,0) size ${7000 + n * step}x6000 label "Den" uses office`,
    "  door id=e at (2000,6000) width 900 wall w",
    "  door id=d at (5000,3000) width 900 wall t",
    `  for i in 0..${n} { window at (3000 + i * ${step}, 0) width 900 wall w }`,
    "}",
  ].join("\n");

/**
 * As {@link stackedWindows}, on a wall drawn as `parts` runs in line: reading an opening's junctions
 * there is itself counted, for every pair it is in.
 */
export const stackedOnRuns = (n: number, step: number, parts: number): string => {
  const length = 12000 + n * step;
  const part = length / parts;
  return [
    'plan "P" {',
    "  units mm",
    ...Array.from(
      { length: parts },
      (_, k) => `  wall id=s${k} exterior thickness 200 { (${k * part},0) (${(k + 1) * part},0) }`,
    ),
    `  wall id=w exterior thickness 200 { (${length},0) (${length},6000) (0,6000) (0,0) }`,
    `  room id=r at (0,0) size ${length}x6000 label "Room" uses living`,
    "  door id=e at (2000,6000) width 900 wall w",
    `  for i in 0..${n} { window at (${part} + i * ${step}, 0) width 900 }`,
    "}",
  ].join("\n");
};
