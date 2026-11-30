export function useAuth() {
  return {
    user: { id: "overlay-test-user", name: "مستخدم اختبار" },
    logout: async () => undefined,
  };
}

export function useTheme() {
  return {
    theme: "light" as const,
    preference: "system" as const,
    setThemePreference: (_preference: "light" | "dark" | "system") => {},
    switchable: true,
  };
}

export function usePwaInstall() {
  return {
    canInstall: false,
    isInstalled: false,
    installApp: async () => null,
  };
}

export function useLocation(): [string, (path: string) => void] {
  return ["/overlay-test", () => {}];
}

export const Redirect = () => null;
export const Route = () => null;
export const Switch = () => null;
export const useSearch = () => "";
export const Toaster = () => null;
export const ThemeProvider = ({ children }: { children: unknown }) => children;
export const PwaInstallProvider = ({ children }: { children: unknown }) =>
  children;

export const toast = {
  info: (_message: string) => {},
  error: (_message: string) => {},
};
