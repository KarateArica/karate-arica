// Recordatorio de pagos pendientes.
// - Automático: lo llama el cron diario; solo envía el ÚLTIMO día del mes (hora de Chile).
// - Manual: el Sensei lo dispara desde la app (botón "Enviar a todos").
import { addM, clp, cors, cuota, db, enviarCorreo, env, esc, hoyChile, json, mesTxt, plantilla, usuario } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = db();
    const secreto = req.headers.get("x-cron-secret");
    const esCron = !!secreto && secreto === env("CRON_SECRET");
    if (!esCron) {
      const yo = await usuario(req, sb);
      if (!yo || yo.rol !== "admin") return json({ error: "No autorizado" }, 401);
    }

    const hoy = hoyChile();
    const manana = hoyChile(new Date(Date.now() + 864e5));
    if (esCron && manana.slice(0, 7) === hoy.slice(0, 7)) return json({ ok: true, enviados: 0, nota: "Hoy no es fin de mes" });

    const [{ data: sedes }, { data: cfg }, { data: alumnos }] = await Promise.all([
      sb.from("sedes").select("*"), sb.from("config").select("*").single(),
      sb.from("alumnos").select("*").eq("estado", "activo"),
    ]);
    const mes = hoy.slice(0, 7);
    const dia = Number(hoy.slice(8, 10));
    const ids = (alumnos || []).map((a) => a.id);
    const { data: pagos } = await sb.from("pagos").select("alumno_id,mes,estado").in("alumno_id", ids).in("estado", ["pagado", "revision"]);

    // deno-lint-ignore no-explicit-any
    const grupos: Record<string, { a: any; meses: string[]; monto: number }[]> = {};
    for (const a of alumnos || []) {
      const c = cuota(a, sedes || [], cfg);
      if (!c || !a.apoderado_id) continue;
      const ing = a.ingreso ? String(a.ingreso).slice(0, 7) : mes;
      const meses: string[] = [];
      for (let k = -5; k <= 0; k++) {
        const m = addM(mes, k);
        if (m < ing) continue;
        if (m === mes && dia <= cfg.dia_venc && !esCron) continue; // aún no vence (salvo fin de mes)
        if (pagos?.some((p) => p.alumno_id === a.id && p.mes === m)) continue;
        meses.push(m);
      }
      if (meses.length) (grupos[a.apoderado_id] = grupos[a.apoderado_id] || []).push({ a, meses, monto: c });
    }

    const apoIds = Object.keys(grupos);
    if (!apoIds.length) return json({ ok: true, enviados: 0 });
    const { data: aps } = await sb.from("perfiles").select("id,email,nombre").in("id", apoIds);
    let enviados = 0;
    for (const p of aps || []) {
      const g = grupos[p.id];
      const filas = g.flatMap(({ a, meses, monto }) => meses.map((m) => `<li>${esc(a.nombres)}: ${mesTxt(m)} · ${clp(monto)}</li>`)).join("");
      const total = g.reduce((s, x) => s + x.meses.length * x.monto, 0);
      const ok = await enviarCorreo({
        to: [{ email: p.email, name: p.nombre }], remitente: cfg.academia,
        subject: "Recordatorio de mensualidad · " + cfg.academia,
        html: plantilla("Pagos pendientes", `<p>Hola ${esc((p.nombre || "").split(" ")[0])}:</p><p>Te recordamos que tienes mensualidades pendientes:</p><ul>${filas}</ul><p><b>Total: ${clp(total)}</b></p><p>Puedes pagar desde la app con Webpay, Mercado Pago o subiendo tu comprobante de transferencia.</p><p>${esc(cfg.encargado)}</p>`, cfg.academia),
      });
      if (ok) enviados++;
    }
    await sb.from("recordatorios").insert({ cantidad: enviados, origen: esCron ? "automatico" : "manual" });
    return json({ ok: true, enviados, apoderados: apoIds.length });
  } catch (e) {
    console.log(e);
    return json({ error: "Error inesperado" }, 500);
  }
});
