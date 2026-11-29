import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHOW_CUT_MARKS,
  fileKind,
  normalizePrintMarginMm,
  WORD_NARROW_MARGIN_MM,
  WORD_NORMAL_MARGIN_MM,
} from "./types";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("print defaults", () => {
  it("enables cut guides by default", () => {
    expect(DEFAULT_SHOW_CUT_MARKS).toBe(true);
  });
});

describe("Word-style print margins", () => {
  it("uses Word narrow and normal presets in millimetres", () => {
    expect(WORD_NARROW_MARGIN_MM).toBe(12.7);
    expect(WORD_NORMAL_MARGIN_MM).toBe(25.4);
    expect(normalizePrintMarginMm(WORD_NARROW_MARGIN_MM)).toBe(12.7);
    expect(normalizePrintMarginMm(WORD_NORMAL_MARGIN_MM)).toBe(25.4);
  });

  it("clamps invalid and excessive margins safely", () => {
    expect(normalizePrintMarginMm(Number.NaN)).toBe(0);
    expect(normalizePrintMarginMm(-4)).toBe(0);
    expect(normalizePrintMarginMm(99)).toBe(30);
  });
});

describe("fileKind", () => {
  it("routes matching DOCX metadata to the Word preview/print path", () => {
    expect(fileKind("report.docx", DOCX_MIME)).toBe("word");
  });

  it("routes matching PDF metadata to the original PDF path", () => {
    expect(fileKind("report.PDF", "application/pdf")).toBe("pdf");
  });

  it("rejects MIME/extension mismatches instead of using the wrong renderer", () => {
    expect(fileKind("report.docx", "text/plain")).toBeNull();
    expect(fileKind("report.pdf", DOCX_MIME)).toBeNull();
    expect(fileKind("report.png", "image/jpeg")).toBeNull();
  });

  it("does not classify arbitrary image MIME types without a matching extension", () => {
    expect(fileKind("report.bin", "image/png")).toBeNull();
  });
});
