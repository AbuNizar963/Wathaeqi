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

  it("explains session expiry without implying edits were lost", () => {
    const expired = Object.assign(new Error("UNAUTHORIZED"), {
      data: { httpStatus: 401 },
    });
    expect(getDocumentOperationErrorNotice(expired)).toEqual({
      title: "انتهت جلستك",
      description: expect.stringContaining("تعديلاتك الحالية باقية"),
    });
  });

  it("provides a fallback for non-Error failures", () => {
    expect(getDocumentOperationErrorNotice(null)).toEqual({
      title: "تعذر إكمال العملية",
    });
  });
});
