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

const reply = (id, words, source, more = {}) => ({
  id,
  revision: 1,
  text: `${words}\n\n\`\`\`arch\n${source}\`\`\`\n`,
  ...more,
});

export const BRIEF = {
  confirmed: ["The living room keeps at least 3,600 mm of clear width, measured between wall faces."],
  open: ["Whether the study window opens inwards over a desk: no sill height or opening was given."],
};

export const REPLY_A = reply("reply-1", "Both desks along the long wall. The living room has 3,850 mm clear.", PLAN_A);
export const REPLY_B = reply("reply-2", "The desks side by side. The living room has 3,600 mm clear.", PLAN_B);
/** Meets the brief as A does; only the armchair differs. */
export const REPLY_TURNED = reply("reply-late", "The first plan again, the armchair turned round.", PLAN_A_TURNED);

export const INSTRUCTION = "Make the desk nearest the door 1,600 mm long.";

/**
 * The example's stand-in for a model: the one edit above, made on the source the request carries
 * and on nothing else. A real host puts its model here.
 */
export function scriptedAnswer(request) {
  const source = request.source
    .replace("desk_near_door at (100,2300) size 700x1500", "desk_near_door at (100,2300) size 700x1600")
    .replace("desk_near_door at (1650,100) size 1500x700", "desk_near_door at (1600,100) size 1600x700");
  const id = `reply-to-${request.id.slice(0, 8)}`;
  if (source === request.source)
    return { id, revision: 1, text: "This scripted reply only knows the desk edit.", answers: request.id };
  return reply(id, "The desk nearest the door is 1,600 mm long. Nothing else changed.", source, {
    answers: request.id,
  });
}
