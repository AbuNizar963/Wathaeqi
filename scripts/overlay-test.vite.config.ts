import { resolve } from "node:path";
import { mergeConfig } from "vite";
import baseConfig from "../vite.config";

const projectRoot = resolve(import.meta.dirname, "..");
const testMocks = resolve(
  projectRoot,
  "scripts/fixtures/overlay-test-mocks.ts"
);

export default mergeConfig(baseConfig, {
  optimizeDeps: {
    entries: ["overlay-test.html"],
    include: ["react-dom/client"],
    noDiscovery: true,
  },
  resolve: {
    alias: [
      { find: "@/features/auth-session/useAuth", replacement: testMocks },
      { find: "@/contexts/ThemeContext", replacement: testMocks },
      { find: "@/contexts/PwaInstallContext", replacement: testMocks },
      { find: "wouter", replacement: testMocks },
      { find: "sonner", replacement: testMocks },
      { find: "@", replacement: resolve(projectRoot, "client/src") },
      { find: "@shared", replacement: resolve(projectRoot, "shared") },
    ],
  },
});
