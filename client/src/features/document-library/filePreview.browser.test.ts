import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sparticuzChromium from "@sparticuz/chromium";
import { build } from "esbuild";
import { unzipSync, zipSync } from "fflate";
import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";

const chromiumPath =
  process.env.CHROMIUM_PATH ??
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
const docxMimeType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
type PreviewFetchCall = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
};
type PreviewTestWindow = Window & {
  fixtureUrl: string;
  fixtureMime: string;
  fixtureDocumentId: string;
  previewFetchCalls: PreviewFetchCall[];
  editorCanvasMounts: number;
  saveFetchCalls: Array<{ url: string; method: string; bodyLength: number }>;
  savedDocxBytes?: number[];
};

function makeDocx(): Buffer {
  return Buffer.from(
    zipSync({
      "[Content_Types].xml": Buffer.from(
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/header3.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
      ),
      "_rels/.rels": Buffer.from(
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
      ),
      "word/document.xml": Buffer.from(
        '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>First page</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Second page</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Third page</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="first" r:id="rIdHeaderFirst"/><w:headerReference w:type="even" r:id="rIdHeaderEven"/><w:headerReference w:type="default" r:id="rIdHeaderDefault"/><w:titlePg/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>'
      ),
      "word/_rels/document.xml.rels": Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdHeaderFirst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdHeaderEven" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/><Relationship Id="rIdHeaderDefault" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header3.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>'
      ),
      "word/header1.xml": Buffer.from(
        '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"><w:p><w:r><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75"/><v:shape id="WordPictureWatermarkFixtureFirst" style="position:absolute;left:0;margin-left:0;margin-top:0;width:523.1pt;height:393.35pt;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin"><v:imagedata r:id="rId1" gain="19661f"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r></w:p></w:hdr>'
      ),
      "word/header2.xml": Buffer.from(
        '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"><w:p><w:r><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75"/><v:shape id="WordPictureWatermarkFixtureEven" style="position:absolute;left:0;margin-left:0;margin-top:0;width:523.1pt;height:393.35pt;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin"><v:imagedata r:id="rId1" gain="19661f"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r></w:p></w:hdr>'
      ),
      "word/header3.xml": Buffer.from(
        '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"><w:p><w:r><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75"/><v:shape id="WordPictureWatermarkFixtureDefault" style="position:absolute;left:0;margin-left:0;margin-top:0;width:523.1pt;height:393.35pt;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin"><v:imagedata r:id="rId1" gain="19661f"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r></w:p></w:hdr>'
      ),
      "word/settings.xml": Buffer.from(
        '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:evenAndOddHeaders/></w:settings>'
      ),
      "word/_rels/header1.xml.rels": Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/watermark.png"/></Relationships>'
      ),
      "word/_rels/header2.xml.rels": Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/watermark.png"/></Relationships>'
      ),
      "word/_rels/header3.xml.rels": Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/watermark.png"/></Relationships>'
      ),
      "word/media/watermark.png": Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=",
        "base64"
      ),
    })
  );
}

const previewTestName =
  "uses the internal editor by default and adapts its ribbon to phone widths";

describe.skipIf(
  !chromiumPath && !(process.platform === "linux" && process.arch === "x64")
)("Word preview in Chromium", () => {
  it(
    previewTestName,
    async () => {
      const bundle = await build({
        stdin: {
          contents: `import React from "react";
          import { createRoot } from "react-dom/client";
          import FilePreview from "./client/src/features/document-library/FilePreview.tsx";
          createRoot(document.getElementById("root")).render(
            React.createElement(FilePreview, {url: window.fixtureUrl, fileName: "sample.docx", mimeType: window.fixtureMime, documentId: window.fixtureDocumentId})
          );`,
          resolveDir: resolve("."),
          loader: "tsx",
        },
        bundle: true,
        write: false,
        format: "iife",
        platform: "browser",
        jsx: "automatic",
        plugins: [
          {
            name: "unused-pdfjs-stub",
            setup(builder) {
              builder.onResolve({ filter: /^pdfjs-dist(?:\/|$)/ }, args => ({
                path: args.path,
                namespace: "pdfjs-stub",
              }));
              builder.onLoad({ filter: /.*/, namespace: "pdfjs-stub" }, () => ({
                contents:
                  'export const GlobalWorkerOptions = {}; export function getDocument() { throw new Error("Unexpected PDF load"); } export default "";',
                loader: "js",
              }));
            },
          },
        ],
        define: { "import.meta.env.VITE_APPWRITE_API_URL": '""' },
      });
      const browser = await chromium.launch({
        executablePath:
          chromiumPath ?? (await sparticuzChromium.executablePath()),
        headless: true,
        args: ["--no-sandbox"],
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        await page.setContent(`<!doctype html><html dir="rtl"><head><style>
        * { box-sizing: border-box }
        html, body { margin: 0; width: 100%; min-height: 100%; overflow-x: hidden; }
        #root { width: 100%; min-width: 0; }
      </style></head><body><div id="root"></div></body></html>`);
        await page.evaluate(() => {
          const testWindow = window as PreviewTestWindow;
          Object.assign(testWindow, {
            editorCanvasMounts: 0,
            saveFetchCalls: [],
          });
          const root = document.getElementById("root");
          if (!root) throw new Error("Preview test root was not created.");
          const observer = new MutationObserver(records => {
            for (const record of records) {
              for (const node of record.addedNodes) {
                if (
                  node instanceof Element &&
                  (node.matches(".odx-canvas") ||
                    node.querySelector(".odx-canvas"))
                ) {
                  testWindow.editorCanvasMounts += 1;
                }
              }
            }
          });
          observer.observe(root, { childList: true, subtree: true });
          window.confirm = () => true;
        });
        await page.addStyleTag({
          content: [
            readFileSync(
              resolve("vendor/open-docx-editor/src/editor/editor.css"),
              "utf8"
            ),
            readFileSync(
              resolve("client/src/features/document-library/filePreview.css"),
              "utf8"
            ),
          ].join("\n"),
        });
        await page.evaluate(
          ({ url, mime }) => {
            const testWindow = window as PreviewTestWindow;
            Object.assign(testWindow, {
              fixtureUrl: url,
              fixtureMime: mime,
              fixtureDocumentId: "imported-document-1",
              previewFetchCalls: [],
              editorCanvasMounts: 0,
              saveFetchCalls: [],
            });
            const nativeFetch = window.fetch.bind(window);
            window.fetch = async (input, init) => {
              const target =
                typeof input === "string"
                  ? input
                  : input instanceof Request
                    ? input.url
                    : input.toString();
              const method = init?.method ?? "GET";
              testWindow.previewFetchCalls.push({
                url: target,
                method,
                credentials: init?.credentials,
              });
              if (method === "PUT") {
                const savedBytes =
                  init?.body instanceof Uint8Array ? init.body : null;
                testWindow.saveFetchCalls.push({
                  url: target,
                  method,
                  bodyLength: savedBytes?.byteLength ?? 0,
                });
                if (savedBytes) {
                  testWindow.savedDocxBytes = Array.from(savedBytes);
                }
                return new Response(null, { status: 200 });
              }
              return nativeFetch(input, init);
            };
          },
          {
            url: `data:${docxMimeType};base64,${makeDocx().toString("base64")}`,
            mime: docxMimeType,
          }
        );
        await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
        await page.waitForSelector(".odx-page .odx-content");
        await page.waitForFunction(() =>
          document
            .querySelector(".odx-content")
            ?.textContent?.includes("Third page")
        );
        await page.waitForTimeout(150);
        expect(
          await page.evaluate(
            () => (window as PreviewTestWindow).editorCanvasMounts
          )
        ).toBe(1);

        const watermarkLayouts = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll<HTMLImageElement>(
              '.odx-sheet img[style*="--odx-wm"]'
            )
          ).map(watermark => ({
            left: parseFloat(watermark.style.left),
            top: parseFloat(watermark.style.top),
            width: parseFloat(watermark.style.width),
            height: parseFloat(watermark.style.height),
            opacity: parseFloat(watermark.style.opacity),
            pageWidth: 793.73,
            pageHeight: 1122.53,
          }))
        );
        expect(watermarkLayouts).toHaveLength(3);
        for (const watermark of watermarkLayouts) {
          expect(watermark.left).toBeCloseTo(
            (watermark.pageWidth - watermark.width) / 2,
            0
          );
          expect(watermark.top).toBeCloseTo(
            (watermark.pageHeight - watermark.height) / 2,
            0
          );
          expect(watermark.opacity).toBeCloseTo(0.3, 2);
        }

        expect(
          await page.locator('[aria-label="معاينة ملف Word"]').count()
        ).toBe(1);
        expect(
          await page.getByText("معاينة Word بالمحرر الداخلي").count()
        ).toBe(0);
        expect(
          await page
            .getByText(
              "تُعرض الوثيقة داخل المتصفح؛ فعّل التحرير عند الحاجة ثم احفظ التغييرات صراحةً."
            )
            .count()
        ).toBe(0);
        expect(
          await page.locator(".odx-content").getAttribute("contenteditable")
        ).toBe("false");
        const initialText = await page.locator(".odx-canvas").innerText();
        expect(initialText).toContain("First page");
        expect(initialText).toContain("Second page");
        expect(await page.locator(".odx-toolbar").isVisible()).toBe(false);
        const pageFit = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLElement>(".odx-canvas")!;
          const sheet = document.querySelector<HTMLElement>(".odx-page")!;
          const paper = document.querySelector<HTMLElement>(".odx-page")!;
          const shell = document.querySelector<HTMLElement>(
            ".document-word-editor-shell"
          )!;
          const editButton = document.querySelector<HTMLElement>(
            ".document-word-edit-toggle"
          )!;
          const canvasStyle = getComputedStyle(canvas);
          const availableWidth =
            canvas.clientWidth -
            parseFloat(canvasStyle.paddingLeft) -
            parseFloat(canvasStyle.paddingRight);
          const canvasRect = canvas.getBoundingClientRect();
          const paperRect = paper.getBoundingClientRect();
          const editButtonRect = editButton.getBoundingClientRect();
          return {
            zoom: parseFloat(sheet.style.zoom || "1"),
            availableWidth,
            padding: [
              parseFloat(canvasStyle.paddingTop),
              parseFloat(canvasStyle.paddingRight),
              parseFloat(canvasStyle.paddingBottom),
              parseFloat(canvasStyle.paddingLeft),
            ],
            gapTop: paperRect.top - canvasRect.top,
            gapBottom: canvasRect.bottom - paperRect.bottom,
            canvasHeight: canvas.clientHeight,
            paperHeight: paperRect.height,
            shellMarginBottom: parseFloat(getComputedStyle(shell).marginBottom),
            buttonOverPaper:
              editButtonRect.left >= paperRect.left - 1 &&
              editButtonRect.right <= paperRect.right + 1 &&
              editButtonRect.top >= paperRect.top - 1 &&
              editButtonRect.bottom <= paperRect.bottom + 1,
            renderedWidth: sheet.getBoundingClientRect().width,
            fittedPageHeight: 1122.53 * parseFloat(sheet.style.zoom || "1"),
            buttonPosition: getComputedStyle(
              document.querySelector<HTMLElement>(".document-word-edit-toggle")!
            ).position,
            expectedZoom: availableWidth / 793.73,
          };
        });
        expect(pageFit.zoom).toBeCloseTo(pageFit.expectedZoom, 2);
        expect(pageFit.padding).toEqual([0, 0, 0, 0]);
        expect(Math.abs(pageFit.gapTop)).toBeLessThanOrEqual(1);
        expect(pageFit.shellMarginBottom).toBe(0);
        expect(pageFit.buttonOverPaper).toBe(true);
        expect(pageFit.renderedWidth).toBeLessThanOrEqual(
          pageFit.availableWidth + 1
        );
        expect(Math.abs(pageFit.gapBottom)).toBeLessThanOrEqual(1);
        expect(pageFit.canvasHeight).toBeGreaterThanOrEqual(
          pageFit.paperHeight - 1
        );
        expect(pageFit.buttonPosition).toBe("absolute");
        const editButton = page.getByRole("button", { name: "تحرير المستند" });
        expect(await editButton.locator("svg.lucide-pencil").count()).toBe(1);

        const fetchCalls = await page.evaluate(
          () => (window as PreviewTestWindow).previewFetchCalls
        );
        expect(fetchCalls).toHaveLength(1);
        expect(fetchCalls[0]).toMatchObject({
          method: "GET",
          credentials: "omit",
        });
        expect(fetchCalls[0]?.url).toMatch(/^data:/);

        const mobileLayout = await page.evaluate(() => {
          const root = document.querySelector<HTMLElement>("#root")!;
          const host = document.querySelector<HTMLElement>(
            ".document-word-editor-host"
          )!;
          const toolbar = document.querySelector<HTMLElement>(".odx-toolbar")!;
          const tablist = document.querySelector<HTMLElement>(".odx-tablist")!;
          const search = document.querySelector<HTMLElement>(".odx-cmdsearch")!;
          const searchBox = document.querySelector<HTMLElement>(".odx-cmdbox")!;
          return {
            root: root.getBoundingClientRect().width,
            host: host.getBoundingClientRect().width,
            toolbar: toolbar.getBoundingClientRect().width,
            simpleRibbon: toolbar.classList.contains("odx-simple"),
            tabWrap: getComputedStyle(tablist).flexWrap,
            tabOverflow: getComputedStyle(tablist).overflowX,
            searchWidth: search.getBoundingClientRect().width,
            searchBoxWidth: searchBox.getBoundingClientRect().width,
            horizontalOverflow:
              document.documentElement.scrollWidth > innerWidth,
          };
        });
        expect(mobileLayout.root).toBeLessThanOrEqual(391);
        expect(mobileLayout.host).toBeLessThanOrEqual(mobileLayout.root + 1);
        expect(mobileLayout.toolbar).toBeLessThanOrEqual(mobileLayout.host + 1);
        expect(mobileLayout.simpleRibbon).toBe(true);
        expect(mobileLayout.tabWrap).toBe("nowrap");
        expect(mobileLayout.tabOverflow).toBe("auto");
        expect(mobileLayout.searchWidth).toBeLessThanOrEqual(
          mobileLayout.searchBoxWidth + 1
        );
        expect(mobileLayout.horizontalOverflow).toBe(false);

        await editButton.click();
        await page.waitForFunction(
          () =>
            document
              .querySelector(".odx-content")
              ?.getAttribute("contenteditable") === "true"
        );
        expect(await page.locator(".odx-toolbar").isVisible()).toBe(true);
        await page.getByRole("button", { name: "إيقاف التحرير" }).click();
        await page.waitForFunction(
          () =>
            document
              .querySelector(".odx-content")
              ?.getAttribute("contenteditable") === "false"
        );

        await page.setViewportSize({ width: 1000, height: 900 });
        await page.waitForFunction(
          () =>
            !document
              .querySelector(".odx-toolbar")
              ?.classList.contains("odx-simple")
        );
        await page.waitForFunction(() => {
          const canvas = document.querySelector<HTMLElement>(".odx-canvas")!;
          const sheet = document.querySelector<HTMLElement>(".odx-page")!;
          const expectedZoom = canvas.clientWidth / 793.73;
          const actualZoom = parseFloat(sheet.style.zoom || "1");
          return Math.abs(actualZoom - expectedZoom) < 0.01;
        });
        const desktopWidths = await page.evaluate(() => {
          const canvas = document
            .querySelector<HTMLElement>(".odx-canvas")!
            .getBoundingClientRect();
          const pageElement = document.querySelector<HTMLElement>(".odx-page")!;
          const paperElement =
            document.querySelector<HTMLElement>(".odx-sheet")!;
          const paper = paperElement.getBoundingClientRect();
          return {
            viewport: innerWidth,
            host: document
              .querySelector<HTMLElement>(".document-word-editor-host")!
              .getBoundingClientRect().width,
            bodyWidth: document.documentElement.scrollWidth,
            zoom: parseFloat(pageElement.style.zoom || "1"),
            canvasWidth: canvas.width,
            paperWidth: paper.width,
            horizontalPaperGap: [
              paper.left - canvas.left,
              canvas.right - paper.right,
            ],
            shellMarginBottom: parseFloat(
              getComputedStyle(
                document.querySelector<HTMLElement>(
                  ".document-word-editor-shell"
                )!
              ).marginBottom
            ),
            canvasPadding: (() => {
              const style = getComputedStyle(
                document.querySelector<HTMLElement>(".odx-canvas")!
              );
              return [
                parseFloat(style.paddingTop),
                parseFloat(style.paddingRight),
                parseFloat(style.paddingBottom),
                parseFloat(style.paddingLeft),
              ];
            })(),
            buttonOverPage: (() => {
              const button = document
                .querySelector<HTMLElement>(".document-word-edit-toggle")!
                .getBoundingClientRect();
              const page = pageElement.getBoundingClientRect();
              return (
                button.left >= page.left - 1 &&
                button.right <= page.right + 1 &&
                button.top >= page.top - 1 &&
                button.bottom <= page.bottom + 1
              );
            })(),
          };
        });
        expect(desktopWidths.host).toBeLessThanOrEqual(
          desktopWidths.viewport + 1
        );
        expect(desktopWidths.bodyWidth).toBeLessThanOrEqual(
          desktopWidths.viewport + 1
        );
        expect(desktopWidths.canvasPadding).toEqual([0, 0, 0, 0]);
        expect(desktopWidths.zoom).toBeCloseTo(
          desktopWidths.canvasWidth / 793.73,
          2
        );
        expect(desktopWidths.paperWidth).toBeCloseTo(
          desktopWidths.canvasWidth,
          0
        );
        expect(
          desktopWidths.horizontalPaperGap.every(gap => Math.abs(gap) <= 1)
        ).toBe(true);
        expect(desktopWidths.shellMarginBottom).toBe(0);
        expect(desktopWidths.buttonOverPage).toBe(true);

        for (const width of [360, 390, 430, 768, 1000]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForFunction(() => {
            const canvas = document.querySelector<HTMLElement>(".odx-canvas")!;
            const pageElement =
              document.querySelector<HTMLElement>(".odx-page")!;
            const expectedZoom = canvas.clientWidth / 793.73;
            return (
              Math.abs(
                parseFloat(pageElement.style.zoom || "1") - expectedZoom
              ) < 0.01
            );
          });
          await page.waitForFunction(() => {
            const canvas = document.querySelector<HTMLElement>(".odx-canvas")!;
            const pageElement =
              document.querySelector<HTMLElement>(".odx-page")!;
            return (
              canvas.clientHeight >=
              pageElement.getBoundingClientRect().height - 1
            );
          });
          const viewportFit = await page.evaluate(() => {
            const canvas = document.querySelector<HTMLElement>(".odx-canvas")!;
            const pageElement =
              document.querySelector<HTMLElement>(".odx-page")!;
            const canvasRect = canvas.getBoundingClientRect();
            const pageRect = pageElement.getBoundingClientRect();
            const host = document.querySelector<HTMLElement>(
              ".document-word-editor-host"
            )!;
            return {
              zoom: parseFloat(pageElement.style.zoom || "1"),
              expectedZoom: canvas.clientWidth / 793.73,
              hostWidth: host.getBoundingClientRect().width,
              pageWidth: pageRect.width,
              canvasWidth: canvasRect.width,
              canvasHeight: canvas.clientHeight,
              pageHeight: pageRect.height,
              horizontalOverflow:
                document.documentElement.scrollWidth > innerWidth,
            };
          });
          expect(viewportFit.zoom).toBeCloseTo(viewportFit.expectedZoom, 2);
          expect(viewportFit.hostWidth).toBeLessThanOrEqual(width + 1);
          expect(viewportFit.pageWidth).toBeLessThanOrEqual(
            viewportFit.canvasWidth + 1
          );
          expect(viewportFit.canvasHeight).toBeGreaterThanOrEqual(
            viewportFit.pageHeight - 1,
            JSON.stringify({ width, ...viewportFit })
          );
          expect(viewportFit.horizontalOverflow).toBe(false);
        }

        await page
          .getByRole("button", { name: "تحرير المستند" })
          .click({ timeout: 5_000 });
        await page.waitForFunction(
          () =>
            document
              .querySelector(".odx-content")
              ?.getAttribute("contenteditable") === "true",
          undefined,
          { timeout: 5_000 }
        );
        await page
          .locator(".odx-rtab")
          .filter({ hasText: "ملف" })
          .click({ timeout: 5_000 });
        await page
          .locator(".odx-filemenu")
          .waitFor({ state: "visible", timeout: 5_000 });
        await page
          .locator(".odx-fileitem")
          .filter({ hasText: "Create a Copy" })
          .click({ timeout: 5_000 });
        // Saving asks through the shared in-app confirm dialog
        // (useConfirmAction), not the native window.confirm.
        await page
          .getByRole("button", { name: "استبدال وحفظ" })
          .click({ timeout: 5_000 });
        await page.waitForFunction(
          () => (window as PreviewTestWindow).saveFetchCalls.length === 1,
          undefined,
          { timeout: 5_000 }
        );
        const saveCalls = await page.evaluate(
          () => (window as PreviewTestWindow).saveFetchCalls
        );
        expect(saveCalls[0]).toMatchObject({
          method: "PUT",
          bodyLength: expect.any(Number),
        });
        expect(saveCalls[0]?.bodyLength).toBeGreaterThan(0);

        const savedBytes = await page.evaluate(
          () => (window as PreviewTestWindow).savedDocxBytes ?? []
        );
        expect(savedBytes.length).toBe(saveCalls[0]?.bodyLength);
        const savedPackage = unzipSync(Buffer.from(savedBytes));
        const savedHeaderFirst = Buffer.from(
          savedPackage["word/header1.xml"] ?? []
        ).toString("utf8");
        const savedHeaderEven = Buffer.from(
          savedPackage["word/header2.xml"] ?? []
        ).toString("utf8");
        const savedHeaderDefault = Buffer.from(
          savedPackage["word/header3.xml"] ?? []
        ).toString("utf8");
        const savedSettings = Buffer.from(
          savedPackage["word/settings.xml"] ?? []
        ).toString("utf8");
        const savedDocument = Buffer.from(
          savedPackage["word/document.xml"] ?? []
        ).toString("utf8");

        expect(savedDocument).toContain("First page");
        expect(savedDocument).toContain("Second page");
        expect(savedDocument).toContain("Third page");
        expect(savedHeaderFirst).toContain("WordPictureWatermarkFixtureFirst");
        expect(savedHeaderEven).toContain("WordPictureWatermarkFixtureEven");
        expect(savedHeaderDefault).toContain(
          "WordPictureWatermarkFixtureDefault"
        );
        expect(savedHeaderFirst).toContain("rId1");
        expect(savedHeaderEven).toContain("rId1");
        expect(savedHeaderDefault).toContain("rId1");
        expect(savedSettings).toContain("evenAndOddHeaders");
        expect(savedPackage["word/media/watermark.png"]).toBeDefined();
        expect(savedPackage["word/_rels/header1.xml.rels"]).toBeDefined();
        expect(savedPackage["word/_rels/header2.xml.rels"]).toBeDefined();
        expect(savedPackage["word/_rels/header3.xml.rels"]).toBeDefined();

        await page
          .locator('[role="status"]')
          .filter({
            hasText: "تم حفظ النسخة المعدّلة واستبدال الملف الأصلي بنجاح.",
          })
          .waitFor({ timeout: 5_000 });
      } finally {
        await browser.close();
      }
    },
    60_000
  );
});
