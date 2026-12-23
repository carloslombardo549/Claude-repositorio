import { headers } from "next/headers";
import { Shell } from "@/components/Shell";
import { requireContext } from "@/lib/auth";
import { NAV } from "@/lib/nav";

/** Color de texto legible sobre el color de marca y variante oscura para enlaces sobre blanco. */
function brand(hex: string) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c: number[]) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let text = rgb;
  while (1.05 / (lum(text) + 0.05) < 5) text = text.map((x) => Math.floor(x * 0.9));
  return { ink: 1.05 / (lum(rgb) + 0.05) >= 4.5 ? "#ffffff" : "#17211f", text: `rgb(${text.join(" ")})` };
}
export default async function Layout({ children }: { children: React.ReactNode }) {
  const c = await requireContext();
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perms.length || i.perms.some(c.can)) })).filter((g) => g.items.length);
  const b = brand(c.org.brand_color), nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <style nonce={nonce}>{`:root{--brand:${c.org.brand_color};--brand-ink:${b.ink};--brand-text:${b.text}}`}</style>
      <Shell nav={nav} org={{ id: c.org.id, name: c.org.name }} orgs={c.orgs} user={c.name} role={c.role.name} logo={!!c.org.logo_path} demo={c.org.is_demo} assistant={c.can("assistant:use")}>{children}</Shell>
    </>
  );
}
