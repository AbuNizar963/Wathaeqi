import { createRoot } from "react-dom/client";
import HeaderActions from "@/components/HeaderActions";
import { Button } from "@/components/ui/button";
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
  return (
    <main className="min-h-screen bg-background p-4 text-foreground">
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
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing test root");

createRoot(root).render(<OverlayTestHarness />);
