import { describe, expect, it } from "vitest";
import { parseRawDocumentUploadBody } from "./documentUploadBody";

describe("raw document upload body validation", () => {
  it("accepts only a Buffer and reports its byte length", () => {
    const buffer = Buffer.from([0x00, 0x7f, 0xff]);

    expect(parseRawDocumentUploadBody(buffer)).toEqual({
      buffer,
      sizeBytes: 3,
    });
  });

  it.each([
    ["a string", "malicious".repeat(4)],
    ["an array", [1, 2, 3]],
    ["an object with a forged length", { length: 3, byteLength: 3 }],
    ["null", null],
    ["undefined", undefined],
    ["a number", 42],
  ])("rejects %s as an upload body", (_label, value) => {
    expect(parseRawDocumentUploadBody(value)).toBeNull();
  });
});
