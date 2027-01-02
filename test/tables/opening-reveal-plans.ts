/**
 * Plans that use `reveal` and `frame` as names of their own, for the byte-identity law of a window's
 * and a door's `reveal … frame …` clauses (`test/opening-reveal-byte-identity.test.ts`). None writes a clause. All compile at
 * `main` without them.
 */

const plan = (head: string, tail: string): string => `plan "Reveal" {
  units mm
${head}
  room id=a at (0,0) size 6000x4000 label "Hall" uses living
  wall id=w exterior thickness 720 { (-360,-360) (6360,-360) (6360,4360) (-360,4360) close }
${tail}
}`;

const PART = (word: string): string => `  component ${word}(n) { column id=c at (n,2000) size 300x300 }`;

const names = (word: string): Record<string, string> => ({
  [`component ${word} called after a window`]: plan(
    PART(word),
    `  window id=x on w at 2000 width 1200\n  ${word}(2000)`,
  ),
  [`component ${word} called on the window's own line`]: plan(
    PART(word),
    `  window id=x on w at 2000 width 1200 ${word}(2000)`,
  ),
  [`component ${word} called on the line of a window that writes every clause`]: plan(
    PART(word),
    `  window id=x casement at (1640,-360) width 1200 wall w hinge left sill 800 head 2000 ${word}(2000)`,
  ),
  [`component ${word} called after a door`]: plan(PART(word), `  door id=d on w at 2000 width 900 ${word}(2000)`),
  [`component ${word} placed`]: plan(
    PART(word),
    `  window id=x on w at 2000 width 1200\n  place ${word}(500) as p at (2000,0)`,
  ),
  [`binding ${word} set after a window`]: plan(
    `  let ${word} = 2000`,
    `  window id=x on w at 2000 width 1200\n  ${word} = 300\n  column id=c at (4000,2000) size ${word} x 300`,
  ),
  [`binding ${word} set on the window's own line`]: plan(
    `  let ${word} = 2000`,
    `  window id=x on w at 2000 width 1200 ${word} = 300\n  column id=c at (4000,2000) size ${word} x 300`,
  ),
  [`binding ${word} read by a window's clauses`]: plan(
    `  let ${word} = 900`,
    `  window id=x on w at ${word} width ${word} sill ${word} head ${word} + 900`,
  ),
  [`component ${word} called after a window in a one-line loop`]: plan(
    PART(word),
    `  for i in 0..1 { window on w at 1500+i*2000 width 900 ${word}(1500+i*2000) }`,
  ),
  [`component ${word} called after a window in a one-line if`]: plan(
    PART(word),
    `  if 1 < 2 { window id=x on w at 2500 width 900 ${word}(2000) }`,
  ),
  [`component ${word} called on the door's own line`]: plan(
    PART(word),
    `  door id=d on w at 2000 width 900 swing inward ${word}(2000)`,
  ),
  [`component ${word} called on the line of a door that writes every clause`]: plan(
    PART(word),
    `  door id=d at (1640,-360) width 900 wall w hinge left swing in leaf 826 clear opening 765 head 2000 ${word}(2000)`,
  ),
  [`component ${word} called after a door in a one-line loop`]: plan(
    PART(word),
    `  for i in 0..1 { door on w at 1500+i*2000 width 900 ${word}(1500+i*2000) }`,
  ),
  [`binding ${word} set on the door's own line`]: plan(
    `  let ${word} = 2000`,
    `  door id=d on w at 2000 width 900 ${word} = 300\n  column id=c at (4000,2000) size ${word} x 300`,
  ),
  [`binding ${word} read by a door's clauses`]: plan(
    `  let ${word} = 900`,
    `  door id=d on w at ${word} width ${word} leaf ${word} - 74 clear opening ${word} - 135 head ${word} + 1100`,
  ),
  [`door id ${word} on a wall of that name`]: plan(
    `  wall id=${word} partition thickness 200 { (3000,0) (3000,4000) }`,
    `  door id=${word}1 on ${word} at 2500 width 900\n  door id=d at (3000,1000) width 900 wall ${word}`,
  ),
  [`ids ${word}`]: plan(
    "",
    `  window id=${word} on w at 2500 width 900\n  column id=${word}2 at (4000,2000) size 300x300`,
  ),
});

export const OPENING_REVEAL_NAMES: Readonly<Record<string, string>> = {
  ...names("reveal"),
  ...names("frame"),
  "rooms outside and inside, either side of a partition": `plan "Sides" {
  units mm
  room id=outside at (0,0) size 3000x3000 label "Out"
  room id=inside at (3200,0) size 3000x3000 label "In"
  wall id=p partition thickness 200 { (3100,0) (3100,3000) }
  window id=x on p at 1500 width 900
}`,
};
