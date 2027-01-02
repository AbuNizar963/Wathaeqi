import { useState } from "react";
import {
  DOCUMENT_PAGE_SIZES,
  type DocumentPageNumberFormat,
  type DocumentPageSetupSettings,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizeDocumentPageSetup } from "@/features/platform-settings/normalizePlatformDocumentSettings";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  PAGE_SETUP_PRESETS_MM,
  pageSizeLabel,
  type PageSetupPresetId,
} from "./documentPageSetup";

export type PageSetupPanelProps = {
  settings: PlatformDocumentSettings;
  onChange: (
    pageSetup: DocumentPageSetupSettings,
    marginsMm: { top: number; right: number; bottom: number; left: number }
  ) => void;
  className?: string;
};

const NUMBER_FORMATS: { value: DocumentPageNumberFormat; label: string }[] = [
  { value: "arabic", label: "1، 2، 3" },
  { value: "roman-lower", label: "i، ii، iii" },
  { value: "roman-upper", label: "I، II، III" },
  { value: "none", label: "بدون ترقيم" },
];

const PRESET_LABELS: Record<PageSetupPresetId, string> = {
  normal: "عادي (2.54 سم)",
  narrow: "ضيق (1.27 سم)",
  moderate: "معتدل",
  wide: "واسع",
  mirror: "مرآة للتجليد",
};

/**
 * Word "Page Setup" dialog content: size, orientation, margins (with
 * presets and mirroring), header/footer distance, first-page difference
 * and page numbering. Changes are applied through the caller's callback
 * so persistence stays in the existing typography/settings flow.
 */
export default function PageSetupPanel({
  settings,
  onChange,
  className,
}: PageSetupPanelProps) {
  const setup = normalizeDocumentPageSetup(settings.pageSetup);
  const [draft, setDraft] = useState<DocumentPageSetupSettings>(setup);
  const [margins, setMargins] = useState({
    top: settings.pageMarginTopMm,
    right: settings.pageMarginRightMm,
    bottom: settings.pageMarginBottomMm,
    left: settings.pageMarginLeftMm,
  });

  const updateSetup = (patch: Partial<DocumentPageSetupSettings>) => {
    setDraft(current => ({ ...current, ...patch }));
  };

  const applyPreset = (presetId: PageSetupPresetId) => {
    setMargins({ ...PAGE_SETUP_PRESETS_MM[presetId] });
    if (presetId === "mirror") updateSetup({ mirrorMargins: true });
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
        max={35}
        step={0.1}
        value={margins[key]}
        onChange={event => {
          const value = Number(event.target.value);
          setMargins(current => ({
            ...current,
            [key]: Number.isFinite(value)
              ? Math.max(0, Math.min(35, value))
              : 0,
          }));
        }}
        aria-label={label}
      />
    </label>
  );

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
                headerDistanceMm: Number.isFinite(value)
                  ? Math.max(0, Math.min(35, value))
                  : 12.5,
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
                footerDistanceMm: Number.isFinite(value)
                  ? Math.max(0, Math.min(35, value))
                  : 12.5,
              });
            }}
            aria-label="مسافة التذييل من حافة الورقة"
          />
        </label>
      </div>

      <div className="page-setup-actions">
        <Button
          type="button"
          size="sm"
          onClick={() => onChange(normalizeDocumentPageSetup(draft), margins)}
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
          }}
        >
          إعادة تعيين
        </Button>
      </div>
    </section>
  );
}
