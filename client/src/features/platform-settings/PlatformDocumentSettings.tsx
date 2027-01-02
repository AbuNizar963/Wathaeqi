import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ownerTrpc } from "@/lib/ownerTrpc";
import { normalizePlatformDocumentSettings } from "./normalizePlatformDocumentSettings";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_DATE_FORMATS,
  DOCUMENT_DATE_FORMAT_LABELS,
  MAX_WATERMARK_OPACITY_PERCENT,
  MIN_WATERMARK_SCALE_PERCENT,
  MAX_WATERMARK_SCALE_PERCENT,
  MIN_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_WATERMARK_TEXT_SIZE_PERCENT,
  MIN_HEADER_LOGO_SIZE,
  MAX_HEADER_LOGO_SIZE,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";

type SettingsForm = Omit<PlatformDocumentSettings, "updatedAt">;

function toFormSettings(settings: PlatformDocumentSettings): SettingsForm {
  const { updatedAt: _updatedAt, ...values } =
    normalizePlatformDocumentSettings(settings);
  return values;
}

export default function PlatformDocumentSettings() {
  const me = trpc.auth.me.useQuery(undefined, { retry: false });
  const isPlatformOwner = me.data?.isPlatformOwner === true;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<SettingsForm>({
    ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  });
  const utils = trpc.useUtils();
  const ownerUtils = ownerTrpc.useUtils();
  const settings = trpc.platformDocumentSettings.get.useQuery(undefined, {
    enabled: open && isPlatformOwner,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const update = trpc.platformDocumentSettings.update.useMutation({
    onSuccess: async saved => {
      setValues(toFormSettings(saved));
      await Promise.all([
        utils.platformDocumentSettings.get.invalidate(),
        ownerUtils.platformDocumentSettings.get.invalidate(),
      ]);
      toast.success("تم حفظ إعدادات وثائق النظام");
      setOpen(false);
    },
    onError: error => toast.error(error.message || "تعذر حفظ إعدادات النظام"),
  });

  useEffect(() => {
    const handler = () => {
      if (isPlatformOwner) setOpen(true);
    };
    window.addEventListener("open-platform-document-settings", handler);
    return () =>
      window.removeEventListener("open-platform-document-settings", handler);
  }, [isPlatformOwner]);

  useEffect(() => {
    if (!open || !settings.data) return;
    setValues(toFormSettings(settings.data));
  }, [open, settings.data]);

  const updateValue = <K extends keyof SettingsForm>(
    key: K,
    value: SettingsForm[K]
  ) => setValues(current => ({ ...current, [key]: value }));

  const pageMarginFields = [
    ["pageMarginTopMm", "علوي"],
    ["pageMarginRightMm", "أيمن"],
    ["pageMarginBottomMm", "سفلي"],
    ["pageMarginLeftMm", "أيسر"],
  ] as const;
  const pageMargins = pageMarginFields.map(([key]) => values[key]);
  const pageMarginPreset = pageMargins.every(value => value === 12.7)
    ? "narrow"
    : pageMargins.every(value => value === 25.4)
      ? "normal"
      : "custom";

  if (!open || !isPlatformOwner) return null;

  return (
    <div className="document-print-modal fixed inset-0 z-[90] overflow-y-auto bg-black/55 p-3 sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-document-settings-title"
        dir="rtl"
        className="mx-auto my-4 w-full max-w-2xl rounded-2xl border bg-background p-4 shadow-2xl sm:my-10 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <SlidersHorizontal className="h-4 w-4" />
              إعدادات المالك
            </p>
            <h2
              id="platform-document-settings-title"
              className="mt-1 text-xl font-black"
            >
              إعدادات وثائق النظام
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              تُطبّق هذه الخيارات على وثائق جميع الجهات الجديدة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="إغلاق إعدادات النظام"
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {settings.isLoading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            جارٍ تحميل الإعدادات…
          </p>
        ) : settings.error ? (
          <div className="mt-5 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <p>تعذر تحميل إعدادات النظام.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => void settings.refetch()}
            >
              إعادة المحاولة
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <label className="flex items-start gap-3 rounded-xl border p-4">
              <input
                type="checkbox"
                checked={values.showMinistryWatermarkText}
                onChange={event =>
                  updateValue("showMinistryWatermarkText", event.target.checked)
                }
                className="mt-1 h-4 w-4 accent-[#10233f]"
              />
              <span className="text-sm font-bold">
                إظهار العلامة الأمنية النصية خلف صفحات الوثيقة
              </span>
            </label>

            <label className="block rounded-xl border p-4">
              <span className="mb-2 block text-sm font-bold">
                نص العلامة الأمنية
              </span>
              <input
                type="text"
                maxLength={255}
                value={values.watermarkText}
                onChange={event =>
                  updateValue("watermarkText", event.target.value)
                }
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
            </label>

            <label className="block rounded-xl border p-4">
              <span className="flex items-center justify-between gap-3 text-sm font-bold">
                <span>شفافية العلامة الأمنية</span>
                <span className="tabular-nums">
                  {values.watermarkOpacityPercent}%
                </span>
              </span>
              <input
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
                aria-label="نسبة شفافية العلامة الأمنية"
                className="mt-3 w-full accent-[#10233f]"
              />
            </label>

            <label className="block rounded-xl border p-4">
              <span className="flex items-center justify-between gap-3 text-sm font-bold">
                <span>حجم نص العلامة الأمنية</span>
                <output className="tabular-nums">
                  {values.watermarkTextSizePercent}%
                </output>
              </span>
              <input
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
                aria-label="حجم نص العلامة الأمنية"
                className="mt-3 w-full accent-[#10233f]"
              />
              <span className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>أصغر</span>
                <span>أكبر</span>
              </span>
            </label>

            <label className="block rounded-xl border p-4">
              <span className="flex items-center justify-between gap-3 text-sm font-bold">
                <span>حجم شعار العلامة المائية</span>
                <output className="tabular-nums">
                  {values.watermarkScalePercent}%
                </output>
              </span>
              <input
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
                aria-label="حجم شعار العلامة المائية"
                className="mt-3 w-full accent-[#10233f]"
              />
              <span className="mt-1 flex justify-between text-xs text-muted-foreground">
                <span>أصغر</span>
                <span>أكبر</span>
              </span>
            </label>

            <div className="rounded-xl border p-4">
              <h3 className="font-bold">هوامش الصفحة</h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                طبّق هوامش جاهزة على الصفحات الأربع، وتظهر مباشرة في معاينة A4
                والطباعة.
              </p>
              <label className="mt-3 block space-y-1 text-sm">
                <span className="font-medium">نوع الهامش</span>
                <select
                  value={pageMarginPreset}
                  onChange={event => {
                    if (event.target.value === "custom") return;
                    const margin =
                      event.target.value === "narrow" ? 12.7 : 25.4;
                    pageMarginFields.forEach(([key]) =>
                      updateValue(key, margin)
                    );
                  }}
                  className="w-full rounded-lg border bg-background px-3 py-2"
                >
                  <option value="narrow">ضيق — 1.27 سم (نصف بوصة)</option>
                  <option value="normal">عادي — 2.54 سم (بوصة واحدة)</option>
                  <option value="custom" disabled>
                    مخصص — ضبط الهوامش من إعدادات الجهة
                  </option>
                </select>
              </label>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                {pageMarginFields.map(([key, label]) => (
                  <label key={key} className="space-y-1">
                    <span className="block font-medium">{label} (مم)</span>
                    <input
                      type="number"
                      min={0}
                      max={35}
                      step={0.1}
                      value={values[key]}
                      onChange={event =>
                        updateValue(
                          key,
                          Math.max(
                            0,
                            Math.min(35, Number(event.target.value) || 0)
                          )
                        )
                      }
                      className="w-full rounded-lg border bg-background px-3 py-2"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-xl border p-4">
              <h3 className="font-bold">بيانات الترويسة وتاريخ الوثيقة</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                نسّق التاريخ الظاهر في الترويسة، واضبط بيانات المسؤول والشعار.
              </p>
              <label className="mt-3 block space-y-1 text-sm">
                <span className="font-medium">صيغة تاريخ الوثيقة</span>
                <select
                  value={values.documentDateFormat}
                  onChange={event =>
                    updateValue(
                      "documentDateFormat",
                      event.target.value as SettingsForm["documentDateFormat"]
                    )
                  }
                  className="w-full rounded-lg border bg-background px-3 py-2"
                >
                  {DOCUMENT_DATE_FORMATS.map(format => (
                    <option key={format} value={format}>
                      {DOCUMENT_DATE_FORMAT_LABELS[format]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                خيارات الجمع تعرض التاريخ الميلادي والهجري معاً وفق تقويم أم
                القرى، مع إبقاء اليوم نفسه ثابتاً في المعاينة والطباعة.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                  رتبة رئيس الوحدة
                  <input
                    value={values.headerTitle}
                    maxLength={255}
                    onChange={event =>
                      updateValue("headerTitle", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  اسم رئيس الوحدة
                  <input
                    value={values.headerSubtitle}
                    maxLength={255}
                    onChange={event =>
                      updateValue("headerSubtitle", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  صفة المسؤول
                  <input
                    value={values.headerChiefRank}
                    maxLength={120}
                    onChange={event =>
                      updateValue("headerChiefRank", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  اسم الوحدة
                  <input
                    value={values.headerChiefName}
                    maxLength={255}
                    onChange={event =>
                      updateValue("headerChiefName", event.target.value)
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2"
                  />
                </label>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={values.headerShowLogo}
                    onChange={event =>
                      updateValue("headerShowLogo", event.target.checked)
                    }
                  />
                  إظهار شعار الجهة في وسط رأس الوثيقة
                </label>
                <div className="space-y-1 text-sm">
                  <span className="font-medium">تنسيق رأس الوثيقة</span>
                  <p className="text-xs text-muted-foreground">
                    عمودان للنص، مع إمكانية ضبط حجم الشعار من 60 إلى 240 بكسل.
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                <span className="flex justify-between gap-3 font-medium">
                  حجم شعار الوثيقة
                  <output dir="ltr">{values.headerLogoSize}px</output>
                </span>
                <input
                  type="range"
                  min={MIN_HEADER_LOGO_SIZE}
                  max={MAX_HEADER_LOGO_SIZE}
                  step={1}
                  value={values.headerLogoSize}
                  disabled={!values.headerShowLogo}
                  onChange={event =>
                    updateValue("headerLogoSize", Number(event.target.value))
                  }
                  aria-label="حجم شعار الوثيقة بالبكسل"
                  className="mt-3 w-full accent-[#10233f] disabled:opacity-50"
                />
                <span className="mt-1 flex justify-between text-xs text-muted-foreground">
                  <span>{MIN_HEADER_LOGO_SIZE}px</span>
                  <span>{MAX_HEADER_LOGO_SIZE}px</span>
                </span>
              </div>
              {(
                [
                  ["headerTopPaddingMm", "الهامش العلوي"],
                  ["headerHorizontalPaddingMm", "الهامش الأفقي"],
                  ["headerBottomPaddingMm", "الهامش السفلي"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="mt-3 block space-y-1 text-sm">
                  <span className="flex justify-between">
                    {label} <output>{values[key]} مم</output>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={1}
                    value={values[key]}
                    onChange={event =>
                      updateValue(key, Number(event.target.value))
                    }
                    className="w-full accent-[#10233f]"
                  />
                </label>
              ))}
              <label className="mt-4 flex items-center justify-between gap-4 text-sm">
                لون الخط الفاصل
                <input
                  type="color"
                  value={values.headerDividerColor}
                  onChange={event =>
                    updateValue("headerDividerColor", event.target.value)
                  }
                  className="h-10 w-12 cursor-pointer rounded-md border bg-background p-1"
                />
              </label>
            </div>

            <label className="flex items-start gap-3 rounded-xl border p-4">
              <input
                type="checkbox"
                checked={values.showVerificationQr}
                onChange={event =>
                  updateValue("showVerificationQr", event.target.checked)
                }
                className="mt-1 h-4 w-4 accent-[#10233f]"
              />
              <span className="text-sm font-bold">
                إظهار QR للتحقق في وثائق جميع الجهات
              </span>
            </label>

            <p className="rounded-lg bg-muted/60 p-3 text-xs leading-5 text-muted-foreground">
              تُطبّق التغييرات على معاينات ومخرجات الوثائق عند فتحها بعد الحفظ؛
              أما النسخ التي سبق تنزيلها فلا تتغير.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                إلغاء
              </Button>
              <Button
                type="button"
                disabled={
                  !settings.data ||
                  update.isPending ||
                  !values.watermarkText.trim()
                }
                onClick={() => update.mutate(values)}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {update.isPending ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
