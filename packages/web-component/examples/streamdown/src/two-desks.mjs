/**
 * The two-desk brief (docs/plans/product-roadmap/design/chat-replies.md): a study beside a living
 * room that must keep 3,600 mm of clear width. Both plans meet the brief, so nothing in a check
 * says which one the person wants. Invented for this example.
 */
const plan = (wallX, desks, chair) => `plan "Two desks, ${wallX === 3000 ? "along the wall" : "side by side"}" {
  # The partition's centreline; the living room keeps its minimum below.
  let wall_x = ${wallX}
  wall exterior thickness 200 { (0,0) (7000,0) (7000,4200) (0,4200) close }
  wall partition thickness 100 { (wall_x,0) (wall_x,4200) }
  room id=study at (0,0) size wall_x x 4200 label "Study" uses office
  room id=lounge at (wall_x,0) size 7000-wall_x x 4200 label "Living" uses living
  door id=d_study at (wall_x,3500) width 900 wall partition hinge left swing out
  door id=d_entry at (5000,4200) width 900 wall exterior hinge left swing in
  window id=w_study at (0,2100) width 1200 wall exterior
  window id=w_lounge at (7000,2100) width 1800 wall exterior
${desks}
  furniture armchair id=chair at (5400,1200) size 800x800 rotate ${chair}
  keep min clear lounge 3600
}
`;

/** A: both desks along the long wall; the living room is 3,850 mm clear. */
export const PLAN_A = plan(
  3000,
  `  furniture desk id=desk_far at (100,300) size 700x1500 rotate 270
  furniture desk id=desk_near_door at (100,2300) size 700x1500 rotate 270`,
  0,
);

/** B: the partition 250 mm further right, the desks side by side; 3,600 mm clear, exactly the minimum. */
export const PLAN_B = plan(
  3250,
  `  furniture desk id=desk_far at (100,100) size 1500x700
  furniture desk id=desk_near_door at (1650,100) size 1500x700`,
  0,
);

/** A again with one difference outside the brief: the armchair faces the other way. */
export const PLAN_A_TURNED = PLAN_A.replace("size 800x800 rotate 0", "size 800x800 rotate 180");
