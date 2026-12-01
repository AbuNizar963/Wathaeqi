import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Bookmark,
  FileImage,
  FileText,
  FileType2,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Plus,
  Search,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ownerTrpc as trpc } from "@/lib/ownerTrpc";
import { useAuth } from "@/features/auth-session/useAuth";
import UploadDialog from "../document-library/UploadDialog";
import DocumentReferenceDetail from "../document-library/DocumentReferenceDetail";
import {
  DOCUMENT_CATEGORIES,
  fileKind,
  formatBytes,
  formatDate,
} from "../document-library/types";
import {
  filterAndSortDocuments,
  type DocumentSortOrder,
  type DocumentStatusFilter,
} from "../document-library/libraryFilters";
import {
  parseSavedDocumentViews,
  savedDocumentViewsKey,
  type SavedDocumentView,
} from "../document-library/savedViews";
import type { OfficialDocument } from "../../../../shared/documentStudio";

function statusLabel(status: OfficialDocument["status"]): string {
  if (status === "issued") return "صادرة";
  if (status === "archived") return "مؤرشفة";
  return "مسودة";
}

function FileGlyph({
  fileName,
  mimeType,
}: {
  fileName: string;
  mimeType: string;
}) {
  const kind = fileKind(fileName, mimeType);
  if (kind === "pdf") return <FileType2 className="size-5" />;
  if (kind === "image") return <FileImage className="size-5" />;
  return <FileText className="size-5" />;
}

type Props = { onCreateDocument: () => void };

export default function DocumentStudioFilesPanel({ onCreateDocument }: Props) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const documentsQuery = trpc.documentStudio.listDocuments.useQuery();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState<DocumentStatusFilter>("all");
  const [sortOrder, setSortOrder] = useState<DocumentSortOrder>("updated-desc");
  const [savedViews, setSavedViews] = useState<SavedDocumentView[]>([]);
  const [savedViewsUserId, setSavedViewsUserId] = useState<string | null>(null);
  const [savedViewName, setSavedViewName] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setSavedViews([]);
      setSavedViewsUserId(null);
      return;
    }
    const userId = String(user.id);
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(savedDocumentViewsKey(userId));
    } catch {
      // Saved views are optional when browser storage is unavailable.
    }
    setSavedViews(parseSavedDocumentViews(stored));
    setSavedViewsUserId(userId);
  }, [user?.id]);

  useEffect(() => {
    const userId = user ? String(user.id) : null;
    if (!userId || savedViewsUserId !== userId) return;
    try {
      localStorage.setItem(
        savedDocumentViewsKey(userId),
        JSON.stringify(savedViews)
      );
    } catch {
      // Do not block the document workspace.
    }
  }, [savedViews, savedViewsUserId, user?.id]);

  const documents = useMemo(
    () => (documentsQuery.data ?? []).filter(document => document.file),
    [documentsQuery.data]
  );
  const filtered = useMemo(
    () =>
      filterAndSortDocuments(documents, {
        search,
        category,
        status: statusFilter,
        sort: sortOrder,
      }),
    [documents, search, category, statusFilter, sortOrder]
  );
  const stats = useMemo(
    () => ({
      total: documents.length,
      pages: documents.reduce(
        (total, document) => total + (document.file?.pageCount ?? 0),
        0
      ),
      bytes: documents.reduce(
        (total, document) => total + (document.file?.sizeBytes ?? 0),
        0
      ),
    }),
    [documents]
  );

  const saveCurrentView = () => {
    const name = savedViewName.trim();
    if (!name) return;
    setSavedViews(current =>
      [
        {
          id: crypto.randomUUID(),
          name: name.slice(0, 40),
          search,
          category,
          status: statusFilter,
          sort: sortOrder,
        },
        ...current.filter(view => view.name !== name),
      ].slice(0, 30)
    );
    setSavedViewName("");
    toast.success("تم حفظ عرض البحث على هذا الجهاز");
  };

  return (
    <section
      className="space-y-4"
      aria-labelledby="document-studio-files-title"
      data-testid="document-studio-files-panel"
    >
      <div className="relative isolate overflow-hidden rounded-[1.75rem] border border-[#c49a5b]/30 bg-[#10262d] px-5 py-6 text-white shadow-lg sm:px-7 sm:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-24 -z-10 size-64 rounded-full bg-[#c49a5b]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 right-1/3 -z-10 size-64 rounded-full bg-[#0f766e]/30 blur-3xl"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#e2bd86]">
              الأرشيف الرقمي · داخل Document Studio
            </p>
            <h2
              id="document-studio-files-title"
              className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              الملفات المرفقة
            </h2>
            <p className="mt-2 text-sm leading-6 text-white/75">
              ارفع ملفات Word وPDF والصور، وابحث فيها وراجعها واطبع نسخها
              الأصلية من نفس مساحة العمل.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => setUploadOpen(true)}
              className="min-h-11 gap-2 rounded-xl bg-[#c49a5b] px-5 font-bold text-[#10262d] hover:bg-[#d2aa70]"
            >
              <UploadCloud className="size-4" /> رفع ملف
            </Button>
            <Button
              onClick={onCreateDocument}
              variant="outline"
              className="min-h-11 gap-2 rounded-xl border-white/30 bg-white/10 text-white hover:bg-white/20"
            >
              <Plus className="size-4" /> وثيقة جديدة
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 rounded-2xl p-4">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FolderOpen className="size-5" />
          </span>
          <div>
            <p className="text-[11px] text-muted-foreground">
              الملفات المرفوعة
            </p>
            <p className="text-xl font-bold">
              {stats.total.toLocaleString("ar")}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 rounded-2xl p-4">
          <span className="flex size-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700">
            <Layers className="size-5" />
          </span>
          <div>
            <p className="text-[11px] text-muted-foreground">إجمالي الصفحات</p>
            <p className="text-xl font-bold">
              {stats.pages.toLocaleString("ar")}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 rounded-2xl p-4">
          <span className="flex size-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700">
            <HardDrive className="size-5" />
          </span>
          <div>
            <p className="text-[11px] text-muted-foreground">حجم الملفات</p>
            <p className="text-xl font-bold">{formatBytes(stats.bytes)}</p>
          </div>
        </Card>
      </div>

      <Card className="flex flex-wrap items-center gap-2 rounded-2xl p-3 sm:gap-3 sm:p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="ابحث بالعنوان أو الموضوع أو اسم الملف…"
            className="pr-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory("")}
            className={`rounded-full px-3 py-1.5 text-xs ${!category ? "bg-primary text-primary-foreground" : "border bg-card text-muted-foreground"}`}
          >
            الكل
          </button>
          {DOCUMENT_CATEGORIES.map(item => (
            <button
              key={item.value}
              type="button"
              onClick={() =>
                setCategory(current =>
                  current === item.value ? "" : item.value
                )
              }
              className={`rounded-full px-3 py-1.5 text-xs ${category === item.value ? "bg-primary text-primary-foreground" : "border bg-card text-muted-foreground"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>الحالة</span>
          <select
            value={statusFilter}
            onChange={event =>
              setStatusFilter(event.target.value as DocumentStatusFilter)
            }
            className="h-9 rounded-md border bg-background px-2 text-foreground"
          >
            <option value="all">الكل</option>
            <option value="draft">مسودة</option>
            <option value="issued">صادرة</option>
            <option value="archived">مؤرشفة</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>الترتيب</span>
          <select
            value={sortOrder}
            onChange={event =>
              setSortOrder(event.target.value as DocumentSortOrder)
            }
            className="h-9 rounded-md border bg-background px-2 text-foreground"
          >
            <option value="updated-desc">الأحدث</option>
            <option value="updated-asc">الأقدم</option>
            <option value="title-asc">العنوان</option>
          </select>
        </label>
        <div className="flex w-full flex-wrap items-center gap-2 border-t pt-2">
          <Input
            value={savedViewName}
            onChange={event => setSavedViewName(event.target.value)}
            maxLength={40}
            placeholder="اسم العرض المحفوظ"
            aria-label="اسم عرض البحث الجديد"
            className="h-9 min-w-36 flex-1 sm:max-w-56"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={saveCurrentView}
            disabled={!savedViewName.trim()}
          >
            <Bookmark className="ms-1 size-4" /> حفظ البحث
          </Button>
          {savedViews.map(view => (
            <div
              key={view.id}
              className="flex shrink-0 items-center rounded-full border bg-background"
            >
              <button
                type="button"
                className="px-3 py-1.5 text-xs hover:text-primary"
                onClick={() => {
                  setSearch(view.search);
                  setCategory(view.category);
                  setStatusFilter(view.status);
                  setSortOrder(view.sort);
                }}
              >
                {view.name}
              </button>
              <button
                type="button"
                className="px-2 text-muted-foreground hover:text-destructive"
                aria-label={`حذف العرض ${view.name}`}
                onClick={() =>
                  setSavedViews(current =>
                    current.filter(item => item.id !== view.id)
                  )
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </Card>

      {documentsQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> جارٍ تحميل الملفات…
        </div>
      ) : documentsQuery.isError ? (
        <Card className="px-6 py-14 text-center">
          <p className="text-sm font-semibold">تعذر تحميل الملفات</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => void documentsQuery.refetch()}
          >
            إعادة المحاولة
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UploadCloud className="size-6" />
          </span>
          <h2 className="mt-4 text-base font-semibold">
            {documents.length === 0 ? "مكتبة الملفات فارغة" : "لا نتائج مطابقة"}
          </h2>
          <p className="mt-1 max-w-sm text-xs leading-6 text-muted-foreground">
            {documents.length === 0
              ? "ابدأ برفع أول ملف Word أو PDF أو صورة."
              : "جرّب كلمة بحث أخرى أو أزل عوامل التصفية."}
          </p>
          <Button
            className="mt-4 gap-2"
            onClick={() =>
              documents.length === 0
                ? setUploadOpen(true)
                : (setSearch(""),
                  setCategory(""),
                  setStatusFilter("all"),
                  setSortOrder("updated-desc"))
            }
          >
            {documents.length === 0 ? (
              <>
                <Plus className="size-4" /> رفع ملف
              </>
            ) : (
              "مسح عوامل التصفية"
            )}
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:gap-4">
          {filtered.map(document => {
            const file = document.file;
            if (!file) return null;
            return (
              <Card
                key={document.id}
                className="group flex cursor-pointer flex-col gap-3 rounded-2xl p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                role="button"
                tabIndex={0}
                aria-label={`فتح الوثيقة ${document.title}`}
                onClick={() => setSelectedId(document.id)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedId(document.id);
                  }
                }}
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/[0.08] text-primary">
                    <FileGlyph
                      fileName={file.fileName}
                      mimeType={file.mimeType}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {document.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {file.fileName}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className="shrink-0 rounded-full px-2.5 py-1 text-[10px]"
                  >
                    {statusLabel(document.status)}
                  </Badge>
                </div>
                {document.subject ? (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {document.subject}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                  <span>
                    {DOCUMENT_CATEGORIES.find(
                      item => item.value === document.category
                    )?.label ?? "عام"}
                  </span>
                  <span>·</span>
                  <span>{file.pageCount.toLocaleString("ar")} صفحة</span>
                  <span>·</span>
                  <span>{formatBytes(file.sizeBytes)}</span>
                  <span className="ms-auto">
                    {formatDate(document.documentDate)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
        <Archive className="size-3.5" /> الملفات محفوظة في مساحة تخزين خاصة
        بحسابك، ولا يمكن الوصول إليها إلا من خلال جلسة مسجّلة.
      </div>
      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={documentId => {
          setSelectedId(documentId);
          void utils.documentStudio.listDocuments.invalidate();
          toast.success("تم استيراد الملف وإضافته إلى مساحة العمل");
        }}
      />
      {selectedId
        ? (() => {
            const selectedDocument = documents.find(
              document => document.id === selectedId
            );
            return selectedDocument ? (
              <DocumentReferenceDetail
                document={selectedDocument}
                onClose={() => setSelectedId(null)}
                onChanged={() =>
                  void utils.documentStudio.listDocuments.invalidate()
                }
              />
            ) : null;
          })()
        : null}
    </section>
  );
}
