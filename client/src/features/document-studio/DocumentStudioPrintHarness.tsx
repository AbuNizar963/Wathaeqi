import { useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  type DocumentLineSpacing,
} from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentEditor from "./DocumentEditor";
import DocumentLetterhead from "./DocumentLetterhead";
import DocumentSignatureBlock from "./DocumentSignatureBlock";
import DocumentWatermark from "./DocumentWatermark";
import ResponsiveA4Preview from "./ResponsiveA4Preview";
import { printDocumentStudioVectorDocument } from "./documentStudioVectorPrint";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
  pointsToCssMillimeters,
} from "./documentTypography";

const ACCEPTANCE_CONTENT: Record<string, unknown> = {
  type: "doc",
  content: [
    { type: "paragraph" },
    ...Array.from({ length: 52 }, (_, index) => ({
      type: "paragraph",
      attrs:
        index === 0
          ? { blockType: "heading", textAlign: "center" }
          : index === 1
            ? { textAlign: "justify" }
            : {},
      content: [
        {
          type: "text",
          text:
            index === 0
              ? "اختبار واجهة استوديو الوثائق الفعلية"
              : index === 1
                ? "يُكلفالشرطيونأدناهبتنفيذدوريةأمنيةوفقالتفاصيلالتالية:"
                : `LIVE_BODY_MARKER فقرة عربية رقم ${index + 1}: هذا نص تجريبي طويل للتحقق من التفاف الأسطر وتقسيم المحتوى بين صفحات PDF مع الاحتفاظ بالنص القابل للتحديد والبحث.`,
        },
      ],
    })),
  ],
};

export default function DocumentStudioPrintHarness() {
  const pageRef = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState(ACCEPTANCE_CONTENT);
  const [result, setResult] = useState("ready");
  const [lineSpacing, setLineSpacing] = useState<DocumentLineSpacing>(2);
  if (typeof window !== "undefined") {
    const harnessWindow = window as Window & {
      __wathaeqiDocumentStudioHarnessContent?: Record<string, unknown>;
      __wathaeqiDocumentStudioHarnessSetText?: (text: string) => void;
      __wathaeqiDocumentStudioHarnessSetContent?: (
        content: Record<string, unknown>
      ) => void;
      __wathaeqiDocumentStudioHarnessSetLineSpacing?: (spacing: number) => void;
    };
    harnessWindow.__wathaeqiDocumentStudioHarnessContent = content;
    harnessWindow.__wathaeqiDocumentStudioHarnessSetContent = setContent;
    harnessWindow.__wathaeqiDocumentStudioHarnessSetLineSpacing = spacing => {
      if (
        !DOCUMENT_LINE_SPACING_OPTIONS.includes(spacing as DocumentLineSpacing)
      ) {
        throw new RangeError("Unsupported document line spacing");
      }
      setLineSpacing(spacing as DocumentLineSpacing);
    };
    harnessWindow.__wathaeqiDocumentStudioHarnessSetText = text => {
      setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: {},
            content: [{ type: "text", text }],
          },
        ],
      });
    };
  }
  const settings = {
    ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
    headerTitle: "SIGNATURE_NAME_MARKER",
    headerSubtitle: "SIGNATURE_ROLE_MARKER",
    headerChiefRank: "مدير الإدارة",
    headerChiefName: "اسم تجريبي",
    pageHeaderRows: [
      {
        right: "REPEATING_HEADER_MARKER الجهة اليمنى",
        left: "Official Office",
      },
    ],
    frameStyle: "box" as const,
    frameColor: "#334155",
    frameWidthPt: 1,
    documentLineSpacing: lineSpacing,
  };

  const printVectorDocument = async (
    orientation: "portrait" | "landscape" = "portrait",
    margins?: { top: number; right: number; bottom: number; left: number }
  ) => {
    const printWindow = window as Window & {
      __wathaeqiPrintRequests?: number;
    };
    printWindow.__wathaeqiPrintRequests =
      (printWindow.__wathaeqiPrintRequests ?? 0) + 1;
    const source = pageRef.current;
    if (!source) {
      setResult("missing-source");
      return;
    }

    setResult(`preparing:${orientation}`);
    try {
      await printDocumentStudioVectorDocument(
        source,
        "اختبار واجهة استوديو الوثائق",
        { orientation, margins, documentSettings: settings }
      );
      setResult("print-invoked");
    } catch (error) {
      setResult(
        error instanceof Error ? `error:${error.message}` : "unknown-error"
      );
    }
  };

  return (
    <section
      data-testid="document-studio-live-print-harness"
      className="min-h-screen bg-slate-100 p-4"
      dir="rtl"
    >
      <div className="mx-auto mb-4 flex max-w-[794px] items-center justify-between gap-3 rounded-lg bg-white p-3">
        <span data-testid="vector-print-result" role="status">
          {result}
        </span>
        <label>
          تباعد الأسطر
          <select
            data-testid="document-line-spacing-control"
            value={lineSpacing}
            onChange={event =>
              setLineSpacing(Number(event.target.value) as DocumentLineSpacing)
            }
          >
            {DOCUMENT_LINE_SPACING_OPTIONS.map(spacing => (
              <option key={spacing} value={spacing}>
                {spacing}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="print-vector-document"
            onClick={() => void printVectorDocument("portrait")}
          >
            اختبار الطباعة العمودية
          </button>
          <button
            type="button"
            data-testid="print-vector-document-landscape"
            onClick={() => void printVectorDocument("landscape")}
          >
            اختبار الطباعة الأفقية
          </button>
          <button
            type="button"
            data-testid="print-vector-document-custom-margins"
            onClick={() =>
              void printVectorDocument("portrait", {
                top: 20,
                right: 15,
                bottom: 18,
                left: 25,
              })
            }
          >
            اختبار الهوامش المخصصة
          </button>
        </div>
      </div>
      <div className="mx-auto max-w-[794px]">
        <ResponsiveA4Preview pageRef={pageRef} settings={settings}>
          <DocumentWatermark
            logoUrl={null}
            watermarkText="وثائقي"
            opacityPercent={settings.watermarkOpacityPercent}
            scalePercent={settings.watermarkScalePercent}
            textSizePercent={settings.watermarkTextSizePercent}
            showMinistryText
          />
          <DocumentLetterhead
            logoUrl={null}
            dividerColor="#334155"
            headerSettings={settings}
            serial="TEST-2026-001"
            date="29/11/2026"
          />
          <div>
            <div
              data-testid="document-body-flow"
              data-document-line-spacing={settings.documentLineSpacing}
              style={documentLineBoxStyle(settings.documentLineSpacing)}
            >
              <p
                data-testid="document-recipient-line"
                style={{
                  fontFamily: settings.recipientFontFamily,
                  fontSize: pointsToCssMillimeters(
                    settings.recipientFontSizePt
                  ),
                  fontWeight: settings.recipientFontWeight,
                  color: settings.recipientFontColor,
                  ...documentParagraphStyle(settings.documentLineSpacing),
                  textAlign: "center",
                }}
              >
                إلى الجهة المستلمة / التوجيه
              </p>
              <DocumentEditor
                content={content}
                onChange={setContent}
                editable
                containerClassName="rounded-none border-0 shadow-none"
                hasSeparateRecipientLine
                textStyle={{
                  fontFamily: "Cairo, sans-serif",
                  fontSize: pointsToCssMillimeters(12),
                  lineHeight: settings.documentLineSpacing,
                  color: "#0f172a",
                }}
              />
            </div>
            <DocumentSignatureBlock
              organizationName="الجهة الرسمية"
              unitName="إدارة الاختبارات الوثائقية"
              chiefRank="مدير الإدارة"
              chiefName="اسم تجريبي"
              settings={settings}
            />
          </div>
          <footer
            className="space-y-1 pb-8 pt-4 text-xs text-slate-500"
            data-document-print-section="footer"
            data-testid="document-studio-live-footer"
          >
            <p>FOOTER_TEXT_MARKER تذييل اختبار واجهة استوديو الوثائق</p>
          </footer>
        </ResponsiveA4Preview>
      </div>
    </section>
  );
}

export function mountDocumentStudioPrintHarness(
  container: HTMLElement
): () => void {
  let root: Root | null = createRoot(container);
  root.render(<DocumentStudioPrintHarness />);

  return () => {
    root?.unmount();
    root = null;
  };
}
