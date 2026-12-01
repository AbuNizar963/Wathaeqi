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
const printDialogSource = readFileSync(
  resolve(
    process.cwd(),
    "client/src/features/document-library/PrintDialog.tsx"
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

  it(
    "opens imported-file print settings immediately while the signed URL loads",
    () => {
      expect(referenceDetailSource).toContain("const print = () =>");
      expect(referenceDetailSource).toContain("setPrintOpen(true)");
      expect(referenceDetailSource).toContain(
        "urlLoading={fileUrlQuery.isFetching"
      );
      expect(referenceDetailSource).toContain(
        'url={fileUrlQuery.data?.url ?? ""}'
      );
      expect(printDialogSource).toContain("urlLoading = false");
      expect(printDialogSource).toContain("جارٍ تجهيز الملف للمعاينة…");
      expect(printDialogSource).toContain(
        "getPrintUrl?: () => Promise<string>"
      );
    }
  );

  it(
    "does not block Document Studio print actions on the imported-file URL query",
    () => {
      expect(pageSource).toContain(
        "const openSelectedDocumentPrint = useCallback(() =>"
      );
      expect(pageSource).toContain("setImportPrintOpen(true)");
      expect(pageSource).toContain(
        "urlLoading={importedFileUrlQuery.isFetching"
      );
      expect(pageSource).not.toContain("await importedFileUrlQuery.refetch");
    }
  );
});
