import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeOfficialDocumentStorageContent } from "../../../shared/documentStudio";

const mocks = vi.hoisted(() => ({
  tables: {
    createTransaction: vi.fn(),
    getRow: vi.fn(),
    deleteRow: vi.fn(),
    updateTransaction: vi.fn(),
  },
  getAppwriteTablesDB: vi.fn(),
  getAppwriteDatabaseId: vi.fn(),
}));

vi.mock("node-appwrite", () => ({
  ID: { unique: () => "generated-id" },
  Query: {
    equal: (attribute: string, value: string) =>
      JSON.stringify({ method: "equal", attribute, values: [value] }),
    limit: (value: number) =>
      JSON.stringify({ method: "limit", values: [value] }),
    orderDesc: (attribute: string) =>
      JSON.stringify({ method: "orderDesc", attribute }),
  },
}));

vi.mock("../../_core/appwrite", () => ({
  getAppwriteTablesDB: mocks.getAppwriteTablesDB,
  getAppwriteDatabaseId: mocks.getAppwriteDatabaseId,
}));

import {
  deleteOfficialDocument,
  DocumentStudioConflictError,
} from "./documentStudioRepository";

const ownerId = "owner-auth-id";
const documentId = "document-1";
const timestamp = "2026-12-21T10:00:00.000Z";

function rowFor(status: "draft" | "issued" | "archived", rowOwnerId = ownerId) {
  return {
    $id: documentId,
    $createdAt: timestamp,
    $updatedAt: timestamp,
    data: {
      ownerId: rowOwnerId,
      title: "كتاب رسمي",
      category: "general",
      content: encodeOfficialDocumentStorageContent({
        content: { type: "doc", content: [] },
        organizationId: "org-1",
        templateFieldsSnapshot: [],
        subject: "",
        fieldValues: {},
        serialNumber: status === "draft" ? 0 : 1,
        serialCode: status === "draft" ? "" : "DOC-00001",
        documentDate: timestamp,
        status,
        file: null,
        templateId: null,
        templateRevision: null,
        issuedAt: status === "draft" ? null : timestamp,
        archivedAt: status === "archived" ? timestamp : null,
      }),
    },
  };
}

describe("document deletion repository safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAppwriteTablesDB.mockReturnValue(mocks.tables);
    mocks.getAppwriteDatabaseId.mockReturnValue("wathaeqi-db");
    mocks.tables.createTransaction.mockResolvedValue({ $id: "tx-delete" });
    mocks.tables.getRow.mockResolvedValue(rowFor("draft"));
    mocks.tables.deleteRow.mockResolvedValue({});
    mocks.tables.updateTransaction.mockResolvedValue({});
  });

  it("deletes an owned draft inside an Appwrite transaction", async () => {
    const removed = await deleteOfficialDocument(ownerId, documentId);

    expect(removed).toMatchObject({
      id: documentId,
      ownerId,
      status: "draft",
    });
    expect(mocks.tables.getRow).toHaveBeenCalledWith(
      expect.objectContaining({
        databaseId: "wathaeqi-db",
        tableId: "documents",
        rowId: documentId,
        transactionId: "tx-delete",
      })
    );
    expect(mocks.tables.deleteRow).toHaveBeenCalledWith({
      databaseId: "wathaeqi-db",
      tableId: "documents",
      rowId: documentId,
      transactionId: "tx-delete",
    });
    expect(mocks.tables.updateTransaction).toHaveBeenCalledWith({
      transactionId: "tx-delete",
      commit: true,
    });
  });

  it.each(["issued", "archived"] as const)(
    "preserves %s documents and rolls back the deletion transaction",
    async status => {
      mocks.tables.getRow.mockResolvedValueOnce(rowFor(status));

      await expect(
        deleteOfficialDocument(ownerId, documentId)
      ).rejects.toBeInstanceOf(DocumentStudioConflictError);

      expect(mocks.tables.deleteRow).not.toHaveBeenCalled();
      expect(mocks.tables.updateTransaction).toHaveBeenCalledWith({
        transactionId: "tx-delete",
        rollback: true,
      });
    }
  );

  it("does not delete another owner's document", async () => {
    mocks.tables.getRow.mockResolvedValueOnce(rowFor("draft", "another-owner"));

    await expect(
      deleteOfficialDocument(ownerId, documentId)
    ).resolves.toBeNull();

    expect(mocks.tables.deleteRow).not.toHaveBeenCalled();
    expect(mocks.tables.updateTransaction).toHaveBeenCalledWith({
      transactionId: "tx-delete",
      rollback: true,
    });
  });
});
