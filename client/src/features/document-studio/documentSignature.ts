export const DOCUMENT_SIGNER_RANK_KEY = "document_signer_rank";
export const DOCUMENT_SIGNER_NAME_KEY = "document_signer_name";
export const DOCUMENT_SIGNER_ROLE_KEY = "document_signer_role";

export type DocumentSignatureFields = {
  signerLine: string;
  roleLine: string;
};

/**
 * Read the per-document signer overrides stored in fieldValues.
 * Values are returned untrimmed while editing so a trailing space does not
 * fight the typist; empty/whitespace-only values mean "use the default".
 */
export function getDocumentSignatureFields(
  fieldValues: Readonly<Record<string, string>>
): DocumentSignatureFields {
  const rank = fieldValues[DOCUMENT_SIGNER_RANK_KEY] ?? "";
  const name = fieldValues[DOCUMENT_SIGNER_NAME_KEY] ?? "";
  const role = fieldValues[DOCUMENT_SIGNER_ROLE_KEY] ?? "";
  return {
    signerLine: [rank, name].filter(Boolean).join(" "),
    roleLine: role,
  };
}

/**
 * Store per-document signer overrides and remove keys whose trimmed value
 * is empty, so clearing a field falls back to the letterhead default.
 * Unrelated template field values are preserved unchanged.
 */
export function withDocumentSignatureFields(
  fieldValues: Readonly<Record<string, string>>,
  signature: { rank: string; name: string; role: string }
): Record<string, string> {
  const nextValues = { ...fieldValues };
  const entries: [string, string][] = [
    [DOCUMENT_SIGNER_RANK_KEY, signature.rank],
    [DOCUMENT_SIGNER_NAME_KEY, signature.name],
    [DOCUMENT_SIGNER_ROLE_KEY, signature.role],
  ];
  for (const [key, value] of entries) {
    const normalized = value.trim();
    if (normalized) {
      nextValues[key] = normalized;
    } else {
      delete nextValues[key];
    }
  }
  return nextValues;
}
