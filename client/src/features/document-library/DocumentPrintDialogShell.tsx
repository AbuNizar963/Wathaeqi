import type { ReactNode } from "react";
import { Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import DocumentOperationProgress from "../document-progress/DocumentOperationProgress";
import type { DocumentProgress } from "../document-progress/documentProgress";

type DocumentPrintDialogShellProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelOperation: () => void;
  onPrint: () => void;
  description: string;
  dialogTestId?: string;
  titleTestId?: string;
  children: ReactNode;
  progress: DocumentProgress | null;
  error?: string | null;
  loading: boolean;
  canPrint?: boolean;
  printLabel: string;
  loadingLabel: string;
};

export default function DocumentPrintDialogShell({
  open,
  onOpenChange,
  onCancelOperation,
  onPrint,
  description,
  dialogTestId,
  titleTestId,
  children,
  progress,
  error = null,
  loading,
  canPrint = true,
  printLabel,
  loadingLabel,
}: DocumentPrintDialogShellProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) onCancelOperation();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        data-testid={dialogTestId}
        className="w-[calc(100%-1rem)] max-h-[calc(100dvh-1rem)] max-w-6xl gap-4 overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6"
        dir="rtl"
      >
        <DialogHeader className="min-w-0 items-start gap-4 text-right">
          <DialogTitle
            data-testid={titleTestId}
            className="min-w-0 break-words text-right leading-snug"
          >
            إعدادات الطباعة الاحترافية
          </DialogTitle>
          <DialogDescription className="min-w-0 break-words text-right leading-6">
            {description}
          </DialogDescription>
        </DialogHeader>
        {children}
        {progress ? <DocumentOperationProgress progress={progress} /> : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            onClick={onPrint}
            disabled={loading || !canPrint}
            className="min-h-11 w-full gap-2 sm:w-auto"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Printer className="size-4" />
            )}
            {loading ? loadingLabel : printLabel}
          </Button>
          <Button
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            {loading ? "إلغاء التجهيز" : "إغلاق"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
