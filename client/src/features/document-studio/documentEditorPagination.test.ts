import { describe, expect, it } from "vitest";
import { calculateDocumentPageGaps } from "./documentEditorPagination";

describe("calculateDocumentPageGaps", () => {
  const pageHeight = 100;
  const margins = { top: 10, bottom: 10 };

  it("keeps lines inside the first page without inserting document content", () => {
    expect(
      calculateDocumentPageGaps(
        [
          { position: 1, top: 20, height: 10 },
          { position: 8, top: 70, height: 10 },
        ],
        pageHeight,
        margins
      )
    ).toEqual([]);
  });

  it("moves a line that would enter the bottom margin to the next page content area", () => {
    expect(
      calculateDocumentPageGaps(
        [
          { position: 1, top: 20, height: 10 },
          { position: 8, top: 85, height: 10 },
        ],
        pageHeight,
        margins
      )
    ).toEqual([{ position: 8, height: 25 }]);
  });

  it("recomputes an existing gap from the unpaginated line positions", () => {
    expect(
      calculateDocumentPageGaps(
        [
          { position: 1, top: 20, height: 10 },
          { position: 8, top: 110, height: 10 },
        ],
        pageHeight,
        margins,
        [{ position: 8, height: 25 }]
      )
    ).toEqual([{ position: 8, height: 25 }]);
  });

  it("removes a stale page gap when edits pull following text back onto the first page", () => {
    expect(
      calculateDocumentPageGaps(
        [
          { position: 1, top: 20, height: 10 },
          { position: 8, top: 50, height: 10 },
        ],
        pageHeight,
        margins,
        [{ position: 8, height: 25 }]
      )
    ).toEqual([]);
  });

  it("repeats the top margin on later pages and leaves first-page header space intact", () => {
    expect(
      calculateDocumentPageGaps(
        [
          { position: 1, top: 75, height: 10 },
          { position: 8, top: 105, height: 10 },
        ],
        pageHeight,
        margins
      )
    ).toEqual([{ position: 8, height: 5 }]);
  });

  it("does not generate gaps for invalid or unusable page geometry", () => {
    expect(
      calculateDocumentPageGaps(
        [{ position: 1, top: 85, height: 10 }],
        pageHeight,
        { top: 55, bottom: 50 }
      )
    ).toEqual([]);
  });
});
