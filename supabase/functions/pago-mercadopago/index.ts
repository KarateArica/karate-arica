// Aviso automático de Mercado Pago: cuando un pago queda aprobado, la app lo marca como pagado.
// Se valida consultando el pago directamente a Mercado Pago con nuestra clave.
import { db, env, marcarOrdenPagada } from "../_shared/util.ts";

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* sin cuerpo */ }
    const tipo = (body.type as string) || url.searchParams.get("type") || url.searchParams.get("topic") || "";
    // deno-lint-ignore no-explicit-any
    const id = (body as any)?.data?.id || url.searchParams.get("data.id") || (tipo === "payment" ? url.searchParams.get("id") : null);
    if (tipo !== "payment" || !id) return new Response("ok");

    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(id))}`, {
      headers: { Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}` },
    });
    if (!r.ok) return new Response("ok");
    const pago = await r.json();
    if (pago.status !== "approved" || !pago.external_reference) return new Response("ok");

    const sb = db();
    const { data: orden } = await sb.from("ordenes").select("*").eq("id", pago.external_reference).single();
    if (!orden || orden.proveedor !== "Mercado Pago") return new Response("ok");
    if (Number(pago.transaction_amount) < orden.total || (pago.currency_id && pago.currency_id !== "CLP")) {
      console.log("Monto no coincide", pago.transaction_amount, orden.total);
      return new Response("ok");
    }
    await marcarOrdenPagada(sb, orden, String(pago.id), { status: pago.status, metodo: pago.payment_method_id });
    return new Response("ok");
  } catch (e) {
    console.log(e);
    return new Response("ok");
  }
});
