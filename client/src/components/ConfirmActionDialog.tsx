import { useCallback, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type ConfirmRequest = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type PendingConfirm = ConfirmRequest & {
  resolve: (confirmed: boolean) => void;
};

/**
 * Promise-based replacement for window.confirm().
 *
 * Usage:
 *   const { confirmAction, confirmDialog } = useConfirmAction();
 *   ...
 *   if (await confirmAction({ title: "حذف؟", destructive: true })) { ... }
 *   ...
 *   {confirmDialog}
 *
 * A second call while a dialog is open resolves the previous request with
 * `false` so no caller can hang waiting for a dialog that was replaced.
 */
export function useConfirmAction() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirmAction = useCallback((request: ConfirmRequest) => {
    return new Promise<boolean>(resolve => {
      pendingRef.current?.resolve(false);
      const next: PendingConfirm = { ...request, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const settle = useCallback((confirmed: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(confirmed);
  }, []);

  const confirmDialog = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={open => {
        if (!open) settle(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title ?? ""}</AlertDialogTitle>
          {pending?.description ? (
            <AlertDialogDescription>
              {pending.description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle(false)}>
            {pending?.cancelLabel ?? "إلغاء"}
          </AlertDialogCancel>
          <AlertDialogAction
            className={
              pending?.destructive
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : undefined
            }
            onClick={() => settle(true)}
          >
            {pending?.confirmLabel ?? "تأكيد"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirmAction, confirmDialog };
}
