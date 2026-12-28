import { describe, expect, it } from "vitest";
import { getDocumentOperationErrorNotice } from "./documentOperationError";

describe("getDocumentOperationErrorNotice", () => {
  it("explains how to recover from an uncertain network response", () => {
    expect(
      getDocumentOperationErrorNotice(new TypeError("Failed to fetch"))
    ).toEqual({
      title: "تعذر تأكيد الاتصال بالخادم",
      description: expect.stringContaining("لم نكرر العملية تلقائياً"),
    });
  });

  it("preserves actionable server validation messages", () => {
    expect(
      getDocumentOperationErrorNotice(new Error("بيانات الوثيقة غير صالحة"))
    ).toEqual({ title: "بيانات الوثيقة غير صالحة" });
  });

  it("provides a fallback for non-Error failures", () => {
    expect(getDocumentOperationErrorNotice(null)).toEqual({
      title: "تعذر إكمال العملية",
    });
  });
});
