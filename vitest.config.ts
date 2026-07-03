import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./vitest.setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // server-only's default export unconditionally throws; only bundlers
      // that set the "react-server" export condition (Next.js) get the
      // no-op empty.js instead. Vitest doesn't set that condition, so alias
      // it directly — production builds are unaffected by this test config.
      "server-only": path.resolve(__dirname, "./node_modules/server-only/empty.js"),
    },
  },
});
