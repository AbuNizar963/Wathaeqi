import { useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentEditor from "./DocumentEditor";
import DocumentLetterhead from "./DocumentLetterhead";
import DocumentSignatureBlock from "./DocumentSignatureBlock";
import DocumentWatermark from "./DocumentWatermark";
import ResponsiveA4Preview from "./ResponsiveA4Preview";
import { printDocumentStudioVectorDocument } from "./documentStudioVectorPrint";

const ACCEPTANCE_CONTENT: Record<string, unknown> = {
  type: "doc",
  content: Array.from({ length: 52 }, (_, index) => ({
    type: "paragraph",
    attrs: index === 0 ? { blockType: "heading", textAlign: "center" } : {},
    content: [
      {
        type: "text",
        text:
          index === 0
            ? "اختبار واجهة استوديو الوثائق الفعلية"
            : `LIVE_BODY_MARKER فقرة عربية رقم ${index + 1}: هذا نص تجريبي طويل للتحقق من التفاف الأسطر وتقسيم المحتوى بين صفحات PDF مع الاحتفاظ بالنص القابل للتحديد والبحث.`,
      },
    ],
  })),
};

export default function DocumentStudioPrintHarness() {
  const pageRef = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState(ACCEPTANCE_CONTENT);
  const [result, setResult] = useState("ready");
  if (typeof window !== "undefined") {
    (
      window as Window & {
        __wathaeqiDocumentStudioHarnessContent?: Record<string, unknown>;
      }
    ).__wathaeqiDocumentStudioHarnessContent = content;
  }
  const productionProfile =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("profile") === "production";
  const settings = productionProfile
    ? {
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        headerTitle: "المقدم",
        headerSubtitle: "غسان صالح كنو",
        headerChiefRank: "رئيس",
        headerChiefName: "قسم شرطة الشهباء",
        headerShowLogo: true,
        headerLogoSize: 80,
        headerTopPaddingMm: 0,
        headerHorizontalPaddingMm: 0,
        headerBottomPaddingMm: 0,
        headerAlignment: "spread" as const,
        headerDividerStyle: "tricolor-stars" as const,
        headerDividerWidthPt: 2.25,
        pageHeaderRows: [
          { right: "الجمهوريه العربيه السوريه", left: "Syrian Arab Republic" },
          { right: "وزارة الداخلية", left: "Ministry of Interior" },
          {
            right: "قيادة الأمن الداخلي في محافظة حلب",
            left: "Internal Security Command in Aleppo Governorate",
          },
          { right: "قسم شرطة الشهباء", left: "Shahba Police Station" },
        ],
        pageMarginTopMm: 5,
        pageMarginRightMm: 5,
        pageMarginBottomMm: 5,
        pageMarginLeftMm: 5,
        frameStyle: "none" as const,
        documentFontFamily: "Amiri" as const,
        documentFontSizePt: 12,
        documentFontWeight: 400 as const,
        documentFontColor: "#0f172a",
        recipientFontFamily: "Amiri" as const,
        recipientFontSizePt: 12,
      }
    : {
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
        { orientation, margins }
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
            watermarkText={productionProfile ? "وزارة الداخلية" : "وثائقي"}
            opacityPercent={12}
            scalePercent={productionProfile ? 65 : 100}
            showMinistryText
          />
          <DocumentLetterhead
            logoUrl={null}
            dividerColor="#334155"
            headerSettings={settings}
            serial="TEST-2026-001"
            date="29/11/2026"
          />
          <div className="pt-6">
            <DocumentEditor
              content={content}
              onChange={setContent}
              editable
              textStyle={{
                fontFamily: productionProfile
                  ? "Amiri, serif"
                  : "Cairo, sans-serif",
                fontSize: "12pt",
                fontWeight: productionProfile ? 400 : undefined,
                color: "#0f172a",
              }}
            />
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
