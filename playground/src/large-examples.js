// The two large curved-wall examples are read on their first pick. gen-static uses the
// same keys to recognise their shared links and drafts without fetching either source.
export const LARGE_EXAMPLES = {
  aquarium: async () => (await import("../../examples/aquarium.arch?raw")).default,
  library: async () => (await import("../../examples/library.arch?raw")).default,
};
