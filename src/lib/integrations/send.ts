import "server-only";
import nodemailer from "nodemailer";

/** `retry: false` = el proveedor lo ha rechazado o no sabemos si salió: no se reintenta para no duplicar envíos. */
export class SendError extends Error { constructor(message: string, public retry: boolean) { super(message); } }
export type Attachment = { filename: string; content: Uint8Array; contentType: string };

export const mailer = () => nodemailer.createTransport(process.env.SMTP_URL!, { connectionTimeout: 15000, socketTimeout: 30000 } as any);
export async function sendEmail(m: { id: string; to: string; subject: string; text: string; unsubscribe?: string; attachments?: Attachment[] }): Promise<string> {
  try {
    const r = await mailer().sendMail({
      from: process.env.SMTP_FROM, to: m.to, subject: m.subject, text: m.text, messageId: `<${m.id}@gestion.local>`,
      attachments: m.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) })), headers: m.unsubscribe ? { "List-Unsubscribe": `<${m.unsubscribe}>` } : undefined,
    });
    if (!r.accepted?.length) throw new SendError("El servidor de correo rechazó al destinatario", false);
    return r.messageId;
  } catch (e: any) {
    if (e instanceof SendError) throw e;
    const temporary = ["ECONNECTION", "EDNS", "ECONNREFUSED"].includes(e.code) || (e.responseCode >= 400 && e.responseCode < 500);
    throw new SendError(`Correo: ${e.responseCode ?? e.code ?? "error"}`, temporary);
  }
}
export async function sendWhatsApp(to: string, text: string): Promise<string> {
  const url = `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const digits = to.replace(/\D/g, "").replace(/^00/, "");
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: digits.length === 9 ? `34${digits}` : digits, type: "text", text: { body: text } }) });
  } catch { throw new SendError("WhatsApp: sin confirmación de Meta; comprueba si llegó antes de repetirlo", false); }
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new SendError(`WhatsApp: error ${body?.error?.code ?? res.status}`, res.status === 429);
  const id = body?.messages?.[0]?.id;
  if (!id) throw new SendError("WhatsApp: respuesta sin identificador de mensaje", false);
  return id;
}
