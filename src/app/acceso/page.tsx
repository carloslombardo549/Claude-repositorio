import Link from "next/link";
import { AuthCard, TextField } from "@/components/AuthCard";
import { ActionForm } from "@/components/client";
import { signIn } from "@/lib/actions/session";
export const metadata = { title: "Acceso" };
export default async function Page({ searchParams }: { searchParams: Promise<{ volver?: string }> }) {
  const { volver } = await searchParams;
  return (
    <AuthCard title="Gestión integral" intro="Acceso privado para el equipo.">
      <ActionForm action={signIn} submit="Entrar" className="grid gap-4">
        <input type="hidden" name="volver" value={volver ?? ""} />
        <TextField label="Email" name="email" type="email" autoComplete="username" required /><TextField label="Contraseña" name="password" type="password" autoComplete="current-password" required />
      </ActionForm>
      <p className="mt-5 text-sm"><Link className="link" href="/recuperar">He olvidado mi contraseña</Link></p>
    </AuthCard>
  );
}
