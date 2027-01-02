/** Programs with no `back` clause whose own names are the words of `furniture <kind> back … depth … side …`: bindings,
 *  ids, kinds, a component and its parameters, and a loop variable. Each compiled before the clause existed. */

const plan = (body: string): string => `plan "Names" {\n  units mm\n  grid 50\n  ${body}\n}\n`;

export const BACK_LINE_NAMES: Readonly<Record<string, string>> = {
  "bindings back, depth and side in every clause": plan(
    "let back = 600 let depth = 700 let side = 2000\n  room id=r at (0,0) size 6000x5000\n  furniture worktop at (back,depth) size side x depth\n  furniture counter at (back,3000) size side x back clear front depth",
  ),
  "bindings back, depth and side set after a piece": plan(
    "let back = 100 let depth = 100 let side = 900\n  furniture worktop at (0,0) size 2000x600\n  back = 300\n  furniture desk at (back,1000) size 1400x700\n  depth = 200\n  furniture desk at (3000,1000) size 1400x700\n  side = depth\n  furniture chair at (back,side) size 450x450",
  ),
  "ids back, depth and side": plan(
    "room id=back at (0,0) size 4000x4000\n  furniture worktop id=depth at (100,100) size 2000x600 in back\n  furniture id=side counter at (100,2000) size 2000x600 clear front 600",
  ),
  "kinds back, depth and side": plan(
    'furniture back at (0,0) size 600x600 label "B"\n  furniture depth at (1000,0) size 600x600 label "D"\n  furniture side polygon (2000,0) (3000,0) (3000,800) label "S"\n  furniture worktop at (0,2000) size 2000x600 clear front 900 allow back allow depth',
  ),
  "component back called after a piece": plan(
    "component back(depth, side) { furniture worktop at (depth,side) size 2000x600 }\n  furniture counter at (0,0) size 2000x600\n  back(300, 2000)\n  place back(400, 3000) as depth at (100,100) rotate 90",
  ),
  "component depth and a loop over side": plan(
    "component depth(back) { furniture chair at (back,0) size 450x450 }\n  for side in 0..3 { furniture desk at (side * 2000, 1000) size 1400x700 }\n  for back in 0..2 { depth(back * 600) }\n  place depth(600) as side at (0,3000)",
  ),
  "a wall called back, its side and a stool behind": plan(
    "wall id=back exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  let depth = 600\n  furniture worktop against wall back segment 0 offset 1500 side left size 2000 x depth\n  furniture stool at (1000,2000) size 400x400",
  ),
};
