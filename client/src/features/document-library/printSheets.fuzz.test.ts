import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildPrintSheets, groupPages } from "./printSheets";
import {
  getPrintGridDimensions,
  normalizeCutMarginMm,
  normalizePrintMarginMm,
  type PagesPerSheet,
  type PrintOrientation,
  type SourcePage,
} from "./types";

const pageArbitrary: fc.Arbitrary<SourcePage> = fc.record({
  src: fc.string({ maxLength: 160 }),
  width: fc.integer({ min: 1, max: 20_000 }),
  height: fc.integer({ min: 1, max: 20_000 }),
});

const pagesArbitrary = fc.array(pageArbitrary, { maxLength: 120 });
const pagesPerSheetArbitrary = fc.constantFrom<PagesPerSheet>(1, 2, 4, 6, 8);
const orientationArbitrary = fc.constantFrom<PrintOrientation>(
  "portrait",
  "landscape"
);

const finiteNumberArbitrary = fc.double({
  noNaN: true,
  noDefaultInfinity: true,
});

const optionalAndNonFiniteNumberArbitrary = fc.oneof(
  finiteNumberArbitrary,
  fc.constant(undefined),
  fc.constant(Number.NaN),
  fc.constant(Number.POSITIVE_INFINITY),
  fc.constant(Number.NEGATIVE_INFINITY)
);

describe("document print layout property fuzzing", () => {
  it("groups pages without losing, duplicating, or reordering source pages", () => {
    fc.assert(
      fc.property(
        pagesArbitrary,
        pagesPerSheetArbitrary,
        (pages, pagesPerSheet) => {
          const sheets = groupPages(pages, pagesPerSheet);

          expect(sheets.flat()).toEqual(pages);
          expect(
            sheets.every(
              (sheet, index) =>
                sheet.length > 0 &&
                sheet.length <= pagesPerSheet &&
                (index === sheets.length - 1 ||
                  sheet.length === pagesPerSheet)
            )
          ).toBe(true);
        }
      ),
      { numRuns: 500 }
    );
  });

  it("keeps sequential print sheets equivalent to source-page grouping", () => {
    fc.assert(
      fc.property(
        pagesArbitrary,
        pagesPerSheetArbitrary,
        (pages, pagesPerSheet) => {
          expect(buildPrintSheets(pages, "sequential", pagesPerSheet)).toEqual(
            groupPages(pages, pagesPerSheet)
          );
        }
      ),
      { numRuns: 500 }
    );
  });

  it("repeats each source page exactly the requested number of times", () => {
    fc.assert(
      fc.property(
        pagesArbitrary,
        pagesPerSheetArbitrary,
        (pages, copiesPerSheet) => {
          const sheets = buildPrintSheets(
            pages,
            "repeat",
            copiesPerSheet
          );

          expect(sheets).toEqual(
            pages.map(page => Array.from({ length: copiesPerSheet }, () => page))
          );
          expect(sheets.every(sheet => sheet.length === copiesPerSheet)).toBe(
            true
          );
        }
      ),
      { numRuns: 500 }
    );
  });

  it("normalizes physical print margins to the supported range", () => {
    fc.assert(
      fc.property(optionalAndNonFiniteNumberArbitrary, value => {
        const normalized = normalizePrintMarginMm(value);

        expect(Number.isFinite(normalized)).toBe(true);
        expect(normalized).toBeGreaterThanOrEqual(0);
        expect(normalized).toBeLessThanOrEqual(35);
        expect(normalizePrintMarginMm(normalized)).toBe(normalized);
      }),
      { numRuns: 500 }
    );
  });

  it("normalizes cut margins to the supported range", () => {
    fc.assert(
      fc.property(optionalAndNonFiniteNumberArbitrary, value => {
        const normalized = normalizeCutMarginMm(value);

        expect(Number.isFinite(normalized)).toBe(true);
        expect(normalized).toBeGreaterThanOrEqual(0);
        expect(normalized).toBeLessThanOrEqual(20);
        expect(normalizeCutMarginMm(normalized)).toBe(normalized);
      }),
      { numRuns: 500 }
    );
  });

  it("returns a minimal positive grid for every supported sheet count", () => {
    fc.assert(
      fc.property(
        pagesPerSheetArbitrary,
        orientationArbitrary,
        (pagesPerSheet, orientation) => {
          const { columns, rows } = getPrintGridDimensions(
            pagesPerSheet,
            orientation
          );

          expect(Number.isInteger(columns)).toBe(true);
          expect(Number.isInteger(rows)).toBe(true);
          expect(columns).toBeGreaterThan(0);
          expect(rows).toBeGreaterThan(0);
          expect(columns * rows).toBeGreaterThanOrEqual(pagesPerSheet);
          expect((rows - 1) * columns).toBeLessThan(pagesPerSheet);
        }
      ),
      { numRuns: 500 }
    );
  });
});
