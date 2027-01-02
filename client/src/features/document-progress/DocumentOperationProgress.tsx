import { Check } from "lucide-react";
import type { DocumentProgress } from "./documentProgress";

export function overallDocumentPercent(progress: DocumentProgress): number {
  if (progress.stagePercent !== undefined) return progress.stagePercent;
  if (progress.phase === "transfer")
    return 10 + Math.floor((progress.percent ?? 0) * 0.4);
  if (progress.phase === "render")
    return 50 + Math.floor((progress.percent ?? 0) * 0.4);
  return progress.phase === "preparation" ? 10 : 100;
}

const PNG_STAGE_LABELS = [
  { at: 5, label: "تجهيز الخطوط" },
  { at: 15, label: "تجهيز الصفحة" },
  { at: 25, label: "قياس الأبعاد" },
  { at: 35, label: "بناء الصورة" },
  { at: 70, label: "فكّ الصورة ورسمها" },
  { at: 85, label: "ترميز PNG" },
  { at: 100, label: "حفظ الملف" },
] as const;

export default function DocumentOperationProgress({
  progress,
  variant = "bar",
  onCancel,
  cancelLabel = "إلغاء العملية",
}: {
  progress: DocumentProgress | null;
  variant?: "bar" | "card";
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  if (!progress) return null;
  const percent = overallDocumentPercent(progress);
  const measurement =
    progress.percent === undefined
      ? null
      : `${progress.phase === "transfer" ? "البيانات المنقولة" : "الصفحات المجهزة"} فعلياً: ${progress.percent}%`;
  const caption =
    "نسبة مراحل التجهيز المكتملة فعلياً، لا تقدير للوقت ولا تأكيد للطباعة أو الحفظ";
  const showStages = progress.stagePercent !== undefined;
  const stages = showStages
    ? PNG_STAGE_LABELS.map(stage => ({
        ...stage,
        done: percent >= stage.at,
        current:
          percent >= stage.at &&
          percent < 100 &&
          stage.at ===
            Math.max(
              ...PNG_STAGE_LABELS.filter(s => percent >= s.at).map(s => s.at)
            ),
      }))
    : [];

  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          className="min-w-0 truncate text-muted-foreground"
        >
          {progress.message}
        </p>
        <span
          dir="ltr"
          className="shrink-0 font-semibold tabular-nums text-primary"
        >
          {percent}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={progress.message}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${progress.message} — ${percent}% — ${caption}${measurement ? ` — ${measurement}` : ""}`}
        className="h-2.5 overflow-hidden rounded-full bg-primary/10"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      {showStages ? (
        <ol className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-4">
          {stages.map(stage => (
            <li
              key={stage.label}
              className={
                stage.done
                  ? "flex items-center gap-1 font-medium text-foreground"
                  : "flex items-center gap-1 text-muted-foreground/70"
              }
              aria-current={stage.current ? "step" : undefined}
            >
              {stage.done ? (
                <Check
                  className="h-3 w-3 shrink-0 text-primary"
                  aria-hidden="true"
                />
              ) : null}
              {stage.label}
            </li>
          ))}
        </ol>
      ) : null}
      <p className="text-xs leading-5 text-muted-foreground">
        {caption}
        {measurement ? ` — ${measurement}` : ""}
      </p>
      {onCancel ? (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 items-center justify-center rounded-md border bg-background px-4 text-sm font-medium hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cancelLabel}
          </button>
        </div>
      ) : null}
    </>
  );

  if (variant === "card") {
    return (
      <div
        dir="rtl"
        className="space-y-2 rounded-lg border bg-muted/30 px-3 py-3 text-sm"
      >
        {body}
      </div>
    );
  }
  return (
    <div
      dir="rtl"
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-card/95 shadow-[0_-4px_24px_rgba(0,0,0,0.12)] backdrop-blur"
    >
      <div className="mx-auto w-full max-w-3xl space-y-2 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm">
        {body}
      </div>
    </div>
  );
}
