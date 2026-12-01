import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-studio/DocumentStudioPage.tsx"
  ),
  "utf8"
);
const filesPanelSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-studio/DocumentStudioFilesPanel.tsx"
  ),
  "utf8"
);
const referenceDetailSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-library/DocumentReferenceDetail.tsx"
  ),
  "utf8"
);
const originalPrintSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-library/PrintDialog.tsx"
  ),
  "utf8"
);
const studioPrintSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-studio/DocumentStudioPrintDialog.tsx"
  ),
  "utf8"
);
const printShellSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-library/DocumentPrintDialogShell.tsx"
  ),
  "utf8"
);

describe("Document Studio integration boundaries", () => {
  it("does not mount or import the removed legacy document library page", () => {
    expect(pageSource).not.toContain("DocumentLibraryPage");
    expect(pageSource).toContain("<DocumentStudioFilesPanel");
    expect(filesPanelSource).toContain(
      'data-testid="document-studio-files-panel"'
    );
    expect(filesPanelSource).toContain("<UploadDialog");
    expect(filesPanelSource).toContain("<DocumentReferenceDetail");
  });

  it("routes every Document Studio print trigger through the professional opener", () => {
    expect(pageSource).toContain(
      "const openSelectedDocumentPrint = useCallback"
    );
    expect(pageSource).toContain("onClick={openSelectedDocumentPrint}");
    expect(pageSource).toContain("onSelect={openSelectedDocumentPrint}");
    expect(pageSource).toContain("<DocumentStudioPrintDialog");
    expect(pageSource).toContain("<PrintDialog");
    expect(pageSource).not.toContain("window.print()");
  });

  it("uses one shared professional dialog shell for both print source types", () => {
    expect(originalPrintSource).toContain("<DocumentPrintDialogShell");
    expect(studioPrintSource).toContain("<DocumentPrintDialogShell");
    expect(originalPrintSource).not.toContain("<DialogContent");
    expect(studioPrintSource).not.toContain("<DialogContent");
    expect(printShellSource).toContain("إعدادات الطباعة الاحترافية");
    expect(printShellSource).toContain("DocumentOperationProgress");
    expect(printShellSource).toContain("onCancelOperation");
  });

  it("opens the latest saved document details by default on an unqualified documents route", () => {
    expect(pageSource).toContain("defaultDetailOpenedRef.current");
    expect(pageSource).toContain("documentsQuery.isLoading");
    expect(pageSource).toContain("documentsQuery.isError");
    expect(pageSource).toContain("routeSearch.trim()");
    expect(pageSource).toContain(
      ".filter(document => !isLegacyStarterDraft(document))"
    );
    expect(pageSource).toContain("new Date(right.updatedAt).getTime()");
    expect(pageSource).toContain(
      "setReferenceDetailDocumentId(latestDocument.id)"
    );
    expect(pageSource).toContain("/documents?reference=");
  });

  it("opens imported print settings before file URL resolution", () => {
    expect(referenceDetailSource).toContain("const print = () =>");
    expect(referenceDetailSource).toContain("setPrintOpen(true)");
    expect(referenceDetailSource).toContain(
      "urlLoading={fileUrlQuery.isFetching"
    );
    expect(pageSource).toContain(
      "const openSelectedDocumentPrint = useCallback(() =>"
    );
    expect(pageSource).not.toContain(
      "if (selectedDocument.file && importedFileUrlQuery.isLoading) return;"
    );
    expect(pageSource).toContain("const documentToPrint = userDocuments.find(");
    expect(pageSource).toContain("openDocumentPrint(documentToPrint)");
    expect(pageSource).toContain('params.get("print") === "1"');
  });

  it("keeps document detail close inside the canonical Document Studio route", () => {
    expect(pageSource).toContain(
      'setLocation(query ? `/documents?${query}` : "/documents")'
    );
    expect(pageSource).not.toContain("/document-management");
    expect(pageSource).not.toContain("legacyWorkspaceTarget");
  });
});
