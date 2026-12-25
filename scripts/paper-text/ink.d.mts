/** Font files for a string, as the paper-text probe measures it; null when no bundled face has a glyph. */
export interface InkFont {
  font: { loadSystemFonts: false; fontFiles: string[]; defaultFontFamily: string };
}
export function face(alternate?: string): Promise<(value: string) => InkFont | null>;
