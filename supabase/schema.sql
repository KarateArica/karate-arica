-- =====================================================================
-- Nihon Karate Shotokan Arica · App v1
-- Base de datos (Supabase / Postgres)
-- Pegar completo en: Supabase > SQL Editor > New query > Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Correos con rol de encargado ----------
create table if not exists public.admins (
  email text primary key
);
insert into public.admins(email) values ('karatearica@gmail.com')
  on conflict do nothing;

-- ---------- Configuración ----------
create table if not exists public.sedes (
  id      text primary key,
  nombre  text not null,
  corto   text not null,
  cuota   integer not null default 0,
  orden   integer not null default 0
);
insert into public.sedes(id,nombre,corto,cuota,orden) values
  ('hl','Dojo Humberto Luque 1338','Dojo',30000,1),
  ('hv','Hotel del Valle','Hotel',48000,2)
  on conflict do nothing;

create table if not exists public.config (
  id             integer primary key default 1 check (id = 1),
  academia       text not null default 'Nihon Karate Shotokan Arica',
  encargado      text not null default 'Sensei Angel Muñoz Ruiz · 3° Dan',
  correo         text not null default 'karatearica@gmail.com',
  desc_hermano   integer not null default 20 check (desc_hermano between 0 and 100),
  dia_venc       integer not null default 10 check (dia_venc between 1 and 28),
  transferencia  text not null default E'Banco Santander · Cuenta corriente\nN° 75321180\nTitular: Angel Muñoz Ruiz\nRUT: 15.301.604-6\nCorreo: karatearica@gmail.com\nEn el comentario indica nombre del alumno y mes.'
);
insert into public.config(id) values (1) on conflict do nothing;

-- ---------- Perfiles (apoderados y encargado) ----------
create table if not exists public.perfiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  email           text not null,
  nombre          text not null default '',
  rut             text not null default '',
  parentesco      text not null default '',
  tel             text not null default '',
  rol             text not null default 'apoderado' check (rol in ('admin','apoderado')),
  consentimiento  timestamptz,
  fotos           boolean not null default false,
  creado          timestamptz not null default now()
);

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.perfiles where id = auth.uid() and rol = 'admin');
$$;

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid();
$$;

-- Crea el perfil automáticamente al registrarse
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.perfiles(id,email,nombre,rut,parentesco,tel,fotos,consentimiento,rol)
  values (
    new.id, lower(new.email),
    coalesce(m->>'nombre',''), coalesce(m->>'rut',''), coalesce(m->>'parentesco',''),
    coalesce(m->>'tel',''), coalesce((m->>'fotos')::boolean,false),
    case when (m->>'consentimiento')::boolean then now() end,
    case when exists(select 1 from public.admins a where lower(a.email) = lower(new.email)) then 'admin' else 'apoderado' end
  ) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_registrarse on auth.users;
create trigger al_registrarse after insert on auth.users
  for each row execute function public.nuevo_usuario();

-- Un apoderado no puede cambiarse el rol ni el correo
create or replace function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    new.rol := old.rol;
    new.email := old.email;
  end if;
  return new;
end $$;
drop trigger if exists proteger_perfil on public.perfiles;
create trigger proteger_perfil before update on public.perfiles
  for each row execute function public.proteger_perfil();

-- ---------- Alumnos ----------
create table if not exists public.alumnos (
  id            uuid primary key default gen_random_uuid(),
  apoderado_id  uuid references public.perfiles(id) on delete set null,
  nombres       text not null,
  apellidos     text not null,
  rut           text not null default '',
  nac           date not null,
  sexo          text not null default '',
  cinturon      text not null default 'Blanco',
  sede          text not null references public.sedes(id),
  plan          text not null default 'normal' check (plan in ('normal','hermano','beca')),
  salud         text not null default '',
  peso          numeric,
  estatura      numeric,
  ingreso       date,
  estado        text not null default 'pendiente' check (estado in ('pendiente','activo','baja')),
  creado        timestamptz not null default now()
);
create index if not exists alumnos_apoderado on public.alumnos(apoderado_id);

-- ---------- Pagos ----------
create table if not exists public.ordenes (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,20),
  apoderado_id  uuid not null references public.perfiles(id) on delete cascade,
  proveedor     text not null check (proveedor in ('Webpay','Mercado Pago')),
  items         jsonb not null,
  total         integer not null,
  estado        text not null default 'creada' check (estado in ('creada','pagada','fallida')),
  referencia    text,
  detalle       jsonb,
  creado        timestamptz not null default now()
);

create table if not exists public.pagos (
  id               uuid primary key default gen_random_uuid(),
  alumno_id        uuid not null references public.alumnos(id) on delete cascade,
  mes              text not null check (mes ~ '^\d{4}-\d{2}$'),
  monto            integer not null,
  metodo           text not null,
  estado           text not null check (estado in ('pagado','revision','rechazado')),
  comprobante_path text,
  orden_id         uuid references public.ordenes(id) on delete set null,
  nota             text,
  fecha            timestamptz not null default now()
);
create index if not exists pagos_alumno_mes on public.pagos(alumno_id, mes);
-- Evita pagar dos veces el mismo mes
create unique index if not exists pagos_unico_pagado on public.pagos(alumno_id, mes) where estado = 'pagado';

-- ---------- Eventos, inscripciones, asistencia ----------
create table if not exists public.eventos (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('torneo','examen','aviso')),
  titulo       text not null,
  fecha        date not null,
  lugar        text not null default '',
  descripcion  text not null default '',
  inscripcion  boolean not null default false,
  limite       date,
  costo        integer not null default 0,
  creado       timestamptz not null default now()
);

create table if not exists public.inscripciones (
  evento_id  uuid not null references public.eventos(id) on delete cascade,
  alumno_id  uuid not null references public.alumnos(id) on delete cascade,
  creado     timestamptz not null default now(),
  primary key (evento_id, alumno_id)
);

create table if not exists public.asistencia (
  fecha     date not null,
  sede      text not null references public.sedes(id),
  presentes uuid[] not null default '{}',
  primary key (fecha, sede)
);

create table if not exists public.recordatorios (
  id        uuid primary key default gen_random_uuid(),
  fecha     timestamptz not null default now(),
  cantidad  integer not null default 0,
  origen    text not null default 'manual'
);

-- ---------- Seguridad (Row Level Security) ----------
alter table public.admins        enable row level security;
alter table public.sedes         enable row level security;
alter table public.config        enable row level security;
alter table public.perfiles      enable row level security;
alter table public.alumnos       enable row level security;
alter table public.ordenes       enable row level security;
alter table public.pagos         enable row level security;
alter table public.eventos       enable row level security;
alter table public.inscripciones enable row level security;
alter table public.asistencia    enable row level security;
alter table public.recordatorios enable row level security;

create or replace function public.es_mi_alumno(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.alumnos where id = a and apoderado_id = auth.uid());
$$;

-- admins: solo encargado
drop policy if exists admins_admin on public.admins;
create policy admins_admin on public.admins for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- sedes y config: todos leen, encargado escribe
drop policy if exists sedes_leer on public.sedes;
create policy sedes_leer on public.sedes for select to authenticated using (true);
drop policy if exists sedes_admin on public.sedes;
create policy sedes_admin on public.sedes for all to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists config_leer on public.config;
create policy config_leer on public.config for select to authenticated using (true);
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- perfiles: cada uno el suyo; encargado todos
drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());
drop policy if exists perfiles_editar on public.perfiles;
create policy perfiles_editar on public.perfiles for update to authenticated using (id = auth.uid() or public.es_admin()) with check (id = auth.uid() or public.es_admin());

-- alumnos: apoderado ve y solicita los suyos; encargado todo
drop policy if exists alumnos_leer on public.alumnos;
create policy alumnos_leer on public.alumnos for select to authenticated using (apoderado_id = auth.uid() or public.es_admin());
drop policy if exists alumnos_solicitar on public.alumnos;
create policy alumnos_solicitar on public.alumnos for insert to authenticated
  with check (public.es_admin() or (apoderado_id = auth.uid() and estado = 'pendiente' and plan <> 'beca'));
drop policy if exists alumnos_admin_upd on public.alumnos;
create policy alumnos_admin_upd on public.alumnos for update to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists alumnos_admin_del on public.alumnos;
create policy alumnos_admin_del on public.alumnos for delete to authenticated using (public.es_admin() or (apoderado_id = auth.uid() and estado = 'pendiente'));

-- ordenes: solo lectura (las crean las funciones del servidor)
drop policy if exists ordenes_leer on public.ordenes;
create policy ordenes_leer on public.ordenes for select to authenticated using (apoderado_id = auth.uid() or public.es_admin());

-- pagos: apoderado ve los suyos y envía comprobantes; encargado todo
drop policy if exists pagos_leer on public.pagos;
create policy pagos_leer on public.pagos for select to authenticated using (public.es_admin() or public.es_mi_alumno(alumno_id));
drop policy if exists pagos_comprobante on public.pagos;
create policy pagos_comprobante on public.pagos for insert to authenticated
  with check (public.es_admin() or (public.es_mi_alumno(alumno_id) and estado = 'revision' and orden_id is null));
drop policy if exists pagos_admin_upd on public.pagos;
create policy pagos_admin_upd on public.pagos for update to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists pagos_admin_del on public.pagos;
create policy pagos_admin_del on public.pagos for delete to authenticated using (public.es_admin());

-- eventos: todos leen, encargado publica
drop policy if exists eventos_leer on public.eventos;
create policy eventos_leer on public.eventos for select to authenticated using (true);
drop policy if exists eventos_admin on public.eventos;
create policy eventos_admin on public.eventos for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- inscripciones: apoderado inscribe/anula a sus hijos mientras esté abierta
drop policy if exists insc_leer on public.inscripciones;
create policy insc_leer on public.inscripciones for select to authenticated using (public.es_admin() or public.es_mi_alumno(alumno_id));
drop policy if exists insc_crear on public.inscripciones;
create policy insc_crear on public.inscripciones for insert to authenticated with check (
  public.es_admin() or (public.es_mi_alumno(alumno_id) and exists(
    select 1 from public.eventos e where e.id = evento_id and e.inscripcion and coalesce(e.limite, e.fecha) >= current_date)));
drop policy if exists insc_borrar on public.inscripciones;
create policy insc_borrar on public.inscripciones for delete to authenticated using (
  public.es_admin() or (public.es_mi_alumno(alumno_id) and exists(
    select 1 from public.eventos e where e.id = evento_id and coalesce(e.limite, e.fecha) >= current_date)));

-- asistencia: encargado registra; apoderado solo consulta el % de sus hijos (función abajo)
drop policy if exists asis_admin on public.asistencia;
create policy asis_admin on public.asistencia for all to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists rec_admin on public.recordatorios;
create policy rec_admin on public.recordatorios for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- % de asistencia del mes para los hijos del apoderado
create or replace function public.mi_asistencia(p_mes text)
returns table(alumno_id uuid, clases integer, presentes integer)
language sql stable security definer set search_path = public as $$
  select a.id,
         count(s.fecha)::int,
         count(s.fecha) filter (where a.id = any(s.presentes))::int
  from public.alumnos a
  left join public.asistencia s
    on s.sede = a.sede and to_char(s.fecha,'YYYY-MM') = p_mes
   and (a.ingreso is null or s.fecha >= a.ingreso)
  where (a.apoderado_id = auth.uid() or public.es_admin()) and a.estado = 'activo'
  group by a.id;
$$;

-- Cantidad de inscritos por evento (visible para todos, sin nombres)
create or replace function public.inscritos_por_evento()
returns table(evento_id uuid, total integer)
language sql stable security definer set search_path = public as $$
  select evento_id, count(*)::int from public.inscripciones group by evento_id;
$$;

-- ---------- Almacenamiento de comprobantes ----------
insert into storage.buckets (id, name, public)
  values ('comprobantes','comprobantes', false)
  on conflict (id) do nothing;

drop policy if exists comp_subir on storage.objects;
create policy comp_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists comp_ver on storage.objects;
create policy comp_ver on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_admin()));
drop policy if exists comp_borrar on storage.objects;
create policy comp_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and public.es_admin());

-- Permisos de las funciones
grant execute on function public.es_admin(), public.mi_rol(), public.es_mi_alumno(uuid),
  public.mi_asistencia(text), public.inscritos_por_evento() to authenticated;

-- Acceso de la app a las tablas (la seguridad la dan las reglas RLS de arriba)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.admins from anon;
