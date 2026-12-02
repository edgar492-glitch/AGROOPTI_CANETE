/**
 * AgroOpti Cañete — Orquestador de la SPA
 * --------------------------------------------------------------------------
 * Conecta Supabase, el optimizador, Leaflet y Chart.js con las cinco vistas.
 * Toda la navegación es cliente-side (sin recarga de página).
 */

import {
  checkConnection, getConnection, fetchAll, upsertRow, deleteRow,
  resetDemoData, saveScenario, isDemo,
  getSession, signInAdmin, signOutAdmin, sessionIsAdmin,
} from './supabaseClient.js';
import { runOptimization } from './optimizerService.js';
import { MapManager, createMiniMap } from './mapManager.js';
import { ChartsManager } from './charts.js';

// ── Estado global ────────────────────────────────────────────────────────────
const state = {
  data: { productores: [], parcelas: [], vehiculos: [], centros_acopio: [], compradores: [] },
  resultado: null,
  tab: 'productores',
  vista: 'dashboard',
  connection: null,
  mapaListo: false,
  miniMap: null,
  coordsTemporales: { lat: -13.06, lng: -76.352 },
};

const mapa = new MapManager();
const charts = new ChartsManager();
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

// ── Utilidades ───────────────────────────────────────────────────────────────
const esc = (v) => String(v ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const num = (v, d = 2) => Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (v) => `S/ ${num(v)}`;
const pct = (v) => `${Number(v ?? 0) > 0 ? '+' : ''}${num(v, 1)}%`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const iconos = () => { if (window.lucide) lucide.createIcons(); };

// ── Recursos visuales ────────────────────────────────────────────────────────
const IMG_VARIEDAD = {
  Italia: './assets/img/variedad-italia.svg',
  Quebranta: './assets/img/variedad-quebranta.svg',
  'Red Globe': './assets/img/variedad-redglobe.svg',
};
const IMG_VEHICULO = {
  camioneta: './assets/img/vehiculo-camioneta.svg',
  'camión ligero': './assets/img/vehiculo-camion.svg',
  furgón: './assets/img/vehiculo-furgon.svg',
};
const IMG_ACOPIO = './assets/img/cadena-acopio.svg';
const IMG_COMPRADOR = './assets/img/cadena-mercado.svg';
const miniatura = (src, alt, clase = 'w-9 h-9') =>
  `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" class="${clase} rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0" />`;

function toast(mensaje, tipo = 'success') {
  const colores = {
    success: 'bg-vid-800', error: 'bg-rose-700', warn: 'bg-amber-600', info: 'bg-slate-800',
  };
  const iconosToast = { success: 'check-circle-2', error: 'circle-x', warn: 'triangle-alert', info: 'info' };
  const el = document.createElement('div');
  el.className = `fade-in flex items-center gap-2.5 text-white ${colores[tipo]} px-4 py-3 rounded-xl shadow-float text-xs font-semibold`;
  el.innerHTML = `<i data-lucide="${iconosToast[tipo]}" class="w-4 h-4 shrink-0"></i><span>${esc(mensaje)}</span>`;
  $('#toastContainer').appendChild(el);
  iconos();
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; el.style.transition = '.25s'; }, 3200);
  setTimeout(() => el.remove(), 3500);
}

// ── Autenticación de administradores ─────────────────────────────────────────
let appIniciada = false;

function mostrarErrorLogin(mensaje) {
  $('#loginErrorText').textContent = mensaje;
  $('#loginError').classList.remove('hidden');
  $('#loginError').classList.add('flex');
}

function limpiarErrorLogin() {
  $('#loginError').classList.add('hidden');
  $('#loginError').classList.remove('flex');
  $('#loginErrorText').textContent = '';
}

function mostrarLogin() {
  $('#loginScreen').classList.remove('hidden');
  $('#loginScreen').classList.add('flex');
  $('#appShell').classList.add('hidden');
  iconos();
  setTimeout(() => $('#loginEmail')?.focus(), 80);
}

function ocultarLogin() {
  $('#loginScreen').classList.add('hidden');
  $('#loginScreen').classList.remove('flex');
  $('#appShell').classList.remove('hidden');
}

async function entrarApp(user) {
  const nombre = user?.user_metadata?.nombre ?? user?.email ?? 'Administrador';
  $('#sesionEmail').textContent = user?.email ?? nombre;
  $('#sesionEmail').title = nombre;
  ocultarLogin();
  iconos();
  if (!appIniciada) {
    appIniciada = true;
    await init();
  }
}

async function manejarLogin(event) {
  event.preventDefault();
  limpiarErrorLogin();
  const btn = $('#loginBtn');
  const txt = $('#loginBtnText');
  btn.disabled = true;
  txt.textContent = 'Verificando…';
  try {
    const res = await signInAdmin($('#loginEmail').value, $('#loginPassword').value);
    if (!res.ok) {
      mostrarErrorLogin(res.error ?? 'No se pudo iniciar sesión.');
      $('#loginPassword').value = '';
      return;
    }
    $('#loginPassword').value = '';
    await entrarApp(res.user);
    setTimeout(() => toast(`Bienvenido, ${res.user?.user_metadata?.nombre ?? res.user?.email ?? 'administrador'}`, 'success'), 500);
  } catch (error) {
    console.error('[AgroOpti] Error de login:', error);
    mostrarErrorLogin('No se pudo conectar con Supabase. Revisa tu conexión e intenta de nuevo.');
  } finally {
    btn.disabled = false;
    txt.textContent = 'Ingresar al panel';
    iconos();
  }
}

async function cerrarSesion() {
  if (!confirm('¿Cerrar la sesión de administrador?')) return;
  await signOutAdmin();
  location.reload();
}

async function iniciarAutenticacion() {
  $('#loginForm').addEventListener('submit', manejarLogin);
  $('#togglePassword').addEventListener('click', () => {
    const input = $('#loginPassword');
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    const btn = $('#togglePassword');
    btn.innerHTML = `<i data-lucide="${mostrar ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
    iconos();
  });

  const session = await getSession();
  if (session && sessionIsAdmin(session)) {
    await entrarApp(session.user);
  } else {
    if (session) await signOutAdmin();
    limpiarErrorLogin();
    mostrarLogin();
  }
}

// ── Navegación SPA ───────────────────────────────────────────────────────────
function cambiarVista(vista) {
  state.vista = vista;
  history.replaceState(null, '', `#${vista}`);
  $$('.view').forEach((v) => v.classList.add('hidden'));
  $(`#view-${vista}`)?.classList.remove('hidden');
  $$('.nav-item').forEach((b) => {
    const activo = b.dataset.view === vista;
    b.classList.toggle('active', activo);
    b.classList.toggle('bg-white/15', activo);
    b.classList.toggle('text-white', activo);
    b.classList.toggle('text-emerald-50/80', !activo);
  });
  $('#sidebar').classList.add('-translate-x-full');
  $('#sidebarOverlay').classList.add('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (vista === 'dashboard') { charts.init(); charts.actualizar(state.resultado); }
  if (vista === 'mapa') {
    mapa.init();
    mapa.setData(state.data, state.resultado);
    mapa.invalidate();
  }
  if (vista === 'reportes') {
    charts.init();
    setTimeout(() => charts.ahorro?.resize(), 80);
  }
  iconos();
}

// ── Configuración de entidades ───────────────────────────────────────────────
const TAB_CONFIG = {
  productores: {
    titulo: 'productores y parcelas',
    columnas: ['Productor', 'Parcela', 'Distrito', 'Variedad', 'Oferta', 'Asociación', ''],
    filtro: [
      ['todos', 'Todos los distritos'], ['Imperial', 'Imperial'], ['Nuevo Imperial', 'Nuevo Imperial'],
    ],
    filtrar: (fila, termino, filtro) => {
      const productor = state.data.productores.find((p) => p.id === fila.productor_id);
      const texto = `${fila.nombre} ${fila.variedad} ${productor?.nombre ?? ''}`.toLowerCase();
      return texto.includes(termino) && (filtro === 'todos' || productor?.distrito === filtro);
    },
    filas: () => state.data.parcelas.map((p) => ({
      ...p,
      _productor: state.data.productores.find((x) => x.id === p.productor_id),
    })),
    render: (p) => `<tr class="hover:bg-slate-50/70 transition">
      <td class="px-4 py-3"><p class="font-bold text-slate-800">${esc(p._productor?.nombre ?? '—')}</p><p class="text-[10px] text-slate-400">${esc(p._productor?.telefono ?? '')}</p></td>
      <td class="px-4 py-3 font-semibold text-slate-700">${esc(p.nombre)}</td>
      <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${p._productor?.distrito === 'Imperial' ? 'bg-vid-50 text-vid-800' : 'bg-uva-100 text-uva-800'}">${esc(p._productor?.distrito ?? '—')}</span></td>
      <td class="px-4 py-3"><div class="flex items-center gap-2.5">${miniatura(IMG_VARIEDAD[p.variedad] ?? IMG_VARIEDAD.Italia, p.variedad)}<span class="text-slate-600">${esc(p.variedad)}</span></div></td>
      <td class="px-4 py-3"><span class="font-extrabold text-vid-800">${num(p.oferta_t)} t</span><span class="block text-[10px] text-slate-400">${num(p.hectareas)} ha</span></td>
      <td class="px-4 py-3 text-slate-500">${esc(p._productor?.asociacion ?? '—')}</td>
      ${acciones('parcelas', p.id)}</tr>`,
  },
  vehiculos: {
    titulo: 'flota vehicular',
    columnas: ['Placa', 'Tipo', 'Capacidad', 'Costo fijo', 'Costo / km', 'Estado', ''],
    filtro: [['todos', 'Todos los tipos'], ['camioneta', 'Camioneta'], ['camión ligero', 'Camión ligero'], ['furgón', 'Furgón']],
    filtrar: (fila, termino, filtro) => fila.placa.toLowerCase().includes(termino)
      && (filtro === 'todos' || fila.tipo === filtro),
    filas: () => state.data.vehiculos,
    render: (v) => `<tr class="hover:bg-slate-50/70 transition">
      <td class="px-4 py-3 font-mono font-bold text-slate-800">${esc(v.placa)}</td>
      <td class="px-4 py-3"><div class="flex items-center gap-2.5 capitalize text-slate-600">${miniatura(IMG_VEHICULO[v.tipo] ?? IMG_VEHICULO.camioneta, v.tipo, 'w-11 h-8')}${esc(v.tipo)}</div></td>
      <td class="px-4 py-3 font-extrabold text-vid-800">${num(v.capacidad_t)} t</td>
      <td class="px-4 py-3 text-slate-600">${money(v.costo_fijo_soles)}</td>
      <td class="px-4 py-3 text-slate-600">${money(v.costo_km_soles)}</td>
      <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${v.disponible ? 'bg-vid-50 text-vid-800' : 'bg-rose-50 text-rose-700'}">${v.disponible ? 'Disponible' : 'No disponible'}</span></td>
      ${acciones('vehiculos', v.id)}</tr>`,
  },
  centros_acopio: {
    titulo: 'centros de acopio',
    columnas: ['Centro de acopio', 'Coordenadas', 'Capacidad', 'Costo op./t', 'Merma', ''],
    filtro: [['todos', 'Todos los centros']],
    filtrar: (fila, termino) => fila.nombre.toLowerCase().includes(termino),
    filas: () => state.data.centros_acopio,
    render: (c) => `<tr class="hover:bg-slate-50/70 transition">
      <td class="px-4 py-3"><div class="flex items-center gap-2.5">${miniatura(IMG_ACOPIO, c.nombre, 'w-11 h-9')}<span class="font-bold text-slate-800">${esc(c.nombre)}</span></div></td>
      <td class="px-4 py-3 font-mono text-[11px] text-slate-500">${num(c.lat, 4)}, ${num(c.lng, 4)}</td>
      <td class="px-4 py-3 font-extrabold text-amber-700">${num(c.capacidad_t)} t</td>
      <td class="px-4 py-3 text-slate-600">${money(c.costo_ops_t)}</td>
      <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${c.merma_pct > 5 ? 'bg-amber-50 text-amber-700' : 'bg-vid-50 text-vid-800'}">${num(c.merma_pct)}%</span></td>
      ${acciones('centros_acopio', c.id)}</tr>`,
  },
  compradores: {
    titulo: 'compradores / destinos',
    columnas: ['Comprador', 'Demanda', 'Ventana horaria', 'Coordenadas', ''],
    filtro: [['todos', 'Todos los compradores']],
    filtrar: (fila, termino) => fila.nombre.toLowerCase().includes(termino),
    filas: () => state.data.compradores,
    render: (b) => `<tr class="hover:bg-slate-50/70 transition">
      <td class="px-4 py-3"><div class="flex items-center gap-2.5">${miniatura(IMG_COMPRADOR, b.nombre, 'w-11 h-9')}<span class="font-bold text-slate-800">${esc(b.nombre)}</span></div></td>
      <td class="px-4 py-3 font-extrabold text-uva-800">${num(b.demanda_t)} t</td>
      <td class="px-4 py-3 text-slate-600"><span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3 text-slate-400"></i>${esc(b.ventana_horaria)}</span></td>
      <td class="px-4 py-3 font-mono text-[11px] text-slate-500">${num(b.lat, 4)}, ${num(b.lng, 4)}</td>
      ${acciones('compradores', b.id)}</tr>`,
  },
};

function acciones(tabla, id) {
  return `<td class="px-4 py-3 text-right whitespace-nowrap">
    <button data-accion="editar" data-tabla="${tabla}" data-id="${esc(id)}" class="p-1.5 rounded-lg hover:bg-vid-50 text-slate-400 hover:text-vid-700 transition" title="Editar"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
    <button data-accion="eliminar" data-tabla="${tabla}" data-id="${esc(id)}" class="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition" title="Eliminar"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
  </td>`;
}

function renderEntidades() {
  const cfg = TAB_CONFIG[state.tab];
  $('#theadEntidades').innerHTML = `<tr>${cfg.columnas.map((c) => `<th class="px-4 py-3">${c || '<span class="sr-only">Acciones</span>'}</th>`).join('')}</tr>`;
  $('#filtroEntidad').innerHTML = cfg.filtro.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  const termino = $('#buscarEntidad').value.trim().toLowerCase();
  const filtro = $('#filtroEntidad').value;
  const filas = cfg.filas().filter((f) => cfg.filtrar(f, termino, filtro));
  $('#tbodyEntidades').innerHTML = filas.length
    ? filas.map(cfg.render).join('')
    : `<tr><td colspan="${cfg.columnas.length}" class="px-4 py-12 text-center text-sm text-slate-400">No se encontraron registros</td></tr>`;
  $('#contadorEntidad').textContent = `${filas.length} registro${filas.length === 1 ? '' : 's'}`;
  iconos();
}

// ── Modal CRUD ───────────────────────────────────────────────────────────────
const campo = (key, label, type = 'text', value = '', extra = '', opciones = []) => ({ key, label, type, value, extra, opciones });

function camposFormulario(tabla, fila) {
  if (tabla === 'productores') {
    const prod = fila?._productor ?? {};
    return [
      campo('prod_nombre', 'Nombre del productor', 'text', prod.nombre ?? '', 'required'),
      campo('prod_distrito', 'Distrito', 'select', prod.distrito ?? 'Imperial', 'required', ['Imperial', 'Nuevo Imperial']),
      campo('prod_telefono', 'Teléfono', 'text', prod.telefono ?? ''),
      campo('par_nombre', 'Nombre de la parcela', 'text', fila?.nombre ?? '', 'required'),
      campo('par_variedad', 'Variedad', 'select', fila?.variedad ?? 'Italia', 'required', ['Italia', 'Quebranta', 'Red Globe']),
      campo('par_hectareas', 'Hectáreas', 'number', fila?.hectareas ?? 1, 'required min="0.1" step="0.1"'),
      campo('par_oferta_t', 'Oferta disponible (t)', 'number', fila?.oferta_t ?? 1, 'required min="0" step="0.1"'),
      campo('par_lat', 'Latitud (GPS)', 'number', fila?.lat ?? -13.06, 'required step="0.0001" id="campoLat"'),
      campo('par_lng', 'Longitud (GPS)', 'number', fila?.lng ?? -76.352, 'required step="0.0001" id="campoLng"'),
    ];
  }
  if (tabla === 'vehiculos') return [
    campo('placa', 'Placa', 'text', fila?.placa ?? '', 'required placeholder="B7H-482"'),
    campo('tipo', 'Tipo de vehículo', 'select', fila?.tipo ?? 'camioneta', 'required', ['camioneta', 'camión ligero', 'furgón']),
    campo('capacidad_t', 'Capacidad máxima (t)', 'number', fila?.capacidad_t ?? 2, 'required min="0.1" step="0.1"'),
    campo('costo_fijo_soles', 'Costo fijo por uso (S/)', 'number', fila?.costo_fijo_soles ?? 100, 'required min="0" step="1"'),
    campo('costo_km_soles', 'Costo variable (S//km)', 'number', fila?.costo_km_soles ?? 2, 'required min="0" step="0.1"'),
    campo('disponible', 'Disponible para la jornada', 'checkbox', fila?.disponible ?? true),
  ];
  if (tabla === 'centros_acopio') return [
    campo('nombre', 'Nombre del centro', 'text', fila?.nombre ?? '', 'required'),
    campo('capacidad_t', 'Capacidad de recepción (t)', 'number', fila?.capacidad_t ?? 20, 'required min="0.1" step="0.1"'),
    campo('costo_ops_t', 'Costo operativo (S//t)', 'number', fila?.costo_ops_t ?? 18, 'required min="0" step="0.1"'),
    campo('merma_pct', 'Merma por manipulación (%)', 'number', fila?.merma_pct ?? 4.5, 'required min="0" max="100" step="0.1"'),
    campo('lat', 'Latitud (GPS)', 'number', fila?.lat ?? -13.06, 'required step="0.0001" id="campoLat"'),
    campo('lng', 'Longitud (GPS)', 'number', fila?.lng ?? -76.352, 'required step="0.0001" id="campoLng"'),
  ];
  return [
    campo('nombre', 'Nombre del comprador / destino', 'text', fila?.nombre ?? '', 'required'),
    campo('demanda_t', 'Demanda requerida (t)', 'number', fila?.demanda_t ?? 10, 'required min="0.1" step="0.1"'),
    campo('ventana_horaria', 'Ventana horaria', 'text', fila?.ventana_horaria ?? '08:00 - 18:00', 'required'),
    campo('lat', 'Latitud (GPS)', 'number', fila?.lat ?? -13.06, 'required step="0.0001" id="campoLat"'),
    campo('lng', 'Longitud (GPS)', 'number', fila?.lng ?? -76.352, 'required step="0.0001" id="campoLng"'),
  ];
}

function htmlCampo(c) {
  if (c.type === 'checkbox') {
    return `<label class="flex items-center gap-3 text-xs font-bold text-slate-600 sm:col-span-2 cursor-pointer">
      <input name="${c.key}" type="checkbox" ${c.value ? 'checked' : ''} class="w-4 h-4 accent-vid-700" /> ${esc(c.label)}
    </label>`;
  }
  if (c.type === 'select') {
    return `<label class="block"><span class="block text-xs font-bold text-slate-600 mb-1.5">${esc(c.label)}</span>
      <select name="${c.key}" ${c.extra ?? ''} class="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-vid-600/20">
        ${c.opciones.map((o) => `<option value="${esc(o)}" ${o === c.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}
      </select></label>`;
  }
  return `<label class="block"><span class="block text-xs font-bold text-slate-600 mb-1.5">${esc(c.label)}</span>
    <input name="${c.key}" type="${c.type}" value="${esc(c.value)}" ${c.extra ?? ''}
      class="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-vid-600/20" /></label>`;
}

function abrirModal(tabla, id = null) {
  const cfg = TAB_CONFIG[tabla];
  const fila = id ? cfg.filas().find((f) => f.id === id) : null;
  const campos = camposFormulario(tabla, fila);
  $('#modalTitulo').textContent = `${fila ? 'Editar' : 'Nuevo'} · ${cfg.titulo}`;
  $('#modalSubtitulo').textContent = fila ? 'Modifique los datos y guarde los cambios' : 'Complete los campos obligatorios (*)';
  $('#modalCampos').innerHTML = campos.map(htmlCampo).join('');

  const conMapa = ['productores', 'centros_acopio', 'compradores'].includes(tabla);
  $('#modalMapaWrapper').classList.toggle('hidden', !conMapa);
  $('#modalBackdrop').classList.remove('hidden');
  $('#modalBackdrop').classList.add('flex');
  iconos();

  if (conMapa) {
    const esProd = tabla === 'productores';
    const lat = Number(fila?.lat ?? -13.06);
    const lng = Number(fila?.lng ?? -76.352);
    state.coordsTemporales = { lat, lng };
    $('#miniMapCoords').textContent = `Lat ${num(lat, 5)} · Lng ${num(lng, 5)}`;
    state.miniMap = createMiniMap('miniMapa', { lat, lng }, (coords) => {
      state.coordsTemporales = coords;
      $('#miniMapCoords').textContent = `Lat ${num(coords.lat, 5)} · Lng ${num(coords.lng, 5)}`;
      const prefijo = esProd ? 'par_' : '';
      const inputLat = $(`[name="${prefijo}lat"]`);
      const inputLng = $(`[name="${prefijo}lng"]`);
      if (inputLat) inputLat.value = coords.lat.toFixed(5);
      if (inputLng) inputLng.value = coords.lng.toFixed(5);
    });
  }
  $('#entityForm').dataset.tabla = tabla;
  $('#entityForm').dataset.id = id ?? '';
}

function cerrarModal() {
  $('#modalBackdrop').classList.add('hidden');
  $('#modalBackdrop').classList.remove('flex');
  state.miniMap?.remove?.();
  state.miniMap = null;
}

async function guardarEntidad(event) {
  event.preventDefault();
  const tabla = $('#entityForm').dataset.tabla;
  const id = $('#entityForm').dataset.id;
  const fd = new FormData($('#entityForm'));
  const val = (k) => String(fd.get(k) ?? '').trim();

  try {
    if (tabla === 'productores') {
      const productorId = id
        ? (state.data.parcelas.find((p) => p.id === id)?.productor_id ?? crypto.randomUUID())
        : crypto.randomUUID();
      await upsertRow('productores', {
        id: productorId,
        nombre: val('prod_nombre'),
        asociacion: 'ADADEC',
        distrito: val('prod_distrito'),
        telefono: val('prod_telefono'),
        activo: true,
      });
      await upsertRow('parcelas', {
        id: id ?? crypto.randomUUID(),
        productor_id: productorId,
        nombre: val('par_nombre'),
        variedad: val('par_variedad'),
        hectareas: Number(val('par_hectareas')),
        oferta_t: Number(val('par_oferta_t')),
        lat: Number(val('par_lat') || state.coordsTemporales.lat),
        lng: Number(val('par_lng') || state.coordsTemporales.lng),
      });
    } else {
      const fila = { id: id ?? crypto.randomUUID() };
      if (tabla === 'vehiculos') {
        Object.assign(fila, {
          placa: val('placa'), tipo: val('tipo'),
          capacidad_t: Number(val('capacidad_t')),
          costo_fijo_soles: Number(val('costo_fijo_soles')),
          costo_km_soles: Number(val('costo_km_soles')),
          disponible: fd.has('disponible'),
        });
      } else {
        Object.assign(fila, {
          nombre: val('nombre'),
          lat: Number(val('lat') || state.coordsTemporales.lat),
          lng: Number(val('lng') || state.coordsTemporales.lng),
        });
        if (tabla === 'centros_acopio') Object.assign(fila, {
          capacidad_t: Number(val('capacidad_t')),
          costo_ops_t: Number(val('costo_ops_t')),
          merma_pct: Number(val('merma_pct')),
        });
        if (tabla === 'compradores') Object.assign(fila, {
          demanda_t: Number(val('demanda_t')),
          ventana_horaria: val('ventana_horaria'),
        });
      }
      await upsertRow(tabla, fila);
    }
    cerrarModal();
    toast('Registro guardado correctamente', 'success');
    await recargarDatos();
  } catch (error) {
    console.error(error);
    toast('No se pudo guardar el registro', 'error');
  }
}

async function eliminarEntidad(tabla, id) {
  if (!confirm('¿Eliminar este registro? Esta acción no se puede deshacer.')) return;
  await deleteRow(tabla, id);
  toast('Registro eliminado', 'warn');
  await recargarDatos();
}

async function recargarDatos() {
  state.data = await fetchAll();
  renderEntidades();
  await ejecutarOptimizacion(true);
}

// ── Parámetros y ejecución del modelo ────────────────────────────────────────
function getParametros() {
  return {
    merma_max_pct: Number($('#paramMerma').value),
    prioridad: $('#paramPrioridad').value,
    flota_heterogenea: $('#paramFlota').checked,
    balance_masa: $('#paramBalance').checked,
  };
}

async function ejecutarOptimizacion(silencioso = false) {
  const parametros = getParametros();
  const btn = $('#btnOptimizar');
  if (!silencioso) {
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-circle" class="w-4 h-4 animate-spin"></i> Resolviendo modelo...';
    $('#estadoMotor').textContent = 'Resolviendo restricciones MILP + VRP…';
    iconos();
    await delay(420);
  }

  const resultado = await runOptimization({
    ...state.data,
    parametros,
    jornada: $('#jornadaInput').value,
    campana: $('#campanaSelect').value,
  });
  state.resultado = resultado;

  if (resultado.ok) {
    await saveScenario({
      nombre: `Jornada ${$('#jornadaInput').value}`,
      jornada: $('#jornadaInput').value,
      campana: $('#campanaSelect').value,
      parametros: resultado.parametros,
      metricas: resultado.metricas,
      origen: resultado.origen,
      rutas: resultado.rutas,
    });
    if (!silencioso) toast(`Optimización completada · ${resultado.origen === 'fastapi' ? 'OR-Tools' : 'simulador local'}`, 'success');
  } else if (!silencioso) {
    toast('Escenario infactible: revise el diagnóstico', 'error');
  }

  renderResultados(resultado);
  renderDashboard(resultado);
  renderReporte(resultado);
  mapa.setData(state.data, resultado);

  btn.disabled = false;
  btn.innerHTML = '<i data-lucide="play" class="w-4 h-4 fill-current"></i> Ejecutar optimización integrada';
  $('#estadoMotor').textContent = resultado.ok
    ? `Resuelto en el ${resultado.origen === 'fastapi' ? 'motor OR-Tools' : 'simulador local'} · ${new Date().toLocaleTimeString('es-PE')}`
    : 'Escenario infactible · revise el diagnóstico';
  iconos();
}

// ── Render de resultados ─────────────────────────────────────────────────────
function renderResultados(res) {
  $('#resultadoVacio').classList.toggle('hidden', !!res?.ok);
  $('#resultadoPanel').classList.toggle('hidden', !res?.ok);

  const alerta = $('#alertaInfactibilidad');
  alerta.classList.toggle('hidden', !!res?.ok);
  if (!res?.ok) {
    const d = res?.diagnostico ?? {};
    alerta.innerHTML = `<div class="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex gap-3">
      <div class="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0"><i data-lucide="octagon-x" class="w-5 h-5 text-rose-700"></i></div>
      <div>
        <p class="font-bold text-rose-900 text-sm">${esc(d.titulo ?? 'Escenario infactible')}</p>
        <p class="text-xs text-rose-800/80 mt-1.5 leading-relaxed">${esc(d.detalle ?? '')}</p>
        <p class="text-[10px] font-mono text-rose-700/60 mt-2">Restricción violada: ${esc(d.restriccion ?? '—')}</p>
      </div>
    </div>`;
  }

  const alertasBox = $('#alertasOptimizacion');
  const alertas = res?.ok ? res.alertas ?? [] : [];
  alertasBox.classList.toggle('hidden', !alertas.length);
  alertasBox.innerHTML = alertas.map((a) => `<div class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex gap-2 text-xs text-amber-900">
    <i data-lucide="triangle-alert" class="w-4 h-4 shrink-0 text-amber-600"></i><span>${esc(a)}</span></div>`).join('');

  if (!res?.ok) return;

  const m = res.metricas;
  const kpis = [
    ['Costo logístico total', money(m.costo_total), `Ahorro ${pct(res.ahorro.costo_pct)}`, 'wallet', 'vid'],
    ['Costo por tonelada', `${money(m.costo_por_t)}/t`, `vs. ${money(res.baseline.costo_por_t)}/t`, 'coins', 'uva'],
    ['Aprovechamiento flota', `${num(m.aprovechamiento, 1)}%`, `${m.viajes} viajes programados`, 'gauge', 'vid'],
    ['Recolectado / merma', `${num(m.recolectado_t)} t`, `${num(m.merma_t)} t de merma (${num(m.merma_t / Math.max(1, m.recolectado_t) * 100, 1)}%)`, 'grape', 'amber'],
  ];
  $('#resultadoKpis').innerHTML = kpis.map(([label, valor, nota, icon, color]) => `
    <div class="bg-white rounded-xl border border-slate-200 p-3.5 shadow-card">
      <div class="flex items-center justify-between mb-2">
        <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">${label}</p>
        <i data-lucide="${icon}" class="w-4 h-4 text-${color}-600"></i>
      </div>
      <p class="font-display text-lg font-extrabold text-slate-900 leading-tight">${valor}</p>
      <p class="text-[10px] text-slate-500 mt-1">${nota}</p>
    </div>`).join('');

  // Tabla 1 — asignaciones
  $('#tablaAsignaciones').innerHTML = `<thead class="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 font-bold sticky top-0">
    <tr><th class="px-3 py-2.5">Productor / Parcela</th><th class="px-3 py-2.5">Variedad</th><th class="px-3 py-2.5">Centro de acopio</th>
    <th class="px-3 py-2.5 text-right">Oferta</th><th class="px-3 py-2.5 text-right">Merma</th><th class="px-3 py-2.5 text-right">Neto</th>
    <th class="px-3 py-2.5">Comprador(es) asignado(s)</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${res.asignaciones.map((a) => `
      <tr class="hover:bg-slate-50/70">
        <td class="px-3 py-2"><p class="font-semibold text-slate-800">${esc(a.parcela)}</p><p class="text-[10px] text-slate-400">${esc(a.productor)} · ${esc(a.distrito)}</p></td>
        <td class="px-3 py-2 text-slate-600">${esc(a.variedad)}</td>
        <td class="px-3 py-2 text-slate-600">${esc(a.centro)}</td>
        <td class="px-3 py-2 text-right font-semibold">${num(a.oferta_t)} t</td>
        <td class="px-3 py-2 text-right text-amber-700">−${num(a.merma_t)} t <span class="text-[9px] text-slate-400">(${num(a.merma_pct, 1)}%)</span></td>
        <td class="px-3 py-2 text-right font-extrabold text-vid-800">${num(a.neto_t)} t</td>
        <td class="px-3 py-2 text-slate-500">${a.compradores.length ? a.compradores.map((c) => `<span class="inline-block mr-2">${esc(c.nombre)} <b class="text-slate-700">${num(c.t)} t</b></span>`).join('') : '<span class="text-slate-300">—</span>'}</td>
      </tr>`).join('')}</tbody>`;

  // Tabla 2 — rutas
  const colores = [...new Map(res.rutas.map((r) => [r.vehiculo_id, { placa: r.placa, color: r.color }])).values()];
  $('#rutasLeyenda').innerHTML = colores.map((v) => `<span class="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500"><span class="w-2 h-2 rounded-full" style="background:${v.color}"></span>${esc(v.placa)}</span>`).join('');
  $('#tablaRutas').innerHTML = `<thead class="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 font-bold sticky top-0">
    <tr><th class="px-3 py-2.5">Vehículo</th><th class="px-3 py-2.5">Tipo</th><th class="px-3 py-2.5">Secuencia exacta</th>
    <th class="px-3 py-2.5 text-right">Carga</th><th class="px-3 py-2.5 text-right">km</th><th class="px-3 py-2.5 text-right">Costo</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${res.rutas.map((r) => `
      <tr class="hover:bg-slate-50/70">
        <td class="px-3 py-2"><span class="inline-flex items-center gap-1.5 font-bold text-slate-800"><span class="w-2 h-2 rounded-full" style="background:${r.color}"></span>${esc(r.placa)}</span><span class="block text-[9px] text-slate-400">Viaje ${r.viaje}</span></td>
        <td class="px-3 py-2"><span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${r.tipo === 'Recolección' ? 'bg-vid-50 text-vid-800' : 'bg-uva-100 text-uva-800'}">${esc(r.tipo)}</span></td>
        <td class="px-3 py-2 max-w-[420px]"><div class="flex flex-wrap items-center gap-1">${r.secuencia.map((s, i) => `<span class="text-[10px] ${s.tipo === 'acopio' ? 'text-amber-700 font-bold' : 'text-slate-600'}">${s.orden}. ${esc(s.nombre)}${s.carga_t ? ` <b>(${num(s.carga_t)}t)</b>` : ''}</span>${i < r.secuencia.length - 1 ? '<i data-lucide="chevron-right" class="w-3 h-3 text-slate-300"></i>' : ''}`).join('')}</div></td>
        <td class="px-3 py-2 text-right font-semibold">${num(r.carga_t)} / ${num(r.capacidad_t)} t</td>
        <td class="px-3 py-2 text-right text-slate-600">${num(r.distancia_km)}</td>
        <td class="px-3 py-2 text-right font-bold text-vid-800">${money(r.costo_soles)}</td>
      </tr>`).join('')}</tbody>`;
}

// ── Dashboard ────────────────────────────────────────────────────────────────
function renderDashboard(res) {
  $('#heroJornada').textContent = new Date($('#jornadaInput').value + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#heroSocios').textContent = String(state.data.productores.filter((p) => p.activo !== false).length);
  $('#heroParcelas').textContent = String(state.data.parcelas.length);

  const m = res?.ok ? res.metricas : null;
  const ahorro = res?.ahorro ?? {};
  const kpis = m ? [
    { label: 'Costo logístico total', valor: money(m.costo_total), nota: `Ahorro ${pct(ahorro.costo_pct)} vs. convencional`, icon: 'wallet', color: 'vid', tendencia: 'down' },
    { label: 'Costo por tonelada', valor: `${money(m.costo_por_t)}/t`, nota: `Base: ${money(res.baseline.costo_por_t)}/t`, icon: 'coins', color: 'uva', tendencia: 'down' },
    { label: 'Aprovechamiento de flota', valor: `${num(m.aprovechamiento, 1)}%`, nota: `${m.viajes} viajes · ${m.vehiculos_usados} vehículos`, icon: 'gauge', color: 'vid', barra: m.aprovechamiento },
    { label: 'Volumen vs. merma', valor: `${num(m.recolectado_t)} t`, nota: `${num(m.merma_t)} t de merma estimada`, icon: 'grape', color: 'amber', alerta: m.merma_t > 0 },
    { label: 'Distancia total', valor: `${num(m.distancia_km)} km`, nota: `−${num(ahorro.distancia_pct, 1)}% vs. plan base`, icon: 'route', color: 'vid', tendencia: 'down' },
  ] : [
    { label: 'Costo logístico total', valor: '—', nota: 'Sin escenario resuelto', icon: 'wallet', color: 'slate' },
    { label: 'Costo por tonelada', valor: '—', nota: 'Sin escenario resuelto', icon: 'coins', color: 'slate' },
    { label: 'Aprovechamiento de flota', valor: '—', nota: 'Sin escenario resuelto', icon: 'gauge', color: 'slate' },
    { label: 'Volumen vs. merma', valor: '—', nota: 'Sin escenario resuelto', icon: 'grape', color: 'slate' },
    { label: 'Distancia total', valor: '—', nota: 'Sin escenario resuelto', icon: 'route', color: 'slate' },
  ];

  $('#kpiGrid').innerHTML = kpis.map((k) => `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-card p-4 hover:shadow-lg transition group">
      <div class="flex items-start justify-between mb-3">
        <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400 leading-tight max-w-[130px]">${k.label}</p>
        <div class="w-8 h-8 rounded-lg bg-${k.color}-50 flex items-center justify-center shrink-0">
          <i data-lucide="${k.icon}" class="w-4 h-4 text-${k.color}-${k.color === 'uva' ? '800' : '700'}"></i>
        </div>
      </div>
      <p class="font-display text-[22px] font-extrabold text-slate-900 leading-none tracking-tight">${k.valor}</p>
      <p class="text-[10px] mt-2 ${k.tendencia === 'down' ? 'text-vid-700 font-bold' : 'text-slate-500'}">${k.nota}</p>
      ${k.barra !== undefined ? `<div class="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-vid-600 rounded-full" style="width:${Math.min(100, k.barra)}%"></div></div>` : ''}
    </div>`).join('');

  const desglose = m?.desglose ?? {};
  $('#desgloseCostos').innerHTML = [
    ['Costo fijo flota', desglose.costo_fijo, 'bg-vid-700'],
    ['Costo variable km', desglose.costo_variable, 'bg-vid-400'],
    ['Operación acopio', desglose.costo_acopio, 'bg-amber-500'],
    ['Valor de merma', desglose.costo_merma, 'bg-rose-400'],
  ].map(([label, valor, color]) => `<div class="flex items-center justify-between text-[10px]">
    <span class="flex items-center gap-1.5 text-slate-500"><span class="w-2 h-2 rounded-full ${color}"></span>${label}</span>
    <span class="font-bold text-slate-700">${valor !== undefined ? money(valor) : '—'}</span></div>`).join('');

  const resumen = res?.resumen ?? {
    productores_atendidos: 0, productores_totales: state.data.productores.length,
    centros_activos: 0, centros_totales: state.data.centros_acopio.length,
    compradores_abastecidos: 0, compradores_totales: state.data.compradores.length,
  };
  const items = [
    ['resumenProductores', resumen.productores_atendidos, resumen.productores_totales, 'socios atendidos', 'bg-vid-600'],
    ['resumenCentros', resumen.centros_activos, resumen.centros_totales, 'centros operativos', 'bg-amber-500'],
    ['resumenCompradores', resumen.compradores_abastecidos, resumen.compradores_totales, 'destinos abastecidos', 'bg-uva-700'],
  ];
  items.forEach(([id, actual, total, label, color]) => {
    const p = total ? (actual / total) * 100 : 0;
    $(`#${id}`).innerHTML = `<div class="flex items-end justify-between mb-2">
      <p class="font-display text-2xl font-extrabold text-slate-900">${actual}<span class="text-sm text-slate-400 font-semibold"> / ${total}</span></p>
      <span class="text-[10px] font-bold text-slate-400 uppercase">${label}</span></div>
      <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${color} rounded-full transition-all duration-700" style="width:${p}%"></div></div>
      <p class="text-[10px] text-slate-400 mt-2">${num(p, 0)}% de cobertura de la jornada</p>`;
  });

  charts.actualizar(res);
}

// ── Reportes ─────────────────────────────────────────────────────────────────
function renderReporte(res) {
  const hay = !!res?.ok;
  $('#reporteVacio').classList.toggle('hidden', hay);
  $('#reporteContenido').classList.toggle('hidden', !hay);
  if (!hay) return;

  const a = res.ahorro;
  $('#reporteAhorros').innerHTML = [
    ['Ahorro en costo', `${num(a.costo_pct, 1)}%`, money(res.baseline.costo_total - res.metricas.costo_total), 'wallet', 'vid'],
    ['Menos kilómetros', `${num(a.distancia_pct, 1)}%`, `${num(res.baseline.distancia_km - res.metricas.distancia_km)} km evitados`, 'route', 'uva'],
    ['Menos tiempo', `${num(a.tiempo_pct, 1)}%`, `${num(res.baseline.tiempo_h - res.metricas.tiempo_h)} h evitadas`, 'clock', 'amber'],
    ['Menos viajes', `${num(a.viajes_pct, 1)}%`, `${res.baseline.viajes - res.metricas.viajes} viajes consolidados`, 'truck', 'vid'],
  ].map(([label, valor, nota, icon, color]) => `<div class="bg-white rounded-2xl border border-slate-200 shadow-card p-4">
    <p class="text-[10px] font-bold uppercase tracking-wide text-slate-400">${label}</p>
    <p class="font-display text-2xl font-extrabold text-${color}-700 mt-2">${valor}</p>
    <p class="text-[11px] text-slate-500 mt-1">${nota}</p>
    <i data-lucide="${icon}" class="w-4 h-4 text-slate-300 float-right -mt-8"></i>
  </div>`).join('');

  const filas = [
    ['Costo logístico total (S/)', 'costo_total', 'money'],
    ['Costo por tonelada (S//t)', 'costo_por_t', 'money'],
    ['Distancia total (km)', 'distancia_km', 'num'],
    ['Merma estimada (t)', 'merma_t', 'num'],
    ['Viajes / uso de flota', 'viajes', 'int'],
    ['Tiempo operativo (h)', 'tiempo_h', 'num'],
    ['Aprovechamiento (%)', 'aprovechamiento', 'pct'],
  ];
  const formatear = (v, tipo) => tipo === 'money' ? money(v) : tipo === 'int' ? String(v)
    : tipo === 'pct' ? `${num(v, 1)}%` : num(v);
  const delta = (b, o, tipo) => {
    if (tipo === 'pct' || tipo === 'merma' || b === 0) return `${num(((b - o) / Math.max(b, 1)) * 100, 1)}%`;
    return `${num(((b - o) / Math.max(b, 1)) * 100, 1)}%`;
  };

  $('#tablaComparativa').innerHTML = `<thead class="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 font-bold">
    <tr><th class="px-4 py-3">Indicador</th><th class="px-4 py-3 text-right">Convencional</th>
    <th class="px-4 py-3 text-right">Optimizado</th><th class="px-4 py-3 text-right">Variación</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${filas.map(([label, key, tipo]) => {
      const b = res.baseline[key] ?? 0;
      const o = res.metricas[key] ?? 0;
      const espeor = key === 'aprovechamiento' ? o >= b : o <= b;
      return `<tr class="hover:bg-slate-50/70">
        <td class="px-4 py-3 font-semibold text-slate-700">${label}</td>
        <td class="px-4 py-3 text-right text-slate-500">${formatear(b, tipo)}</td>
        <td class="px-4 py-3 text-right font-extrabold text-slate-900">${formatear(o, tipo)}</td>
        <td class="px-4 py-3 text-right"><span class="px-2 py-0.5 rounded-md text-[11px] font-bold ${espeor ? 'bg-vid-50 text-vid-800' : 'bg-rose-50 text-rose-700'}">${espeor ? '↓' : '↑'} ${delta(b, o, tipo)}</span></td>
      </tr>`;
    }).join('')}</tbody>`;

  charts.actualizar(res);
  iconos();
}

function exportarCSV() {
  const res = state.resultado;
  if (!res?.ok) { toast('Primero ejecute una optimización', 'warn'); return; }
  const lineas = [
    ['AgroOpti Cañete · Reporte de jornada'],
    ['Jornada', $('#jornadaInput').value], ['Campaña', $('#campanaSelect').value],
    ['Origen del modelo', res.origen], ['Generado', res.timestamp], [],
    ['INDICADOR', 'CONVENCIONAL', 'OPTIMIZADO', 'VARIACION %'],
    ['Costo total (S/)', res.baseline.costo_total, res.metricas.costo_total, res.ahorro.costo_pct],
    ['Costo por t (S/)', res.baseline.costo_por_t, res.metricas.costo_por_t, ''],
    ['Distancia (km)', res.baseline.distancia_km, res.metricas.distancia_km, res.ahorro.distancia_pct],
    ['Merma (t)', res.baseline.merma_t, res.metricas.merma_t, res.ahorro.merma_pct],
    ['Viajes', res.baseline.viajes, res.metricas.viajes, res.ahorro.viajes_pct],
    ['Tiempo (h)', res.baseline.tiempo_h, res.metricas.tiempo_h, res.ahorro.tiempo_pct],
    [], ['TABLA 1 · ASIGNACION Y BALANCE DE MASA'],
    ['Productor', 'Parcela', 'Variedad', 'Centro acopio', 'Oferta t', 'Merma t', 'Neto t', 'Compradores'],
    ...res.asignaciones.map((a) => [a.productor, a.parcela, a.variedad, a.centro, a.oferta_t, a.merma_t, a.neto_t,
      a.compradores.map((c) => `${c.nombre} (${c.t}t)`).join('; ')]),
    [], ['TABLA 2 · RUTAS POR VEHICULO'],
    ['Placa', 'Tipo ruta', 'Viaje', 'Secuencia', 'Carga t', 'Capacidad t', 'Distancia km', 'Costo S/'],
    ...res.rutas.map((r) => [r.placa, r.tipo, r.viaje,
      r.secuencia.map((s) => `${s.orden}.${s.nombre}`).join(' → '), r.carga_t, r.capacidad_t, r.distancia_km, r.costo_soles]),
  ];
  const csv = '\uFEFF' + lineas.map((fila) => fila.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `AgroOpti_Canete_${$('#jornadaInput').value}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Reporte CSV exportado', 'success');
}

// ── Arranque ─────────────────────────────────────────────────────────────────
async function init() {
  const hoy = new Date().toISOString().slice(0, 10);
  $('#jornadaInput').value = hoy;

  state.connection = await checkConnection();
  const supabaseActivo = state.connection.mode === 'supabase';
  $('#badgeSupabase').className = `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold border ${supabaseActivo ? 'bg-vid-50 border-vid-200 text-vid-800' : 'bg-amber-50 border-amber-200 text-amber-700'}`;
  $('#badgeSupabase').innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${supabaseActivo ? 'bg-vid-600' : 'bg-amber-500 pulse-dot'}"></span>${supabaseActivo ? 'Supabase conectado' : 'Modo local'}`;
  $('#badgeOrtools').innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span> Simulador OR`;

  state.data = await fetchAll();
  renderEntidades();
  charts.init();

  // Resuelve automáticamente la jornada para que la demo muestre datos al instante.
  await ejecutarOptimizacion(true);

  // Eventos de navegación
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => cambiarVista(b.dataset.view)));
  $('#menuBtn').addEventListener('click', () => {
    $('#sidebar').classList.toggle('-translate-x-full');
    $('#sidebarOverlay').classList.toggle('hidden');
  });
  $('#sidebarOverlay').addEventListener('click', () => {
    $('#sidebar').classList.add('-translate-x-full');
    $('#sidebarOverlay').classList.add('hidden');
  });

  // Topbar
  $('#btnRunTop').addEventListener('click', async () => {
    cambiarVista('optimizador');
    await ejecutarOptimizacion();
  });
  $('#jornadaInput').addEventListener('change', () => {
    $('#heroJornada').textContent = new Date($('#jornadaInput').value + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  });
  $('#campanaSelect').addEventListener('change', () => ejecutarOptimizacion(true));

  // Entidades
  $$('.tab-entidad').forEach((b) => b.addEventListener('click', () => {
    state.tab = b.dataset.tab;
    $$('.tab-entidad').forEach((x) => {
      const activo = x === b;
      x.classList.toggle('tab-active', activo);
      x.classList.toggle('text-slate-500', !activo);
    });
    $('#buscarEntidad').value = '';
    renderEntidades();
  }));
  $('#buscarEntidad').addEventListener('input', renderEntidades);
  $('#filtroEntidad').addEventListener('change', renderEntidades);
  $('#btnNuevo').addEventListener('click', () => abrirModal(state.tab));
  $('#modalCerrar').addEventListener('click', cerrarModal);
  $('#modalCancelar').addEventListener('click', cerrarModal);
  $('#modalBackdrop').addEventListener('click', (e) => { if (e.target.id === 'modalBackdrop') cerrarModal(); });
  $('#entityForm').addEventListener('submit', guardarEntidad);
  $('#tbodyEntidades').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-accion]');
    if (!btn) return;
    if (btn.dataset.accion === 'editar') abrirModal(btn.dataset.tabla, btn.dataset.id);
    else eliminarEntidad(btn.dataset.tabla, btn.dataset.id);
  });
  $('#resetDatos').addEventListener('click', async () => {
    if (!confirm('¿Restaurar los datos semilla originales de Cañete?')) return;
    state.data = await resetDemoData();
    renderEntidades();
    await ejecutarOptimizacion(true);
    toast('Datos semilla restaurados', 'success');
  });
  $('#btnLogout').addEventListener('click', cerrarSesion);

  // Optimizador
  $('#paramMerma').addEventListener('input', () => { $('#paramMermaVal').textContent = `${num($('#paramMerma').value, 1)}%`; });
  $('#btnOptimizar').addEventListener('click', () => ejecutarOptimizacion());

  // Mapa
  $$('[data-layer]').forEach((input) => input.addEventListener('change', () => mapa.toggleLayer(input.dataset.layer, input.checked)));
  $('#selectorVehiculo').addEventListener('change', (e) => mapa.seleccionarVehiculo(e.target.value));
  $('#btnAjustarMapa').addEventListener('click', () => {
    if (!mapa.map) return;
    const puntos = [...state.data.parcelas, ...state.data.centros_acopio, ...state.data.compradores];
    mapa.map.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng])).pad(0.12), { maxZoom: 13 });
  });

  // Reportes
  $('#btnExportar').addEventListener('click', exportarCSV);
  $('#btnImprimir').addEventListener('click', () => window.print());

  // Deep-link opcional: index.html#mapa, #optimizador, #reportes, etc.
  const vistaInicial = location.hash.replace('#', '');
  if (['dashboard', 'entidades', 'optimizador', 'mapa', 'reportes'].includes(vistaInicial)) {
    cambiarVista(vistaInicial);
  }

  iconos();
  console.info(`[AgroOpti] Listo · ${isDemo() ? 'modo demostración local' : 'Supabase conectado'} · ${state.data.parcelas.length} parcelas`);
}

document.addEventListener('DOMContentLoaded', iniciarAutenticacion);
