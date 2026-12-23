/**
 * The inline rows of the entrance-steps byte law (`test/outdoor-steps-byte-identity.test.ts`), none of which
 * writes the clause: every surface form, and programs whose own names are the clause's words, on the line after a
 * surface (where the clause must not read them).
 */

const inline = (body: string): string =>
  `plan "S" {\n  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  room id=a at (0,0) size 6000x5000 label "Hall" uses hall\n  door id=d on s at 3000 width 900\n${body}\n}\n`;

const WORDS = ["steps", "risers", "going", "drop"] as const;
const SURFACE = `  outdoor id=o paving at (2000,-1500) size 2000x1400 label "Podest"`;

export const OUTDOOR_STEPS_INLINE: Readonly<Record<string, string>> = {
  "every surface form": inline(
    `${SURFACE}\n  outdoor deck at (0,5100) label "Deck" size 2000x1500\n  outdoor water polygon (3000,5100) (5000,5100) (4000,7000)\n  outdoor balcony at (6100,0) size 1200x2000 rail right`,
  ),
  ...Object.fromEntries(
    WORDS.flatMap((w) => [
      [
        `component ${w} after a surface`,
        inline(`  component ${w}(w) { column at (0,0) size w x w }\n${SURFACE}\n  ${w}(200)`),
      ],
      [
        `binding ${w} after a surface`,
        inline(`  let ${w} = 3\n${SURFACE}\n  ${w} = 200\n  column at (500,500) size ${w} x ${w}`),
      ],
      [`an id ${w}`, inline(`  outdoor id=${w} paving at (2000,-1500) size 2000x1400`)],
      // Each is one slip from a word of the clause, on lines the clause is never read on.
      [`a slip near ${w} on a room`, inline(`  room id=b at (0,6000) size 2000x2000 ${w}s 3`)],
    ]),
  ),
  "a malformed room line": inline(`  room id=b at (0,6000) size 2000x2000 stepz down`),
};
