import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHOW_CUT_MARKS,
  fileKind,
  getPrintMarginMm,
  normalizePrintMarginMm,
} from "./types";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("print defaults", () => {
  it("matches Word narrow and normal margin presets in millimetres", () => {
    expect(getPrintMarginMm("narrow")).toBe(12.7);
    expect(getPrintMarginMm("normal")).toBe(25.4);
    expect(getPrintMarginMm("none")).toBe(0);
  });
  it("enables cut guides by default", () => {
    expect(DEFAULT_SHOW_CUT_MARKS).toBe(true);
  });
  it("normalizes finite print margins without clipping Word or custom presets", () => {
    expect(normalizePrintMarginMm(12.7)).toBe(12.7);
    expect(normalizePrintMarginMm(25.4)).toBe(25.4);
    expect(normalizePrintMarginMm(35)).toBe(35);
    expect(normalizePrintMarginMm(99)).toBe(35);
    expect(normalizePrintMarginMm(-4)).toBe(0);
    expect(normalizePrintMarginMm(Number.NaN)).toBe(0);
    expect(normalizePrintMarginMm(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizePrintMarginMm(undefined)).toBe(0);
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
