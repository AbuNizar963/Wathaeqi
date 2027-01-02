import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sparticuzChromium from "@sparticuz/chromium";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";

const chromiumPath =
  process.env.CHROMIUM_PATH ??
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);

describe.skipIf(
  !chromiumPath && !(process.platform === "linux" && process.arch === "x64")
)("studio PNG download in Chromium", () => {
  it("exports a page containing CSS Color 4 colors and the print copy", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(`<!doctype html><html><head><style>
        body { background: oklch(0.9 0.02 90); }
        .document-a4-page { width: 120px; height: 160px; background: oklch(0.63 0.25 29); }
        .document-editor-print-copy { display:none; width:40px; height:40px; background:rgb(0, 220, 0); }
      </style></head><body><div class="document-a4-page"><div class="document-editor-print-copy"></div></div></body></html>`);
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const output = await page.evaluate(async () => {
        let exported: Blob | null = null;
        let downloadedName = "";
        URL.createObjectURL = (blob: Blob | MediaSource) => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = function () {
          downloadedName = this.download;
        };
        await (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                element: HTMLElement,
                fileName: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng(
          document.querySelector<HTMLElement>(".document-a4-page")!,
          "fixture.png"
        );
        if (!exported) throw new Error("PNG was not downloaded");
        const bitmap = await createImageBitmap(exported);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        return {
          downloadedName,
          width: bitmap.width,
          height: bitmap.height,
          pixel: Array.from(context.getImageData(30, 30, 1, 1).data),
          background: Array.from(context.getImageData(300, 300, 1, 1).data),
        };
      });
      expect(output.downloadedName).toBe("fixture.png");
      expect(output.width).toBe(750);
      expect(output.height).toBe(1000);
      expect(output.pixel[1]).toBeGreaterThan(180);
      expect(output.background[0]).toBeGreaterThan(output.background[1]! * 2);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it("exports the live editor with matching Arabic and dotted-line endings", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 1200 },
        deviceScaleFactor: 1,
      });
      await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><style>
        body { margin: 0; }
        .document-a4-page {
          box-sizing: border-box;
          width: 794px;
          height: 1123px;
          padding: 60px;
          background: #fff;
          color: #111;
        }
        .document-editor-input {
          display: block;
          box-sizing: border-box;
          width: 100%;
          height: 760px;
          margin: 0;
          padding: 0;
          border: 0;
          resize: none;
          overflow: hidden;
          background: transparent;
          color: #111;
          direction: rtl;
          text-align: right;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          font: 16px/32px Arial, sans-serif;
        }
        .document-editor-print-copy { display: none; }
      </style></head><body>
        <div class="document-a4-page">
          <textarea class="document-editor-input" aria-label="نص الوثيقة"></textarea>
          <div class="document-editor-copy document-editor-print-copy"></div>
        </div>
      </body></html>`);
      const fixtureText = Array.from({ length: 14 }, (_, index) =>
        index % 2 === 0
          ? ".".repeat(160)
          : "هذا سطر عربي طويل لاختبار نهاية الكلام في الموضع نفسه بين المعاينة وصورة الوثيقة النهائية. ".repeat(
              2
            )
      ).join("\n");
      await page.locator(".document-editor-input").evaluate((element, text) => {
        (element as HTMLTextAreaElement).value = text;
      }, fixtureText);
      await page.evaluate(() => document.fonts.ready);
      const editorScreenshot = await page
        .locator(".document-editor-input")
        .screenshot();
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const output = await page.evaluate(async editorPng => {
        let exported: Blob | null = null;
        let downloadedName = "";
        URL.createObjectURL = blob => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = function () {
          downloadedName = this.download;
        };
        await (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                element: HTMLElement,
                fileName: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng(
          document.querySelector<HTMLElement>(".document-a4-page")!,
          "editor-lines.png"
        );
        if (!exported) throw new Error("PNG was not downloaded");

        const [pageBitmap, editorBitmap] = await Promise.all([
          createImageBitmap(exported),
          createImageBitmap(
            await fetch(`data:image/png;base64,${editorPng}`).then(response =>
              response.blob()
            )
          ),
        ]);
        const pageElement =
          document.querySelector<HTMLElement>(".document-a4-page")!;
        const editor = pageElement.querySelector<HTMLTextAreaElement>(
          ".document-editor-input"
        )!;
        const pageRect = pageElement.getBoundingClientRect();
        const editorRect = editor.getBoundingClientRect();
        const scaleX = pageBitmap.width / pageElement.offsetWidth;
        const scaleY = pageBitmap.height / pageElement.offsetHeight;
        const canvas = document.createElement("canvas");
        canvas.width = editorBitmap.width;
        canvas.height = editorBitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Unable to compare the editor PNG crop.");
        context.drawImage(
          pageBitmap,
          (editorRect.left - pageRect.left) * scaleX,
          (editorRect.top - pageRect.top) * scaleY,
          editor.offsetWidth * scaleX,
          editor.offsetHeight * scaleY,
          0,
          0,
          canvas.width,
          canvas.height
        );

        const lineBands = (pixels: Uint8ClampedArray) => {
          const bands: Array<{
            top: number;
            bottom: number;
            xStart: number;
            xEnd: number;
          }> = [];
          let current: (typeof bands)[number] | null = null;
          for (let y = 0; y < canvas.height; y += 1) {
            let darkPixels = 0;
            let xStart = canvas.width;
            let xEnd = -1;
            for (let x = 0; x < canvas.width; x += 1) {
              const offset = (y * canvas.width + x) * 4;
              if (
                pixels[offset + 3]! > 0 &&
                pixels[offset]! < 170 &&
                pixels[offset + 1]! < 170 &&
                pixels[offset + 2]! < 170
              ) {
                darkPixels += 1;
                xStart = Math.min(xStart, x);
                xEnd = Math.max(xEnd, x);
              }
            }
            if (darkPixels >= 2) {
              if (current && y - current.bottom <= 3) {
                current.bottom = y;
                current.xStart = Math.min(current.xStart, xStart);
                current.xEnd = Math.max(current.xEnd, xEnd);
              } else {
                if (current) bands.push(current);
                current = { top: y, bottom: y, xStart, xEnd };
              }
            } else if (current && y - current.bottom > 3) {
              bands.push(current);
              current = null;
            }
          }
          if (current) bands.push(current);
          return bands;
        };
        const sourceCanvas = document.createElement("canvas");
        sourceCanvas.width = editorBitmap.width;
        sourceCanvas.height = editorBitmap.height;
        const sourceContext = sourceCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!sourceContext)
          throw new Error("Unable to inspect the editor screenshot.");
        sourceContext.drawImage(editorBitmap, 0, 0);
        const actualSourceBands = lineBands(
          sourceContext.getImageData(
            0,
            0,
            sourceCanvas.width,
            sourceCanvas.height
          ).data
        );
        const pngBands = lineBands(
          context.getImageData(0, 0, canvas.width, canvas.height).data
        );
        pageBitmap.close();
        editorBitmap.close();
        const lineDeltas = actualSourceBands.map((band, index) => {
          const pngBand = pngBands[index];
          return pngBand
            ? {
                start: Math.abs(band.xStart - pngBand.xStart),
                end: Math.abs(band.xEnd - pngBand.xEnd),
                center: Math.abs(
                  (band.top + band.bottom - pngBand.top - pngBand.bottom) / 2
                ),
              }
            : { start: Infinity, end: Infinity, center: Infinity };
        });
        return {
          downloadedName,
          sourceLineCount: actualSourceBands.length,
          pngLineCount: pngBands.length,
          maxStartDelta: Math.max(0, ...lineDeltas.map(line => line.start)),
          maxEndDelta: Math.max(0, ...lineDeltas.map(line => line.end)),
          maxCenterDelta: Math.max(0, ...lineDeltas.map(line => line.center)),
        };
      }, editorScreenshot.toString("base64"));
      expect(output.downloadedName).toBe("editor-lines.png");
      expect(output.sourceLineCount).toBeGreaterThan(10);
      expect(output.pngLineCount).toBe(output.sourceLineCount);
      expect(output.maxStartDelta).toBeLessThanOrEqual(5);
      expect(output.maxEndDelta).toBeLessThanOrEqual(5);
      expect(output.maxCenterDelta).toBeLessThanOrEqual(2);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it("preserves Arabic letter shaping in exported PNGs", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 1000 },
        deviceScaleFactor: 4,
      });
      const cairoFont = readFileSync(
        resolve("client/public/fonts/cairo-700.ttf")
      ).toString("base64");
      const letterhead = (className: string) => `
        <div class="document-a4-page ${className}">
          <header class="document-letterhead" dir="rtl">
            <div class="title">جهة اختبار - Wathaeqi</div>
            <div></div>
            <div class="serial">
              <p><strong>الرقم:</strong> يخصص عند الإصدار</p>
              <p><strong>التاريخ:</strong> 23 نوفمبر 2026</p>
            </div>
          </header>
        </div>`;
      await page.setContent(`<!doctype html><html dir="rtl"><head><style>
        @font-face {
          font-family: Cairo;
          font-style: normal;
          font-weight: 700;
          src: url(data:font/ttf;base64,${cairoFont}) format("truetype");
        }
        body { margin: 0; font-family: Cairo, sans-serif; }
        .document-a4-page {
          box-sizing: border-box;
          width: 794px;
          height: 350px;
          padding: 60px;
          color: #172033;
          background: #fff;
        }
        .document-letterhead {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 120px minmax(0, 1fr);
          align-items: start;
          letter-spacing: -0.12px;
        }
        .document-letterhead p,
        .document-letterhead .title {
          margin: 0;
          font-size: 20px;
          font-weight: 700;
          line-height: 1.5;
          white-space: nowrap;
          letter-spacing: inherit;
        }
        .document-letterhead .serial {
          direction: rtl;
          text-align: left;
          transform: scaleX(0.86);
          transform-origin: left center;
        }
        .document-letterhead .title {
          direction: rtl;
          text-align: right;
          transform: scaleX(0.86);
          transform-origin: right center;
        }
        .reference {
          position: absolute;
          top: 400px;
          left: 0;
        }
      </style></head><body>
        ${letterhead("target")}
        ${letterhead("reference")}
      </body></html>`);
      await page.evaluate(() => document.fonts.ready);
      const reference = await page.locator(".reference").screenshot();
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const output = await page.evaluate(async referenceBase64 => {
        let exported: Blob | null = null;
        let downloadedName = "";
        URL.createObjectURL = (blob: Blob | MediaSource) => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = function () {
          downloadedName = this.download;
        };
        await (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                element: HTMLElement,
                fileName: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng(
          document.querySelector<HTMLElement>(".target")!,
          "arabic.png"
        );
        if (!exported) throw new Error("PNG was not downloaded");
        const bitmap = await createImageBitmap(exported);
        const referenceBitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${referenceBase64}`)).blob()
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        const referenceCanvas = document.createElement("canvas");
        referenceCanvas.width = bitmap.width;
        referenceCanvas.height = bitmap.height;
        const referenceContext = referenceCanvas.getContext("2d")!;
        referenceContext.drawImage(
          referenceBitmap,
          0,
          0,
          referenceCanvas.width,
          referenceCanvas.height
        );
        const pixels = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        ).data;
        const referencePixels = referenceContext.getImageData(
          0,
          0,
          referenceCanvas.width,
          referenceCanvas.height
        ).data;
        let differingSamples = 0;
        let sampleCount = 0;
        for (let y = 0; y < canvas.height; y += 3) {
          for (let x = 0; x < canvas.width; x += 3) {
            const index = (y * canvas.width + x) * 4;
            const difference = Math.max(
              Math.abs(pixels[index]! - referencePixels[index]!),
              Math.abs(pixels[index + 1]! - referencePixels[index + 1]!),
              Math.abs(pixels[index + 2]! - referencePixels[index + 2]!)
            );
            if (difference > 32) differingSamples += 1;
            sampleCount += 1;
          }
        }
        return {
          downloadedName,
          width: bitmap.width,
          height: bitmap.height,
          differingRatio: differingSamples / sampleCount,
        };
      }, reference.toString("base64"));
      expect(output.downloadedName).toBe("arabic.png");
      expect(output.width).toBe(4962);
      expect(output.height).toBe(2187);
      // Allow minor rasterizer antialiasing differences, not broken shaping.
      expect(output.differingRatio).toBeLessThan(0.008);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it("exports full-size PNGs independent of preview scaling and clipping", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 320, height: 480 },
      });
      await page.setContent(`<!doctype html><html dir="rtl"><body dir="rtl">
        <div style="position:relative;width:80px;height:80px;overflow:hidden;direction:rtl">
          <div class="document-a4-page" style="box-sizing:border-box;width:120px;height:160px;position:absolute;left:50%;transform-origin:top center;background:rgb(255,0,0)">
            <div style="position:absolute;right:0;bottom:0;width:20px;height:20px;background:rgb(0,200,0)"></div>
          </div>
        </div></body></html>`);
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const results = await page.evaluate(async () => {
        let exported: Blob | null = null;
        URL.createObjectURL = blob => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = () => undefined;
        const element =
          document.querySelector<HTMLElement>(".document-a4-page")!;
        const action = (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                el: HTMLElement,
                name: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng;
        const outputs = [];
        for (const scale of [0.4, 1, 1.8]) {
          element.style.transform = `translateX(-50%) scale(${scale})`;
          exported = null;
          await action(element, "fixture.png");
          if (!exported) throw new Error("PNG was not downloaded");
          const bitmap = await createImageBitmap(exported);
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(bitmap, 0, 0);
          outputs.push({
            width: bitmap.width,
            height: bitmap.height,
            corner: Array.from(
              context.getImageData(bitmap.width - 15, bitmap.height - 15, 1, 1)
                .data
            ),
            leadingEdge: Array.from(context.getImageData(5, 5, 1, 1).data),
          });
        }
        return outputs;
      });
      for (const result of results) {
        expect(result.width).toBe(750);
        expect(result.height).toBe(1000);
        expect(result.corner[1]).toBeGreaterThan(150);
        expect(result.corner[0]).toBeLessThan(50);
        expect(result.leadingEdge[0]).toBeGreaterThan(180);
        expect(result.leadingEdge[1]).toBeLessThan(50);
      }
    } finally {
      await browser.close();
    }
  }, 60_000);

  it("keeps read-only preview line endings aligned on fractional A4 exports", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 1400 },
        deviceScaleFactor: 4,
      });
      const amiriFont = readFileSync(
        resolve("client/public/fonts/amiri-regular.ttf")
      ).toString("base64");
      const pageWidth = (210 / 25.4) * 96;
      const pageHeight = pageWidth * (297 / 210);
      const text = Array.from({ length: 22 }, () => ".".repeat(130)).join("\n");
      await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><style>
        @font-face {
          font-family: Amiri;
          font-style: normal;
          font-weight: 400;
          src: url(data:font/ttf;base64,${amiriFont}) format("truetype");
        }
        html, body { margin: 0; }
        .document-a4-page {
          box-sizing: border-box;
          width: ${pageWidth}px;
          min-width: ${pageWidth}px;
          max-width: none;
          min-height: ${pageHeight}px;
          padding: 18.8976px;
          background: white;
          color: #172033;
          font-family: Amiri, serif;
        }
        .document-editor-copy {
          min-height: 570px;
          padding: 0;
          direction: rtl;
          text-align: right;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          font: 16px/32px Amiri, serif;
        }
      </style></head><body>
        <div class="document-a4-page"><div class="document-editor-copy">${text}</div></div>
      </body></html>`);
      await page.evaluate(() => document.fonts.ready);
      const previewCopyImage = await page
        .locator(".document-editor-copy")
        .screenshot();
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const output = await page.evaluate(async previewImage => {
        let exported: Blob | null = null;
        URL.createObjectURL = blob => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = () => undefined;
        await (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                element: HTMLElement,
                fileName: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng(
          document.querySelector<HTMLElement>(".document-a4-page")!,
          "readonly-a4.png"
        );
        if (!exported) throw new Error("PNG was not downloaded");

        const [pageBitmap, previewBitmap] = await Promise.all([
          createImageBitmap(exported),
          createImageBitmap(
            await fetch(`data:image/png;base64,${previewImage}`).then(
              response => response.blob()
            )
          ),
        ]);
        const pageElement =
          document.querySelector<HTMLElement>(".document-a4-page")!;
        const copy = pageElement.querySelector<HTMLElement>(
          ".document-editor-copy"
        )!;
        const pageRect = pageElement.getBoundingClientRect();
        const copyRect = copy.getBoundingClientRect();
        const cssWidth = Number.parseFloat(getComputedStyle(pageElement).width);
        const cssHeight = Number.parseFloat(
          getComputedStyle(pageElement).height
        );
        const scaleX = pageBitmap.width / cssWidth;
        const scaleY = pageBitmap.height / cssHeight;
        const canvas = document.createElement("canvas");
        canvas.width = previewBitmap.width;
        canvas.height = previewBitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context)
          throw new Error("Unable to compare preview and PNG text.");
        context.drawImage(
          pageBitmap,
          (copyRect.left - pageRect.left) * scaleX,
          (copyRect.top - pageRect.top) * scaleY,
          copyRect.width * scaleX,
          copyRect.height * scaleY,
          0,
          0,
          canvas.width,
          canvas.height
        );

        const readLineBands = (pixels: Uint8ClampedArray) => {
          const bands: Array<{ top: number; bottom: number; xEnd: number }> =
            [];
          let current: (typeof bands)[number] | null = null;
          for (let y = 0; y < canvas.height; y += 1) {
            let darkPixels = 0;
            let xEnd = -1;
            for (let x = 0; x < canvas.width; x += 1) {
              const offset = (y * canvas.width + x) * 4;
              if (
                pixels[offset + 3]! > 0 &&
                pixels[offset]! < 150 &&
                pixels[offset + 1]! < 150 &&
                pixels[offset + 2]! < 150
              ) {
                darkPixels += 1;
                xEnd = Math.max(xEnd, x);
              }
            }
            if (darkPixels >= 2) {
              if (current && y - current.bottom <= 3) {
                current.bottom = y;
                current.xEnd = Math.max(current.xEnd, xEnd);
              } else {
                if (current) bands.push(current);
                current = { top: y, bottom: y, xEnd };
              }
            } else if (current && y - current.bottom > 3) {
              bands.push(current);
              current = null;
            }
          }
          if (current) bands.push(current);
          return bands;
        };
        const sourceCanvas = document.createElement("canvas");
        sourceCanvas.width = previewBitmap.width;
        sourceCanvas.height = previewBitmap.height;
        const sourceContext = sourceCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!sourceContext)
          throw new Error("Unable to inspect the preview text image.");
        sourceContext.drawImage(previewBitmap, 0, 0);
        const sourceBands = readLineBands(
          sourceContext.getImageData(
            0,
            0,
            sourceCanvas.width,
            sourceCanvas.height
          ).data
        );
        const pngBands = readLineBands(
          context.getImageData(0, 0, canvas.width, canvas.height).data
        );
        const pageWidth = pageBitmap.width;
        const pageHeight = pageBitmap.height;
        pageBitmap.close();
        previewBitmap.close();
        return {
          sourceLineCount: sourceBands.length,
          pngLineCount: pngBands.length,
          maxEndDelta: Math.max(
            0,
            ...sourceBands.map((band, index) =>
              pngBands[index]
                ? Math.abs(band.xEnd - pngBands[index]!.xEnd)
                : Number.POSITIVE_INFINITY
            )
          ),
          pageWidth,
          pageHeight,
        };
      }, previewCopyImage.toString("base64"));
      expect(output.pageWidth).toBeLessThan(4962);
      expect(output.pageHeight).toBeLessThan(7018);
      expect(output.sourceLineCount).toBe(22);
      expect(output.pngLineCount).toBe(output.sourceLineCount);
      expect(output.maxEndDelta).toBeLessThanOrEqual(3);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it("does not stretch editor or watermark text on a full document page", async () => {
    const bundle = await build({
      entryPoints: [
        resolve("client/src/features/document-studio/documentActions.ts"),
      ],
      bundle: true,
      write: false,
      format: "iife",
      globalName: "documentActionsTest",
      platform: "browser",
      define: {
        "import.meta.env": JSON.stringify({ VITE_APPWRITE_API_URL: "" }),
      },
    });
    const browser = await chromium.launch({
      executablePath:
        chromiumPath ?? (await sparticuzChromium.executablePath()),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      });
      const amiriFont = readFileSync(
        resolve("client/public/fonts/amiri-regular.ttf")
      ).toString("base64");
      const ruqaaFont = readFileSync(
        resolve("client/public/fonts/ArefRuqaa-Regular.ttf")
      ).toString("base64");
      const pageWidth = (210 / 25.4) * 96;
      const pageHeight = pageWidth * (297 / 210);
      const paragraphs = Array.from(
        { length: 13 },
        (_, index) =>
          `<p>فقرة اختبارية رقم ${index + 1} بنص عربي واضح لقياس ارتفاع السطر في الصورة المنزلة</p>`
      ).join("");
      const watermarkRows = Array.from(
        { length: 33 },
        () =>
          `<div class="watermark-text-row"><span>وزارة الداخلية</span><span>وزارة الداخلية</span><span>وزارة الداخلية</span></div>`
      ).join("");
      await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><style>
        @font-face {
          font-family: Amiri;
          font-style: normal;
          font-weight: 400;
          src: url(data:font/ttf;base64,${amiriFont}) format("truetype");
        }
        @font-face {
          font-family: "Aref Ruqaa";
          font-style: normal;
          font-weight: 400;
          src: url(data:font/ttf;base64,${ruqaaFont}) format("truetype");
        }
        html, body { margin: 0; }
        .document-a4-page {
          position: relative;
          box-sizing: border-box;
          width: ${pageWidth}px;
          height: ${pageHeight}px;
          padding: 18.8976px;
          background: white;
          color: #0f172a;
          font-family: Amiri, serif;
          font-size: 24px;
          line-height: 36px;
        }
        .page-watermark {
          position: absolute; inset: 0; overflow: hidden; pointer-events: none;
        }
        .watermark-text-pattern {
          position: absolute; inset: 9px 12px 11px;
          display: flex; flex-direction: column;
          justify-content: space-between; overflow: hidden;
        }
        .watermark-text-row { display: flex; flex: 0 0 auto; width: max-content; gap: 23px; }
        .watermark-text-row span {
          transform: scale(0.65); transform-origin: center;
          font-size: 17.33px; line-height: 1; white-space: nowrap;
          font-family: "Aref Ruqaa", serif; color: rgba(15, 23, 42, 0.55);
        }
        .document-editor-input p { margin: 0 0 12px; line-height: inherit; }
        .document-editor-print-copy { display: none; }
      </style></head><body>
        <div class="document-a4-page">
          <div class="page-watermark"><div class="watermark-text-pattern">${watermarkRows}</div></div>
          <div class="document-editor-input tiptap ProseMirror document-page-aware-input">${paragraphs}</div>
          <div class="document-editor-print-copy">${paragraphs}</div>
        </div>
      </body></html>`);
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
      const output = await page.evaluate(async () => {
        let exported: Blob | null = null;
        URL.createObjectURL = blob => {
          if (blob instanceof Blob) exported = blob;
          return "blob:test";
        };
        URL.revokeObjectURL = () => undefined;
        HTMLAnchorElement.prototype.click = () => undefined;
        await (
          window as unknown as {
            documentActionsTest: {
              downloadA4PageAsPng: (
                element: HTMLElement,
                fileName: string
              ) => Promise<void>;
            };
          }
        ).documentActionsTest.downloadA4PageAsPng(
          document.querySelector<HTMLElement>(".document-a4-page")!,
          "distortion-fixture.png"
        );
        if (!exported) throw new Error("PNG was not downloaded");
        const bitmap = await createImageBitmap(exported);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Unable to inspect exported PNG.");
        context.drawImage(bitmap, 0, 0);
        // Measure the central text column only, so decorative frame lines
        // near the edges cannot masquerade as a stretched text band.
        const x0 = Math.floor(bitmap.width * 0.1);
        const x1 = Math.floor(bitmap.width * 0.9);
        const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
        const bandHeights: number[] = [];
        let current = 0;
        for (let y = 0; y < bitmap.height; y += 1) {
          let dark = 0;
          for (let x = x0; x < x1; x += 7) {
            const offset = (y * bitmap.width + x) * 4;
            const luminance =
              (image.data[offset]! +
                image.data[offset + 1]! +
                image.data[offset + 2]!) /
              3;
            if (luminance < 110) dark += 1;
          }
          if (dark > 3) {
            current += 1;
          } else if (current > 0) {
            bandHeights.push(current);
            current = 0;
          }
        }
        if (current > 0) bandHeights.push(current);
        const sorted = [...bandHeights].sort((a, b) => a - b);
        return {
          width: bitmap.width,
          height: bitmap.height,
          bandCount: bandHeights.length,
          medianBandHeight: sorted[Math.floor(sorted.length / 2)] ?? 0,
          maxBandHeight: Math.max(0, ...bandHeights),
        };
      });
      expect(output.width).toBeGreaterThan(4000);
      expect(output.height).toBeGreaterThan(5000);
      // Stretched text merges every line into one band spanning most of the
      // page; healthy exports keep many separate bands with line-sized
      // heights (36 CSS px at ~6.25x is about 225 raster px).
      expect(output.bandCount).toBeGreaterThan(10);
      expect(output.maxBandHeight).toBeLessThan(output.height * 0.5);
      expect(output.medianBandHeight).toBeLessThan(400);
    } finally {
      await browser.close();
    }
  }, 120_000);
});
