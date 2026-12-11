-- =====================================================================
-- VTC · Autorizar socios
-- ---------------------------------------------------------------------
-- Solo los usuarios AUTORIZADOS pueden ver y cambiar datos en la app.
-- Los que ya existían cuando se ejecutó schema.sql por primera vez están
-- autorizados. Usa este archivo cuando añadas un socio más adelante:
--
--   1. Crea el usuario en Supabase > Authentication > Users > "Add user".
--   2. Pega este archivo en Supabase > SQL Editor, cambia los correos de
--      ejemplo por los de los socios nuevos y pulsa "Run".
--      (Cámbialos solo en el SQL Editor: no guardes correos reales en el
--      repositorio, que es público.)
--   3. Abajo verás la lista de todos los usuarios y si están autorizados.
--
-- Para QUITAR el acceso a alguien: borra su usuario en Authentication >
-- Users, o ejecuta
--   update public.perfiles set autorizado = false
--    where id in (select id from auth.users where lower(email) = 'correo@ejemplo.com');
-- =====================================================================

update public.perfiles p
   set autorizado = true
  from auth.users u
 where u.id = p.id
   and lower(u.email) in (
     'socio1@example.com',
     'socio2@example.com'
   );

-- Comprobación: todos los usuarios y si están autorizados
select u.email, p.nombre, p.autorizado
  from auth.users u
  left join public.perfiles p on p.id = u.id
 order by p.autorizado desc, u.email;
