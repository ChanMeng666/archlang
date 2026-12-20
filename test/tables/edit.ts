/** Room targets that do not identify a single editable literal. */
export const room = "room id=r at (0,0) size 3000x4000";
const column = (id: string, x: number) => `column id=${id} at (${x},0) size 300x300`;
const component = `component cell() { ${room} }`;
const parameter = `let p=3000\nroom id=r at (0,0) size p x 4000`;

// Body, requested id, refusal, optional diagnostic.
export const targets = [
  ["room at (0,0) size 3000x4000", "room_1", "room-id"],
  [`${room} label "Hall"`, "Hall", "room-id"],
  [room, "R", "room-id"],
  [room, "1", "room-id"],
  [room, "missing", "room-id"],
  ["column id=r at (0,0) size 300x300", "r", "room-id"],
  [`${room}\n${room}`, "r", "room-id", "E_DUP_ID"],
  [`${room} size 3000x4000`, "r", "duplicate-clause", "E_DUP_CLAUSE"],
  [`${room} size 3000x4000 column id=c at (9000,0) size 300x300`, "r", "duplicate-clause", "E_DUP_CLAUSE"],
  // The same error on something else is not the room's.
  [`${room} ${column("c", 0)} ${column("c", 900)}`, "r", "compile-error", "E_DUP_ID"],
  [`${room} ${column("r", 9000)}`, "r", "room-id", "E_DUP_ID"],
  [`${room} furniture bed at (500,500) size 1500x2000 size 1600x2000`, "r", "compile-error", "E_DUP_CLAUSE"],
  [component, "r", "not-root"],
  [`${component}\ncell() cell()`, "r", "not-root", "E_DUP_ID"],
  [`${component}\n${room} cell()`, "r", "room-id", "E_DUP_ID"],
  [`${component}\ncell()`, "r", "not-root"],
  [`${component}\nplace cell() as a at (0,0)`, "a.r", "not-root"],
  [`for i in 0..1 { ${room} }`, "r", "not-root"],
  [`for i in 0..2 { ${room} }`, "r", "not-root", "E_DUP_ID"],
  [`if true { ${room} }`, "r", "not-root"],
  [`if false { ${room} }`, "r", "not-root"],
  [`zone west { ${room} }`, "r", "not-root"],
  [`import "other.arch" as other\n${room}`, "r", "imports", "E_IMPORT_NOT_FOUND"],
  [`level 0 { ${room} }`, "r", "levels"],
  [`level 0 { ${room} } level 1 { ${room} }`, "r", "levels"],
  ["strip right at (0,0) gap 0 height 4000 { room id=r size 3000 }", "r", "unsupported-shape"],
  ["room id=r circle at (0,0) radius 1500", "r", "unsupported-shape"],
  ["room id=r polygon (0,0) (3000,0) (3000,4000)", "r", "unsupported-shape"],
  [`${room} room id=s right-of r size 3000x4000`, "s", "unsupported-shape"],
  [parameter, "r", "parameter"],
  [parameter.replace("size p", "size (p)"), "r", "expression"],
  [parameter.replace("size p", "size (p - 0)"), "r", "expression"],
  [room.replace("3000x", "(3000) x "), "r", "expression"],
  [room.replace("3000x", "3000 + 0 x "), "r", "expression"],
  [room.replace("3000x", "max(3000, 1) x "), "r", "expression"],
  ["axes { x at 0, 6000 y at 0, 5000 } room id=r at (0,0) size axis.2 x 4000", "r", "expression"],
  ["room id=r at (0,0) size 3000", "r", "compile-error", "E_PARSE"],
  [room.replace("3000x", "missing x "), "r", "compile-error", "E_UNKNOWN_REF"],
] as const;
