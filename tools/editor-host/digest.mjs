// The SHA-256 the editor-host examples give a source, a request or a table, as text.
import { createHash } from "node:crypto";

export const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
