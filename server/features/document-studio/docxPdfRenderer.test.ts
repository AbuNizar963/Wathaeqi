import { existsSync } from "node:fs";
import { zipSync } from "fflate";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it, vi } from "vitest";
import type { Browser, BrowserContext, Page } from "playwright-core";
import {
  createDocxToPdfConverter,
  MAX_DOCX_ENTRY_BYTES,
  DOCX_TO_PDF_TIMEOUT_MS,
  DocxConversionError,
  validateDocxBytes,
} from "./docxPdfRenderer";

const validDocx = Buffer.from(
  zipSync({
    "[Content_Types].xml": Buffer.from("<Types/>", "utf8"),
    "word/document.xml": Buffer.from("<document/>", "utf8"),
  })
);
const realChromiumPath =
  process.env.CHROMIUM_PATH?.trim() ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
const realDocxFixture = Buffer.from(
  zipSync({
    "[Content_Types].xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`
    ),
    "_rels/.rels": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
    ),
    "word/_rels/document.xml.rels": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rIdHeader2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/><Relationship Id="rIdFooter2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/><Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`
    ),
    "word/header1.xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>DOCX_HEADER_SECTION_ONE</w:t></w:r></w:p></w:hdr>`
    ),
    "word/footer1.xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>DOCX_FOOTER_SECTION_ONE</w:t></w:r></w:p></w:ftr>`
    ),
    "word/header2.xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>DOCX_HEADER_SECTION_TWO</w:t></w:r></w:p></w:hdr>`
    ),
    "word/footer2.xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>DOCX_FOOTER_SECTION_TWO</w:t></w:r></w:p></w:ftr>`
    ),
    "word/media/image1.png": Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGO4I2LznxTMMKphVAN2DAB1njhAtrOjCQAAAABJRU5ErkJggg==",
      "base64"
    ),
    "word/document.xml": Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t>وثائقي نص عربي قابل للبحث</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="6000"/></w:tblGrid><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>DOCX_TABLE_CELL</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="114300" cy="114300"/><wp:docPr id="1" name="DOCX_IMAGE_MARKER"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="DOCX_IMAGE_MARKER"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="114300" cy="114300"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:type w:val="nextPage"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:pPr></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>DOCX_SECOND_PAGE_MARKER</w:t></w:r></w:p><w:p><w:r><w:t>نهاية المستند</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="rIdHeader2"/><w:footerReference w:type="default" r:id="rIdFooter2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`
    ),
  })
);

function createFakeBrowser() {
  const pdf = Buffer.from("%PDF-1.7\nmock PDF data");
  let evaluateCount = 0;
  const evaluatedFunctionSources: string[] = [];
  const page = {
    setDefaultTimeout: vi.fn(),
    setContent: vi.fn().mockResolvedValue(undefined),
    addStyleTag: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockImplementation(async (callback: unknown) => {
      if (typeof callback === "function") {
        evaluatedFunctionSources.push(callback.toString());
      }
      evaluateCount += 1;
      return evaluateCount === 1 ? undefined : 2;
    }),
    pdf: vi.fn().mockResolvedValue(pdf),
    close: vi.fn().mockResolvedValue(undefined),
  } as unknown as Page;
  const context = {
    route: vi.fn().mockResolvedValue(undefined),
    setOffline: vi.fn().mockResolvedValue(undefined),
    newPage: vi.fn().mockResolvedValue(page),
    close: vi.fn().mockResolvedValue(undefined),
  } as unknown as BrowserContext;
  const browser = {
    newContext: vi.fn().mockResolvedValue(context),
    close: vi.fn().mockResolvedValue(undefined),
  } as unknown as Browser;
  return { browser, context, page, pdf, evaluatedFunctionSources };
}

function normalizeExtractedPdfText(value: string): string {
  const words = value
    .normalize("NFKC")
    .split(/\s{2,}/)
    .map(word => {
      const compact = word.replace(/\s+/g, "");
      return /[\u0600-\u06ff]/.test(compact)
        ? Array.from(compact).reverse().join("")
        : compact;
    });
  return words.reverse().join(" ");
}

const bundleLoader = async () => ({ jsZip: "", docxPreview: "" });

describe("DOCX to PDF renderer", () => {
  it("validates the ZIP document before starting Chromium", async () => {
    const launchBrowser = vi.fn();
    const convert = createDocxToPdfConverter({
      launchBrowser,
      loadRendererBundles: bundleLoader,
    });

    await expect(convert(Buffer.from("not a docx"))).rejects.toMatchObject({
      code: "invalid_docx",
    });
    expect(launchBrowser).not.toHaveBeenCalled();
  });

  it("rejects DOCX entries whose actual expanded size differs from ZIP metadata", () => {
    const forgedSize = Buffer.from(validDocx);
    let centralDirectoryOffset = -1;
    for (let offset = 0; offset <= forgedSize.length - 46; offset += 1) {
      if (forgedSize.readUInt32LE(offset) === 0x02014b50) {
        centralDirectoryOffset = offset;
        break;
      }
    }
    expect(centralDirectoryOffset).toBeGreaterThanOrEqual(0);
    forgedSize.writeUInt32LE(1, centralDirectoryOffset + 24);

    expect(() => validateDocxBytes(forgedSize)).toThrow(DocxConversionError);
  });

  it("stops actual per-entry ZIP expansion at the real byte limit before Chromium", async () => {
    const oversizedEntry = Buffer.alloc(MAX_DOCX_ENTRY_BYTES + 1, 0x41);
    const entries: Record<string, Uint8Array> = {
      "[Content_Types].xml": Buffer.from("<Types/>", "utf8"),
      "word/document.xml": Buffer.from("<document/>", "utf8"),
      "word/media/image.bin": oversizedEntry,
    };
    const forgedArchive = Buffer.from(zipSync(entries, { level: 6 }));
    for (let offset = 0; offset <= forgedArchive.length - 46; offset += 1) {
      if (forgedArchive.readUInt32LE(offset) !== 0x02014b50) continue;
      const nameLength = forgedArchive.readUInt16LE(offset + 28);
      const nameStart = offset + 46;
      const name = forgedArchive
        .subarray(nameStart, nameStart + nameLength)
        .toString("utf8");
      if (name.startsWith("word/media/")) {
        forgedArchive.writeUInt32LE(1, offset + 24);
      }
    }

    const launchBrowser = vi.fn();
    const convert = createDocxToPdfConverter({
      launchBrowser,
      loadRendererBundles: bundleLoader,
    });
    await expect(convert(forgedArchive)).rejects.toMatchObject({
      code: "expanded_docx_too_large",
    });
    expect(launchBrowser).not.toHaveBeenCalled();
  });

  it("converts a valid DOCX with a mocked browser and enforces PDF output", async () => {
    const fake = createFakeBrowser();
    const convert = createDocxToPdfConverter({
      launchBrowser: async () => fake.browser,
      loadRendererBundles: bundleLoader,
    });

    await expect(convert(validDocx)).resolves.toEqual(fake.pdf);
    expect(fake.evaluatedFunctionSources).toHaveLength(2);
    expect(fake.evaluatedFunctionSources.join("\n")).not.toContain("__name");
    expect(fake.page.addStyleTag).toHaveBeenCalledWith({
      content: expect.stringContaining(
        "html,body{margin:0!important;padding:0!important}"
      ),
    });
    expect(fake.page.pdf).toHaveBeenCalledWith(
      expect.objectContaining({ format: "A4", printBackground: true })
    );
    expect(fake.browser.close).toHaveBeenCalled();
  });

  it.skipIf(!realChromiumPath)(
    "converts a real DOCX fixture with local Chromium without external requests",
    async () => {
      const previousChromiumPath = process.env.CHROMIUM_PATH;
      process.env.CHROMIUM_PATH = realChromiumPath!;
      try {
        const pdf = await createDocxToPdfConverter()(realDocxFixture);
        expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
        expect(pdf.byteLength).toBeGreaterThan(100);

        const loadingTask = getDocument({
          data: new Uint8Array(pdf),
          useSystemFonts: true,
        });
        const document = await loadingTask.promise;
        try {
          expect(document.numPages).toBeGreaterThanOrEqual(2);
          const extractedPages: string[] = [];
          for (
            let pageNumber = 1;
            pageNumber <= document.numPages;
            pageNumber += 1
          ) {
            const pdfPage = await document.getPage(pageNumber);
            const textContent = await pdfPage.getTextContent();
            extractedPages.push(
              normalizeExtractedPdfText(
                textContent.items
                  .map(item => ("str" in item ? item.str : ""))
                  .join(" ")
              )
            );
          }

          console.log(
            "DOCX section PDF text diagnostics:",
            JSON.stringify(extractedPages)
          );
          expect(extractedPages[0]).toContain("وثائقي");
          expect(extractedPages[0]).toContain("عربي");
          expect(extractedPages[0]).toContain("DOCX_TABLE_CELL");
          expect(extractedPages[0]).toContain("DOCX_HEADER_SECTION_ONE");
          expect(extractedPages[0]).toContain("DOCX_FOOTER_SECTION_ONE");
          expect(extractedPages[0]).not.toContain("DOCX_HEADER_SECTION_TWO");
          expect(extractedPages[0]).not.toContain("DOCX_FOOTER_SECTION_TWO");
          expect(extractedPages[1]).toContain("DOCX_SECOND_PAGE_MARKER");
          expect(extractedPages[1]).toContain("DOCX_HEADER_SECTION_TWO");
          expect(extractedPages[1]).toContain("DOCX_FOOTER_SECTION_TWO");
          expect(extractedPages[1]).not.toContain("DOCX_HEADER_SECTION_ONE");
          expect(extractedPages[1]).not.toContain("DOCX_FOOTER_SECTION_ONE");
          expect(extractedPages.join(" ")).toContain("نهاية");
          expect(extractedPages.join(" ")).toContain("المستند");
          expect(pdf.toString("latin1")).toContain("/Subtype /Image");
        } finally {
          await loadingTask.destroy();
        }
      } finally {
        if (previousChromiumPath === undefined) {
          delete process.env.CHROMIUM_PATH;
        } else {
          process.env.CHROMIUM_PATH = previousChromiumPath;
        }
      }
    },
    DOCX_TO_PDF_TIMEOUT_MS + 5_000
  );

  it("times out before the function request deadline and closes late Chromium startup", async () => {
    expect(DOCX_TO_PDF_TIMEOUT_MS).toBeLessThan(55_000);
    const fake = createFakeBrowser();
    let resolveLaunch!: (browser: Browser) => void;
    const launchBrowser = () =>
      new Promise<Browser>(resolve => {
        resolveLaunch = resolve;
      });
    const convert = createDocxToPdfConverter({
      launchBrowser,
      loadRendererBundles: bundleLoader,
      timeoutMs: 5,
    });

    const result = convert(validDocx);
    await expect(result).rejects.toMatchObject({
      code: "conversion_timeout",
    } satisfies Partial<DocxConversionError>);
    resolveLaunch(fake.browser);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fake.browser.close).toHaveBeenCalled();
    expect(fake.browser.newContext).not.toHaveBeenCalled();
  });
});
