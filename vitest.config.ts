import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const alias = { "@": new URL("./src", import.meta.url).pathname, "server-only": new URL("./tests/helpers/empty.ts", import.meta.url).pathname };
export default defineConfig({ test: { projects: [
  { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], env: { APP_SECRET: "prueba-prueba-prueba", WEBHOOK_SECRET: "prueba-webhook" } } },
  { resolve: { alias }, test: { name: "integration", include: ["tests/integration/**/*.test.ts"], testTimeout: 30000, hookTimeout: 60000 } },
] } });
