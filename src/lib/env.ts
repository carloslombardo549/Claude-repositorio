import "server-only";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}
// Se leen en cada acceso para que la imagen Docker no incruste valores en la compilación.
export const env = {
  get appUrl() { return required("APP_URL").replace(/\/$/, ""); },
  get appSecret() { return required("APP_SECRET"); },
  get webhookSecret() { return required("WEBHOOK_SECRET"); },
  get workerSecret() { return required("WORKER_SECRET"); },
  get supabaseUrl() { return required("SUPABASE_URL").replace(/\/$/, ""); },
  get supabasePublicUrl() { return (process.env.SUPABASE_PUBLIC_URL || required("SUPABASE_URL")).replace(/\/$/, ""); },
  get anonKey() { return required("SUPABASE_ANON_KEY"); },
  get serviceKey() { return required("SUPABASE_SERVICE_ROLE_KEY"); },
  get secureCookies() { return this.appUrl.startsWith("https://"); },
};
