import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
// La aplicación de prueba usa una API de IA simulada (tests/helpers/fake-ai.mjs): nunca llama a Anthropic.
export default defineConfig({
  testDir: "tests/e2e", workers: 2, timeout: 60000, expect: { timeout: 8000 }, reporter: "list",
  use: { actionTimeout: 8000, navigationTimeout: 15000, baseURL: "http://localhost:3100", locale: "es-ES", timezoneId: "Europe/Madrid" },
  projects: [{ name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } } }],
  webServer: [
    { command: "node tests/helpers/fake-ai.mjs", url: "http://127.0.0.1:3199/health", reuseExistingServer: false },
    { command: "node .next/standalone/server.js", url: "http://localhost:3100/api/health", reuseExistingServer: false, timeout: 60000, env: { PORT: "3100", HOSTNAME: "127.0.0.1", APP_URL: "http://localhost:3100", ANTHROPIC_API_KEY: "clave-simulada", ANTHROPIC_BASE_URL: "http://127.0.0.1:3199", TRUST_PROXY: "" } },
  ],
});
