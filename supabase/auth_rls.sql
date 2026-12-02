-- ============================================================================
-- AgroOpti Cañete · RLS estricto para administradores
-- ============================================================================
-- Ejecutar DESPUÉS de supabase/schema.sql en el SQL Editor de Supabase.
--
-- Este script reemplaza las políticas permisivas (demo) por políticas que solo
-- permiten leer/escribir al correo administrador autenticado.
--
-- IMPORTANTE:
--   1. La cuenta debe existir en Supabase Auth.
--   2. Mantén el mismo correo en ADMIN_EMAILS (js/supabaseClient.js).
--   3. Si usas otro administrador, cambia 'admin@agroopti.pe' aquí y en el JS.
--   4. Las peticiones sin sesión (rol anon) quedan totalmente bloqueadas.
-- ============================================================================

-- 1) Eliminar políticas permisivas de la demo
drop policy if exists "demo_all_productores"            on public.productores;
drop policy if exists "demo_all_parcelas"               on public.parcelas;
drop policy if exists "demo_all_vehiculos"              on public.vehiculos;
drop policy if exists "demo_all_centros"                on public.centros_acopio;
drop policy if exists "demo_all_compradores"            on public.compradores;
drop policy if exists "demo_all_escenarios"             on public.escenarios_optimizacion;
drop policy if exists "demo_all_rutas"                  on public.resultados_rutas;

-- 2) Crear políticas solo para el administrador autenticado
create policy "admin_productores" on public.productores
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_parcelas" on public.parcelas
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_vehiculos" on public.vehiculos
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_centros" on public.centros_acopio
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_compradores" on public.compradores
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_escenarios" on public.escenarios_optimizacion
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

create policy "admin_rutas" on public.resultados_rutas
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'admin@agroopti.pe')
  with check ((auth.jwt() ->> 'email') = 'admin@agroopti.pe');

-- 3) La vista debe respetar RLS del usuario que consulta
alter view public.v_resumen_campana set (security_invoker = true);

-- Fin del script
