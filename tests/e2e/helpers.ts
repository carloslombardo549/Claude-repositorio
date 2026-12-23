import { expect, type Page } from "@playwright/test";
import { PASSWORD } from "../helpers/supabase";
export async function login(page: Page, email: string) {
  await page.goto("/acceso"); await page.getByLabel("Email").fill(email); await page.getByLabel("Contraseña").fill(PASSWORD); await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Panel", level: 1 })).toBeVisible();
}
/** Pulsa una acción y la confirma en su diálogo. */
export async function act(page: Page, name: string, reason?: string) {
  await page.getByRole("main").getByRole("button", { name, exact: true }).first().click();
  const d = page.getByRole("dialog"); await expect(d).toBeVisible();
  if (reason) await d.getByRole("textbox").fill(reason);
  await d.getByRole("button", { name, exact: true }).click(); await expect(d).toBeHidden();
}
