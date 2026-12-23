import { AuthCard, TextField } from "@/components/AuthCard";
import { ActionForm } from "@/components/client";
import { acceptInvitation } from "@/lib/actions/session";
import { sha256 } from "@/lib/crypto";
import { adminClient } from "@/lib/supabase/admin";
export const metadata = { title: "Invitación" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, admin = adminClient();
  const { data: inv } = await admin.from("invitations").select("email,expires_at,accepted_at,revoked_at,org:organizations(name)").eq("token_hash", sha256(token)).maybeSingle();
  if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) < new Date()) return <AuthCard title="Invitación no válida" intro="Ha caducado, se ha revocado o ya se usó. Pide una nueva a quien te invitó." />;
  const { data: existing } = await admin.from("profiles").select("id").eq("email", inv.email).maybeSingle();
  return (
    <AuthCard title={`Únete a ${(inv.org as any).name}`} intro={<>La invitación es para <strong>{inv.email}</strong>.</>}>
      <ActionForm action={acceptInvitation.bind(null, token)} submit="Aceptar invitación" className="grid gap-4">
        {!existing && <TextField label="Nombre y apellidos" name="name" autoComplete="name" required />}
        <TextField label={existing ? "Tu contraseña actual" : "Contraseña (12 caracteres o más)"} name="password" type="password" minLength={existing ? undefined : 12} autoComplete={existing ? "current-password" : "new-password"} required />
      </ActionForm>
    </AuthCard>
  );
}
