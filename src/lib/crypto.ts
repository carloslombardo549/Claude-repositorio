import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export const newToken = () => randomBytes(32).toString("base64url");
export const sha256 = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
export const hmac = (secret: string, v: string) => createHmac("sha256", secret).update(v).digest("hex");
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** Enlace de baja firmado: no caduca ni expone la dirección a terceros sin el enlace. */
export function unsubscribeToken(org: string, channel: string, address: string) {
  const body = Buffer.from(JSON.stringify([org, channel, address])).toString("base64url");
  return `${body}.${hmac(env.appSecret, `baja:${body}`)}`;
}
export function readUnsubscribeToken(token: string): { org: string; channel: string; address: string } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, hmac(env.appSecret, `baja:${body}`))) return null;
  const [org, channel, address] = JSON.parse(Buffer.from(body, "base64url").toString());
  return { org, channel, address };
}
export const formWebhookSecret = (publicKey: string) => hmac(env.webhookSecret, `captacion:${publicKey}`);
