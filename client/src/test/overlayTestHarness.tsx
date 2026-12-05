import { useState } from "react";
import { createRoot } from "react-dom/client";
import HeaderActions from "@/components/HeaderActions";
import { Button } from "@/components/ui/button";
import DocumentStudioPrintDialog from "@/features/document-studio/DocumentStudioPrintDialog";
import DocumentVersionHistory from "@/features/document-studio/DocumentVersionHistory";
import RecentDocumentRow from "@/features/workspace/RecentDocumentRow";
import type {
  DocumentVersionSummary,
  OfficialDocument,
} from "@shared/documentStudio";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import "@/index.css";

function OverlayTestHarness() {
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [restoredVersion, setRestoredVersion] = useState<number | null>(null);
  const versions: DocumentVersionSummary[] = Array.from(
    { length: 12 },
    (_, index) => ({
      version: index + 1,
      savedAt: new Date(Date.UTC(2026, 0, 1, 9, index)).toISOString(),
      savedByUserId: "responsive-test-user",
      title: `نسخة تجريبية رقم ${index + 1} للاختبار المتجاوب`,
    })
  );
  const recentDocument: Pick<
    OfficialDocument,
    "title" | "subject" | "category" | "serialCode" | "status"
  > = {
    title:
      "كتاب رسمي بعنوان طويل لاختبار ظهور النص كاملًا دون اختصار حاد على الهاتف والتابلت والكمبيوتر",
    subject:
      "موضوع الوثيقة طويل عمدًا للتحقق من التفافه ووضوح رقم الوثيقة والحالة والتاريخ",
    category: "إداري",
    serialCode: "WTH-2026-004281",
    status: "draft",
  };

  return (
    <main
      data-testid="responsive-ui-test-harness"
      className="min-h-screen bg-background p-4 text-foreground"
      dir="rtl"
    >
      <header className="flex justify-end">
        <HeaderActions />
      </header>

      <section className="mt-8 flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button>فتح نافذة الحوار</Button>
          </DialogTrigger>
          <DialogContent dir="rtl" data-testid="overlay-dialog-content">
            <DialogHeader>
              <DialogTitle data-testid="overlay-dialog-title">
                عنوان طويل لاختبار تباعد زر الإغلاق عن النص العربي
              </DialogTitle>
              <DialogDescription data-testid="overlay-dialog-description">
                وصف توضيحي طويل يلتف على عدة أسطر لقياس التخطيط المرن في شاشات
                الهاتف والتابلت وسطح المكتب.
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-lg border bg-muted/30 p-3 text-sm">
              محتوى النافذة يظل قابلاً للقراءة والتمرير ولا يختفي خلف زر
              الإغلاق.
            </p>
          </DialogContent>
        </Dialog>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">فتح نافذة التأكيد</Button>
          </AlertDialogTrigger>
          <AlertDialogContent dir="rtl" data-testid="overlay-alert-content">
            <AlertDialogHeader>
              <AlertDialogTitle data-testid="overlay-alert-title">
                تأكيد إجراء بعنوان عربي طويل
              </AlertDialogTitle>
              <AlertDialogDescription data-testid="overlay-alert-description">
                هل تريد المتابعة؟ سيبقى نص التنبيه بعيداً عن زر الإغلاق في كل
                المقاسات.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction>متابعة</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline">فتح Bottom Sheet</Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            dir="rtl"
            data-testid="overlay-sheet-content"
            className="mx-auto w-full max-w-lg"
          >
            <SheetHeader>
              <div className="space-y-1.5">
                <SheetTitle data-testid="overlay-sheet-title">
                  إعدادات تجريبية
                </SheetTitle>
                <SheetDescription data-testid="overlay-sheet-description">
                  اختبار المقبض وموضع زر الإغلاق في قائمة سفلية.
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="px-4 pb-4">محتوى القائمة السفلية</div>
          </SheetContent>
        </Sheet>
      </section>

      <header className="app-header mt-8 flex min-w-0 items-center justify-between gap-2 border-b bg-card px-3 py-2">
        <div className="app-header-branding flex min-w-0 items-center gap-2">
          <Button variant="outline" size="icon" aria-label="قائمة جانبية">
            W
          </Button>
          <strong className="min-w-0 truncate">الهيدر التجريبي</strong>
          <span className="app-header-status hidden shrink-0 rounded-full bg-emerald-500/10 px-2 py-1 text-xs xl:flex">
            النظام متصل
          </span>
        </div>
        <Button
          className="app-header-quick-search hidden lg:flex"
          variant="outline"
        >
          بحث سريع
        </Button>
      </header>

      <section className="mt-6 space-y-3" aria-label="فحص التبويبات والفلاتر">
        <div
          className="document-studio-tabs"
          role="tablist"
          aria-label="مساحات الوثائق التجريبية"
          data-testid="responsive-studio-tabs"
        >
          <Button role="tab">الوثائق</Button>
          <Button role="tab">الأرشيف</Button>
          <Button role="tab">القوالب</Button>
          <Button role="tab">الملفات المرفقة</Button>
        </div>
        <nav
          className="document-status-tabs"
          aria-label="فلاتر الحالة التجريبية"
          data-testid="responsive-status-tabs"
        >
          <Button>الكل</Button>
          <Button>مسودات</Button>
          <Button>صادرة</Button>
          <Button>مؤرشفة</Button>
        </nav>
        <Button
          className="document-studio-more-actions md:hidden"
          data-testid="responsive-more-actions"
          variant="outline"
        >
          المزيد
        </Button>
      </section>

      <section className="mt-6" aria-label="فحص سجل إصدارات الوثيقة">
        <DocumentVersionHistory
          versions={versions}
          expanded={historyExpanded}
          onExpandedChange={setHistoryExpanded}
          isLoading={false}
          canRestore
          hasUnsavedChanges={false}
          isRestoring={false}
          onRestore={setRestoredVersion}
        />
        <p data-testid="responsive-restored-version" role="status">
          {restoredVersion ? `تم اختيار النسخة ${restoredVersion}` : ""}
        </p>
      </section>

      <section className="mt-6" aria-label="فحص أحدث الوثائق">
        <div className="divide-y overflow-hidden rounded-xl border">
          <RecentDocumentRow
            document={recentDocument}
            dateLabel="2026/12/01"
            onOpen={() => undefined}
            onPrint={() => undefined}
          />
        </div>
      </section>

      <section className="mt-6 pb-8">
        <Button
          onClick={() => setPrintOpen(true)}
          data-testid="responsive-print-trigger"
        >
          فتح إعداد طباعة الوثيقة
        </Button>
      </section>
      <DocumentStudioPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        title="كتاب رسمي طويل للاختبار المتجاوب ومنع التداخل"
        pageElement={null}
      />
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing test root");

createRoot(root).render(<OverlayTestHarness />);
