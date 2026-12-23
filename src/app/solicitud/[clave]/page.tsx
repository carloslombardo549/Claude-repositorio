import { AuthCard } from "@/components/AuthCard";
import { RequestForm } from "@/components/RequestForm";
import { findForm } from "@/lib/intake";
export const metadata = { title: "Solicitar presupuesto" };
export default async function Page({ params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params, f = await findForm(clave);
  return f ? <AuthCard wide title={`Solicita tu presupuesto a ${f.org.name}`}><RequestForm formKey={clave} privacy={f.privacy_text} /></AuthCard> : <AuthCard title="Formulario no disponible" intro="El enlace no es correcto o el formulario se ha cerrado." />;
}
