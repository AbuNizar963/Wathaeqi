import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Grid3x3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Plus,
  Printer,
  Ruler,
  Strikethrough,
  Underline,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ParagraphFormatting } from "./documentEditorContent";
import { DOCUMENT_STYLE_PRESETS } from "./documentPageSetup";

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
  onInlineFormat?: (mark: "bold" | "italic" | "underline" | "strike") => void;
  activeMarks?: ReadonlySet<string>;
  className?: string;
};

const ALIGN_OPTIONS = [
  { value: "right" as const, label: "محاذاة لليمين", Icon: AlignRight },
  { value: "center" as const, label: "توسيط", Icon: AlignCenter },
  { value: "left" as const, label: "محاذاة لليسار", Icon: AlignLeft },
  { value: "justify" as const, label: "ضبط كامل", Icon: AlignJustify },
];

/**
 * Compact Word-style ribbon row. It only emits formatting intents; the
 * paginated editor remains the single owner of the stored document JSON,
 * so no new persistence format is introduced.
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
  activeMarks,
  className,
}: WordToolbarProps) {
  const align = paragraphFormatting?.textAlign;
  const blockType = paragraphFormatting?.blockType;
  const disabled = !editable;

  return (
    <div
      className={cn("word-toolbar document-studio-no-print", className)}
      dir="rtl"
      role="toolbar"
      aria-label="شريط تنسيق الوثيقة"
      data-testid="word-toolbar"
    >
      <div className="word-toolbar-group" role="group" aria-label="الأنماط">
        <label className="sr-only" htmlFor="word-style-select">
          نمط الفقرة
        </label>
        <select
          id="word-style-select"
          className="word-toolbar-select"
          disabled={disabled}
          value={
            DOCUMENT_STYLE_PRESETS.find(
              preset =>
                preset.textAlign === (align ?? "justify") &&
                preset.blockType === (blockType ?? "paragraph")
            )?.id ?? "normal"
          }
          onChange={event => {
            const preset = DOCUMENT_STYLE_PRESETS.find(
              item => item.id === event.target.value
            );
            if (preset) onParagraphFormat(preset);
          }}
        >
          {DOCUMENT_STYLE_PRESETS.map(preset => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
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

      <div className="word-toolbar-group" role="group" aria-label="القوائم">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="قائمة نقطية"
          title="فقرة قائمة (تُنسَّق كنقطة بداية قائمة)"
          onClick={() =>
            onParagraphFormat({ blockType: "paragraph", textAlign: "right" })
          }
        >
          <List aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="word-toolbar-button"
          disabled={disabled}
          aria-label="قائمة مرقمة"
          title="فقرة قائمة مرقمة (تُنسَّق كنقطة بداية قائمة مرقمة)"
          onClick={() =>
            onParagraphFormat({ blockType: "paragraph", textAlign: "right" })
          }
        >
          <ListOrdered aria-hidden="true" />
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
