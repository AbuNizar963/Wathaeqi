import { useId, useState } from "react";
import { ChevronDown, ChevronUp, History, RefreshCw } from "lucide-react";
import { useIsMobile } from "@/hooks/useMobile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ownerTrpc as trpc } from "@/lib/ownerTrpc";

const ACTION_LABELS: Record<string, string> = {
  "document.created": "إنشاء الوثيقة",
  "document.updated": "تعديل الوثيقة",
  "document.print": "طباعة الوثيقة",
  "document.issue": "إصدار الوثيقة",
  "document.archive": "أرشفة الوثيقة",
  "document.deleted": "حذف الوثيقة",
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replaceAll(".", " · ");
}

function formatAuditDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "توقيت غير متاح";
  return new Intl.DateTimeFormat("ar", {
    dateStyle: "medium",
    timeStyle: "short",
    numberingSystem: "latn",
  }).format(date);
}

export default function DocumentAuditHistory({
  documentId,
}: {
  documentId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const isMobile = useIsMobile();
  const instanceId = useId();
  const panelId = `document-audit-history-${instanceId}`;
  const headingId = `${panelId}-heading`;
  const query = trpc.workspace.audit.list.useQuery(
    { limit: 100, entityType: "document", search: documentId },
    { staleTime: 15_000, refetchOnWindowFocus: false }
  );
  const events = (query.data?.events ?? []).filter(
    event => event.entityId === documentId
  );

  return (
    <section
      data-testid="document-audit-history"
      className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card/70"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <History
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <h3 id={headingId} className="text-sm font-semibold leading-5">
              سجل التدقيق والإجراءات
            </h3>
            <Badge variant="secondary" className="shrink-0 text-[11px]">
              {query.isLoading
                ? "جارٍ التحميل"
                : query.isError
                  ? "غير متاح"
                  : events.length}
            </Badge>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11 shrink-0 gap-1.5 px-3 text-xs sm:min-h-9"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={expanded ? "إخفاء سجل التدقيق" : "عرض سجل التدقيق"}
          onClick={() => setExpanded(value => !value)}
        >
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
          className="space-y-2 border-t border-border/70 px-3 py-2"
        >
          {query.isLoading ? (
            <p
              className="py-2 text-center text-sm text-muted-foreground"
              role="status"
            >
              جارٍ تحميل سجل التدقيق...
            </p>
          ) : query.isError ? (
            <Card className="flex flex-col items-start gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground" role="alert">
                تعذر تحميل سجل التدقيق. تحقق من الصلاحيات أو أعد المحاولة.
              </p>
              <Button
                type="button"
                variant="outline"
                size={isMobile ? "default" : "sm"}
                className="min-h-11 shrink-0 gap-2 sm:min-h-9"
                onClick={() => void query.refetch()}
                disabled={query.isFetching}
              >
                <RefreshCw
                  className={`size-4 ${query.isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                إعادة المحاولة
              </Button>
            </Card>
          ) : events.length === 0 ? (
            <Empty className="py-3">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <History />
                </EmptyMedia>
                <EmptyTitle className="text-base">
                  لا توجد حركات مسجلة بعد
                </EmptyTitle>
                <EmptyDescription>
                  لا توجد حركات مسجلة لهذه الوثيقة بعد.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto overscroll-contain">
              {events.map(event => (
                <article
                  key={event.id}
                  className="rounded-lg bg-muted/40 px-3 py-1.5"
                  dir="rtl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className="text-sm font-medium">
                      {actionLabel(event.action)}
                    </p>
                    <time
                      dateTime={event.createdAt}
                      className="text-xs text-muted-foreground"
                    >
                      {formatAuditDate(event.createdAt)}
                    </time>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {event.actorName}
                    {event.actorRank ? ` · ${event.actorRank}` : ""}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
