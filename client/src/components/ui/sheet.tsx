"use client";

import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type SheetHeaderProps = React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
};

function isVisibleSheetHeader(
  child: React.ReactNode
): child is React.ReactElement<SheetHeaderProps> {
  if (
    !React.isValidElement<SheetHeaderProps>(child) ||
    child.type !== SheetHeader
  ) {
    return false;
  }

  return !/(^|\s)(sr-only|hidden)(\s|$)/.test(child.props.className ?? "");
}

function SheetCloseButton() {
  return (
    <SheetPrimitive.Close
      data-slot="sheet-close"
      aria-label="إغلاق النافذة"
      title="إغلاق النافذة"
      className="ring-offset-background focus:ring-ring inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <XIcon className="size-4" aria-hidden="true" />
      <span className="sr-only">إغلاق</span>
    </SheetPrimitive.Close>
  );
}

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-[80] bg-black/50",
        className
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  const contentChildren = React.Children.toArray(children);
  const headerIndex = showCloseButton
    ? contentChildren.findIndex(isVisibleSheetHeader)
    : -1;

  if (headerIndex >= 0) {
    const header = contentChildren[
      headerIndex
    ] as React.ReactElement<SheetHeaderProps>;
    contentChildren[headerIndex] = React.cloneElement(header, {
      showCloseButton: true,
    });
  }

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "bg-background data-[state=open]:animate-in data-[state=closed]:animate-out fixed z-[80] flex min-h-0 max-h-[100dvh] flex-col gap-4 overflow-y-auto overscroll-contain shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500",
          side === "right" &&
            "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm",
          side === "left" &&
            "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm",
          side === "top" &&
            "data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b",
          side === "bottom" &&
            "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto max-h-[85dvh] rounded-t-2xl border-t pb-[max(1rem,env(safe-area-inset-bottom))]",
          className
        )}
        {...props}
      >
        {side === "bottom" ? (
          <div
            data-slot="sheet-handle"
            aria-hidden="true"
            className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-muted-foreground/30"
          />
        ) : null}
        {showCloseButton && headerIndex < 0 ? (
          <div
            data-slot="sheet-close-row"
            className="flex justify-end px-4 pt-4"
          >
            <SheetCloseButton />
          </div>
        ) : null}
        {headerIndex >= 0 ? contentChildren : children}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({
  className,
  children,
  showCloseButton = false,
  ...props
}: SheetHeaderProps) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        "flex min-w-0 items-start justify-between gap-3 p-4",
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1 space-y-1.5">{children}</div>
      {showCloseButton ? <SheetCloseButton /> : null}
    </div>
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-foreground font-semibold", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
