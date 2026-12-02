-- ============================================================================
-- AgroOpti Cañete · Esquema PostgreSQL para Supabase
-- ============================================================================
-- Instrucciones:
--   1. Crear un proyecto en https://supabase.com
--   2. Abrir SQL Editor → New query → pegar TODO este archivo → Run
--   3. Copiar Project URL y anon key a js/supabaseClient.js
--
-- El esquema incluye RLS permisivo SOLO PARA DEMOSTRACIÓN ACADÉMICA.
-- En producción, sustituir las políticas por autenticación por rol
-- (productor / asociación / transportista / administrador).
-- ============================================================================

-- Extensiones necesarias para gen_random_uuid()
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tablas maestras
-- ---------------------------------------------------------------------------

create table if not exists productores (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null,
  asociacion    text not null default 'ADADEC',
  distrito      text not null check (distrito in ('Imperial', 'Nuevo Imperial')),
  telefono      text,
  activo        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists parcelas (
  id            uuid primary key default gen_random_uuid(),
  productor_id  uuid not null references productores(id) on delete cascade,
  nombre        text not null,
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  hectareas     numeric(7,2) not null check (hectareas > 0),
  variedad      text not null check (variedad in ('Italia', 'Quebranta', 'Red Globe')),
  oferta_t      numeric(8,2) not null check (oferta_t >= 0),
  created_at    timestamptz not null default now()
);

create table if not exists vehiculos (
  id                uuid primary key default gen_random_uuid(),
  placa             text not null unique,
  tipo              text not null check (tipo in ('camioneta', 'camión ligero', 'furgón')),
  capacidad_t       numeric(7,2) not null check (capacidad_t > 0),
  costo_fijo_soles  numeric(9,2) not null check (costo_fijo_soles >= 0),
  costo_km_soles    numeric(7,2) not null check (costo_km_soles >= 0),
  disponible        boolean not null default true,
  created_at        timestamptz not null default now()
);

create table if not exists centros_acopio (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  lat             double precision not null check (lat between -90 and 90),
  lng             double precision not null check (lng between -180 and 180),
  capacidad_t     numeric(8,2) not null check (capacidad_t > 0),
  costo_ops_t     numeric(8,2) not null check (costo_ops_t >= 0),
  merma_pct       numeric(5,2) not null check (merma_pct >= 0 and merma_pct <= 100),
  created_at      timestamptz not null default now()
);

create table if not exists compradores (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  lat             double precision not null,
  lng             double precision not null,
  demanda_t       numeric(8,2) not null check (demanda_t > 0),
  ventana_horaria text not null default '08:00 - 18:00',
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Tablas de resultados del modelo
-- ---------------------------------------------------------------------------

create table if not exists escenarios_optimizacion (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  jornada     date not null default current_date,
  campana     text not null default 'Campaña 2026 · Uva Italia',
  parametros  jsonb not null default '{}'::jsonb,
  metricas    jsonb not null default '{}'::jsonb,
  origen      text not null default 'local' check (origen in ('local', 'fastapi')),
  created_at  timestamptz not null default now()
);

create table if not exists resultados_rutas (
  id              uuid primary key default gen_random_uuid(),
  escenario_id    uuid not null references escenarios_optimizacion(id) on delete cascade,
  vehiculo_id     uuid references vehiculos(id) on delete set null,
  tipo_ruta       text not null check (tipo_ruta in ('Recolección', 'Distribución')),
  centro_id       uuid references centros_acopio(id) on delete set null,
  secuencia       jsonb not null default '[]'::jsonb,
  distancia_km    numeric(9,2) not null default 0,
  carga_t         numeric(8,2) not null default 0,
  costo_soles     numeric(10,2) not null default 0,
  created_at      timestamptz not null default now()
);

create index if not exists idx_parcelas_productor on parcelas(productor_id);
create index if not exists idx_rutas_escenario on resultados_rutas(escenario_id);

-- ---------------------------------------------------------------------------
-- 3. Seguridad a nivel de fila (RLS) — modo demo
-- ---------------------------------------------------------------------------

alter table productores             enable row level security;
alter table parcelas                enable row level security;
alter table vehiculos               enable row level security;
alter table centros_acopio          enable row level security;
alter table compradores             enable row level security;
alter table escenarios_optimizacion enable row level security;
alter table resultados_rutas        enable row level security;

drop policy if exists "demo_all_productores" on productores;
drop policy if exists "demo_all_parcelas" on parcelas;
drop policy if exists "demo_all_vehiculos" on vehiculos;
drop policy if exists "demo_all_centros" on centros_acopio;
drop policy if exists "demo_all_compradores" on compradores;
drop policy if exists "demo_all_escenarios" on escenarios_optimizacion;
drop policy if exists "demo_all_rutas" on resultados_rutas;

create policy "demo_all_productores" on productores for all using (true) with check (true);
create policy "demo_all_parcelas" on parcelas for all using (true) with check (true);
create policy "demo_all_vehiculos" on vehiculos for all using (true) with check (true);
create policy "demo_all_centros" on centros_acopio for all using (true) with check (true);
create policy "demo_all_compradores" on compradores for all using (true) with check (true);
create policy "demo_all_escenarios" on escenarios_optimizacion for all using (true) with check (true);
create policy "demo_all_rutas" on resultados_rutas for all using (true) with check (true);

-- Supabase ya otorga permisos por defecto; se explicita para entornos nuevos.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Datos semilla · Imperial y Nuevo Imperial (Cañete, Lima, Perú)
--    IDs fijos para que el front + el modo demo local coincidan exactamente.
-- ---------------------------------------------------------------------------

insert into productores (id, nombre, asociacion, distrito, telefono, activo) values
('00000000-0000-4000-8000-000000000001', 'Juan Chávez Flores',        'ADADEC', 'Imperial',       '987 112 340', true),
('00000000-0000-4000-8000-000000000002', 'Rosa Mendoza Quispe',       'ADADEC', 'Imperial',       '987 445 118', true),
('00000000-0000-4000-8000-000000000003', 'Miguel Rojas Palomino',     'ADADEC', 'Nuevo Imperial', '934 220 871', true),
('00000000-0000-4000-8000-000000000004', 'Elena Quispe Huamán',       'ADADEC', 'Nuevo Imperial', '998 771 204', true),
('00000000-0000-4000-8000-000000000005', 'Carlos Huerta León',        'ADADEC', 'Imperial',       '922 508 663', true),
('00000000-0000-4000-8000-000000000006', 'Luz Mendoza Ríos',          'ADADEC', 'Imperial',       '956 118 902', true),
('00000000-0000-4000-8000-000000000007', 'Pedro Salazar Chávez',      'ADADEC', 'Nuevo Imperial', '944 630 771', true),
('00000000-0000-4000-8000-000000000008', 'Ana Huamán Tello',          'ADADEC', 'Nuevo Imperial', '913 882 445', true),
('00000000-0000-4000-8000-000000000009', 'Julio Cárdenas Vargas',     'ADADEC', 'Imperial',       '987 339 016', true),
('00000000-0000-4000-8000-000000000010', 'María Tello Carrasco',      'ADADEC', 'Imperial',       '976 221 558', true),
('00000000-0000-4000-8000-000000000011', 'Víctor Paredes Núñez',      'ADADEC', 'Nuevo Imperial', '921 664 309', true),
('00000000-0000-4000-8000-000000000012', 'Silvia Carrasco Díaz',      'ADADEC', 'Nuevo Imperial', '998 004 127', true),
('00000000-0000-4000-8000-000000000013', 'Óscar Benavides Ríos',      'ADADEC', 'Imperial',       '934 550 882', true),
('00000000-0000-4000-8000-000000000014', 'Fanny Llatas Huerta',       'ADADEC', 'Imperial',       '945 771 330', true),
('00000000-0000-4000-8000-000000000015', 'René Castillo Salazar',     'ADADEC', 'Nuevo Imperial', '912 338 774', true),
('00000000-0000-4000-8000-000000000016', 'Isabel Chávez Mendoza',     'ADADEC', 'Nuevo Imperial', '989 220 651', true),
('00000000-0000-4000-8000-000000000017', 'Hugo Verástegui León',      'ADADEC', 'Imperial',       '977 440 219', true),
('00000000-0000-4000-8000-000000000018', 'Delia Ríos Palomino',       'ADADEC', 'Imperial',       '963 118 447', true),
('00000000-0000-4000-8000-000000000019', 'Walter León Quispe',        'ADADEC', 'Nuevo Imperial', '926 775 108', true),
('00000000-0000-4000-8000-000000000020', 'Asociación ADADEC · Lote Comunal', 'ADADEC', 'Nuevo Imperial', '985 000 120', true)
on conflict (id) do nothing;

insert into parcelas (id, productor_id, nombre, lat, lng, hectareas, variedad, oferta_t) values
('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Fundo El Roble · P1',      -13.0528, -76.3612, 4.5,  'Italia',    3.2),
('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Fundo La Esperanza · P2',  -13.0551, -76.3568, 3.8,  'Italia',    2.8),
('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', 'Fundo San Fernando · P3',  -13.0742, -76.3308, 6.2,  'Italia',    4.1),
('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', 'Parcela Nueva Esperanza',  -13.0811, -76.3235, 3.2,  'Quebranta', 2.4),
('10000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000005', 'Fundo Los Olivos · P5',    -13.0492, -76.3489, 7.0,  'Red Globe', 5.0),
('10000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000006', 'Fundo La Florida · P6',    -13.0579, -76.3431, 5.1,  'Italia',    3.6),
('10000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000007', 'Fundo El Carmen · P7',     -13.0787, -76.3189, 3.0,  'Italia',    2.2),
('10000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000008', 'Parcela Las Palmeras',     -13.0845, -76.3291, 6.4,  'Quebranta', 4.4),
('10000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000009', 'Fundo Santa Rosa · P9',    -13.0617, -76.3674, 4.2,  'Italia',    3.1),
('10000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000010', 'Fundo Buenos Aires · P10', -13.0648, -76.3533, 3.7,  'Red Globe', 2.7),
('10000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000011', 'Fundo La Unión · P11',     -13.0714, -76.3376, 7.3,  'Italia',    5.2),
('10000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000012', 'Parcela Los Ángeles',      -13.0862, -76.3157, 5.4,  'Italia',    3.8),
('10000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000013', 'Fundo El Progreso · P13',   -13.0477, -76.3578, 4.0,  'Quebranta', 2.9),
('10000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000014', 'Fundo Las Brisas · P14',    -13.0519, -76.3394, 6.6,  'Italia',    4.6),
('10000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000015', 'Fundo Villa Hermosa',      -13.0799, -76.3342, 4.8,  'Red Globe', 3.3),
('10000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000016', 'Parcela El Rosario',       -13.0833, -76.3264, 3.5,  'Italia',    2.5),
('10000000-0000-4000-8000-000000000017', '00000000-0000-4000-8000-000000000017', 'Fundo San Isidro · P17',    -13.0598, -76.3721, 5.7,  'Italia',    4.0),
('10000000-0000-4000-8000-000000000018', '00000000-0000-4000-8000-000000000018', 'Fundo La Merced · P18',     -13.0669, -76.3608, 5.2,  'Quebranta', 3.7),
('10000000-0000-4000-8000-000000000019', '00000000-0000-4000-8000-000000000019', 'Parcela Nuevo Horizonte',   -13.0755, -76.3108, 2.9,  'Italia',    2.1),
('10000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000020', 'ADADEC · Lote Comunal',     -13.0891, -76.3202, 8.1,  'Italia',    6.0)
on conflict (id) do nothing;

insert into vehiculos (id, placa, tipo, capacidad_t, costo_fijo_soles, costo_km_soles, disponible) values
('20000000-0000-4000-8000-000000000001', 'B7H-482', 'camioneta',      '1.50', '85.00',  '1.80', true),
('20000000-0000-4000-8000-000000000002', 'C9K-157', 'camión ligero',  '4.50', '180.00', '2.90', true),
('20000000-0000-4000-8000-000000000003', 'D4T-903', 'furgón',         '2.50', '120.00', '2.20', true),
('20000000-0000-4000-8000-000000000004', 'E2M-744', 'camión ligero',  '3.00', '150.00', '2.50', true),
('20000000-0000-4000-8000-000000000005', 'F8P-286', 'camión ligero',  '6.00', '240.00', '3.40', true),
('20000000-0000-4000-8000-000000000006', 'G1R-639', 'furgón',         '2.00', '110.00', '2.00', true)
on conflict (id) do nothing;

insert into centros_acopio (id, nombre, lat, lng, capacidad_t, costo_ops_t, merma_pct) values
('30000000-0000-4000-8000-000000000001', 'Centro de Acopio ADADEC · Imperial',   -13.0585, -76.3510, 30.00, '18.00', 4.5),
('30000000-0000-4000-8000-000000000002', 'Centro de Acopio Nuevo Imperial',      -13.0780, -76.3270, 25.00, '16.50', 5.0),
('30000000-0000-4000-8000-000000000003', 'Plataforma Frutícola San Fernando',    -13.0650, -76.3390, 25.00, '20.00', 3.5)
on conflict (id) do nothing;

insert into compradores (id, nombre, lat, lng, demanda_t, ventana_horaria) values
('40000000-0000-4000-8000-000000000001', 'Bodega Pisquera Tabernero · Imperial', -13.0562, -76.3554, 18.00, '08:00 - 12:00'),
('40000000-0000-4000-8000-000000000002', 'Mercado Mayorista de Cañete',          -13.0631, -76.3652, 14.00, '06:00 - 10:00'),
('40000000-0000-4000-8000-000000000003', 'Viña Pisquera El Catador · N. Imperial', -13.0802, -76.3228, 16.00, '13:00 - 18:00'),
('40000000-0000-4000-8000-000000000004', 'Planta Exportadora AgroInca · San Vicente', -13.0548, -76.3840, 12.00, '09:00 - 17:00')
on conflict (id) do nothing;

-- Escenario semilla de referencia (métricas coherentes con la jornada demo)
insert into escenarios_optimizacion (id, nombre, jornada, campana, parametros, metricas, origen) values
('50000000-0000-4000-8000-000000000001', 'Jornada demo · Cosecha uva Italia', current_date,
 'Campaña 2026 · Uva Italia',
 '{"merma_max_pct":6,"prioridad":"costo","flota_heterogenea":true,"balance_masa":true}'::jsonb,
 '{"costo_total":4892.40,"costo_por_t":69.10,"distancia_km":186.4,"merma_t":3.36,"aprovechamiento":82.4}'::jsonb,
 'local')
on conflict (id) do nothing;

insert into resultados_rutas (id, escenario_id, vehiculo_id, tipo_ruta, centro_id, secuencia, distancia_km, carga_t, costo_soles) values
('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000005', 'Recolección', '30000000-0000-4000-8000-000000000001',
 '[{"nombre":"Centro de Acopio ADADEC","tipo":"acopio","orden":0},{"nombre":"Fundo Los Olivos","tipo":"parcela","orden":1},{"nombre":"Fundo La Florida","tipo":"parcela","orden":2},{"nombre":"Centro de Acopio ADADEC","tipo":"acopio","orden":3}]'::jsonb, 24.8, 8.60, 324.32),
('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Distribución', '30000000-0000-4000-8000-000000000001',
 '[{"nombre":"Centro de Acopio ADADEC","tipo":"acopio","orden":0},{"nombre":"Bodega Pisquera Tabernero","tipo":"comprador","orden":1},{"nombre":"Mercado Mayorista de Cañete","tipo":"comprador","orden":2},{"nombre":"Centro de Acopio ADADEC","tipo":"acopio","orden":3}]'::jsonb, 18.2, 9.20, 232.78)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 5. Vista útil para el dashboard (opcional)
-- ---------------------------------------------------------------------------

create or replace view v_resumen_campana as
select
  (select count(*) from productores where activo)            as productores_activos,
  (select count(*) from parcelas)                            as parcelas,
  (select coalesce(sum(oferta_t), 0) from parcelas)          as oferta_total_t,
  (select count(*) from vehiculos where disponible)          as flota_disponible,
  (select coalesce(sum(capacidad_t), 0) from vehiculos where disponible) as capacidad_flota_t,
  (select count(*) from centros_acopio)                      as centros_acopio,
  (select coalesce(sum(demanda_t), 0) from compradores)      as demanda_total_t;

-- Fin del script
