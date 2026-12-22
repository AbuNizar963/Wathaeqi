import { lazy, Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch, useSearch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import DashboardLayout from "./components/DashboardLayout";
import { legacyWorkspaceTarget } from "./features/document-studio/workspaceRoutes";
import { ThemeProvider } from "./contexts/ThemeContext";
import { PwaInstallProvider } from "./contexts/PwaInstallContext";

const NotFound = lazy(() => import("@/pages/NotFound"));
const OwnerUserManagement = lazy(
  () => import("./features/users/OwnerUserManagement")
);
const PlatformDocumentSettingsPage = lazy(
  () => import("./features/platform-settings/PlatformDocumentSettingsPage")
);
const WorkspacePage = lazy(() => import("./features/workspace/WorkspacePage"));
const DocumentStudioPage = lazy(
  () => import("./features/document-studio/DocumentStudioPage")
);
const AuditLogPage = lazy(() => import("./features/audit/AuditLogPage"));
const Profile = lazy(() => import("./features/users/Profile"));
const About = lazy(() => import("./pages/About"));
const Terms = lazy(() => import("./pages/Terms"));

function DashboardPage({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DashboardLayout>{children}</DashboardLayout>
      <OwnerUserManagementPortal />
    </>
  );
}

function OwnerUserManagementPortal() {
  const [openSignal, setOpenSignal] = useState(0);

  useEffect(() => {
    const requestOpen = () => setOpenSignal(current => current + 1);
    window.addEventListener("open-owner-user-management", requestOpen);
    return () =>
      window.removeEventListener("open-owner-user-management", requestOpen);
  }, []);

  if (openSignal === 0) return null;

  return (
    <Suspense fallback={null}>
      <OwnerUserManagement openSignal={openSignal} />
    </Suspense>
  );
}

function LegacyWorkspaceRoute() {
  const search = useSearch();
  return (
    <Redirect to={legacyWorkspaceTarget(search ? `?${search}` : "")} replace />
  );
}

function Router() {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-screen items-center justify-center p-6 text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          جارٍ تحميل الصفحة...
        </div>
      }
    >
      <Switch>
        <Route path="/profile">
          <DashboardPage>
            <Profile />
          </DashboardPage>
        </Route>
        <Route path="/settings">
          <DashboardPage>
            <PlatformDocumentSettingsPage />
          </DashboardPage>
        </Route>
        <Route path="/documents">
          <DashboardPage>
            <DocumentStudioPage />
          </DashboardPage>
        </Route>
        <Route path="/studio" component={LegacyWorkspaceRoute} />
        <Route path="/dashboard">
          <DashboardPage>
            <WorkspacePage section="dashboard" />
          </DashboardPage>
        </Route>
        <Route path="/contacts">
          <DashboardPage>
            <WorkspacePage section="contacts" />
          </DashboardPage>
        </Route>
        <Route path="/notifications">
          <DashboardPage>
            <WorkspacePage section="notifications" />
          </DashboardPage>
        </Route>
        <Route path="/users">
          <DashboardPage>
            <WorkspacePage section="users" />
          </DashboardPage>
        </Route>
        <Route path="/audit-log">
          <DashboardPage>
            <AuditLogPage />
          </DashboardPage>
        </Route>
        <Route path="/about">
          <DashboardPage>
            <About />
          </DashboardPage>
        </Route>
        <Route path="/terms" component={Terms} />
        <Route path="/" component={LegacyWorkspaceRoute} />
        <Route path="/404">
          <DashboardPage>
            <NotFound />
          </DashboardPage>
        </Route>
        <Route>
          <DashboardPage>
            <NotFound />
          </DashboardPage>
        </Route>
      </Switch>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <PwaInstallProvider>
          <TooltipProvider>
            <Toaster />
            <Router />
          </TooltipProvider>
        </PwaInstallProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
