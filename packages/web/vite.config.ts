import { resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiTarget = process.env.AACPC_API_URL || "http://127.0.0.1:7317";

export default defineConfig({
  root: "src",
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ["react", "react-dom", "react-aria-components"],
    alias: {
      "@": resolve(import.meta.dirname, "src"),
      "@aacpc/components/ui": resolve(import.meta.dirname, "../components/src/components/ui"),
      "@aacpc/components/lib": resolve(import.meta.dirname, "../components/src/lib"),
      "@aacpc/components/components": resolve(import.meta.dirname, "../components/src/components"),
      "@aacpc/components": resolve(import.meta.dirname, "../components/src/index.ts"),
      "@aacpc/protocol": resolve(import.meta.dirname, "../protocol/src/index.ts"),
    },
  },
  server: {
    host: true,
    port: 5271,
    proxy: {
      "/api": apiTarget,
      "/ws": { target: apiTarget.replace(/^http/, "ws"), ws: true },
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    // The app ships Streamdown/Shiki; the main bundle is intentionally large.
    chunkSizeWarningLimit: 1500,
  },
});
