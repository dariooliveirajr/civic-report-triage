import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The browser calls /api/...; in development Vite forwards it to the API,
// in production nginx does the same (#17). The API itself has no /api prefix.
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
  },
});
