import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  ImageDown,
  PenLine,
  FolderOpen,
  LayoutTemplate,
  Palette,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  Share2,
  Trash2,
  Zap,
} from "lucide-react";
import { lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import "./documentStudioDesktop.css";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmAction } from "@/components/ConfirmActionDialog";
import { ownerTrpc as trpc } from "@/lib/ownerTrpc";
import { isLegacyStarterDraft } from "../../../../shared/documentStudio";
import type {
  DocumentTemplate,
  DocumentTemplateField,
  DocumentTemplateFieldType,
  OfficialDocument,
} from "../../../../shared/documentStudio";
import {
  DOCUMENT_LINE_SPACING_OPTIONS,
  type DocumentTypographySettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizePlatformDocumentSettings } from "../platform-settings/normalizePlatformDocumentSettings";
import { signedFileQueryOptions } from "../document-library/signedFileQueryOptions";
import DocumentOperationProgress from "../document-progress/DocumentOperationProgress";
import { useDocumentProgress } from "../document-progress/useDocumentProgress";
import { getDocumentOperationErrorNotice } from "./documentOperationError";
import DocumentAuditHistory from "./DocumentAuditHistory";
import DocumentStudioLibraryDashboard from "./DocumentStudioLibraryDashboard";
import DocumentEditor from "./DocumentEditor";
import DocumentColorControl from "./DocumentColorControl";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
  pointsToCssMillimeters,
} from "./documentTypography";
import DocumentLetterhead from "./DocumentLetterhead";
import DocumentSignatureBlock from "./DocumentSignatureBlock";
import DocumentWatermark from "./DocumentWatermark";
import { formatDocumentDate } from "./formatDocumentDate";
import {
  DEFAULT_DOCUMENT_RECIPIENT_PLACEHOLDER,
  DOCUMENT_RECIPIENT_LINE_KEY,
  getDocumentRecipientLine,
  withDocumentRecipientLine,
} from "./documentRecipient";
import {
  DOCUMENT_SIGNER_NAME_KEY,
  DOCUMENT_SIGNER_RANK_KEY,
  DOCUMENT_SIGNER_ROLE_KEY,
  getDocumentSignatureFields,
  withDocumentSignatureFields,
} from "./documentSignature";
import {
  applyFieldValues,
  contentForSave,
  editablePlainText,
  formatPlainTextParagraph,
  type ParagraphFormatting,
} from "./documentEditorContent";
import WordToolbar from "./WordToolbar";
import type {
  EditorImageContext,
  EditorObjectCommand,
  EditorTableContext,
} from "./PaginatedPlainTextEditor";
import PageSetupPanel, { type PageSetupPanelFrame } from "./PageSetupPanel";
import { normalizeDocumentPageSetup } from "../platform-settings/normalizePlatformDocumentSettings";
import {
  isDocumentFormDirty,
  missingRequiredTemplateFields,
  makeDocumentNumber,
  normalizeTemplateFieldValues,
  documentDatePickerValue,
  parseDocumentDate,
  restoreDocumentDateInputValue,
  restoreDocumentNumberInputValue,
  resolveDisplayedDocumentNumber,
} from "./documentFormState";
import { applyDocumentTemplateVariables } from "../../../../shared/documentTemplateVariables";
import ResponsiveA4Preview from "./ResponsiveA4Preview";
import { workspaceTabFromSearch, type WorkspaceTab } from "./workspaceRoutes";
import {
  documentFileUrl,
  downloadA4PageAsPng,
  downloadDocumentFile,
  getStoredPngDownloadQuality,
  preloadHtmlToImage,
  shareDocument,
  storePngDownloadQuality,
  type PngDownloadQuality,
} from "./documentActions";

const FilePreview = lazy(() => import("../document-library/FilePreview"));
const PrintDialog = lazy(() => import("../document-library/PrintDialog"));
const UploadDialog = lazy(() => import("../document-library/UploadDialog"));
const DocumentStudioPrintDialog = lazy(
  () => import("./DocumentStudioPrintDialog")
);
const DocumentVersionHistory = lazy(() => import("./DocumentVersionHistory"));

function notifyDocumentOperationError(error: unknown): void {
  const notice = getDocumentOperationErrorNotice(error);
  toast.error(
    notice.title,
    notice.description
      ? { description: notice.description, duration: 12_000 }
      : undefined
  );
}

type StudioTab = WorkspaceTab;

const EMPTY_DOCUMENT_CONTENT: Record<string, unknown> = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

const CATEGORIES = [
  {
    value: "general",
    label: "عام",
    description: "وثائق عامة متنوعة لا تنتمي لتصنيف محدد",
  },
  {
    value: "administrative",
    label: "إداري",
    description: "قرارات وتعليمات ومهام إدارية داخلية",
  },
  {
    value: "personnel",
    label: "شؤون الموظفين",
    description: "وثائق الموظفين والإجازات والانتداب",
  },
  {
    value: "correspondence",
    label: "مراسلات",
    description: "خطابات صادرة وواردة للجهات الخارجية",
  },
] as const;

function defaultFieldValues(
  fields: DocumentTemplateField[]
): Record<string, string> {
  return Object.fromEntries(
    fields.map(field => [field.key, field.defaultValue ?? ""])
  );
}

function formatArabicDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("ar", {
    day: "numeric",
    month: "long",
    year: "numeric",
    numberingSystem: "latn",
  }).format(date);
}

type DocumentFileMetadata = Pick<
  NonNullable<OfficialDocument["file"]>,
  "fileName" | "mimeType"
>;

function documentFileType(document: {
  file: DocumentFileMetadata | null;
}): string {
  const extension = document.file?.fileName.split(".").pop()?.toUpperCase();
  if (extension && extension !== document.file?.fileName.toUpperCase()) {
    return extension;
  }
  if (document.file?.mimeType.includes("pdf")) return "PDF";
  if (document.file?.mimeType.includes("word")) return "DOCX";
  return "DOC";
}

function formatDocumentMetadataDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "غير متاح";
  return new Intl.DateTimeFormat("ar", {
    day: "numeric",
    month: "long",
    year: "numeric",
    numberingSystem: "latn",
  }).format(date);
}

function dateInputValue(value: string): string {
  return restoreDocumentDateInputValue(value);
}

function makeDocumentDate(value: string): string {
  if (value.length > 0 && !value.trim()) return " ";
  return parseDocumentDate(value) ?? "";
}

function statusLabel(status: OfficialDocument["status"]): string {
  if (status === "issued") return "صادرة";
  if (status === "archived") return "مؤرشفة";
  return "مسودة";
}

function newTemplateField(index: number): DocumentTemplateField {
  return {
    key: `field_${index + 1}`,
    label: "حقل جديد",
    type: "text",
    required: false,
  };
}

export default function DocumentStudioPage() {
  const routeSearch = useSearch();
  const [, setLocation] = useLocation();
  const downloadOperation = useDocumentProgress();
  const [activeTab, setActiveTab] = useState<StudioTab>(() =>
    workspaceTabFromSearch(window.location.search)
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [pngDownloadQuality, setPngDownloadQuality] =
    useState<PngDownloadQuality>(() => getStoredPngDownloadQuality());
  useEffect(() => {
    if (!previewMode) return;
    // Warm the raster library during idle preview time so the first
    // download click never pays its download/parse cost.
    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(() => preloadHtmlToImage(), {
        timeout: 4000,
      });
    } else {
      timerId = setTimeout(() => preloadHtmlToImage(), 800);
    }
    return () => {
      if (idleId !== undefined && "cancelIdleCallback" in window)
        window.cancelIdleCallback(idleId);
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [previewMode]);
  const [isCreatingDocument, setIsCreatingDocument] = useState(false);
  const { confirmAction, confirmDialog } = useConfirmAction();
  const [creationDialogOpen, setCreationDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importPrintOpen, setImportPrintOpen] = useState(false);
  const [nativePrintOpen, setNativePrintOpen] = useState(false);
  const [pageSetupOpen, setPageSetupOpen] = useState(false);
  const documentCursorRef = useRef(0);
  const documentSelectionRef = useRef<{ from: number; to: number }>({
    from: 0,
    to: 0,
  });
  const documentEditorCommandRef = useRef<
    | ((
        action:
          | "bold"
          | "italic"
          | "underline"
          | "strike"
          | "undo"
          | "redo"
          | "clearFormatting"
          | "insertTable"
          | "insertImage"
          | EditorObjectCommand
      ) => void)
    | null
  >(null);
  const [activeParagraphFormatting, setActiveParagraphFormatting] =
    useState<ParagraphFormatting | null>(null);
  const [activeMarks, setActiveMarks] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [activeImageContext, setActiveImageContext] =
    useState<EditorImageContext | null>(null);
  const [activeTableContext, setActiveTableContext] =
    useState<EditorTableContext | null>(null);
  const documentPageRef = useRef<HTMLDivElement>(null);
  const handledPrintIntentRef = useRef<string | null>(null);
  const hydratedDocumentSnapshotRef = useRef<string | null>(null);
  /**
   * One idempotency key per unsaved draft. Retrying a create (for example
   * after a lost response) reuses the same key so the server returns the
   * document it already created instead of a duplicate. Cleared when a
   * draft is opened or successfully saved.
   */
  const draftCreationKeyRef = useRef<string | null>(null);
  const unsavedDocumentChangesRef = useRef(false);
  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!unsavedDocumentChangesRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, []);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => {
      setIsOnline(false);
      if (unsavedDocumentChangesRef.current) {
        toast.warning(
          "انقطع الاتصال بالخادم. تعديلاتك الحالية محفوظة في هذه الصفحة فقط؛ أعد المحاولة بعد عودة الاتصال."
        );
      }
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  const [search, setSearch] = useState("");
  const [documentStatusFilter, setDocumentStatusFilter] = useState<
    "all" | "draft" | "issued" | "archived"
  >("all");

  const selectWorkspaceTab = (tab: StudioTab) => {
    setActiveTab(tab);
    if (tab === "documents") setDocumentStatusFilter("all");
    if (tab === "archive") setDocumentStatusFilter("archived");
    const params = new URLSearchParams(window.location.search);
    params.delete("status");
    if (tab === "documents") params.delete("tab");
    else params.set("tab", tab);
    const query = params.toString();
    setLocation(query ? `/documents?${query}` : "/documents");
  };

  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(
    null
  );
  const [versionHistoryExpanded, setVersionHistoryExpanded] = useState(false);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const documentId = params.get("document");
    if (documentId) {
      setActiveTab("documents");
      setSelectedDocumentId(documentId);
      setPreviewMode(params.get("edit") !== "1");
    }
    if (params.has("tab")) {
      const nextTab = workspaceTabFromSearch(routeSearch);
      setActiveTab(nextTab);
      if (nextTab === "archive") setDocumentStatusFilter("archived");
    }
    const status = params.get("status");
    if (status === "draft" || status === "issued" || status === "archived") {
      setDocumentStatusFilter(status);
      setActiveTab(status === "archived" ? "archive" : "documents");
    }
  }, [routeSearch]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null
  );
  const [selectedTemplateRevision, setSelectedTemplateRevision] = useState<
    number | null
  >(null);
  const [documentTitle, setDocumentTitle] = useState("");
  const [documentCategory, setDocumentCategory] = useState("general");
  const [documentSubject, setDocumentSubject] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [documentContent, setDocumentContent] = useState(
    EMPTY_DOCUMENT_CONTENT
  );
  const [documentFieldValues, setDocumentFieldValues] = useState<
    Record<string, string>
  >({});
  const [templateValuesApplied, setTemplateValuesApplied] = useState(false);
  const [manualTemplateEditing, setManualTemplateEditing] = useState(false);
  const [documentTypography, setDocumentTypography] =
    useState<DocumentTypographySettings | null>(null);
  const [typographySection, setTypographySection] = useState<
    "document" | "recipient" | "signature" | "header"
  >("document");
  const [creationFieldErrors, setCreationFieldErrors] = useState<{
    title?: string;
    date?: string;
    templateFields?: string[];
  }>({});
  const [creationAdvancedOpen, setCreationAdvancedOpen] = useState(false);

  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [editingTemplateRevision, setEditingTemplateRevision] = useState(1);
  const [templateTitle, setTemplateTitle] = useState("");
  const [templateCategory, setTemplateCategory] = useState("general");
  const [templateDescription, setTemplateDescription] = useState("");
  const [templateContent, setTemplateContent] = useState(
    EMPTY_DOCUMENT_CONTENT
  );
  const [templateFields, setTemplateFields] = useState<DocumentTemplateField[]>(
    []
  );
  const templateImportInputRef = useRef<HTMLInputElement>(null);
  const datePickerRef = useRef<HTMLInputElement>(null);
  const [importingTemplate, setImportingTemplate] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("create") !== "1") return;

    setCreationDialogOpen(true);
    // Consume the one-shot command so refreshing /studio never opens the
    // creation dialog again without an explicit click on the create button.
    url.searchParams.delete("create");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
    setActiveTab("documents");
  }, [routeSearch]);

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const uploadRequested = params.get("upload") === "1";

    if (!uploadRequested) return;

    setActiveTab("documents");
    setImportDialogOpen(true);
    params.delete("upload");

    const query = params.toString();
    setLocation(query ? `/documents?${query}` : "/documents");
  }, [routeSearch, setLocation]);

  const utils = trpc.useUtils();
  const documentsQuery = trpc.documentStudio.listDocuments.useQuery();
  const templatesQuery = trpc.documentStudio.listTemplates.useQuery();
  const contactsQuery = trpc.workspace.contacts.list.useQuery(undefined, {
    enabled: activeTab === "documents" && !previewMode,
    staleTime: 30_000,
  });
  const organizationContext = trpc.organizations.context.useQuery();
  const platformDocumentSettings = trpc.platformDocumentSettings.get.useQuery();

  const documents = documentsQuery.data ?? [];
  const userDocuments = useMemo(
    () => documents.filter(document => !isLegacyStarterDraft(document)),
    [documents]
  );
  const templates = templatesQuery.data ?? [];
  const selectedDocument = useMemo(
    () => userDocuments.find(item => item.id === selectedDocumentId) ?? null,
    [userDocuments, selectedDocumentId]
  );
  useEffect(() => {
    setVersionHistoryExpanded(false);
  }, [selectedDocumentId]);
  const selectedTemplate = useMemo(
    () => templates.find(item => item.id === selectedTemplateId) ?? null,
    [selectedTemplateId, templates]
  );
  const documentVersionsQuery =
    trpc.documentStudio.listDocumentVersions.useQuery(
      { id: selectedDocument?.id ?? "" },
      {
        enabled: Boolean(
          selectedDocument &&
          activeTab !== "templates" &&
          versionHistoryExpanded
        ),
      }
    );
  const importedFileUrlQuery = trpc.documentStudio.getFileUrl.useQuery(
    { id: selectedDocument?.id ?? "" },
    {
      enabled: Boolean(selectedDocument?.file),
      ...signedFileQueryOptions,
    }
  );
  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    if (params.get("print") !== "1") {
      handledPrintIntentRef.current = null;
      return;
    }
    if (handledPrintIntentRef.current === routeSearch) return;

    const documentId = params.get("document");
    if (!documentId || documentsQuery.isLoading) return;

    if (!selectedDocument || selectedDocument.id !== documentId) {
      handledPrintIntentRef.current = routeSearch;
      params.delete("print");
      const query = params.toString();
      window.history.replaceState(
        {},
        "",
        query
          ? `${window.location.pathname}?${query}${window.location.hash}`
          : `${window.location.pathname}${window.location.hash}`
      );
      toast.error("لم يتم العثور على الوثيقة المطلوب طباعتها");
      return;
    }

    if (selectedDocument.file && importedFileUrlQuery.isLoading) return;
    if (selectedDocument.file && !importedFileUrlQuery.data?.url) {
      if (importedFileUrlQuery.isError) {
        handledPrintIntentRef.current = routeSearch;
        params.delete("print");
        const query = params.toString();
        window.history.replaceState(
          {},
          "",
          query
            ? `${window.location.pathname}?${query}${window.location.hash}`
            : `${window.location.pathname}${window.location.hash}`
        );
        toast.error("تعذر تجهيز الملف للطباعة. أعد فتح الوثيقة وحاول مجدداً.");
      }
      return;
    }

    handledPrintIntentRef.current = routeSearch;
    params.delete("print");
    const query = params.toString();
    window.history.replaceState(
      {},
      "",
      query
        ? `${window.location.pathname}?${query}${window.location.hash}`
        : `${window.location.pathname}${window.location.hash}`
    );
    setPreviewMode(false);
    if (selectedDocument.file) setImportPrintOpen(true);
    else setNativePrintOpen(true);
  }, [
    routeSearch,
    documentsQuery.isLoading,
    selectedDocument,
    importedFileUrlQuery.isLoading,
    importedFileUrlQuery.data?.url,
    importedFileUrlQuery.isError,
  ]);
  const documentOrganizationId =
    selectedDocument?.organizationId ??
    organizationContext.data?.organizationId;
  const letterheadSettings = trpc.documentStudio.getLetterheadSettings.useQuery(
    { organizationId: documentOrganizationId },
    { enabled: Boolean(documentOrganizationId) }
  );
  const documentTemplateFields = selectedDocument
    ? selectedDocument.templateFieldsSnapshot
    : (selectedTemplate?.fields ?? []);
  const editingTemplate = useMemo(
    () => templates.find(item => item.id === editingTemplateId) ?? null,
    [editingTemplateId, templates]
  );

  const visibleDocuments = useMemo(() => {
    const source = userDocuments.filter(
      item =>
        documentStatusFilter === "all" || item.status === documentStatusFilter
    );
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return source;
    return source.filter(item =>
      [item.title, item.subject, item.serialCode, item.category]
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedSearch)
    );
  }, [documentStatusFilter, userDocuments, search]);

  const visibleTemplates = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return templates.filter(item => item.isActive);
    return templates.filter(
      item =>
        item.isActive &&
        [item.title, item.category, item.description ?? ""]
          .join(" ")
          .toLocaleLowerCase()
          .includes(normalizedSearch)
    );
  }, [search, templates]);

  useEffect(() => {
    if (!selectedDocument) {
      hydratedDocumentSnapshotRef.current = null;
      return;
    }

    const snapshotKey = `${selectedDocument.id}:${selectedDocument.updatedAt}`;
    if (hydratedDocumentSnapshotRef.current === snapshotKey) return;
    hydratedDocumentSnapshotRef.current = snapshotKey;
    draftCreationKeyRef.current = null;
    unsavedDocumentChangesRef.current = false;

    setDocumentTitle(selectedDocument.title);
    setDocumentCategory(selectedDocument.category);
    setDocumentSubject(
      restoreDocumentNumberInputValue(selectedDocument.subject)
    );
    setDocumentDate(dateInputValue(selectedDocument.documentDate));
    setDocumentContent(selectedDocument.content);
    setDocumentFieldValues(selectedDocument.fieldValues);
    setTemplateValuesApplied(true);
    setManualTemplateEditing(true);
    setSelectedTemplateId(selectedDocument.templateId);
    setSelectedTemplateRevision(selectedDocument.templateRevision);
    setDocumentTypography(selectedDocument.documentTypography ?? null);
    setCreationAdvancedOpen(true);
  }, [selectedDocument]);

  const handleDocumentContentChange = useCallback(
    (content: Record<string, unknown>) => {
      unsavedDocumentChangesRef.current = true;
      setDocumentContent(content);
    },
    []
  );

  const handleEditorCursorChange = useCallback((position: number) => {
    documentCursorRef.current = position;
  }, []);

  const handleEditorSelectionChange = useCallback(
    (range: { from: number; to: number }) => {
      documentSelectionRef.current = range;
    },
    []
  );

  const handleEditorParagraphFormatChange = useCallback(
    (formatting: ParagraphFormatting | null) => {
      setActiveParagraphFormatting(formatting);
    },
    []
  );

  const handleEditorMarksChange = useCallback((marks: ReadonlySet<string>) => {
    setActiveMarks(marks);
  }, []);

  const handleEditorImageContextChange = useCallback(
    (context: EditorImageContext | null) => {
      setActiveImageContext(previous =>
        previous &&
        previous.widthPercent === context?.widthPercent &&
        previous.align === context.align &&
        previous.alt === context.alt &&
        previous.caption === context.caption
          ? previous
          : context
      );
    },
    []
  );

  const handleEditorTableContextChange = useCallback(
    (context: EditorTableContext | null) => {
      setActiveTableContext(previous =>
        previous &&
        context &&
        previous.canMerge === context.canMerge &&
        previous.canSplit === context.canSplit &&
        previous.background === context.background
          ? previous
          : context
      );
    },
    []
  );

  const handleWordObjectCommand = useCallback(
    (command: EditorObjectCommand) => {
      documentEditorCommandRef.current?.(command);
    },
    []
  );

  const handleEditorCommandRegister = useCallback(
    (
      command:
        | ((
            action:
              | "bold"
              | "italic"
              | "underline"
              | "strike"
              | "undo"
              | "redo"
              | "clearFormatting"
              | "insertTable"
              | "insertImage"
              | EditorObjectCommand
          ) => void)
        | null
    ) => {
      documentEditorCommandRef.current = command;
    },
    []
  );

  const handleWordParagraphFormat = useCallback(
    (formatting: ParagraphFormatting) => {
      setDocumentContent(current => {
        const text =
          editablePlainText(current) ??
          (current.type === "legacy-text" && typeof current.text === "string"
            ? current.text
            : "");
        const selection = documentSelectionRef.current;
        const from = Math.min(Math.max(0, selection.from), text.length);
        const to = Math.min(Math.max(from, selection.to), text.length);
        const cursor = Math.min(
          Math.max(0, documentCursorRef.current),
          text.length
        );
        const formatted = formatPlainTextParagraph(
          current,
          text,
          cursor,
          formatting,
          to > from ? { from, to } : undefined
        );
        // Word numbering: toggling a paragraph into/out of an ordered list
        // renumbers following ordered paragraphs in the same run, so markers
        // never show gaps or duplicates.
        if (
          !("listKind" in formatting) ||
          formatted.type !== "doc" ||
          !Array.isArray(formatted.content)
        ) {
          return formatted;
        }
        let counter = 0;
        let changed = false;
        const content = (formatted.content as unknown[]).map(node => {
          if (
            !node ||
            typeof node !== "object" ||
            Array.isArray(node) ||
            (node as { type?: unknown }).type !== "paragraph"
          ) {
            counter = 0;
            return node;
          }
          const record = node as Record<string, unknown>;
          const attrs = {
            ...((record.attrs ?? {}) as Record<string, unknown>),
          };
          if (attrs.listKind === "ordered") {
            counter += 1;
            if (attrs.listStart !== counter) changed = true;
            attrs.listStart = counter;
          } else {
            counter = 0;
            if ("listStart" in attrs) changed = true;
            delete attrs.listStart;
          }
          if (!changed && Object.keys(attrs).length === 0 && !record.attrs)
            return node;
          return Object.keys(attrs).length === 0
            ? { ...record, attrs: undefined }
            : { ...record, attrs };
        });
        return changed ? { ...formatted, content } : formatted;
      });
    },
    []
  );

  const handlePageSetupChange = useCallback(
    (
      pageSetup: DocumentTypographySettings["pageSetup"],
      marginsMm: { top: number; right: number; bottom: number; left: number },
      frame?: PageSetupPanelFrame
    ) => {
      setDocumentTypography(current => ({
        ...(current ?? ({} as DocumentTypographySettings)),
        pageSetup,
        pageMarginTopMm: marginsMm.top,
        pageMarginRightMm: marginsMm.right,
        pageMarginBottomMm: marginsMm.bottom,
        pageMarginLeftMm: marginsMm.left,
        // Per-document page-border overrides; absent fields keep platform values.
        ...(frame
          ? {
              frameStyle: frame.frameStyle,
              framePosition: frame.framePosition,
              frameOffsetTopMm: frame.offsetsMm.top,
              frameOffsetRightMm: frame.offsetsMm.right,
              frameOffsetBottomMm: frame.offsetsMm.bottom,
              frameOffsetLeftMm: frame.offsetsMm.left,
              frameColor: frame.frameColor,
              frameWidthPt: frame.frameWidthPt,
            }
          : {}),
      }));
      setPageSetupOpen(false);
    },
    []
  );
  const handleWordInlineFormat = useCallback(
    (
      action:
        | "bold"
        | "italic"
        | "underline"
        | "strike"
        | "undo"
        | "redo"
        | "clearFormatting"
    ) => {
      documentEditorCommandRef.current?.(action);
    },
    []
  );
  const handleWordInsert = useCallback(
    (action: "insertTable" | "insertImage") => {
      documentEditorCommandRef.current?.(action);
    },
    []
  );

  // Interactive Word ruler: dragging a margin edge updates the document
  // typography margins (same persistence path as the page-setup panel),
  // while indent/tab markers format the active paragraph only.
  const handleRulerMarginChange = useCallback(
    (side: "top" | "right" | "bottom" | "left", valueMm: number) => {
      setDocumentTypography(current => ({
        ...(current ?? ({} as DocumentTypographySettings)),
        [side === "top"
          ? "pageMarginTopMm"
          : side === "right"
            ? "pageMarginRightMm"
            : side === "bottom"
              ? "pageMarginBottomMm"
              : "pageMarginLeftMm"]: valueMm,
      }));
    },
    []
  );

  const handleRulerIndentChange = useCallback(
    (kind: "firstLine" | "hanging" | "left" | "right", valueMm: number) => {
      // Pass exactly one key: formatPlainTextParagraph deletes undefined
      // values, so sending the other indents as undefined would erase them.
      const patch: ParagraphFormatting =
        kind === "firstLine"
          ? { indentFirstLineMm: valueMm }
          : kind === "hanging"
            ? { indentHangingMm: valueMm }
            : kind === "left"
              ? { indentLeftMm: valueMm }
              : { indentRightMm: valueMm };
      handleWordParagraphFormat(patch);
    },
    [handleWordParagraphFormat]
  );

  const handleRulerTabStopsChange = useCallback(
    (
      stops: {
        positionMm: number;
        align: "left" | "center" | "right" | "decimal";
      }[]
    ) => {
      handleWordParagraphFormat({ tabStops: stops });
    },
    [handleWordParagraphFormat]
  );

  const handlePageSetupToggle = useCallback(
    (patch: Partial<NonNullable<DocumentTypographySettings["pageSetup"]>>) => {
      setDocumentTypography(current => {
        const base = (current ?? {}) as DocumentTypographySettings;
        const merged = normalizeDocumentPageSetup(
          base.pageSetup ?? platformDocumentSettings.data?.pageSetup
        );
        return {
          ...base,
          pageSetup: normalizeDocumentPageSetup({ ...merged, ...patch }),
        } as DocumentTypographySettings;
      });
    },
    [platformDocumentSettings.data?.pageSetup]
  );

  const handleTemplateContentChange = useCallback(
    (content: Record<string, unknown>) => setTemplateContent(content),
    []
  );

  const recordDocumentPrintMutation =
    trpc.documentStudio.recordPrint.useMutation({
      onError: notifyDocumentOperationError,
    });

  const createDocumentMutation = trpc.documentStudio.createDocument.useMutation(
    {
      onSuccess: async result => {
        const saved = result.document;
        draftCreationKeyRef.current = null;
        unsavedDocumentChangesRef.current = false;
        await utils.documentStudio.listDocuments.invalidate();
        setSelectedDocumentId(saved.id);
        setSelectedTemplateId(saved.templateId);
        setSelectedTemplateRevision(saved.templateRevision);
        setDocumentTypography(saved.documentTypography ?? null);
        toast.success("تم حفظ الوثيقة");
        if (result.auditLogRecorded === false) {
          toast.warning(
            "حُفظت الوثيقة، لكن تعذر تسجيل العملية في سجل التدقيق."
          );
        }
      },
      onError: notifyDocumentOperationError,
    }
  );

  const updateDocumentMutation = trpc.documentStudio.updateDocument.useMutation(
    {
      onSuccess: async result => {
        const saved = result.document;
        unsavedDocumentChangesRef.current = false;
        await Promise.all([
          utils.documentStudio.listDocuments.invalidate(),
          utils.documentStudio.listDocumentVersions.invalidate({
            id: saved.id,
          }),
        ]);
        setSelectedDocumentId(saved.id);
        setIsCreatingDocument(false);
        setDocumentTitle(saved.title);
        setDocumentCategory(saved.category);
        setDocumentSubject(restoreDocumentNumberInputValue(saved.subject));
        setDocumentDate(dateInputValue(saved.documentDate));
        setDocumentContent(saved.content);
        setDocumentFieldValues(saved.fieldValues);
        setSelectedTemplateId(saved.templateId);
        setSelectedTemplateRevision(saved.templateRevision);
        setDocumentTypography(saved.documentTypography ?? null);
        setTemplateValuesApplied(true);
        setPreviewMode(false);
        toast.success("تم تحديث الوثيقة");
        if (result.auditLogRecorded === false) {
          toast.warning(
            "حُدّثت الوثيقة، لكن تعذر تسجيل العملية في سجل التدقيق."
          );
        }
      },
      onError: notifyDocumentOperationError,
    }
  );

  const restoreDocumentVersionMutation =
    trpc.documentStudio.restoreDocumentVersion.useMutation({
      onSuccess: async saved => {
        await Promise.all([
          utils.documentStudio.listDocuments.invalidate(),
          utils.documentStudio.listDocumentVersions.invalidate({
            id: saved.id,
          }),
        ]);
        setSelectedDocumentId(saved.id);
        setDocumentTitle(saved.title);
        setDocumentCategory(saved.category);
        setDocumentSubject(restoreDocumentNumberInputValue(saved.subject));
        setDocumentDate(dateInputValue(saved.documentDate));
        setDocumentContent(saved.content);
        setDocumentFieldValues(saved.fieldValues);
        setSelectedTemplateId(saved.templateId);
        setSelectedTemplateRevision(saved.templateRevision);
        setDocumentTypography(saved.documentTypography ?? null);
        setTemplateValuesApplied(true);
        toast.success(
          "تمت استعادة النسخة وحفظ الحالة السابقة في سجل الإصدارات"
        );
        if (!saved.auditLogRecorded) {
          toast.warning(
            "تمت الاستعادة، لكن تعذر تسجيل العملية في سجل التدقيق."
          );
        }
      },
      onError: notifyDocumentOperationError,
    });

  const createTemplateMutation = trpc.documentStudio.createTemplate.useMutation(
    {
      onSuccess: async result => {
        await utils.documentStudio.listTemplates.invalidate();
        setEditingTemplateId(result.template.id);
        setEditingTemplateRevision(result.template.revision);
        if (result.auditLogRecorded) {
          toast.success("تم حفظ النموذج");
        } else {
          toast.warning(
            "تم حفظ النموذج، لكن تعذر تسجيل العملية في سجل الحركات"
          );
        }
      },
      onError: notifyDocumentOperationError,
    }
  );

  const updateTemplateMutation = trpc.documentStudio.updateTemplate.useMutation(
    {
      onSuccess: async result => {
        await utils.documentStudio.listTemplates.invalidate();
        setEditingTemplateId(result.template.id);
        setEditingTemplateRevision(result.template.revision);
        if (result.auditLogRecorded) {
          toast.success("تم تحديث النموذج");
        } else {
          toast.warning(
            "تم تحديث النموذج، لكن تعذر تسجيل العملية في سجل الحركات"
          );
        }
      },
      onError: notifyDocumentOperationError,
    }
  );

  const issueDocumentMutation = trpc.documentStudio.issueDocument.useMutation({
    onSuccess: async result => {
      await utils.documentStudio.listDocuments.invalidate();
      setSelectedDocumentId(result.document.id);
      toast.success(
        result.alreadyIssued
          ? `الوثيقة صادرة مسبقاً بالرقم ${result.document.serialCode}`
          : `تم إصدار الوثيقة بالرقم ${result.document.serialCode}`
      );
      if (!result.auditLogRecorded) {
        toast.warning(
          "تم إصدار الوثيقة، لكن تعذر تسجيل العملية في سجل الحركات"
        );
      }
    },
    onError: notifyDocumentOperationError,
  });

  const archiveDocumentMutation =
    trpc.documentStudio.archiveDocument.useMutation({
      onSuccess: async result => {
        await utils.documentStudio.listDocuments.invalidate();
        setSelectedDocumentId(result.document.id);
        setActiveTab("archive");
        toast.success("تم نقل الوثيقة إلى الأرشيف");
        if (!result.auditLogRecorded) {
          toast.warning("تمت الأرشفة، لكن تعذر تسجيل العملية في سجل الحركات");
        }
      },
      onError: notifyDocumentOperationError,
    });

  const deleteDocumentMutation = trpc.documentStudio.deleteDocument.useMutation(
    {
      onSuccess: async result => {
        await utils.documentStudio.listDocuments.invalidate();
        setSelectedDocumentId(null);
        setIsCreatingDocument(false);
        setPreviewMode(false);
        toast.success("تم حذف الوثيقة");
        if (!result.fileCleanupSucceeded) {
          toast.warning("حُذف سجل الوثيقة، لكن تعذر حذف الملف من التخزين.");
        }
        if (!result.auditLogRecorded) {
          toast.warning("تم الحذف، لكن تعذر تسجيل العملية في سجل الحركات.");
        }
      },
      onError: notifyDocumentOperationError,
    }
  );

  const deactivateTemplateMutation =
    trpc.documentStudio.deactivateTemplate.useMutation({
      onSuccess: async result => {
        await utils.documentStudio.listTemplates.invalidate();
        setEditingTemplateId(null);
        if (result.auditLogRecorded) {
          toast.success("تم إيقاف النموذج مع الاحتفاظ بسجلاته");
        } else {
          toast.warning(
            "تم إيقاف النموذج، لكن تعذر تسجيل العملية في سجل الحركات"
          );
        }
      },
      onError: notifyDocumentOperationError,
    });

  function startNewDocument() {
    setIsCreatingDocument(true);
    setSelectedDocumentId(null);
    draftCreationKeyRef.current = null;
    unsavedDocumentChangesRef.current = false;
    setSelectedTemplateId(null);
    setSelectedTemplateRevision(null);
    setPreviewMode(false);
    setDocumentTitle("");
    setDocumentCategory("general");
    setDocumentSubject("");
    setDocumentDate("");
    setDocumentContent(EMPTY_DOCUMENT_CONTENT);
    setDocumentFieldValues({});
    setDocumentTypography(null);
    setTemplateValuesApplied(false);
    setManualTemplateEditing(false);
    setCreationAdvancedOpen(false);
    setActiveTab("documents");
  }

  function useTemplate(template: DocumentTemplate) {
    setIsCreatingDocument(true);
    setSelectedDocumentId(null);
    draftCreationKeyRef.current = null;
    unsavedDocumentChangesRef.current = false;
    setSelectedTemplateId(template.id);
    setSelectedTemplateRevision(template.revision);
    setPreviewMode(false);
    setDocumentTitle(template.title);
    setDocumentCategory(template.category);
    setDocumentSubject("");
    setDocumentDate("");
    setDocumentContent(template.content);
    setDocumentFieldValues(defaultFieldValues(template.fields));
    setDocumentTypography(null);
    setTemplateValuesApplied(false);
    setManualTemplateEditing(false);
    setCreationAdvancedOpen(false);
    setActiveTab("documents");
  }

  const titleFieldError = documentTitle.trim() ? undefined : "أدخل اسم الوثيقة";
  const dateFieldError =
    documentDate.trim() && !parseDocumentDate(documentDate)
      ? "أدخل تاريخاً صالحاً بصيغة سنة/شهر/يوم، أو اترك الحقل فارغاً"
      : undefined;
  const missingTemplateFields = selectedTemplateId
    ? missingRequiredTemplateFields(documentTemplateFields, documentFieldValues)
    : [];
  const missingTemplateFieldKeys = new Set(
    missingTemplateFields.map(field => field.key)
  );

  function saveDocument() {
    const nextErrors: typeof creationFieldErrors = {
      title: titleFieldError,
      date: dateFieldError,
      templateFields: missingTemplateFields.map(field => field.key),
    };
    setCreationFieldErrors(nextErrors);
    if (titleFieldError) {
      toast.error(titleFieldError);
      document.getElementById("document-title")?.focus();
      return;
    }
    const validDate = parseDocumentDate(documentDate);
    if (dateFieldError) {
      toast.error(dateFieldError);
      document.getElementById("document-date")?.focus();
      return;
    }
    if (selectedTemplateId && missingTemplateFields.length > 0) {
      toast.error(
        `أكمل الحقول المطلوبة: ${missingTemplateFields
          .map(field => field.label)
          .join("، ")}`
      );
      setCreationAdvancedOpen(true);
      document
        .getElementById(
          `document-template-field-${missingTemplateFields[0].key}`
        )
        ?.focus();
      return;
    }

    const normalizedFieldValues = normalizeTemplateFieldValues(
      documentTemplateFields,
      documentFieldValues
    );
    const input = {
      title: documentTitle.trim(),
      category: documentCategory,
      subject: makeDocumentNumber(documentSubject),
      content: applyDocumentTemplateVariables(
        contentForSave(
          documentContent,
          normalizedFieldValues,
          Boolean(selectedTemplateId) && !templateValuesApplied
        ),
        getDocumentSystemVariables()
      ),
      fieldValues: withDocumentRecipientLine(
        withDocumentSignatureFields(normalizedFieldValues, {
          rank: documentFieldValues[DOCUMENT_SIGNER_RANK_KEY] ?? "",
          name: documentFieldValues[DOCUMENT_SIGNER_NAME_KEY] ?? "",
          role: documentFieldValues[DOCUMENT_SIGNER_ROLE_KEY] ?? "",
        }),
        documentRecipientLine
      ),
      documentDate:
        documentDate.length > 0 && !documentDate.trim()
          ? " "
          : (validDate ?? undefined),
      templateId: selectedTemplateId,
      templateRevision: selectedTemplateRevision,
      documentTypography,
    };

    if (selectedDocument) {
      updateDocumentMutation.mutate({
        ...input,
        id: selectedDocument.id,
        expectedUpdatedAt: selectedDocument.updatedAt,
      });
    } else {
      draftCreationKeyRef.current ??= crypto.randomUUID();
      createDocumentMutation.mutate({
        ...input,
        creationIdempotencyKey: draftCreationKeyRef.current,
      });
    }
  }

  async function downloadSelectedDocument(
    quality: PngDownloadQuality = getStoredPngDownloadQuality()
  ) {
    if (!selectedDocument) return;
    try {
      if (selectedDocument.file) {
        await downloadOperation.run(options =>
          downloadDocumentFile(
            documentFileUrl(selectedDocument.id),
            selectedDocument.file!.fileName,
            options
          )
        );
        toast.success("بدأ تنزيل الملف المستورد");
        return;
      }
      if (!documentPageRef.current) {
        throw new Error("تعذر العثور على صفحة الوثيقة الحالية");
      }
      const baseName = (selectedDocument.title || "وثيقة")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .trim();
      const page = documentPageRef.current;
      await downloadOperation.run(options =>
        downloadA4PageAsPng(
          page,
          `${baseName || "وثيقة"}.png`,
          options,
          quality
        )
      );
      toast.success("بدأ تنزيل الوثيقة كصورة PNG عالية الجودة");
    } catch (downloadError) {
      if (
        downloadError instanceof DOMException &&
        downloadError.name === "AbortError"
      ) {
        toast.info("أُلغيت عملية التنزيل");
        return;
      }
      toast.error(
        downloadError instanceof Error
          ? downloadError.message
          : "تعذر تنزيل الوثيقة"
      );
    }
  }

  async function shareSelectedDocument() {
    if (!selectedDocument) {
      toast.error("احفظ الوثيقة أولاً قبل مشاركتها");
      return;
    }
    try {
      const result = await shareDocument({
        documentId: selectedDocument.id,
        title: selectedDocument.title,
        text: selectedDocument.subject || selectedDocument.title,
      });
      toast.success(
        result === "copied"
          ? "تم نسخ رابط الوثيقة الآمن"
          : "تم فتح خيارات مشاركة الوثيقة"
      );
    } catch (shareError) {
      if (
        shareError instanceof DOMException &&
        shareError.name === "AbortError"
      ) {
        return;
      }
      toast.error(
        shareError instanceof Error
          ? shareError.message
          : "تعذرت مشاركة الوثيقة"
      );
    }
  }

  function startNewTemplate() {
    setEditingTemplateId(null);
    setEditingTemplateRevision(1);
    setTemplateTitle("");
    setTemplateCategory("general");
    setTemplateDescription("");
    setTemplateContent(EMPTY_DOCUMENT_CONTENT);
    setTemplateFields([]);
  }

  async function importTemplateFromWord(file: File | null) {
    if (!file) return;
    setImportingTemplate(true);
    try {
      const { importDocxTemplate } = await import("./docxTemplateImporter");
      const imported = await importDocxTemplate(file);
      setEditingTemplateId(null);
      setEditingTemplateRevision(1);
      setTemplateTitle(current =>
        current.trim()
          ? current
          : imported.sourceFileName.replace(/\.docx$/iu, "")
      );
      setTemplateContent(imported.content);
      setTemplateFields(imported.fields);
      setTemplateDescription(current =>
        current.trim()
          ? current
          : `تم الاستيراد من ملف Word: ${imported.sourceFileName}`
      );
      toast.success(
        imported.fields.length
          ? `تم استيراد Word واكتشاف ${imported.fields.length} حقلاً متغيراً`
          : "تم استيراد Word؛ لم تُكتشف متغيرات تلقائية"
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "تعذر استيراد ملف Word"
      );
    } finally {
      setImportingTemplate(false);
      if (templateImportInputRef.current) {
        templateImportInputRef.current.value = "";
      }
    }
  }

  function selectTemplate(template: DocumentTemplate) {
    setEditingTemplateId(template.id);
    setEditingTemplateRevision(template.revision);
    setTemplateTitle(template.title);
    setTemplateCategory(template.category);
    setTemplateDescription(template.description ?? "");
    setTemplateContent(template.content);
    setTemplateFields(template.fields);
  }

  function saveTemplate() {
    if (!templateTitle.trim()) {
      toast.error("أدخل اسم النموذج أولاً");
      return;
    }

    const input = {
      title: templateTitle.trim(),
      category: templateCategory,
      description: templateDescription.trim() || null,
      content: templateContent,
      fields: templateFields,
    };

    if (editingTemplateId) {
      updateTemplateMutation.mutate({
        ...input,
        id: editingTemplateId,
        expectedRevision: editingTemplateRevision,
      });
    } else {
      createTemplateMutation.mutate(input);
    }
  }

  function updateTemplateField(
    index: number,
    patch: Partial<DocumentTemplateField>
  ) {
    setTemplateFields(current =>
      current.map((field, fieldIndex) =>
        fieldIndex === index ? { ...field, ...patch } : field
      )
    );
  }

  function updateTemplateFieldOptions(index: number, value: string) {
    const labels = value
      .split(",")
      .map(label => label.trim())
      .filter(Boolean);
    updateTemplateField(index, {
      options: labels.map((label, optionIndex) => ({
        value: `option_${optionIndex + 1}`,
        label,
      })),
    });
  }

  const settings = letterheadSettings.data;
  const organizationName =
    settings?.departmentName ??
    (documentOrganizationId === organizationContext.data?.organizationId
      ? organizationContext.data?.organizationName
      : null) ??
    "";

  function getDocumentSystemVariables(): Record<string, string> {
    const values: Record<string, string> = {
      organization: organizationName,
      date: formatDocumentDate(
        makeDocumentDate(documentDate),
        platformDocumentSettings.data?.documentDateFormat
      ),
      subject: documentSubject.trim(),
      number: makeDocumentNumber(documentSubject),
    };
    if (selectedDocument?.serialCode) {
      values.number = selectedDocument.serialCode;
    }
    return values;
  }

  const documentPreviewContent =
    selectedDocument && selectedDocument.status !== "draft"
      ? applyDocumentTemplateVariables(documentContent, {
          number: selectedDocument.serialCode,
        })
      : selectedTemplateId && !templateValuesApplied
        ? applyDocumentTemplateVariables(
            applyFieldValues(
              documentContent,
              normalizeTemplateFieldValues(
                documentTemplateFields,
                documentFieldValues
              )
            ),
            getDocumentSystemVariables()
          )
        : documentContent;
  const displayedDocumentNumber = resolveDisplayedDocumentNumber(
    documentSubject,
    selectedDocument?.serialCode ?? ""
  );
  const logoUrl = settings?.logoUrl ?? null;
  const documentWatermarkText =
    platformDocumentSettings.data?.watermarkText?.replace(/^وثائقي$/, "") ?? "";
  const dividerColor =
    platformDocumentSettings.data?.headerDividerColor ?? "#334155";
  const isSavingDocument =
    createDocumentMutation.isPending || updateDocumentMutation.isPending;
  const isSavingTemplate =
    createTemplateMutation.isPending || updateTemplateMutation.isPending;
  const canEditDocument =
    activeTab !== "archive" &&
    !isSavingDocument &&
    !issueDocumentMutation.isPending &&
    (!selectedDocument || selectedDocument.status === "draft");
  const isNewDocumentWorkspace = isCreatingDocument && !selectedDocument;
  const canIssueDocuments =
    Boolean(letterheadSettings.data) &&
    (organizationContext.data?.isOwner === true ||
      ["system_admin", "organization_admin", "regional_admin"].includes(
        organizationContext.data?.role ?? ""
      ));
  const hasUnsavedDocumentChanges = selectedDocument
    ? isDocumentFormDirty(selectedDocument, {
        title: documentTitle,
        category: documentCategory,
        subject: documentSubject,
        documentDate,
        content: documentContent,
        fieldValues: documentFieldValues,
        templateId: selectedTemplateId,
        templateRevision: selectedTemplateRevision,
        documentTypography,
      })
    : false;
  const documentRecipientLine = getDocumentRecipientLine(documentFieldValues);
  const documentSignatureFields =
    getDocumentSignatureFields(documentFieldValues);
  const effectiveTypography = documentTypography
    ? documentTypography
    : normalizePlatformDocumentSettings(platformDocumentSettings.data);
  const documentRenderSettings = normalizePlatformDocumentSettings({
    ...platformDocumentSettings.data,
    ...(documentTypography ?? {}),
    ...(documentTypography?.pageSetup
      ? { pageSetup: documentTypography.pageSetup }
      : platformDocumentSettings.data?.pageSetup
        ? { pageSetup: platformDocumentSettings.data.pageSetup }
        : {}),
    ...(documentTypography?.pageMarginTopMm !== undefined
      ? { pageMarginTopMm: documentTypography.pageMarginTopMm }
      : {}),
    ...(documentTypography?.pageMarginRightMm !== undefined
      ? { pageMarginRightMm: documentTypography.pageMarginRightMm }
      : {}),
    ...(documentTypography?.pageMarginBottomMm !== undefined
      ? { pageMarginBottomMm: documentTypography.pageMarginBottomMm }
      : {}),
    ...(documentTypography?.pageMarginLeftMm !== undefined
      ? { pageMarginLeftMm: documentTypography.pageMarginLeftMm }
      : {}),
    // Per-document frame overrides win over the platform frame values.
    ...(documentTypography?.frameStyle !== undefined
      ? { frameStyle: documentTypography.frameStyle }
      : {}),
    ...(documentTypography?.framePosition !== undefined
      ? { framePosition: documentTypography.framePosition }
      : {}),
    ...(documentTypography?.frameOffsetTopMm !== undefined
      ? { frameOffsetTopMm: documentTypography.frameOffsetTopMm }
      : {}),
    ...(documentTypography?.frameOffsetRightMm !== undefined
      ? { frameOffsetRightMm: documentTypography.frameOffsetRightMm }
      : {}),
    ...(documentTypography?.frameOffsetBottomMm !== undefined
      ? { frameOffsetBottomMm: documentTypography.frameOffsetBottomMm }
      : {}),
    ...(documentTypography?.frameOffsetLeftMm !== undefined
      ? { frameOffsetLeftMm: documentTypography.frameOffsetLeftMm }
      : {}),
    ...(documentTypography?.frameColor !== undefined
      ? { frameColor: documentTypography.frameColor }
      : {}),
    ...(documentTypography?.frameWidthPt !== undefined
      ? { frameWidthPt: documentTypography.frameWidthPt }
      : {}),
  } as any);
  const documentPageSetup = normalizeDocumentPageSetup(
    documentTypography?.pageSetup ?? documentRenderSettings.pageSetup
  );
  // prettier-ignore
  const documentFontStyle = {
    fontFamily: effectiveTypography.documentFontFamily,
    fontSize: pointsToCssMillimeters(
      effectiveTypography.documentFontSizePt
    ),
    fontWeight: effectiveTypography.documentFontWeight,
    lineHeight: documentRenderSettings.documentLineSpacing,
    color: effectiveTypography.documentFontColor,
  };
  // prettier-ignore
  const recipientFontStyle = {
    fontFamily: effectiveTypography.recipientFontFamily,
    fontSize: pointsToCssMillimeters(
      effectiveTypography.recipientFontSizePt
    ),
    fontWeight: effectiveTypography.recipientFontWeight,
    lineHeight: documentRenderSettings.documentLineSpacing,
    color: effectiveTypography.recipientFontColor,
  };
  const typographySectionConfig = {
    document: {
      label: "نص الوثيقة",
      family: "documentFontFamily",
      size: "documentFontSizePt",
      weight: "documentFontWeight",
      color: "documentFontColor",
    },
    recipient: {
      label: "الجهة المستلمة",
      family: "recipientFontFamily",
      size: "recipientFontSizePt",
      weight: "recipientFontWeight",
      color: "recipientFontColor",
    },
    signature: {
      label: "التوقيع",
      family: "signatureFontFamily",
      size: "signatureFontSizePt",
      weight: "signatureFontWeight",
      color: "signatureFontColor",
    },
    header: {
      label: "رأس الصفحة",
      family: "headerFontFamily",
      size: "headerFontSizePt",
      weight: "headerFontWeight",
      color: "headerFontColor",
    },
  }[typographySection];
  const updateTypography = (
    key: keyof DocumentTypographySettings,
    value: string | number
  ) => {
    setDocumentTypography(
      current =>
        ({
          ...(current ?? effectiveTypography),
          [key]: value,
        }) as DocumentTypographySettings
    );
  };

  return (
    <div className="document-studio-shell space-y-4" dir="rtl">
      {confirmDialog}
      {downloadOperation.progress ? (
        <DocumentOperationProgress
          progress={downloadOperation.progress}
          onCancel={downloadOperation.cancel}
          cancelLabel="إلغاء التنزيل"
        />
      ) : null}
      {activeTab === "templates" && !selectedDocument ? (
        <div className="document-page-header document-studio-header document-studio-no-print">
          <div className="document-studio-heading">
            <p className="document-section-label mb-1">
              وثائقي · مكتبة النماذج
            </p>
            <h1 className="text-2xl font-bold text-foreground">النماذج</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              إدارة النماذج الرسمية وحقولها دون التأثير في سجل الوثائق.
            </p>
          </div>
          <div className="document-studio-controls">
            <Button
              size="sm"
              variant="outline"
              onClick={() => selectWorkspaceTab("documents")}
            >
              <FolderOpen className="ml-2 h-4 w-4" />
              العودة إلى الوثائق
            </Button>
          </div>
        </div>
      ) : null}

      <>
        <div
          className={`document-studio-workspace-grid grid grid-cols-1 gap-4 ${
            selectedDocument || previewMode || isNewDocumentWorkspace
              ? "xl:grid-cols-1"
              : activeTab === "templates"
                ? "xl:grid-cols-[280px_minmax(0,1fr)]"
                : "xl:grid-cols-1"
          }`}
        >
          {activeTab === "templates" ? (
            <aside className="document-studio-document-list document-studio-no-print space-y-3">
              <Card className="space-y-3 p-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">مكتبة النماذج</h2>
                  <Badge variant="secondary">{visibleTemplates.length}</Badge>
                </div>
                <div className="relative">
                  <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="ابحث في النماذج..."
                    className="pr-9"
                  />
                </div>
                {templatesQuery.isLoading ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    جارٍ تحميل النماذج...
                  </p>
                ) : visibleTemplates.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    لا توجد نماذج مطابقة.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {visibleTemplates.map(template => (
                      <div
                        key={template.id}
                        className={`rounded-lg border p-3 transition-colors ${editingTemplateId === template.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                      >
                        <button
                          type="button"
                          className="w-full text-right"
                          onClick={() => selectTemplate(template)}
                        >
                          <span className="block font-medium">
                            {template.title}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {template.category} · إصدار {template.revision}
                          </span>
                        </button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="mt-2 w-full"
                          onClick={() => useTemplate(template)}
                        >
                          استخدام النموذج
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </aside>
          ) : selectedDocument || isCreatingDocument ? null : (
            <DocumentStudioLibraryDashboard
              documents={userDocuments}
              search={search}
              onSearchChange={setSearch}
              status={documentStatusFilter}
              onStatusChange={status => {
                setDocumentStatusFilter(status);
                setActiveTab(status === "archived" ? "archive" : "documents");
                const params = new URLSearchParams(window.location.search);
                params.delete("tab");
                if (status === "all") params.delete("status");
                else params.set("status", status);
                const query = params.toString();
                setLocation(query ? `/documents?${query}` : "/documents");
              }}
              isLoading={documentsQuery.isLoading}
              isError={documentsQuery.isError}
              onRetry={() => void documentsQuery.refetch()}
              onCreate={() => setCreationDialogOpen(true)}
              onUpload={() => setImportDialogOpen(true)}
              onOpenDocument={document => {
                setIsCreatingDocument(false);
                setSelectedDocumentId(document.id);
                setPreviewMode(true);
                const params = new URLSearchParams(window.location.search);
                params.set("document", document.id);
                params.delete("edit");
                setLocation(`/documents?${params.toString()}`);
              }}
              onEditDocument={document => {
                setIsCreatingDocument(false);
                setSelectedDocumentId(document.id);
                setPreviewMode(false);
                const params = new URLSearchParams(window.location.search);
                params.set("document", document.id);
                params.set("edit", "1");
                setLocation(`/documents?${params.toString()}`);
              }}
            />
          )}

          <main
            className={`document-studio-editor-main min-w-0 space-y-3 ${
              !selectedDocument &&
              !isCreatingDocument &&
              activeTab !== "templates"
                ? "hidden"
                : ""
            }`}
          >
            {activeTab === "templates" ? (
              <Card className="space-y-4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 document-studio-no-print">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {editingTemplateId ? "تعديل النموذج" : "إنشاء نموذج رسمي"}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      احفظ نصاً أساسياً وحقولاً تُملأ عند إنشاء الوثيقة
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <input
                      ref={templateImportInputRef}
                      type="file"
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="hidden"
                      onChange={event =>
                        void importTemplateFromWord(
                          event.target.files?.[0] ?? null
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={importingTemplate}
                      onClick={() => templateImportInputRef.current?.click()}
                    >
                      <FileUp className="ml-2 h-4 w-4" />
                      {importingTemplate
                        ? "جارٍ الاستيراد…"
                        : "استيراد Word كنموذج"}
                    </Button>
                    {editingTemplate ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deactivateTemplateMutation.isPending}
                        onClick={() =>
                          deactivateTemplateMutation.mutate({
                            id: editingTemplate.id,
                            expectedRevision: editingTemplateRevision,
                          })
                        }
                      >
                        <Trash2 className="ml-2 h-4 w-4" />
                        إيقاف النموذج
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      disabled={isSavingTemplate}
                      onClick={saveTemplate}
                    >
                      <Save className="ml-2 h-4 w-4" />
                      حفظ النموذج
                    </Button>
                  </div>
                </div>

                <div
                  className={`grid grid-cols-1 gap-3 md:grid-cols-2 document-studio-no-print ${previewMode ? "hidden" : ""}`}
                >
                  <div className="space-y-1">
                    <label className="text-sm font-medium">اسم النموذج</label>
                    <Input
                      value={templateTitle}
                      onChange={event => setTemplateTitle(event.target.value)}
                      placeholder="مثال: كتاب تكليف"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">التصنيف</label>
                    <select
                      value={templateCategory}
                      onChange={event =>
                        setTemplateCategory(event.target.value)
                      }
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    >
                      {CATEGORIES.map(category => (
                        <option key={category.value} value={category.value}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <label className="text-sm font-medium">وصف النموذج</label>
                    <Textarea
                      value={templateDescription}
                      onChange={event =>
                        setTemplateDescription(event.target.value)
                      }
                      rows={2}
                      placeholder="وصف مختصر لاستخدام النموذج"
                    />
                  </div>
                </div>

                <section
                  className={`space-y-3 document-studio-no-print ${previewMode ? "hidden" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">حقول التعبئة</h3>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setTemplateFields(current => [
                          ...current,
                          newTemplateField(current.length),
                        ])
                      }
                    >
                      <FilePlus2 className="ml-2 h-4 w-4" />
                      إضافة حقل
                    </Button>
                  </div>
                  {templateFields.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                      لا توجد حقول متغيرة. يمكنك إضافة حقول مثل اسم الموظف أو
                      التاريخ أو الجهة.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {templateFields.map((field, index) => (
                        <div
                          key={`template-field-${index}`}
                          className="grid grid-cols-1 gap-3 rounded-[10px] border p-3 md:grid-cols-[1fr_1fr_150px_auto]"
                        >
                          <Input
                            value={field.label}
                            onChange={event =>
                              updateTemplateField(index, {
                                label: event.target.value,
                              })
                            }
                            placeholder="اسم الحقل"
                          />
                          <div className="space-y-1">
                            <Input
                              value={field.key}
                              onChange={event =>
                                updateTemplateField(index, {
                                  key: event.target.value
                                    .toLowerCase()
                                    .replace(/[^a-z0-9_]/g, "_"),
                                })
                              }
                              aria-label={`المفتاح البرمجي للحقل ${index + 1}`}
                              aria-describedby={`template-field-key-hint-${index}`}
                              placeholder="employee_name"
                              dir="auto"
                            />
                            <p
                              id={`template-field-key-hint-${index}`}
                              className="text-xs text-muted-foreground"
                            >
                              المفتاح إنجليزي وتتحول المسافات فيه إلى _؛ أما
                              التسمية والقيم والخيارات فتقبل المسافات.
                            </p>
                          </div>
                          <select
                            value={field.type}
                            onChange={event => {
                              const type = event.target
                                .value as DocumentTemplateFieldType;
                              updateTemplateField(index, {
                                type,
                                options:
                                  type === "select"
                                    ? field.options?.length
                                      ? field.options
                                      : [
                                          { value: "yes", label: "نعم" },
                                          { value: "no", label: "لا" },
                                        ]
                                    : undefined,
                              });
                            }}
                            className="h-10 rounded-md border bg-background px-2 text-sm"
                          >
                            <option value="text">نص</option>
                            <option value="multiline">نص متعدد الأسطر</option>
                            <option value="date">تاريخ</option>
                            <option value="number">رقم</option>
                            <option value="select">قائمة اختيار</option>
                          </select>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-xs">
                              <input
                                type="checkbox"
                                checked={field.required}
                                onChange={event =>
                                  updateTemplateField(index, {
                                    required: event.target.checked,
                                  })
                                }
                              />
                              مطلوب
                            </label>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label="حذف الحقل"
                              onClick={() =>
                                setTemplateFields(current =>
                                  current.filter(
                                    (_, fieldIndex) => fieldIndex !== index
                                  )
                                )
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          {field.type === "select" ? (
                            <Input
                              className="md:col-span-2"
                              aria-label={`خيارات الحقل ${index + 1}`}
                              value={(field.options ?? [])
                                .map(option => option.label)
                                .join(", ")}
                              onChange={event =>
                                updateTemplateFieldOptions(
                                  index,
                                  event.target.value
                                )
                              }
                              placeholder="الخيارات مفصولة بفواصل"
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <ResponsiveA4Preview settings={documentRenderSettings}>
                  <DocumentWatermark
                    logoUrl={logoUrl}
                    watermarkText={
                      platformDocumentSettings.data?.watermarkText ??
                      "وزارة الداخلية"
                    }
                    opacityPercent={
                      platformDocumentSettings.data?.watermarkOpacityPercent ??
                      20
                    }
                    scalePercent={
                      platformDocumentSettings.data?.watermarkScalePercent ??
                      100
                    }
                    textSizePercent={
                      platformDocumentSettings.data?.watermarkTextSizePercent ??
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
                    headerSettings={documentRenderSettings}
                  />
                  <div className="py-6">
                    <DocumentEditor
                      content={templateContent}
                      onChange={handleTemplateContentChange}
                      editable={!previewMode}
                      containerClassName="rounded-none border-0 shadow-none"
                      textStyle={documentFontStyle}
                      placeholder="اكتب نص النموذج واستخدم {{employee_name}} للحقول المخصصة أو {{organization}} و{{date}} و{{number}} و{{subject}} للبيانات التلقائية."
                    />
                  </div>
                  <DocumentSignatureBlock
                    organizationName={organizationName}
                    unitName={settings?.unitName ?? ""}
                    chiefRank={settings?.unitChiefRank ?? ""}
                    chiefName={settings?.unitChiefName ?? ""}
                    settings={documentRenderSettings}
                    signerLine={documentSignatureFields.signerLine}
                    roleLine={documentSignatureFields.roleLine}
                  />
                </ResponsiveA4Preview>
              </Card>
            ) : selectedDocument || isCreatingDocument ? (
              <Card
                className={`document-studio-editor-card document-view-glass-card space-y-4 p-3 pb-24 sm:p-4 sm:pb-4 ${
                  previewMode ? "is-preview-mode" : ""
                } ${previewFullscreen ? "document-view-fullscreen" : ""}`}
              >
                {previewMode && selectedDocument ? (
                  <div
                    className="document-view-topbar document-studio-no-print"
                    dir="rtl"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="document-view-back"
                      onClick={() => {
                        setSelectedDocumentId(null);
                        setPreviewMode(false);
                        setLocation(
                          activeTab === "archive"
                            ? "/documents?tab=archive"
                            : "/documents"
                        );
                      }}
                    >
                      رجوع <span aria-hidden="true">→</span>
                    </Button>
                    <div className="document-view-topbar-title">
                      <FileText className="size-5" aria-hidden="true" />
                      <span>عرض الوثيقة</span>
                    </div>
                    {selectedDocument.file ? (
                      <div className="document-view-topbar-tools">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="document-view-fullscreen-button"
                          onClick={() => setPreviewFullscreen(value => !value)}
                        >
                          <Eye className="size-4" aria-hidden="true" />
                          {previewFullscreen ? "إنهاء التكبير" : "ملء الشاشة"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div
                  className={`document-edit-toolbar document-studio-editor-heading document-view-heading flex flex-col gap-2 document-studio-no-print ${
                    previewMode ? "document-view-heading-preview" : ""
                  }`}
                >
                  <div className="document-edit-heading min-w-0 w-full">
                    <div className="document-edit-title-row flex flex-wrap items-center gap-2">
                      <h2 className="document-edit-title max-w-full break-words text-lg font-semibold">
                        {(!previewMode
                          ? documentTitle.trim()
                          : selectedDocument?.title) ||
                          (activeTab === "archive"
                            ? "معاينة الوثيقة المؤرشفة"
                            : "إعداد وثيقة جديدة")}
                      </h2>
                      <div className="document-edit-status flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={
                            selectedDocument?.status === "issued"
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : selectedDocument?.status === "archived"
                                ? "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                                : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          }
                        >
                          {selectedDocument?.status === "issued"
                            ? "إصدار رسمي"
                            : selectedDocument?.status === "archived"
                              ? "مؤرشفة"
                              : selectedDocument
                                ? "مسودة محفوظة"
                                : "مسودة جديدة"}
                        </Badge>
                        {!previewMode ? (
                          <span
                            role="status"
                            aria-live="polite"
                            className={`document-edit-save-status text-xs ${
                              hasUnsavedDocumentChanges || !selectedDocument
                                ? "text-amber-700 dark:text-amber-300"
                                : "text-muted-foreground"
                            }`}
                          >
                            {isSavingDocument
                              ? "جارٍ الحفظ..."
                              : !selectedDocument
                                ? "لم تُحفظ بعد"
                                : hasUnsavedDocumentChanges
                                  ? "تغييرات غير محفوظة"
                                  : "كل التغييرات محفوظة"}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {!previewMode ? (
                      <div className="document-edit-metadata mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {selectedDocument ? (
                          <>
                            <span>
                              الرقم الرسمي:{" "}
                              <bdi>
                                {selectedDocument.serialCode || "غير صادر"}
                              </bdi>
                            </span>
                            <span>
                              آخر تحديث:{" "}
                              {formatArabicDate(selectedDocument.updatedAt)}
                            </span>
                          </>
                        ) : (
                          <span>
                            احفظ المسودة أولاً؛ يُخصص الرقم الرسمي عند الإصدار.
                          </span>
                        )}
                      </div>
                    ) : null}
                    {previewMode && selectedDocument ? (
                      <div
                        className="document-edit-metadata document-view-metadata"
                        dir="rtl"
                      >
                        <span>
                          النوع:{" "}
                          <b dir="ltr">{documentFileType(selectedDocument)}</b>
                        </span>
                        <i aria-hidden="true">•</i>
                        <span>
                          المعرّف:{" "}
                          <bdi dir="ltr">
                            {selectedDocument.serialCode ||
                              `DOC-${selectedDocument.id.slice(0, 8).toUpperCase()}`}
                          </bdi>
                        </span>
                        <i aria-hidden="true">•</i>
                        <span>
                          آخر تحديث:{" "}
                          <b>
                            {formatDocumentMetadataDate(
                              selectedDocument.updatedAt
                            )}
                          </b>
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div
                    className={`document-edit-actions flex w-full flex-wrap items-center gap-2 ${previewMode ? "hidden" : ""}`}
                    role="group"
                    aria-label="إجراءات تحرير الوثيقة"
                  >
                    {isCreatingDocument && !selectedDocument ? (
                      <p
                        className="w-full rounded-lg bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground"
                        aria-live="polite"
                      >
                        <span className="font-semibold text-foreground">
                          معاينة الإعدادات قبل الإنشاء:
                        </span>{" "}
                        {documentTitle.trim() || "بدون اسم بعد"} ·{" "}
                        {
                          CATEGORIES.find(
                            category => category.value === documentCategory
                          )?.label
                        }
                        {documentSubject.trim()
                          ? ` · رقم: ${documentSubject.trim()}`
                          : " · بدون رقم"}
                        {documentDate.trim()
                          ? ` · تاريخ: ${documentDate.trim()}`
                          : " · بدون تاريخ"}
                        {selectedTemplateId
                          ? " · من نموذج جاهز"
                          : " · وثيقة فارغة"}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      variant="default"
                      className="document-edit-save min-h-11 grow sm:grow-0"
                      onClick={saveDocument}
                      disabled={isSavingDocument || !canEditDocument}
                    >
                      <Save className="size-4" aria-hidden="true" />
                      {isSavingDocument
                        ? "جارٍ الحفظ…"
                        : selectedDocument
                          ? "حفظ الوثيقة"
                          : "إنشاء الوثيقة"}
                    </Button>
                    <span
                      role="status"
                      aria-live="polite"
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-medium ${
                        isOnline
                          ? "text-muted-foreground"
                          : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-2 rounded-full ${
                          isOnline ? "bg-emerald-500" : "bg-destructive"
                        }`}
                      />
                      {isOnline
                        ? "متصل بالخادم"
                        : "غير متصل — التعديلات في الصفحة فقط"}
                    </span>
                    {selectedDocument ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="document-edit-preview min-h-11"
                        onClick={() => setPreviewMode(true)}
                      >
                        <Eye className="size-4" aria-hidden="true" />
                        معاينة الوثيقة
                      </Button>
                    ) : null}
                    {/* Issue/archive/delete live only below the document
                        (preview actions) to avoid duplicated controls. */}
                    <Button
                      type="button"
                      variant="outline"
                      className="document-edit-back min-h-11 shrink-0"
                      onClick={() => {
                        setSelectedDocumentId(null);
                        setIsCreatingDocument(false);
                        setPreviewMode(false);
                        setLocation(
                          activeTab === "archive"
                            ? "/documents?tab=archive"
                            : "/documents"
                        );
                      }}
                    >
                      <ArrowRight className="size-4" aria-hidden="true" />
                      رجوع
                    </Button>
                  </div>
                </div>

                <div
                  className={`document-edit-sections document-studio-editor-fields space-y-4 document-studio-no-print ${
                    previewMode ? "hidden" : ""
                  }`}
                >
                  <section
                    className="document-edit-section document-edit-basic space-y-3 rounded-lg border bg-muted/20 p-3"
                    aria-labelledby="document-basic-heading"
                  >
                    <div className="document-edit-section-heading space-y-1">
                      <h3 id="document-basic-heading" className="font-semibold">
                        ١ · البيانات الأساسية
                      </h3>
                      <p className="document-edit-helper text-xs text-muted-foreground">
                        ابدأ بالاسم والتصنيف والرقم والتاريخ؛ هذه الحقول تُحفظ
                        مع الوثيقة وتظهر في المكتبة والمعاينة.
                      </p>
                    </div>
                    <div className="document-edit-field-grid grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="document-title"
                          className="text-sm font-medium"
                        >
                          اسم الوثيقة{" "}
                          <span className="text-destructive" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <Input
                          id="document-title"
                          required
                          autoComplete="off"
                          aria-invalid={Boolean(creationFieldErrors.title)}
                          aria-describedby={
                            creationFieldErrors.title
                              ? "document-title-error"
                              : undefined
                          }
                          value={documentTitle}
                          onChange={event => {
                            setDocumentTitle(event.target.value);
                            if (event.target.value.trim()) {
                              setCreationFieldErrors(current => ({
                                ...current,
                                title: undefined,
                              }));
                            }
                          }}
                          placeholder="مثال: أمر مهمة رسمية"
                          disabled={!canEditDocument}
                          className="min-h-11"
                        />
                        {creationFieldErrors.title ? (
                          <p
                            id="document-title-error"
                            role="alert"
                            className="text-xs font-medium text-destructive"
                          >
                            {creationFieldErrors.title}
                          </p>
                        ) : null}
                      </div>
                      <div className="space-y-1 md:col-span-2">
                        <span
                          id="document-category-label"
                          className="text-sm font-medium"
                        >
                          نوع الوثيقة
                        </span>
                        <select
                          id="document-category"
                          aria-labelledby="document-category-label"
                          value={documentCategory}
                          onChange={event =>
                            setDocumentCategory(event.target.value)
                          }
                          disabled={!canEditDocument}
                          style={{
                            position: "absolute",
                            width: 1,
                            height: 1,
                            margin: -1,
                            padding: 0,
                            overflow: "hidden",
                            clipPath: "inset(50%)",
                            whiteSpace: "nowrap",
                            border: 0,
                          }}
                          tabIndex={-1}
                        >
                          {CATEGORIES.map(category => (
                            <option key={category.value} value={category.value}>
                              {category.label}
                            </option>
                          ))}
                        </select>
                        <div
                          role="radiogroup"
                          aria-labelledby="document-category-label"
                          className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2"
                        >
                          {CATEGORIES.map(category => {
                            const isActive =
                              documentCategory === category.value;
                            const CategoryIcon =
                              category.value === "correspondence"
                                ? Send
                                : category.value === "personnel"
                                  ? FileText
                                  : category.value === "administrative"
                                    ? Building2
                                    : FolderOpen;
                            return (
                              <button
                                key={category.value}
                                type="button"
                                role="radio"
                                aria-checked={isActive}
                                disabled={!canEditDocument}
                                onClick={() =>
                                  setDocumentCategory(category.value)
                                }
                                className={`flex min-h-11 flex-col items-start gap-1.5 rounded-xl border p-3 text-right transition-colors disabled:opacity-60 ${
                                  isActive
                                    ? "border-primary bg-primary/10 ring-1 ring-primary"
                                    : "border-border bg-background hover:border-primary/50 hover:bg-muted/50"
                                }`}
                              >
                                <span className="flex w-full items-center justify-between gap-1.5">
                                  <CategoryIcon
                                    className={`size-5 shrink-0 ${isActive ? "text-primary" : "text-muted-foreground"}`}
                                    aria-hidden="true"
                                  />
                                  {isActive ? (
                                    <Check
                                      className="size-4 shrink-0 text-primary"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <span
                                      aria-hidden="true"
                                      className="size-4 shrink-0"
                                    />
                                  )}
                                </span>
                                <span className="block w-full text-sm font-semibold leading-5 [overflow-wrap:anywhere]">
                                  {category.label}
                                </span>
                                <span className="text-[11px] leading-4 text-muted-foreground">
                                  {category.description}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="document-number"
                          className="text-sm font-medium"
                        >
                          الرقم
                        </label>
                        <Input
                          id="document-number"
                          value={documentSubject}
                          onChange={event =>
                            setDocumentSubject(event.target.value)
                          }
                          placeholder="أدخل الرقم"
                          disabled={!canEditDocument}
                          className="min-h-11"
                          autoComplete="off"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="document-date"
                          className="text-sm font-medium"
                        >
                          التاريخ{" "}
                          <span className="text-xs text-muted-foreground">
                            (اختياري)
                          </span>
                        </label>
                        <div className="relative">
                          <Input
                            id="document-date"
                            type="text"
                            inputMode="text"
                            value={documentDate}
                            onChange={event =>
                              setDocumentDate(event.target.value)
                            }
                            placeholder="  /  /2026 أو 2026/11/24 (اختياري)"
                            disabled={!canEditDocument}
                            className="pe-12"
                            aria-label="التاريخ الاختياري"
                            aria-describedby="document-date-hint"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="اختيار التاريخ من التقويم"
                            disabled={!canEditDocument}
                            className="absolute end-1 top-1/2 size-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              const picker = datePickerRef.current;
                              if (!picker) return;
                              if (typeof picker.showPicker === "function")
                                picker.showPicker();
                              else picker.click();
                            }}
                          >
                            <CalendarDays className="size-4" />
                          </Button>
                          <input
                            ref={datePickerRef}
                            type="date"
                            tabIndex={-1}
                            disabled={!canEditDocument}
                            aria-hidden="true"
                            value={documentDatePickerValue(documentDate)}
                            onChange={event =>
                              setDocumentDate(event.target.value)
                            }
                            className="pointer-events-none absolute size-px opacity-0"
                          />
                        </div>
                        {(creationFieldErrors.date ?? dateFieldError) ? (
                          <p
                            id="document-date-error"
                            role="alert"
                            className="text-xs font-medium text-destructive"
                          >
                            {creationFieldErrors.date ?? dateFieldError}
                          </p>
                        ) : null}
                        <p
                          id="document-date-hint"
                          className="document-edit-helper text-xs text-muted-foreground"
                        >
                          يمكنك كتابة / /2026 لترك اليوم والشهر فارغين وتعبئتهما
                          لاحقًا بالقلم، أو اترك الحقل فارغًا لإخفاء التاريخ.
                        </p>
                      </div>
                    </div>
                  </section>

                  <div className="rounded-xl border bg-muted/20">
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-right"
                      aria-expanded={creationAdvancedOpen}
                      aria-controls="document-creation-advanced"
                      onClick={() =>
                        setCreationAdvancedOpen(current => !current)
                      }
                    >
                      <span className="flex items-center gap-2">
                        <Settings2
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-semibold">
                            خيارات متقدمة: التنسيق والجهة والتوقيع
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            تُترك افتراضيًا وتُفتح عند الحاجة — لا تؤثر على
                            البيانات الأساسية أعلاه.
                          </span>
                        </span>
                      </span>
                      <ChevronDown
                        className={`size-5 shrink-0 text-muted-foreground transition-transform ${creationAdvancedOpen ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    <div
                      id="document-creation-advanced"
                      className={
                        creationAdvancedOpen ? "space-y-4 p-3 pt-0" : "hidden"
                      }
                    >
                      <section
                        className="document-edit-section document-edit-formatting rounded-lg border bg-muted/20 p-3"
                        aria-labelledby="document-formatting-heading"
                      >
                        <div className="document-edit-section-heading flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3
                              id="document-formatting-heading"
                              className="font-semibold"
                            >
                              ٢ · تنسيق هذه الوثيقة
                            </h3>
                            <p
                              id="document-typography-hint"
                              className="document-edit-helper text-xs text-muted-foreground"
                            >
                              عند الإيقاف تستخدم الوثيقة إعدادات المنصة العامة.
                            </p>
                          </div>
                          <div className="document-edit-formatting-toggle flex min-h-11 items-center gap-3">
                            <label
                              htmlFor="document-typography-enabled"
                              className="text-sm font-medium"
                            >
                              تخصيص التنسيق
                            </label>
                            <Switch
                              id="document-typography-enabled"
                              dir="ltr"
                              className="min-h-0 shrink-0"
                              aria-describedby="document-typography-hint"
                              aria-controls="document-typography-fields"
                              checked={documentTypography !== null}
                              disabled={!canEditDocument}
                              onCheckedChange={checked =>
                                setDocumentTypography(
                                  checked ? effectiveTypography : null
                                )
                              }
                            />
                          </div>
                        </div>
                        {documentTypography ? (
                          <div
                            id="document-typography-fields"
                            className="document-edit-field-grid mt-3 grid grid-cols-1 gap-3 md:grid-cols-2"
                          >
                            <div className="space-y-1 md:col-span-2">
                              <label
                                htmlFor="document-typography-section"
                                className="text-sm font-medium"
                              >
                                القسم
                              </label>
                              <select
                                id="document-typography-section"
                                value={typographySection}
                                onChange={event =>
                                  setTypographySection(
                                    event.target
                                      .value as typeof typographySection
                                  )
                                }
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                disabled={!canEditDocument}
                              >
                                <option value="document">نص الوثيقة</option>
                                <option value="recipient">
                                  الجهة المستلمة
                                </option>
                                <option value="signature">التوقيع</option>
                                <option value="header">رأس الصفحة</option>
                              </select>
                            </div>
                            {typographySection === "document" ? (
                              <div className="space-y-1 md:col-span-2">
                                <label
                                  className="text-sm font-medium"
                                  htmlFor="document-line-spacing"
                                >
                                  تباعد الأسطر لهذه الوثيقة
                                </label>
                                <select
                                  id="document-line-spacing"
                                  value={
                                    documentRenderSettings.documentLineSpacing
                                  }
                                  onChange={event =>
                                    updateTypography(
                                      "documentLineSpacing",
                                      Number(event.target.value)
                                    )
                                  }
                                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                  disabled={!canEditDocument}
                                >
                                  {DOCUMENT_LINE_SPACING_OPTIONS.map(
                                    spacing => (
                                      <option key={spacing} value={spacing}>
                                        {spacing === 1
                                          ? "مفرد (1.0)"
                                          : spacing === 1.15
                                            ? "افتراضي (1.15)"
                                            : spacing === 1.5
                                              ? "1.5 سطر"
                                              : spacing === 2
                                                ? "مزدوج (2.0)"
                                                : String(spacing) + " سطر"}
                                      </option>
                                    )
                                  )}
                                </select>
                                <p className="text-xs text-muted-foreground">
                                  يطبق على هذه الوثيقة فقط، ولا يغيّر التباعد
                                  الافتراضي في إعدادات المنصة.
                                </p>
                              </div>
                            ) : null}
                            <div className="space-y-1">
                              <label
                                htmlFor="document-typography-family"
                                className="text-sm font-medium"
                              >
                                نوع الخط — {typographySectionConfig.label}
                              </label>
                              <select
                                id="document-typography-family"
                                value={
                                  documentTypography[
                                    typographySectionConfig.family as keyof DocumentTypographySettings
                                  ] as string
                                }
                                onChange={event =>
                                  updateTypography(
                                    typographySectionConfig.family as keyof DocumentTypographySettings,
                                    event.target.value
                                  )
                                }
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                disabled={!canEditDocument}
                              >
                                {[
                                  "Amiri",
                                  "Aref Ruqaa",
                                  "IBM Plex Sans Arabic",
                                  "Noto Naskh Arabic",
                                  "Cairo",
                                  "Arial",
                                  "Tahoma",
                                  "Traditional Arabic",
                                  "Times New Roman",
                                ].map(font => (
                                  <option key={font} value={font}>
                                    {font === "Aref Ruqaa"
                                      ? "Aref Ruqaa — خط الرقعة"
                                      : font === "Amiri"
                                        ? "Amiri — خط النسخ"
                                        : font === "Noto Naskh Arabic"
                                          ? "Noto Naskh Arabic — نسخ حديث"
                                          : font}
                                  </option>
                                ))}
                              </select>
                              <p className="text-xs text-muted-foreground">
                                الخطوط العربية مضمّنة؛ الخطوط الأخرى حسب جهازك.
                              </p>
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor="document-typography-size"
                                className="text-sm font-medium"
                              >
                                حجم الخط (نقطة)
                              </label>
                              <Input
                                id="document-typography-size"
                                type="number"
                                min={8}
                                max={72}
                                value={
                                  documentTypography[
                                    typographySectionConfig.size as keyof DocumentTypographySettings
                                  ] as number
                                }
                                onChange={event =>
                                  updateTypography(
                                    typographySectionConfig.size as keyof DocumentTypographySettings,
                                    Number(event.target.value)
                                  )
                                }
                                disabled={!canEditDocument}
                              />
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor="document-typography-weight"
                                className="text-sm font-medium"
                              >
                                سماكة الخط
                              </label>
                              <select
                                id="document-typography-weight"
                                value={
                                  documentTypography[
                                    typographySectionConfig.weight as keyof DocumentTypographySettings
                                  ] as number
                                }
                                onChange={event =>
                                  updateTypography(
                                    typographySectionConfig.weight as keyof DocumentTypographySettings,
                                    Number(event.target.value)
                                  )
                                }
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                disabled={!canEditDocument}
                              >
                                <option value={400}>عادي</option>
                                <option value={500}>متوسط</option>
                                <option value={600}>شبه عريض</option>
                                <option value={700}>عريض</option>
                                <option value={800}>عريض جدًا</option>
                              </select>
                            </div>
                            <div className="space-y-1">
                              <DocumentColorControl
                                id="document-typography-color"
                                value={
                                  documentTypography[
                                    typographySectionConfig.color as keyof DocumentTypographySettings
                                  ] as string
                                }
                                onChange={value =>
                                  updateTypography(
                                    typographySectionConfig.color as keyof DocumentTypographySettings,
                                    value
                                  )
                                }
                                disabled={!canEditDocument}
                              />
                            </div>
                          </div>
                        ) : null}
                      </section>

                      <section
                        className="document-edit-section document-edit-recipient space-y-3 rounded-lg border bg-muted/20 p-3"
                        aria-labelledby="document-recipient-heading"
                      >
                        <div className="document-edit-section-heading space-y-1">
                          <h3
                            id="document-recipient-heading"
                            className="font-semibold"
                          >
                            ٣ · الجهة المستلمة والتوقيع
                          </h3>
                          <p
                            id="document-recipient-hint"
                            className="document-edit-helper text-xs text-muted-foreground"
                          >
                            اكتب الجهة أو اختر جهة اتصال محفوظة. ويمكنك أيضاً
                            تخصيص توقيع هذه الوثيقة بالأسفل؛ وترك الحقول فارغة
                            يعني استخدام توقيع المنصة الافتراضي.
                          </p>
                        </div>
                        <div className="document-edit-recipient-fields grid grid-cols-1 gap-3">
                          <div className="space-y-1">
                            <label
                              htmlFor="document-recipient-line"
                              className="text-sm font-medium"
                            >
                              الجهة المستلمة / التوجيه
                            </label>
                            <Input
                              id="document-recipient-line"
                              aria-describedby="document-recipient-hint"
                              value={documentRecipientLine}
                              onChange={event =>
                                setDocumentFieldValues(current => ({
                                  ...current,
                                  [DOCUMENT_RECIPIENT_LINE_KEY]:
                                    event.target.value,
                                }))
                              }
                              placeholder={
                                DEFAULT_DOCUMENT_RECIPIENT_PLACEHOLDER
                              }
                              disabled={!canEditDocument}
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor="document-recipient-contact"
                              className="text-sm font-medium"
                            >
                              اختيار من جهات الاتصال
                            </label>
                            <select
                              id="document-recipient-contact"
                              aria-label="اختيار جهة مستلمة من جهات الاتصال"
                              aria-describedby="document-recipient-contact-hint"
                              className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground disabled:opacity-60"
                              value=""
                              disabled={
                                !canEditDocument ||
                                contactsQuery.isLoading ||
                                !(contactsQuery.data?.length ?? 0)
                              }
                              onChange={event => {
                                const contact = contactsQuery.data?.find(
                                  item => item.id === event.target.value
                                );
                                if (!contact) return;
                                const prefix =
                                  /^(إلى|الى)\s*/.exec(
                                    documentRecipientLine
                                  )?.[0] ??
                                  (documentRecipientLine.trim() ? "" : "إلى ");
                                const recipient =
                                  contact.organization?.trim() || contact.name;
                                setDocumentFieldValues(current => ({
                                  ...current,
                                  [DOCUMENT_RECIPIENT_LINE_KEY]: `${prefix}${recipient}`,
                                }));
                              }}
                            >
                              <option value="">
                                {contactsQuery.isLoading
                                  ? "جارٍ تحميل جهات الاتصال..."
                                  : contactsQuery.isError
                                    ? "تعذر تحميل جهات الاتصال"
                                    : contactsQuery.data?.length
                                      ? "اختر جهة من جهات الاتصال"
                                      : "لا توجد جهات اتصال محفوظة"}
                              </option>
                              {(contactsQuery.data ?? []).map(contact => (
                                <option key={contact.id} value={contact.id}>
                                  {contact.name}
                                  {contact.organization
                                    ? ` — ${contact.organization}`
                                    : ""}
                                </option>
                              ))}
                            </select>
                            <p
                              id="document-recipient-contact-hint"
                              className="document-edit-helper text-xs text-muted-foreground"
                            >
                              {contactsQuery.isError
                                ? "يمكنك كتابة الجهة يدوياً الآن."
                                : "اختيار جهة يملأ حقل التوجيه؛ ويمكنك تعديله."}
                            </p>
                          </div>
                        </div>
                        <div className="document-edit-signer-fields grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label
                              htmlFor="document-signer-rank"
                              className="text-sm font-medium"
                            >
                              رتبة الموقّع
                            </label>
                            <Input
                              id="document-signer-rank"
                              aria-describedby="document-signer-hint"
                              value={
                                documentFieldValues[DOCUMENT_SIGNER_RANK_KEY] ??
                                ""
                              }
                              onChange={event =>
                                setDocumentFieldValues(current => ({
                                  ...current,
                                  [DOCUMENT_SIGNER_RANK_KEY]:
                                    event.target.value,
                                }))
                              }
                              placeholder="مثال: عميد"
                              disabled={!canEditDocument}
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor="document-signer-name"
                              className="text-sm font-medium"
                            >
                              اسم الموقّع
                            </label>
                            <Input
                              id="document-signer-name"
                              aria-describedby="document-signer-hint"
                              value={
                                documentFieldValues[DOCUMENT_SIGNER_NAME_KEY] ??
                                ""
                              }
                              onChange={event =>
                                setDocumentFieldValues(current => ({
                                  ...current,
                                  [DOCUMENT_SIGNER_NAME_KEY]:
                                    event.target.value,
                                }))
                              }
                              placeholder="مثال: سارة أحمد"
                              disabled={!canEditDocument}
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-2">
                            <label
                              htmlFor="document-signer-role"
                              className="text-sm font-medium"
                            >
                              صفة الموقّع / الجهة
                            </label>
                            <Input
                              id="document-signer-role"
                              aria-describedby="document-signer-hint"
                              value={
                                documentFieldValues[DOCUMENT_SIGNER_ROLE_KEY] ??
                                ""
                              }
                              onChange={event =>
                                setDocumentFieldValues(current => ({
                                  ...current,
                                  [DOCUMENT_SIGNER_ROLE_KEY]:
                                    event.target.value,
                                }))
                              }
                              placeholder="مثال: رئيس قسم شرطة الشهباء"
                              disabled={!canEditDocument}
                            />
                            <p
                              id="document-signer-hint"
                              className="document-edit-helper text-xs text-muted-foreground"
                            >
                              تُحفظ هذه القيم مع هذه الوثيقة فقط وتظهر في
                              المعاينة والطباعة؛ وتركها فارغة يُبقي توقيع المنصة
                              الافتراضي.
                            </p>
                          </div>
                        </div>
                      </section>

                      {documentTemplateFields.length > 0 && !previewMode ? (
                        <section
                          className="document-edit-section document-edit-template-fields space-y-3 rounded-lg border bg-muted/20 p-3 document-studio-no-print"
                          aria-labelledby="document-template-fields-heading"
                        >
                          <div className="document-edit-section-heading flex flex-wrap items-center justify-between gap-2">
                            <h3
                              id="document-template-fields-heading"
                              className="font-semibold"
                            >
                              ٤ · بيانات النموذج
                            </h3>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canEditDocument}
                              onClick={() => {
                                setDocumentContent(current =>
                                  applyDocumentTemplateVariables(
                                    applyFieldValues(
                                      current,
                                      documentFieldValues
                                    ),
                                    getDocumentSystemVariables()
                                  )
                                );
                                setTemplateValuesApplied(true);
                              }}
                            >
                              تطبيق البيانات في النص
                            </Button>
                          </div>
                          <p className="document-edit-helper text-xs text-muted-foreground">
                            التطبيق يستبدل المفاتيح الموجودة فقط؛ لتغيير قيمة
                            مستبدلة، أعد إدراج مفتاحها ثم طبّق البيانات.
                          </p>
                          <div className="document-edit-field-grid grid grid-cols-1 gap-3 md:grid-cols-2">
                            {documentTemplateFields.map(field => (
                              <div key={field.key} className="space-y-1">
                                <label
                                  htmlFor={`document-template-field-${field.key}`}
                                  className="text-sm font-medium"
                                >
                                  {field.label}
                                  {field.required ? " *" : ""}
                                </label>
                                {missingTemplateFieldKeys.has(field.key) ? (
                                  <p
                                    id={`document-template-field-${field.key}-error`}
                                    role="alert"
                                    className="text-xs font-medium text-destructive"
                                  >
                                    هذا الحقل مطلوب لإكمال النموذج
                                  </p>
                                ) : null}
                                {field.type === "multiline" ? (
                                  <Textarea
                                    id={`document-template-field-${field.key}`}
                                    required={field.required}
                                    rows={3}
                                    value={documentFieldValues[field.key] ?? ""}
                                    onChange={event => {
                                      setDocumentFieldValues(current => ({
                                        ...current,
                                        [field.key]: event.target.value,
                                      }));
                                      setTemplateValuesApplied(false);
                                    }}
                                    disabled={!canEditDocument}
                                  />
                                ) : field.type === "select" ? (
                                  <select
                                    id={`document-template-field-${field.key}`}
                                    required={field.required}
                                    value={
                                      normalizeTemplateFieldValues(
                                        [field],
                                        documentFieldValues
                                      )[field.key] ?? ""
                                    }
                                    onChange={event => {
                                      setDocumentFieldValues(current => ({
                                        ...current,
                                        [field.key]: event.target.value,
                                      }));
                                      setTemplateValuesApplied(false);
                                    }}
                                    disabled={!canEditDocument}
                                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                  >
                                    <option value="">اختر...</option>
                                    {(field.options ?? []).map(option => (
                                      <option
                                        key={option.value}
                                        value={option.label}
                                      >
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <Input
                                    id={`document-template-field-${field.key}`}
                                    required={field.required}
                                    type="text"
                                    inputMode="text"
                                    value={documentFieldValues[field.key] ?? ""}
                                    onChange={event => {
                                      setDocumentFieldValues(current => ({
                                        ...current,
                                        [field.key]: event.target.value,
                                      }));
                                      setTemplateValuesApplied(false);
                                    }}
                                    disabled={!canEditDocument}
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      ) : null}
                    </div>
                  </div>
                </div>

                {selectedDocument?.file ? (
                  <section className="document-studio-imported-preview document-view-preview-panel space-y-3 rounded-lg border p-3">
                    <div>
                      <h3 className="font-semibold">الملف المستورد</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {selectedDocument.file.fileName} · الأصل محفوظ دون تغيير
                      </p>
                    </div>
                    {importedFileUrlQuery.isLoading ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        جارٍ تجهيز معاينة الملف...
                      </p>
                    ) : importedFileUrlQuery.data?.url ? (
                      <FilePreview
                        url={importedFileUrlQuery.data.url}
                        fileName={selectedDocument.file.fileName}
                        mimeType={selectedDocument.file.mimeType}
                        documentId={selectedDocument.id}
                      />
                    ) : (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        تعذر تجهيز معاينة الملف. أعد فتح الوثيقة.
                      </p>
                    )}
                  </section>
                ) : (
                  <div className="document-view-preview-panel">
                    {selectedTemplateId &&
                    documentTemplateFields.length > 0 &&
                    !previewMode ? (
                      <div className="document-studio-no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3">
                        <p className="text-xs text-muted-foreground">
                          تُنشأ الوثيقة من بيانات النموذج. التحرير اليدوي
                          اختياري.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!manualTemplateEditing) {
                              setDocumentContent(current =>
                                applyDocumentTemplateVariables(
                                  applyFieldValues(
                                    current,
                                    documentFieldValues
                                  ),
                                  getDocumentSystemVariables()
                                )
                              );
                              setTemplateValuesApplied(true);
                              setManualTemplateEditing(true);
                            } else {
                              setManualTemplateEditing(false);
                            }
                          }}
                        >
                          {manualTemplateEditing
                            ? "إيقاف التحرير اليدوي"
                            : "تحرير النص يدوياً (اختياري)"}
                        </Button>
                      </div>
                    ) : null}
                    <div className="mb-3 space-y-3">
                      <WordToolbar
                        editable={
                          canEditDocument &&
                          !previewMode &&
                          (!selectedTemplateId || manualTemplateEditing)
                        }
                        paragraphFormatting={activeParagraphFormatting}
                        onParagraphFormat={handleWordParagraphFormat}
                        onInlineFormat={handleWordInlineFormat}
                        onInsert={handleWordInsert}
                        activeMarks={activeMarks}
                        imageContext={activeImageContext}
                        tableContext={activeTableContext}
                        onObjectCommand={handleWordObjectCommand}
                        defaultFontSizePt={
                          documentRenderSettings.documentFontSizePt
                        }
                        defaultFontFamily={
                          documentRenderSettings.documentFontFamily
                        }
                        showRuler={documentPageSetup.showRuler}
                        onToggleRuler={() =>
                          handlePageSetupToggle({
                            showRuler: !documentPageSetup.showRuler,
                          })
                        }
                        showGrid={documentPageSetup.showGrid}
                        onToggleGrid={() =>
                          handlePageSetupToggle({
                            showGrid: !documentPageSetup.showGrid,
                          })
                        }
                        onPrint={() => setNativePrintOpen(true)}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setPageSetupOpen(open => !open)}
                          aria-expanded={pageSetupOpen}
                          aria-controls="document-page-setup-panel"
                        >
                          <Settings2 className="ml-2 size-4" />
                          إعداد الصفحة (Word)
                        </Button>
                        <span className="text-xs text-muted-foreground">
                          {documentPageSetup.pageSize} ·{" "}
                          {documentPageSetup.orientation === "landscape"
                            ? "أفقي"
                            : "عمودي"}
                          {" · "}الهوامش:{" "}
                          {documentRenderSettings.pageMarginTopMm}/
                          {documentRenderSettings.pageMarginRightMm}/
                          {documentRenderSettings.pageMarginBottomMm}/
                          {documentRenderSettings.pageMarginLeftMm} مم
                        </span>
                      </div>
                      {pageSetupOpen ? (
                        <div id="document-page-setup-panel">
                          <PageSetupPanel
                            settings={documentRenderSettings}
                            onChange={handlePageSetupChange}
                          />
                        </div>
                      ) : null}
                    </div>
                    <ResponsiveA4Preview
                      pageRef={documentPageRef}
                      settings={documentRenderSettings}
                      showControls
                      showRuler={documentPageSetup.showRuler}
                      showGrid={documentPageSetup.showGrid}
                      rulerInteractive={
                        canEditDocument &&
                        !previewMode &&
                        (!selectedTemplateId || manualTemplateEditing)
                      }
                      onRulerMarginChange={handleRulerMarginChange}
                      rulerTabStops={activeParagraphFormatting?.tabStops ?? []}
                      onRulerTabStopsChange={handleRulerTabStopsChange}
                      rulerIndentsMm={{
                        firstLineMm:
                          activeParagraphFormatting?.indentFirstLineMm ?? 0,
                        hangingMm:
                          activeParagraphFormatting?.indentHangingMm ?? 0,
                        leftMm: activeParagraphFormatting?.indentLeftMm ?? 0,
                        rightMm: activeParagraphFormatting?.indentRightMm ?? 0,
                      }}
                      onRulerIndentChange={handleRulerIndentChange}
                    >
                      <DocumentWatermark
                        logoUrl={logoUrl}
                        watermarkText={documentWatermarkText}
                        opacityPercent={
                          platformDocumentSettings.data
                            ?.watermarkOpacityPercent ?? 20
                        }
                        scalePercent={
                          platformDocumentSettings.data
                            ?.watermarkScalePercent ?? 100
                        }
                        textSizePercent={
                          platformDocumentSettings.data
                            ?.watermarkTextSizePercent ??
                          platformDocumentSettings.data
                            ?.watermarkScalePercent ??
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
                        headerSettings={documentRenderSettings}
                        serial={displayedDocumentNumber || undefined}
                        date={formatDocumentDate(
                          makeDocumentDate(documentDate),
                          platformDocumentSettings.data?.documentDateFormat
                        )}
                      />
                      <div
                        data-testid="document-body-flow"
                        data-document-line-spacing={
                          documentRenderSettings.documentLineSpacing
                        }
                        style={documentLineBoxStyle(
                          documentRenderSettings.documentLineSpacing
                        )}
                      >
                        {documentRecipientLine ? (
                          <p
                            className="text-center"
                            data-testid="document-recipient-line"
                            style={{
                              ...recipientFontStyle,
                              ...documentParagraphStyle(
                                documentRenderSettings.documentLineSpacing
                              ),
                            }}
                          >
                            {documentRecipientLine}
                          </p>
                        ) : null}
                        <DocumentEditor
                          content={documentPreviewContent}
                          onChange={handleDocumentContentChange}
                          onCursorChange={handleEditorCursorChange}
                          onSelectionChange={handleEditorSelectionChange}
                          onParagraphFormatChange={
                            handleEditorParagraphFormatChange
                          }
                          onMarksChange={handleEditorMarksChange}
                          onImageContextChange={handleEditorImageContextChange}
                          onTableContextChange={handleEditorTableContextChange}
                          onCommandRegister={handleEditorCommandRegister}
                          editable={
                            canEditDocument &&
                            !previewMode &&
                            (!selectedTemplateId || manualTemplateEditing)
                          }
                          containerClassName="rounded-none border-0 shadow-none"
                          hasSeparateRecipientLine={Boolean(
                            documentRecipientLine
                          )}
                          textStyle={documentFontStyle}
                        />
                        <DocumentSignatureBlock
                          organizationName={organizationName}
                          unitName={settings?.unitName ?? ""}
                          chiefRank={settings?.unitChiefRank ?? ""}
                          chiefName={settings?.unitChiefName ?? ""}
                          settings={documentRenderSettings}
                          signerLine={documentSignatureFields.signerLine}
                          roleLine={documentSignatureFields.roleLine}
                        />
                      </div>
                      <footer
                        className="space-y-1 pb-8 pt-4 text-xs text-slate-500"
                        data-document-print-section="footer"
                        style={{
                          fontFamily: documentRenderSettings.documentFontFamily,
                          fontWeight: documentRenderSettings.documentFontWeight,
                          color: documentRenderSettings.documentFontColor,
                        }}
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
                  </div>
                )}
                {previewMode && selectedDocument ? (
                  <div
                    className="document-view-page-count document-studio-no-print"
                    dir="rtl"
                  >
                    صفحة <bdi dir="ltr">1</bdi> من{" "}
                    <bdi dir="ltr">
                      {selectedDocument.file?.pageCount &&
                      selectedDocument.file.pageCount > 0
                        ? selectedDocument.file.pageCount
                        : "1"}
                    </bdi>
                  </div>
                ) : null}
                {selectedDocument && platformDocumentSettings.isError ? (
                  <Card
                    className="flex flex-col gap-3 border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
                    role="alert"
                    data-testid="document-settings-error"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className="mt-0.5 size-5 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                      <div>
                        <h3 className="font-semibold">
                          تعذر تحميل إعدادات وثائق النظام
                        </h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          أعد المحاولة قبل الطباعة أو التصدير.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 shrink-0 gap-2"
                      onClick={() => void platformDocumentSettings.refetch()}
                      disabled={platformDocumentSettings.isFetching}
                    >
                      <RefreshCw
                        className={`size-4 ${platformDocumentSettings.isFetching ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      إعادة المحاولة
                    </Button>
                  </Card>
                ) : null}
                {selectedDocument ? (
                  <div className="document-studio-no-print space-y-3">
                    <DocumentVersionHistory
                      versions={documentVersionsQuery.data ?? []}
                      expanded={versionHistoryExpanded}
                      onExpandedChange={setVersionHistoryExpanded}
                      isLoading={documentVersionsQuery.isLoading}
                      errorMessage={
                        documentVersionsQuery.isError
                          ? documentVersionsQuery.error.message
                          : undefined
                      }
                      canRestore={selectedDocument.status === "draft"}
                      hasUnsavedChanges={hasUnsavedDocumentChanges}
                      isRestoring={restoreDocumentVersionMutation.isPending}
                      onRestore={version => {
                        void (async () => {
                          if (
                            !(await confirmAction({
                              title: `استعادة النسخة ${version}؟`,
                              description:
                                "سيُحفظ المحتوى الحالي كنسخة قبل الاستعادة.",
                              confirmLabel: "استعادة",
                            }))
                          ) {
                            return;
                          }
                          restoreDocumentVersionMutation.mutate({
                            id: selectedDocument.id,
                            version,
                            expectedUpdatedAt: selectedDocument.updatedAt,
                          });
                        })();
                      }}
                    />
                    <DocumentAuditHistory documentId={selectedDocument.id} />
                  </div>
                ) : null}
                {previewMode && selectedDocument ? (
                  <div
                    className="document-preview-actions document-view-actions document-studio-no-print mt-4 grid grid-cols-2 gap-2 border-t pt-4 sm:grid-cols-3"
                    aria-label="إجراءات الوثيقة"
                    data-testid="document-preview-actions"
                  >
                    {selectedDocument.file ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-12 gap-2"
                        disabled={!importedFileUrlQuery.data?.url}
                        onClick={() => void downloadSelectedDocument()}
                      >
                        <Download className="h-4 w-4" />
                        تنزيل
                      </Button>
                    ) : (
                      <DropdownMenu dir="rtl">
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-12 gap-2"
                            aria-haspopup="menu"
                          >
                            <ImageDown className="h-4 w-4" />
                            تنزيل
                            <ChevronDown
                              className="h-3.5 w-3.5 opacity-60"
                              aria-hidden="true"
                            />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          sideOffset={8}
                          className="w-72 rounded-2xl border-border/70 bg-popover p-2 shadow-xl"
                        >
                          <DropdownMenuLabel className="px-2 pb-1 pt-1 text-xs font-semibold text-muted-foreground">
                            جودة صورة PNG
                          </DropdownMenuLabel>
                          {(
                            [
                              {
                                value: "auto",
                                title: "تلقائي",
                                hint: "حسب قدرة الجهاز — متوازن",
                                Icon: Zap,
                              },
                              {
                                value: "high",
                                title: "عالية",
                                hint: "أدق تفاصيل — أبطأ قليلاً",
                                Icon: ImageDown,
                              },
                              {
                                value: "fast",
                                title: "سريعة",
                                hint: "للأجهزة الضعيفة — أخف حجماً",
                                Icon: Download,
                              },
                            ] as const
                          ).map(option => (
                            <DropdownMenuItem
                              key={option.value}
                              className="min-h-12 cursor-pointer gap-3 rounded-xl px-3 py-2 focus:bg-accent"
                              onSelect={() => {
                                setPngDownloadQuality(option.value);
                                storePngDownloadQuality(option.value);
                                void downloadSelectedDocument(option.value);
                              }}
                            >
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <option.Icon
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold leading-5">
                                  {option.title}
                                </span>
                                <span className="block text-xs leading-4 text-muted-foreground">
                                  {option.hint}
                                </span>
                              </span>
                              {pngDownloadQuality === option.value ? (
                                <Check
                                  className="h-4 w-4 shrink-0 text-primary"
                                  aria-label="المحفوظة حالياً"
                                />
                              ) : null}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-12 gap-2"
                      disabled={!selectedDocument}
                      onClick={() => void shareSelectedDocument()}
                    >
                      <Share2 className="h-4 w-4" />
                      مشاركة رابط
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-12 gap-2"
                      onClick={() => setPreviewMode(false)}
                    >
                      <PenLine className="h-4 w-4" />
                      {canEditDocument ? "تحرير الوثيقة" : "عرض البيانات"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-12 gap-2"
                      disabled={Boolean(
                        selectedDocument.file && !importedFileUrlQuery.data?.url
                      )}
                      onClick={() => {
                        if (selectedDocument.file) setImportPrintOpen(true);
                        else setNativePrintOpen(true);
                      }}
                    >
                      <Printer className="h-4 w-4" />
                      طباعة
                    </Button>
                    {selectedDocument.status === "issued" &&
                    activeTab === "documents" ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-12 gap-2"
                        disabled={archiveDocumentMutation.isPending}
                        onClick={() => {
                          void (async () => {
                            if (
                              await confirmAction({
                                title: "أرشفة الوثيقة؟",
                                confirmLabel: "أرشفة",
                              })
                            ) {
                              archiveDocumentMutation.mutate({
                                id: selectedDocument.id,
                                expectedUpdatedAt: selectedDocument.updatedAt,
                              });
                            }
                          })();
                        }}
                      >
                        <Archive className="h-4 w-4" />
                        أرشفة الوثيقة
                      </Button>
                    ) : null}
                    {selectedDocument.status === "draft" &&
                    canIssueDocuments ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="document-view-issue-action min-h-12 gap-2"
                        disabled={
                          issueDocumentMutation.isPending ||
                          isSavingDocument ||
                          hasUnsavedDocumentChanges
                        }
                        onClick={() => {
                          void (async () => {
                            if (
                              await confirmAction({
                                title: "إصدار الوثيقة؟",
                                description:
                                  "سيتم تخصيص رقم صادر نهائي للوثيقة.",
                                confirmLabel: "إصدار",
                              })
                            ) {
                              issueDocumentMutation.mutate({
                                id: selectedDocument.id,
                                expectedUpdatedAt: selectedDocument.updatedAt,
                              });
                            }
                          })();
                        }}
                      >
                        إصدار الوثيقة
                      </Button>
                    ) : null}
                    {selectedDocument.status === "draft" ? (
                      <Button
                        type="button"
                        variant="destructive"
                        className="document-view-delete-action min-h-12 gap-2"
                        disabled={deleteDocumentMutation.isPending}
                        onClick={() => {
                          void (async () => {
                            if (
                              await confirmAction({
                                title: "حذف الوثيقة نهائيًا؟",
                                description: "ستُفقد التعديلات غير المحفوظة.",
                                confirmLabel: "حذف نهائي",
                                destructive: true,
                              })
                            ) {
                              deleteDocumentMutation.mutate({
                                id: selectedDocument.id,
                              });
                            }
                          })();
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                        حذف الوثيقة
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            ) : (
              <Card className="flex min-h-64 flex-col items-center justify-center gap-3 p-8 text-center">
                <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <FileText className="size-7" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-semibold">سجل الوثائق الموحد</h2>
                <p className="max-w-md text-sm leading-6 text-muted-foreground">
                  اختر أي وثيقة أو ملف من القائمة لعرض تفاصيله وإجراءاته هنا، أو
                  أنشئ وثيقة جديدة من الزر أعلى الصفحة.
                </p>
                {userDocuments.length === 0 ? (
                  <Button onClick={() => setCreationDialogOpen(true)}>
                    <FilePlus2 className="ml-2 size-4" />
                    إنشاء الوثيقة الأولى
                  </Button>
                ) : null}
              </Card>
            )}
          </main>
        </div>
      </>

      <DocumentStudioPrintDialog
        open={nativePrintOpen}
        onOpenChange={setNativePrintOpen}
        title={(selectedDocument?.title ?? documentTitle) || "وثيقة جديدة"}
        pageElement={documentPageRef.current}
        settings={documentRenderSettings}
        onBeforePrint={async () => {
          if (selectedDocument) {
            await recordDocumentPrintMutation.mutateAsync({
              id: selectedDocument.id,
            });
          }
        }}
      />
      <Dialog open={creationDialogOpen} onOpenChange={setCreationDialogOpen}>
        <DialogContent
          className="w-[calc(100%-1rem)] max-h-[min(90dvh,42rem)] max-w-lg overflow-y-auto p-4 sm:p-6"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="text-right">كيف تريد البدء؟</DialogTitle>
            <DialogDescription className="text-right">
              اختر طريقة واحدة — يمكنك دائمًا التراجع والبدء بطريقة أخرى قبل
              الحفظ.
            </DialogDescription>
          </DialogHeader>
          <div
            className="grid gap-2.5"
            role="group"
            aria-label="طرق إنشاء الوثيقة"
          >
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 w-full justify-start gap-3 rounded-2xl p-3.5 text-right active:bg-primary/10"
              onClick={() => {
                setCreationDialogOpen(false);
                setActiveTab("templates");
                setIsCreatingDocument(false);
                setPreviewMode(false);
              }}
            >
              <span
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
                aria-hidden="true"
              >
                <LayoutTemplate className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-right">
                <span className="block font-semibold">تعبئة نموذج جاهز</span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  الأسرع للوثائق المتكررة: اختر نموذجًا نشطًا واملأ حقوله
                  المطلوبة فقط.
                </span>
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 w-full justify-start gap-3 rounded-2xl p-3.5 text-right active:bg-primary/10"
              onClick={() => {
                setCreationDialogOpen(false);
                startNewDocument();
              }}
            >
              <span
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
                aria-hidden="true"
              >
                <PenLine className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-right">
                <span className="block font-semibold">وثيقة فارغة</span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  صفحة A4 فارغة تكتب فيها النص بنفسك من البداية.
                </span>
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 w-full justify-start gap-3 rounded-2xl p-3.5 text-right active:bg-primary/10"
              onClick={() => {
                setCreationDialogOpen(false);
                setImportDialogOpen(true);
              }}
            >
              <span
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
                aria-hidden="true"
              >
                <FileUp className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-right">
                <span className="block font-semibold">
                  استيراد PDF أو Word أو صورة
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  أرفق ملفًا موجودًا ليظهر في مكتبة وثائقك كما هو.
                </span>
              </span>
            </Button>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">
            تلميح: النموذج الجاهز يحفظ عليك إعادة كتابة التنسيق في كل مرة.
          </p>
        </DialogContent>
      </Dialog>

      <UploadDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onUploaded={documentId => {
          setSelectedDocumentId(documentId);
          setActiveTab("documents");
          void utils.documentStudio.listDocuments.invalidate();
          toast.success("تم استيراد الملف وإضافته إلى الوثائق");
        }}
      />
      {selectedDocument?.file && importedFileUrlQuery.data?.url ? (
        <PrintDialog
          open={importPrintOpen}
          onOpenChange={setImportPrintOpen}
          title={selectedDocument.title}
          url={importedFileUrlQuery.data.url}
          fileName={selectedDocument.file.fileName}
          mimeType={selectedDocument.file.mimeType}
          getPrintUrl={async () => {
            const { data } = await importedFileUrlQuery.refetch({
              throwOnError: true,
            });
            if (!data?.url) throw new Error("تعذر تجديد رابط الملف للطباعة");
            return data.url;
          }}
        />
      ) : null}
    </div>
  );
}
