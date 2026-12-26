/**
 * One table of measured digests, read by every law that pins the same payload of the same plan (card
 * RM9.579). `test/corpus-digests/` holds one table per digest function; a law names its rows and gets
 * their digests, so an agreed change of one plan's output edits one line and every law still asserts it.
 *
 * What may share a row: the same digest function over the same source with the same World. A law whose
 * payload differs (another function, a stripped API, a pin from before a named change) keeps its own literal.
 */

const HEX64 = /^[0-9a-f]{64}$/;

/** A law's row: a plan of the table by its name there, or the law's own name (or its own pin) with a digest. */
export type RowRef = string | readonly [name: string, digest: string];

export interface DigestTable {
  /** The digest of the row called `name`; throws when the table has none. */
  of(name: string): string;
  /** `[name, digest]` for each ref, in the order given; throws when there is none. */
  rows(refs: readonly RowRef[]): [string, string][];
  /** `[digest, name]` for each ref, in the order given; throws when there is none. */
  digestFirst(refs: readonly RowRef[]): [string, string][];
  /** Every row's name, in table order. */
  readonly names: readonly string[];
}

/** A second law name for a row already pinned in this table. */
type Alias = { readonly alias: string; readonly of: string };

/** A table named `id`, of `[digest, name]` rows: digest first, so that no row reads as a key and its value. */
export function digestTable(
  id: string,
  table: readonly (readonly [digest: string, name: string] | Alias)[],
): DigestTable {
  const byName = new Map<string, string>();
  const of = (name: string): string => {
    const digest = byName.get(name);
    if (digest === undefined) throw new Error(`${id}: no row is called "${name}"`);
    return digest;
  };
  for (const row of table) {
    const [digest, name] = "alias" in row ? [of(row.of), row.alias] : row;
    if (!HEX64.test(digest)) throw new Error(`${id}: the row "${name}" holds no SHA-256 digest`);
    if (byName.has(name)) throw new Error(`${id}: two rows are called "${name}"`);
    byName.set(name, digest);
  }
  const rows = (refs: readonly RowRef[]): [string, string][] => {
    // A law over no rows would pass without a comparison.
    if (refs.length === 0) throw new Error(`${id}: a law names no row`);
    return refs.map((ref) => (typeof ref === "string" ? [ref, of(ref)] : [ref[0], ref[1]]));
  };
  return {
    of,
    rows,
    digestFirst: (refs) => rows(refs).map(([name, digest]) => [digest, name]),
    names: [...byName.keys()],
  };
}
