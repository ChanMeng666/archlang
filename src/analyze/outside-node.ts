/**
 * Which nodes of the access graph are the outside.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads it.
 */
import { EXTERIOR_NODE } from "./connectors.js";
import { CLOSED_NODE } from "./access-graph.js";

/** Is graph node `n` the ground outside: the exterior, or ground closed off from the street
 *  (`AccessEdge.closedGround`)? A balcony's own node (`balconyNode`) is not. */
export const isOutsideNode = (n: string): boolean => n === EXTERIOR_NODE || n.startsWith(CLOSED_NODE);
