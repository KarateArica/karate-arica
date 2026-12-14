// Crea una orden de pago en línea (Webpay o Mercado Pago) para las mensualidades elegidas.
// El monto SIEMPRE se calcula aquí, nunca se confía en lo que envía el teléfono.
import { addM, cors, cuota, db, env, hoyChile, json, mesTxt, usuario } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = db();
    const yo = await usuario(req, sb);
    if (!yo) return json({ error: "Debes iniciar sesión" }, 401);

    const body = await req.json();
    const proveedor = body.proveedor === "Webpay" ? "Webpay" : body.proveedor === "Mercado Pago" ? "Mercado Pago" : null;
    const pedidos: { alumno_id: string; mes: string }[] = Array.isArray(body.items) ? body.items.slice(0, 24) : [];
    if (!proveedor || !pedidos.length) return json({ error: "Datos incompletos" }, 400);

    const [{ data: sedes }, { data: cfg }, { data: alumnos }] = await Promise.all([
      sb.from("sedes").select("*"),
      sb.from("config").select("*").single(),
      sb.from("alumnos").select("*").eq("apoderado_id", yo.id).eq("estado", "activo"),
    ]);
    const mesActual = hoyChile().slice(0, 7);
    const ids = [...new Set(pedidos.map((p) => p.alumno_id))];
    const { data: pagados } = await sb.from("pagos").select("alumno_id,mes").in("alumno_id", ids).eq("estado", "pagado");

    const items: { alumno_id: string; mes: string; monto: number; nombre: string }[] = [];
    for (const p of pedidos) {
      const a = alumnos?.find((x) => x.id === p.alumno_id);
      if (!a) return json({ error: "Alumno no válido" }, 400);
      if (!/^\d{4}-\d{2}$/.test(p.mes) || p.mes > addM(mesActual, 1)) return json({ error: "Mes no válido" }, 400);
      if (a.ingreso && p.mes < String(a.ingreso).slice(0, 7)) return json({ error: "Mes anterior al ingreso" }, 400);
      if (pagados?.some((x) => x.alumno_id === a.id && x.mes === p.mes)) return json({ error: `${a.nombres}: ${mesTxt(p.mes)} ya está pagado` }, 400);
      if (items.some((i) => i.alumno_id === a.id && i.mes === p.mes)) continue;
      const monto = cuota(a, sedes || [], cfg);
      if (monto > 0) items.push({ alumno_id: a.id, mes: p.mes, monto, nombre: `${a.nombres} ${a.apellidos}` });
    }
    const total = items.reduce((s, i) => s + i.monto, 0);
    if (!total) return json({ error: "No hay montos por pagar" }, 400);

    const { data: orden, error } = await sb.from("ordenes")
      .insert({ apoderado_id: yo.id, proveedor, items, total }).select("*").single();
    if (error) throw error;

    const APP = env("APP_URL").replace(/\/$/, "");
    const FN = env("SUPABASE_URL").replace(/\/$/, "") + "/functions/v1";

    if (proveedor === "Mercado Pago") {
      const token = env("MP_ACCESS_TOKEN");
      if (!token) return json({ error: "Mercado Pago aún no está configurado" }, 503);
      const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({ id: `${i.alumno_id}-${i.mes}`, title: `Mensualidad ${i.nombre} · ${mesTxt(i.mes)}`, quantity: 1, unit_price: i.monto, currency_id: "CLP" })),
          payer: { email: yo.email },
          external_reference: orden.id,
          notification_url: `${FN}/pago-mercadopago`,
          back_urls: { success: `${APP}/resultado.html?r=ok`, failure: `${APP}/resultado.html?r=error`, pending: `${APP}/resultado.html?r=pendiente` },
          auto_return: "approved",
          statement_descriptor: "KARATE ARICA",
        }),
      });
      const pref = await r.json();
      if (!r.ok || !pref.init_point) { console.log("MP error", pref); return json({ error: "No se pudo iniciar Mercado Pago" }, 502); }
      await sb.from("ordenes").update({ referencia: pref.id }).eq("id", orden.id);
      return json({ url: pref.init_point, orden: orden.id });
    }

    // Webpay Plus (Transbank)
    const prod = env("WEBPAY_ENV") === "produccion";
    const base = prod ? "https://webpay3g.transbank.cl" : "https://webpay3gint.transbank.cl";
    const codigo = env("WEBPAY_COMMERCE_CODE", prod ? "" : "597055555532");
    const llave = env("WEBPAY_API_KEY", prod ? "" : "579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C");
    if (!codigo || !llave) return json({ error: "Webpay aún no está configurado" }, 503);
    const r = await fetch(`${base}/rswebpaytransaction/api/webpay/v1.2/transactions`, {
      method: "POST",
      headers: { "Tbk-Api-Key-Id": codigo, "Tbk-Api-Key-Secret": llave, "Content-Type": "application/json" },
      body: JSON.stringify({ buy_order: orden.codigo, session_id: yo.id.replace(/-/g, "").slice(0, 32), amount: total, return_url: `${FN}/webpay` }),
    });
    const tx = await r.json();
    if (!r.ok || !tx.token) { console.log("Webpay error", tx); return json({ error: "No se pudo iniciar Webpay" }, 502); }
    await sb.from("ordenes").update({ referencia: tx.token }).eq("id", orden.id);
    return json({ url: `${APP}/pagar.html?u=${encodeURIComponent(tx.url)}&t=${encodeURIComponent(tx.token)}`, orden: orden.id });
  } catch (e) {
    console.log(e);
    return json({ error: "Error inesperado" }, 500);
  }
});
