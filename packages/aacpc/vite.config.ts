import { resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ["react", "react-dom", "react-aria-components"],
    alias: {
      "@": resolve(import.meta.dirname, "web"),
      "@shared": resolve(import.meta.dirname, "src/shared"),
      "@aacpc/components/ui": resolve(import.meta.dirname, "../components/src/components/ui"),
      "@aacpc/components/lib": resolve(import.meta.dirname, "../components/src/lib"),
      "@aacpc/components/components": resolve(import.meta.dirname, "../components/src/components"),
      "@aacpc/components": resolve(import.meta.dirname, "../components/src/index.ts"),
    },
  },
  server: {
    host: true,
    port: 5271,
    proxy: {
      "/api": "http://127.0.0.1:7317",
      "/ws": { target: "ws://127.0.0.1:7317", ws: true },
    },
  },
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
    // The app ships Streamdown/Shiki; the main bundle is intentionally large.
    chunkSizeWarningLimit: 1500,
  },
});