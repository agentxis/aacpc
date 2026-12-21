import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ThemeProvider } from "@/components/theme-provider";
import { WebI18nProvider } from "@/i18n/provider";
import { initToken } from "@/lib/token";
import { queryClient } from "@/lib/query";
import { startWs } from "@/lib/ws";
import { router } from "@/router";

import "./styles.css";

const token = initToken();
if (token) startWs();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <WebI18nProvider>
        <ThemeProvider>
          <RouterProvider router={router} />
        </ThemeProvider>
      </WebI18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
