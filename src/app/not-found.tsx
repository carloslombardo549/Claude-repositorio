import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";
export default function NotFound() { return <AuthCard title="No encontrado" intro="La página o el registro no existe, o no tienes acceso."><Link className="btn" href="/panel">Ir al panel</Link></AuthCard>; }
