import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.AACPC_PRISMA_DATABASE_URL ?? "file:./prisma/dev.db",
  },
});
