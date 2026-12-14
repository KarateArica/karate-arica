# Karate Arica · App v1

App de gestión de la academia Nihon Karate Shotokan Arica: alumnos y apoderados, mensualidades (Webpay, Mercado Pago, transferencia con comprobante), torneos con inscripción, avisos, cumpleaños, asistencia y recordatorios de pago por correo.

- `app/`: la app (web e iPhone; la misma se empaqueta como APK de Android).
- `supabase/schema.sql`: base de datos y reglas de seguridad.
- `supabase/cron.sql`: recordatorio automático de fin de mes.
- `supabase/functions/`: funciones del servidor (pagos en línea, correos, recordatorios).
- `.github/workflows/publicar.yml`: publica la web, las funciones y genera la APK en cada cambio.

**Para instalarla, sigue `GUIA.md`.**
