/**
 * The draft that lints clean and breaks its `keep`: the counterexample to reading a clean `POST /check`
 * report as "the requirements are met" (card AF50; the control in the product roadmap's
 * `design/chat-replies.md`, "What a successful call proves").
 *
 * A study and a living room inside outside-wall centrelines of 7,000 by 4,200 mm, 200 mm exterior
 * walls and a 100 mm partition. The original agreement put the partition at x = 3,000 and kept
 * `keep min clear lounge 3600`; this draft moved the partition 400 mm right and kept the minimum.
 * The living room now spans 3,600 mm on centrelines and 3,600 - 50 - 100 = 3,450 mm clear across x
 * (4,000 mm clear down y), so the keep is 150 mm short: strict lint passes, and strict `validate`
 * reports `W_KEEP_VIOLATED`. Doors and windows are there so that nothing else is reported.
 */
export const KEEP_SHORT = `plan "Study and living room" {
  units mm
  wall id=ext exterior thickness 200 { (0,0) (7000,0) (7000,4200) (0,4200) close }
  wall id=p partition thickness 100 { (3400,0) (3400,4200) }
  room id=study at (0,0) size 3400x4200 label "Study"
  room id=lounge at (3400,0) size 3600x4200 label "Living room"
  door on lounge.right at center width 900 swing into lounge
  door between lounge and study at center width 800 swing into study
  window on study.top width 1500
  window on lounge.top width 2000
  keep min clear lounge 3600
}
`;

/**
 * The same draft with the keep graded `soft`: nothing raises a broken soft keep, so strict lint and
 * strict `validate` are both clean, and only `describe`'s `keeps` say it does not hold.
 */
export const KEEP_SHORT_SOFT = KEEP_SHORT.replace("keep min clear lounge 3600\n", "keep min clear lounge 3600 soft\n");

/** The same draft with the keep graded `advisory`: `validate` reports it no more than a soft one. */
export const KEEP_SHORT_ADVISORY = KEEP_SHORT.replace(
  "keep min clear lounge 3600\n",
  "keep min clear lounge 3600 advisory\n",
);

/**
 * The draft with no keep and a note of 14,999 characters, more than the 200 lines of 57 a drawing may
 * hold: lint reads no notes, and drawing the plan is `E_DRAWING_LIMIT`.
 */
export const NOTES_TOO_LONG = KEEP_SHORT.replace(
  "  keep min clear lounge 3600\n",
  `  notes "${"word ".repeat(3000).trim()}"\n`,
);

/**
 * The draft with a wall and no door between the rooms, and no keep: the study cannot be reached, and a
 * brief that asks for the two rooms to connect is missed.
 */
export const STUDY_SHUT = KEEP_SHORT.replace(
  "  door between lounge and study at center width 800 swing into study\n",
  "",
).replace("  keep min clear lounge 3600\n", "");

/**
 * The draft with no keep and the study drawn 200 mm into the living room, each room with its own
 * outside door: strict lint is clean, and only compiling raises `W_ROOM_OVERLAP` (a warning, which fails
 * a strict check).
 */
export const ROOMS_OVERLAP = KEEP_SHORT.replace("size 3400x4200", "size 3600x4200")
  .replace(
    "door between lounge and study at center width 800 swing into study",
    "door on study.left at center width 900 swing into study",
  )
  .replace("  keep min clear lounge 3600\n", "");

/** A brief {@link STUDY_SHUT} misses in the two conditions `validate` only advises on. */
export const ADVISED_BRIEF = {
  rooms: 2,
  adjacency: { requiredEdges: { "living-room": ["study"] }, source: "brief" },
  reachable: true,
};

/** A brief the draft misses (three rooms; it has two): `validate` fails it, `/check` never reads it. */
export const MISSED_BRIEF = { rooms: 3 } as const;
