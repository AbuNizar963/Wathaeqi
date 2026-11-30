import { FileText, Printer } from "lucide-react";
import type { OfficialDocument } from "../../../../shared/documentStudio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type RecentDocument = Pick<
  OfficialDocument,
  "title" | "subject" | "category" | "serialCode" | "status"
>;

export default function RecentDocumentRow({
  document,
  dateLabel,
  onOpen,
  onPrint,
}: {
  document: RecentDocument;
  dateLabel: string;
  onOpen: () => void;
  onPrint: () => void;
}) {
  const statusClassName =
    document.status === "issued"
      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : document.status === "archived"
        ? "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
        : "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  const statusLabel =
    document.status === "issued"
      ? "صادرة"
      : document.status === "archived"
        ? "مؤرشفة"
        : "مسودة";

  return (
    <article
      data-testid="recent-document-row"
      className="grid min-w-0 grid-cols-1 gap-3 bg-card p-3 transition-colors hover:bg-muted/30 sm:p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`معاينة الوثيقة ${document.title}`}
        className="flex min-w-0 items-start gap-3 text-right"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FileText className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span
            data-testid="recent-document-title"
            className="block text-sm font-semibold leading-6 [overflow-wrap:anywhere]"
          >
            {document.title}
          </span>
          <span className="mt-0.5 block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {document.subject || document.category}
          </span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-1 text-xs leading-5 text-muted-foreground">
            <span>رقم الوثيقة:</span>
            <bdi
              dir="ltr"
              className="tabular-nums font-semibold text-foreground"
            >
              {document.serialCode || "غير مرقمة"}
            </bdi>
          </span>
        </span>
      </button>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 lg:justify-end">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className={statusClassName}>
            {statusLabel}
          </Badge>
          <time
            dir="ltr"
            className="text-xs font-medium tabular-nums text-muted-foreground"
          >
            {dateLabel}
          </time>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 shrink-0 gap-2"
          onClick={onPrint}
          aria-label={`طباعة الوثيقة ${document.title}`}
        >
          <Printer className="size-4" aria-hidden="true" />
          طباعة
        </Button>
      </div>
    </article>
  );
}
