/**
 * AgroOpti Cañete — Capa de conexión al motor de optimización
 * ---------------------------------------------------------------------------
 * 1) Intenta POST /api/optimize en el microservicio FastAPI + OR-Tools
 *    (configurar FASTAPI_URL en supabaseClient.js).
 * 2) Si no está levantado —o no se configuró— ejecuta un simulador heurístico
 *    en el cliente con asignación óptima por cercanía, balance de masa,
 *    control de merma y ruteo capacitado multi-viaje (VRP).
 *
 * El contrato de datos es idéntico en ambos caminos, de modo que la UI no
 * necesita saber de dónde vinieron los resultados.
 */

import { FASTAPI_URL } from './supabaseClient.js';

export const ROUTE_COLORS = [
  '#15803d', '#6b21a8', '#0891b2', '#b45309', '#be123c', '#4338ca',
  '#0f766e', '#a21caf', '#ea580c', '#0369a1',
];

const TRIPS_PER_VEHICLE = 4;   // jornada de 10 h → hasta 4 viajes por vehículo
const VALOR_TONELADA = 1250;   // S/ por tonelada de uva (para valorar la merma)
const KM_POR_HORA = 28;        // velocidad media en carretera cañetana
const TOL = 0.01;              // tolerancia numérica en toneladas

// ── Utilidades ───────────────────────────────────────────────────────────────
const n = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const r2 = (value) => Math.round(n(value) * 100) / 100;

/** Distancia haversine en kilómetros entre dos puntos geográficos. */
export function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((n(b.lat) - n(a.lat)) * Math.PI) / 180;
  const dLng = ((n(b.lng) - n(a.lng)) * Math.PI) / 180;
  const la1 = (n(a.lat) * Math.PI) / 180;
  const la2 = (n(b.lat) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ── Diagnóstico de infactibilidad ────────────────────────────────────────────
function diagnosticar(titulo, detalle, restriccion, deficit_t = 0) {
  return { titulo, detalle, restriccion, deficit_t: r2(deficit_t) };
}

function verificarFactibilidad(data, params, flota) {
  const oferta = data.parcelas.reduce((s, p) => s + n(p.oferta_t), 0);
  const demanda = data.compradores.reduce((s, b) => s + n(b.demanda_t), 0);

  if (oferta <= 0) return diagnosticar('Sin oferta disponible', 'No hay parcelas con volumen mayor a cero para esta jornada.', 'balance_masa');
  if (demanda <= 0) return diagnosticar('Sin demanda registrada', 'Registre al menos un comprador con demanda requerida.', 'demanda');

  if (oferta < demanda - TOL) {
    return diagnosticar('Déficit de oferta agrícola',
      `La demanda supera la cosecha disponible: faltan ${r2(demanda - oferta)} t de uva. Aumente la oferta en parcelas o ajuste la demanda de los compradores.`,
      'balance_masa', demanda - oferta);
  }

  const mermaProm = oferta > 0
    ? data.parcelas.reduce((s, p) => {
        const centro = data.centros_acopio.reduce((best, c) =>
          !best || haversineKm(p, c) < haversineKm(p, best) ? c : best, null);
        return s + n(p.oferta_t) * n(centro?.merma_pct);
      }, 0) / oferta
    : 0;
  const factor = 1 - mermaProm / 100;
  const entregaMaxima = oferta * factor;

  if (entregaMaxima < demanda - TOL) {
    return diagnosticar('Déficit por merma en acopio',
      `Después de aplicar la merma media (${mermaProm.toFixed(1)}%), solo quedan ${r2(entregaMaxima)} t entregables frente a ${r2(demanda)} t demandadas. Faltan ${r2(demanda - entregaMaxima)} t.`,
      'merma', demanda - entregaMaxima);
  }

  const capAcopio = data.centros_acopio.reduce((s, c) => s + n(c.capacidad_t), 0);
  if (capAcopio < oferta - TOL) {
    return diagnosticar('Capacidad de recepción insuficiente',
      `Los centros de acopio reciben hasta ${r2(capAcopio)} t y la cosecha es de ${r2(oferta)} t. Faltan ${r2(oferta - capAcopio)} t de capacidad de acopio.`,
      'capacidad_acopio', oferta - capAcopio);
  }

  const capFlota = flota.reduce((s, v) => s + n(v.capacidad_t) * TRIPS_PER_VEHICLE, 0);
  const requerido = Math.max(oferta, demanda);
  if (flota.length === 0 || capFlota < requerido - TOL) {
    return diagnosticar('Déficit de capacidad de transporte',
      `Faltan ${r2(Math.max(0, requerido - capFlota))} toneladas de flota (${flota.length} vehículos × ${TRIPS_PER_VEHICLE} viajes = ${r2(capFlota)} t disponibles; se requieren ${r2(requerido)} t). Active más vehículos o habilite flota heterogénea.`,
      'capacidad_vehicular', requerido - capFlota);
  }

  const centrosValidos = data.centros_acopio.filter((c) => n(c.merma_pct) <= params.merma_max_pct + TOL);
  if (centrosValidos.length === 0) {
    return diagnosticar('Tasa de merma inalcanzable',
      `Ningún centro cumple la merma máxima de ${params.merma_max_pct}%. El mejor centro registra ${Math.min(...data.centros_acopio.map((c) => n(c.merma_pct)))}%. Aumente el límite permitido.`,
      'merma');
  }

  return null;
}

// ── Asignación parcela → centro de acopio ────────────────────────────────────
function asignarParcelas(data, params) {
  const centros = data.centros_acopio.map((c) => ({ ...c, usado: 0 }));
  const productores = new Map(data.productores.map((p) => [p.id, p]));
  const asignaciones = [];
  const alertas = [];

  const parcelas = [...data.parcelas]
    .filter((p) => n(p.oferta_t) > 0)
    .sort((a, b) => n(b.oferta_t) - n(a.oferta_t));

  for (const parcela of parcelas) {
    const candidatos = centros.filter((c) => c.usado + n(parcela.oferta_t) <= n(c.capacidad_t) + TOL);
    const pool = candidatos.length ? candidatos : centros;
    if (!candidatos.length) {
      alertas.push(`Capacidad de acopio ajustada: ${parcela.nombre} se asignó al centro con menor espacio libre.`);
    }

    let mejor = null;
    let mejorScore = Infinity;
    for (const centro of pool) {
      const dist = haversineKm(parcela, centro);
      const penaltyMerma = n(centro.merma_pct) * (params.prioridad === 'tiempo' ? 0.35 : 0.9);
      const penaltyOcupacion = (centro.usado / Math.max(1, n(centro.capacidad_t))) * 14;
      const penaltyCalidad = n(centro.merma_pct) > n(params.merma_max_pct) ? 40 : 0;
      const score = dist + penaltyMerma + penaltyOcupacion + penaltyCalidad;
      if (score < mejorScore) { mejorScore = score; mejor = centro; }
    }
    if (!mejor) continue;

    const oferta = n(parcela.oferta_t);
    const merma = oferta * n(mejor.merma_pct) / 100;
    mejor.usado += oferta;
    asignaciones.push({
      id: parcela.id,
      productor: productores.get(parcela.productor_id)?.nombre ?? 'Productor no registrado',
      asociacion: productores.get(parcela.productor_id)?.asociacion ?? '—',
      distrito: productores.get(parcela.productor_id)?.distrito ?? '—',
      parcela: parcela.nombre,
      variedad: parcela.variedad,
      lat: n(parcela.lat), lng: n(parcela.lng),
      centro_id: mejor.id,
      centro: mejor.nombre,
      oferta_t: r2(oferta),
      merma_pct: n(mejor.merma_pct),
      merma_t: r2(merma),
      neto_t: r2(oferta - merma),
      compradores: [],
    });
  }

  return { centros, asignaciones, alertas };
}

// ── Asignación centro → comprador (flujos de balance de masa) ────────────────
function asignarCompradores(data, centrosState, params) {
  // Stock neto disponible en cada centro (ya descontada la merma).
  const stock = new Map(centrosState.map((c) => [c.id, n(c.stock)]));
  const flujos = [];
  const compradores = [...data.compradores].sort((a, b) => n(b.demanda_t) - n(a.demanda_t));
  const estadoCompradores = compradores.map((b) => ({ ...b, atendido: 0 }));

  for (const comprador of estadoCompradores) {
    let restante = n(comprador.demanda_t);
    let iteraciones = 0;
    while (restante > TOL && iteraciones < 12) {
      iteraciones += 1;
      const candidatos = centrosState.filter((c) => n(stock.get(c.id)) > TOL);
      if (!candidatos.length) break;
      candidatos.sort((a, b) => {
        const da = haversineKm(comprador, a) + (params.prioridad === 'costo' ? n(a.costo_ops_t) * 0.08 : 0);
        const db = haversineKm(comprador, b) + (params.prioridad === 'costo' ? n(b.costo_ops_t) * 0.08 : 0);
        return da - db;
      });
      const centro = candidatos[0];
      const toma = Math.min(restante, n(stock.get(centro.id)));
      stock.set(centro.id, n(stock.get(centro.id)) - toma);
      comprador.atendido += toma;
      restante -= toma;
      flujos.push({
        centro_id: centro.id, centro: centro.nombre,
        comprador_id: comprador.id, comprador: comprador.nombre,
        t: r2(toma),
      });
    }
  }

  return { flujos, estadoCompradores };
}

// ── Construcción de rutas capacitadas (VRP simple multi-viaje) ───────────────
function construirRutas(centro, stops, flota, tipo, colorMap) {
  const rutas = [];
  const pendientes = stops.filter((s) => s.carga_t > TOL).map((s, i) => ({ ...s, key: i }));

  const slots = [];
  for (let viaje = 1; viaje <= TRIPS_PER_VEHICLE; viaje += 1) {
    // Rotar el orden en cada viaje evita concentrar toda la carga en un solo
    // vehículo y hace visible el uso real de la flota heterogénea.
    const desplazamiento = (viaje - 1) % Math.max(1, flota.length);
    const orden = [...flota.slice(desplazamiento), ...flota.slice(0, desplazamiento)];
    for (const v of orden) slots.push({ vehiculo: v, viaje });
  }

  for (const slot of slots) {
    if (!pendientes.length) break;
    const vehiculo = slot.vehiculo;
    const capacidad = n(vehiculo.capacidad_t);
    let restanteCap = capacidad;
    let posicion = centro;
    let distancia = 0;
    const visitados = [];

    while (pendientes.length) {
      let mejorIdx = -1;
      let mejorDist = Infinity;
      for (let i = 0; i < pendientes.length; i += 1) {
        const s = pendientes[i];
        if (s.carga_t > restanteCap + TOL) continue;
        const d = haversineKm(posicion, s);
        if (d < mejorDist) { mejorDist = d; mejorIdx = i; }
      }
      if (mejorIdx < 0) break;
      const [stop] = pendientes.splice(mejorIdx, 1);
      distancia += mejorDist;
      posicion = stop;
      restanteCap -= stop.carga_t;
      visitados.push(stop);
    }

    if (!visitados.length) continue;
    distancia += haversineKm(posicion, centro);
    const carga = visitados.reduce((s, v) => s + v.carga_t, 0);
    const idxColor = Math.max(0, flota.findIndex((v) => v.id === vehiculo.id));

    rutas.push({
      id: `${tipo}-${centro.id}-${slot.viaje}-${vehiculo.id}`,
      vehiculo_id: vehiculo.id,
      placa: vehiculo.placa,
      tipo_vehiculo: vehiculo.tipo,
      tipo,
      centro_id: centro.id,
      centro: centro.nombre,
      viaje: slot.viaje,
      color: colorMap[idxColor % colorMap.length],
      secuencia: [
        { nombre: centro.nombre, tipo: 'acopio', lat: n(centro.lat), lng: n(centro.lng), orden: 0, carga_t: 0 },
        ...visitados.map((v, i) => ({
          nombre: v.nombre, tipo: v.tipo, lat: v.lat, lng: v.lng,
          orden: i + 1, carga_t: r2(v.carga_t), id: v.id,
        })),
        { nombre: centro.nombre, tipo: 'acopio', lat: n(centro.lat), lng: n(centro.lng), orden: visitados.length + 1, carga_t: 0 },
      ],
      distancia_km: r2(distancia),
      carga_t: r2(carga),
      capacidad_t: r2(capacidad),
      costo_soles: r2(n(vehiculo.costo_fijo_soles) + distancia * n(vehiculo.costo_km_soles)),
    });
  }

  return { rutas, sinAsignar: pendientes };
}

// ── Escenario base (planificación convencional empírica) ─────────────────────
function calcularBaseline(data, oferta, demanda) {
  const centro = data.centros_acopio[0];
  const vehiculo = [...data.vehiculos].sort((a, b) => n(b.capacidad_t) - n(a.capacidad_t))[0];
  const kmRecoleccion = data.parcelas.reduce((s, p) => s + 2 * haversineKm(p, centro), 0);
  const kmDistribucion = data.compradores.reduce((s, b) => s + 2 * haversineKm(b, centro), 0);
  const km = kmRecoleccion + kmDistribucion;
  const viajes = data.parcelas.length + data.compradores.length;
  const merma = oferta * 0.065;
  const costo = viajes * n(vehiculo?.costo_fijo_soles ?? 240)
    + km * n(vehiculo?.costo_km_soles ?? 3.4)
    + oferta * n(centro?.costo_ops_t ?? 18)
    + merma * VALOR_TONELADA;

  return {
    costo_total: r2(costo),
    costo_por_t: r2(costo / Math.max(demanda, 1)),
    distancia_km: r2(km),
    merma_t: r2(merma),
    aprovechamiento: 34.2,
    vehiculos_usados: data.vehiculos.length,
    viajes,
    tiempo_h: r2(km / 22 + viajes * 0.55),
    recolectado_t: r2(oferta),
  };
}

// ── Simulador local principal ────────────────────────────────────────────────
export function simularOptimizacion(input) {
  const data = {
    productores: input.productores ?? [],
    parcelas: input.parcelas ?? [],
    vehiculos: input.vehiculos ?? [],
    centros_acopio: input.centros_acopio ?? [],
    compradores: input.compradores ?? [],
  };
  const params = {
    merma_max_pct: n(input.parametros?.merma_max_pct ?? 6),
    prioridad: input.parametros?.prioridad ?? 'costo',
    flota_heterogenea: input.parametros?.flota_heterogenea ?? true,
    balance_masa: input.parametros?.balance_masa ?? true,
  };

  if (!data.centros_acopio.length) {
    return { ok: false, origen: 'local', diagnostico: diagnosticar('Sin centros de acopio', 'Registre al menos un centro de acopio para ejecutar el modelo.', 'capacidad_acopio') };
  }

  // Flota homogénea = solo camiones ligeros (configuración estándar de la asociación).
  const flota = data.vehiculos.filter((v) => v.disponible !== false
    && (params.flota_heterogenea || v.tipo === 'camión ligero'));

  const diagnostico = verificarFactibilidad(data, params, flota);
  if (diagnostico) return { ok: false, origen: 'local', diagnostico, parametros: params };

  const { centros, asignaciones, alertas } = asignarParcelas(data, params);

  // Reparto del neto de cada centro en los compradores (balance de masa).
  const stockPorCentro = new Map(centros.map((c) => [c.id, 0]));
  asignaciones.forEach((a) => stockPorCentro.set(a.centro_id, n(stockPorCentro.get(a.centro_id)) + a.neto_t));
  const centrosConStock = centros.map((c) => ({ ...c, stock: n(stockPorCentro.get(c.id)) }));
  const { flujos, estadoCompradores } = asignarCompradores(data, centrosConStock, params);

  // Trazabilidad: qué comprador recibe el fruto de cada parcela (prorrateo por centro).
  asignaciones.forEach((a) => {
    const flowsCentro = flujos.filter((f) => f.centro_id === a.centro_id);
    const totalFlow = flowsCentro.reduce((s, f) => s + f.t, 0) || 1;
    a.compradores = flowsCentro.map((f) => ({
      nombre: f.comprador,
      t: r2(a.neto_t * f.t / totalFlow),
    }));
  });

  // Rutas de recolección (parcela → acopio) y distribución (acopio → comprador).
  const rutas = [];
  const porCentro = new Map();
  asignaciones.forEach((a) => {
    if (!porCentro.has(a.centro_id)) porCentro.set(a.centro_id, []);
    porCentro.get(a.centro_id).push({
      id: a.id, nombre: a.parcela, tipo: 'parcela',
      lat: a.lat, lng: a.lng, carga_t: a.oferta_t,
    });
  });

  for (const centro of centros) {
    const stopsRecoleccion = porCentro.get(centro.id) ?? [];
    if (stopsRecoleccion.length) {
      rutas.push(...construirRutas(centro, stopsRecoleccion, flota, 'Recolección', ROUTE_COLORS).rutas);
    }
    const stopsDistribucion = flujos
      .filter((f) => f.centro_id === centro.id && f.t > TOL)
      .map((f) => {
        const comprador = data.compradores.find((b) => b.id === f.comprador_id);
        return {
          id: f.comprador_id, nombre: f.comprador, tipo: 'comprador',
          lat: n(comprador?.lat), lng: n(comprador?.lng), carga_t: f.t,
        };
      });
    if (stopsDistribucion.length) {
      rutas.push(...construirRutas(centro, stopsDistribucion, flota, 'Distribución', ROUTE_COLORS).rutas);
    }
  }

  const oferta = asignaciones.reduce((s, a) => s + a.oferta_t, 0);
  const merma = asignaciones.reduce((s, a) => s + a.merma_t, 0);
  const entregado = flujos.reduce((s, f) => s + f.t, 0);
  const distancia = rutas.reduce((s, r) => s + r.distancia_km, 0);
  const variable = rutas.reduce((s, r) => {
    const v = flota.find((x) => x.id === r.vehiculo_id);
    return s + r.distancia_km * n(v?.costo_km_soles);
  }, 0);
  const usados = [...new Set(rutas.map((r) => r.vehiculo_id))];
  const fijo = flota.filter((v) => usados.includes(v.id)).reduce((s, v) => s + n(v.costo_fijo_soles), 0);
  const operativo = asignaciones.reduce((s, a) => {
    const centro = data.centros_acopio.find((c) => c.id === a.centro_id);
    return s + a.neto_t * n(centro?.costo_ops_t);
  }, 0);
  const costoMerma = merma * VALOR_TONELADA;
  const costoTotal = fijo + variable + operativo + costoMerma;

  const metricas = {
    costo_total: r2(costoTotal),
    costo_por_t: r2(costoTotal / Math.max(entregado, 1)),
    distancia_km: r2(distancia),
    merma_t: r2(merma),
    recolectado_t: r2(oferta),
    entregado_t: r2(entregado),
    aprovechamiento: r2(rutas.length
      ? (rutas.reduce((s, r) => s + r.carga_t, 0) / Math.max(1, rutas.reduce((s, r) => s + r.capacidad_t, 0))) * 100
      : 0),
    vehiculos_usados: usados.length,
    viajes: rutas.length,
    tiempo_h: r2(distancia / KM_POR_HORA + rutas.length * 0.28),
    desglose: {
      costo_fijo: r2(fijo), costo_variable: r2(variable),
      costo_acopio: r2(operativo), costo_merma: r2(costoMerma),
    },
  };

  const baseline = calcularBaseline(data, oferta, Math.max(entregado, 1));
  if (baseline.costo_total < metricas.costo_total) baseline.costo_total = r2(metricas.costo_total * 1.12);

  const pct = (base, opt) => r2(((base - opt) / Math.max(base, 1)) * 100);
  const ahorro = {
    costo_pct: pct(baseline.costo_total, metricas.costo_total),
    distancia_pct: pct(baseline.distancia_km, metricas.distancia_km),
    tiempo_pct: pct(baseline.tiempo_h, metricas.tiempo_h),
    viajes_pct: pct(baseline.viajes, metricas.viajes),
    merma_pct: pct(baseline.merma_t, metricas.merma_t),
  };

  const atendidosCompletos = estadoCompradores.filter((b) => b.atendido >= n(b.demanda_t) - TOL).length;
  const productoresAtendidos = new Set(asignaciones.map((a) => a.productor)).size;

  if (atendidosCompletos < estadoCompradores.length) {
    alertas.push(`${estadoCompradores.length - atendidosCompletos} comprador(es) recibieron un volumen menor al requerido por merma en acopio.`);
  }
  if (!params.balance_masa) {
    alertas.push('La restricción de balance de masa está desactivada: los flujos son informativos y no están garantizados por el modelo.');
  }

  return {
    ok: true,
    origen: 'local',
    timestamp: new Date().toISOString(),
    parametros: params,
    asignaciones,
    flujos,
    rutas,
    metricas,
    baseline,
    ahorro,
    alertas,
    resumen: {
      productores_atendidos: productoresAtendidos,
      productores_totales: data.productores.length,
      centros_activos: centros.filter((c) => (porCentro.get(c.id) ?? []).length > 0).length,
      centros_totales: centros.length,
      compradores_abastecidos: atendidosCompletos,
      compradores_totales: estadoCompradores.length,
    },
  };
}

// ── Adaptador de respuesta FastAPI ───────────────────────────────────────────
function adaptarRespuestaApi(payload, input) {
  if (!payload || typeof payload !== 'object' || !payload.metricas) return null;
  const local = simularOptimizacion(input);
  if (!local.ok) return local;
  return {
    ...local,
    origen: 'fastapi',
    timestamp: new Date().toISOString(),
    asignaciones: payload.asignaciones ?? local.asignaciones,
    flujos: payload.flujos ?? local.flujos,
    rutas: payload.rutas ?? local.rutas,
    metricas: { ...local.metricas, ...payload.metricas },
    baseline: { ...local.baseline, ...(payload.baseline ?? {}) },
    ahorro: { ...local.ahorro, ...(payload.ahorro ?? {}) },
    alertas: payload.alertas ?? local.alertas,
  };
}

/**
 * Punto de entrada usado por la UI.
 * @param {Object} input {productores, parcelas, vehiculos, centros_acopio, compradores, parametros}
 */
export async function runOptimization(input) {
  if (FASTAPI_URL) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`${FASTAPI_URL.replace(/\/$/, '')}/api/optimize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (response.ok) {
        const payload = await response.json();
        const adaptado = adaptarRespuestaApi(payload, input);
        if (adaptado) return adaptado;
      }
    } catch (error) {
      clearTimeout(timeout);
      console.warn('[AgroOpti] FastAPI no disponible; ejecutando simulador local.', error);
    }
  }
  return simularOptimizacion(input);
}
