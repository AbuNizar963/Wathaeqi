import { useEffect, useMemo, useRef, useState } from "react";
import { appwriteApiUrl } from "@/lib/appwriteApi";
import { useLocation } from "wouter";
import {
  Archive,
  ArrowDownToLine,
  CheckCircle2,
  Clock3,
  FilePlus2,
  FileText,
  History,
  Pencil,
  Printer,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { applyDocumentTemplateVariables } from "../../../../shared/documentTemplateVariables";
import type {
  DocumentAttachment,
  DocumentVersionSummary,
  OfficialDocument,
} from "../../../../shared/documentStudio";
import DocumentEditor from "../document-studio/DocumentEditor";
import DocumentLetterhead from "../document-studio/DocumentLetterhead";
import DocumentSignatureBlock from "../document-studio/DocumentSignatureBlock";
import DocumentWatermark from "../document-studio/DocumentWatermark";
import DocumentStudioPrintDialog from "../document-studio/DocumentStudioPrintDialog";
import ResponsiveA4Preview from "../document-studio/ResponsiveA4Preview";
import { formatDocumentDate } from "../document-studio/formatDocumentDate";
import { getDocumentRecipientLine } from "../document-studio/documentRecipient";
import {
  documentFileUrl,
  downloadA4PageAsPng,
  downloadDocumentFile,
  shareDocument,
} from "../document-studio/documentActions";
import FilePreview from "./FilePreview";
import PrintDialog from "./PrintDialog";
import { signedFileQueryOptions } from "./signedFileQueryOptions";
import { uploadDocumentWithProgress } from "../document-progress/documentUploadProgress";
import DocumentOperationProgress from "../document-progress/DocumentOperationProgress";
import { countLocalFilePages } from "./renderPages";
import { fileKind } from "./types";
import { useDocumentProgress } from "../document-progress/useDocumentProgress";

function statusLabel(status: OfficialDocument["status"]): string {
  if (status === "issued") return "صادرة";
  if (status === "archived") return "مؤرشفة";
  return "مسودة";
}

function formatDate(value: string | null | undefined): string {
  if (!value || !value.trim()) return "—";
  return new Date(value).toLocaleString("ar", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}

export type ReferenceDocument = Omit<
  OfficialDocument,
  "file" | "attachments"
> & {
  file: Omit<NonNullable<OfficialDocument["file"]>, "storageKey"> | null;
  attachments: Omit<DocumentAttachment, "storageKey">[];
};

type ActionButtonProps = {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
};

function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger,
}: ActionButtonProps) {
  return (
    <button
      type="button"
      className={`reference-action-button ${danger ? "reference-action-button--danger" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
    >
      <Icon className="size-5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function ProgressCard({
  progress,
  message,
}: {
  progress: number | null;
  message: string;
}) {
  return (
    <section className="reference-progress-card" aria-live="polite">
      <div className="reference-progress-percent">
        {progress === null ? "…" : `${progress}%`}
      </div>
      <div className="reference-progress-copy">
        <strong>جارٍ تجهيز الوثيقة</strong>
        <span>{message}</span>
        <div
          className={
            progress === null
              ? "reference-progress-track reference-progress-track--indeterminate"
              : "reference-progress-track"
          }
        >
          <span
            style={progress === null ? undefined : { width: `${progress}%` }}
          />
        </div>
      </div>
    </section>
  );
}

function VersionSection({
  versions,
  isLoading,
  canRestore,
  isRestoring,
  onRestore,
}: {
  versions: DocumentVersionSummary[];
  isLoading: boolean;
  canRestore: boolean;
  isRestoring: boolean;
  onRestore: (version: number) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="reference-detail-section">
      <button
        type="button"
        className="reference-section-heading"
        onClick={() => setExpanded(value => !value)}
        aria-expanded={expanded}
      >
        <span className="flex items-center gap-2">
          <History className="size-5 text-[#61d7a5]" />
          إصدارات الوثيقة
          <Badge className="bg-white/10 text-white hover:bg-white/10">
            {isLoading ? "جارٍ التحميل" : versions.length}
          </Badge>
        </span>
        <span className="text-xs text-white/60">
          {expanded ? "إخفاء" : "عرض"}
        </span>
      </button>
      {expanded ? (
        <div className="reference-section-body">
          {isLoading ? (
            <p className="text-sm text-white/60">جارٍ تحميل سجل الإصدارات…</p>
          ) : versions.length === 0 ? (
            <p className="text-sm text-white/60">
              لا توجد إصدارات سابقة لهذه الوثيقة.
            </p>
          ) : (
            versions.map(version => (
              <div key={version.version} className="reference-version-row">
                <span className="reference-version-dot" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    النسخة {version.version} · {version.title}
                  </p>
                  <p className="text-xs text-white/55">
                    {formatDate(version.savedAt)}
                  </p>
                </div>
                {canRestore ? (
                  <button
                    type="button"
                    className="rounded-md border border-white/15 px-2 py-1 text-xs font-semibold text-[#80e5b8] hover:bg-white/5 disabled:opacity-50"
                    onClick={() => onRestore(version.version)}
                    disabled={isRestoring}
                  >
                    استعادة
                  </button>
                ) : (
                  <span className="text-xs text-white/55">محفوظة</span>
                )}
              </div>
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}

export type DocumentReferenceDetailProps = {
  document: ReferenceDocument;
  isNewDocument?: boolean;
  onClose: () => void;
  onChanged?: () => void;
  onCreated?: (documentId: string) => void;
};

export default function DocumentReferenceDetail({
  document: initialDocument,
  isNewDocument = false,
  onClose,
  onChanged,
  onCreated,
}: DocumentReferenceDetailProps) {
  const utils = trpc.useUtils();
  const [, setLocation] = useLocation();
  const [printOpen, setPrintOpen] = useState(false);
  const [nativePrintOpen, setNativePrintOpen] = useState(false);
  const [isNew, setIsNew] = useState(isNewDocument);
  const [activeDocumentId, setActiveDocumentId] = useState(initialDocument.id);
  const [editing, setEditing] = useState(isNewDocument);
  const [editTitle, setEditTitle] = useState(initialDocument.title);
  const [editCategory, setEditCategory] = useState(initialDocument.category);
  const [editDocumentDate, setEditDocumentDate] = useState(
    initialDocument.documentDate.trim()
      ? initialDocument.documentDate.slice(0, 10)
      : ""
  );
  const [editSubject, setEditSubject] = useState(initialDocument.subject);
  const [editContent, setEditContent] = useState(initialDocument.content);
  const [operation, setOperation] = useState<{
    progress: number;
    message: string;
  } | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const downloadOperation = useDocumentProgress();
  const attachmentOperation = useDocumentProgress();
  const documentQuery = trpc.documentStudio.getDocument.useQuery(
    { id: activeDocumentId },
    { enabled: Boolean(activeDocumentId) && !isNew }
  );
  const currentDocument = documentQuery.data ?? initialDocument;
  const organizationContext = trpc.organizations.context.useQuery();
  const platformDocumentSettings = trpc.platformDocumentSettings.get.useQuery();
  const documentOrganizationId =
    currentDocument.organizationId ?? organizationContext.data?.organizationId;
  const letterheadSettings = trpc.documentStudio.getLetterheadSettings.useQuery(
    { organizationId: documentOrganizationId },
    { enabled: Boolean(documentOrganizationId) }
  );
  const documentHeader = letterheadSettings.data;
  const organizationName =
    documentHeader?.departmentName ??
    (documentOrganizationId === organizationContext.data?.organizationId
      ? organizationContext.data?.organizationName
      : null) ??
    "";
  const logoUrl = documentHeader?.logoUrl ?? null;
  const dividerColor =
    platformDocumentSettings.data?.headerDividerColor ?? "#334155";
  const documentFontStyle = {
    fontFamily: platformDocumentSettings.data?.documentFontFamily ?? "Cairo",
    fontSize: `${platformDocumentSettings.data?.documentFontSizePt ?? 12}pt`,
    fontWeight: platformDocumentSettings.data?.documentFontWeight ?? 400,
    color: platformDocumentSettings.data?.documentFontColor ?? "#0f172a",
  };
  const recipientFontStyle = {
    fontFamily: platformDocumentSettings.data?.recipientFontFamily ?? "Cairo",
    fontSize: `${platformDocumentSettings.data?.recipientFontSizePt ?? 12}pt`,
    fontWeight: platformDocumentSettings.data?.recipientFontWeight ?? 600,
    color: platformDocumentSettings.data?.recipientFontColor ?? "#0f172a",
  };
  const recipientLine = getDocumentRecipientLine(
    currentDocument.fieldValues ?? {}
  );
  const documentPreviewTitle = isNew ? editTitle : currentDocument.title;
  const documentPreviewSubject = isNew ? editSubject : currentDocument.subject;
  const documentPreviewDate = isNew
    ? editDocumentDate
    : currentDocument.documentDate;
  const documentPreviewContent = isNew
    ? editContent
    : currentDocument.status !== "draft"
      ? applyDocumentTemplateVariables(currentDocument.content, {
          number: currentDocument.serialCode,
        })
      : currentDocument.content;
  useEffect(() => {
    if (isNew) return;
    setEditTitle(currentDocument.title);
    setEditCategory(currentDocument.category);
    setEditDocumentDate(
      currentDocument.documentDate.trim()
        ? currentDocument.documentDate.slice(0, 10)
        : ""
    );
    setEditSubject(currentDocument.subject);
    setEditContent(currentDocument.content);
    setEditing(false);
  }, [
    isNew,
    currentDocument.id,
    currentDocument.updatedAt,
    currentDocument.title,
    currentDocument.category,
    currentDocument.documentDate,
    currentDocument.subject,
    currentDocument.content,
  ]);

  const versionsQuery = trpc.documentStudio.listDocumentVersions.useQuery(
    { id: currentDocument.id },
    { enabled: !isNew }
  );
  const fileUrlQuery = trpc.documentStudio.getFileUrl.useQuery(
    { id: currentDocument.id },
    { enabled: Boolean(currentDocument.file), ...signedFileQueryOptions }
  );
  const attachmentUrlsQuery = trpc.documentStudio.getAttachmentUrls.useQuery(
    { id: currentDocument.id },
    {
      enabled: (currentDocument.attachments?.length ?? 0) > 0,
      ...signedFileQueryOptions,
    }
  );
  const deleteMutation = trpc.documentStudio.deleteDocument.useMutation({
    onSuccess: () => {
      toast.success("تم حذف الوثيقة نهائيًا");
      void utils.documentStudio.listDocuments.invalidate();
      onChanged?.();
      onClose();
    },
    onError: error => toast.error(error.message),
  });
  const issueMutation = trpc.documentStudio.issueDocument.useMutation({
    onSuccess: result => {
      toast.success(
        result.alreadyIssued ? "الوثيقة صادرة مسبقًا" : "تم إصدار الوثيقة"
      );
      void utils.documentStudio.getDocument.invalidate({
        id: currentDocument.id,
      });
      void utils.documentStudio.listDocuments.invalidate();
      onChanged?.();
    },
    onError: error => toast.error(error.message),
  });
  const createDocumentMutation = trpc.documentStudio.createDocument.useMutation(
    {
      onSuccess: async saved => {
        await Promise.all([
          utils.documentStudio.listDocuments.invalidate(),
          utils.documentStudio.getDocument.invalidate({ id: saved.id }),
        ]);
        toast.success("تم حفظ الوثيقة بنجاح");
        if (onCreated) {
          onCreated(saved.id);
        } else {
          setIsNew(false);
          setActiveDocumentId(saved.id);
          setEditing(false);
          onChanged?.();
        }
      },
      onError: error => toast.error(error.message),
    }
  );
  const createReissueMutation = trpc.documentStudio.createDocument.useMutation({
    onSuccess: async saved => {
      await utils.documentStudio.listDocuments.invalidate();
      setActiveDocumentId(saved.id);
      setLocation(`/documents?reference=${encodeURIComponent(saved.id)}`);
      setEditing(false);
      toast.success(
        "تم إنشاء مسودة جديدة لإعادة الإصدار؛ راجعها ثم أصدرها عند الجاهزية."
      );
      onChanged?.();
    },
    onError: error => toast.error(error.message),
  });
  const updateMutation = trpc.documentStudio.updateDocument.useMutation({
    onSuccess: async saved => {
      await Promise.all([
        utils.documentStudio.getDocument.invalidate({ id: saved.id }),
        utils.documentStudio.listDocuments.invalidate(),
        utils.documentStudio.listDocumentVersions.invalidate({ id: saved.id }),
      ]);
      setEditing(false);
      toast.success("تم حفظ تعديلات الوثيقة");
      onChanged?.();
    },
    onError: error => toast.error(error.message),
  });
  const restoreVersionMutation =
    trpc.documentStudio.restoreDocumentVersion.useMutation({
      onSuccess: async saved => {
        await Promise.all([
          utils.documentStudio.getDocument.invalidate({ id: saved.id }),
          utils.documentStudio.listDocuments.invalidate(),
          utils.documentStudio.listDocumentVersions.invalidate({
            id: saved.id,
          }),
        ]);
        toast.success(
          "تمت استعادة النسخة وحفظ الحالة السابقة في سجل الإصدارات"
        );
        onChanged?.();
      },
      onError: error => toast.error(error.message),
    });
  const archiveMutation = trpc.documentStudio.archiveDocument.useMutation({
    onSuccess: () => {
      toast.success("تمت أرشفة الوثيقة");
      void utils.documentStudio.getDocument.invalidate({
        id: currentDocument.id,
      });
      void utils.documentStudio.listDocuments.invalidate();
      onChanged?.();
    },
    onError: error => toast.error(error.message),
  });
  const recordPrintMutation = trpc.documentStudio.recordPrint.useMutation();

  const auditEvents = useMemo(() => {
    const events = [
      {
        label: "إنشاء الوثيقة",
        date: currentDocument.createdAt,
        icon: FilePlus2,
      },
      { label: "آخر تحديث", date: currentDocument.updatedAt, icon: Pencil },
    ];
    if (currentDocument.issuedAt)
      events.push({
        label: "إصدار الوثيقة",
        date: currentDocument.issuedAt,
        icon: CheckCircle2,
      });
    if (currentDocument.archivedAt)
      events.push({
        label: "أرشفة الوثيقة",
        date: currentDocument.archivedAt,
        icon: Archive,
      });
    return events.filter(event => Boolean(event.date));
  }, [currentDocument]);

  const showOperation = (message: string) => {
    setOperation({ progress: 18, message });
    window.setTimeout(() => setOperation({ progress: 64, message }), 220);
    window.setTimeout(
      () => setOperation({ progress: 100, message: "اكتمل تجهيز العملية" }),
      520
    );
    window.setTimeout(() => setOperation(null), 1050);
  };

  const print = () => {
    if (currentDocument.file) {
      setPrintOpen(true);
      return;
    }
    setNativePrintOpen(true);
  };

  const progressCard =
    operation ??
    (downloadOperation.progress
      ? { progress: null, message: downloadOperation.progress.message }
      : attachmentOperation.progress
        ? { progress: null, message: attachmentOperation.progress.message }
        : null);

  const share = () => {
    showOperation("جارٍ تجهيز رابط المشاركة…");
    void shareDocument({
      documentId: currentDocument.id,
      title: currentDocument.title,
      text: currentDocument.subject || currentDocument.title,
    })
      .then(result =>
        toast.success(
          result === "copied" ? "تم نسخ رابط الوثيقة" : "تمت مشاركة الوثيقة"
        )
      )
      .catch(error =>
        toast.error(
          error instanceof Error ? error.message : "تعذرت مشاركة الوثيقة"
        )
      );
  };

  const download = () => {
    const fileName = currentDocument.file
      ? currentDocument.file.fileName
      : `${
          (currentDocument.title || "وثيقة")
            .replace(/[\\/:*?"<>|]+/g, "-")
            .trim() || "وثيقة"
        }.png`;
    const page = paperRef.current;

    if (!currentDocument.file && !page) {
      toast.error("تعذر العثور على صفحة الوثيقة الحالية");
      return;
    }

    void downloadOperation
      .run(options =>
        currentDocument.file
          ? downloadDocumentFile(
              documentFileUrl(currentDocument.id),
              fileName,
              options
            )
          : downloadA4PageAsPng(page!, fileName, options)
      )
      .then(() => toast.success("بدأ تجهيز تنزيل الوثيقة"))
      .catch(error => {
        if (error instanceof DOMException && error.name === "AbortError") {
          toast.info("أُلغيت عملية التنزيل");
          return;
        }
        toast.error(
          error instanceof Error ? error.message : "تعذر تنزيل الوثيقة"
        );
      });
  };

  const attachFile = async (file: File | null) => {
    if (!file) return;
    if (currentDocument.status !== "draft") {
      toast.error("يمكن إرفاق الملفات بالمسودات فقط");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error("الحد الأقصى لحجم الملف 25 ميغابايت");
      return;
    }
    if (!fileKind(file.name, file.type)) {
      toast.error("الصيغ المدعومة: Word (docx)، PDF، وصور PNG/JPG/WEBP");
      return;
    }

    setIsAttaching(true);
    try {
      let pageCount = 0;
      try {
        pageCount = await countLocalFilePages(file);
      } catch {
        pageCount = 0;
      }
      await attachmentOperation.run(options =>
        uploadDocumentWithProgress(
          appwriteApiUrl(
            `/api/documents/${currentDocument.id}/attachments/upload`
          ),
          file,
          {
            "Content-Type": "application/octet-stream",
            "x-file-name": encodeURIComponent(file.name),
            "x-document-updated-at": currentDocument.updatedAt,
            "x-file-page-count": String(pageCount),
          },
          options
        )
      );
      await Promise.all([
        utils.documentStudio.getDocument.invalidate({
          id: currentDocument.id,
        }),
        utils.documentStudio.getAttachmentUrls.invalidate({
          id: currentDocument.id,
        }),
        utils.documentStudio.listDocuments.invalidate(),
      ]);
      toast.success("تم إرفاق الملف بالوثيقة بنجاح");
      onChanged?.();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(
        error instanceof Error ? error.message : "تعذر إرفاق الملف بالوثيقة"
      );
    } finally {
      setIsAttaching(false);
      if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    }
  };

  const downloadAttachment = (
    attachment: Omit<DocumentAttachment, "storageKey">
  ) => {
    const signedUrl = attachmentUrlsQuery.data?.find(
      item => item.id === attachment.id
    )?.url;
    if (!signedUrl) {
      toast.error("رابط تنزيل المرفق غير جاهز؛ أعد المحاولة");
      return;
    }
    void downloadOperation
      .run(options =>
        downloadDocumentFile(signedUrl, attachment.fileName, options)
      )
      .then(() => toast.success("تم تجهيز تنزيل المرفق"))
      .catch(error => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        toast.error(
          error instanceof Error ? error.message : "تعذر تنزيل المرفق"
        );
      });
  };

  const confirmDelete = () => {
    if (window.confirm(`حذف «${currentDocument.title}» نهائيًا؟`)) {
      deleteMutation.mutate({ id: currentDocument.id });
    }
  };

  return (
    <div
      className="reference-detail-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reference-detail-title"
      dir="rtl"
    >
      <input
        ref={attachmentInputRef}
        type="file"
        accept=".docx,.pdf,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={event => void attachFile(event.target.files?.[0] ?? null)}
      />
      <div className="reference-detail-shell">
        <header className="reference-detail-header">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="reference-close-button"
              onClick={onClose}
              aria-label="إغلاق تفاصيل الوثيقة"
            >
              <X className="size-5" />
            </button>
            <div className="min-w-0">
              <p className="reference-eyebrow">
                {isNew ? "مساحة إنشاء وثيقة جديدة" : "تفاصيل الوثيقة الرسمية"}
              </p>
              <h2
                id="reference-detail-title"
                className="truncate text-lg font-bold sm:text-xl"
              >
                {documentPreviewTitle || (isNew ? "وثيقة جديدة" : "بدون عنوان")}
              </h2>
            </div>
          </div>
          <Badge className="shrink-0 bg-[#61d7a5]/15 text-[#80e5b8] hover:bg-[#61d7a5]/15">
            {statusLabel(currentDocument.status)}
          </Badge>
        </header>

        <main className="reference-detail-content">
          {editing ? (
            <section
              className="reference-inline-editor"
              aria-label="تحرير الوثيقة"
            >
              <div className="reference-inline-editor__heading">
                <div>
                  <h3>تحرير الوثيقة داخل مساحة العمل</h3>
                  <p>
                    تُحفظ التعديلات في سجل الإصدارات مع الاحتفاظ ببيانات
                    الوثيقة.
                  </p>
                </div>
                <Badge className="bg-[#61d7a5]/15 text-[#80e5b8] hover:bg-[#61d7a5]/15">
                  وضع التحرير
                </Badge>
              </div>
              <label className="reference-edit-field">
                <span>عنوان الوثيقة</span>
                <input
                  value={editTitle}
                  onChange={event => setEditTitle(event.target.value)}
                  maxLength={256}
                  placeholder="أدخل عنوان الوثيقة"
                />
              </label>
              {isNew ? (
                <>
                  <label className="reference-edit-field">
                    <span>التصنيف</span>
                    <select
                      value={editCategory}
                      onChange={event => setEditCategory(event.target.value)}
                    >
                      <option value="general">عام</option>
                      <option value="administrative">إداري</option>
                      <option value="personnel">شؤون الموظفين</option>
                      <option value="correspondence">مراسلات</option>
                    </select>
                  </label>
                  <label className="reference-edit-field">
                    <span>التاريخ (اختياري)</span>
                    <input
                      type="date"
                      value={editDocumentDate}
                      onChange={event =>
                        setEditDocumentDate(event.target.value)
                      }
                    />
                  </label>
                </>
              ) : null}
              <label className="reference-edit-field">
                <span>الموضوع</span>
                <textarea
                  value={editSubject}
                  onChange={event => setEditSubject(event.target.value)}
                  rows={2}
                  maxLength={256}
                />
              </label>
              {currentDocument.file ? (
                <p className="reference-edit-note">
                  هذه وثيقة مرفوعة؛ يمكن تحديث بياناتها هنا، أما تعديل محتوى
                  الملف فيتطلب رفع نسخة ملف جديدة حتى لا يتغير الملف الأصلي دون
                  قصد.
                </p>
              ) : (
                <div className="reference-inline-editor__paper">
                  <DocumentEditor
                    content={editContent}
                    onChange={setEditContent}
                    editable
                    containerClassName="border-0 shadow-none"
                  />
                </div>
              )}
              <div className="reference-inline-editor__actions">
                <button
                  type="button"
                  onClick={() => (isNew ? onClose() : setEditing(false))}
                  disabled={
                    updateMutation.isPending || createDocumentMutation.isPending
                  }
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!editTitle.trim()) {
                      toast.error("أدخل عنوان الوثيقة أولاً");
                      return;
                    }
                    if (isNew) {
                      const normalizedDate = editDocumentDate
                        ? new Date(`${editDocumentDate}T00:00:00.000Z`)
                        : null;
                      if (
                        normalizedDate &&
                        !Number.isFinite(normalizedDate.getTime())
                      ) {
                        toast.error("أدخل تاريخاً صالحاً أو اترك الحقل فارغاً");
                        return;
                      }
                      createDocumentMutation.mutate({
                        title: editTitle.trim(),
                        category: editCategory,
                        subject: editSubject.trim(),
                        content: editContent,
                        fieldValues: {},
                        documentDate: normalizedDate
                          ? normalizedDate.toISOString()
                          : " ",
                        templateId: null,
                        templateRevision: null,
                      });
                      return;
                    }
                    updateMutation.mutate({
                      id: currentDocument.id,
                      expectedUpdatedAt: currentDocument.updatedAt,
                      title: editTitle.trim(),
                      category: currentDocument.category,
                      subject: editSubject,
                      content: editContent,
                      fieldValues: currentDocument.fieldValues,
                      documentDate: currentDocument.documentDate.trim()
                        ? currentDocument.documentDate
                        : " ",
                      templateId: currentDocument.templateId,
                      templateRevision: currentDocument.templateRevision,
                    });
                  }}
                  disabled={
                    updateMutation.isPending || createDocumentMutation.isPending
                  }
                >
                  {createDocumentMutation.isPending || updateMutation.isPending
                    ? "جارٍ الحفظ…"
                    : isNew
                      ? "حفظ الوثيقة"
                      : "حفظ التعديلات"}
                </button>
              </div>
            </section>
          ) : null}

          <section className="reference-document-card">
            <div className="reference-document-meta">
              <div>
                <h3>{documentPreviewTitle || "وثيقة جديدة"}</h3>
                <p>
                  {currentDocument.serialCode || "بدون رقم صادر"} ·{" "}
                  {formatDate(documentPreviewDate)}
                </p>
              </div>
              <span className="reference-verified">
                <ShieldCheck className="size-4" />
                {isNew ? "مسودة غير محفوظة" : "وثيقة موثقة"}
              </span>
            </div>
            {documentPreviewSubject ? (
              <p className="reference-subject">{documentPreviewSubject}</p>
            ) : null}
            <div className="reference-paper-wrap">
              {currentDocument.file ? (
                fileUrlQuery.data?.url ? (
                  <FilePreview
                    url={fileUrlQuery.data.url}
                    fileName={currentDocument.file.fileName}
                    mimeType={currentDocument.file.mimeType}
                    documentId={currentDocument.id}
                  />
                ) : (
                  <div className="flex min-h-64 items-center justify-center text-sm text-slate-500">
                    جارٍ تجهيز المعاينة…
                  </div>
                )
              ) : (
                <ResponsiveA4Preview
                  pageRef={paperRef}
                  settings={platformDocumentSettings.data}
                >
                  <DocumentWatermark
                    logoUrl={logoUrl}
                    watermarkText={
                      platformDocumentSettings.data?.watermarkText?.replace(
                        /^وثائقي$/,
                        ""
                      ) ?? ""
                    }
                    opacityPercent={
                      platformDocumentSettings.data?.watermarkOpacityPercent ??
                      12
                    }
                    scalePercent={
                      platformDocumentSettings.data?.watermarkScalePercent ??
                      100
                    }
                    showMinistryText={
                      platformDocumentSettings.data
                        ?.showMinistryWatermarkText ?? true
                    }
                  />
                  <DocumentLetterhead
                    logoUrl={logoUrl}
                    dividerColor={dividerColor}
                    headerSettings={platformDocumentSettings.data}
                    serial={currentDocument.serialCode || undefined}
                    date={formatDocumentDate(
                      documentPreviewDate,
                      platformDocumentSettings.data?.documentDateFormat
                    )}
                  />
                  <div className="pt-6">
                    {recipientLine ? (
                      <p
                        className="mb-4 text-center"
                        style={recipientFontStyle}
                      >
                        {recipientLine}
                      </p>
                    ) : null}
                    <DocumentEditor
                      content={documentPreviewContent}
                      onChange={() => undefined}
                      editable={false}
                      containerClassName="rounded-none border-0 shadow-none"
                      textStyle={documentFontStyle}
                    />
                    <DocumentSignatureBlock
                      organizationName={organizationName}
                      unitName={documentHeader?.unitName ?? ""}
                      chiefRank={documentHeader?.unitChiefRank ?? ""}
                      chiefName={documentHeader?.unitChiefName ?? ""}
                      settings={platformDocumentSettings.data}
                    />
                  </div>
                  <footer
                    className="space-y-1 pb-8 pt-4 text-xs text-slate-500"
                    data-document-print-section="footer"
                  >
                    {platformDocumentSettings.data?.pageFooterRows?.map(
                      (row, index) => (
                        <div
                          key={`custom-footer-${index}`}
                          className="grid grid-cols-2 gap-4 font-semibold"
                        >
                          <span className="text-right">{row.right}</span>
                          <span className="text-left" dir="ltr">
                            {row.left}
                          </span>
                        </div>
                      )
                    )}
                  </footer>
                </ResponsiveA4Preview>
              )}
            </div>
            <div className="reference-document-facts">
              <span>
                <FileText className="size-4" />{" "}
                {currentDocument.file
                  ? currentDocument.file.fileName
                  : "وثيقة رسمية A4"}
              </span>
              <span>
                <Clock3 className="size-4" /> آخر تحديث{" "}
                {formatDate(currentDocument.updatedAt)}
              </span>
              {currentDocument.file ? (
                <span>
                  {formatBytes(currentDocument.file.sizeBytes)} ·{" "}
                  {currentDocument.file.pageCount} صفحة
                </span>
              ) : null}
            </div>
          </section>

          {progressCard ? (
            <ProgressCard
              progress={progressCard.progress}
              message={progressCard.message}
            />
          ) : null}

          {!isNew ? (
            <section className="reference-detail-section">
              <div className="reference-section-heading reference-section-heading--static">
                <span className="flex items-center gap-2">
                  <FilePlus2 className="size-5 text-[#61d7a5]" />
                  المرفقات الإضافية
                  <Badge className="bg-white/10 text-white hover:bg-white/10">
                    {currentDocument.attachments?.length ?? 0}
                  </Badge>
                </span>
                <button
                  type="button"
                  className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#80e5b8] hover:bg-white/5 disabled:opacity-50"
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={
                    currentDocument.status !== "draft" ||
                    isAttaching ||
                    (currentDocument.attachments?.length ?? 0) >= 20
                  }
                >
                  {isAttaching ? "جارٍ الإرفاق…" : "إضافة ملف"}
                </button>
              </div>
              <div className="reference-section-body">
                {(currentDocument.attachments?.length ?? 0) === 0 ? (
                  <p className="text-sm text-white/60">
                    لا توجد مرفقات إضافية. يمكنك إضافة ملفات Word أو PDF أو صور
                    إلى المسودة الحالية.
                  </p>
                ) : (
                  (currentDocument.attachments ?? []).map(attachment => (
                    <div key={attachment.id} className="reference-version-row">
                      <FileText className="size-4 shrink-0 text-[#61d7a5]" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {attachment.fileName}
                        </p>
                        <p className="text-xs text-white/55">
                          {formatBytes(attachment.sizeBytes)} ·{" "}
                          {attachment.pageCount > 0
                            ? `${attachment.pageCount} صفحة · `
                            : ""}
                          {formatDate(attachment.uploadedAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="rounded-md border border-white/15 px-2 py-1 text-xs font-semibold text-[#80e5b8] hover:bg-white/5 disabled:opacity-50"
                        onClick={() => downloadAttachment(attachment)}
                        disabled={
                          !attachmentUrlsQuery.data?.some(
                            item => item.id === attachment.id
                          ) || Boolean(downloadOperation.progress)
                        }
                      >
                        تنزيل
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          ) : null}

          {!isNew ? (
            <VersionSection
              versions={versionsQuery.data ?? []}
              isLoading={versionsQuery.isLoading}
              canRestore={currentDocument.status === "draft"}
              isRestoring={restoreVersionMutation.isPending}
              onRestore={version => {
                if (
                  window.confirm(
                    `استعادة النسخة ${version}؟ سيتم حفظ الحالة الحالية في سجل الإصدارات.`
                  )
                ) {
                  restoreVersionMutation.mutate({
                    id: currentDocument.id,
                    version,
                    expectedUpdatedAt: currentDocument.updatedAt,
                  });
                }
              }}
            />
          ) : null}

          {!isNew ? (
            <section className="reference-detail-section">
              <div className="reference-section-heading reference-section-heading--static">
                <span className="flex items-center gap-2">
                  <History className="size-5 text-[#61d7a5]" /> سجل التدقيق
                  والإجراءات
                </span>
              </div>
              <div className="reference-section-body">
                {auditEvents.map(event => {
                  const Icon = event.icon;
                  return (
                    <div
                      key={`${event.label}-${event.date}`}
                      className="reference-audit-row"
                    >
                      <Icon className="size-4 text-[#61d7a5]" />
                      <span className="flex-1">{event.label}</span>
                      <time>{formatDate(event.date)}</time>
                    </div>
                  );
                })}
                {auditEvents.length === 0 ? (
                  <p className="text-sm text-white/60">
                    لا توجد إجراءات مسجلة بعد.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className="reference-action-section">
            <h3 className="reference-actions-title">إجراءات الوثيقة</h3>
            {downloadOperation.progress ? (
              <div className="mb-3 space-y-2 rounded-xl border border-white/15 bg-white/5 p-3">
                <DocumentOperationProgress
                  progress={downloadOperation.progress}
                />
                <button
                  type="button"
                  className="rounded-md border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
                  onClick={downloadOperation.cancel}
                >
                  إلغاء التنزيل
                </button>
              </div>
            ) : null}
            <div className="reference-actions-grid">
              <ActionButton icon={Printer} label="طباعة" onClick={print} />
              <ActionButton
                icon={ArrowDownToLine}
                label="تنزيل"
                onClick={download}
                disabled={Boolean(downloadOperation.progress)}
              />
              {!isNew ? (
                <>
                  <ActionButton icon={Share2} label="مشاركة" onClick={share} />
                  <ActionButton
                    icon={Pencil}
                    label="تعديل"
                    onClick={() => setEditing(true)}
                    disabled={
                      currentDocument.status !== "draft" ||
                      updateMutation.isPending
                    }
                  />
                  <ActionButton
                    icon={RotateCcw}
                    label="إعادة إصدار"
                    onClick={() => {
                      if (currentDocument.file) {
                        toast.info(
                          "إعادة إصدار الملفات المرفوعة تتطلب إنشاء وثيقة جديدة من الملف الأصلي."
                        );
                        return;
                      }
                      if (
                        !window.confirm(
                          "سيتم إنشاء مسودة مستقلة من محتوى هذه الوثيقة برقم صادر جديد عند إصدارها. هل تريد المتابعة؟"
                        )
                      ) {
                        return;
                      }
                      createReissueMutation.mutate({
                        title: `${currentDocument.title} - إعادة إصدار`.slice(
                          0,
                          256
                        ),
                        category: currentDocument.category,
                        subject: currentDocument.subject,
                        content: currentDocument.content,
                        fieldValues: currentDocument.fieldValues,
                        documentDate: currentDocument.documentDate.trim()
                          ? currentDocument.documentDate
                          : " ",
                        templateId: null,
                        templateRevision: null,
                      });
                    }}
                    disabled={createReissueMutation.isPending}
                  />
                  <ActionButton
                    icon={Send}
                    label="إصدار"
                    onClick={() =>
                      issueMutation.mutate({
                        id: currentDocument.id,
                        expectedUpdatedAt: currentDocument.updatedAt,
                      })
                    }
                    disabled={
                      currentDocument.status !== "draft" ||
                      issueMutation.isPending
                    }
                  />
                  <ActionButton
                    icon={Archive}
                    label="أرشفة"
                    onClick={() =>
                      archiveMutation.mutate({
                        id: currentDocument.id,
                        expectedUpdatedAt: currentDocument.updatedAt,
                      })
                    }
                    disabled={
                      currentDocument.status !== "issued" ||
                      archiveMutation.isPending
                    }
                  />
                  <ActionButton
                    icon={Trash2}
                    label="حذف نهائي"
                    onClick={confirmDelete}
                    disabled={deleteMutation.isPending}
                    danger
                  />
                </>
              ) : null}
            </div>
          </section>
        </main>
      </div>
      {!isNew && currentDocument.file ? (
        <PrintDialog
          open={printOpen}
          onOpenChange={setPrintOpen}
          title={currentDocument.title}
          url={fileUrlQuery.data?.url ?? ""}
          fileName={currentDocument.file.fileName}
          mimeType={currentDocument.file.mimeType}
          onBeforePrint={async () => {
            await recordPrintMutation.mutateAsync({ id: currentDocument.id });
          }}
          urlLoading={fileUrlQuery.isFetching && !fileUrlQuery.data?.url}
          urlError={
            fileUrlQuery.isError && !fileUrlQuery.data?.url
              ? "تعذر تجهيز الملف. يمكنك إعادة المحاولة عند متابعة الطباعة."
              : null
          }
          getPrintUrl={async () =>
            (await fileUrlQuery.refetch({ throwOnError: true })).data?.url ?? ""
          }
        />
      ) : null}
      {!currentDocument.file ? (
        <DocumentStudioPrintDialog
          open={nativePrintOpen}
          onOpenChange={setNativePrintOpen}
          title={documentPreviewTitle || "وثيقة جديدة"}
          pageElement={paperRef.current}
          settings={platformDocumentSettings.data}
          onBeforePrint={async () => {
            if (!isNew && currentDocument.id) {
              await recordPrintMutation.mutateAsync({ id: currentDocument.id });
            }
          }}
        />
      ) : null}
    </div>
  );
}
