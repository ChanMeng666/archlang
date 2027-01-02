/** The plans the `sections` tests read: the design's own (`docs/plans/product-roadmap/design/stacked-appliances.md`), and
 *  programs that use the block's words as names of their own. */

export const plan = (body: string): string => `plan "Kitchen" {\n  units mm\n  ${body}\n}\n`;

/** The stack of the request: an oven from 300 mm and a microwave over it, 2400 mm in all. */
export const STACK =
  "sections height 2400 { drawer height 300 oven height 600 microwave height 450 cabinet height 1050 }";

/** One kitchen with the request's cabinet, its 915 mm front to the left. */
export const kitchen = (block = STACK, more = ""): string =>
  plan(
    `room id=k at (0,0) size 5273x3600 uses kitchen
  wall exterior thickness 200 { (0,0) (5273,0) (5273,3600) (0,3600) close }
  door on k.bottom at 2500 from start width 900
  window on k.left at center width 1500
  furniture tall_cabinet id=tall at (4523,100) size 650x915 rotate 90 clear front 900 in k ${block}${more}
  schedule fixtures`,
  );

/** The same kitchen twice, turned and mirrored, on two storeys. */
export const STOREYS = `plan "Two kitchens" {
  units mm
  component kitchen() {
    furniture tall_cabinet id=tall at (0,0) size 915x650 ${STACK}
  }
  level 0 {
    room id=low at (0,0) size 9000x9000
    wall id=a exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    place kitchen() as a at (4000,4000) rotate 90
  }
  level 1 {
    room id=high at (0,0) size 9000x9000
    wall id=b exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    place kitchen() as b at (4000,4000) rotate 180 mirror x
  }
}
`;

/** Programs with no `sections` block whose own names are its words. */
export const SECTION_NAMES: Readonly<Record<string, string>> = {
  "ids sections, drawer, oven, microwave and cabinet": plan(
    "furniture tall_cabinet id=sections at (0,0) size 600x600\n  furniture oven id=oven at (700,0) size 600x600\n  furniture fridge id=microwave at (1400,0) size 600x600\n  room id=drawer at (6000,0) size 2000x2000\n  furniture larder id=cabinet at (2100,0) size 600x600 clear front 900",
  ),
  "component sections called after a tall cabinet": plan(
    "component sections(n) { furniture stool at (n,1100) size 400x400 }\n  furniture tall_cabinet at (0,0) size 600x600\n  sections(300)",
  ),
  "binding sections set after a tall cabinet": plan(
    "let sections = 1000\n  furniture pantry at (0,0) size 600x600\n  sections = 1200\n  furniture stool at (sections,1100) size 400x400",
  ),
  "binding sections in a tall cabinet's clauses": plan(
    "let sections = 600 let cabinet = 900\n  furniture larder at (0,0) size sections x 600 clear front cabinet",
  ),
  "the kind sections, placed and after `allow`": plan(
    "furniture table id=t at (1000,0) size 1000x1000 clear sides 600 allow sections\n  furniture sections at (500,200) size 400x400",
  ),
  "a broken plan: a word after a piece that is no clause": plan(
    "furniture tall_cabinet at (0,0) size 600x600 section 3\n  furniture oven at (0,0) shelves 2",
  ),
};
