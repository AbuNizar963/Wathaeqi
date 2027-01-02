import { describe, expect, it } from "vitest";
import {
  DOCUMENT_SIGNER_NAME_KEY,
  DOCUMENT_SIGNER_RANK_KEY,
  DOCUMENT_SIGNER_ROLE_KEY,
  getDocumentSignatureFields,
  withDocumentSignatureFields,
} from "./documentSignature";

describe("document signature fields", () => {
  it("returns empty lines when no overrides are stored", () => {
    expect(getDocumentSignatureFields({})).toEqual({
      signerLine: "",
      roleLine: "",
    });
  });

  it("joins rank and name into the signer line", () => {
    expect(
      getDocumentSignatureFields({
        [DOCUMENT_SIGNER_RANK_KEY]: "عميد",
        [DOCUMENT_SIGNER_NAME_KEY]: "سارة أحمد",
        [DOCUMENT_SIGNER_ROLE_KEY]: "مدير إدارة الشؤون",
      })
    ).toEqual({
      signerLine: "عميد سارة أحمد",
      roleLine: "مدير إدارة الشؤون",
    });
  });

  it("supports a name-only or rank-only signer line", () => {
    expect(
      getDocumentSignatureFields({
        [DOCUMENT_SIGNER_NAME_KEY]: "سارة أحمد",
      }).signerLine
    ).toBe("سارة أحمد");
    expect(
      getDocumentSignatureFields({
        [DOCUMENT_SIGNER_RANK_KEY]: "عميد",
      }).signerLine
    ).toBe("عميد");
  });

  it("preserves a trailing space while the signer name is being edited", () => {
    expect(
      getDocumentSignatureFields({
        [DOCUMENT_SIGNER_NAME_KEY]: "سارة ",
      }).signerLine
    ).toBe("سارة ");
  });

  it("stores trimmed values and preserves unrelated field values", () => {
    expect(
      withDocumentSignatureFields(
        { employee_name: "أحمد" },
        { rank: "  عميد ", name: " سارة أحمد ", role: " مدير الإدارة " }
      )
    ).toEqual({
      employee_name: "أحمد",
      [DOCUMENT_SIGNER_RANK_KEY]: "عميد",
      [DOCUMENT_SIGNER_NAME_KEY]: "سارة أحمد",
      [DOCUMENT_SIGNER_ROLE_KEY]: "مدير الإدارة",
    });
  });

  it("removes keys whose value is empty so the platform default applies", () => {
    expect(
      withDocumentSignatureFields(
        {
          [DOCUMENT_SIGNER_RANK_KEY]: "عميد",
          [DOCUMENT_SIGNER_NAME_KEY]: "سارة أحمد",
          [DOCUMENT_SIGNER_ROLE_KEY]: "مدير الإدارة",
          employee_name: "أحمد",
        },
        { rank: " ", name: "", role: "   " }
      )
    ).toEqual({ employee_name: "أحمد" });
  });

  it("clears only the fields the user emptied", () => {
    expect(
      withDocumentSignatureFields(
        {
          [DOCUMENT_SIGNER_RANK_KEY]: "عميد",
          [DOCUMENT_SIGNER_NAME_KEY]: "سارة أحمد",
        },
        { rank: "", name: "ليلى خالد", role: "" }
      )
    ).toEqual({ [DOCUMENT_SIGNER_NAME_KEY]: "ليلى خالد" });
  });
});
