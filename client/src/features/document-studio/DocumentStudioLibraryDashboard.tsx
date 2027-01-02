import { useMemo, useState } from "react";
import {
  Archive,
  ArrowUpDown,
  File,
  FileSearch,
  FileText,
  HardDrive,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import type { OfficialDocument } from "../../../../shared/documentStudio";

type StatusFilter = "all" | "draft" | "issued" | "archived";
type SortOrder = "updated-desc" | "updated-asc" | "title-asc";

type DocumentLibraryItem = Omit<OfficialDocument, "file"> & {
  file: Omit<NonNullable<OfficialDocument["file"]>, "storageKey"> | null;
};

type Props = {
  documents: DocumentLibraryItem[];
  search: string;
  onSearchChange: (value: string) => void;
  status: StatusFilter;
  onStatusChange: (value: StatusFilter) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCreate: () => void;
  onUpload: () => void;
  onOpenDocument: (document: DocumentLibraryItem) => void;
  onEditDocument: (document: DocumentLibraryItem) => void;
};

const CATEGORIES: Record<string, string> = {
  general: "عام",
  administrative: "إداري",
  personnel: "شؤون الموظفين",
  correspondence: "مراسلات",
};

const FILTERS: {
  id: StatusFilter;
  label: string;
  Icon: typeof FileText;
}[] = [
  { id: "all", label: "الكل", Icon: FileText },
  { id: "draft", label: "مسودات", Icon: Pencil },
  { id: "issued", label: "صادرة", Icon: Send },
  { id: "archived", label: "مؤرشفة", Icon: Archive },
];

function normalizeSearch(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "ا")
    .replace(/\u0649/g, "ي")
    .replace(/\u0629/g, "ه")
    .trim();
}

function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return "غير متاح";
  }

  const units = ["بايت", "كيلوبايت", "ميجابايت", "جيجابايت"];
  const index = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value.toLocaleString("ar", {
    maximumFractionDigits: value >= 10 ? 0 : 1,
  })} ${units[index]}`;
}

function formatDocumentDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "التاريخ غير متاح";

  return new Intl.DateTimeFormat("ar", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

type DocumentFileVisualKind =
  | "word"
  | "pdf"
  | "spreadsheet"
  | "presentation"
  | "text"
  | "code"
  | "archive"
  | "image"
  | "audio"
  | "video"
  | "generic";

function DocumentTypeSvg({
  kind,
  format,
}: {
  kind: DocumentFileVisualKind;
  format: string;
}) {
  const palette: Record<
    DocumentFileVisualKind,
    { fill: string; stroke: string; mark: string }
  > = {
    word: { fill: "#2563EB", stroke: "#60A5FA", mark: "W" },
    pdf: { fill: "#DC2626", stroke: "#F87171", mark: "PDF" },
    spreadsheet: { fill: "#059669", stroke: "#34D399", mark: "X" },
    presentation: { fill: "#EA580C", stroke: "#FB923C", mark: "P" },
    text: { fill: "#0D9488", stroke: "#5EEAD4", mark: "TXT" },
    code: { fill: "#7C3AED", stroke: "#A78BFA", mark: "</>" },
    archive: { fill: "#D97706", stroke: "#FBBF24", mark: "ZIP" },
    image: { fill: "#C026D3", stroke: "#E879F9", mark: "IMG" },
    audio: { fill: "#DB2777", stroke: "#F9A8D4", mark: "♫" },
    video: { fill: "#4F46E5", stroke: "#A5B4FC", mark: "▶" },
    generic: { fill: "#64748B", stroke: "#CBD5E1", mark: "FILE" },
  };
  const colors = palette[kind];

  return (
    <svg
      viewBox="0 0 48 56"
      className="size-8 drop-shadow-sm"
      role="img"
      aria-label={`أيقونة ملف ${format}`}
      focusable="false"
    >
      <path
        d="M9 2.75h19l11 11V49a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V6.75a4 4 0 0 1 4-4Z"
        fill={colors.fill}
        fillOpacity=".16"
        stroke={colors.stroke}
        strokeWidth="1.5"
      />
      <path
        d="M28 3v8a3 3 0 0 0 3 3h8"
        fill={colors.fill}
        fillOpacity=".28"
        stroke={colors.stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {kind === "spreadsheet" ? (
        <g
          transform="translate(12 21)"
          fill="none"
          stroke={colors.stroke}
          strokeWidth="1.5"
        >
          <rect width="24" height="17" rx="2" />
          <path d="M8 0v17M16 0v17M0 8.5h24" />
        </g>
      ) : kind === "presentation" ? (
        <g
          transform="translate(12 21)"
          fill="none"
          stroke={colors.stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 17V3h22v14M13 17v6M7 23h12" />
          <path d="m6 13 5-5 4 3 5-6" />
        </g>
      ) : kind === "image" ? (
        <g
          transform="translate(12 22)"
          fill="none"
          stroke={colors.stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          <rect width="24" height="17" rx="2" />
          <circle cx="17" cy="5" r="2" />
          <path d="m2 15 7-7 5 5 3-3 5 5" />
        </g>
      ) : kind === "audio" ? (
        <g stroke={colors.stroke} strokeWidth="2" strokeLinecap="round">
          <path d="M14 28v-4m5 9V19m5 18V15m5 22V20m5 8v-4" />
        </g>
      ) : kind === "video" ? (
        <path d="m19 21 13 8-13 8V21Z" fill={colors.stroke} />
      ) : kind === "archive" ? (
        <g
          transform="translate(13 23)"
          fill="none"
          stroke={colors.stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          <path d="M1 4h22v16H1zM-1 1h26v4H-1zM9 10h6" />
        </g>
      ) : (
        <text
          x="24"
          y="34"
          textAnchor="middle"
          fill={colors.stroke}
          fontSize={
            kind === "code"
              ? "10"
              : kind === "pdf" || kind === "text"
                ? "9"
                : "17"
          }
          fontWeight="800"
          fontFamily="Arial, sans-serif"
        >
          {colors.mark}
        </text>
      )}
      <rect x="7" y="43" width="34" height="10" rx="3" fill={colors.fill} />
      <text
        x="24"
        y="50.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="6.5"
        fontWeight="800"
        fontFamily="Arial, sans-serif"
        letterSpacing=".2"
      >
        {format.slice(0, 7).toUpperCase()}
      </text>
    </svg>
  );
}

function getFilePresentation(document: DocumentLibraryItem) {
  const fileName = document.file?.fileName ?? "";
  const extension = fileName.includes(".")
    ? (fileName.split(".").pop()?.trim().toLowerCase() ?? "")
    : "";
  const mimeType = document.file?.mimeType?.trim().toLowerCase() ?? "";

  const presentation = (
    label: string,
    format: string,
    kind: DocumentFileVisualKind,
    tone: string
  ) => ({ label, format, kind, tone });

  if (extension === "pdf" || mimeType === "application/pdf") {
    return presentation(
      "ملف PDF",
      "PDF",
      "pdf",
      "text-rose-300 bg-rose-400/10 ring-rose-300/15"
    );
  }

  if (
    ["doc", "docx", "dot", "dotx", "odt", "rtf"].includes(extension) ||
    mimeType.includes("wordprocessingml") ||
    mimeType === "application/msword" ||
    mimeType === "application/rtf" ||
    mimeType === "text/rtf" ||
    mimeType === "application/vnd.oasis.opendocument.text"
  ) {
    const format = extension ? extension.toUpperCase() : "DOCX";
    return presentation(
      extension === "odt"
        ? "مستند OpenDocument"
        : extension === "rtf"
          ? "مستند نص منسق"
          : "ملف Word",
      format,
      "word",
      "text-sky-300 bg-sky-400/10 ring-sky-300/15"
    );
  }

  if (
    ["xls", "xlsx", "xlsm", "ods", "csv", "tsv"].includes(extension) ||
    mimeType.includes("spreadsheet") ||
    mimeType === "text/csv" ||
    mimeType === "text/tab-separated-values"
  ) {
    return presentation(
      "جدول بيانات",
      extension ? extension.toUpperCase() : "XLSX",
      "spreadsheet",
      "text-emerald-300 bg-emerald-400/10 ring-emerald-300/15"
    );
  }

  if (
    ["ppt", "pptx", "odp", "pps", "ppsx"].includes(extension) ||
    mimeType.includes("presentation")
  ) {
    return presentation(
      "عرض تقديمي",
      extension ? extension.toUpperCase() : "PPTX",
      "presentation",
      "text-orange-300 bg-orange-400/10 ring-orange-300/15"
    );
  }

  if (
    ["txt", "md", "log"].includes(extension) ||
    mimeType === "text/plain" ||
    mimeType === "text/markdown"
  ) {
    return presentation(
      "مستند نصي",
      extension ? extension.toUpperCase() : "TXT",
      "text",
      "text-teal-700 dark:text-teal-200 bg-teal-500/10 ring-teal-600/20 dark:ring-teal-300/15"
    );
  }

  if (
    ["html", "htm", "xml", "json", "js", "ts", "tsx", "css", "py"].includes(
      extension
    ) ||
    mimeType.includes("json") ||
    mimeType.includes("javascript") ||
    mimeType.includes("xml")
  ) {
    return presentation(
      "ملف برمجي",
      extension ? extension.toUpperCase() : "CODE",
      "code",
      "text-violet-300 bg-violet-400/10 ring-violet-300/15"
    );
  }

  if (
    ["zip", "rar", "7z", "tar", "gz"].includes(extension) ||
    mimeType.includes("zip") ||
    mimeType.includes("compressed") ||
    mimeType.includes("x-7z")
  ) {
    return presentation(
      "ملف مضغوط",
      extension ? extension.toUpperCase() : "ZIP",
      "archive",
      "text-amber-300 bg-amber-400/10 ring-amber-300/15"
    );
  }

  if (
    mimeType.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(extension)
  ) {
    return presentation(
      "ملف صورة",
      extension ? extension.toUpperCase() : "صورة",
      "image",
      "text-fuchsia-300 bg-fuchsia-400/10 ring-fuchsia-300/15"
    );
  }

  if (
    mimeType.startsWith("audio/") ||
    ["mp3", "wav", "ogg", "m4a", "aac"].includes(extension)
  ) {
    return presentation(
      "ملف صوتي",
      extension ? extension.toUpperCase() : "AUDIO",
      "audio",
      "text-pink-300 bg-pink-400/10 ring-pink-300/15"
    );
  }

  if (
    mimeType.startsWith("video/") ||
    ["mp4", "mov", "avi", "mkv", "webm"].includes(extension)
  ) {
    return presentation(
      "ملف فيديو",
      extension ? extension.toUpperCase() : "VIDEO",
      "video",
      "text-indigo-300 bg-indigo-400/10 ring-indigo-300/15"
    );
  }

  if (!document.file) {
    return presentation(
      "مستند نصي",
      "نصي",
      "text",
      "text-teal-700 dark:text-teal-200 bg-teal-500/10 ring-teal-600/20 dark:ring-teal-300/15"
    );
  }

  return presentation(
    "ملف",
    extension ? extension.slice(0, 6).toUpperCase() : "FILE",
    "generic",
    "text-slate-600 dark:text-slate-300 bg-slate-500/10 ring-slate-500/20 dark:ring-slate-300/15"
  );
}
function statusPresentation(status: OfficialDocument["status"]) {
  if (status === "issued") {
    return {
      label: "صادرة",
      dot: "bg-sky-400",
      text: "text-sky-700 dark:text-sky-200",
    };
  }

  if (status === "archived") {
    return {
      label: "مؤرشفة",
      dot: "bg-slate-400",
      text: "text-slate-600 dark:text-slate-300",
    };
  }

  return {
    label: "مسودة",
    dot: "bg-emerald-400",
    text: "text-emerald-700 dark:text-emerald-200",
  };
}

export default function DocumentStudioLibraryDashboard({
  documents,
  search,
  onSearchChange,
  status,
  onStatusChange,
  isLoading,
  isError,
  onRetry,
  onCreate,
  onUpload,
  onOpenDocument,
  onEditDocument,
}: Props) {
  const [sortOrder, setSortOrder] = useState<SortOrder>("updated-desc");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filteredDocuments = useMemo(() => {
    const needle = normalizeSearch(search);

    return documents.filter(document => {
      if (status !== "all" && document.status !== status) return false;
      if (!needle) return true;

      const searchable = [
        document.title,
        document.subject ?? "",
        document.serialCode ?? "",
        CATEGORIES[document.category] ?? document.category,
      ];

      return searchable.some(value => normalizeSearch(value).includes(needle));
    });
  }, [documents, search, status]);

  const sortedDocuments = useMemo(() => {
    const copy = [...filteredDocuments];

    if (sortOrder === "title-asc") {
      return copy.sort((a, b) => a.title.localeCompare(b.title, "ar"));
    }

    return copy.sort((a, b) => {
      const left = Date.parse(a.updatedAt);
      const right = Date.parse(b.updatedAt);
      const delta =
        (Number.isFinite(left) ? left : 0) -
        (Number.isFinite(right) ? right : 0);

      return sortOrder === "updated-asc" ? delta : -delta;
    });
  }, [filteredDocuments, sortOrder]);

  const counts = {
    all: documents.length,
    draft: documents.filter(item => item.status === "draft").length,
    issued: documents.filter(item => item.status === "issued").length,
    archived: documents.filter(item => item.status === "archived").length,
  };

  const totalBytes = documents.reduce(
    (sum, item) => sum + (item.file?.sizeBytes ?? 0),
    0
  );

  return (
    <section className="document-library-dashboard space-y-4" dir="rtl">
      <Card className="document-library-hero relative isolate overflow-hidden rounded-[1.6rem] border border-white/[0.07] p-4 text-white shadow-xl sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-12 -top-20 -z-10 size-56 rounded-full bg-teal-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-1/3 -z-10 size-56 rounded-full bg-sky-500/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-teal-200">
                سجل الوثائق · إدارة الملفات
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                الوثائق
              </h1>
              <p className="mt-2 max-w-xl text-xs leading-6 text-slate-300 sm:text-sm">
                جميع وثائقك وملفاتك في سجل واحد. أنشئ وثيقة جديدة أو أضف ملفاتك
                وواصل إدارتها بسهولة.
              </p>
            </div>
            <span className="hidden size-12 shrink-0 items-center justify-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200 sm:flex">
              <FileText className="size-6" aria-hidden="true" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={onCreate}
              className="min-h-12 gap-2 rounded-xl bg-gradient-to-l from-[#0EA5E9] to-[#00D9B5] font-bold text-[#06212a] shadow-lg shadow-teal-500/15 hover:brightness-105"
            >
              <Plus className="size-4" />
              إنشاء وثيقة
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onUpload}
              className="min-h-12 gap-2 rounded-xl border-white/15 bg-white/[0.07] text-white hover:bg-white/[0.12]"
            >
              <Upload className="size-4" />
              رفع وثيقة
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/10 px-2.5 py-1.5">
              <HardDrive className="size-3.5 text-teal-200" />
              المساحة المستخدمة: {formatBytes(totalBytes)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/10 px-2.5 py-1.5">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              تتحدث القائمة تلقائياً بعد الحفظ والرفع
            </span>
          </div>
        </div>
      </Card>

      <div
        role="group"
        aria-label="تصفية الوثائق حسب الحالة"
        className="grid grid-cols-4 gap-2 sm:gap-3"
      >
        {FILTERS.map(item => {
          const active = status === item.id;
          const Icon = item.Icon;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onStatusChange(item.id)}
              className={`document-library-filter-tile flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-3 text-center transition-colors sm:py-4 ${active ? "is-active" : ""}`}
            >
              <Icon className="size-4 sm:size-5" aria-hidden="true" />
              <span className="text-[10px] font-semibold sm:text-xs">
                {item.label}
              </span>
              <span className="text-xs font-bold tabular-nums sm:text-sm">
                {counts[item.id].toLocaleString("ar")}
              </span>
            </button>
          );
        })}
      </div>

      <Card className="document-library-tools rounded-2xl border p-3 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">سجل الوثائق</h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setFiltersOpen(value => !value)}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal className="size-3.5" />
            تصفية
          </Button>
        </div>

        <div className="flex min-w-0 gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={event => onSearchChange(event.target.value)}
              placeholder="ابحث باسم الوثيقة أو الرقم أو التصنيف..."
              className="h-11 pr-9 text-xs focus-visible:ring-ring"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 gap-1.5 px-3 text-xs"
            onClick={() =>
              setSortOrder(value =>
                value === "updated-desc"
                  ? "updated-asc"
                  : value === "updated-asc"
                    ? "title-asc"
                    : "updated-desc"
              )
            }
            aria-label="تغيير ترتيب الوثائق"
          >
            <ArrowUpDown className="size-4" />
            <span className="hidden sm:inline">
              {sortOrder === "title-asc"
                ? "العنوان"
                : sortOrder === "updated-asc"
                  ? "الأقدم"
                  : "الأحدث"}
            </span>
          </Button>
        </div>

        {filtersOpen ? (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
            {FILTERS.map(item => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={status === item.id ? "default" : "outline"}
                onClick={() => onStatusChange(item.id)}
                className="h-9 text-xs"
              >
                {item.label} · {counts[item.id].toLocaleString("ar")}
              </Button>
            ))}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              ترتيب النتائج
              <select
                value={sortOrder}
                onChange={event =>
                  setSortOrder(event.target.value as SortOrder)
                }
                className="h-9 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value="updated-desc">الأحدث أولاً</option>
                <option value="updated-asc">الأقدم أولاً</option>
                <option value="title-asc">العنوان أبجدياً</option>
              </select>
            </label>
          </div>
        ) : null}
      </Card>

      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-bold">قائمة الوثائق</h2>
        <Badge className="rounded-full bg-accent text-accent-foreground">
          {sortedDocuments.length.toLocaleString("ar")}
        </Badge>
      </div>

      {isLoading ? (
        <Card className="py-12 text-center text-sm text-muted-foreground">
          جارٍ تحميل الوثائق...
        </Card>
      ) : isError ? (
        <Card className="p-5 text-center">
          <p className="text-sm font-semibold text-foreground">
            تعذر تحميل الوثائق
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={onRetry}
          >
            إعادة المحاولة
          </Button>
        </Card>
      ) : sortedDocuments.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileSearch />
            </EmptyMedia>
            <EmptyTitle>لا توجد وثائق مطابقة</EmptyTitle>
            <EmptyDescription>
              لا توجد وثائق مطابقة للبحث أو التصفية الحالية. جرّب تعديل عبارة
              البحث أو إعادة تعيين عوامل التصفية.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-2.5">
          {sortedDocuments.map(document => {
            const file = getFilePresentation(document);
            const state = statusPresentation(document.status);
            const pageCount = document.file?.pageCount;
            const pages =
              typeof pageCount === "number" && pageCount > 0
                ? `${pageCount.toLocaleString("ar")} صفحات`
                : "عدد الصفحات غير متاح";
            const size = formatBytes(document.file?.sizeBytes);
            const serial = document.serialCode
              ? document.serialCode.startsWith("#")
                ? document.serialCode
                : `#${document.serialCode}`
              : "لم يصدر رقم مرجعي";

            return (
              <Card
                key={document.id}
                className="document-library-row rounded-2xl border p-3.5 sm:p-4"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDocument(document)}
                    className="min-w-0 flex-1 text-right"
                  >
                    <span className="flex min-w-0 items-start gap-3">
                      <span
                        className={`relative flex size-12 shrink-0 items-center justify-center rounded-xl ring-1 ${file.tone}`}
                        title={file.label}
                        aria-label={file.label}
                      >
                        <DocumentTypeSvg
                          kind={file.kind}
                          format={file.format}
                        />
                        <span
                          dir="ltr"
                          className="absolute -bottom-1 -left-1 max-w-10 truncate rounded-md border border-slate-950/70 bg-slate-950 px-1 py-0.5 text-[7px] font-extrabold leading-none tracking-wide text-white shadow"
                        >
                          {file.format}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold leading-6 text-foreground">
                          {document.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] leading-5 text-muted-foreground sm:text-[11px]">
                          <span>{CATEGORIES[document.category] ?? "عام"}</span>
                          <span>•</span>
                          <span>{file.label}</span>
                          <span>•</span>
                          <span>{pages}</span>
                          <span>•</span>
                          <span>{size}</span>
                          <span>•</span>
                          <b dir="ltr" className="font-medium tracking-wide">
                            {serial}
                          </b>
                        </span>
                      </span>
                      <span
                        className={`hidden shrink-0 rounded-lg px-2 py-1 text-[9px] font-bold sm:inline-flex ${file.tone}`}
                      >
                        {file.label}
                      </span>
                    </span>
                  </button>
                  <details className="relative shrink-0">
                    <summary
                      aria-label={`إجراءات الوثيقة ${document.title}`}
                      className="flex size-8 cursor-pointer list-none items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground [&::-webkit-details-marker]:hidden"
                    >
                      <MoreHorizontal className="size-4" />
                    </summary>
                    <div className="absolute left-0 top-9 z-20 min-w-36 rounded-xl border border-border bg-popover p-1.5 shadow-xl">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(document)}
                        className="block w-full rounded-lg px-3 py-2 text-right text-xs text-popover-foreground hover:bg-accent"
                      >
                        معاينة الوثيقة
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditDocument(document)}
                        className="block w-full rounded-lg px-3 py-2 text-right text-xs text-popover-foreground hover:bg-accent"
                      >
                        تعديل الوثيقة
                      </button>
                    </div>
                  </details>
                </div>

                <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                  <time
                    dateTime={document.updatedAt}
                    className="min-w-0 text-[10px] text-muted-foreground sm:text-[11px]"
                  >
                    {formatDocumentDate(document.updatedAt)}
                  </time>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-[10px] ${state.text}`}
                  >
                    <span className={`size-1.5 rounded-full ${state.dot}`} />
                    {state.label}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
