-- =====================================================================
-- VTC · Datos iniciales
-- ---------------------------------------------------------------------
-- Ejecutar UNA vez en Supabase > SQL Editor, DESPUÉS de schema.sql.
-- Si se ejecuta otra vez no duplica nada (ON CONFLICT DO NOTHING).
-- No escribe en el historial (ajuste vtc.sin_historial solo durante
-- esta transacción).
-- =====================================================================

begin;

select set_config('vtc.sin_historial', '1', true);

-- Empresas ------------------------------------------------------------
insert into public.empresas (nombre) values
  ('Empresa Norte, S.L.'),
  ('Empresa Sur'),
  ('Empresa Este')
on conflict (nombre) do nothing;

-- Coches (27) ---------------------------------------------------------
insert into public.coches (matricula, marca_modelo, empresa_id, propietario, notas, trabajando)
select v.matricula, v.marca_modelo, e.id, 'Renting Ejemplo, S.L.', v.notas, false
from (values
  -- Empresa Norte
  ('1001 BBB', null, 'Empresa Norte, S.L.', null),
  ('1002 BBB', null, 'Empresa Norte, S.L.', null),
  ('1003 BBB', null, 'Empresa Norte, S.L.', null),
  ('1004 BBB', null, 'Empresa Norte, S.L.', null),
  ('1005 BBB', null, 'Empresa Norte, S.L.', null),
  ('1006 BBB', null, 'Empresa Norte, S.L.', null),
  ('1007 BBB', null, 'Empresa Norte, S.L.', null),
  ('1008 BBB', null, 'Empresa Norte, S.L.', null),
  ('1009 BBB', null, 'Empresa Norte, S.L.', null),
  -- Empresa Sur
  ('1010 CCC', null, 'Empresa Sur', null),
  ('1011 CCC', null, 'Empresa Sur', null),
  ('1012 CCC', null, 'Empresa Sur', null),
  ('1013 CCC', null, 'Empresa Sur', null),
  ('1014 CCC', null, 'Empresa Sur', null),
  ('1015 CCC', null, 'Empresa Sur', null),
  ('1016 CCC', null, 'Empresa Sur', null),
  ('1017 CCC', null, 'Empresa Sur', null),
  ('1018 CCC', null, 'Empresa Sur', null),
  -- Empresa Este
  ('1019 DDD', null, 'Empresa Este', null),
  ('1020 DDD', null, 'Empresa Este', null),
  ('1021 DDD', null, 'Empresa Este', null),
  ('1022 DDD', null, 'Empresa Este', null),
  ('1023 DDD', 'Renault Megane', 'Empresa Este', null),
  ('1024 DDD', 'Tesla', 'Empresa Este', 'Blanco'),
  ('1025 DDD', null, 'Empresa Este', null),
  ('1026 DDD', null, 'Empresa Este', null),
  ('1027 DDD', null, 'Empresa Este', null)
) as v(matricula, marca_modelo, empresa, notas)
left join public.empresas e on e.nombre = v.empresa
on conflict (matricula) do nothing;

-- Licencias (134) -----------------------------------------------------
insert into public.licencias (referencia, ciudad, empresa_id, estado, fecha_solicitud)
select
  g.prefijo || '-' || lpad(n::text, 2, '0'),
  g.ciudad,
  e.id,
  g.estado,
  g.fecha_solicitud
from (values
  ('BIO', 'Bilbao',    27, 'concedida', date '2026-07-03', null),
  ('MAD', 'Madrid',    27, 'pedida',    date '2026-07-03', null),
  ('AND', 'Andalucía', 26, 'pedida',    date '2026-07-03', null),
  ('GAL', 'Galicia',   27, 'pedida',    date '2026-09-16', 'Empresa Norte, S.L.'),
  ('ALA', 'Álava',     27, 'pedida',    date '2026-09-16', null)
) as g(prefijo, ciudad, cantidad, estado, fecha_solicitud, empresa)
cross join lateral generate_series(1, g.cantidad) as n
left join public.empresas e on e.nombre = g.empresa
on conflict (referencia) do nothing;

commit;
