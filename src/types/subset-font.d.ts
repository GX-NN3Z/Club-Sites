declare module 'subset-font' {
  export interface SubsetFontOptions {
    targetFormat?: 'sfnt' | 'woff' | 'woff2';
    preserveNameIds?: number[];
    keepFeatures?: string[];
    variationAxes?: Record<
      string,
      | number
      | {
          min?: number;
          max?: number;
          default?: number;
          minValue?: number;
          maxValue?: number;
          defaultValue?: number;
        }
    >;
    keepAllGlyphs?: boolean;
    noLayoutClosure?: boolean;
    glyphNames?: boolean;
    noHinting?: boolean;
    notdefOutline?: boolean;
    dropTables?: string[];
  }

  /**
   * Subset a font to the given text. Resolves with the subset font buffer.
   */
  export default function subsetFont(
    font: Buffer,
    text: string | undefined | null,
    options?: SubsetFontOptions,
  ): Promise<Buffer>;
}
