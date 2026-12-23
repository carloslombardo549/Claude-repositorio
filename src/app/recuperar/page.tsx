import Link from "next/link";
import { AuthCard, TextField } from "@/components/AuthCard";
import { ActionForm } from "@/components/client";
import { requestReset } from "@/lib/actions/session";
export const metadata = { title: "Recuperar acceso" };
export default function Page() {
  return <AuthCard title="Recuperar acceso" intro="Te enviaremos un enlace para elegir otra contraseña."><ActionForm action={requestReset} submit="Enviar enlace" className="grid gap-4"><TextField label="Email" name="email" type="email" autoComplete="username" required /></ActionForm><p className="mt-5 text-sm"><Link className="link" href="/acceso">Volver al acceso</Link></p></AuthCard>;
}
