import { AuthCard } from "@/components/AuthCard";
import { signOut } from "@/lib/actions/session";
export const metadata = { title: "Sin acceso" };
export default function Page() { return <AuthCard title="Tu cuenta no tiene acceso activo" intro="Pide a quien administra la aplicación que te invite de nuevo."><form action={signOut}><button className="btn">Cerrar sesión</button></form></AuthCard>; }
