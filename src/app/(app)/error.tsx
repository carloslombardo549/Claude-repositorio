"use client";
export default function ErrorPage({ reset, error }: { reset: () => void; error: Error & { digest?: string } }) {
  return <div role="alert" className="panel max-w-xl p-6"><h1 className="text-xl font-semibold">No se pudo cargar esta página</h1><p className="mt-2 text-muted">Tus datos no se han modificado. Si se repite, indica la referencia {error.digest ?? "sin referencia"} a soporte.</p><button className="btn mt-4" onClick={reset}>Reintentar</button></div>;
}
