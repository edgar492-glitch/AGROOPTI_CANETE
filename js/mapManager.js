/**
 * AgroOpti Cañete — Gestor del mapa GIS (Leaflet + OpenStreetMap)
 * --------------------------------------------------------------------------
 * Capas: parcelas, centros de acopio, compradores y polilíneas de ruta.
 * Incluye popups con orden de visita, selector de vehículo e itinerario,
 * además de un mini-mapa reutilizable para el formulario de parcelas.
 */

const CENTRO_INICIAL = [-13.0600, -76.3520];

const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const num = (v, d = 2) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : '0.00';

/** Iconos SVG incrustados en divIcon (sin depender de imágenes externas). */
function icono(tipo, color, etiqueta = '') {
  const svg = {
    parcela: '<path d="M12 2.6 21 7.4v9.2L12 21.4 3 16.6V7.4z"/><path d="M7.5 12.2c2.6-3.4 6.8-3.4 9 0-2.6 3.4-6.8 3.4-9 0z"/><circle cx="12" cy="12.2" r="1.2"/>',
    acopio: '<path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 21v-6h8v6M8 11.5h8"/>',
    comprador: '<path d="M4 7h16l-1.2 13H5.2z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/>',
    acopioRuta: '<circle cx="12" cy="12" r="6"/>',
  }[tipo] ?? '<circle cx="12" cy="12" r="6"/>';

  const badge = etiqueta
    ? `<span class="ao-pin-badge" style="background:${color}">${esc(etiqueta)}</span>` : '';

  return L.divIcon({
    className: 'ao-marker-wrap',
    html: `<div class="ao-marker" style="--ao-color:${color}">
             <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
                  stroke="${color}" stroke-width="1.8" stroke-linecap="round"
                  stroke-linejoin="round">${svg}</svg>
           </div>${badge}`,
    iconSize: [38, 42],
    iconAnchor: [19, 36],
    popupAnchor: [0, -34],
  });
}

export class MapManager {
  constructor() {
    this.map = null;
    this.capas = {};
    this.visible = { parcelas: true, acopios: true, compradores: true, rutas: true };
    this.vehiculos = [];
    this.rutas = [];
    this.datos = null;
    this.resultado = null;
    this.vehiculoSeleccionado = 'todos';
    this.marcadores = new Map();
  }

  init(elementId = 'mapaPrincipal') {
    if (!window.L) { console.error('[AgroOpti] Leaflet no disponible'); return; }
    if (this.map) { this.map.invalidateSize(); return; }

    this.map = L.map(elementId, {
      center: CENTRO_INICIAL,
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(this.map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(this.map);

    this.capas.rutas = L.layerGroup().addTo(this.map);
    this.capas.parcelas = L.layerGroup().addTo(this.map);
    this.capas.acopios = L.layerGroup().addTo(this.map);
    this.capas.compradores = L.layerGroup().addTo(this.map);

    this.renderItinerario();
  }

  invalidate() { if (this.map) setTimeout(() => this.map.invalidateSize(), 120); }

  /** Carga entidades y resultados del optimizador en el mapa. */
  setData(datos, resultado) {
    if (!this.map) this.init();
    if (!this.map) return;
    this.datos = datos;
    this.resultado = resultado;
    this.rutas = resultado?.rutas ?? [];
    this.vehiculos = [...new Map(this.rutas.map((r) => [r.vehiculo_id, {
      id: r.vehiculo_id, placa: r.placa, color: r.color, tipo: r.tipo_vehiculo,
    }])).values()];

    Object.values(this.capas).forEach((capa) => capa.clearLayers());
    this.marcadores.clear();

    // Índice de visitas por nodo (para badges #1, #2, ...)
    const visitas = new Map();
    this.rutas.forEach((ruta) => {
      ruta.secuencia.filter((s) => s.tipo !== 'acopio').forEach((s) => {
        if (!visitas.has(s.id)) visitas.set(s.id, []);
        visitas.get(s.id).push({ orden: s.orden, placa: ruta.placa, color: ruta.color, tipo: ruta.tipo });
      });
    });

    const productores = new Map((datos.productores ?? []).map((p) => [p.id, p]));
    const puntos = [];

    (datos.parcelas ?? []).forEach((p) => {
      const prod = productores.get(p.productor_id);
      const visita = visitas.get(p.id);
      const marker = L.marker([p.lat, p.lng], {
        icon: icono('parcela', '#15803d', visita ? `#${Math.min(...visita.map((v) => v.orden))}` : ''),
      });
      marker.bindPopup(this.popupNodo({
        titulo: p.nombre,
        subtitulo: `${prod?.nombre ?? 'Productor'} · ${prod?.distrito ?? '—'}`,
        color: '#15803d',
        filas: [
          ['Variedad', p.variedad],
          ['Hectáreas', `${num(p.hectareas)} ha`],
          ['Oferta', `${num(p.oferta_t)} t`],
          ['Asociación', prod?.asociacion ?? '—'],
          ...(visita ? [['Orden de visita', `#${visita[0].orden} · ${visita[0].placa}`]] : []),
        ],
      }));
      marker.addTo(this.capas.parcelas);
      this.marcadores.set(p.id, marker);
      puntos.push([p.lat, p.lng]);
    });

    (datos.centros_acopio ?? []).forEach((c) => {
      const marker = L.marker([c.lat, c.lng], { icon: icono('acopio', '#b45309') });
      const usadas = (datos.parcelas ?? []).filter((p) => p.id);
      marker.bindPopup(this.popupNodo({
        titulo: c.nombre,
        subtitulo: 'Centro de acopio activo',
        color: '#b45309',
        filas: [
          ['Capacidad', `${num(c.capacidad_t)} t`],
          ['Costo operativo', `S/ ${num(c.costo_ops_t)}/t`],
          ['Merma', `${num(c.merma_pct)} %`],
          ['Rutas programadas', String(this.rutas.filter((r) => r.centro_id === c.id).length)],
          ['Parcelas en zona', String(usadas.length)],
        ],
      }));
      marker.addTo(this.capas.acopios);
      puntos.push([c.lat, c.lng]);
    });

    (datos.compradores ?? []).forEach((b) => {
      const visita = visitas.get(b.id);
      const marker = L.marker([b.lat, b.lng], {
        icon: icono('comprador', '#6b21a8', visita ? `#${Math.min(...visita.map((v) => v.orden))}` : ''),
      });
      const flujo = (resultado?.flujos ?? []).filter((f) => f.comprador_id === b.id);
      marker.bindPopup(this.popupNodo({
        titulo: b.nombre,
        subtitulo: 'Comprador / destino',
        color: '#6b21a8',
        filas: [
          ['Demanda', `${num(b.demanda_t)} t`],
          ['Recibido', `${num(flujo.reduce((s, f) => s + f.t, 0))} t`],
          ['Ventana', b.ventana_horaria],
          ...(visita ? [['Orden de visita', `#${visita[0].orden} · ${visita[0].placa}`]] : []),
        ],
      }));
      marker.addTo(this.capas.compradores);
      this.marcadores.set(b.id, marker);
      puntos.push([b.lat, b.lng]);
    });

    this.rutas.forEach((ruta) => {
      const coords = ruta.secuencia.map((s) => [s.lat, s.lng]);
      const linea = L.polyline(coords, {
        color: ruta.color,
        weight: 3,
        opacity: 0.75,
        dashArray: ruta.tipo === 'Distribución' ? '7 6' : null,
      });
      linea.bindPopup(`<div class="ao-popup"><strong style="color:${ruta.color}">${esc(ruta.placa)} · ${esc(ruta.tipo)}</strong><br>
        ${num(ruta.distancia_km)} km · ${num(ruta.carga_t)} t · S/ ${num(ruta.costo_soles)}</div>`);
      linea._aoVehiculo = ruta.vehiculo_id;
      linea.addTo(this.capas.rutas);
    });

    if (puntos.length) {
      this.map.fitBounds(L.latLngBounds(puntos).pad(0.12), { maxZoom: 13 });
    }
    this.aplicarVisibilidad();
    this.actualizarSelectorVehiculos();
    this.renderItinerario();
    setTimeout(() => this.map.invalidateSize(), 150);
  }

  popupNodo({ titulo, subtitulo, color, filas }) {
    return `<div class="ao-popup">
      <div class="ao-popup-title" style="color:${color}">${esc(titulo)}</div>
      <div class="ao-popup-sub">${esc(subtitulo)}</div>
      <table class="ao-popup-table">${filas.map(([k, v]) =>
        `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
    </div>`;
  }

  toggleLayer(nombre, visible) {
    if (!(nombre in this.visible)) return;
    this.visible[nombre] = visible;
    this.aplicarVisibilidad();
  }

  aplicarVisibilidad() {
    const alias = { parcelas: 'parcelas', acopios: 'acopios', compradores: 'compradores', rutas: 'rutas' };
    Object.entries(alias).forEach(([key, capa]) => {
      if (!this.capas[capa] || !this.map) return;
      if (this.visible[key]) this.capas[capa].addTo(this.map);
      else this.map.removeLayer(this.capas[capa]);
    });
  }

  actualizarSelectorVehiculos() {
    const select = document.getElementById('selectorVehiculo');
    if (!select) return;
    select.innerHTML = `<option value="todos">Todos los vehículos (${this.vehiculos.length})</option>`
      + this.vehiculos.map((v) => `<option value="${esc(v.id)}">${esc(v.placa)} · ${esc(v.tipo)}</option>`).join('');
    select.value = this.vehiculoSeleccionado;
  }

  seleccionarVehiculo(id) {
    this.vehiculoSeleccionado = id;
    if (!this.map) return;
    this.capas.rutas.eachLayer((layer) => {
      const activa = id === 'todos' || layer._aoVehiculo === id;
      layer.setStyle({ opacity: activa ? 0.95 : 0.1, weight: activa ? 4 : 2 });
    });
    Object.entries({ parcelas: 'parcelas', compradores: 'compradores' }).forEach(([key, capa]) => {
      this.capas[capa].eachLayer((marker) => {
        const markerId = [...this.marcadores.entries()].find(([, m]) => m === marker)?.[0];
        const visitado = this.rutas.some((r) => (id === 'todos' || r.vehiculo_id === id)
          && r.secuencia.some((s) => s.id === markerId));
        marker.setOpacity(id === 'todos' || visitado ? 1 : 0.28);
      });
    });
    this.renderItinerario();
  }

  renderItinerario() {
    const contenedor = document.getElementById('itinerarioVehiculo');
    if (!contenedor) return;
    const filtradas = this.rutas.filter((r) => this.vehiculoSeleccionado === 'todos'
      || r.vehiculo_id === this.vehiculoSeleccionado);

    if (!filtradas.length) {
      contenedor.innerHTML = `<div class="flex flex-col items-center justify-center py-8 text-center text-slate-400">
        <i data-lucide="route" class="w-8 h-8 mb-2"></i>
        <p class="text-sm font-medium">Sin rutas para mostrar</p>
        <p class="text-xs mt-1">Ejecute una optimización para generar itinerarios.</p>
      </div>`;
      if (window.lucide) lucide.createIcons({ nodes: [contenedor] });
      return;
    }

    contenedor.innerHTML = filtradas.slice(0, 12).map((ruta) => `
      <div class="border border-slate-200 rounded-xl p-3 mb-2 bg-white hover:shadow-sm transition">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <span class="w-2.5 h-2.5 rounded-full" style="background:${ruta.color}"></span>
            ${esc(ruta.placa)} · ${esc(ruta.tipo)}
          </span>
          <span class="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Viaje ${ruta.viaje}</span>
        </div>
        <ol class="space-y-1.5">
          ${ruta.secuencia.map((s) => `
            <li class="flex items-start gap-2 text-xs">
              <span class="mt-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0"
                    style="background:${s.tipo === 'acopio' ? '#fef3c7' : ruta.color + '1a'};color:${s.tipo === 'acopio' ? '#b45309' : ruta.color}">
                ${s.orden}
              </span>
              <span class="text-slate-600 leading-tight">${esc(s.nombre)}
                ${s.carga_t ? `<span class="text-slate-400">· ${num(s.carga_t)} t</span>` : ''}
              </span>
            </li>`).join('')}
        </ol>
        <div class="mt-2 pt-2 border-t border-slate-100 flex justify-between text-[11px] font-semibold text-slate-500">
          <span>${num(ruta.distancia_km)} km</span><span>S/ ${num(ruta.costo_soles)}</span>
        </div>
      </div>`).join('');
  }

  enfocar(id) {
    const marker = this.marcadores.get(id);
    if (marker && this.map) {
      this.map.setView(marker.getLatLng(), 15);
      marker.openPopup();
    }
  }
}

/** Mini-mapa para elegir coordenadas GPS en el modal de parcelas. */
export function createMiniMap(containerId, initial, onPick) {
  const el = document.getElementById(containerId);
  if (!el || !window.L) return null;
  el.innerHTML = '';
  const lat = Number(initial?.lat) || -13.0600;
  const lng = Number(initial?.lng) || -76.3520;
  const map = L.map(containerId, { center: [lat, lng], zoom: 12, zoomControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  const marker = L.marker([lat, lng], { draggable: true, icon: icono('parcela', '#15803d') }).addTo(map);

  const emitir = () => onPick?.({ lat: marker.getLatLng().lat, lng: marker.getLatLng().lng });
  map.on('click', (e) => { marker.setLatLng(e.latlng); emitir(); });
  marker.on('dragend', emitir);
  setTimeout(() => map.invalidateSize(), 180);
  return map;
}
