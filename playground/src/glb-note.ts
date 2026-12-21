/**
 * The words beside Share → Export → GLB (ruling PG-D5; card X5's note): what the browser writes,
 * and that it does not check it, as the CLI does. Apart from glb-export.ts and preview3d.ts so the
 * startup chunk can put the note in the menu without loading the writer or three.js.
 *
 * RM9.354: the short lead stays visible; the CLI validator command waits in a `<details>` so the
 * Export group stays scannable.
 */

/** The package's own command for the validated GLB of a plan file. */
export const GLB_COMMAND = "npx -y @chanmeng666/archlang-3d build plan.arch -o plan.glb";
/** The note's words around {@link GLB_COMMAND}. */
export const GLB_NOTE_LEAD = "The whole plan as a GLB, written in your browser and not validated here.";
export const GLB_NOTE_TAIL = " writes the same file and checks it with the Khronos glTF validator.";

/** Write the note into `el`: the lead, then the CLI check behind a disclosure. */
export function fillGlbNote(el: HTMLElement): void {
  const doc = el.ownerDocument;
  const lead = doc.createElement("p");
  lead.className = "tools-note-lead";
  lead.textContent = GLB_NOTE_LEAD;

  const details = doc.createElement("details");
  details.className = "tools-tech";
  const summary = doc.createElement("summary");
  summary.textContent = "Validate with the CLI";
  const body = doc.createElement("p");
  body.className = "tools-note-tech";
  const cmd = doc.createElement("code");
  cmd.className = "tools-code";
  cmd.textContent = GLB_COMMAND;
  body.append(cmd, GLB_NOTE_TAIL);
  details.append(summary, body);

  el.replaceChildren(lead, details);
}
