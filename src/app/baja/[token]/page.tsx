import { AuthCard } from "@/components/AuthCard";
import { ActionForm } from "@/components/client";
import { unsubscribe } from "@/lib/actions/settings";
import { readUnsubscribeToken } from "@/lib/crypto";
export const metadata = { title: "Baja de comunicaciones" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const token = decodeURIComponent((await params).token);
  // Exige confirmación: los antivirus de correo abren los enlaces automáticamente.
  return readUnsubscribeToken(token) ? <AuthCard title="Dejar de recibir comunicaciones comerciales" intro="Seguirás recibiendo los mensajes necesarios para gestionar tu solicitud u obra."><ActionForm action={unsubscribe.bind(null, token)} submit="Confirmar baja">{null}</ActionForm></AuthCard> : <AuthCard title="Enlace no válido" intro="Responde al mensaje que recibiste para pedir la baja." />;
}
