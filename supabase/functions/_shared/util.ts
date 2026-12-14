// Utilidades compartidas por las funciones del servidor
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

export const env = (k: string, d = "") => Deno.env.get(k) ?? d;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const db = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/** Perfil del usuario que llama (a partir de su sesión), o null */
export async function usuario(req: Request, sb: SupabaseClient) {
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) return null;
  const { data } = await sb.auth.getUser(tok);
  if (!data?.user) return null;
  const { data: p } = await sb.from("perfiles").select("*").eq("id", data.user.id).single();
  return p;
}

const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
export const mesTxt = (m: string) => { const [y, mm] = m.split("-"); return `${MESES[Number(mm) - 1]} ${y}`; };
export const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Fecha de hoy en Chile: "YYYY-MM-DD" */
export const hoyChile = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);

export const addM = (m: string, k: number) => {
  let [y, mm] = m.split("-").map(Number);
  mm += k;
  while (mm < 1) { mm += 12; y--; }
  while (mm > 12) { mm -= 12; y++; }
  return `${y}-${String(mm).padStart(2, "0")}`;
};

// deno-lint-ignore no-explicit-any
export function cuota(a: any, sedes: any[], config: any) {
  const s = sedes.find((x) => x.id === a.sede);
  if (!s || a.plan === "beca") return 0;
  if (a.plan === "hermano") return Math.round(s.cuota * (1 - config.desc_hermano / 100));
  return s.cuota;
}

/** Envía un correo con Brevo (HTTPS). Devuelve true si se envió. */
export async function enviarCorreo(opts: {
  to: { email: string; name?: string }[];
  bcc?: { email: string; name?: string }[];
  subject: string;
  html: string;
  remitente?: string;
}) {
  const key = env("BREVO_API_KEY");
  if (!key) { console.log("Sin BREVO_API_KEY: correo no enviado", opts.subject); return false; }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: opts.remitente || "Karate Arica", email: env("CORREO_REMITENTE", "karatearica@gmail.com") },
      to: opts.to,
      ...(opts.bcc && opts.bcc.length ? { bcc: opts.bcc } : {}),
      subject: opts.subject,
      htmlContent: opts.html,
    }),
  });
  if (!res.ok) console.log("Error Brevo", res.status, await res.text());
  return res.ok;
}

/** Plantilla de correo con el estilo de la academia */
export function plantilla(titulo: string, cuerpo: string, academia = "Nihon Karate Shotokan Arica") {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #eee;border-radius:12px;overflow:hidden">
  <div style="background:#c8102e;color:#fff;padding:18px 22px"><div style="font-size:13px;opacity:.9">${esc(academia)}</div><div style="font-size:21px;font-weight:bold">${esc(titulo)}</div></div>
  <div style="padding:20px 22px;color:#222;font-size:15px;line-height:1.55">${cuerpo}</div>
  <div style="padding:12px 22px;background:#f4f2ef;color:#666;font-size:12px">Mensaje automático de la app de la academia. ¡Oss!</div></div>`;
}

/** Marca una orden en línea como pagada y crea los pagos (idempotente) */
// deno-lint-ignore no-explicit-any
export async function marcarOrdenPagada(sb: SupabaseClient, orden: any, referencia: string, detalle: unknown) {
  const { data: upd } = await sb.from("ordenes")
    .update({ estado: "pagada", referencia, detalle })
    .eq("id", orden.id).neq("estado", "pagada").select("id");
  if (!upd || !upd.length) return false; // ya estaba procesada
  // deno-lint-ignore no-explicit-any
  for (const it of orden.items as any[]) {
    const { error } = await sb.from("pagos").insert({
      alumno_id: it.alumno_id, mes: it.mes, monto: it.monto, metodo: orden.proveedor,
      estado: "pagado", orden_id: orden.id, nota: `Ref. ${referencia}`,
    });
    if (error) console.log("Pago ya existente o error", it, error.message);
  }
  // Correo de confirmación
  const { data: p } = await sb.from("perfiles").select("email,nombre").eq("id", orden.apoderado_id).single();
  const { data: cfg } = await sb.from("config").select("*").single();
  if (p) {
    // deno-lint-ignore no-explicit-any
    const filas = (orden.items as any[]).map((i) => `<li>${esc(i.nombre)} · ${mesTxt(i.mes)} · ${clp(i.monto)}</li>`).join("");
    await enviarCorreo({
      to: [{ email: p.email, name: p.nombre }],
      subject: "Pago recibido · " + (cfg?.academia || "Karate Arica"),
      html: plantilla("¡Pago recibido!", `<p>Hola ${esc(p.nombre.split(" ")[0] || "")}:</p><p>Recibimos tu pago con ${esc(orden.proveedor)} por <b>${clp(orden.total)}</b>:</p><ul>${filas}</ul><p>Referencia: ${esc(referencia)}</p>`, cfg?.academia),
      remitente: cfg?.academia,
    });
  }
  return true;
}
