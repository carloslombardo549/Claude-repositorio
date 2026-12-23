import { expect, test } from "@playwright/test";
import { newOrg, newUser } from "../helpers/supabase";
import { act, login } from "./helpers";
test("lead → presupuesto → validación → obra → coste → informe", async ({ page, browser }) => {
  const org = await newOrg("E2E"), other = await newOrg("E2E ajena"), a = await newUser(org, "administrador", "Admin Prueba"), sales = await newUser(org, "comercial", "Comercial Prueba"), b = await newUser(other, "administrador", "Ajeno");
  const errors: string[] = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(e.message));
  await login(page, a.email);
  // Catálogo
  await page.goto("/partidas/nuevo"); await page.getByLabel("Código").fill("ALB-01"); await page.getByLabel("Partida").fill("Tabique de prueba"); await page.getByLabel("Unidad").fill("m2"); await page.getByLabel("Categoría").selectOption("mano_obra");
  await page.getByLabel("Coste unitario").fill("20,10"); await page.getByLabel("Precio unitario").fill("33,33"); await page.getByLabel(/Impuesto/).fill("21"); await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: /Tabique de prueba/ })).toBeVisible(); await page.getByRole("button", { name: "Aprobar precio" }).click(); await expect(page.getByText("Aprobado", { exact: true })).toBeVisible();
  // Comercial: lead, cliente y presupuesto
  const sp = await (await browser.newContext()).newPage(); await login(sp, sales.email);
  await sp.goto("/leads/nuevo"); await sp.getByLabel(/^Nombre/).fill("Lead E2E"); await sp.getByLabel(/^Email/).fill("lead-e2e@example.test"); await sp.getByLabel(/^Provincia/).fill("Sevilla"); await sp.getByRole("button", { name: "Guardar" }).click();
  await expect(sp.getByRole("heading", { name: /Lead E2E/ })).toBeVisible(); const leadUrl = sp.url();
  await sp.getByRole("button", { name: "Convertir en cliente" }).click(); await expect(sp.locator('a[href^="/clientes/"]').first()).toBeVisible();
  await sp.reload(); await sp.getByRole("link", { name: /presupuesto/i }).filter({ hasNotText: "Presupuestos" }).first().click();
  await sp.getByLabel(/^Título/).fill("Reforma E2E"); await sp.getByRole("button", { name: "Guardar" }).click(); await expect(sp.getByRole("heading", { name: /Reforma E2E/ })).toBeVisible(); const quoteUrl = sp.url();
  await sp.getByRole("combobox", { name: /^Partida/ }).selectOption({ index: 1 }); await sp.getByLabel("Medición").fill("10,5"); await sp.getByRole("button", { name: "Añadir partida" }).click();
  await expect(sp.getByTestId("total")).toContainText("423,46"); await expect(sp.getByTestId("margen")).toContainText("39,69");
  await act(sp, "Pedir validación"); await expect(sp.getByText("A la espera de una persona autorizada.")).toBeVisible(); await expect(sp.getByRole("button", { name: "Validar" })).toHaveCount(0);
  // Administrador: valida, envía, acepta y crea la obra
  await page.goto(quoteUrl); const pdf = await page.request.get(`/api/presupuestos/${quoteUrl.split("/").pop()}/pdf`); expect(pdf.headers()["content-type"]).toBe("application/pdf"); expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await act(page, "Validar"); await act(page, "Registrar envío manual"); await act(page, "Registrar aceptación"); await page.getByRole("button", { name: "Crear obra" }).click(); await expect(page).toHaveURL(/\/obras\//); const workUrl = page.url(), workId = workUrl.split("/").pop()!;
  await page.goto(`/costes/nuevo?work_id=${workId}&kind=real`); await page.getByLabel(/^Concepto/).fill("Parte semanal"); await page.getByLabel(/^Importe/).fill("250"); await page.getByLabel(/^Fuente/).fill("Parte 1"); await page.getByLabel(/^Categoría/).selectOption("mano_obra"); await page.getByRole("button", { name: "Guardar" }).click(); await expect(page.getByRole("heading", { name: /Parte semanal/ })).toBeVisible();
  await page.goto(`/informes?tipo=obra&obra=${workId}`); await expect(page.getByRole("row", { name: /Margen provisional/ })).toContainText("99,97"); await expect(page.getByRole("row", { name: /Desviación/ })).toContainText("18,46");
  for (const f of ["pdf", "csv"]) expect((await page.request.get(`/api/informes?tipo=obra&obra=${workId}&formato=${f}`)).status()).toBe(200);
  await page.goto("/panel"); await expect(page.getByText("349,97").first()).toBeVisible();
  // Documento: subida, apertura firmada y OCR simulado
  await page.goto(`/subir?work_id=${workId}`); await page.getByLabel(/^Archivo/).setInputFiles({ name: "plano.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await page.getByLabel("Título").fill("Plano E2E"); await page.getByRole("button", { name: "Subir" }).click(); await expect(page.getByRole("heading", { name: "Plano E2E" })).toBeVisible(); const docUrl = page.url(), href = (await page.getByRole("link", { name: "Abrir" }).getAttribute("href"))!;
  const file = await page.request.get(href); expect(file.status()).toBe(200); expect(file.headers()["content-type"]).toBe("image/png");
  await act(page, "Extraer con IA"); await expect(page.getByText("121.00")).toBeVisible(); await page.goto("/buscar-documentos?q=reconocido"); await expect(page.getByRole("link", { name: "Plano E2E" })).toBeVisible();
  const fake = await page.request.post("/api/documentos", { headers: { origin: "http://localhost:3100" }, multipart: { file: { name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") } } }); expect(fake.status()).toBe(400);
  expect((await page.request.post("/api/documentos", { headers: { origin: "https://malo.test" }, multipart: { a: "b" } })).status()).toBe(403);
  // Otra organización
  const op = await (await browser.newContext()).newPage(); await login(op, b.email);
  for (const u of [leadUrl, quoteUrl, workUrl, docUrl]) { await op.goto(u); await expect(op.getByText("Reforma E2E")).toHaveCount(0); await expect(op.getByRole("heading", { name: /no encontrad|no existe/i })).toBeVisible(); }
  for (const u of [href, `/api/presupuestos/${quoteUrl.split("/").pop()}/pdf`]) expect((await op.request.get(u)).status()).toBe(404); expect((await op.request.get(`/api/informes?tipo=obra&obra=${workId}&formato=pdf`)).status()).toBe(400); expect(await (await op.request.get("/api/exportar/leads")).text()).not.toContain("Lead E2E"); await op.goto("/buscar?q=E2E"); await expect(op.getByRole("link", { name: /E2E/ })).toHaveCount(0);
  expect(errors.filter((e) => !/404/.test(e))).toEqual([]);
});
