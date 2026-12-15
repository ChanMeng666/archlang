/** The scripted replies the demo streams. Two plans with different wall colours, one static block. */
export const STUDIO = `plan "Garden studio" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,3600) (0,3600) close }
  room id=r_studio at (0,0) size 5000x3600 label "Studio" uses living
  door at (2500,3600) width 900 wall exterior hinge left swing in
}
`;

export const CABIN = `plan "Cabin" {
  style wall { fill "#7a1414" }
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r_cabin at (0,0) size 4000x3000 label "Cabin" uses bedroom
  door at (2000,3000) width 900 wall exterior hinge left swing in
}
`;

export const REPLY = `Here is the studio you described, with the door centred on the south wall:

\`\`\`arch
${STUDIO}\`\`\`

For comparison, a smaller cabin with dark walls:

\`\`\`arch
${CABIN}\`\`\`

The statement that places the door, on its own:

\`\`\`arch static
door at (2500,3600) width 900 wall exterior hinge left swing in
\`\`\`

Tell me which one to keep and I will continue from it.
`;

export const REPLY_WITHOUT_PLAN = `A plain answer with no plan in it.

- It has a list,
- and \`inline code\`.

\`\`\`ts
const area = 5 * 3.6; // m²
\`\`\`
`;
