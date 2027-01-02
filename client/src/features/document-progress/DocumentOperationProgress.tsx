import { Check, LoaderCircle, X } from "lucide-react";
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
  const complete = percent >= 100;

  const body = (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
          aria-hidden="true"
        >
          {complete ? (
            <Check className="h-5 w-5" strokeWidth={2.6} />
          ) : (
            <LoaderCircle
              className="h-5 w-5 animate-spin motion-reduce:animate-none"
              strokeWidth={2.2}
            />
          )}
        </span>
        <p
          role="status"
          aria-live="polite"
          className="min-w-0 flex-1 truncate text-sm font-semibold leading-6 text-foreground"
        >
          {progress.message}
        </p>
        <span
          dir="ltr"
          className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-sm font-bold tabular-nums text-primary"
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
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-gradient-to-l from-primary to-brand-gold transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      {showStages ? (
        <ol className="flex flex-wrap gap-1.5">
          {stages.map(stage => (
            <li
              key={stage.label}
              className={
                stage.done
                  ? "inline-flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-[11px] font-semibold leading-4 text-primary-foreground"
                  : "inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-[11px] leading-4 text-muted-foreground"
              }
              aria-current={stage.current ? "step" : undefined}
            >
              {stage.done ? (
                <Check
                  className="h-3 w-3 shrink-0"
                  strokeWidth={3}
                  aria-hidden="true"
                />
              ) : null}
              {stage.label}
            </li>
          ))}
        </ol>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-[11px] leading-4 text-muted-foreground">
          {caption}
          {measurement ? ` — ${measurement}` : ""}
        </p>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            {cancelLabel}
          </button>
        ) : null}
      </div>
    </div>
  );

  if (variant === "card") {
    return (
      <div
        dir="rtl"
        className="rounded-2xl border border-border bg-card px-4 py-3.5 text-sm shadow-sm"
      >
        {body}
      </div>
    );
  }
  return (
    <div
      dir="rtl"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4"
    >
      <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-2xl border border-border bg-card px-4 py-3.5 text-sm shadow-[0_-6px_32px_var(--shadow-color)]">
        {body}
      </div>
    </div>
  );
}
