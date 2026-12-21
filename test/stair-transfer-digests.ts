/** The two new stair-safety files. All nine laws read the same stairLawDigest. */
// Both files are new with the rule, so no earlier row is replaced.
const pins = [
  ["next-flight.arch", "21d1a7d918e69aa8270348fa9b96feebdf83fb7cce8bafe4a105b22fa37b9442"],
  ["next-flight.clean.arch", "0d4b965199b8d5104d7087d7e4c751ddab39c473dfadbe2daefd6f1539bc4a9b"],
] as const;

// These older tables take the digest first and the full corpus path second.
export const TRANSFER_ROWS = pins.map(([name, digest]): [string, string] => [
  digest,
  "test/defect-corpus/stair-safety/" + name,
]);
