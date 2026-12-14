// Retorno de Webpay Plus: confirma la transacción con Transbank y marca la orden como pagada.
import { db, env, marcarOrdenPagada } from "../_shared/util.ts";

Deno.serve(async (req) => {
  const APP = env("APP_URL").replace(/\/$/, "");
  const ir = (r: string) => new Response(null, { status: 303, headers: { Location: `${APP}/resultado.html?p=webpay&r=${r}` } });
  try {
    const url = new URL(req.url);
    const datos = new URLSearchParams(url.search);
    if (req.method === "POST") {
      const txt = await req.text();
      for (const [k, v] of new URLSearchParams(txt)) datos.set(k, v);
    }
    const token = datos.get("token_ws");
    const tbk = datos.get("TBK_TOKEN");
    const sb = db();

    // Pago anulado por el usuario o tiempo agotado
    if (!token || tbk) {
      if (tbk) await sb.from("ordenes").update({ estado: "fallida" }).eq("referencia", tbk).neq("estado", "pagada");
      return ir("anulado");
    }

    const prod = env("WEBPAY_ENV") === "produccion";
    const base = prod ? "https://webpay3g.transbank.cl" : "https://webpay3gint.transbank.cl";
    const codigo = env("WEBPAY_COMMERCE_CODE", prod ? "" : "597055555532");
    const llave = env("WEBPAY_API_KEY", prod ? "" : "579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C");

    const r = await fetch(`${base}/rswebpaytransaction/api/webpay/v1.2/transactions/${encodeURIComponent(token)}`, {
      method: "PUT",
      headers: { "Tbk-Api-Key-Id": codigo, "Tbk-Api-Key-Secret": llave, "Content-Type": "application/json" },
    });
    const res = await r.json();
    const { data: orden } = await sb.from("ordenes").select("*").eq("referencia", token).single();
    if (!orden) return ir("error");

    if (r.ok && res.status === "AUTHORIZED" && res.response_code === 0 && Number(res.amount) === orden.total && res.buy_order === orden.codigo) {
      await marcarOrdenPagada(sb, orden, res.authorization_code ? `Webpay ${res.authorization_code}` : token.slice(0, 12), {
        tarjeta: res.card_detail?.card_number, tipo: res.payment_type_code, cuotas: res.installments_number,
      });
      return ir("ok");
    }
    await sb.from("ordenes").update({ estado: "fallida", detalle: res }).eq("id", orden.id).neq("estado", "pagada");
    return ir("rechazado");
  } catch (e) {
    console.log(e);
    return ir("error");
  }
});
