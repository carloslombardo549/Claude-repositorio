"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, MessageSquareText, Search, X } from "lucide-react";
import type { NavItem } from "@/lib/nav";
import { signOut, switchOrg } from "@/lib/actions/session";
import { Assistant } from "./Assistant";

export function Shell({ nav, org, orgs, user, role, logo, demo, assistant, children }: {
  nav: { title: string; items: NavItem[] }[]; org: { id: string; name: string }; orgs: { id: string; name: string }[]; user: string; role: string; logo: boolean; demo: boolean; assistant: boolean; children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(path);
  if (seen !== path) { setSeen(path); setOpen(false); }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setChat(false); } };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);
  const active = (h: string) => path === h || path.startsWith(`${h}/`);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#contenido" className="btn sr-only z-50 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Ir al contenido</a>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside id="menu" className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:w-auto ${open ? "" : "max-lg:hidden"}`}>
        <div className="flex items-center gap-2 border-b border-line p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src="/api/logo" alt={org.name} className="max-h-10 max-w-full object-contain" /> : <p className="leading-tight font-semibold">{org.name}<span className="block text-[13px] font-normal text-muted">Gestión integral</span></p>}
          <button className="btn btn-sm ml-auto lg:hidden" onClick={() => { setOpen(false); toggle.current?.focus(); }} aria-label="Cerrar menú"><X size={16} /></button>
        </div>
        <nav aria-label="Principal" className="flex-1 overflow-y-auto px-2 py-3">
          {nav.map((g) => (
            <div key={g.title} className="mb-3">
              {g.title && <h2 className="px-3 py-1 text-[13px] font-medium text-muted">{g.title}</h2>}
              <ul>{g.items.map((i) => (
                <li key={i.href}><Link href={i.href} aria-current={active(i.href) ? "page" : undefined} className={`block rounded-md px-3 py-1.5 ${active(i.href) ? "bg-brand font-medium text-brand-ink" : "hover:bg-canvas"}`}>{i.label}</Link></li>
              ))}</ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-4 text-sm">
          <p className="truncate font-medium" title={user}>{user}</p><p className="text-muted">{role}</p>
          <form action={signOut}><button className="link mt-1">Cerrar sesión</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-surface px-4 py-2 print:hidden">
          <button ref={toggle} className="btn btn-sm lg:hidden" aria-expanded={open} aria-controls="menu" aria-label="Abrir menú" onClick={() => setOpen(true)}><Menu size={18} /></button>
          <form action="/buscar" role="search" className="relative w-full max-w-md">
            <Search size={16} className="absolute top-3 left-3 text-muted" aria-hidden /><input name="q" type="search" required minLength={2} aria-label="Buscar en toda la aplicación" placeholder="Buscar" className="input pl-9" />
          </form>
          <div className="ml-auto flex items-center gap-2">
            {orgs.length > 1 && (
              <form action={switchOrg}><label className="sr-only" htmlFor="org">Organización</label>
                <select id="org" name="org" defaultValue={org.id} className="input max-w-36 sm:max-w-52" onChange={(e) => e.currentTarget.form?.requestSubmit()}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></form>
            )}
            {assistant && path !== "/asistente" && <button className="btn" onClick={() => setChat((v) => !v)} aria-expanded={chat} aria-controls="asistente"><MessageSquareText size={16} aria-hidden /><span className="max-sm:sr-only">Asistente</span></button>}
          </div>
        </header>
        {demo && <p role="note" className="bg-warn-bg px-4 py-2 text-sm font-medium text-warn">Organización de demostración: todos los datos son ficticios.</p>}
        <main id="contenido" className="mx-auto max-w-[90rem] p-4 sm:p-6">{children}</main>
      </div>
      {chat && (
        <aside id="asistente" aria-label="Asistente" className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-surface shadow-xl sm:w-[28rem]">
          <Assistant page={path} onClose={() => setChat(false)} />
        </aside>
      )}
    </div>
  );
}
