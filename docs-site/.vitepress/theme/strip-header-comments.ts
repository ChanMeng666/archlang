/**
 * Drop the leading `#` comment block from an ArchLang source: the home hero's plan only.
 *
 * The plan's file opens by saying what it is for, which is for a reader of the file; the page shows
 * the plan. The file on disk is untouched, and the `#z=` permalink carries it whole. Comments never
 * reach the compiler, so the drawing is byte-identical either way; `test/docs-hero-source.test.ts`
 * pins that, and the edge cases below.
 */

/**
 * `source` with its leading run of `#` comment lines removed, along with any blank
 * lines inside or directly after that run.
 *
 * Returns `source` UNCHANGED when there is no leading comment at all, and when the
 * file is nothing but comments and blank lines — stripping either would leave
 * an empty pane.
 */
export function stripHeaderComments(source: string): string {
  const lines = source.split("\n");
  let i = 0;
  let sawComment = false;
  while (i < lines.length) {
    const line = lines[i]!.trimStart();
    if (line.startsWith("#")) {
      sawComment = true;
      i++;
    } else if (line.trimEnd() === "") {
      i++;
    } else {
      break;
    }
  }
  // No header to strip, or nothing but a header: hand back the original bytes.
  if (!sawComment || i >= lines.length) return source;
  return lines.slice(i).join("\n");
}
