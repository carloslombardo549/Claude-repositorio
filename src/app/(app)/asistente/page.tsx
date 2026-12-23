import { notFound } from "next/navigation";
import { Assistant } from "@/components/Assistant";
import { requireContext } from "@/lib/auth";
export const metadata = { title: "Asistente" };
export default async function Page() { if (!(await requireContext()).can("assistant:use")) notFound(); return <div className="panel mx-auto flex h-[calc(100dvh-8.5rem)] max-w-3xl flex-col"><h1 className="sr-only">Asistente</h1><Assistant page="/asistente" /></div>; }
