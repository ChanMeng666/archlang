// Two rectangles. All inputs are lengths in mm. No source, compiler or host data structures.
export function byHand(x, width, exterior, partition, livingMin, studyMin) {
  const inset = exterior / 2 + partition / 2;
  const depth = 5000 - exterior;
  const living = Math.min(x - inset, depth);
  const study = Math.min(width - inset - x, depth);

  // The old drawing requires 3800 and 3300 clear. Intersect that interval with
  // the new numbers measured (wrongly) on centrelines, then separately on faces.
  const left = 3800 + inset;
  const right = width - inset - 3300;
  return {
    living,
    study,
    nominal: depth >= 3800 && x >= Math.max(left, livingMin) && x <= Math.min(right, width - studyMin),
    qualifies:
      depth >= Math.max(3800, livingMin, studyMin) &&
      x >= Math.max(left, livingMin + inset) &&
      x <= Math.min(right, width - inset - studyMin),
  };
}
