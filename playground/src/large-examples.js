// Top-level examples whose source loads on the first pick. gen-static reads the
// same keys to recognise shared links and drafts before the sources arrive.
export const LARGE_HOMES = {
  "courtyard-house": async () => (await import("../../examples/courtyard-house.arch?raw")).default,
  "garden-house": async () => (await import("../../examples/garden-house.arch?raw")).default,
};

export const LARGE_EXAMPLES = {
  ...LARGE_HOMES,
  aquarium: async () => (await import("../../examples/aquarium.arch?raw")).default,
  library: async () => (await import("../../examples/library.arch?raw")).default,
};
