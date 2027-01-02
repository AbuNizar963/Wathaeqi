import { useState } from "react";
import {
  DOCUMENT_PAGE_SIZES,
  MAX_DOCUMENT_MARGIN_MM,
  MAX_GUTTER_MM,
  MAX_PAGE_MARGIN_MM,
  MIN_FRAME_WIDTH_PT,
  MAX_FRAME_WIDTH_PT,
  WORD_DOCUMENT_FRAME_STYLES,
  type DocumentFrameStyle,
  type DocumentPageNumberFormat,
  type DocumentPageSetupSettings,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizeDocumentPageSetup } from "@/features/platform-settings/normalizePlatformDocumentSettings";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  PAGE_EDGE_LABELS,
  PAGE_SETUP_PRESETS_MM,
  PAGE_SETUP_PRESET_HEADER_FOOTER_MM,
  pageSizeLabel,
  type PageSetupPresetId,
} from "./documentPageSetup";

export type PageSetupPanelMargins = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/** Per-document page-border (frame) overrides edited by this panel. */
export type PageSetupPanelFrame = {
  frameStyle: DocumentFrameStyle;
  /** "text" = measured from the text area; "edge" = from the page edge. */
  framePosition: "text" | "edge";
  offsetsMm: PageSetupPanelMargins;
  frameColor: string;
  frameWidthPt: number;
};

export type PageSetupPanelProps = {
  settings: PlatformDocumentSettings;
  onChange: (
    pageSetup: DocumentPageSetupSettings,
    marginsMm: PageSetupPanelMargins,
    frame: PageSetupPanelFrame
  ) => void;
  className?: string;
};

const NUMBER_FORMATS: { value: DocumentPageNumberFormat; label: string }[] = [
  { value: "arabic", label: "1، 2، 3" },
  { value: "roman-lower", label: "i، ii، iii" },
  { value: "roman-upper", label: "I، II، III" },
  { value: "none", label: "بدون ترقيم" },
];

/**
 * Word preset labels with their exact metric values (1 inch = 25.4mm).
 * Choosing a preset also applies Word's paired header/footer distances:
 * 0.5" (12.7mm), or 0.25" (6.35mm) for Narrow.
 */
const PRESET_LABELS: Record<PageSetupPresetId, string> = {
  normal: "عادي — 2.54 سم من كل جهة",
  narrow: "ضيق — 1.27 سم من كل جهة",
  moderate: "معتدل — 2.54 سم أعلى/أسفل، 1.91 سم يمين/يسار",
  wide: "واسع — 2.54 سم أعلى/أسفل، 5.08 سم يمين/يسار",
  mirror: "مرآة للتجليد — داخل 2.54 سم، خارج 3.18 سم",
};

const FRAME_STYLE_LABELS: Record<string, string> = {
  none: "بدون إطار",
  box: "مربع",
  shadow: "ظل",
  "three-dimensional": "ثلاثي الأبعاد",
  double: "مزدوج",
};

const FRAME_EDGE_KEYS = ["top", "right", "bottom", "left"] as const;

function clampMm(value: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : fallback;
}

function readFrameDraft(
  settings: PlatformDocumentSettings
): PageSetupPanelFrame {
  return {
    frameStyle: settings.frameStyle,
    framePosition: settings.framePosition,
    offsetsMm: {
      top: settings.frameOffsetTopMm,
      right: settings.frameOffsetRightMm,
      bottom: settings.frameOffsetBottomMm,
      left: settings.frameOffsetLeftMm,
    },
    frameColor: settings.frameColor,
    frameWidthPt: settings.frameWidthPt,
  };
}

/**
 * Word "Page Setup" dialog content: size, orientation, margins (with
 * presets, mirroring and binding gutter), header/footer distance,
 * first-page difference, page numbering, and the page border (frame)
 * measured either from the text area or from the page edge — the two
 * distances Word exposes under Design > Page Borders > Options.
 * Changes are applied through the caller's callback so persistence stays
 * in the existing typography/settings flow.
 */
export default function PageSetupPanel({
  settings,
  onChange,
  className,
}: PageSetupPanelProps) {
  const setup = normalizeDocumentPageSetup(settings.pageSetup);
  const [draft, setDraft] = useState<DocumentPageSetupSettings>(setup);
  const [margins, setMargins] = useState<PageSetupPanelMargins>({
    top: settings.pageMarginTopMm,
    right: settings.pageMarginRightMm,
    bottom: settings.pageMarginBottomMm,
    left: settings.pageMarginLeftMm,
  });
  const [frame, setFrame] = useState<PageSetupPanelFrame>(() =>
    readFrameDraft(settings)
  );

  const updateSetup = (patch: Partial<DocumentPageSetupSettings>) => {
    setDraft(current => ({ ...current, ...patch }));
  };

  const applyPreset = (presetId: PageSetupPresetId) => {
    setMargins({ ...PAGE_SETUP_PRESETS_MM[presetId] });
    const distances = PAGE_SETUP_PRESET_HEADER_FOOTER_MM[presetId];
    updateSetup({
      headerDistanceMm: distances.header,
      footerDistanceMm: distances.footer,
      ...(presetId === "mirror" ? { mirrorMargins: true } : {}),
    });
  };

  const marginField = (
    key: "top" | "right" | "bottom" | "left",
    label: string
  ) => (
    <label className="page-setup-field">
      <span>{label} (مم)</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={MAX_DOCUMENT_MARGIN_MM}
        step={0.1}
        value={margins[key]}
        onChange={event => {
          const value = Number(event.target.value);
          setMargins(current => ({
            ...current,
            [key]: clampMm(value, MAX_DOCUMENT_MARGIN_MM, 0),
          }));
        }}
        aria-label={label}
      />
    </label>
  );

  const frameOffsetField = (
    key: (typeof FRAME_EDGE_KEYS)[number],
    label: string
  ) => (
    <label className="page-setup-field">
      <span>{label} (مم)</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={MAX_PAGE_MARGIN_MM}
        step={0.5}
        value={frame.offsetsMm[key]}
        disabled={frame.frameStyle === "none"}
        onChange={event => {
          const value = Number(event.target.value);
          setFrame(current => ({
            ...current,
            offsetsMm: {
              ...current.offsetsMm,
              [key]: clampMm(value, MAX_PAGE_MARGIN_MM, 0),
            },
          }));
        }}
        aria-label={label}
      />
    </label>
  );

  const frameDisabled = frame.frameStyle === "none";
  const frameReferenceLabel =
    frame.framePosition === "text"
      ? "تُقاس المسافات من حدود منطقة الكتابة (بين الإطار والكتابة). تظل مسافة لا تقل عن 6 مم بين الإطار وأول سطر حتى لا تلتصق الكتابة بالإطار."
      : "تُقاس المسافات من حافة الورقة (بين الإطار وحافة الصفحة). تظل مسافة لا تقل عن 6 مم بين الإطار وأول سطر حتى لا تلتصق الكتابة بالإطار.";

  return (
    <section
      className={cn("page-setup-panel", className)}
      dir="rtl"
      aria-label="إعداد الصفحة"
      data-testid="page-setup-panel"
    >
      <h3 className="page-setup-title">إعداد الصفحة</h3>

      <div className="page-setup-grid">
        <label className="page-setup-field">
          <span>حجم الورق</span>
          <select
            value={draft.pageSize}
            onChange={event =>
              updateSetup({
                pageSize: event.target
                  .value as DocumentPageSetupSettings["pageSize"],
              })
            }
            aria-label="حجم الورق"
          >
            {DOCUMENT_PAGE_SIZES.map(size => (
              <option key={size} value={size}>
                {pageSizeLabel(size)}
              </option>
            ))}
          </select>
        </label>

        <label className="page-setup-field">
          <span>الاتجاه</span>
          <select
            value={draft.orientation}
            onChange={event =>
              updateSetup({
                orientation: event.target
                  .value as DocumentPageSetupSettings["orientation"],
              })
            }
            aria-label="اتجاه الصفحة"
          >
            <option value="portrait">عمودي</option>
            <option value="landscape">أفقي</option>
          </select>
        </label>

        <label className="page-setup-field">
          <span>إعداد مسبق للهوامش</span>
          <select
            defaultValue=""
            onChange={event => {
              if (event.target.value)
                applyPreset(event.target.value as PageSetupPresetId);
            }}
            aria-label="إعداد مسبق للهوامش"
          >
            <option value="">اختر إعداداً مسبقاً…</option>
            {(Object.keys(PRESET_LABELS) as PageSetupPresetId[]).map(
              presetId => (
                <option key={presetId} value={presetId}>
                  {PRESET_LABELS[presetId]}
                </option>
              )
            )}
          </select>
        </label>
      </div>

      <div className="page-setup-grid page-setup-grid--margins">
        {marginField("top", "الهامش العلوي")}
        {marginField("right", "الهامش الأيمن")}
        {marginField("bottom", "الهامش السفلي")}
        {marginField("left", "الهامش الأيسر")}
      </div>

      <div className="page-setup-checks">
        <label>
          <input
            type="checkbox"
            checked={draft.mirrorMargins}
            onChange={event =>
              updateSetup({ mirrorMargins: event.target.checked })
            }
          />
          هوامش مرآة (للتجليد)
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.differentFirstPage}
            onChange={event =>
              updateSetup({ differentFirstPage: event.target.checked })
            }
          />
          صفحة أولى مختلفة (بدون ترويسة/تذييل)
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.showPageNumbers}
            onChange={event =>
              updateSetup({ showPageNumbers: event.target.checked })
            }
          />
          إظهار أرقام الصفحات
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.showRuler}
            onChange={event => updateSetup({ showRuler: event.target.checked })}
          />
          إظهار المسطرة
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.showGrid}
            onChange={event => updateSetup({ showGrid: event.target.checked })}
          />
          إظهار الشبكة
        </label>
      </div>

      <div className="page-setup-grid">
        <label className="page-setup-field">
          <span>تنسيق رقم الصفحة</span>
          <select
            value={draft.pageNumberFormat}
            disabled={!draft.showPageNumbers}
            onChange={event =>
              updateSetup({
                pageNumberFormat: event.target
                  .value as DocumentPageNumberFormat,
              })
            }
            aria-label="تنسيق رقم الصفحة"
          >
            {NUMBER_FORMATS.map(format => (
              <option key={format.value} value={format.value}>
                {format.label}
              </option>
            ))}
          </select>
        </label>
        <label className="page-setup-field">
          <span>بدء الترقيم من</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            step={1}
            value={draft.pageNumberStart}
            disabled={!draft.showPageNumbers}
            onChange={event => {
              const value = Number(event.target.value);
              updateSetup({
                pageNumberStart: Number.isFinite(value)
                  ? Math.max(0, Math.min(999, Math.round(value)))
                  : 1,
              });
            }}
            aria-label="بدء ترقيم الصفحات من"
          />
        </label>
        <label className="page-setup-field">
          <span>مسافة الترويسة (مم)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={35}
            step={0.1}
            value={draft.headerDistanceMm}
            onChange={event => {
              const value = Number(event.target.value);
              updateSetup({
                headerDistanceMm: clampMm(value, 35, 12.7),
              });
            }}
            aria-label="مسافة الترويسة من حافة الورقة"
          />
        </label>
        <label className="page-setup-field">
          <span>مسافة التذييل (مم)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={35}
            step={0.1}
            value={draft.footerDistanceMm}
            onChange={event => {
              const value = Number(event.target.value);
              updateSetup({
                footerDistanceMm: clampMm(value, 35, 12.7),
              });
            }}
            aria-label="مسافة التذييل من حافة الورقة"
          />
        </label>
        <label className="page-setup-field">
          <span>هامش التجليد (مم)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={MAX_GUTTER_MM}
            step={0.1}
            value={draft.gutterMm}
            onChange={event => {
              const value = Number(event.target.value);
              updateSetup({
                gutterMm: clampMm(value, MAX_GUTTER_MM, 0),
              });
            }}
            aria-label="هامش التجليد الإضافي عند جهة التجليد"
          />
        </label>
      </div>
      <p className="page-setup-hint">
        هامش التجليد يُضاف إلى جهة التجليد فقط ليبقى النص بعيداً عن التجليد عند
        الطباعة على الوجهين.
      </p>

      <h4 className="page-setup-subtitle">إطار الصفحة</h4>
      <div className="page-setup-grid">
        <label className="page-setup-field">
          <span>نمط الإطار</span>
          <select
            value={frame.frameStyle}
            onChange={event =>
              setFrame(current => ({
                ...current,
                frameStyle: event.target
                  .value as PageSetupPanelFrame["frameStyle"],
              }))
            }
            aria-label="نمط إطار الصفحة"
          >
            {WORD_DOCUMENT_FRAME_STYLES.map(style => (
              <option key={style} value={style}>
                {FRAME_STYLE_LABELS[style] ?? style}
              </option>
            ))}
          </select>
        </label>

        <label className="page-setup-field">
          <span>قياس المسافة من</span>
          <select
            value={frame.framePosition}
            disabled={frameDisabled}
            onChange={event =>
              setFrame(current => ({
                ...current,
                framePosition: event.target
                  .value as PageSetupPanelFrame["framePosition"],
              }))
            }
            aria-label="مرجع قياس مسافة الإطار"
          >
            <option value="text">
              منطقة النص — المسافة بين الإطار والكتابة
            </option>
            <option value="edge">
              حافة الورقة — المسافة بين الإطار والصفحة
            </option>
          </select>
        </label>

        <label className="page-setup-field">
          <span>سماكة الخط (نقطة)</span>
          <input
            type="number"
            inputMode="decimal"
            min={MIN_FRAME_WIDTH_PT}
            max={MAX_FRAME_WIDTH_PT}
            step={0.25}
            value={frame.frameWidthPt}
            disabled={frameDisabled}
            onChange={event => {
              const value = Number(event.target.value);
              setFrame(current => ({
                ...current,
                frameWidthPt: Number.isFinite(value)
                  ? Math.max(
                      MIN_FRAME_WIDTH_PT,
                      Math.min(MAX_FRAME_WIDTH_PT, value)
                    )
                  : 1,
              }));
            }}
            aria-label="سماكة خط الإطار بالنقاط"
          />
        </label>

        <label className="page-setup-field">
          <span>لون الإطار</span>
          <input
            type="color"
            value={frame.frameColor}
            disabled={frameDisabled}
            onChange={event =>
              setFrame(current => ({
                ...current,
                frameColor: event.target.value,
              }))
            }
            aria-label="لون إطار الصفحة"
          />
        </label>
      </div>

      <p className="page-setup-hint" aria-live="polite">
        {frameDisabled
          ? "اختر نمط إطار لتفعيل مسافات الإطار لكل جهة."
          : frameReferenceLabel}
      </p>

      <div className="page-setup-grid page-setup-grid--margins">
        {FRAME_EDGE_KEYS.map(key =>
          frameOffsetField(key, `مسافة الإطار ${PAGE_EDGE_LABELS[key]}`)
        )}
      </div>

      <div className="page-setup-actions">
        <Button
          type="button"
          size="sm"
          onClick={() =>
            onChange(normalizeDocumentPageSetup(draft), margins, frame)
          }
        >
          تطبيق إعداد الصفحة
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setDraft(setup);
            setMargins({
              top: settings.pageMarginTopMm,
              right: settings.pageMarginRightMm,
              bottom: settings.pageMarginBottomMm,
              left: settings.pageMarginLeftMm,
            });
            setFrame(readFrameDraft(settings));
          }}
        >
          إعادة تعيين
        </Button>
      </div>
    </section>
  );
}
