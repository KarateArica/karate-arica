# App Karate Arica v1 · Guía para dejarla funcionando

Esta guía se hace **una sola vez, desde un computador**, y toma entre 1 y 2 horas. Al final tendrás:

- la **APK para Android**, que descargas y compartes por WhatsApp;
- un **enlace web** para iPhone (Safari → Compartir → *Agregar a inicio*) y para computador;
- **pagos reales** con Webpay y Mercado Pago, **correos automáticos** y el **recordatorio de fin de mes**.

Todos los servicios que usamos son gratuitos para el tamaño de la academia. Solo se pagan las comisiones de Webpay y Mercado Pago cuando alguien paga en línea.

> Guarda en un archivo de notas privado cada clave que copies. Las vas a necesitar en la parte 4. **Nunca** las compartas por WhatsApp ni las publiques.

---

## Parte 1 · Base de datos (Supabase)

1. Entra a **supabase.com** y crea una cuenta. Usa el correo de la academia.
2. Toca **New project**:
   - Nombre: `karate-arica`.
   - Clave de base de datos: inventa una y guárdala.
   - Región: **South America (São Paulo)**.
3. Cuando el proyecto esté listo, entra a **SQL Editor → New query**. Abre el archivo `supabase/schema.sql`, copia todo, pégalo y toca **Run**. Debe decir *Success*.
4. Ve a **Project Settings → API** (o *Data API*) y anota estos datos:
   - **Project URL** (algo como `https://abcdxyz.supabase.co`). La parte `abcdxyz` es el **Project ref**.
   - La clave **anon public**. En proyectos nuevos puede aparecer como **Publishable key** (empieza con `sb_publishable_`); sirve igual.
5. Crea un token de acceso: haz clic en tu foto (arriba a la derecha) → **Account preferences → Access Tokens → Generate new token**. Anótalo.

## Parte 2 · Correos (Brevo, gratis hasta 300 al día)

1. Crea una cuenta en **brevo.com** con `karatearica@gmail.com`.
2. En **Senders, Domains & Dedicated IPs → Senders**, agrega `karatearica@gmail.com` como remitente y confírmalo con el enlace que llega a ese correo.
3. En **SMTP & API → API Keys**, crea una clave API. Anótala: es el valor de `BREVO_API_KEY`.
4. En la misma sección, en la pestaña **SMTP**, anota el **servidor** (`smtp-relay.brevo.com`), el **puerto** (`587`), el **login** y crea una **SMTP key**.
5. Vuelve a Supabase, a **Authentication → Emails → SMTP Settings**, activa **Custom SMTP** y completa:
   - Sender email: `karatearica@gmail.com`
   - Sender name: `Karate Arica`
   - Host `smtp-relay.brevo.com`, Port `587`
   - Username: el login de Brevo
   - Password: la SMTP key

   Con esto llegan los correos de confirmación de cuenta y de "olvidé mi clave".
6. *(Opcional)* En **Authentication → Emails → Templates** puedes traducir los textos al español.

## Parte 3 · GitHub (aquí se publica la app y se crea la APK)

1. Crea una cuenta en **github.com**.
2. Toca **New repository**. Nombre: `karate-arica`, márcalo como **Public** y créalo.
3. Toca **uploading an existing file**. Descomprime el paquete y arrastra **todo lo que hay dentro**: las carpetas `app` y `supabase` y los archivos `GUIA.md` y `README.md`. Luego toca **Commit changes**.
4. La carpeta `.github` suele no subirse porque está oculta. Por eso créala a mano:
   - Toca **Add file → Create new file**.
   - En el nombre escribe exactamente `.github/workflows/publicar.yml`.
   - Pega el contenido del archivo `publicar.yml` del paquete y toca **Commit changes**.

   La primera vez fallará porque aún faltan las claves. Es normal.
5. En **Settings → Pages**, en *Source*, elige **GitHub Actions**.
6. Tu enlace web será: `https://TU-USUARIO.github.io/karate-arica` (con tu usuario de GitHub en minúsculas).

Vuelve a Supabase, a **Authentication → URL Configuration**, y configura:
- **Site URL**: tu enlace web.
- **Redirect URLs**: agrega tu enlace web seguido de `/**`.

## Parte 4 · Claves en GitHub

En el repositorio entra a **Settings → Secrets and variables → Actions → New repository secret** y crea uno por cada fila:

| Nombre | Valor |
|---|---|
| `SUPABASE_URL` | Project URL (parte 1) |
| `SUPABASE_ANON_KEY` | clave anon public (parte 1) |
| `SUPABASE_PROJECT_REF` | el ref, por ejemplo `abcdxyz` |
| `SUPABASE_ACCESS_TOKEN` | token de acceso (parte 1, paso 5) |
| `BREVO_API_KEY` | clave API de Brevo |
| `CORREO_REMITENTE` | `karatearica@gmail.com` |
| `CRON_SECRET` | inventa una palabra larga sin espacios, por ejemplo `oss-arica-2027-xq83` |
| `MP_ACCESS_TOKEN` | parte 5 (se puede agregar después) |
| `WEBPAY_ENV` | `integracion` mientras pruebas, `produccion` cuando Transbank te habilite |
| `WEBPAY_COMMERCE_CODE` | parte 5 (solo producción) |
| `WEBPAY_API_KEY` | parte 5 (solo producción) |

Luego, en la pestaña **Actions**, abre **Publicar app** y toca **Run workflow**. Tarda unos 6 minutos. Cuando todo quede en verde:

- **APK**: en la página del repositorio, entra a **Releases → Karate Arica v1.x** y descarga `karate-arica.apk`. Ese es el archivo que compartes.
- **Web / iPhone**: el enlace de la parte 3.

Cada vez que cambies algo en el repositorio, se publica de nuevo de forma automática, y la APK nueva queda en *Releases*.

## Parte 5 · Pagos en línea

### Mercado Pago
1. Entra a **mercadopago.cl/developers** con la cuenta de la academia → **Tus integraciones → Crear aplicación**. Tipo: *Pagos online*, producto: *Checkout Pro*.
2. En **Credenciales de producción**, copia el **Access Token** (empieza con `APP_USR-`).
3. Guárdalo en GitHub como `MP_ACCESS_TOKEN` y vuelve a correr **Publicar app**.

### Webpay (Transbank)
- **Para probar**: con `WEBPAY_ENV = integracion`, Webpay funciona en modo de pruebas sin contrato. Según la documentación de Transbank, la tarjeta de prueba es **VISA 4051 8856 0044 6623**, CVV **123**, cualquier fecha futura; cuando pida RUT y clave, usa **11.111.111-1** y **123**. En este modo no se cobra dinero real.
- **Para cobrar de verdad**:
  1. Contrata **Webpay Plus** en transbank.cl con el RUT de la academia.
  2. Transbank te entrega un **código de comercio** y te pide hacer el proceso de validación de la integración. En ese proceso te entregan la **API Key Secret**.
  3. En GitHub, guarda `WEBPAY_ENV = produccion`, `WEBPAY_COMMERCE_CODE` y `WEBPAY_API_KEY`, y vuelve a correr **Publicar app**.

Mientras Webpay o Mercado Pago no estén configurados, la app avisa que ese medio "aún no está configurado". La transferencia con comprobante funciona desde el primer día.

## Parte 6 · Recordatorio automático de fin de mes

1. Abre `supabase/cron.sql` y reemplaza `TU-PROYECTO` por tu ref y `TU-CLAVE-CRON` por el mismo valor de `CRON_SECRET`.
2. Pégalo en **Supabase → SQL Editor** y toca **Run**.

Desde ahí, el último día de cada mes a las 12:00 (hora de Chile) se envía un correo a cada apoderado con pagos vencidos.

## Parte 7 · Primer uso

1. El Sensei abre la app y toca **Crear cuenta de apoderado** usando **karatearica@gmail.com**. Ese correo queda automáticamente como **Encargado**.
2. En **Ajustes** (el engranaje), configura las mensualidades reales de cada sede, el descuento por hermano, el día de vencimiento y los **datos de transferencia**.
3. Comparte la APK y el enlace web con los apoderados. Cada uno crea su cuenta, confirma su correo e inscribe a sus alumnos con **+ Inscribir alumno**.
4. El Sensei aprueba cada solicitud en **Alumnos**, y desde ese mes empiezan las mensualidades.

**Otro encargado:** en Supabase → SQL Editor, ejecuta
`insert into admins(email) values ('correo@ejemplo.cl');`
**antes** de que esa persona cree su cuenta. Si ya la creó, ejecuta en cambio:
`update perfiles set rol='admin' where email='correo@ejemplo.cl';`

## Cosas a tener en cuenta

- **Supabase gratis** pausa el proyecto si pasa **7 días sin uso**. Con el uso diario de la academia no debería pasar. Si ocurre, se reactiva desde el panel de Supabase con *Restore*.
- **Respaldos:** el plan gratis no hace copias automáticas. Una vez al mes, en Supabase → **Table Editor**, exporta las tablas `alumnos`, `perfiles` y `pagos` a CSV.
- **Instalar la APK:** Android pedirá permitir apps de "origen desconocido" y Play Protect puede advertir que la app es desconocida. Hay que tocar **Instalar de todas formas**. Si más adelante quieren publicarla en Google Play, se usa el mismo código.
- **Privacidad (Ley 21.719):** al registrarse, cada apoderado acepta el uso de sus datos. Si alguien pide eliminar sus datos, primero borra a sus alumnos en Supabase → **Table Editor → alumnos** y después borra su usuario en **Authentication → Users**. Al borrar el usuario se elimina también su perfil.
