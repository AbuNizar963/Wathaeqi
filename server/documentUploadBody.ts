/**
 * Narrows an untrusted Express request body to the binary Buffer produced by
 * express.raw(). Reject strings, arrays, and arbitrary objects explicitly so
 * callers never interpret attacker-controlled length properties as byte size.
 */
export type RawDocumentUploadBody = {
  buffer: Buffer;
  sizeBytes: number;
};

export function parseRawDocumentUploadBody(
  value: unknown
): RawDocumentUploadBody | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    !Buffer.isBuffer(value)
  ) {
    return null;
  }

  return {
    buffer: value,
    sizeBytes: value.byteLength,
  };
}
