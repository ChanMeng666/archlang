/**
 * What `npm pack --json` printed, as a list of packages in the order npm printed them. npm 10 and 11
 * print an array; npm 12 prints an object keyed by package name (card RM9.384). The entries are the
 * same, so a test that reads them through here sees one shape, and still counts and names them itself.
 */
export function packedList<T>(stdout: string): T[] {
  return Object.values(JSON.parse(stdout) as Record<string, T> | T[]);
}
