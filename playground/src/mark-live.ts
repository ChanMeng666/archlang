/**
 * Whether the drawing on screen's `data-span`s index `doc`, the plan's text now (card RM9.64): the
 * drawing was drawn from that very text (not the last good drawing of a text that no longer
 * compiles, nor one whose compile is still on its way), and the text imports nothing, since an
 * imported component's shapes carry spans into its library file, not into this one. When it is
 * false the playground marks nothing, in the source or on the drawing.
 */
export const marksIndex = (drawn: string | undefined, doc: string): boolean => drawn === doc && !/\bimport\b/.test(doc);
