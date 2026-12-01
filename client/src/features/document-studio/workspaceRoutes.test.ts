import { describe, expect, it } from "vitest";
import {
  documentUploadTarget,
  templateImportTarget,
  workspaceTabFromSearch,
  workspaceTabs,
} from "./workspaceRoutes";

describe("unified document workspace routes", () => {
  it("keeps exactly one ordered set of workspace sections", () => {
    expect(workspaceTabs).toEqual([
      "documents",
      "templates",
      "archive",
      "files",
    ]);
  });
  it("uses Document Studio as the only workspace destination", () => {
    expect(documentUploadTarget()).toMatch(/^\/documents\?/);
    expect(templateImportTarget()).toMatch(/^\/documents\?/);
  });
  it("builds safe deep links for upload and template library actions", () => {
    expect(documentUploadTarget()).toBe("/documents?upload=1");
    expect(workspaceTabFromSearch("?upload=1")).toBe("documents");
    expect(templateImportTarget()).toBe("/documents?tab=templates");
  });
  it("opens each section from a deep link and defaults safely", () => {
    expect(workspaceTabFromSearch("?tab=templates")).toBe("templates");
    expect(workspaceTabFromSearch("?tab=files")).toBe("files");
    expect(workspaceTabFromSearch("?tab=archive")).toBe("archive");
    expect(workspaceTabFromSearch("?tab=unknown")).toBe("documents");
  });
  it("opens document commands in the editor regardless of section", () => {
    expect(workspaceTabFromSearch("?tab=files&document=abc")).toBe("documents");
    expect(workspaceTabFromSearch("?tab=templates&create=1")).toBe("documents");
  });
});
