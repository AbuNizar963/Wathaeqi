import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Eraser,
  Grid3x3,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Printer,
  Redo2,
  Ruler,
  Strikethrough,
  Underline,
  Undo2,
  ImagePlus,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ParagraphFormatting } from "./documentEditorContent";
import {
  DOCUMENT_EDITOR_FONTS,
  DOCUMENT_FONT_SIZES_PT,
} from "./documentTypography";
import { DOCUMENT_STYLE_PRESETS } from "./documentPageSetup";

export type WordInlineAction =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "undo"
  | "redo"
  | "clearFormatting";

export type WordInsertAction = "insertTable" | "insertImage";

export type WordToolbarProps = {
  editable: boolean;
  /** Current paragraph formatting for the active paragraph, when known. */
  paragraphFormatting?: ParagraphFormatting | null;
  onParagraphFormat: (formatting: ParagraphFormatting) => void;
  onToggleGrid: () => void;
  showGrid: boolean;
  onToggleRuler: () => void;
  showRuler: boolean;
  onPrint: () => void;
  /** Inline marks applied through the editor selection (optional). */
  onInlineFormat?: (action: WordInlineAction) => void;
  /** Table/image insertion through the editor (optional). */
  onInsert?: (action: WordInsertAction) => void;
  activeMarks?: ReadonlySet<string>;
  /** Document-wide default font size (pt) for the size control baseline. */
  defaultFontSizePt?: number;
  /** Document-wide default font family for the font control baseline. */
  defaultFontFamily?: string;
  className?: string;
};

const ALIGN_OPTIONS = [
  { value: "right" as const, label: "محاذاة لليمين", Icon: AlignRight },
  { value: "center" as const, label: "توسيط", Icon: AlignCenter },
  { value: "left" as const, label: "محاذاة لليسار", Icon: AlignLeft },
  { value: "justify" as const, label: "ضبط كامل", Icon: AlignJustify },
];

const LINE_HEIGHT_OPTIONS = [
  { value: "normal" as const, label: "تباعد مفرد" },
  { value: "relaxed" as const, label: "تباعد 1.5" },
  { value: "loose" as const, label: "تباعد مزدوج" },
];

const QUICK_COLORS = [
  { value: "#000000", label: "أسود" },
  { value: "#1E3A5F", label: "كحلي" },
  { value: "#166534", label: "أخضر داكن" },
  { value: "#7F1D1D", label: "أحمر داكن" },
  { value: "#2B2B2B", label: "رمادي داكن" },
];

/**
 * Compact Word-style ribbon row. Every control emits a real formatting
 * intent: paragraph controls patch the active paragraph attrs in the stored
 * document JSON, inline controls toggle marks on the editor selection, and
 * view controls toggle the ruler/grid or open print. The paginated editor
 * remains the single owner of the stored document JSON, so no new
 * persistence format is introduced.
 */
export default function WordToolbar({
  editable,
  paragraphFormatting,
  onParagraphFormat,
  onToggleGrid,
  showGrid,
  onToggleRuler,
  showRuler,
  onPrint,
  onInlineFormat,
  onInsert,
  activeMarks,
  defaultFontSizePt,
  defaultFontFamily,
  className,
}: WordToolbarProps) {
  const align = paragraphFormatting?.textAlign;
  const blockType = paragraphFormatting?.blockType;
  const lineHeight = paragraphFormatting?.lineHeight;
  const listKind = paragraphFormatting?.listKind;
  const disabled = !editable;
  const currentFontSize = paragraphFormatting?.fontSizePt;
  const fontColor = paragraphFormatting?.fontColor;
  const currentFontFamily = paragraphFormatting?.fontFamily;

  const styleValue =
    DOCUMENT_STYLE_PRESETS.find(
      preset =>
        preset.textAlign === (align ?? "justify") &&
        preset.blockType === (blockType ?? "paragraph") &&
        preset.lineHeight === (lineHeight ?? "normal") &&
        !listKind &&
        !currentFontSize &&
        !currentFontFamily &&
        !fontColor
    )?.id ?? "custom";

  return (
    <div
      className={cn("word-toolbar document-studio-no-print", className)}
      dir="rtl"
      role="toolbar"
      aria-label="شريط تنسيق الوثيقة"
      data-testid="word-toolbar"
      onMouseDown={event => {
        // Keep the editor selection/caret alive while using ribbon SELECTS
        // (Word behaviour): pressing a select must not collapse the text
        // selection before the command runs. Buttons are excluded because
        // preventDefault on mousedown suppresses their click event, which
        // made every ribbon button appear unresponsive.
        if ((event.target as HTMLElement).closest("select"))
          event.preventDefault();
      }}
    >
      <div className="word-toolbar-group" role="group" aria-label="الأنماط">
        <label className="sr-only" htmlFor="word-style-select">
          نمط الفقرة
        </label>
        <select
          id="word-style-select"
          className="word-toolbar-select"
          disabled={disabled}
          value={styleValue}
          onChange={event => {
            const preset = DOCUMENT_STYLE_PRESETS.find(
              item => item.id === event.target.value
            );
            if (preset)
              onParagraphFormat({
                textAlign: preset.textAlign,
                blockType: preset.blockType,
                lineHeight: preset.lineHeight,
                listKind:
                  preset.id === "list" ? ("bullet" as const) : undefined,
              });
          }}
        >
          {DOCUMENT_STYLE_PRESETS.map(preset => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
          <option value="custom" disabled>
            مخصص
          </option>
        </select>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div
        className="word-toolbar-group"
        role="group"
        aria-label="التراجع والإعادة"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="تراجع"
          title="تراجع (Ctrl+Z)"
          onClick={() => onInlineFormat?.("undo")}
        >
          <Undo2 aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="إعادة"
          title="إعادة (Ctrl+Y)"
          onClick={() => onInlineFormat?.("redo")}
        >
          <Redo2 aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="مسح التنسيق"
          title="مسح التنسيق من التحديد"
          onClick={() => onInlineFormat?.("clearFormatting")}
        >
          <Eraser aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="المحاذاة">
        {ALIGN_OPTIONS.map(({ value, label, Icon }) => (
          <Button
            key={value}
            type="button"
            variant={align === value ? "default" : "ghost"}
            size="icon"
            className="word-toolbar-button"
            disabled={disabled}
            aria-label={label}
            aria-pressed={align === value}
            title={label}
            onClick={() => onParagraphFormat({ textAlign: value })}
          >
            <Icon aria-hidden="true" />
          </Button>
        ))}
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="تنسيق النص">
        <Button
          type="button"
          variant={activeMarks?.has("bold") ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="عريض"
          aria-pressed={activeMarks?.has("bold") ?? false}
          title="عريض (Ctrl+B)"
          onClick={() => onInlineFormat?.("bold")}
        >
          <Bold aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={activeMarks?.has("italic") ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="مائل"
          aria-pressed={activeMarks?.has("italic") ?? false}
          title="مائل (Ctrl+I)"
          onClick={() => onInlineFormat?.("italic")}
        >
          <Italic aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={activeMarks?.has("underline") ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="تسطير"
          aria-pressed={activeMarks?.has("underline") ?? false}
          title="تسطير (Ctrl+U)"
          onClick={() => onInlineFormat?.("underline")}
        >
          <Underline aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={activeMarks?.has("strike") ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInlineFormat}
          aria-label="يتوسطه خط"
          aria-pressed={activeMarks?.has("strike") ?? false}
          title="يتوسطه خط"
          onClick={() => onInlineFormat?.("strike")}
        >
          <Strikethrough aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="خط الفقرة">
        <label className="sr-only" htmlFor="word-font-family-select">
          خط الفقرة
        </label>
        <select
          id="word-font-family-select"
          className="word-toolbar-select word-toolbar-select--font"
          disabled={disabled}
          value={currentFontFamily ?? defaultFontFamily ?? "Cairo"}
          style={{
            fontFamily: currentFontFamily ?? defaultFontFamily ?? "Cairo",
          }}
          onChange={event => {
            const value = event.target.value;
            onParagraphFormat({
              fontFamily:
                defaultFontFamily !== undefined && value === defaultFontFamily
                  ? undefined
                  : value,
            });
          }}
        >
          {DOCUMENT_EDITOR_FONTS.map(font => (
            <option
              key={font.value}
              value={font.value}
              style={{ fontFamily: font.value }}
            >
              {font.label}
            </option>
          ))}
        </select>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="حجم الخط">
        <label className="sr-only" htmlFor="word-font-size-select">
          حجم الخط
        </label>
        <select
          id="word-font-size-select"
          className="word-toolbar-select word-toolbar-select--size"
          disabled={disabled}
          value={String(currentFontSize ?? defaultFontSizePt ?? "")}
          onChange={event => {
            const value = Number(event.target.value);
            if (!Number.isFinite(value) || value <= 0) return;
            onParagraphFormat({
              fontSizePt:
                defaultFontSizePt !== undefined && value === defaultFontSizePt
                  ? undefined
                  : value,
            });
          }}
        >
          <option value="" disabled>
            الحجم
          </option>
          {DOCUMENT_FONT_SIZES_PT.map(size => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="زيادة حجم الخط"
          title="زيادة حجم الخط"
          onClick={() => {
            const base = currentFontSize ?? defaultFontSizePt ?? 12;
            const next =
              DOCUMENT_FONT_SIZES_PT.find(size => size > base) ??
              DOCUMENT_FONT_SIZES_PT[DOCUMENT_FONT_SIZES_PT.length - 1];
            if (next) onParagraphFormat({ fontSizePt: next });
          }}
        >
          <Plus aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="إنقاص حجم الخط"
          title="إنقاص حجم الخط"
          onClick={() => {
            const base = currentFontSize ?? defaultFontSizePt ?? 12;
            const smaller = DOCUMENT_FONT_SIZES_PT.filter(size => size < base);
            const next = smaller[smaller.length - 1];
            if (next) onParagraphFormat({ fontSizePt: next });
          }}
        >
          <Minus aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="لون الخط">
        <label
          className="word-toolbar-color"
          title="لون الخط"
          aria-label="لون الخط"
        >
          <input
            type="color"
            className="word-toolbar-color-input"
            disabled={disabled}
            value={fontColor ?? "#000000"}
            aria-label="لون خط الفقرة"
            onChange={event =>
              onParagraphFormat({ fontColor: event.target.value })
            }
          />
          <span
            aria-hidden="true"
            className="word-toolbar-color-swatch"
            style={{ backgroundColor: fontColor ?? "transparent" }}
          />
        </label>
        {QUICK_COLORS.map(color => (
          <button
            key={color.value}
            type="button"
            className="word-toolbar-color-dot"
            disabled={disabled}
            aria-label={`لون ${color.label}`}
            aria-pressed={fontColor?.toUpperCase() === color.value}
            title={color.label}
            style={{ backgroundColor: color.value }}
            onClick={() => onParagraphFormat({ fontColor: color.value })}
          />
        ))}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !fontColor}
          aria-label="إزالة لون الخط"
          title="إزالة لون الخط (العودة للون الوثيقة)"
          onClick={() => onParagraphFormat({ fontColor: undefined })}
        >
          <Eraser aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="القوائم">
        <Button
          type="button"
          variant={listKind === "bullet" ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="قائمة نقطية"
          aria-pressed={listKind === "bullet"}
          title="قائمة نقطية"
          onClick={() =>
            onParagraphFormat({
              listKind: listKind === "bullet" ? undefined : "bullet",
            })
          }
        >
          <List aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={listKind === "ordered" ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="قائمة مرقمة"
          aria-pressed={listKind === "ordered"}
          title="قائمة مرقمة"
          onClick={() =>
            onParagraphFormat({
              listKind: listKind === "ordered" ? undefined : "ordered",
            })
          }
        >
          <ListOrdered aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div
        className="word-toolbar-group"
        role="group"
        aria-label="تباعد الأسطر والفقرات"
      >
        <label className="sr-only" htmlFor="word-line-height-select">
          تباعد الأسطر
        </label>
        <select
          id="word-line-height-select"
          className="word-toolbar-select word-toolbar-select--spacing"
          disabled={disabled}
          value={lineHeight ?? ""}
          onChange={event => {
            const value = event.target.value as "normal" | "relaxed" | "loose";
            if (value) onParagraphFormat({ lineHeight: value });
          }}
        >
          <option value="" disabled>
            تباعد الأسطر
          </option>
          {LINE_HEIGHT_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="زيادة المسافة البادئة"
          title="زيادة المسافة البادئة"
          onClick={() =>
            onParagraphFormat({
              indentLeftMm: Math.min(
                50,
                (paragraphFormatting?.indentLeftMm ?? 0) + 5
              ),
            })
          }
        >
          <IndentIncrease aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="إنقاص المسافة البادئة"
          title="إنقاص المسافة البادئة"
          onClick={() =>
            onParagraphFormat({
              indentLeftMm: Math.max(
                -50,
                (paragraphFormatting?.indentLeftMm ?? 0) - 5
              ),
            })
          }
        >
          <IndentDecrease aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="إزالة تنسيق الفقرة"
          title="إزالة تنسيق الفقرة (محاذاة وتباعد وقائمة)"
          onClick={() =>
            onParagraphFormat({
              textAlign: undefined,
              blockType: undefined,
              lineHeight: undefined,
              listKind: undefined,
              listStart: undefined,
              spaceBeforePt: undefined,
              spaceAfterPt: undefined,
              fontSizePt: undefined,
              fontFamily: undefined,
              fontColor: undefined,
            })
          }
        >
          <Pilcrow aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="إدراج">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInsert}
          aria-label="إدراج جدول"
          title="إدراج جدول 3×3"
          onClick={() => onInsert?.("insertTable")}
        >
          <Table2 aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled || !onInsert}
          aria-label="إدراج صورة"
          title="إدراج صورة من الجهاز"
          onClick={() => onInsert?.("insertImage")}
        >
          <ImagePlus aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-separator" aria-hidden="true" />

      <div className="word-toolbar-group" role="group" aria-label="العرض">
        <Button
          type="button"
          variant={showRuler ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          aria-label="إظهار أو إخفاء المسطرة"
          aria-pressed={showRuler}
          title="المسطرة"
          onClick={onToggleRuler}
        >
          <Ruler aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={showGrid ? "default" : "ghost"}
          size="icon"
          className="word-toolbar-button"
          aria-label="إظهار أو إخفاء الشبكة"
          aria-pressed={showGrid}
          title="الشبكة"
          onClick={onToggleGrid}
        >
          <Grid3x3 aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          aria-label="طباعة ومعاينة"
          title="طباعة ومعاينة"
          onClick={onPrint}
        >
          <Printer aria-hidden="true" />
        </Button>
      </div>

      <span className="word-toolbar-spacer" />
      <span className="word-toolbar-hint" aria-hidden="true">
        <Minus className="size-3" />
        <ChevronDown className="size-3" />
        <Plus className="size-3" />
      </span>
    </div>
  );
}
