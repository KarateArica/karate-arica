-- Actualización 1 (Play Store): permite eliminar cuentas de apoderados
-- conservando el registro de pagos. Pegar en Supabase > SQL Editor > Run.
alter table public.pagos drop constraint if exists pagos_orden_id_fkey;
alter table public.pagos add constraint pagos_orden_id_fkey
  foreign key (orden_id) references public.ordenes(id) on delete set null;
