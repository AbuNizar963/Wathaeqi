import { useEffect, useRef, useState } from "react";
import { FolderOpen, ImagePlus, Save, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { ownerTrpc } from "@/lib/ownerTrpc";
import {
  prepareOrganizationLogoUpload,
  uploadOrganizationLogoDirect,
} from "@/features/organizations/organizationLogoUpload";
import { normalizePlatformDocumentSettings } from "./normalizePlatformDocumentSettings";
import PlatformDocumentPreview from "./PlatformDocumentPreview";
import DocumentFramePicker from "./DocumentFramePicker";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  DOCUMENT_DATE_FORMATS,
  DOCUMENT_DATE_FORMAT_LABELS,
  HEX_COLOR_PATTERN,
  MAX_WATERMARK_OPACITY_PERCENT,
  MIN_WATERMARK_SCALE_PERCENT,
  MAX_WATERMARK_SCALE_PERCENT,
  MIN_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_PAGE_MARGIN_MM,
  MAX_DOCUMENT_FONT_SIZE_PT,
  MAX_RECIPIENT_FONT_SIZE_PT,
  MIN_SIGNATURE_FONT_SIZE_PT,
  MAX_SIGNATURE_FONT_SIZE_PT,
  MIN_HEADER_FONT_SIZE_PT,
  MAX_HEADER_FONT_SIZE_PT,
  MIN_HEADER_LOGO_SIZE,
  MAX_HEADER_LOGO_SIZE,
  MIN_DIVIDER_WIDTH_PT,
  MAX_DIVIDER_WIDTH_PT,
  MIN_FRAME_WIDTH_PT,
  MAX_FRAME_WIDTH_PT,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";

type SettingsForm = Omit<PlatformDocumentSettings, "updatedAt">;

export default function PlatformDocumentSettingsPage() {
  const utils = trpc.useUtils();
  const ownerUtils = ownerTrpc.useUtils();
  const settingsQuery = trpc.platformDocumentSettings.get.useQuery();
  const organizationContext = trpc.organizations.context.useQuery();
  const organizationId = organizationContext.data?.organizationId;
  const [organizationName, setOrganizationName] = useState("");
  const organizationLogoQuery = trpc.organizations.logo.useQuery(
    { id: organizationId ?? "unavailable", includeDataUrl: false },
    {
      enabled: Boolean(organizationId),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
    }
  );
  const [logoUrl, setLogoUrl] = useState("");
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const galleryLogoInputRef = useRef<HTMLInputElement>(null);
  const filesLogoInputRef = useRef<HTMLInputElement>(null);

  const openGalleryLogoPicker = () => galleryLogoInputRef.current?.click();
  const openFilesLogoPicker = () => filesLogoInputRef.current?.click();
  const [values, setValues] = useState<SettingsForm>({
    ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  });
  const [activeSettingsTab, setActiveSettingsTab] = useState<
    "identity" | "format" | "security"
  >("identity");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [activeTypographySection, setActiveTypographySection] = useState<
    "document" | "recipient" | "signature" | "header"
  >("document");

  useEffect(() => {
    if (settingsQuery.data) {
      setValues(normalizePlatformDocumentSettings(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  useEffect(() => {
    if (organizationContext.data?.organizationName) {
      setOrganizationName(organizationContext.data.organizationName);
    }
  }, [organizationContext.data?.organizationName]);

  useEffect(() => {
    setLogoUrl(organizationLogoQuery.data?.logoUrl ?? "");
  }, [organizationLogoQuery.data?.logoUrl]);

  const saveMutation = trpc.platformDocumentSettings.update.useMutation({
    onSuccess: async saved => {
      setValues(normalizePlatformDocumentSettings(saved));
      await Promise.all([
        utils.platformDocumentSettings.get.invalidate(),
        ownerUtils.platformDocumentSettings.get.invalidate(),
      ]);
      toast.success("تم حفظ إعدادات الوثائق");
    },
    onError: error => toast.error(error.message),
  });

  const renameOrganizationMutation =
    trpc.organizations.renameCurrent.useMutation({
      onSuccess: async saved => {
        setOrganizationName(saved.organizationName);
        await Promise.all([
          utils.organizations.context.invalidate(),
          utils.organizations.all.invalidate(),
        ]);
        toast.success("تم حفظ اسم الجهة");
      },
      onError: error => toast.error(error.message),
    });

  const updateValue = <K extends keyof SettingsForm>(
    key: K,
    value: SettingsForm[K]
  ) => setValues(current => ({ ...current, [key]: value }));

  const updateTextRow = (
    kind: "pageHeaderRows" | "pageFooterRows",
    index: number,
    side: "right" | "left",
    value: string
  ) =>
    setValues(current => ({
      ...current,
      [kind]: current[kind].map((row, rowIndex) =>
        rowIndex === index ? { ...row, [side]: value } : row
      ),
    }));

  const resizeTextRows = (
    kind: "pageHeaderRows" | "pageFooterRows",
    count: number
  ) =>
    setValues(current => ({
      ...current,
      [kind]: Array.from(
        { length: count },
        (_, index) => current[kind][index] ?? { right: "", left: "" }
      ),
    }));

  const handleLogoFile = async (file: File | undefined) => {
    if (!file || !organizationId) return;
    setIsUploadingLogo(true);
    try {
      const prepared = await prepareOrganizationLogoUpload(file);
      const uploadedLogo = await uploadOrganizationLogoDirect({
        organizationId,
        fileName: file.name,
        blob: prepared.blob,
        contentType: prepared.contentType,
      });
      // Upload success is authoritative; a separate preview refresh must not
      // misreport a successfully stored logo as a failed upload.
      setLogoUrl(uploadedLogo.url ?? "");
      void organizationLogoQuery
        .refetch()
        .then(refreshedLogo => {
          if (refreshedLogo.data?.logoUrl) {
            setLogoUrl(refreshedLogo.data.logoUrl);
          }
        })
        .catch(() => undefined);
      toast.success(
        uploadedLogo.url
          ? "تم رفع شعار الجهة بنجاح، وتُحدّث المعاينة الآن"
          : "تم حفظ الشعار بنجاح؛ جارٍ تجهيز المعاينة"
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر رفع الشعار");
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const colorIsValid =
    HEX_COLOR_PATTERN.test(values.headerDividerColor) &&
    HEX_COLOR_PATTERN.test(values.frameColor);
  const hasUnsavedChanges =
    Boolean(settingsQuery.data) &&
    JSON.stringify(values) !==
      JSON.stringify(normalizePlatformDocumentSettings(settingsQuery.data));

  // prettier-ignore
  return (
    <div className="mx-auto max-w-5xl space-y-5" dir="rtl">
      <header className="document-page-header document-admin-header sticky top-[calc(52px+env(safe-area-inset-top))] z-30 border-b border-border bg-background/95 py-3 backdrop-blur md:top-0">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Settings2 className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">إعدادات الوثائق</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              التحكم في العلامة المائية وتنسيق ترويسة الوثيقة الرسمية
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!hasUnsavedChanges || saveMutation.isPending}
          onClick={() => {
            if (settingsQuery.data) {
              setValues(normalizePlatformDocumentSettings(settingsQuery.data));
            }
          }}
          className="hidden sm:inline-flex"
        >
          تراجع عن التعديلات
        </Button>
        <Button
          type="button"
          variant="outline"
          className="lg:hidden"
          onClick={() => setPreviewOpen(true)}
        >
          معاينة A4
        </Button>
        <Button
          onClick={() => saveMutation.mutate(values)}
          disabled={
            settingsQuery.isLoading ||
            !settingsQuery.data ||
            saveMutation.isPending ||
            !colorIsValid ||
            !values.watermarkText.trim()
          }
        >
          <Save className="ml-2 h-4 w-4" />
          {saveMutation.isPending ? "جارٍ الحفظ..." : "حفظ الإعدادات"}
        </Button>
        </div>
      </header>

      <nav
        aria-label="أقسام إعدادات الوثائق"
        className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-card p-1"
      >
        {([
          ["identity", "الترويسة والهوية"],
          ["format", "تنسيق الورقة والخط"],
          ["security", "الأمان والتحقق"],
        ] as const).map(([tab, label]) => (
          <Button
            key={tab}
            type="button"
            size="sm"
            variant={activeSettingsTab === tab ? "default" : "ghost"}
            aria-pressed={activeSettingsTab === tab}
            onClick={() => setActiveSettingsTab(tab)}
            className="min-h-11 px-2 text-xs sm:text-sm"
          >
            {label}
          </Button>
        ))}
      </nav>

      {settingsQuery.isLoading ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          جارٍ تحميل إعدادات الوثائق...
        </Card>
      ) : settingsQuery.isError ? (
        <Card className="space-y-3 p-6" role="alert">
          <p className="font-semibold">تعذّر تحميل إعدادات الوثائق</p>
          <p className="text-sm text-muted-foreground">
            {settingsQuery.error.message}
          </p>
          <Button
            variant="outline"
            onClick={() => void settingsQuery.refetch()}
            disabled={settingsQuery.isFetching}
          >
            {settingsQuery.isFetching
              ? "جارٍ إعادة المحاولة..."
              : "إعادة المحاولة"}
          </Button>
        </Card>
      ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
              <Card className="space-y-6 p-5">
            <section
              id="organization-identity-settings"
              hidden={activeSettingsTab !== "identity"}
              aria-labelledby="organization-identity-title"
              className="space-y-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-4"
            >
              <div className="flex items-center gap-2">
                <ImagePlus className="h-5 w-5 text-primary" />
                <div>
                  <h2
                    id="organization-identity-title"
                    className="font-semibold"
                  >
                    هوية الجهة وشعارها
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    تُطبّق التغييرات تلقائياً على جهة عملك الحالية والوثائق
                    الرسمية.
                  </p>
                </div>
              </div>
              {organizationContext.isLoading ? (
                <p className="text-sm text-muted-foreground">
                  جارٍ تحميل بيانات الجهة الحالية...
                </p>
              ) : organizationContext.isError || !organizationId ? (
                <p className="text-sm text-destructive">
                  تعذر تحميل الجهة الحالية. تحقق من صلاحيات الحساب ثم أعد
                  المحاولة.
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <label
                      htmlFor="current-organization-name"
                      className="block space-y-1"
                    >
                      <span className="text-sm font-medium">اسم الجهة</span>
                      <input
                        id="current-organization-name"
                        value={organizationName}
                        maxLength={255}
                        disabled={!organizationContext.data?.canAdministrate}
                        onChange={event =>
                          setOrganizationName(event.target.value)
                        }
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                        autoComplete="organization"
                      />
                    </label>
                    <Button
                      variant="outline"
                      onClick={() =>
                        renameOrganizationMutation.mutate({
                          name: organizationName.trim(),
                        })
                      }
                      disabled={
                        !organizationContext.data?.canAdministrate ||
                        renameOrganizationMutation.isPending ||
                        organizationName.trim().length < 2 ||
                        organizationName.trim().length > 255 ||
                        organizationName.trim() ===
                          organizationContext.data.organizationName
                      }
                    >
                      <Save className="ml-2 h-4 w-4" />
                      {renameOrganizationMutation.isPending
                        ? "جارٍ حفظ الاسم..."
                        : "حفظ اسم الجهة"}
                    </Button>
                  </div>
                  {!organizationContext.data?.canAdministrate ? (
                    <p className="text-xs text-muted-foreground">
                      تغيير الاسم ورفع الشعار متاحان لمدير الجهة أو مالك المنصة.
                    </p>
                  ) : null}
                  {organizationLogoQuery.isLoading ? (
                    <p className="text-sm text-muted-foreground">
                      جارٍ تحميل شعار الجهة...
                    </p>
                  ) : organizationLogoQuery.isError ? (
                    <p className="text-sm text-destructive">
                      {organizationLogoQuery.error.message}
                    </p>
                  ) : (
                    <div
                      className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-border p-3 transition-colors hover:border-primary/50"
                      onDragOver={event => event.preventDefault()}
                      onDrop={event => {
                        event.preventDefault();
                        const file = event.dataTransfer.files?.[0];
                        if (file) void handleLogoFile(file);
                      }}
                      aria-label="منطقة إسقاط شعار الجهة"
                    >
                      <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border bg-background">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt="شعار الجهة"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <div className="text-center text-xs text-muted-foreground">
                            <ImagePlus className="mx-auto mb-1 h-6 w-6" />
                            لا يوجد شعار
                          </div>
                        )}
                      </div>
                      <div className="min-w-[180px] flex-1 space-y-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={
                              isUploadingLogo ||
                              !organizationContext.data?.canAdministrate
                            }
                            onClick={openGalleryLogoPicker}
                          >
                            <ImagePlus className="ml-2 h-4 w-4" />
                            من الاستديو
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={
                              isUploadingLogo ||
                              !organizationContext.data?.canAdministrate
                            }
                            onClick={openFilesLogoPicker}
                          >
                            <FolderOpen className="ml-2 h-4 w-4" />
                            من ملفاتي
                          </Button>
                        </div>
                        <input
                          ref={galleryLogoInputRef}
                          id="organization-logo-gallery"
                          type="file"
                          accept="image/png,image/jpeg"
                          className="sr-only"
                          aria-label="اختيار شعار PNG أو JPG من الاستديو"
                          disabled={
                            isUploadingLogo ||
                            !organizationContext.data?.canAdministrate
                          }
                          onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void handleLogoFile(file);
                          }}
                        />
                        <input
                          ref={filesLogoInputRef}
                          id="organization-logo-files"
                          type="file"
                          accept="*/*"
                          className="sr-only"
                          aria-label="اختيار شعار SVG أو PNG أو JPG من ملفاتي"
                          disabled={
                            isUploadingLogo ||
                            !organizationContext.data?.canAdministrate
                          }
                          onChange={event => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void handleLogoFile(file);
                          }}
                        />
                        <p className="text-xs font-medium text-primary">
                          اسحب ملف الشعار وأفلته هنا، أو اختره من الاستديو أو ملفاتك.
                        </p>
                        <p className="text-xs text-muted-foreground">
                          SVG أو PNG أو JPG، بحد أقصى 2.5 ميغابايت بعد التجهيز.
                          تُفحص ملفات SVG على الخادم قبل حفظها.
                        </p>
                        <p className="text-xs text-muted-foreground">
                          يُحفظ الشعار مباشرة بعد اكتمال الرفع، ويُعاد تحميل
                          النسخة المحفوظة للتحقق منها.
                        </p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>


            <section
              id="watermark-settings"
              hidden={activeSettingsTab !== "security"}
              aria-labelledby="watermark-settings-title"
              className="space-y-4 rounded-xl border p-4"
            >
              <div>
                <h2 id="watermark-settings-title" className="font-semibold">
                  العلامة المائية والأمان
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  تحكم في ظهور العلامة الأمنية ونصها ودرجة شفافيتها.
                </p>
              </div>
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-3">
                  <span>
                    <span className="block font-semibold">
                      العلامة الأمنية النصية
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      إظهار اسم الجهة الرسمي بشكل متكرر خلف محتوى الوثيقة
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-primary"
                    checked={values.showMinistryWatermarkText}
                    onChange={event =>
                      updateValue(
                        "showMinistryWatermarkText",
                        event.target.checked
                      )
                    }
                  />
                </label>
              </div>

              <section className="space-y-2">
                <label
                  htmlFor="document-watermark-text"
                  className="font-semibold"
                >
                  نص العلامة الأمنية
                </label>
                <input
                  id="document-watermark-text"
                  type="text"
                  maxLength={255}
                  value={values.watermarkText}
                  onChange={event =>
                    updateValue("watermarkText", event.target.value)
                  }
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  placeholder="اكتب العبارة التي ستتكرر خلف صفحات الوثيقة"
                />
                <p className="text-xs text-muted-foreground">
                  يظهر النص وفق نمط A4 المتكرر، ويمكن تغييره من إعدادات الوثائق.
                </p>
              </section>

                <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="watermark-opacity" className="font-semibold">
                    شفافية العلامة المائية
                  </label>
                  <output
                    htmlFor="watermark-opacity"
                    className="rounded-lg bg-muted px-3 py-1 text-sm font-semibold tabular-nums"
                  >
                    {values.watermarkOpacityPercent}%
                  </output>
                </div>
                <input
                  id="watermark-opacity"
                  type="range"
                  min={0}
                  max={MAX_WATERMARK_OPACITY_PERCENT}
                  step={1}
                  value={values.watermarkOpacityPercent}
                  onChange={event =>
                    updateValue(
                      "watermarkOpacityPercent",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>شفاف تماماً</span>
                  <span>{MAX_WATERMARK_OPACITY_PERCENT}%</span>
                </div>
              </section>
              <section className="space-y-3 rounded-lg bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="watermark-text-size" className="font-semibold">
                    حجم نص العلامة الأمنية
                  </label>
                  <output
                    htmlFor="watermark-text-size"
                    className="font-semibold tabular-nums"
                  >
                    {values.watermarkTextSizePercent}%
                  </output>
                </div>
                <input
                  id="watermark-text-size"
                  type="range"
                  min={MIN_WATERMARK_TEXT_SIZE_PERCENT}
                  max={MAX_WATERMARK_TEXT_SIZE_PERCENT}
                  step={5}
                  value={values.watermarkTextSizePercent}
                  onChange={event =>
                    updateValue(
                      "watermarkTextSizePercent",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>أصغر</span>
                  <span>أكبر</span>
                </div>
              </section>
              <section className="space-y-3 rounded-lg bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="watermark-scale" className="font-semibold">
                    حجم شعار العلامة المائية
                  </label>
                  <output
                    htmlFor="watermark-scale"
                    className="font-semibold tabular-nums"
                  >
                    {values.watermarkScalePercent}%
                  </output>
                </div>
                <input
                  id="watermark-scale"
                  type="range"
                  min={MIN_WATERMARK_SCALE_PERCENT}
                  max={MAX_WATERMARK_SCALE_PERCENT}
                  step={5}
                  value={values.watermarkScalePercent}
                  onChange={event =>
                    updateValue(
                      "watermarkScalePercent",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>أصغر</span>
                  <span>أكبر</span>
                </div>
              </section>
              {!values.watermarkText.trim() ? (
                <p className="text-xs text-destructive">
                  لا يمكن ترك نص العلامة الأمنية فارغاً.
                </p>
              ) : null}
            </section>


            <section
              id="page-layout-settings"
              hidden={activeSettingsTab !== "format"}
              aria-labelledby="page-layout-title"
              className="space-y-4 rounded-xl border border-primary/20 bg-primary/[0.03] p-4"
            >
              <div>
                <h2 id="page-layout-title" className="font-semibold">
                  حجم الصفحة والهوامش والإطار
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  اضبط هوامش الصفحة واختر نمط حدود الصفحة للطباعة والمعاينة.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["pageMarginTopMm", "الهامش العلوي"],
                    ["pageMarginRightMm", "الهامش الأيمن"],
                    ["pageMarginBottomMm", "الهامش السفلي"],
                    ["pageMarginLeftMm", "الهامش الأيسر"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1 text-sm">
                    <span className="flex justify-between">
                      <span>{label}</span>
                      <output>{values[key]} مم</output>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={MAX_PAGE_MARGIN_MM}
                      step={0.1}
                      value={values[key]}
                      onChange={event =>
                        updateValue(key, Number(event.target.value))
                      }
                      className="w-full accent-primary"
                    />
                  </label>
                ))}
              </div>
              <DocumentFramePicker
                value={values.frameStyle}
                onChange={style => updateValue("frameStyle", style)}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                  <span className="block font-medium">قياس موضع الإطار من</span>
                  <select
                    value={values.framePosition}
                    disabled={values.frameStyle === "none"}
                    onChange={event =>
                      updateValue("framePosition", event.target.value as "edge" | "text")
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 disabled:opacity-50"
                  >
                    <option value="edge">حافة الورقة</option>
                    <option value="text">منطقة النص (مثل Word)</option>
                  </select>
                </label>
                {(
                  [
                    ["frameOffsetTopMm", "المسافة العلوية"],
                    ["frameOffsetRightMm", "المسافة اليمنى"],
                    ["frameOffsetBottomMm", "المسافة السفلية"],
                    ["frameOffsetLeftMm", "المسافة اليسرى"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{label}</span>
                      <output>{values[key]} مم</output>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={35}
                      step={0.5}
                      value={values[key]}
                      disabled={values.frameStyle === "none"}
                      onChange={event =>
                        updateValue(key, Number(event.target.value))
                      }
                      className="w-full accent-primary disabled:opacity-50"
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                يمكن ضبط كل جهة بشكل مستقل. عند القياس من حافة الورقة تتحكم المسافة في ابتعاد الإطار عن الحافة، وعند القياس من منطقة النص تتحكم في المسافة بين الإطار وحدود مساحة الكتابة.
              </p>
              <label className="block space-y-2 text-sm">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-medium">سماكة الإطار</span>
                  <output
                    aria-live="polite"
                    className="rounded-md bg-muted px-2 py-1 font-mono text-xs tabular-nums"
                  >
                    {values.frameWidthPt} نقطة
                  </output>
                </span>
                <input
                  type="range"
                  aria-label="سماكة الإطار"
                  min={MIN_FRAME_WIDTH_PT}
                  max={MAX_FRAME_WIDTH_PT}
                  step={0.25}
                  value={values.frameWidthPt}
                  disabled={values.frameStyle === "none"}
                  onChange={event =>
                    updateValue("frameWidthPt", Number(event.target.value))
                  }
                  className="w-full accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                />
                <span className="flex justify-between text-xs text-muted-foreground">
                  <span>{MIN_FRAME_WIDTH_PT} نقطة — رفيع</span>
                  <span>{MAX_FRAME_WIDTH_PT} نقاط — سميك</span>
                </span>
              </label>
            </section>
            <section
              id="document-typography-settings"
              hidden={activeSettingsTab !== "format"}
              aria-labelledby="document-typography-title"
              className="space-y-4 rounded-xl border p-4"
            >
              <div>
                <h2 id="document-typography-title" className="font-semibold">
                  تنسيق أقسام الوثيقة
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  اختر القسم من القائمة ثم اضبط نوع الخط والحجم والسماكة واللون، وتظهر النتيجة مباشرة في المعاينة والطباعة.
                </p>
                <p className="text-xs text-muted-foreground">
                  Cairo وAmiri وAref Ruqaa وIBM Plex Sans Arabic خطوط عربية مضمّنة في النظام. قد يختلف Arial وTahoma والخط التقليدي بحسب الخطوط المثبتة على جهاز المستخدم.
                </p>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">القسم المراد تنسيقه</span>
                <select value={activeTypographySection} onChange={event => setActiveTypographySection(event.target.value as typeof activeTypographySection)} className="w-full rounded-lg border bg-background px-3 py-2">
                  <option value="document">نص الوثيقة</option>
                  <option value="recipient">الجهة المستلمة</option>
                  <option value="signature">التوقيع</option>
                  <option value="header">رأس الصفحة</option>
                </select>
              </label>
              <div className="space-y-5">
                <section hidden={activeTypographySection !== "document"} className="space-y-3 rounded-lg bg-muted/30 p-3">
                  <h3 className="font-medium">نص الوثيقة</h3>
                  <label className="block space-y-1 text-sm">
                    <span>نوع الخط</span>
                    <select
                      value={values.documentFontFamily}
                      onChange={event =>
                        updateValue(
                          "documentFontFamily",
                          event.target.value as
                            SettingsForm["documentFontFamily"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value="Amiri">Amiri — خط النسخ</option>
                      <option value="Aref Ruqaa">Aref Ruqaa — خط الرقعة</option>
                      <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic</option>
                      <option value="Noto Naskh Arabic">Noto Naskh Arabic — نسخ حديث</option>
                      <option value="Cairo">Cairo</option>
                      <option value="Arial">Arial</option>
                      <option value="Tahoma">Tahoma</option>
                      <option value="Traditional Arabic">Traditional Arabic</option>
                      <option value="Times New Roman">Times New Roman</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="flex justify-between">
                      <span>حجم الخط</span>
                      <output>{values.documentFontSizePt} نقطة</output>
                    </span>
                    <input
                      type="range"
                      min={9}
                      max={MAX_DOCUMENT_FONT_SIZE_PT}
                      step={1}
                      value={values.documentFontSizePt}
                      onChange={event =>
                        updateValue(
                          "documentFontSizePt",
                          Number(event.target.value)
                        )
                      }
                      className="w-full accent-primary"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>تباعد الأسطر الافتراضي للوثائق</span>
                    <select
                      value={values.documentLineSpacing}
                      disabled={saveMutation.isPending}
                      onChange={event => {
                        const documentLineSpacing = Number(
                          event.target.value
                        ) as SettingsForm["documentLineSpacing"];
                        const nextValues = { ...values, documentLineSpacing };

                        // Persist the selected spacing immediately. Reuse the
                        // complete settings payload so the server validates
                        // and stores it through the same authoritative path.
                        setValues(nextValues);
                        saveMutation.mutate(nextValues);
                      }}
                      className="w-full rounded-lg border bg-background px-3 py-2 disabled:cursor-wait disabled:opacity-60"
                    >
                      {DOCUMENT_LINE_SPACING_OPTIONS.map(spacing => (
                        <option key={spacing} value={spacing}>
                          {spacing === 1 ? "مفرد (1.0)" :
                            spacing === 1.15 ? "افتراضي (1.15)" :
                              spacing === 1.5 ? "1.5 سطر" :
                                spacing === 2 ? "مزدوج (2.0)" :
                                  String(spacing) + " سطر"}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                      يُستخدم هذا التباعد تلقائياً للوثائق الجديدة، ويمكن تخصيص تباعد مختلف لكل وثيقة من إعدادات تنسيقها.
                    </p>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>سماكة الخط</span>
                    <select
                      value={values.documentFontWeight}
                      onChange={event =>
                        updateValue(
                          "documentFontWeight",
                          Number(event.target.value) as
                            SettingsForm["documentFontWeight"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value={400}>عادي</option>
                      <option value={500}>متوسط</option>
                      <option value={600}>شبه عريض</option>
                      <option value={700}>عريض</option>
                      <option value={800}>عريض جداً</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>لون الخط</span>
                    <input
                      type="color"
                      value={values.documentFontColor}
                      onChange={event =>
                        updateValue("documentFontColor", event.target.value)
                      }
                      aria-label="لون خط نص الوثيقة"
                      className="h-10 w-16 cursor-pointer rounded border bg-background p-1"
                    />
                  </label>
                </section>
                <section hidden={activeTypographySection !== "recipient"} className="space-y-3 rounded-lg bg-muted/30 p-3">
                  <h3 className="font-medium">الجهة المستلمة</h3>
                  <label className="block space-y-1 text-sm">
                    <span>نوع الخط</span>
                    <select
                      value={values.recipientFontFamily}
                      onChange={event =>
                        updateValue(
                          "recipientFontFamily",
                          event.target.value as
                            SettingsForm["recipientFontFamily"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value="Amiri">Amiri — خط النسخ</option>
                      <option value="Aref Ruqaa">Aref Ruqaa — خط الرقعة</option>
                      <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic</option>
                      <option value="Noto Naskh Arabic">Noto Naskh Arabic — نسخ حديث</option>
                      <option value="Cairo">Cairo</option>
                      <option value="Arial">Arial</option>
                      <option value="Tahoma">Tahoma</option>
                      <option value="Traditional Arabic">Traditional Arabic</option>
                      <option value="Times New Roman">Times New Roman</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="flex justify-between">
                      <span>حجم الخط</span>
                      <output>{values.recipientFontSizePt} نقطة</output>
                    </span>
                    <input
                      type="range"
                      min={9}
                      max={MAX_RECIPIENT_FONT_SIZE_PT}
                      step={1}
                      value={values.recipientFontSizePt}
                      onChange={event =>
                        updateValue(
                          "recipientFontSizePt",
                          Number(event.target.value)
                        )
                      }
                      className="w-full accent-primary"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>سماكة الخط</span>
                    <select
                      value={values.recipientFontWeight}
                      onChange={event =>
                        updateValue(
                          "recipientFontWeight",
                          Number(event.target.value) as
                            SettingsForm["recipientFontWeight"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value={400}>عادي</option>
                      <option value={500}>متوسط</option>
                      <option value={600}>شبه عريض</option>
                      <option value={700}>عريض</option>
                      <option value={800}>عريض جداً</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>لون الخط</span>
                    <input
                      type="color"
                      value={values.recipientFontColor}
                      onChange={event =>
                        updateValue("recipientFontColor", event.target.value)
                      }
                      aria-label="لون خط الجهة المستلمة"
                      className="h-10 w-16 cursor-pointer rounded border bg-background p-1"
                    />
                  </label>
                </section>
                <section hidden={activeTypographySection !== "signature"} className="space-y-3 rounded-lg bg-muted/30 p-3">
                  <h3 className="font-medium">التوقيع</h3>
                  <label className="block space-y-1 text-sm">
                    <span>نوع الخط</span>
                    <select
                      value={values.signatureFontFamily}
                      onChange={event =>
                        updateValue(
                          "signatureFontFamily",
                          event.target.value as SettingsForm["signatureFontFamily"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value="Amiri">Amiri — خط النسخ</option>
                      <option value="Aref Ruqaa">Aref Ruqaa — خط الرقعة</option>
                      <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic</option>
                      <option value="Noto Naskh Arabic">Noto Naskh Arabic — نسخ حديث</option>
                      <option value="Cairo">Cairo</option>
                      <option value="Arial">Arial</option>
                      <option value="Tahoma">Tahoma</option>
                      <option value="Traditional Arabic">Traditional Arabic</option>
                      <option value="Times New Roman">Times New Roman</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm"><span className="flex justify-between"><span>حجم الخط</span><output>{values.signatureFontSizePt} نقطة</output></span><input type="range" min={MIN_SIGNATURE_FONT_SIZE_PT} max={MAX_SIGNATURE_FONT_SIZE_PT} step={1} value={values.signatureFontSizePt} onChange={event => updateValue("signatureFontSizePt", Number(event.target.value))} className="w-full accent-primary" /></label>
                  <label className="block space-y-1 text-sm"><span>سماكة الخط</span><select value={values.signatureFontWeight} onChange={event => updateValue("signatureFontWeight", Number(event.target.value) as SettingsForm["signatureFontWeight"])} className="w-full rounded-lg border bg-background px-3 py-2"><option value={400}>عادي</option><option value={500}>متوسط</option><option value={600}>شبه عريض</option><option value={700}>عريض</option><option value={800}>عريض جداً</option></select></label>
                  <label className="flex items-center justify-between gap-3 text-sm"><span>لون الخط</span><input type="color" value={values.signatureFontColor} onChange={event => updateValue("signatureFontColor", event.target.value)} aria-label="لون خط التوقيع" className="h-10 w-16 cursor-pointer rounded border bg-background p-1" /></label>
                </section>
                <section hidden={activeTypographySection !== "header"} className="space-y-3 rounded-lg bg-muted/30 p-3">
                  <h3 className="font-medium">رأس الصفحة</h3>
                  <label className="block space-y-1 text-sm">
                    <span>نوع الخط</span>
                    <select
                      value={values.headerFontFamily}
                      onChange={event =>
                        updateValue(
                          "headerFontFamily",
                          event.target.value as SettingsForm["headerFontFamily"]
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    >
                      <option value="Amiri">Amiri — خط النسخ</option>
                      <option value="Aref Ruqaa">Aref Ruqaa — خط الرقعة</option>
                      <option value="IBM Plex Sans Arabic">IBM Plex Sans Arabic</option>
                      <option value="Noto Naskh Arabic">Noto Naskh Arabic — نسخ حديث</option>
                      <option value="Cairo">Cairo</option>
                      <option value="Arial">Arial</option>
                      <option value="Tahoma">Tahoma</option>
                      <option value="Traditional Arabic">Traditional Arabic</option>
                      <option value="Times New Roman">Times New Roman</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm"><span className="flex justify-between"><span>حجم الخط</span><output>{values.headerFontSizePt} نقطة</output></span><input type="range" min={MIN_HEADER_FONT_SIZE_PT} max={MAX_HEADER_FONT_SIZE_PT} step={1} value={values.headerFontSizePt} onChange={event => updateValue("headerFontSizePt", Number(event.target.value))} className="w-full accent-primary" /></label>
                  <label className="block space-y-1 text-sm"><span>سماكة الخط</span><select value={values.headerFontWeight} onChange={event => updateValue("headerFontWeight", Number(event.target.value) as SettingsForm["headerFontWeight"])} className="w-full rounded-lg border bg-background px-3 py-2"><option value={400}>عادي</option><option value={500}>متوسط</option><option value={600}>شبه عريض</option><option value={700}>عريض</option><option value={800}>عريض جداً</option></select></label>
                  <label className="flex items-center justify-between gap-3 text-sm"><span>لون الخط</span><input type="color" value={values.headerFontColor} onChange={event => updateValue("headerFontColor", event.target.value)} aria-label="لون خط رأس الصفحة" className="h-10 w-16 cursor-pointer rounded border bg-background p-1" /></label>
                </section>
              </div>
            </section>
            <section
              id="header-divider-settings"
              hidden={activeSettingsTab !== "identity"}
              aria-labelledby="header-divider-title"
              className="space-y-4 rounded-xl border p-4"
            >
              <div>
                <h2 id="header-divider-title" className="font-semibold">
                  فاصل ترويسة الوثيقة
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  اختر نمطًا رسميًا ولونًا وسماكة متوازنة للفاصل.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                  <span className="block">نمط الفاصل</span>
                  <select
                    value={values.headerDividerStyle}
                    onChange={event =>
                      updateValue(
                        "headerDividerStyle",
                        event.target.value as SettingsForm["headerDividerStyle"]
                      )
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  >
                    <option value="solid">متصل</option>
                    <option value="double">مزدوج</option>
                    <option value="dashed">متقطع</option>
                    <option value="dotted">منقط</option>
                    <option value="tricolor-stars">
                      أسود وأخضر مع ثلاث نجوم حمراء
                    </option>
                  </select>
                </label>
                <div className="space-y-2 text-sm">
                  <label htmlFor="document-divider-color" className="block">
                    لون الفاصل
                  </label>
                  <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2">
                    <input
                      type="color"
                      aria-label="منتقي لون الفاصل"
                      value={values.headerDividerColor}
                      onChange={event =>
                        updateValue("headerDividerColor", event.target.value)
                      }
                      className="h-10 w-full cursor-pointer rounded-md border bg-background p-1"
                    />
                    <input
                      id="document-divider-color"
                      type="text"
                      inputMode="text"
                      autoCapitalize="characters"
                      maxLength={7}
                      spellCheck={false}
                      value={values.headerDividerColor}
                      onChange={event =>
                        updateValue("headerDividerColor", event.target.value.trim())
                      }
                      placeholder="#B49A55"
                      aria-describedby="document-divider-color-hint"
                      className="h-10 w-full rounded-md border bg-background px-3 font-mono uppercase"
                    />
                  </div>
                  <p id="document-divider-color-hint" className="text-xs text-muted-foreground">
                    أدخل رمز اللون بصيغة HEX، مثال: #B49A55
                  </p>
                </div>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="flex justify-between">
                  <span>سماكة الفاصل</span>
                  <output>{values.headerDividerWidthPt} نقطة</output>
                </span>
                <input
                  type="range"
                  min={MIN_DIVIDER_WIDTH_PT}
                  max={MAX_DIVIDER_WIDTH_PT}
                  step={0.25}
                  value={values.headerDividerWidthPt}
                  onChange={event =>
                    updateValue(
                      "headerDividerWidthPt",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </section>
            {!colorIsValid ? (
              <p className="text-xs text-destructive">
                أدخل ألواناً صالحة بصيغة HEX.
              </p>
            ) : null}

            <section
              id="header-content-settings"
              hidden={activeSettingsTab !== "identity"}
              aria-labelledby="header-content-title"
              className="space-y-4 rounded-xl border p-4"
            >
              <h2 id="header-content-title" className="font-semibold">
                بيانات الترويسة وتاريخ الوثيقة
              </h2>
              <p className="text-xs text-muted-foreground">
                اختر طريقة عرض التاريخ، ثم اضبط بيانات المسؤول والشعار والهوامش
                المرتبطة بالترويسة.
              </p>
              <label htmlFor="document-date-format" className="block space-y-1">
                <span className="text-sm font-medium">صيغة تاريخ الوثيقة</span>
                <select
                  id="document-date-format"
                  value={values.documentDateFormat}
                  onChange={event =>
                    updateValue(
                      "documentDateFormat",
                      event.target.value as SettingsForm["documentDateFormat"]
                    )
                  }
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                >
                  {DOCUMENT_DATE_FORMATS.map(format => (
                    <option key={format} value={format}>
                      {DOCUMENT_DATE_FORMAT_LABELS[format]}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-muted-foreground">
                  يطبّق على تاريخ الترويسة والتاريخ التلقائي داخل القوالب.
                </span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">رتبة رئيس الوحدة</span>
                  <input
                    value={values.headerTitle}
                    maxLength={120}
                    onChange={event =>
                      updateValue("headerTitle", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">اسم رئيس الوحدة</span>
                  <input
                    value={values.headerSubtitle}
                    maxLength={255}
                    onChange={event =>
                      updateValue("headerSubtitle", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">صفة المسؤول</span>
                  <input
                    value={values.headerChiefRank}
                    maxLength={120}
                    onChange={event =>
                      updateValue("headerChiefRank", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">اسم الوحدة</span>
                  <input
                    value={values.headerChiefName}
                    maxLength={255}
                    onChange={event =>
                      updateValue("headerChiefName", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <label className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">
                  إظهار شعار الجهة في وسط رأس الوثيقة
                </span>
                <input
                  type="checkbox"
                  checked={values.headerShowLogo}
                  onChange={event =>
                    updateValue("headerShowLogo", event.target.checked)
                  }
                  className="h-5 w-5 accent-primary"
                />
              </label>
              <section className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label htmlFor="document-header-logo-size" className="text-sm font-semibold">
                    حجم شعار الوثيقة
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={MIN_HEADER_LOGO_SIZE}
                      max={MAX_HEADER_LOGO_SIZE}
                      step={1}
                      value={values.headerLogoSize}
                      disabled={!values.headerShowLogo}
                      onChange={event => {
                        const size = Number(event.target.value);
                        if (
                          Number.isInteger(size) &&
                          size >= MIN_HEADER_LOGO_SIZE &&
                          size <= MAX_HEADER_LOGO_SIZE
                        ) {
                          updateValue("headerLogoSize", size);
                        }
                      }}
                      aria-label="حجم الشعار بالبكسل"
                      className="h-9 w-20 rounded-md border bg-background px-2 text-center font-mono text-sm disabled:opacity-50"
                    />
                    <span className="text-xs text-muted-foreground">px</span>
                  </div>
                </div>
                <input
                  id="document-header-logo-size"
                  type="range"
                  min={MIN_HEADER_LOGO_SIZE}
                  max={MAX_HEADER_LOGO_SIZE}
                  step={4}
                  value={values.headerLogoSize}
                  disabled={!values.headerShowLogo}
                  onChange={event =>
                    updateValue("headerLogoSize", Number(event.target.value))
                  }
                  className="w-full accent-primary disabled:opacity-50"
                />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{MIN_HEADER_LOGO_SIZE}px — صغير</span>
                  <span>{MAX_HEADER_LOGO_SIZE}px — كبير</span>
                </div>
                {!values.headerShowLogo ? (
                  <p className="text-xs text-muted-foreground">
                    الشعار مخفي حالياً؛ فعّل خيار إظهار الشعار لتغيير حجمه.
                  </p>
                ) : null}
              </section>
              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium">
                  <span>الهامش العلوي للرأس</span>
                  <output>{values.headerTopPaddingMm} مم</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={values.headerTopPaddingMm}
                  onChange={event =>
                    updateValue(
                      "headerTopPaddingMm",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium">
                  <span>الهامش الأفقي للرأس</span>
                  <output>{values.headerHorizontalPaddingMm} مم</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={values.headerHorizontalPaddingMm}
                  onChange={event =>
                    updateValue(
                      "headerHorizontalPaddingMm",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium">
                  <span>الهامش السفلي للرأس</span>
                  <output>{values.headerBottomPaddingMm} مم</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={values.headerBottomPaddingMm}
                  onChange={event =>
                    updateValue(
                      "headerBottomPaddingMm",
                      Number(event.target.value)
                    )
                  }
                  className="w-full accent-primary"
                />
              </label>
            </section>


            <section
              id="page-rows-settings"
              hidden={activeSettingsTab !== "security"}
              aria-labelledby="page-rows-title"
              className="space-y-4 rounded-xl border p-4"
            >
              <div>
                <h2 id="page-rows-title" className="font-semibold">
                  سطور أعلى الصفحة وأسفلها
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  اختر عدد السطور واكتب نصاً يميناً وآخر يساراً في السطر نفسه،
                  مثل: الجمهورية العربية السورية / Syrian Arab.
                </p>
              </div>
              {(
                [
                  ["pageHeaderRows", "سطور رأس الصفحة"],
                  ["pageFooterRows", "تذييل الصفحة"],
                ] as const
              ).map(([kind, label]) => (
                <div key={kind} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">{label}</span>
                    <select
                      value={values[kind].length}
                      onChange={event =>
                        resizeTextRows(kind, Number(event.target.value))
                      }
                      className="rounded-md border bg-background px-2 py-1 text-sm"
                    >
                      {Array.from({ length: 13 }, (_, count) => (
                        <option key={count} value={count}>
                          {count} سطر
                        </option>
                      ))}
                    </select>
                  </div>
                  {values[kind].map((row, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-1 gap-2 md:grid-cols-2"
                    >
                      <input
                        value={row.right}
                        maxLength={255}
                        placeholder={`السطر ${index + 1} — يمين`}
                        onChange={event =>
                          updateTextRow(
                            kind,
                            index,
                            "right",
                            event.target.value
                          )
                        }
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                      />
                      <input
                        value={row.left}
                        maxLength={255}
                        dir="ltr"
                        placeholder={`السطر ${index + 1} — يسار`}
                        onChange={event =>
                          updateTextRow(kind, index, "left", event.target.value)
                        }
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  ))}
                </div>
              ))}
            </section>


            <section
              id="verification-settings"
              hidden={activeSettingsTab !== "security"}
              aria-labelledby="verification-title"
              className="space-y-3 rounded-xl border p-4"
            >
              <label className="flex items-center justify-between gap-3">
                <span>
                  <span
                    id="verification-title"
                    className="block font-semibold"
                  >
                    رمز التحقق
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    حفظ تفضيل إظهار رمز التحقق في مخرجات الوثائق المدعومة
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-primary"
                  checked={values.showVerificationQr}
                  onChange={event =>
                    updateValue("showVerificationQr", event.target.checked)
                  }
                />
              </label>
            </section>
          </Card>

          <div className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
            <PlatformDocumentPreview
              settings={values}
              logoUrl={logoUrl}
              organizationId={organizationId}
              organizationName={organizationContext.data?.organizationName}
              updatedAt={settingsQuery.data?.updatedAt}
            />
          </div>
        </div>
      )}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>معاينة الوثيقة الرسمية A4</DialogTitle>
            <DialogDescription>
              معاينة مباشرة للترويسة والخط والعلامة المائية قبل حفظ الإعدادات.
            </DialogDescription>
          </DialogHeader>
          <PlatformDocumentPreview
            settings={values}
            logoUrl={logoUrl}
            organizationId={organizationId}
            organizationName={organizationContext.data?.organizationName}
            updatedAt={settingsQuery.data?.updatedAt}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
