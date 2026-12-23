import "@fontsource-variable/public-sans";
import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: { default: "Sergio Impulsa | Gestión integral", template: "%s | Gestión integral" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
// El nonce de la CSP es distinto en cada petición: nada se prerenderiza.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
