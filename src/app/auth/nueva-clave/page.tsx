import { redirect } from "next/navigation";
import { AuthCard, TextField } from "@/components/AuthCard";
import { ActionForm } from "@/components/client";
import { changePassword } from "@/lib/actions/session";
import { userClient } from "@/lib/supabase/server";
export const metadata = { title: "Nueva contraseña" };
export default async function Page() {
  const { data } = await (await userClient()).auth.getUser();
  if (!data.user) redirect("/acceso");
  return <AuthCard title="Nueva contraseña"><ActionForm action={changePassword} submit="Guardar contraseña" className="grid gap-4"><TextField label="Contraseña (12 caracteres o más)" name="password" type="password" minLength={12} autoComplete="new-password" required /></ActionForm></AuthCard>;
}
