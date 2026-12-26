/**
 * Which gaps `W_EXTERIOR_RING_OPEN` names on each plan of `./ring-by-roof-plans.ts` (card RM9.615), by their ends in mm:
 * two points where walls stop, or the one point of a gap whose far side is another wall's face. `open`: with the
 * roof read; `bare`: with none carried. The counts beside the plans are the lengths of these lists.
 */
export const RING_GAPS: Readonly<Record<string, { open: readonly string[]; bare: readonly string[] }>> = {
  "gables on the line": { open: [], bare: ["0,1552 9000,1552", "0,5448 9000,5448"] },
  "gables written full width": { open: [], bare: ["0,0 9000,0", "0,7000 9000,7000"] },
  "one gable full width and one on the line": { open: [], bare: ["0,0 9000,1552", "0,7000 9000,5448"] },
  "gables with short returns along the line": { open: [], bare: ["600,1552 8400,1552", "600,5448 8400,5448"] },
  "three exterior gables over two rooms": { open: [], bare: ["0,1552 9000,1552", "0,5448 9000,5448"] },
  "200 mm gables flush with the outer face of the 400 mm wall below": {
    open: [],
    bare: ["-100,1552 9100,1552", "-100,5448 9100,5448"],
  },
  "100 mm gables ending 140 mm inside the line": { open: [], bare: ["0,1692 9000,1692", "0,5308 9000,5308"] },
  "100 mm gables ending 149.3 mm inside the line": { open: [], bare: ["0,1701 9000,1701", "0,5299 9000,5299"] },
  "100 mm gables ending 150.3 mm inside the line": {
    open: ["0,1702 9000,1702", "0,5298 9000,5298"],
    bare: ["0,1702 9000,1702", "0,5298 9000,5298"],
  },
  "100 mm gables ending 151 mm inside the line": {
    open: ["0,1703 9000,1703", "0,5297 9000,5297"],
    bare: ["0,1703 9000,1703", "0,5297 9000,5297"],
  },
  "a lined attic, gables on the lining's line": { open: [], bare: ["0,2085 9000,2085", "0,4915 9000,4915"] },
  "the attic beside the wing, drawn ends 48.3 mm inside": {
    open: [],
    bare: ["0,6200 11500,6200", "0,10140 11500,10140"],
  },
  "the same, each end 51 mm shorter: 99.3 mm": { open: [], bare: ["0,6251 11500,6251", "0,10089 11500,10089"] },
  "the same, each end 53 mm shorter: 101.3 mm": {
    open: ["0,6253 11500,6253", "0,10087 11500,10087"],
    bare: ["0,6253 11500,6253", "0,10087 11500,10087"],
  },
  "gables 1 m short of the line": {
    open: ["0,2552 9000,2552", "0,4448 9000,4448"],
    bare: ["0,2552 9000,2552", "0,4448 9000,4448"],
  },
  "gables on the line, the room still written 7000 deep": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "the attic beside the wing written from y 4400": {
    open: ["0,6200 11500,6200", "0,10140 11500,10140"],
    bare: ["0,6200 11500,6200", "0,10140 11500,10140"],
  },
  "an annex outside the roof, open to the south": {
    open: ["9000,1552 12000,1552"],
    bare: ["0,1552 12000,1552", "0,5448"],
  },
  "two rooms, a gable and a cross wall, the far gable missing": {
    open: ["0,1552 4500,1552", "0,5448 4500,5448"],
    bare: ["0,1552 4500,1552", "0,5448 4500,5448"],
  },
  "both gables missing, eaves walls only": {
    open: ["0,1552 0,5448", "9000,1552 9000,5448"],
    bare: ["0,1552 0,5448", "9000,1552 9000,5448"],
  },
  "a hole in one gable": {
    open: ["0,1552 9000,1552", "0,3000 0,3900", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,3000 0,3900", "0,5448 9000,5448"],
  },
  "a mono-pitch roof with its high side open": {
    open: ["0,1552 9000,1552", "0,7000 9000,7000"],
    bare: ["0,1552 9000,1552", "0,7000 9000,7000"],
  },
  "a full width gable with a return past each line": { open: [], bare: ["600,0 9000,1552", "600,7000 9000,5448"] },
  "an oblique gable crossing both lines": { open: [], bare: ["1400,0 9000,1552", "0,7000 9000,5448"] },
  "a gap in an interior cross wall between enclosed rooms": {
    open: [],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448", "4500,3000 4500,3900"],
  },
  "a room between the wings of a terrace": {
    open: [],
    bare: ["0,1552 2000,1552", "0,5448 9000,5448", "7000,1552 9000,1552", "3500,1552 5500,1552"],
  },
  "a room between the wings of a deck": {
    open: [],
    bare: ["0,1552 2000,1552", "0,5448 9000,5448", "7000,1552 9000,1552", "3500,1552 5500,1552"],
  },
  "a slanted gable carried to the line": { open: [], bare: ["0,5448 9000,5448", "900,1552 9000,1552"] },
  "a canopy of the attic's own inside the room, clear of the line": {
    open: [],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a balcony cut into the roof, walls round it to the line": {
    open: [],
    bare: ["0,1552 3000,1552", "0,5448 9000,5448", "6000,1552 9000,1552"],
  },
  "a terrace written as a room, walled the same way": {
    open: [],
    bare: ["0,1552 3000,1552", "0,5448 9000,5448", "6000,1552 9000,1552"],
  },
  "a corner terrace on the line of a gap between two rooms": {
    open: [],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "the same, the terrace written as a room": {
    open: [],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "the same, with a second gap in the cross wall": {
    open: [],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4000", "4500,4400 4500,4800"],
  },
  "the same, the wall past the gap thicker": {
    open: [],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with a deck in the gap": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with a deck against the drawn end of the wall": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with the west gable missing": {
    open: ["4500,5448 9000,5448", "4500,3600 4500,4500"],
    bare: ["4500,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with the east gable missing": {
    open: ["0,1552 4500,1552", "0,5448 4500,5448", "4500,3600 4500,4500"],
    bare: ["0,1552 4500,1552", "0,5448 4500,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with the terrace's side wall missing": {
    open: ["0,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
    bare: ["0,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with a gap that runs to the eaves": {
    open: ["4500,3600"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448"],
  },
  "a corner terrace with two rooms along one side of the gap": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with a second terrace on a second gap": {
    open: ["4500,3600 4500,4000", "4500,4400 4500,4800"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4000", "4500,4400 4500,4800"],
  },
  "a corner terrace with a wall along the eaves in front of the terrace, and none between the terrace and the room": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552 3000,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with a second gap that runs to the eaves": {
    open: ["4500,3600 4500,4000", "4500,4400"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4000"],
  },
  "a corner terrace with the wall past the gap thicker, its drawn end over the room's edge": {
    open: ["4500,3600 4500,5300"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,5300"],
  },
  "a corner terrace with the wall past the gap thicker, a deck beside the gap within reach of it": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,4500"],
  },
  "a corner terrace with the drawn end past the gap over the room's edge": {
    open: ["4500,3600 4500,5400"],
    bare: ["0,1552 4500,1552", "0,5448 9000,5448", "4500,3600 4500,5400"],
  },
  "a terrace set back from the eaves, one side wall missing, beside a gap further along that wall's line": {
    open: ["4500,3600 4500,4500"],
    bare: ["0,1552", "0,5448 9000,5448", "6500,1552 9000,1552", "4500,3600 4500,4500"],
  },
  "a terrace set back from the eaves with nothing on its east side but the gable": {
    open: ["0,1552", "0,5448 9000,5448", "6500,3600 6500,4500"],
    bare: ["0,1552", "0,5448 9000,5448", "6500,3600 6500,4500"],
  },
  "a cross wall whose ends extend beyond the shared room edge": {
    open: ["0,1552 4500,1852", "0,5448 4500,5148"],
    bare: ["0,1552 4500,1852", "0,5448 4500,5148"],
  },
  "a return past each line with a hole in the opposite gable": {
    open: ["600,0 9000,1552", "600,7000 9000,5448", "9000,3000 9000,3900"],
    bare: ["600,0 9000,1552", "600,7000 9000,5448", "9000,3000 9000,3900"],
  },
  "an interior cross wall with a gable missing": {
    open: ["0,1552 4500,1552", "0,5448 4500,5448", "4500,3000 4500,3900"],
    bare: ["0,1552 4500,1552", "0,5448 4500,5448", "4500,3000 4500,3900"],
  },
  "a side wall missing between terrace wings": {
    open: ["0,1552 2000,1552", "0,5448 9000,5448", "7000,1552 9000,1552", "3500,3200 5500,1552"],
    bare: ["0,1552 2000,1552", "0,5448 9000,5448", "7000,1552 9000,1552", "3500,3200 5500,1552"],
  },
  "a balcony cut into the roof with no wall round it": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a terrace written as a room, with no wall round it": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a balcony with one of its side walls missing": {
    open: ["0,1552 3000,1552", "0,5448 9000,5448", "6000,3000 9000,1552"],
    bare: ["0,1552 3000,1552", "0,5448 9000,5448", "6000,3000 9000,1552"],
  },
  "a dormer of the attic's own over part of the line": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a dormer whose front stands on the line": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a flat roof of the attic's own over the whole room": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a lantern of the attic's own, its ring inside the room: the room's ceiling is that roof": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "two roofs of the lower storey that disagree over the ring": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a room longer than the roof, its far gable past the roof's end": {
    open: ["0,1552 12000,1552", "0,5448 12000,5448"],
    bare: ["0,1552 12000,1552", "0,5448 12000,5448"],
  },
  "the same, with a gable at the roof's end too": {
    open: ["0,1552 12000,1552", "0,5448 12000,5448"],
    bare: ["0,1552 12000,1552", "0,5448 12000,5448"],
  },
  "a gable that ends 201 mm past the end of the 400 mm wall below": {
    open: ["0,1552 9201,1552", "0,5448 9201,5448"],
    bare: ["0,1552 9201,1552", "0,5448 9201,5448"],
  },
  "a partition where one gable should be": { open: ["600,1552 600,5448"], bare: ["600,1552 600,5448"] },
  "a lower storey with no written height": {
    open: ["0,1552 9000,1552", "0,5448 9000,5448"],
    bare: ["0,1552 9000,1552", "0,5448 9000,5448"],
  },
  "a slanted gable that stops 974 mm inside": {
    open: ["0,5448 9000,5448", "675,2526 9000,1552"],
    bare: ["0,5448 9000,5448", "675,2526 9000,1552"],
  },
  "both gables": { open: [], bare: ["0,6200 11500,6200", "0,10140 11500,10140"] },
  "a 900 mm hole in the east gable": {
    open: ["0,6200 11500,6200", "0,10140 11500,10140", "11500,7700 11500,8600"],
    bare: ["0,6200 11500,6200", "0,10140 11500,10140", "11500,7700 11500,8600"],
  },
  "the east gable 1000 mm shorter at one end": {
    open: ["0,6200 11500,7200", "0,10140 11500,10140"],
    bare: ["0,6200 11500,7200", "0,10140 11500,10140"],
  },
};
