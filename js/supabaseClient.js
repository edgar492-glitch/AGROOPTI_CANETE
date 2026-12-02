/**
 * AgroOpti Cañete — Cliente Supabase + capa de persistencia con fallback local
 * --------------------------------------------------------------------------
 * Si las credenciales no están configuradas (o Supabase no responde), el módulo
 * trabaja con un almacén local en localStorage que contiene EXACTAMENTE los
 * mismos datos semilla de supabase/schema.sql. Así la demo es 100% funcional
 * desde el primer segundo, sin servidor ni base de datos.
 */

// ── Configuración ────────────────────────────────────────────────────────────
// Proyecto Supabase activo de AgroOpti Cañete.
// IMPORTANTE: el frontend solo usa la clave *publishable*. La clave secreta
// (sb_secret_...) NUNCA debe incluirse aquí: expuesta en el navegador permitiría
// a cualquiera saltarse RLS. Resérvela para funciones/server side.
export const SUPABASE_URL = 'https://hllkbqfiyxckhsczcckk.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_iC0Mg_ASkQAkX5CT7_6KFQ_1wN1GuW5';

// Alias retrocompatible: el cliente JS acepta la clave publishable igual que la anon.
export const SUPABASE_ANON_KEY = SUPABASE_PUBLISHABLE_KEY;

// ── Control de acceso ────────────────────────────────────────────────────────
// Solo estas cuentas pueden entrar al panel. Agrega aquí los correos de otros
// administradores (deben existir en Supabase Auth).
export const ADMIN_EMAILS = ['admin@agroopti.pe'];

// Credenciales de respaldo para trabajar sin conexión (modo demo local).
export const DEMO_ADMIN = { email: 'admin', password: 'agroopti' };

// Endpoint JWKS del proyecto (para verificación de JWT en backend).
export const SUPABASE_JWKS_URL = 'https://hllkbqfiyxckhsczcckk.supabase.co/auth/v1/.well-known/jwks.json';

// URL del microservicio Python/FastAPI (dejar vacío para usar el simulador local)
export const FASTAPI_URL = '';    // ej. http://127.0.0.1:8000

const STORAGE_KEY = 'agroopti_canete_state_v1';
const TABLES = ['productores', 'parcelas', 'vehiculos', 'centros_acopio', 'compradores'];

// ── Datos semilla (idénticos a schema.sql) ───────────────────────────────────
const P = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const L = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const V = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = (n) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const B = (n) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const SEED_PRODUCTORES = [
  ['Juan Chávez Flores', 'Imperial', '987 112 340'],
  ['Rosa Mendoza Quispe', 'Imperial', '987 445 118'],
  ['Miguel Rojas Palomino', 'Nuevo Imperial', '934 220 871'],
  ['Elena Quispe Huamán', 'Nuevo Imperial', '998 771 204'],
  ['Carlos Huerta León', 'Imperial', '922 508 663'],
  ['Luz Mendoza Ríos', 'Imperial', '956 118 902'],
  ['Pedro Salazar Chávez', 'Nuevo Imperial', '944 630 771'],
  ['Ana Huamán Tello', 'Nuevo Imperial', '913 882 445'],
  ['Julio Cárdenas Vargas', 'Imperial', '987 339 016'],
  ['María Tello Carrasco', 'Imperial', '976 221 558'],
  ['Víctor Paredes Núñez', 'Nuevo Imperial', '921 664 309'],
  ['Silvia Carrasco Díaz', 'Nuevo Imperial', '998 004 127'],
  ['Óscar Benavides Ríos', 'Imperial', '934 550 882'],
  ['Fanny Llatas Huerta', 'Imperial', '945 771 330'],
  ['René Castillo Salazar', 'Nuevo Imperial', '912 338 774'],
  ['Isabel Chávez Mendoza', 'Nuevo Imperial', '989 220 651'],
  ['Hugo Verástegui León', 'Imperial', '977 440 219'],
  ['Delia Ríos Palomino', 'Imperial', '963 118 447'],
  ['Walter León Quispe', 'Nuevo Imperial', '926 775 108'],
  ['Asociación ADADEC · Lote Comunal', 'Nuevo Imperial', '985 000 120'],
].map(([nombre, distrito, telefono], i) => ({
  id: P(i + 1), nombre, asociacion: 'ADADEC', distrito, telefono, activo: true,
}));

const SEED_PARCELAS = [
  ['Fundo El Roble · P1', -13.0528, -76.3612, 4.5, 'Italia', 3.2],
  ['Fundo La Esperanza · P2', -13.0551, -76.3568, 3.8, 'Italia', 2.8],
  ['Fundo San Fernando · P3', -13.0742, -76.3308, 6.2, 'Italia', 4.1],
  ['Parcela Nueva Esperanza', -13.0811, -76.3235, 3.2, 'Quebranta', 2.4],
  ['Fundo Los Olivos · P5', -13.0492, -76.3489, 7.0, 'Red Globe', 5.0],
  ['Fundo La Florida · P6', -13.0579, -76.3431, 5.1, 'Italia', 3.6],
  ['Fundo El Carmen · P7', -13.0787, -76.3189, 3.0, 'Italia', 2.2],
  ['Parcela Las Palmeras', -13.0845, -76.3291, 6.4, 'Quebranta', 4.4],
  ['Fundo Santa Rosa · P9', -13.0617, -76.3674, 4.2, 'Italia', 3.1],
  ['Fundo Buenos Aires · P10', -13.0648, -76.3533, 3.7, 'Red Globe', 2.7],
  ['Fundo La Unión · P11', -13.0714, -76.3376, 7.3, 'Italia', 5.2],
  ['Parcela Los Ángeles', -13.0862, -76.3157, 5.4, 'Italia', 3.8],
  ['Fundo El Progreso · P13', -13.0477, -76.3578, 4.0, 'Quebranta', 2.9],
  ['Fundo Las Brisas · P14', -13.0519, -76.3394, 6.6, 'Italia', 4.6],
  ['Fundo Villa Hermosa', -13.0799, -76.3342, 4.8, 'Red Globe', 3.3],
  ['Parcela El Rosario', -13.0833, -76.3264, 3.5, 'Italia', 2.5],
  ['Fundo San Isidro · P17', -13.0598, -76.3721, 5.7, 'Italia', 4.0],
  ['Fundo La Merced · P18', -13.0669, -76.3608, 5.2, 'Quebranta', 3.7],
  ['Parcela Nuevo Horizonte', -13.0755, -76.3108, 2.9, 'Italia', 2.1],
  ['ADADEC · Lote Comunal', -13.0891, -76.3202, 8.1, 'Italia', 6.0],
].map(([nombre, lat, lng, hectareas, variedad, oferta_t], i) => ({
  id: L(i + 1), productor_id: P(i + 1), nombre, lat, lng, hectareas, variedad, oferta_t,
}));

const SEED_VEHICULOS = [
  ['B7H-482', 'camioneta', 1.5, 85, 1.8],
  ['C9K-157', 'camión ligero', 4.5, 180, 2.9],
  ['D4T-903', 'furgón', 2.5, 120, 2.2],
  ['E2M-744', 'camión ligero', 3.0, 150, 2.5],
  ['F8P-286', 'camión ligero', 6.0, 240, 3.4],
  ['G1R-639', 'furgón', 2.0, 110, 2.0],
].map(([placa, tipo, capacidad_t, costo_fijo_soles, costo_km_soles], i) => ({
  id: V(i + 1), placa, tipo, capacidad_t, costo_fijo_soles, costo_km_soles, disponible: true,
}));

const SEED_CENTROS = [
  ['Centro de Acopio ADADEC · Imperial', -13.0585, -76.3510, 30, 18, 4.5],
  ['Centro de Acopio Nuevo Imperial', -13.0780, -76.3270, 25, 16.5, 5.0],
  ['Plataforma Frutícola San Fernando', -13.0650, -76.3390, 25, 20, 3.5],
].map(([nombre, lat, lng, capacidad_t, costo_ops_t, merma_pct], i) => ({
  id: C(i + 1), nombre, lat, lng, capacidad_t, costo_ops_t, merma_pct,
}));

const SEED_COMPRADORES = [
  ['Bodega Pisquera Tabernero · Imperial', -13.0562, -76.3554, 18, '08:00 - 12:00'],
  ['Mercado Mayorista de Cañete', -13.0631, -76.3652, 14, '06:00 - 10:00'],
  ['Viña Pisquera El Catador · N. Imperial', -13.0802, -76.3228, 16, '13:00 - 18:00'],
  ['Planta Exportadora AgroInca · San Vicente', -13.0548, -76.3840, 12, '09:00 - 17:00'],
].map(([nombre, lat, lng, demanda_t, ventana_horaria], i) => ({
  id: B(i + 1), nombre, lat, lng, demanda_t, ventana_horaria,
}));

function seedState() {
  return {
    productores: structuredClone(SEED_PRODUCTORES),
    parcelas: structuredClone(SEED_PARCELAS),
    vehiculos: structuredClone(SEED_VEHICULOS),
    centros_acopio: structuredClone(SEED_CENTROS),
    compradores: structuredClone(SEED_COMPRADORES),
  };
}

// ── Almacén local persistente (modo demo) ────────────────────────────────────
function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw);
    const state = seedState();
    for (const table of TABLES) {
      if (Array.isArray(parsed[table])) state[table] = parsed[table];
    }
    return state;
  } catch (error) {
    console.warn('[AgroOpti] No se pudo leer caché local, usando semilla.', error);
    return seedState();
  }
}

function saveLocal(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* modo incógnito */ }
}

let localState = loadLocal();
let supabase = null;
let connection = { mode: 'demo', detail: 'Datos semilla locales · Cañete' };

const SUPABASE_KEY = SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_KEY;

if (SUPABASE_URL && SUPABASE_KEY && window.supabase?.createClient) {
  try {
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    connection = { mode: 'supabase', detail: 'PostgreSQL conectado' };
  } catch (error) {
    console.error('[AgroOpti] Error al crear cliente Supabase:', error);
  }
}

/** Verifica la conexión real y actualiza el estado (llamado al arrancar la app). */
export async function checkConnection() {
  if (!supabase) return connection;
  try {
    const { error } = await supabase.from('productores').select('id').limit(1);
    if (error) throw error;
    connection = { mode: 'supabase', detail: 'Supabase · PostgreSQL operativo' };
  } catch (error) {
    console.warn('[AgroOpti] Supabase no respondió, usando modo local.', error);
    supabase = null;
    connection = { mode: 'demo', detail: 'Supabase sin respuesta · modo local' };
  }
  return connection;
}

export const getConnection = () => connection;
export const isDemo = () => connection.mode === 'demo';

/** Obtiene todas las entidades. En Supabase hace 5 consultas en paralelo. */
export async function fetchAll() {
  if (supabase) {
    try {
      const results = await Promise.all(
        TABLES.map((table) => supabase.from(table).select('*').order('created_at', { ascending: true })),
      );
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      const remote = {};
      TABLES.forEach((table, i) => { remote[table] = results[i].data ?? []; });
      localState = remote;
      saveLocal(localState);
      return structuredClone(remote);
    } catch (error) {
      console.warn('[AgroOpti] Fallback a datos locales en fetchAll:', error);
      supabase = null;
      connection = { mode: 'demo', detail: 'Supabase sin respuesta · modo local' };
    }
  }
  return structuredClone(localState);
}

/** Inserta o actualiza un registro. Devuelve la fila normalizada. */
export async function upsertRow(table, row) {
  if (!TABLES.includes(table)) throw new Error(`Tabla no permitida: ${table}`);
  const payload = { ...row };
  if (!payload.id) payload.id = crypto.randomUUID();

  if (supabase) {
    const { data, error } = await supabase.from(table).upsert(payload).select().single();
    if (!error && data) {
      const idx = localState[table].findIndex((r) => r.id === data.id);
      if (idx >= 0) localState[table][idx] = data; else localState[table].push(data);
      saveLocal(localState);
      return data;
    }
    console.warn('[AgroOpti] upsert remoto falló, aplicando cambio local:', error);
  }

  const idx = localState[table].findIndex((r) => r.id === payload.id);
  if (idx >= 0) localState[table][idx] = payload; else localState[table].push(payload);
  saveLocal(localState);
  return payload;
}

/** Elimina un registro por id. */
export async function deleteRow(table, id) {
  if (!TABLES.includes(table)) throw new Error(`Tabla no permitida: ${table}`);
  if (supabase) {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) console.warn('[AgroOpti] delete remoto falló:', error);
  }
  localState[table] = localState[table].filter((r) => r.id !== id);
  saveLocal(localState);
}

/** Restaura los datos semilla originales (útil para la exposición). */
export async function resetDemoData() {
  localState = seedState();
  saveLocal(localState);
  if (supabase) {
    for (const table of TABLES) {
      const { error } = await supabase.from(table).delete().neq('id', '00000000-0000-0000-0000-000000000000');
      if (error) console.warn(`[AgroOpti] No se pudo limpiar ${table}:`, error);
    }
    for (const table of TABLES) {
      const { error } = await supabase.from(table).insert(localState[table]);
      if (error) console.warn(`[AgroOpti] No se pudo reinsertar ${table}:`, error);
    }
  }
  return structuredClone(localState);
}

/** Persiste un escenario y sus rutas en Supabase (o solo en caché local). */
export async function saveScenario(scenario) {
  const escenarioRow = {
    id: crypto.randomUUID(),
    nombre: scenario.nombre,
    jornada: scenario.jornada,
    campana: scenario.campana,
    parametros: scenario.parametros,
    metricas: scenario.metricas,
    origen: scenario.origen,
  };

  if (supabase) {
    try {
      const { error: e1 } = await supabase.from('escenarios_optimizacion').insert(escenarioRow);
      if (e1) throw e1;
      if (scenario.rutas?.length) {
        const routeRows = scenario.rutas.map((r) => ({
          escenario_id: escenarioRow.id,
          vehiculo_id: r.vehiculo_id ?? null,
          tipo_ruta: r.tipo,
          centro_id: r.centro_id ?? null,
          secuencia: r.secuencia,
          distancia_km: r.distancia_km,
          carga_t: r.carga_t,
          costo_soles: r.costo_soles,
        }));
        const { error: e2 } = await supabase.from('resultados_rutas').insert(routeRows);
        if (e2) throw e2;
      }
    } catch (error) {
      console.warn('[AgroOpti] No se pudo guardar el escenario en Supabase:', error);
    }
  }

  try {
    const key = 'agroopti_escenarios_v1';
    const list = JSON.parse(localStorage.getItem(key) ?? '[]');
    list.unshift({ ...escenarioRow, rutas: scenario.rutas ?? [] });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 20)));
  } catch (_) { /* sin almacenamiento */ }

  return escenarioRow;
}

// ── Autenticación de administradores ─────────────────────────────────────────
const normalizaEmail = (email) => String(email ?? '').trim().toLowerCase();

/** Indica si un correo pertenece a la lista de administradores autorizados. */
export const isAdminEmail = (email) => ADMIN_EMAILS.map(normalizaEmail).includes(normalizaEmail(email));

/** true si hay un cliente Supabase real (auth remota disponible). */
export const isRemoteAuth = () => !!supabase;

/** Devuelve la sesión activa de Supabase, si existe. */
export async function getSession() {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session ?? null;
  } catch (error) {
    console.warn('[AgroOpti] No se pudo recuperar la sesión:', error);
    return null;
  }
}

/** Valida una sesión contra la lista de administradores. */
export function sessionIsAdmin(session) {
  const email = session?.user?.email;
  return !!email && isAdminEmail(email);
}

/**
 * Inicia sesión de administrador.
 * - Con Supabase: email + contraseña reales (Supabase Auth).
 * - Sin Supabase (modo demo local): admin / agroopti.
 */
export async function signInAdmin(email, password) {
  const correo = String(email ?? '').trim();
  const clave = String(password ?? '');

  if (!supabase) {
    if (normalizaEmail(correo) === DEMO_ADMIN.email && clave === DEMO_ADMIN.password) {
      return { ok: true, mode: 'demo', user: { email: 'demo@agroopti.pe', user_metadata: { nombre: 'Administrador demo' } } };
    }
    return { ok: false, error: 'Credenciales de demostración inválidas. Usa admin / agroopti.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { ok: false, error: error.message };
  if (!isAdminEmail(data.user?.email)) {
    await supabase.auth.signOut();
    return { ok: false, error: 'Esta cuenta no tiene permisos de administrador.' };
  }
  return { ok: true, mode: 'supabase', user: data.user };
}

/** Cierra la sesión actual. */
export async function signOutAdmin() {
  if (!supabase) return;
  try { await supabase.auth.signOut(); } catch (error) { console.warn('[AgroOpti] signOut:', error); }
}

export { TABLES };
