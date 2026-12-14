-- =====================================================================
-- Recordatorio automático de fin de mes
-- Antes de correrlo, reemplaza:
--   TU-PROYECTO   -> el identificador de tu proyecto Supabase (ej: abcdxyz)
--   TU-CLAVE-CRON -> la misma clave que pusiste en el secreto CRON_SECRET
-- Luego pégalo en Supabase > SQL Editor > Run
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Corre todos los días a las 15:00 UTC (12:00 en Chile). La función solo
-- envía correos el ÚLTIMO día del mes; los demás días no hace nada.
select cron.unschedule('recordatorio-fin-de-mes')
  where exists (select 1 from cron.job where jobname = 'recordatorio-fin-de-mes');

select cron.schedule(
  'recordatorio-fin-de-mes',
  '0 15 * * *',
  $$
  select net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/recordatorios',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','TU-CLAVE-CRON'),
    body    := jsonb_build_object('origen','cron')
  );
  $$
);
