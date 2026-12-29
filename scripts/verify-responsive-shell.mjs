import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

async function readProjectFile(relativePath) {
  return readFile(new URL(relativePath, `file://${projectRoot}/`), "utf8");
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function countOccurrences(source, needle) {
  return source.split(needle).length - 1;
}

const [
  indexHtml,
  manifest,
  brandMark,
  dashboardLayout,
  headerActions,
  sidebarLayout,
  appRoutes,
  settingsPage,
  documentStudio,
  documentLibraryDashboard,
  documentStudioDesktopStyles,
  documentLibraryPage,
  documentStudioPrintDialog,
  documentPrintSections,
  documentLetterhead,
  documentSignatureBlock,
  documentWatermarkComponent,
  platformDocumentPreview,
  workspacePage,
  workspaceWelcome,
  workspaceRouter,
  globalStyles,
  pwaInstallContext,
  serviceWorker,
  ownerUserManagement,
  liveDomSmoke,
] = await Promise.all(
  [
    "client/index.html",
    "client/public/manifest.json",
    "client/src/components/BrandMark.tsx",
    "client/src/components/DashboardLayout.tsx",
    "client/src/components/HeaderActions.tsx",
    "client/src/components/ui/sidebar.tsx",
    "client/src/App.tsx",
    "client/src/features/platform-settings/PlatformDocumentSettingsPage.tsx",
    "client/src/features/document-studio/DocumentStudioPage.tsx",
    "client/src/features/document-studio/DocumentStudioLibraryDashboard.tsx",
    "client/src/features/document-studio/documentStudioDesktop.css",
    "client/src/features/document-library/DocumentLibraryPage.tsx",
    "client/src/features/document-studio/DocumentStudioPrintDialog.tsx",
    "client/src/features/document-studio/documentPrintSections.ts",
    "client/src/features/document-studio/DocumentLetterhead.tsx",
    "client/src/features/document-studio/DocumentSignatureBlock.tsx",
    "client/src/features/document-studio/DocumentWatermark.tsx",
    "client/src/features/platform-settings/PlatformDocumentPreview.tsx",
    "client/src/features/workspace/WorkspacePage.tsx",
    "client/src/features/document-studio/WorkspaceWelcome.tsx",
    "server/features/workspace/workspaceRouter.ts",
    "client/src/index.css",
    "client/src/contexts/PwaInstallContext.tsx",
    "client/public/sw.js",
    "client/src/features/users/OwnerUserManagement.tsx",
    "scripts/document-studio-live-dom-smoke.mjs",
  ].map(readProjectFile)
);

const viewportMatch = indexHtml.match(
  /<meta\s+name="viewport"\s+content="([^"]+)"\s*\/>/i
);

assert(
  viewportMatch?.[1].includes("width=device-width"),
  "The application shell must declare a width=device-width viewport."
);

assert(
  dashboardLayout.includes(
    `if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (isMobile) setOpenMobile(false);
        setSearchOpen(true);
      }`
  ),
  "Quick search must close the mobile drawer before opening its dialog layer."
);

assert(
  brandMark.includes("assets/icons/icon-192x192.png") &&
    brandMark.includes('alt="رمز وثائقي"') &&
    manifest.includes('"src": "./assets/icons/icon-192x192.png"') &&
    manifest.includes('"src": "./assets/icons/icon-512x512.png"') &&
    manifest.includes('"purpose": "any"') &&
    manifest.includes('"purpose": "maskable"') &&
    manifest.includes('"start_url": "./"') &&
    manifest.includes('"scope": "./"') &&
    manifest.includes('"theme_color": "#0B1428"') &&
    manifest.includes('"background_color": "#0B1428"') &&
    indexHtml.includes('href="./favicon.ico"') &&
    indexHtml.includes('href="./assets/icons/favicon-32x32.png"') &&
    indexHtml.includes('href="./assets/icons/icon-192x192.png"') &&
    indexHtml.includes('href="./assets/icons/apple-touch-icon.png"') &&
    indexHtml.includes('href="./manifest.json"') &&
    indexHtml.includes('content="#0B1428"') &&
    serviceWorker.includes("assets/icons/icon-192x192.png"),
  "The official Wathaeqi icon, browser links, PWA manifest, service-worker shell, and browser chrome must share the new identity."
);

// prettier-ignore
assert(
  dashboardLayout.includes(
    '<h1 className="min-w-0 truncate text-sm font-semibold text-foreground">'
  ) &&
    dashboardLayout.includes('aria-label="فتح القائمة الجانبية الكاملة"') &&
    dashboardLayout.includes('aria-label="الإشعارات"') &&
    dashboardLayout.includes("<HeaderActions showTheme showMenu={false} />"),
  "The mobile top bar must expose the page title, navigation drawer, notifications, and theme controls."
);

assert(
  dashboardLayout.includes('<BrandMark size="sm" />') &&
    dashboardLayout.includes("وثائقي") &&
    dashboardLayout.includes("النظام متصل") &&
    !dashboardLayout.includes("TELEGRAM OPERATIONS"),
  "The top bar must contain the brand, title, and status while the legacy label is removed."
);

assert(
  dashboardLayout.includes(
    "const showSidebarBrand = isMobile || !isCollapsed;"
  ) && dashboardLayout.includes("{showSidebarBrand ? ("),
  "The sidebar brand must be visible on mobile and only when the desktop sidebar is expanded."
);

assert(
  dashboardLayout.includes(
    'isMobile\n                    ? "إغلاق القائمة الجانبية"'
  ) &&
    dashboardLayout.includes('<X className="h-4 w-4" />') &&
    dashboardLayout.includes('? "إغلاق القائمة"'),
  "The mobile drawer must expose a clearly labeled close control instead of the desktop collapse action."
);

assert(
  dashboardLayout.includes("const isMobile = useIsMobile();") &&
    dashboardLayout.includes("useState(() => !isMobile)") &&
    dashboardLayout.includes('collapsible={isMobile ? "offcanvas" : "icon"}') &&
    dashboardLayout.includes("isMobile && openMobile") &&
    dashboardLayout.includes('"z-[60]"') &&
    dashboardLayout.includes("fixed inset-0 z-20") &&
    dashboardLayout.includes("setOpenMobile(false)"),
  "The desktop sidebar must overlay the page and close through its backdrop."
);

assert(
  dashboardLayout.includes(
    "flex h-14 shrink-0 items-center justify-between border-b"
  ) &&
    dashboardLayout.includes('dir="rtl"') &&
    dashboardLayout.includes("<HeaderActions />") &&
    dashboardLayout.includes(
      '<SidebarTrigger\n                className="h-10 w-10 shrink-0'
    ),
  "The desktop sidebar must expose its open button in a dedicated top bar."
);

assert(
  sidebarLayout.includes('collapsible === "offcanvas"') &&
    sidebarLayout.includes('"w-0"') &&
    sidebarLayout.includes('const SIDEBAR_WIDTH_ICON = "4.5rem"'),
  "An offcanvas sidebar must not reserve layout width for the page content."
);

assert(
  dashboardLayout.includes('event.key.toLowerCase() === "k"') &&
    dashboardLayout.includes('aria-label="البحث السريع، الاختصار Ctrl K"') &&
    dashboardLayout.includes('aria-label="فتح البحث السريع"') &&
    dashboardLayout.includes('aria-label="فتح القائمة الجانبية الكاملة"') &&
    dashboardLayout.includes("<CommandDialog"),
  "The desktop shell must expose a searchable command palette with the Ctrl+K shortcut."
);

// prettier-ignore
assert(
  dashboardLayout.includes("<HeaderActions showTheme showMenu={false} />") &&
    dashboardLayout.includes(
      '<HeaderActions showTheme={false} mobileBottomNav />'
    ) &&
    dashboardLayout.includes("mobile-bottom-nav-account") &&
    headerActions.includes("mobileBottomNav?: boolean") &&
    headerActions.includes("mobileBottomNav ? <span>المزيد</span> : null") &&
    dashboardLayout.includes("grid grid-cols-5") &&
    dashboardLayout.includes('aria-label="فتح البحث السريع"') &&
    dashboardLayout.includes('aria-label="فتح القائمة الجانبية الكاملة"') &&
    dashboardLayout.includes("onClick={() => setOpenMobile(true)}"),
  "The mobile bottom bar must restore the account/help options menu while the separate top-bar control continues to open the navigation drawer."
);

// prettier-ignore
assert(
  dashboardLayout.includes('aria-label="التنقل الرئيسي"') &&
    dashboardLayout.includes(
      'aria-label="التنقل الرئيسي"\n          dir="rtl"'
    ) &&
    dashboardLayout.includes("grid grid-cols-5") &&
    dashboardLayout.includes(
      'paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))"'
    ) &&
    dashboardLayout.includes("mobile-bottom-nav-account") &&
    dashboardLayout.includes(
      '<HeaderActions showTheme={false} mobileBottomNav />'
    ) &&
    dashboardLayout.includes("إنشاء جديد") &&
    dashboardLayout.includes("جهات الاتصال") &&
    dashboardLayout.includes("<span>بحث</span>") &&
    dashboardLayout.includes(
      'height: "calc(52px + env(safe-area-inset-top))"'
    ) &&
    dashboardLayout.includes('paddingTop: "env(safe-area-inset-top)"') &&
    dashboardLayout.includes('setLocation("/documents?create=1")') &&
    dashboardLayout.includes("إنشاء جديد") &&
    dashboardLayout.includes('aria-label="فتح البحث السريع"') &&
    dashboardLayout.includes("<Search className=\"h-5 w-5\" />") &&
    dashboardLayout.includes("h-[52px]"),
  "The mobile navigation must keep dashboard, documents, create, and search alongside the restored account/help menu with safe-area spacing."
);

assert(
  dashboardLayout.includes('aria-label="فتح القائمة الجانبية الكاملة"') &&
    dashboardLayout.includes("onClick={() => setOpenMobile(true)}") &&
    dashboardLayout.includes("aria-expanded={openMobile}") &&
    dashboardLayout.includes('variant="outline"') &&
    dashboardLayout.includes(
      "border-border/70 bg-background/95 shadow-sm backdrop-blur transition-colors hover:bg-accent"
    ) &&
    headerActions.includes('setLocation("/terms")') &&
    headerActions.includes('setLocation("/about")') &&
    headerActions.includes("الملف الشخصي") &&
    headerActions.includes("تثبيت التطبيق") &&
    headerActions.includes("الشروط والأحكام") &&
    headerActions.includes("حول النظام وميزاته") &&
    headerActions.includes("تسجيل الخروج"),
  "The top-bar drawer trigger must remain independent while the bottom account menu retains working terms and About routes."
);

assert(
  dashboardLayout.includes('collapsible={isMobile ? "offcanvas" : "icon"}') &&
    dashboardLayout.includes("DEFAULT_WIDTH = 240") &&
    sidebarLayout.includes("z-[90]"),
  "The desktop navigation must use a 240px expanded rail and a 72px icon-collapsed state."
);

assert(
  appRoutes.includes('ThemeProvider defaultTheme="light" switchable') &&
    (await readProjectFile("client/src/index.css")).includes(
      "--background: #f4f7f6"
    ) &&
    (await readProjectFile("client/src/index.css")).includes(
      "--card: #152832"
    ) &&
    (await readProjectFile("client/src/index.css")).includes(
      "--primary: #0f766e"
    ),
  "The crisp light theme must be the initial preference while remaining switchable."
);

// prettier-ignore
assert(
  headerActions.includes("if (!user) {\n    return null;\n  }") &&
    headerActions.includes('<SunMoon className="h-5 w-5" />') &&
    headerActions.includes('<Menu className="h-5 w-5" />') &&
    dashboardLayout.includes('<Bell className="h-5 w-5" />') &&
    dashboardLayout.includes('<Search className="h-5 w-5" />'),
  "Header and navigation action icons must share the same 20px visual size."
);

assert(
  globalStyles.includes("@media (pointer: coarse)") &&
    globalStyles.includes("min-height: 44px") &&
    globalStyles.includes("@media (prefers-reduced-motion: reduce)") &&
    globalStyles.includes("scroll-padding-top") &&
    globalStyles.includes("env(safe-area-inset-left)"),
  "The responsive foundation must support touch-sized controls, reduced motion, safe areas, and anchored scrolling."
);

assert(
  globalStyles.includes("--success: #0b6f59") &&
    globalStyles.includes("--warning: #8a5a1f") &&
    globalStyles.includes("--info: #2e6fae") &&
    globalStyles.includes("--ring: #0f766e"),
  "Semantic status colors and focus indicators must retain the shared accessible palette."
);

assert(
  appRoutes.includes('path="/settings"') &&
    settingsPage.includes("platformDocumentSettings.update"),
  "The owner workspace must expose a real Appwrite-backed document settings page."
);

assert(
  documentStudio.includes("معاينة الوثيقة") &&
    documentStudio.includes("watermarkText") &&
    documentStudio.includes(
      'import DocumentWatermark from "./DocumentWatermark"'
    ) &&
    documentWatermarkComponent.includes("buildDocumentWatermarkCss") &&
    documentStudio.includes("watermarkScalePercent") &&
    documentStudio.includes("editable={!previewMode}"),
  "The document workspace must expose a read-only preview and apply watermark settings."
);

assert(
  platformDocumentPreview.includes("ResponsiveA4Preview") &&
    platformDocumentPreview.includes("DocumentEditor") &&
    platformDocumentPreview.includes("editable={false}") &&
    platformDocumentPreview.includes(
      "scalePercent={settings.watermarkScalePercent}"
    ),
  "Document settings must preview a saved document with the actual read-only print components."
);

assert(
  ["الوثائق", "إدارة المستخدمين", "إعدادات الوثائق"].every(label =>
    dashboardLayout.includes(`label: "${label}"`)
  ),
  "The sidebar must expose the unified document workspace and administrative navigation."
);

assert(
  !dashboardLayout.includes('label: "استوديو الوثائق"'),
  "The document studio must not appear as a separate sidebar item."
);

assert(
  ["/documents", "/dashboard", "/studio", "/users", "/settings"].every(path =>
    appRoutes.includes(`path="${path}"`)
  ),
  "Every restored workspace navigation item must resolve to a registered route."
);

assert(
  !appRoutes.includes("__preview/document-studio-vector-print") &&
    liveDomSmoke.includes(
      'import("/src/features/document-studio/DocumentStudioPrintHarness.tsx")'
    ),
  "The vector print harness must remain directly importable by its browser test without exposing a public application route."
);

assert(
  workspacePage.includes('section === "users"') &&
    !workspacePage.includes('section === "organizations"') &&
    !dashboardLayout.includes('label: "إدارة الجهات"') &&
    !appRoutes.includes('path="/organizations"') &&
    workspacePage.includes("trpc.workspace.administration.overview.useQuery"),
  "The workspace must expose user administration without any organization-management route or navigation."
);

assert(
  workspaceRouter.includes('tableId: "contacts"') &&
    workspaceRouter.includes('tableId: "organizations"') &&
    workspaceRouter.includes('tableId: "users"') &&
    !workspaceRouter.includes('tableId: "audit_logs"') &&
    workspaceRouter.includes("ctx.user.authUserId"),
  "Workspace API reads and writes must use the existing Appwrite tables and scope data to the signed-in owner."
);

assert(
  documentStudio.includes(
    '["system_admin", "organization_admin", "regional_admin"].includes('
  ),
  "Document issuance controls must match the server's authorized administrator roles."
);

assert(
  documentLibraryDashboard.includes('aria-label="تصفية الوثائق حسب الحالة"') &&
    [
      '{ id: "all", label: "الكل", Icon: FileText }',
      '{ id: "draft", label: "مسودات", Icon: Pencil }',
      '{ id: "issued", label: "صادرة", Icon: Send }',
      '{ id: "archived", label: "مؤرشفة", Icon: Archive }',
    ].every(filter => documentLibraryDashboard.includes(filter)) &&
    documentStudio.includes("xl:grid-cols-[280px_minmax(0,1fr)]") &&
    documentStudioDesktopStyles.includes(
      ".document-studio-workspace-grid:has(> .document-library-dashboard)"
    ) &&
    documentStudioDesktopStyles.includes(
      "grid-template-columns: minmax(0, 1fr)"
    ),
  "The document workspace must expose all four status filters and a full-width desktop library."
);

const mobilePreviewActionsCss =
  globalStyles.match(/\.document-preview-actions\s*\{([^}]*)\}/s)?.[1] ?? "";

assert(
  documentStudio.includes('data-testid="document-preview-actions"') &&
    documentStudio.includes('aria-label="إجراءات الوثيقة"') &&
    globalStyles.includes("@media (max-width: 767px)") &&
    mobilePreviewActionsCss.includes("position: static;") &&
    !mobilePreviewActionsCss.includes("position: fixed;") &&
    globalStyles.includes("padding-bottom: 1rem;"),
  "Mobile document preview actions must remain in normal page flow and never cover settings or content."
);

assert(
  [
    '["identity", "الترويسة والهوية"]',
    '["format", "تنسيق الورقة والخط"]',
    '["security", "الأمان والتحقق"]',
  ].every(tab => settingsPage.includes(tab)) &&
    settingsPage.includes('hidden={activeSettingsTab !== "identity"}') &&
    settingsPage.includes('hidden={activeSettingsTab !== "format"}') &&
    settingsPage.includes('hidden={activeSettingsTab !== "security"}'),
  "Document settings must be organized into exactly three focused tabs."
);

assert(
  settingsPage.includes(
    'className="hidden lg:sticky lg:top-24 lg:block lg:self-start"'
  ) &&
    settingsPage.includes(
      'className="document-page-header document-admin-header sticky top-[calc(52px+env(safe-area-inset-top))] z-30 border-b border-border bg-background/95 py-3 backdrop-blur md:top-0"'
    ) &&
    !globalStyles.includes(".document-file-dialog > .sticky") &&
    settingsPage.includes("Dialog open={previewOpen}") &&
    settingsPage.includes("معاينة الوثيقة الرسمية A4") &&
    settingsPage.includes("منطقة إسقاط شعار الجهة") &&
    settingsPage.includes("تراجع عن التعديلات"),
  "Document settings must provide a live desktop A4 preview, a mobile preview dialog, logo drop zone, and undo action."
);

assert(
  workspacePage.includes("open={contactDialogOpen}") &&
    workspacePage.includes("open={userDialogOpen}") &&
    workspacePage.includes("xl:grid-cols-3") &&
    workspacePage.includes("setUserRole.mutate") &&
    !workspacePage.includes("min-w-[620px]") &&
    !workspacePage.includes("min-w-[680px]") &&
    workspaceRouter.includes("setUserRole: platformOwnerProcedure") &&
    workspaceRouter.includes(
      "rowData(row).organizationId !== scope.organizationId"
    ),
  "Contacts and users must use mobile-safe cards and dialogs, with organization-scoped role updates."
);

assert(
  documentStudio.includes("<DocumentStudioLibraryDashboard") &&
    documentStudio.includes(
      ") : selectedDocument || isCreatingDocument ? null : ("
    ) &&
    documentStudio.includes('params.set("document", document.id)') &&
    documentStudio.includes('params.set("edit", "1")') &&
    documentStudio.includes("setImportPrintOpen(true)") &&
    documentStudio.includes("setNativePrintOpen(true)") &&
    documentLibraryDashboard.includes('dir="rtl"') &&
    documentLibraryDashboard.includes("function DocumentTypeSvg(") &&
    documentLibraryDashboard.includes("<DocumentTypeSvg") &&
    documentLibraryDashboard.includes("kind={file.kind}") &&
    [
      'word: { fill: "#2563EB"',
      'pdf: { fill: "#DC2626"',
      'spreadsheet: { fill: "#059669"',
      'presentation: { fill: "#EA580C"',
      'text: { fill: "#0D9488"',
      'image: { fill: "#C026D3"',
    ].every(kind => documentLibraryDashboard.includes(kind)) &&
    documentLibraryDashboard.includes("grid-cols-4") &&
    documentLibraryDashboard.includes("min-w-0") &&
    documentLibraryDashboard.includes("flex-wrap") &&
    documentStudioDesktopStyles.includes("@media (max-width: 380px)") &&
    documentStudioDesktopStyles.includes("unicode-bidi: plaintext"),
  "The document library must open a standalone document workspace and render distinct SVG file-type icons while retaining RTL and working print actions."
);

assert(
  workspacePage.includes(
    'className="hidden shrink-0 flex-col gap-2 md:flex md:min-w-44"'
  ) &&
    workspacePage.includes(
      'className="mt-4 hidden rounded-xl md:inline-flex"'
    ) &&
    workspaceWelcome.includes('className="hidden md:inline-flex"') &&
    !workspacePage.includes(">معاينة</Button>") &&
    !workspacePage.includes("documentsQuery.data?.length ?? 0") &&
    documentStudio.includes("onCreate={() => setCreationDialogOpen(true)}") &&
    documentLibraryDashboard.includes("onClick={onCreate}") &&
    documentLibraryPage.includes("{!embedded ? ("),
  "The mobile dashboard and document workspace must not duplicate global create/navigation actions or repeat a preview button."
);

assert(
  countOccurrences(documentLibraryPage, "setPrintOpen(true)") === 1 &&
    countOccurrences(documentLibraryPage, "deleteDocument.mutate") === 1 &&
    documentStudio.includes(
      "if (selectedDocument.file) setImportPrintOpen(true);"
    ) &&
    documentLibraryPage.includes('title="حذف الوثيقة"') &&
    documentLibraryPage.includes('className="flex justify-end gap-2"') &&
    documentLibraryPage.includes('className="mt-4 grid grid-cols-2') &&
    !documentLibraryPage.includes("sticky bottom-0") &&
    !documentLibraryPage.includes("document-library-fab group fixed"),
  "The document file preview must expose one print action and one delete action, without duplicate controls in the header and action dock."
);

assert(
  documentStudioPrintDialog.includes("showDocumentHeader") &&
    documentStudioPrintDialog.includes("showDocumentFooter") &&
    documentStudioPrintDialog.includes("applyDocumentPrintVisibility") &&
    documentStudioPrintDialog.includes("معاينة A4 خلف هذا الحوار") &&
    documentPrintSections.includes('[data-document-print-section="header"]') &&
    documentPrintSections.includes('[data-document-print-section="footer"]') &&
    documentLetterhead.includes('data-document-print-section="header"') &&
    documentSignatureBlock.includes(
      'data-document-print-section="signature"'
    ) &&
    documentPrintSections.includes(
      '[data-document-print-section="signature"]'
    ) &&
    documentStudio.includes('data-document-print-section="footer"'),
  "Header and footer visibility controls must update the A4 preview and the exact sections used by print/PDF output."
);

assert(
  pwaInstallContext.includes('"beforeinstallprompt"') &&
    pwaInstallContext.includes('"appinstalled"') &&
    pwaInstallContext.includes('"(display-mode: standalone)"') &&
    pwaInstallContext.includes("requestPwaInstall") &&
    headerActions.includes("canInstall") &&
    headerActions.includes("تثبيت التطبيق"),
  "The PWA install action must be captured at app startup and shown only when the browser offers installation."
);

assert(
  serviceWorker.includes('url.pathname === "/api"') &&
    serviceWorker.includes('url.pathname.startsWith("/api/")') &&
    serviceWorker.includes('request.method !== "GET"') &&
    serviceWorker.includes("url.origin !== self.location.origin"),
  "The service worker must bypass API and non-GET requests so private responses are never cached."
);

assert(
  ownerUserManagement.includes(
    'editing ? "contents" : "app-modal-overlay z-[70]"'
  ) &&
    ownerUserManagement.includes(
      'editing ? "hidden" : "app-modal-shell max-w-6xl p-4 sm:p-7"'
    ) &&
    globalStyles.includes(
      "max-height: calc(\n      100dvh -\n        max(1.5rem, env(safe-area-inset-top) + env(safe-area-inset-bottom))\n    );"
    ) &&
    globalStyles.includes("overscroll-behavior: contain;"),
  "Owner-user editing must replace rather than stack over the management surface, and custom overlays must stay within the visible viewport with their own scroll area."
);

const [documentVersionHistory, recentDocumentRow] = await Promise.all([
  readProjectFile(
    "client/src/features/document-studio/DocumentVersionHistory.tsx"
  ),
  readProjectFile("client/src/features/workspace/RecentDocumentRow.tsx"),
]);

assert(
  documentStudio.includes("versionHistoryExpanded") &&
    /listDocumentVersions\.invalidate\(\{\s*id:\s*saved\.id,?\s*\}\)/.test(
      documentStudio
    ) &&
    documentStudio.includes("DocumentVersionHistory") &&
    documentStudio.includes("كل التغييرات محفوظة") &&
    documentStudio.includes("تغييرات غير محفوظة"),
  "Document versions must load on demand, refresh after manual saves, and distinguish persisted from unsaved edits."
);

assert(
  documentVersionHistory.includes("aria-expanded={expanded}") &&
    documentVersionHistory.includes("max-h-56") &&
    documentVersionHistory.includes("overflow-y-auto") &&
    !documentVersionHistory.includes("تُحفظ التعديلات الفعلية فقط") &&
    documentVersionHistory.includes("احفظ التغييرات الحالية"),
  "Version history must remain collapsed by default, compact and internally scrollable, with clear manual-save and restore states."
);

assert(
  workspacePage.includes("RecentDocumentRow") &&
    recentDocumentRow.includes("recent-document-title") &&
    recentDocumentRow.includes("[overflow-wrap:anywhere]") &&
    recentDocumentRow.includes('"serialCode"') &&
    recentDocumentRow.includes('"status"'),
  "Recent documents must display complete wrapped titles, status, date, serial number, and a dedicated print action."
);

assert(
  documentStudioPrintDialog.includes("document-studio-print-dialog") &&
    documentStudioPrintDialog.includes("document-studio-print-title") &&
    documentStudioPrintDialog.includes("max-h-[calc(100dvh-1rem)]") &&
    dashboardLayout.includes("app-header-status hidden") &&
    dashboardLayout.includes("app-header-quick-search hidden") &&
    globalStyles.includes(
      "color-mix(in srgb, var(--brand-gold) 72%, transparent) 56%"
    ) &&
    !globalStyles.includes("#ff3b30 0%"),
  "Print headers must have room for the close control, while the shell header and accent line remain restrained and responsive."
);

console.log(
  "Responsive shell, version history, recent documents, print dialog, overlay navigation, and single-organization checks passed."
);
