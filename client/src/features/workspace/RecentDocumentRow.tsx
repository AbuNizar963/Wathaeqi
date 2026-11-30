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
      className="recent-document-row grid min-w-0 grid-cols-1 gap-3 bg-card p-3 transition-colors hover:bg-muted/30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_auto_auto] lg:gap-4"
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
        </span>
      </button>

      <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1 text-xs sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto] lg:col-span-1 lg:grid-cols-1 lg:gap-y-1.5">
        <div className="flex min-w-0 items-baseline gap-1">
          <dt className="shrink-0 text-muted-foreground">رقم الوثيقة</dt>
          <dd className="min-w-0 font-semibold text-foreground">
            <bdi dir="ltr" className="break-all tabular-nums">
              {document.serialCode || "غير مرقمة"}
            </bdi>
          </dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1 sm:justify-end lg:justify-start">
          <dt className="shrink-0 text-muted-foreground">التاريخ</dt>
          <dd>
            <time
              dir="ltr"
              className="font-medium tabular-nums text-muted-foreground"
            >
              {dateLabel}
            </time>
          </dd>
        </div>
      </dl>

      <Badge
        variant="outline"
        className={`w-fit shrink-0 ${statusClassName}`}
      >
        {statusLabel}
      </Badge>

      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="recent-document-print"
        className="min-h-10 shrink-0 gap-2 sm:col-start-2 sm:row-start-1 sm:justify-self-end lg:col-auto lg:row-auto"
        onClick={onPrint}
        aria-label={`طباعة الوثيقة ${document.title}`}
      >
        <Printer className="size-4" aria-hidden="true" />
        طباعة
      </Button>
    </article>
  );
}
