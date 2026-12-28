import { useState } from "react";
import {
  Download,
  FileText,
  Info,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
  SunMoon,
  UserRound,
} from "lucide-react";
import { useTheme, type ThemePreference } from "@/contexts/ThemeContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth-session/useAuth";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { usePwaInstall } from "@/contexts/PwaInstallContext";
import { useIsMobile } from "@/hooks/useMobile";

export default function HeaderActions({
  showTheme = true,
  showMenu = true,
  mobileBottomNav = false,
}: {
  showTheme?: boolean;
  showMenu?: boolean;
  mobileBottomNav?: boolean;
}) {
  const { preference, setThemePreference } = useTheme();
  const { user, logout } = useAuth();
  const [, setLocation] = useLocation();
  const { canInstall, installApp } = usePwaInstall();
  const isMobile = useIsMobile();
  const [themeSheetOpen, setThemeSheetOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  const handleInstall = async () => {
    try {
      const outcome = await installApp();
      if (outcome === "accepted") {
        toast.info("قبل المتصفح طلب التثبيت. أكمل خطوات التثبيت الظاهرة.");
      } else if (outcome === "dismissed") {
        toast.info("لم يتم تثبيت التطبيق.");
      }
    } catch {
      toast.error("تعذر بدء تثبيت وثائقي. حاول مرة أخرى من المتصفح.");
    }
  };

  const navigate = (path: string) => {
    setLocation(path);
    setAccountSheetOpen(false);
  };

  if (!user) {
    return null;
  }

  return (
    <div
      dir="rtl"
      className={
        mobileBottomNav
          ? "flex min-h-14 flex-col items-center justify-center gap-1"
          : "flex items-center gap-2"
      }
      aria-label="إجراءات الصفحة"
    >
      {showTheme ? (
        isMobile ? (
          <Drawer open={themeSheetOpen} onOpenChange={setThemeSheetOpen}>
            <DrawerTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="مظهر الواجهة"
                title="إعدادات المظهر"
                data-testid="header-theme-trigger"
                className="h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
              >
                <SunMoon className="h-5 w-5" />
              </Button>
            </DrawerTrigger>
            <DrawerContent
              dir="rtl"
              data-testid="header-theme-sheet"
              className="mx-auto w-full max-w-lg rounded-t-2xl border-x border-border/80 bg-background px-2"
            >
              <DrawerHeader>
                <div className="space-y-1">
                  <DrawerTitle>مظهر الواجهة</DrawerTitle>
                  <DrawerDescription>
                    اختر مظهر وثائقي المناسب لجهازك.
                  </DrawerDescription>
                </div>
              </DrawerHeader>
              <div className="space-y-1 px-2 pb-4">
                <Button
                  type="button"
                  variant={preference === "system" ? "secondary" : "ghost"}
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => {
                    setThemePreference("system");
                    setThemeSheetOpen(false);
                  }}
                >
                  <span>تلقائي حسب الجهاز</span>
                  <Monitor className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant={preference === "light" ? "secondary" : "ghost"}
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => {
                    setThemePreference("light");
                    setThemeSheetOpen(false);
                  }}
                >
                  <span>الوضع الفاتح</span>
                  <Sun className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant={preference === "dark" ? "secondary" : "ghost"}
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => {
                    setThemePreference("dark");
                    setThemeSheetOpen(false);
                  }}
                >
                  <span>الوضع الداكن</span>
                  <Moon className="size-4 shrink-0" aria-hidden="true" />
                </Button>
              </div>
            </DrawerContent>
          </Drawer>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="مظهر الواجهة"
                title="إعدادات المظهر"
                className="h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
              >
                <SunMoon className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-56">
              <DropdownMenuLabel className="text-right text-xs font-bold text-muted-foreground">
                مظهر الواجهة
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={preference}
                onValueChange={value =>
                  setThemePreference(value as ThemePreference)
                }
              >
                <DropdownMenuRadioItem
                  value="system"
                  className="cursor-pointer justify-end gap-2"
                >
                  <Monitor className="h-4 w-4" />
                  <span>تلقائي حسب الجهاز</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="light"
                  className="cursor-pointer justify-end gap-2"
                >
                  <Sun className="h-4 w-4" />
                  <span>الوضع الفاتح</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="dark"
                  className="cursor-pointer justify-end gap-2"
                >
                  <Moon className="h-4 w-4" />
                  <span>الوضع الداكن</span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      ) : null}

      {showMenu ? (
        isMobile ? (
          <Drawer open={accountSheetOpen} onOpenChange={setAccountSheetOpen}>
            <DrawerTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="الحساب والمساعدة"
                title="الحساب والمساعدة"
                data-testid="header-account-help-trigger"
                className={
                  mobileBottomNav
                    ? "flex h-auto min-h-0 flex-col items-center justify-center gap-1 rounded-xl border-0 bg-transparent p-0 text-[10px] font-semibold text-muted-foreground shadow-none hover:bg-muted/70 hover:text-foreground"
                    : "h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
                }
              >
                <Menu
                  className={mobileBottomNav ? "h-5 w-5" : "h-5 w-5"}
                  aria-hidden="true"
                />
                {mobileBottomNav ? <span>المزيد</span> : null}
              </Button>
            </DrawerTrigger>
            <DrawerContent
              dir="rtl"
              data-testid="header-account-help-sheet"
              className="mx-auto w-full max-w-lg rounded-t-2xl border-x border-border/80 bg-background px-2"
            >
              <DrawerHeader>
                <div className="space-y-1">
                  <DrawerTitle>الحساب والمساعدة</DrawerTitle>
                  <DrawerDescription>
                    الوصول إلى حسابك ومعلومات وثائقي.
                  </DrawerDescription>
                </div>
              </DrawerHeader>
              <div className="space-y-1 px-2 pb-4">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => navigate("/profile")}
                >
                  <span>الملف الشخصي</span>
                  <UserRound className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                {canInstall ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full justify-between rounded-xl px-3"
                    onClick={() => {
                      void handleInstall();
                      setAccountSheetOpen(false);
                    }}
                  >
                    <span>تثبيت التطبيق</span>
                    <Download className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                ) : null}
                <div role="separator" className="my-2 h-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => {
                    setLocation("/terms");
                    setAccountSheetOpen(false);
                  }}
                >
                  <span>الشروط والأحكام</span>
                  <FileText className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12 w-full justify-between rounded-xl px-3"
                  onClick={() => {
                    setLocation("/about");
                    setAccountSheetOpen(false);
                  }}
                >
                  <span>حول النظام وميزاته</span>
                  <Info className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                <div role="separator" className="my-2 h-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12 w-full justify-between rounded-xl px-3 text-destructive hover:text-destructive"
                  onClick={() => {
                    void logout();
                    setAccountSheetOpen(false);
                  }}
                >
                  <span>تسجيل الخروج</span>
                  <LogOut className="size-4 shrink-0" aria-hidden="true" />
                </Button>
              </div>
            </DrawerContent>
          </Drawer>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="الحساب والمساعدة"
              title="الحساب والمساعدة"
              data-testid="header-account-help-trigger"
              className="h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
              onClick={() => setAccountSheetOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <Dialog open={accountSheetOpen} onOpenChange={setAccountSheetOpen}>
              <DialogContent
                dir="rtl"
                data-testid="header-account-help-dialog"
                className="w-[calc(100%-2rem)] max-w-sm gap-4 rounded-2xl p-4 sm:p-5"
              >
                <DialogHeader className="items-start text-right">
                  <DialogTitle className="text-right">
                    الحساب والمساعدة
                  </DialogTitle>
                  <DialogDescription className="text-right">
                    الوصول إلى حسابك ومعلومات وثائقي.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full justify-between rounded-xl px-3"
                    onClick={() => navigate("/profile")}
                  >
                    <span>الملف الشخصي</span>
                    <UserRound className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                  {canInstall ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 w-full justify-between rounded-xl px-3"
                      onClick={() => {
                        void handleInstall();
                        setAccountSheetOpen(false);
                      }}
                    >
                      <span>تثبيت التطبيق</span>
                      <Download
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    </Button>
                  ) : null}
                  <div role="separator" className="my-2 h-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full justify-between rounded-xl px-3"
                    onClick={() => navigate("/terms")}
                  >
                    <span>الشروط والأحكام</span>
                    <FileText className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full justify-between rounded-xl px-3"
                    onClick={() => navigate("/about")}
                  >
                    <span>حول النظام وميزاته</span>
                    <Info className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                  <div role="separator" className="my-2 h-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full justify-between rounded-xl px-3 text-destructive hover:text-destructive"
                    onClick={() => {
                      void logout();
                      setAccountSheetOpen(false);
                    }}
                  >
                    <span>تسجيل الخروج</span>
                    <LogOut className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </>
        )
      ) : null}
    </div>
  );
}
