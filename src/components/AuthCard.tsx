import type { ReactNode } from "react";
export const AuthCard = ({ title, intro, children, wide }: { title: string; intro?: ReactNode; children?: ReactNode; wide?: boolean }) => (
  <main className="grid min-h-dvh place-items-center p-4"><div className={`panel w-full p-6 sm:p-8 ${wide ? "max-w-2xl" : "max-w-md"}`}><h1 className="text-xl font-semibold">{title}</h1>{intro && <div className="mt-2 text-muted">{intro}</div>}<div className="mt-6">{children}</div></div></main>
);
export const TextField = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) =>
  <label className="block text-sm font-medium">{label}<input {...p} className="input mt-1 font-normal" /></label>;
