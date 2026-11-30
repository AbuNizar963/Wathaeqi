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
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth-session/useAuth";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { usePwaInstall } from "@/contexts/PwaInstallContext";
import { useIsMobile } from "@/hooks/useMobile";

export default function HeaderActions({
  showTheme = true,
  showMenu = true,
}: {
  showTheme?: boolean;
  showMenu?: boolean;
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
      className="flex items-center gap-2"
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
                className="h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
              >
                <Menu className="h-5 w-5" />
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
            </DrawerContent>
          </Drawer>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="الحساب والمساعدة"
                title="الحساب والمساعدة"
                data-testid="header-account-help-trigger"
                className="h-10 w-10 rounded-xl border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-64">
              <DropdownMenuLabel className="text-right text-xs font-bold text-muted-foreground">
                الحساب والمساعدة
              </DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  setLocation("/profile");
                }}
                className="cursor-pointer justify-end gap-2"
              >
                <UserRound className="h-4 w-4" />
                <span>الملف الشخصي</span>
              </DropdownMenuItem>
              {canInstall ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => void handleInstall()}
                    className="cursor-pointer justify-end gap-2"
                  >
                    <Download className="h-4 w-4" />
                    <span>تثبيت التطبيق</span>
                  </DropdownMenuItem>
                </>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  setLocation("/terms");
                }}
                className="cursor-pointer justify-end gap-2"
              >
                <FileText className="h-4 w-4" />
                <span>الشروط والأحكام</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setLocation("/about");
                }}
                className="cursor-pointer justify-end gap-2"
              >
                <Info className="h-4 w-4" />
                <span>حول النظام وميزاته</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void logout()}
                className="cursor-pointer justify-end gap-2 text-destructive focus:text-destructive"
              >
                <LogOut className="h-4 w-4" />
                <span>تسجيل الخروج</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      ) : null}
    </div>
  );
}
