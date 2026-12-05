import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { XIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

type AlertDialogHeaderProps = React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
};

function isVisibleAlertDialogHeader(
  child: React.ReactNode
): child is React.ReactElement<AlertDialogHeaderProps> {
  if (
    !React.isValidElement<AlertDialogHeaderProps>(child) ||
    child.type !== AlertDialogHeader
  ) {
    return false;
  }

  return !/(^|\s)(sr-only|hidden)(\s|$)/.test(child.props.className ?? "");
}

function AlertDialogCloseButton() {
  return (
    <AlertDialogPrimitive.Cancel
      data-slot="alert-dialog-close"
      aria-label="إغلاق النافذة"
      title="إغلاق النافذة"
      className="ring-offset-background focus:ring-ring inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <XIcon className="size-4" aria-hidden="true" />
      <span className="sr-only">إغلاق</span>
    </AlertDialogPrimitive.Cancel>
  );
}

function AlertDialog({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />;
}

function AlertDialogTrigger({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>) {
  return (
    <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />
  );
}

function AlertDialogPortal({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
  );
}

function AlertDialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-[80] bg-black/50",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const contentChildren = React.Children.toArray(children);
  const headerIndex = showCloseButton
    ? contentChildren.findIndex(isVisibleAlertDialogHeader)
    : -1;

  if (headerIndex >= 0) {
    const header = contentChildren[
      headerIndex
    ] as React.ReactElement<AlertDialogHeaderProps>;
    contentChildren[headerIndex] = React.cloneElement(header, {
      showCloseButton: true,
    });
  }

  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        className={cn(
          "bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-[80] grid min-h-0 max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto overscroll-contain rounded-lg border p-4 shadow-lg duration-200 sm:max-w-lg sm:p-6",
          className
        )}
        {...props}
      >
        {showCloseButton && headerIndex < 0 ? (
          <div data-slot="alert-dialog-close-row" className="flex justify-end">
            <AlertDialogCloseButton />
          </div>
        ) : null}
        {headerIndex >= 0 ? contentChildren : children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader({
  className,
  children,
  showCloseButton = false,
  ...props
}: AlertDialogHeaderProps) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        "flex min-w-0 items-start justify-between gap-3 text-start",
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
      {showCloseButton ? <AlertDialogCloseButton /> : null}
    </div>
  );
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn("text-lg font-semibold", className)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action>) {
  return (
    <AlertDialogPrimitive.Action
      className={cn(buttonVariants(), className)}
      {...props}
    />
  );
}

function AlertDialogCancel({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel>) {
  return (
    <AlertDialogPrimitive.Cancel
      className={cn(buttonVariants({ variant: "outline" }), className)}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
};
