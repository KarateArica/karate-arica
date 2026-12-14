// Correos que dispara la app: pago aprobado/rechazado, alumno aprobado, nuevo evento, solicitud nueva.
import { clp, cors, db, enviarCorreo, esc, json, mesTxt, plantilla, usuario } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = db();
    const yo = await usuario(req, sb);
    if (!yo) return json({ error: "Debes iniciar sesión" }, 401);
    const b = await req.json();
    const { data: cfg } = await sb.from("config").select("*").single();
    const acad = cfg?.academia || "Karate Arica";
    const nombre1 = (n: string) => esc((n || "").split(" ")[0]);

    // Cualquier apoderado: avisar al Sensei de una solicitud nueva
    if (b.tipo === "solicitud_nueva") {
      const { data: a } = await sb.from("alumnos").select("*").eq("id", b.alumno_id).eq("apoderado_id", yo.id).single();
      if (!a) return json({ ok: false });
      await enviarCorreo({ to: [{ email: cfg.correo }], remitente: acad, subject: "Nueva solicitud de inscripción",
        html: plantilla("Nueva solicitud", `<p><b>${esc(a.nombres)} ${esc(a.apellidos)}</b> fue inscrito por ${esc(yo.nombre)} (${esc(yo.email)}).</p><p>Revísalo en la app, sección Alumnos.</p>`, acad) });
      return json({ ok: true });
    }

    if (yo.rol !== "admin") return json({ error: "Solo el encargado" }, 403);

    if (b.tipo === "pago_aprobado" || b.tipo === "pago_rechazado") {
      const { data: pagos } = await sb.from("pagos").select("*, alumnos(nombres, apellidos, apoderado_id)").in("id", b.pago_ids || []);
      const porApo: Record<string, typeof pagos> = {};
      for (const p of pagos || []) { const k = p.alumnos?.apoderado_id; if (k) (porApo[k] = porApo[k] || []).push(p); }
      for (const [apoId, lista] of Object.entries(porApo)) {
        const { data: ap } = await sb.from("perfiles").select("email,nombre").eq("id", apoId).single();
        if (!ap || !lista) continue;
        const filas = lista.map((p) => `<li>${esc(p.alumnos.nombres)} · ${mesTxt(p.mes)} · ${clp(p.monto)}</li>`).join("");
        const ok = b.tipo === "pago_aprobado";
        await enviarCorreo({ to: [{ email: ap.email, name: ap.nombre }], remitente: acad,
          subject: ok ? "Pago confirmado" : "Comprobante rechazado",
          html: plantilla(ok ? "Pago confirmado" : "Comprobante rechazado",
            `<p>Hola ${nombre1(ap.nombre)}:</p><p>${ok ? "El Sensei confirmó tu pago:" : "El Sensei no pudo confirmar este comprobante:"}</p><ul>${filas}</ul>${!ok && b.motivo ? `<p>Motivo: ${esc(b.motivo)}</p>` : ""}${ok ? "" : "<p>Puedes volver a enviarlo desde la app.</p>"}`, acad) });
      }
      return json({ ok: true });
    }

    if (b.tipo === "alumno_aprobado") {
      const { data: a } = await sb.from("alumnos").select("*, perfiles(email,nombre)").eq("id", b.alumno_id).single();
      if (a?.perfiles) await enviarCorreo({ to: [{ email: a.perfiles.email, name: a.perfiles.nombre }], remitente: acad,
        subject: `¡Bienvenido ${a.nombres} a ${acad}!`,
        html: plantilla("Inscripción aprobada", `<p>Hola ${nombre1(a.perfiles.nombre)}:</p><p>La inscripción de <b>${esc(a.nombres)}</b> fue aprobada. Desde la app puedes ver sus pagos, avisos y torneos.</p>`, acad) });
      return json({ ok: true });
    }

    if (b.tipo === "evento") {
      const { data: e } = await sb.from("eventos").select("*").eq("id", b.evento_id).single();
      const { data: als } = await sb.from("alumnos").select("apoderado_id").eq("estado", "activo");
      const ids = [...new Set((als || []).map((x) => x.apoderado_id).filter(Boolean))];
      const { data: aps } = await sb.from("perfiles").select("email,nombre").in("id", ids);
      const f = new Date(e.fecha + "T12:00:00").toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
      const html = plantilla(e.titulo, `<p><b>${esc(f)}</b>${e.lugar ? " · " + esc(e.lugar) : ""}</p><p>${esc(e.descripcion)}</p>${e.costo ? `<p>Valor: ${clp(e.costo)}</p>` : ""}${e.inscripcion ? `<p>Inscríbete desde la app${e.limite ? " hasta el " + esc(new Date(e.limite + "T12:00:00").toLocaleDateString("es-CL", { day: "numeric", month: "long" })) : ""}.</p>` : ""}`, acad);
      const lista = (aps || []).map((p) => ({ email: p.email, name: p.nombre }));
      for (let i = 0; i < lista.length; i += 45) {
        await enviarCorreo({ to: [{ email: cfg.correo, name: acad }], bcc: lista.slice(i, i + 45), remitente: acad, subject: e.titulo, html });
      }
      return json({ ok: true, enviados: lista.length });
    }

    return json({ error: "Tipo desconocido" }, 400);
  } catch (e) {
    console.log(e);
    return json({ error: "Error inesperado" }, 500);
  }
});
