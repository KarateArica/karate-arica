// El apoderado elimina su cuenta desde la app (exigencia de Google Play).
// Se borran su cuenta, su perfil, sus fotos de comprobantes y los datos sensibles de sus alumnos.
// Se conservan nombre de alumno y pagos como registro contable de la academia (informado en la política de privacidad).
import { cors, db, enviarCorreo, esc, json, plantilla, usuario } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = db();
    const yo = await usuario(req, sb);
    if (!yo) return json({ error: "Debes iniciar sesión" }, 401);
    if (yo.rol === "admin") return json({ error: "Las cuentas de encargado no se eliminan desde la app" }, 400);

    // Alumnos: se dan de baja y se borran datos sensibles
    await sb.from("alumnos").delete().eq("apoderado_id", yo.id).eq("estado", "pendiente");
    await sb.from("alumnos")
      .update({ estado: "baja", apoderado_id: null, rut: "", salud: "", peso: null, estatura: null, sexo: "" })
      .eq("apoderado_id", yo.id);

    // Fotos de comprobantes
    const { data: archivos } = await sb.storage.from("comprobantes").list(yo.id, { limit: 1000 });
    if (archivos?.length) await sb.storage.from("comprobantes").remove(archivos.map((f) => `${yo.id}/${f.name}`));
    await sb.from("pagos").update({ comprobante_path: null }).like("comprobante_path", `${yo.id}/%`);

    // Cuenta (borra también el perfil)
    const { error } = await sb.auth.admin.deleteUser(yo.id);
    if (error) throw error;

    const { data: cfg } = await sb.from("config").select("*").single();
    await enviarCorreo({
      to: [{ email: yo.email, name: yo.nombre }], remitente: cfg?.academia,
      subject: "Tu cuenta fue eliminada",
      html: plantilla("Cuenta eliminada", `<p>Hola ${esc((yo.nombre || "").split(" ")[0])}:</p><p>Eliminamos tu cuenta y tus datos personales de la app de la academia. Si fue un error, puedes crear una cuenta nueva cuando quieras.</p>`, cfg?.academia),
    });
    return json({ ok: true });
  } catch (e) {
    console.log(e);
    return json({ error: "No se pudo eliminar la cuenta. Escríbenos a karatearica@gmail.com" }, 500);
  }
});
