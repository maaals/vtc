-- =====================================================================
-- VTC · Esquema de base de datos (Supabase / PostgreSQL 15+)
-- ---------------------------------------------------------------------
-- Cómo usarlo: copia TODO este archivo, pégalo en Supabase > SQL Editor
-- y pulsa "Run". Se puede ejecutar más de una vez sin romper nada.
-- Después ejecuta una sola vez supabase/seed.sql para cargar los datos.
--
-- ACTUALIZAR una base de datos que ya está en uso: lo mismo, pega TODO el
-- archivo y pulsa "Run". Añade lo nuevo (venta de licencias, ingresos de
-- los coches) SIN borrar ni cambiar ninguno de los datos que ya hay.
--
-- IMPORTANTE (seguridad). La web y la clave "anon" son públicas, así que:
--   1. ANTES de nada, en Supabase > Authentication > Sign In / Providers,
--      DESACTIVA "Allow new users to sign up". Así nadie puede registrarse.
--   2. Crea a mano los usuarios de los socios en Authentication > Users >
--      "Add user" (correo + contraseña, con "Auto Confirm User").
--   3. Ejecuta este archivo. Los usuarios que YA existen en ese momento
--      quedan autorizados automáticamente.
--   4. Si más adelante añades otro socio, créalo igual y después ejecuta
--      supabase/socios.sql para autorizarlo.
-- Segunda barrera, por si el registro se quedara abierto: aunque alguien
-- consiga una cuenta, NO ve ni cambia nada hasta que su perfil tenga
-- autorizado = true, y eso solo se puede hacer desde el SQL Editor.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

create table if not exists public.empresas (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null unique
);

create table if not exists public.conductores (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null,
  telefono  text
);

create table if not exists public.licencias (
  id                  uuid primary key default gen_random_uuid(),
  referencia          text not null unique,
  ciudad              text not null,
  empresa_id          uuid null references public.empresas(id) on delete set null,
  estado              text not null default 'pedida',
  -- coste de adquisición
  coste               numeric(12,2) null,
  fecha_solicitud     date,
  fecha_concesion     date,
  vencimiento_visado  date,
  notas               text,
  creado_en           timestamptz default now(),
  -- venta: solo tienen valor cuando estado = 'vendida'
  precio_venta        numeric(12,2) null,
  fecha_venta         date null
);

-- Venta de licencias. Si la tabla venía de una versión anterior se añaden las
-- columnas nuevas (vacías) y se cambia la lista de estados permitidos. No se
-- toca ninguna fila.
alter table public.licencias add column if not exists precio_venta numeric(12,2) null;
alter table public.licencias add column if not exists fecha_venta  date null;

do $$
declare
  v_col  smallint;
  v_def  text;
  r      record;
begin
  select attnum into v_col from pg_attribute
   where attrelid = 'public.licencias'::regclass and attname = 'estado' and not attisdropped;

  -- la restricción de estados que haya ahora (la que solo mira la columna "estado")
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.licencias'::regclass and contype = 'c'
     and conname = 'licencias_estado_check' and conkey = array[v_col];

  if v_def is null or v_def not like '%vendida%' then
    for r in
      select conname from pg_constraint
       where conrelid = 'public.licencias'::regclass and contype = 'c' and conkey = array[v_col]
    loop
      execute format('alter table public.licencias drop constraint %I', r.conname);
    end loop;
    alter table public.licencias
      add constraint licencias_estado_check check (estado in ('pedida', 'concedida', 'vendida'));
  end if;

  -- precio y fecha de venta: obligatorios si está vendida, vacíos si no
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.licencias'::regclass and conname = 'licencias_venta_check'
  ) then
    alter table public.licencias
      add constraint licencias_venta_check check (
        (estado = 'vendida' and precio_venta is not null and precio_venta >= 0 and fecha_venta is not null)
        or (estado <> 'vendida' and precio_venta is null and fecha_venta is null)
      );
  end if;
end;
$$;

create table if not exists public.coches (
  id                  uuid primary key default gen_random_uuid(),
  matricula           text not null unique,
  marca_modelo        text,
  empresa_id          uuid null references public.empresas(id) on delete set null,
  propietario         text,
  tipo_coste          text null check (tipo_coste in ('compra', 'renting')),
  coste               numeric(12,2) null,
  fecha_inicio        date,
  vencimiento_itv     date,
  vencimiento_seguro  date,
  licencia_id         uuid null unique references public.licencias(id) on delete set null,
  conductor_id        uuid null unique references public.conductores(id) on delete set null,
  trabajando          boolean not null default false,
  notas               text,
  creado_en           timestamptz default now()
);

create table if not exists public.perfiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  nombre        text not null,
  ultimo_visto  timestamptz,
  -- solo los perfiles autorizados (los socios) pueden ver y cambiar datos
  autorizado    boolean not null default false
);

-- Si la tabla venía de una versión anterior sin la columna "autorizado",
-- se añade y los perfiles que ya había (los socios) quedan autorizados.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'perfiles' and column_name = 'autorizado'
  ) then
    alter table public.perfiles add column autorizado boolean not null default false;
    update public.perfiles set autorizado = true;
  end if;
end;
$$;

create table if not exists public.historial (
  id              bigint generated always as identity primary key,
  creado_en       timestamptz default now(),
  usuario_id      uuid,
  usuario_nombre  text,
  tabla           text,
  registro_id     uuid,
  accion          text,
  descripcion     text,
  cambios         jsonb
);

-- Ingresos: lo que ha ingresado cada coche cada mes.
create table if not exists public.ingresos (
  id         uuid primary key default gen_random_uuid(),
  coche_id   uuid null references public.coches(id) on delete set null,
  -- copia de la matrícula: el apunte se conserva aunque se borre el coche
  matricula  text not null,
  -- siempre el día 1 del mes
  mes        date not null,
  importe    numeric(12,2) not null,
  notas      text,
  creado_en  timestamptz default now(),
  constraint ingresos_mes_check     check (extract(day from mes) = 1),
  constraint ingresos_importe_check check (importe >= 0),
  constraint ingresos_coche_mes_key unique (coche_id, mes)
);

create index if not exists licencias_ciudad_idx   on public.licencias (ciudad);
create index if not exists licencias_empresa_idx  on public.licencias (empresa_id);
create index if not exists coches_empresa_idx     on public.coches (empresa_id);
create index if not exists historial_fecha_idx    on public.historial (creado_en desc);
create index if not exists historial_registro_idx on public.historial (tabla, registro_id);
create index if not exists ingresos_mes_idx       on public.ingresos (mes);

-- ---------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES
-- ---------------------------------------------------------------------

-- "1234abc" -> "1234 ABC". Otros formatos: mayúsculas y espacios simples.
create or replace function public.vtc_normalizar_matricula(p text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := upper(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'));
  c text := regexp_replace(v, '[\s\-]', '', 'g');
begin
  if c ~ '^[0-9]{4}[A-Z]{3}$' then
    return substr(c, 1, 4) || ' ' || substr(c, 5, 3);
  end if;
  return v;
end;
$$;

-- ¿Hay que saltarse el historial? (lo usa seed.sql para no llenarlo de ruido)
create or replace function public.vtc_sin_historial()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(current_setting('vtc.sin_historial', true), '') = '1';
$$;

-- Diferencias entre dos filas: { campo: { "antes": ..., "despues": ... } }
create or replace function public.vtc_diff(p_antes jsonb, p_despues jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select coalesce(
    jsonb_object_agg(d.key, jsonb_build_object('antes', a.value, 'despues', d.value)),
    '{}'::jsonb
  )
  from jsonb_each(p_despues) d
  join jsonb_each(p_antes) a on a.key = d.key
  where a.value is distinct from d.value;
$$;

-- Nombre legible de un campo (para "editó el coche 1234 ABC (ITV, seguro)")
create or replace function public.vtc_etiqueta_campo(p_campo text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_campo
    when 'matricula'          then 'matrícula'
    when 'marca_modelo'       then 'marca y modelo'
    when 'empresa_id'         then 'empresa'
    when 'propietario'        then 'propietario'
    when 'tipo_coste'         then 'tipo de coste'
    when 'coste'              then 'coste'
    when 'fecha_inicio'       then 'fecha de inicio'
    when 'vencimiento_itv'    then 'ITV'
    when 'vencimiento_seguro' then 'seguro'
    when 'conductor_id'       then 'conductor'
    when 'notas'              then 'notas'
    when 'referencia'         then 'referencia'
    when 'ciudad'             then 'ciudad'
    when 'fecha_solicitud'    then 'fecha de solicitud'
    when 'fecha_concesion'    then 'fecha de concesión'
    when 'vencimiento_visado' then 'visado'
    when 'nombre'             then 'nombre'
    when 'telefono'           then 'teléfono'
    when 'precio_venta'       then 'precio de venta'
    when 'fecha_venta'        then 'fecha de venta'
    when 'importe'            then 'importe'
    when 'mes'                then 'mes'
    else p_campo
  end;
$$;

-- Lista de campos cambiados, en un orden estable: "ITV, seguro"
create or replace function public.vtc_etiquetas(p_cambios jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(string_agg(public.vtc_etiqueta_campo(k), ', ' order by k), '')
  from jsonb_object_keys(p_cambios) k;
$$;

-- Importe en euros como lo escribe la aplicación: 80000 -> "80.000,00 €"
-- (punto de miles, coma decimal y un espacio de no separación antes del símbolo).
create or replace function public.vtc_euros(p numeric)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p is null then '—'
    else
      (case when p < 0 then '-' else '' end)
      || regexp_replace(
           split_part(to_char(abs(round(p, 2)), 'FM999999999999990.00'), '.', 1),
           '(\d)(?=(\d{3})+$)', '\1.', 'g')
      || ','
      || split_part(to_char(abs(round(p, 2)), 'FM999999999999990.00'), '.', 2)
      || chr(160) || '€'
  end;
$$;

-- Mes en español: 2026-11-01 -> "noviembre de 2026"
create or replace function public.vtc_mes(p date)
returns text
language sql
immutable
set search_path = public
as $$
  select (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from p)::int]
         || ' de ' || extract(year from p)::int;
$$;

-- Escribe una fila en el historial con el usuario actual.
create or replace function public.vtc_historial(
  p_tabla text, p_id uuid, p_accion text, p_descripcion text, p_cambios jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_nombre text;
begin
  if public.vtc_sin_historial() then
    return;
  end if;
  select nombre into v_nombre from public.perfiles where id = v_uid;
  insert into public.historial (usuario_id, usuario_nombre, tabla, registro_id, accion, descripcion, cambios)
  values (v_uid, coalesce(v_nombre, 'Sistema'), p_tabla, p_id, p_accion, p_descripcion, p_cambios);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. REGLAS DE NEGOCIO (triggers)
-- ---------------------------------------------------------------------
-- (1) una licencia <-> como mucho un coche: UNIQUE en coches.licencia_id
-- (2) trabajando = true solo con licencia 'concedida'
-- (3) si el coche pierde la licencia deja de trabajar
-- (4) si la licencia vuelve a 'pedida' o se borra, su coche deja de trabajar
-- (5) venta: solo se vende una licencia 'concedida'; hace falta el precio; al
--     venderla su coche se queda sin licencia (y por la regla 3 deja de trabajar)
-- (6) una licencia 'vendida' no se puede asignar a ningún coche
-- (7) anular la venta = volver a 'concedida' (se borran precio y fecha de venta)

create or replace function public.vtc_coches_reglas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_estado text;
  v_ref    text;
begin
  new.matricula := public.vtc_normalizar_matricula(new.matricula);
  if new.matricula = '' then
    raise exception 'La matrícula es obligatoria.';
  end if;
  new.trabajando := coalesce(new.trabajando, false);

  if new.licencia_id is null then
    if tg_op = 'UPDATE' and old.licencia_id is not null then
      -- (3) y (4-borrado): pierde la licencia => deja de trabajar
      new.trabajando := false;
    elsif new.trabajando then
      raise exception 'El coche % no tiene licencia: no puede estar trabajando.', new.matricula;
    end if;
  elsif new.trabajando or tg_op = 'INSERT' or new.licencia_id is distinct from old.licencia_id then
    -- FOR SHARE: si otro socio está cambiando el estado de esa licencia a la vez,
    -- se espera a que termine y se comprueba con el valor definitivo.
    select estado, referencia into v_estado, v_ref from public.licencias where id = new.licencia_id for share;
    if v_estado = 'vendida' then
      -- (6)
      raise exception 'La licencia % está vendida: no se puede asignar a un coche.', v_ref;
    end if;
    if new.trabajando and v_estado is distinct from 'concedida' then
      if tg_op = 'UPDATE' and old.trabajando and old.licencia_id is distinct from new.licencia_id then
        -- ya estaba trabajando y le cambian la licencia por una no concedida: se para
        new.trabajando := false;
      else
        raise exception 'La licencia del coche % todavía no está concedida: no puede estar trabajando.', new.matricula;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists vtc_coches_reglas on public.coches;
create trigger vtc_coches_reglas
  before insert or update on public.coches
  for each row execute function public.vtc_coches_reglas();

create or replace function public.vtc_licencias_antes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.referencia := upper(btrim(new.referencia));
  new.ciudad := btrim(new.ciudad);
  if new.referencia = '' then
    raise exception 'La referencia de la licencia es obligatoria.';
  end if;
  if new.ciudad = '' then
    raise exception 'La ciudad de la licencia es obligatoria.';
  end if;

  -- venta (reglas 5 y 7)
  if tg_op = 'UPDATE' and new.estado = 'vendida' and old.estado = 'pedida' then
    raise exception 'Solo se puede vender una licencia concedida.';
  end if;
  if tg_op = 'UPDATE' and old.estado = 'vendida' and new.estado = 'pedida' then
    raise exception 'Para anular la venta, la licencia tiene que volver a «concedida».';
  end if;
  if new.estado = 'vendida' then
    if new.precio_venta is null then
      raise exception 'Para vender la licencia hay que indicar el precio de venta.';
    end if;
    if new.precio_venta < 0 then
      raise exception 'El precio de venta no puede ser negativo.';
    end if;
    -- sin fecha de venta: la de hoy (hora peninsular)
    if new.fecha_venta is null then
      new.fecha_venta := (now() at time zone 'Europe/Madrid')::date;
    end if;
  elsif new.estado in ('pedida', 'concedida') then
    -- una licencia que no está vendida no tiene datos de venta
    new.precio_venta := null;
    new.fecha_venta := null;
  end if;

  -- al concederla, si no se indicó fecha de concesión se pone la de hoy
  -- (hoy en hora peninsular: el servidor trabaja en UTC)
  if tg_op = 'UPDATE' and old.estado = 'pedida' and new.estado = 'concedida'
     and new.fecha_concesion is null then
    new.fecha_concesion := (now() at time zone 'Europe/Madrid')::date;
  end if;
  return new;
end;
$$;

drop trigger if exists vtc_licencias_antes on public.licencias;
create trigger vtc_licencias_antes
  before insert or update on public.licencias
  for each row execute function public.vtc_licencias_antes();

-- (4) la licencia vuelve a 'pedida' => su coche deja de trabajar.
-- (El borrado lo cubre el ON DELETE SET NULL + la regla 3.)
-- (5) la licencia se vende => su coche se queda sin licencia (y la regla 3 lo para).
create or replace function public.vtc_licencias_reglas()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.estado = 'concedida' and new.estado = 'pedida' then
    update public.coches
       set trabajando = false
     where licencia_id = new.id and trabajando;
  end if;
  if new.estado = 'vendida' and old.estado is distinct from 'vendida' then
    update public.coches
       set licencia_id = null
     where licencia_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_licencias_reglas on public.licencias;
create trigger vtc_licencias_reglas
  after update of estado on public.licencias
  for each row execute function public.vtc_licencias_reglas();

-- ---------------------------------------------------------------------
-- 4. HISTORIAL (triggers SECURITY DEFINER; nadie más escribe en él)
-- ---------------------------------------------------------------------

create or replace function public.vtc_coches_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cambios jsonb;
  v_otros   jsonb;
  v_ref     text;
  v_ciudad  text;
begin
  if public.vtc_sin_historial() then
    return null;
  end if;

  if tg_op = 'DELETE' then
    perform public.vtc_historial('coches', old.id, 'borrar',
      'borró el coche ' || old.matricula, to_jsonb(old));
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform public.vtc_historial('coches', new.id, 'crear',
      'añadió el coche ' || new.matricula, null);
    v_cambios := '{}'::jsonb;
    if new.licencia_id is not null then
      v_cambios := v_cambios || jsonb_build_object('licencia_id',
        jsonb_build_object('antes', null, 'despues', new.licencia_id));
    end if;
    if new.trabajando then
      v_cambios := v_cambios || jsonb_build_object('trabajando',
        jsonb_build_object('antes', false, 'despues', true));
    end if;
  else
    v_cambios := public.vtc_diff(to_jsonb(old), to_jsonb(new));
  end if;

  if v_cambios = '{}'::jsonb then
    return null;
  end if;

  -- licencia asignada / quitada
  if v_cambios ? 'licencia_id' then
    if new.licencia_id is not null then
      select referencia, ciudad into v_ref, v_ciudad from public.licencias where id = new.licencia_id;
      perform public.vtc_historial('coches', new.id, 'asignar',
        'asignó el ' || new.matricula || ' a ' || coalesce(v_ciudad, '?') || ' (licencia ' || coalesce(v_ref, '?') || ')',
        jsonb_build_object('licencia_id', v_cambios -> 'licencia_id'));
    else
      perform public.vtc_historial('coches', new.id, 'desasignar',
        'quitó la licencia al ' || new.matricula,
        jsonb_build_object('licencia_id', v_cambios -> 'licencia_id'));
    end if;
  end if;

  -- trabajando / parado
  if v_cambios ? 'trabajando' then
    if new.trabajando then
      perform public.vtc_historial('coches', new.id, 'trabajando',
        'puso a trabajar el ' || new.matricula,
        jsonb_build_object('trabajando', v_cambios -> 'trabajando'));
    else
      perform public.vtc_historial('coches', new.id, 'parado',
        'paró el ' || new.matricula,
        jsonb_build_object('trabajando', v_cambios -> 'trabajando'));
    end if;
  end if;

  -- resto de campos
  if tg_op = 'UPDATE' then
    v_otros := v_cambios - 'licencia_id' - 'trabajando' - 'creado_en';
    if v_otros <> '{}'::jsonb then
      perform public.vtc_historial('coches', new.id, 'editar',
        'editó el coche ' || new.matricula || ' (' || public.vtc_etiquetas(v_otros) || ')', v_otros);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_coches_historial on public.coches;
create trigger vtc_coches_historial
  after insert or update or delete on public.coches
  for each row execute function public.vtc_coches_historial();

create or replace function public.vtc_licencias_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cambios jsonb;
  v_otros   jsonb;
begin
  if public.vtc_sin_historial() then
    return null;
  end if;

  if tg_op = 'DELETE' then
    perform public.vtc_historial('licencias', old.id, 'borrar',
      'borró la licencia ' || old.referencia || ' de ' || old.ciudad, to_jsonb(old));
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform public.vtc_historial('licencias', new.id, 'crear',
      'añadió la licencia ' || new.referencia || ' en ' || new.ciudad, null);
    return null;
  end if;

  v_cambios := public.vtc_diff(to_jsonb(old), to_jsonb(new));
  if v_cambios = '{}'::jsonb then
    return null;
  end if;

  if v_cambios ? 'estado' then
    if new.estado = 'vendida' then
      perform public.vtc_historial('licencias', new.id, 'vendida',
        'vendió la licencia ' || new.referencia || ' por ' || public.vtc_euros(new.precio_venta),
        jsonb_build_object('estado', v_cambios -> 'estado',
                           'precio_venta', v_cambios -> 'precio_venta',
                           'fecha_venta', v_cambios -> 'fecha_venta'));
    elsif old.estado = 'vendida' then
      perform public.vtc_historial('licencias', new.id, 'venta_anulada',
        'anuló la venta de la licencia ' || new.referencia,
        jsonb_build_object('estado', v_cambios -> 'estado',
                           'precio_venta', v_cambios -> 'precio_venta',
                           'fecha_venta', v_cambios -> 'fecha_venta'));
    elsif new.estado = 'concedida' then
      perform public.vtc_historial('licencias', new.id, 'concedida',
        'marcó como concedida la licencia ' || new.referencia,
        jsonb_build_object('estado', v_cambios -> 'estado'));
    else
      perform public.vtc_historial('licencias', new.id, 'pedida',
        'volvió a marcar como pedida la licencia ' || new.referencia,
        jsonb_build_object('estado', v_cambios -> 'estado'));
    end if;
  end if;

  v_otros := v_cambios - 'estado' - 'creado_en';
  -- la fecha de concesión automática no cuenta como edición aparte
  if v_cambios ? 'estado' and new.estado = 'concedida' and old.fecha_concesion is null then
    v_otros := v_otros - 'fecha_concesion';
  end if;
  -- el precio y la fecha de una venta (o de su anulación) ya van en su propia frase
  if v_cambios ? 'estado' and (new.estado = 'vendida' or old.estado = 'vendida') then
    v_otros := v_otros - 'precio_venta' - 'fecha_venta';
  end if;
  if v_otros <> '{}'::jsonb then
    perform public.vtc_historial('licencias', new.id, 'editar',
      'editó la licencia ' || new.referencia || ' (' || public.vtc_etiquetas(v_otros) || ')', v_otros);
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_licencias_historial on public.licencias;
create trigger vtc_licencias_historial
  after insert or update or delete on public.licencias
  for each row execute function public.vtc_licencias_historial();

create or replace function public.vtc_empresas_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.vtc_sin_historial() then
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform public.vtc_historial('empresas', old.id, 'borrar',
      'borró la empresa ' || old.nombre, to_jsonb(old));
  elsif tg_op = 'INSERT' then
    perform public.vtc_historial('empresas', new.id, 'crear',
      'añadió la empresa ' || new.nombre, null);
  elsif new.nombre is distinct from old.nombre then
    perform public.vtc_historial('empresas', new.id, 'editar',
      'renombró la empresa ' || old.nombre || ' a ' || new.nombre,
      public.vtc_diff(to_jsonb(old), to_jsonb(new)));
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_empresas_historial on public.empresas;
create trigger vtc_empresas_historial
  after insert or update or delete on public.empresas
  for each row execute function public.vtc_empresas_historial();

create or replace function public.vtc_conductores_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cambios jsonb;
begin
  if public.vtc_sin_historial() then
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform public.vtc_historial('conductores', old.id, 'borrar',
      'borró al conductor ' || old.nombre, to_jsonb(old));
  elsif tg_op = 'INSERT' then
    perform public.vtc_historial('conductores', new.id, 'crear',
      'añadió al conductor ' || new.nombre, null);
  else
    v_cambios := public.vtc_diff(to_jsonb(old), to_jsonb(new));
    if v_cambios <> '{}'::jsonb then
      perform public.vtc_historial('conductores', new.id, 'editar',
        'editó el conductor ' || new.nombre || ' (' || public.vtc_etiquetas(v_cambios) || ')', v_cambios);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_conductores_historial on public.conductores;
create trigger vtc_conductores_historial
  after insert or update or delete on public.conductores
  for each row execute function public.vtc_conductores_historial();

-- ---------------------------------------------------------------------
-- 4b. INGRESOS (lo que ingresa cada coche cada mes)
-- ---------------------------------------------------------------------

-- La matrícula del apunte es siempre la del coche (mientras el coche exista).
create or replace function public.vtc_ingresos_antes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_matricula text;
begin
  if new.coche_id is not null then
    select matricula into v_matricula from public.coches where id = new.coche_id;
    if not found then
      raise exception 'El coche no existe (puede que otro socio lo haya borrado).';
    end if;
    new.matricula := v_matricula;
  elsif tg_op = 'UPDATE' then
    -- el coche se ha borrado: el apunte conserva la matrícula que tenía
    new.matricula := old.matricula;
  else
    new.matricula := public.vtc_normalizar_matricula(new.matricula);
    if new.matricula = '' then
      raise exception 'Indica el coche de los ingresos.';
    end if;
  end if;
  new.notas := nullif(btrim(coalesce(new.notas, '')), '');
  return new;
end;
$$;

drop trigger if exists vtc_ingresos_antes on public.ingresos;
create trigger vtc_ingresos_antes
  before insert or update on public.ingresos
  for each row execute function public.vtc_ingresos_antes();

-- Si se corrige la matrícula de un coche, sus apuntes de ingresos la siguen.
create or replace function public.vtc_coches_matricula_ingresos()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.matricula is distinct from old.matricula then
    update public.ingresos set matricula = new.matricula where coche_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_coches_matricula_ingresos on public.coches;
create trigger vtc_coches_matricula_ingresos
  after update of matricula on public.coches
  for each row execute function public.vtc_coches_matricula_ingresos();

create or replace function public.vtc_ingresos_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cambios jsonb;
begin
  if public.vtc_sin_historial() then
    return null;
  end if;

  if tg_op = 'DELETE' then
    perform public.vtc_historial('ingresos', old.id, 'borrar',
      'borró los ingresos del ' || old.matricula || ' de ' || public.vtc_mes(old.mes), to_jsonb(old));
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform public.vtc_historial('ingresos', new.id, 'crear',
      'apuntó ' || public.vtc_euros(new.importe) || ' de ingresos del ' || new.matricula
        || ' en ' || public.vtc_mes(new.mes), null);
    return null;
  end if;

  -- el coche borrado (coche_id a null) o una matrícula corregida no son cambios del apunte
  v_cambios := public.vtc_diff(to_jsonb(old), to_jsonb(new)) - 'coche_id' - 'matricula' - 'creado_en';
  if v_cambios = '{}'::jsonb then
    return null;
  end if;
  if v_cambios ? 'importe' then
    perform public.vtc_historial('ingresos', new.id, 'editar',
      'cambió a ' || public.vtc_euros(new.importe) || ' los ingresos del ' || new.matricula
        || ' de ' || public.vtc_mes(new.mes), v_cambios);
  else
    perform public.vtc_historial('ingresos', new.id, 'editar',
      'editó los ingresos del ' || new.matricula || ' de ' || public.vtc_mes(new.mes)
        || ' (' || public.vtc_etiquetas(v_cambios) || ')', v_cambios);
  end if;
  return null;
end;
$$;

drop trigger if exists vtc_ingresos_historial on public.ingresos;
create trigger vtc_ingresos_historial
  after insert or update or delete on public.ingresos
  for each row execute function public.vtc_ingresos_historial();

-- ---------------------------------------------------------------------
-- 5. PERFILES (uno por usuario de Supabase Auth)
-- ---------------------------------------------------------------------

create or replace function public.vtc_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfiles (id, nombre)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'nombre'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Usuario'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Los usuarios NUEVOS nacen sin autorizar (autorizado = false por defecto).
drop trigger if exists vtc_on_auth_user_created on auth.users;
create trigger vtc_on_auth_user_created
  after insert on auth.users
  for each row execute function public.vtc_nuevo_usuario();

-- Perfiles para los usuarios que ya existían antes de ejecutar este archivo
-- por primera vez: son los socios creados a mano, así que quedan autorizados.
-- (Al repetir el archivo no autoriza a nadie más: todos tienen ya perfil.)
insert into public.perfiles (id, nombre, autorizado)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'nombre'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Usuario'
  ),
  true
from auth.users u
on conflict (id) do nothing;

-- ¿El usuario actual es un socio autorizado? Lo usan todas las políticas.
-- SECURITY DEFINER para poder leer perfiles sin depender de sus políticas.
create or replace function public.vtc_es_socio()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.perfiles p where p.id = auth.uid() and p.autorizado
  );
$$;

-- ---------------------------------------------------------------------
-- 6. RPC: asignar / quitar licencia de forma atómica
-- ---------------------------------------------------------------------
-- asignar_licencia(coche, licencia): si la licencia estaba en otro coche se
-- le quita primero (ese coche deja de trabajar). Con licencia NULL, la quita.
-- Una licencia vendida no se puede asignar.

create or replace function public.asignar_licencia(p_coche uuid, p_licencia uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estado text;
  v_ref    text;
begin
  if not exists (select 1 from public.coches where id = p_coche) then
    raise exception 'El coche no existe (puede que otro socio lo haya borrado).';
  end if;

  if p_licencia is null then
    update public.coches set licencia_id = null
     where id = p_coche and licencia_id is not null;
    return;
  end if;

  -- FOR UPDATE: dos socios asignando la misma licencia a la vez pasan de uno en
  -- uno, y el segundo ya ve (y deshace) la asignación del primero.
  select estado, referencia into v_estado, v_ref from public.licencias where id = p_licencia for update;
  if not found then
    raise exception 'La licencia no existe (puede que otro socio la haya borrado).';
  end if;
  if v_estado = 'vendida' then
    raise exception 'La licencia % está vendida: no se puede asignar a un coche.', v_ref;
  end if;

  update public.coches set licencia_id = null
   where licencia_id = p_licencia and id <> p_coche;

  update public.coches set licencia_id = p_licencia
   where id = p_coche and licencia_id is distinct from p_licencia;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. SEGURIDAD: RLS, políticas y permisos
-- ---------------------------------------------------------------------

alter table public.empresas    enable row level security;
alter table public.conductores enable row level security;
alter table public.licencias   enable row level security;
alter table public.coches      enable row level security;
alter table public.perfiles    enable row level security;
alter table public.historial   enable row level security;
alter table public.ingresos    enable row level security;

-- Todas exigen ser socio autorizado (vtc_es_socio), no solo haber iniciado sesión.

-- empresas
drop policy if exists empresas_select on public.empresas;
drop policy if exists empresas_insert on public.empresas;
drop policy if exists empresas_update on public.empresas;
drop policy if exists empresas_delete on public.empresas;
create policy empresas_select on public.empresas for select to authenticated using ((select public.vtc_es_socio()));
create policy empresas_insert on public.empresas for insert to authenticated with check ((select public.vtc_es_socio()));
create policy empresas_update on public.empresas for update to authenticated
  using ((select public.vtc_es_socio())) with check ((select public.vtc_es_socio()));
create policy empresas_delete on public.empresas for delete to authenticated using ((select public.vtc_es_socio()));

-- conductores
drop policy if exists conductores_select on public.conductores;
drop policy if exists conductores_insert on public.conductores;
drop policy if exists conductores_update on public.conductores;
drop policy if exists conductores_delete on public.conductores;
create policy conductores_select on public.conductores for select to authenticated using ((select public.vtc_es_socio()));
create policy conductores_insert on public.conductores for insert to authenticated with check ((select public.vtc_es_socio()));
create policy conductores_update on public.conductores for update to authenticated
  using ((select public.vtc_es_socio())) with check ((select public.vtc_es_socio()));
create policy conductores_delete on public.conductores for delete to authenticated using ((select public.vtc_es_socio()));

-- licencias
drop policy if exists licencias_select on public.licencias;
drop policy if exists licencias_insert on public.licencias;
drop policy if exists licencias_update on public.licencias;
drop policy if exists licencias_delete on public.licencias;
create policy licencias_select on public.licencias for select to authenticated using ((select public.vtc_es_socio()));
create policy licencias_insert on public.licencias for insert to authenticated with check ((select public.vtc_es_socio()));
create policy licencias_update on public.licencias for update to authenticated
  using ((select public.vtc_es_socio())) with check ((select public.vtc_es_socio()));
create policy licencias_delete on public.licencias for delete to authenticated using ((select public.vtc_es_socio()));

-- coches
drop policy if exists coches_select on public.coches;
drop policy if exists coches_insert on public.coches;
drop policy if exists coches_update on public.coches;
drop policy if exists coches_delete on public.coches;
create policy coches_select on public.coches for select to authenticated using ((select public.vtc_es_socio()));
create policy coches_insert on public.coches for insert to authenticated with check ((select public.vtc_es_socio()));
create policy coches_update on public.coches for update to authenticated
  using ((select public.vtc_es_socio())) with check ((select public.vtc_es_socio()));
create policy coches_delete on public.coches for delete to authenticated using ((select public.vtc_es_socio()));

-- ingresos
drop policy if exists ingresos_select on public.ingresos;
drop policy if exists ingresos_insert on public.ingresos;
drop policy if exists ingresos_update on public.ingresos;
drop policy if exists ingresos_delete on public.ingresos;
create policy ingresos_select on public.ingresos for select to authenticated using ((select public.vtc_es_socio()));
create policy ingresos_insert on public.ingresos for insert to authenticated with check ((select public.vtc_es_socio()));
create policy ingresos_update on public.ingresos for update to authenticated
  using ((select public.vtc_es_socio())) with check ((select public.vtc_es_socio()));
create policy ingresos_delete on public.ingresos for delete to authenticated using ((select public.vtc_es_socio()));

-- perfiles: los socios se ven entre sí; quien no está autorizado solo ve el suyo
-- (para saber que no lo está). Cada uno solo cambia su nombre y su "último visto":
-- la columna "autorizado" no se puede tocar desde la aplicación (ver los GRANT).
drop policy if exists perfiles_select on public.perfiles;
drop policy if exists perfiles_update on public.perfiles;
create policy perfiles_select on public.perfiles for select to authenticated
  using ((select public.vtc_es_socio()) or id = (select auth.uid()));
create policy perfiles_update on public.perfiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- historial: solo lectura (lo escriben los triggers)
drop policy if exists historial_select on public.historial;
create policy historial_select on public.historial for select to authenticated using ((select public.vtc_es_socio()));

-- Permisos de tabla: nada para anon; lo justo para authenticated
revoke all on table public.empresas, public.conductores, public.licencias,
  public.coches, public.perfiles, public.historial, public.ingresos from anon;
revoke all on table public.empresas, public.conductores, public.licencias,
  public.coches, public.perfiles, public.historial, public.ingresos from public;
revoke all on table public.perfiles, public.historial from authenticated;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.empresas, public.conductores, public.licencias, public.coches, public.ingresos to authenticated;
grant select on table public.perfiles to authenticated;
grant update (nombre, ultimo_visto) on table public.perfiles to authenticated;
grant select on table public.historial to authenticated;

-- Permisos de funciones: las internas no se pueden llamar desde la API
revoke all on function public.vtc_historial(text, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtc_nuevo_usuario()         from public, anon, authenticated;
revoke all on function public.vtc_coches_historial()      from public, anon, authenticated;
revoke all on function public.vtc_licencias_historial()   from public, anon, authenticated;
revoke all on function public.vtc_empresas_historial()    from public, anon, authenticated;
revoke all on function public.vtc_conductores_historial() from public, anon, authenticated;
revoke all on function public.vtc_ingresos_historial()    from public, anon, authenticated;

revoke all on function public.asignar_licencia(uuid, uuid) from public, anon;
grant execute on function public.asignar_licencia(uuid, uuid) to authenticated;

revoke all on function public.vtc_es_socio() from public, anon;
grant execute on function public.vtc_es_socio() to authenticated;

-- Funciones auxiliares que usan los triggers con los permisos del usuario
revoke all on function public.vtc_normalizar_matricula(text) from public, anon;
revoke all on function public.vtc_sin_historial()            from public, anon;
revoke all on function public.vtc_diff(jsonb, jsonb)         from public, anon;
revoke all on function public.vtc_etiqueta_campo(text)       from public, anon;
revoke all on function public.vtc_etiquetas(jsonb)           from public, anon;
revoke all on function public.vtc_coches_reglas()            from public, anon;
revoke all on function public.vtc_licencias_antes()          from public, anon;
revoke all on function public.vtc_licencias_reglas()         from public, anon;
revoke all on function public.vtc_euros(numeric)             from public, anon;
revoke all on function public.vtc_mes(date)                  from public, anon;
revoke all on function public.vtc_ingresos_antes()           from public, anon;
revoke all on function public.vtc_coches_matricula_ingresos() from public, anon;
grant execute on function public.vtc_normalizar_matricula(text) to authenticated;
grant execute on function public.vtc_sin_historial()            to authenticated;
grant execute on function public.vtc_diff(jsonb, jsonb)         to authenticated;
grant execute on function public.vtc_etiqueta_campo(text)       to authenticated;
grant execute on function public.vtc_etiquetas(jsonb)           to authenticated;
grant execute on function public.vtc_coches_reglas()            to authenticated;
grant execute on function public.vtc_licencias_antes()          to authenticated;
grant execute on function public.vtc_licencias_reglas()         to authenticated;
grant execute on function public.vtc_euros(numeric)             to authenticated;
grant execute on function public.vtc_mes(date)                  to authenticated;
grant execute on function public.vtc_ingresos_antes()           to authenticated;
grant execute on function public.vtc_coches_matricula_ingresos() to authenticated;

-- Avisa a la API de Supabase de que el esquema ha cambiado
notify pgrst, 'reload schema';
