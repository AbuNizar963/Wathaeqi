import { useId } from "react";
import { ChevronDown, ChevronUp, History, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DocumentVersionSummary } from "../../../../shared/documentStudio";

export interface DocumentVersionHistoryProps {
  versions: DocumentVersionSummary[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLoading: boolean;
  errorMessage?: string;
  canRestore: boolean;
  hasUnsavedChanges: boolean;
  isRestoring: boolean;
  onRestore: (version: number) => void;
}

export default function DocumentVersionHistory({
  versions,
  expanded,
  onExpandedChange,
  isLoading,
  errorMessage,
  canRestore,
  hasUnsavedChanges,
  isRestoring,
  onRestore,
}: DocumentVersionHistoryProps) {
  const instanceId = useId();
  const panelId = `document-version-history-${instanceId}`;
  const headingId = `${panelId}-heading`;

  return (
    <section
      data-testid="document-version-history"
      className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card/70"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3 sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <History
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <h3 id={headingId} className="text-sm font-semibold leading-5">
              سجل إصدارات الوثيقة
            </h3>
            <Badge variant="secondary" className="shrink-0 text-[11px]">
              {isLoading
                ? "جارٍ التحميل"
                : errorMessage
                  ? "غير متاح"
                  : expanded
                    ? `${versions.length} نسخة`
                    : "مطوي"}
            </Badge>
          </div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            تُحفظ التعديلات الفعلية فقط؛ الإصدار الرسمي حالة مستقلة عن سجل
            النسخ.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11 shrink-0 gap-1.5 px-3 text-xs sm:min-h-9"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={
            expanded ? "إخفاء سجل إصدارات الوثيقة" : "عرض سجل إصدارات الوثيقة"
          }
          data-testid="document-version-history-toggle"
          onClick={() => onExpandedChange(!expanded)}
        >
          {expanded ? "إخفاء السجل" : "عرض السجل"}
          {expanded ? (
            <ChevronUp className="size-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-4" aria-hidden="true" />
          )}
        </Button>
      </div>

      {expanded ? (
        <div
          id={panelId}
          role="region"
          aria-labelledby={headingId}
          data-testid="document-version-history-panel"
          className="border-t border-border/70 px-2 py-2 sm:px-3"
        >
          {isLoading ? (
            <p
              className="px-2 py-3 text-sm text-muted-foreground"
              role="status"
            >
              جارٍ تحميل سجل الإصدارات...
            </p>
          ) : errorMessage ? (
            <p className="px-2 py-3 text-sm text-destructive" role="alert">
              تعذر تحميل سجل الإصدارات: {errorMessage}
            </p>
          ) : versions.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              لا توجد نسخ سابقة بعد. ستظهر نسخة عند حفظ أول تعديل فعلي.
            </p>
          ) : (
            <div
              data-testid="document-version-history-list"
              className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5"
            >
              {versions.map(version => (
                <article
                  key={version.version}
                  data-testid="document-version-row"
                  dir="rtl"
                  className="document-version-history-row grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-muted/40 px-2 py-2 sm:px-3"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium leading-5">
                      <span className="text-muted-foreground">النسخة</span>{" "}
                      <bdi dir="ltr" className="tabular-nums">
                        {version.version}
                      </bdi>
                      <span className="text-muted-foreground"> · </span>
                      {version.title}
                    </p>
                    <time
                      dateTime={version.savedAt}
                      className="mt-0.5 block text-xs leading-5 text-muted-foreground"
                    >
                      {new Date(version.savedAt).toLocaleString("ar")}
                    </time>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11 min-h-11 shrink-0 gap-1.5 px-2.5 text-xs sm:h-9 sm:min-h-9 sm:px-3"
                    aria-label={`استعادة النسخة ${version.version}: ${version.title}`}
                    disabled={!canRestore || isRestoring || hasUnsavedChanges}
                    onClick={() => onRestore(version.version)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    استعادة
                  </Button>
                </article>
              ))}
            </div>
          )}
          {hasUnsavedChanges ? (
            <p
              className="px-2 pt-2 text-xs text-amber-700 dark:text-amber-300"
              role="status"
            >
              احفظ التغييرات الحالية أو ألغها قبل استعادة نسخة سابقة.
            </p>
          ) : !canRestore && versions.length > 0 ? (
            <p className="px-2 pt-2 text-xs text-muted-foreground">
              استعادة النسخ متاحة للمسودات فقط.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
