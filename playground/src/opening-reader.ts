/** Synchronous calls in the playground build. Only opening-core imports the real
 * entry. Never turn an absent reader into a measurement or a source diagnostic. */
type Reader = typeof import("archlang/opening-measure");
let reader: Reader | undefined;
export let openingUrl: string | undefined;

export function installOpenings(url: string, functions: Reader): void {
  reader = functions;
  openingUrl = url;
}

export const OPENING_FAILED = new Error("Part of this drawing did not load. Reload the page to try again.");

/** Preflight is only a shortcut. Recover a missed read once, whether it
 * throws here or arrives as a worker rejection. Never catch the replay. */
export function withOpeningRetry<T>(read: () => T, retry: () => T): T;
export function withOpeningRetry(read: () => unknown, retry: () => unknown) {
  function failed(error: unknown) {
    if (error !== OPENING_FAILED) throw error;
    return retry();
  }
  try {
    const result = read();
    return result instanceof Promise ? result.catch(failed) : result;
  } catch (error) {
    return failed(error);
  }
}

function required(): Reader {
  if (!reader) throw OPENING_FAILED;
  return reader;
}

export const measureOpening: Reader["measureOpening"] = (...args) => required().measureOpening(...args);
export const jambText: Reader["jambText"] = (...args) => required().jambText(...args);

// What only a plan with a `roof` runs (src/elements/roof-body.ts). The definitions of `roof` and `roof_window` stay
// in the compiler and call these. vite.config.js puts this module in the place of the built file that holds them, so
// a name another built file takes from there and this one lacks fails the build.
export const parseRoof: Reader["parseRoof"] = (...args) => required().parseRoof(...args);
export const resolveRoof: Reader["resolveRoof"] = (...args) => required().resolveRoof(...args);
export const settleRoof: Reader["settleRoof"] = (...args) => required().settleRoof(...args);
export const transformRoof: Reader["transformRoof"] = (...args) => required().transformRoof(...args);
export const parseRoofWindow: Reader["parseRoofWindow"] = (...args) => required().parseRoofWindow(...args);
export const resolveRoofWindow: Reader["resolveRoofWindow"] = (...args) => required().resolveRoofWindow(...args);
export const transformRoofWindow: Reader["transformRoofWindow"] = (...args) => required().transformRoofWindow(...args);
export const axisRectangle: Reader["axisRectangle"] = (...args) => required().axisRectangle(...args);
export const convexParts: Reader["convexParts"] = (...args) => required().convexParts(...args);
export const faceOrder: Reader["faceOrder"] = (...args) => required().faceOrder(...args);
export const insideFace: Reader["insideFace"] = (...args) => required().insideFace(...args);
export const offsetRingOutward: Reader["offsetRingOutward"] = (...args) => required().offsetRingOutward(...args);
export const offsetSupport: Reader["offsetSupport"] = (...args) => required().offsetSupport(...args);
export const planeOf: Reader["planeOf"] = (...args) => required().planeOf(...args);
export const zAt: Reader["zAt"] = (...args) => required().zAt(...args);

// What only an island's `seating` clause runs (src/elements/seating.ts), in the same way.
export const readSeating: Reader["readSeating"] = (...args) => required().readSeating(...args);
export const resolveSeating: Reader["resolveSeating"] = (...args) => required().resolveSeating(...args);
export const settleSeating: Reader["settleSeating"] = (...args) => required().settleSeating(...args);
export const seatingOf: Reader["seatingOf"] = (...args) => required().seatingOf(...args);
export const symbolCabinet: Reader["symbolCabinet"] = (...args) => required().symbolCabinet(...args);
export const drawSeating: Reader["drawSeating"] = (...args) => required().drawSeating(...args);

// What only a shower's `drain channel` clause runs (src/elements/shower-drain.ts), in the same way.
export const channelOf: Reader["channelOf"] = (...args) => required().channelOf(...args);
export const drainSwatch: Reader["drainSwatch"] = (...args) => required().drainSwatch(...args);
export const drawDrain: Reader["drawDrain"] = (...args) => required().drawDrain(...args);
export const readDrain: Reader["readDrain"] = (...args) => required().readDrain(...args);
export const resolveDrain: Reader["resolveDrain"] = (...args) => required().resolveDrain(...args);
export const settleDrain: Reader["settleDrain"] = (...args) => required().settleDrain(...args);

// What only a piece drawn from its back line runs (src/elements/back-line.ts), in the same way.
export const backClauses: Reader["backClauses"] = (...args) => required().backClauses(...args);
export const backLineCost: Reader["backLineCost"] = (...args) => required().backLineCost(...args);
export const bentBacks: Reader["bentBacks"] = (...args) => required().bentBacks(...args);
export const bentFaces: Reader["bentFaces"] = (...args) => required().bentFaces(...args);
export const drawBackLine: Reader["drawBackLine"] = (...args) => required().drawBackLine(...args);
export const drawnAlong: Reader["drawnAlong"] = (...args) => required().drawnAlong(...args);
export const frontPhrase: Reader["frontPhrase"] = (...args) => required().frontPhrase(...args);
export const frontsOfBack: Reader["frontsOfBack"] = (...args) => required().frontsOfBack(...args);
export const placeBackLine: Reader["placeBackLine"] = (...args) => required().placeBackLine(...args);
export const readBackLine: Reader["readBackLine"] = (...args) => required().readBackLine(...args);
export const resolveBackLine: Reader["resolveBackLine"] = (...args) => required().resolveBackLine(...args);
export const standingArms: Reader["standingArms"] = (...args) => required().standingArms(...args);
export const setInto: Reader["setInto"] = (...args) => required().setInto(...args);
export const worktopsFirst: Reader["worktopsFirst"] = (...args) => required().worktopsFirst(...args);
export const standingFronts: Reader["standingFronts"] = (...args) => required().standingFronts(...args);
export const turnedLine: Reader["turnedLine"] = (...args) => required().turnedLine(...args);

// What only a tall cabinet's `sections` runs (src/elements/cabinet-sections.ts), in the same way.
export const readSections: Reader["readSections"] = (...args) => required().readSections(...args);
export const startsSections: Reader["startsSections"] = (...args) => required().startsSections(...args);
export const resolveSections: Reader["resolveSections"] = (...args) => required().resolveSections(...args);

// What only a plan written in feet and inches runs (src/written-reading.ts, RM9.945).
export const onWrittenFaces: Reader["onWrittenFaces"] = (...args) => required().onWrittenFaces(...args);
export const resolvedOn: Reader["resolvedOn"] = (...args) => required().resolvedOn(...args);
export const writtenRoomsOf: Reader["writtenRoomsOf"] = (...args) => required().writtenRoomsOf(...args);

// What only `dims auto` runs on a side of a building that an arc has to tell (src/facade-arcs.ts). No word of the source
// shows it, so the preflight does not ask for it, and the first such plan is drawn again once the reader is in.
export const readArcs: Reader["readArcs"] = (...args) => required().readArcs(...args);

// Why an opening placed by relation is refused, and what to write instead (src/opening-refusals.ts, EMBED-SLIM7). A
// source asks for `placeCorner` by its words. The compile that meets another ends, loads the reader and runs once more.
export const cornerOnWall: Reader["cornerOnWall"] = (...args) => required().cornerOnWall(...args);
export const pairReadRefusal: Reader["pairReadRefusal"] = (...args) => required().pairReadRefusal(...args);
export const edgeChoices: Reader["edgeChoices"] = (...args) => required().edgeChoices(...args);
export const refusePick: Reader["refusePick"] = (...args) => required().refusePick(...args);
export const placeCorner: Reader["placeCorner"] = (...args) => required().placeCorner(...args);
export const refuseApart: Reader["refuseApart"] = (...args) => required().refuseApart(...args);
export const refuseAxisLabels: Reader["refuseAxisLabels"] = (...args) => required().refuseAxisLabels(...args);
export const refuseOnRun: Reader["refuseOnRun"] = (...args) => required().refuseOnRun(...args);
export const refuseOverlap: Reader["refuseOverlap"] = (...args) => required().refuseOverlap(...args);
export const refusePosition: Reader["refusePosition"] = (...args) => required().refusePosition(...args);
export const refuseUnseen: Reader["refuseUnseen"] = (...args) => required().refuseUnseen(...args);

// Where a piece refused by `against wall` would stand (src/elements/furniture-beside.ts), in the same way, and what
// only a `retaining` wall runs (src/elements/soil-band-cuts.ts).
export const besideRoom: Reader["besideRoom"] = (...args) => required().besideRoom(...args);
export const bandsOf: Reader["bandsOf"] = (...args) => required().bandsOf(...args);

// What an error suggests for a misspelt name, and no part of a drawing: without the reader the error
// comes without it. The editor, which shows suggestions, waits for the reader (compile-worker.ts).
export const near: Reader["near"] = () => reader?.near();

/**
 * Both workers use the page's URL. A literal dynamic import would run Vite's DOM preload helper.
 * Pass the shared clock in. A static import here would bundle the embed's
 * clock into the optional keep measures, making every embed request them.
 */
export async function loadOpenings(url: string, soon: typeof import("./site-keeps.js").soon): Promise<void> {
  if (new URL(url).origin !== new URL(import.meta.url).origin) throw new Error("Unexpected opening reader origin");
  if (!(await soon(import(/* @vite-ignore */ url)))) throw OPENING_FAILED;
  required();
}
