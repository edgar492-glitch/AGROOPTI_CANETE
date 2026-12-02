/**
 * AgroOpti Cañete — Gráficos comparativos (Chart.js)
 * --------------------------------------------------------------------------
 * Contrasta la planificación convencional frente al modelo MILP + VRP.
 * El gráfico principal usa índices relativos (Convencional = 100) para que
 * magnitudes distintas (S/, km, viajes, horas, t) sean comparables en una
 * sola vista; los tooltips muestran siempre el valor absoluto.
 */

const VERDE = '#15803d';
const VERDE_CLARO = '#4ade80';
const BORGOÑA = '#6b21a8';
const GRIS = '#94a3b8';
const AMBAR = '#f59e0b';

const money = (v) => `S/ ${Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v, d = 2) => Number(v ?? 0).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });

export class ChartsManager {
  constructor() {
    this.comparativa = null;
    this.composicion = null;
    this.ahorro = null;
  }

  init() {
    if (!window.Chart) { console.error('[AgroOpti] Chart.js no disponible'); return; }
    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.color = '#64748b';
    Chart.defaults.plugins.tooltip.backgroundColor = '#0f172a';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.titleFont = { weight: 'bold', size: 12 };

    const cmp = document.getElementById('chartComparativa');
    const comp = document.getElementById('chartComposicion');
    const aho = document.getElementById('chartAhorro');

    if (cmp && !this.comparativa) {
      this.comparativa = new Chart(cmp, {
        type: 'bar',
        data: {
          labels: ['Costo total', 'Distancia', 'Viajes / flota', 'Tiempo', 'Merma'],
          datasets: [
            { label: 'Convencional', data: [100, 100, 100, 100, 100], backgroundColor: GRIS, borderRadius: 5, barPercentage: 0.7 },
            { label: 'Optimizado', data: [70, 70, 70, 70, 70], backgroundColor: VERDE, borderRadius: 5, barPercentage: 0.7 },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', padding: 16 } },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const absolutos = ctx.chart.$absolutos?.[ctx.dataIndex] ?? {};
                  const valor = absolutos[ctx.dataset.label === 'Optimizado' ? 'opt' : 'base'] ?? 0;
                  const sufijo = absolutos.unidad ?? '';
                  return ` ${ctx.dataset.label}: ${num(valor)} ${sufijo}`;
                },
                afterBody: (items) => {
                  const item = items[0];
                  const valor = item.chart?.$ahorros?.[item.dataIndex] ?? 0;
                  return `Ahorro vs. convencional: ${num(valor, 1)}%`;
                },
              },
            },
          },
          scales: {
            y: {
              beginAtZero: true, suggestedMax: 115,
              title: { display: true, text: 'Índice relativo (base = 100)' },
              grid: { color: '#f1f5f9' },
            },
            x: { grid: { display: false } },
          },
        },
      });
    }

    if (comp && !this.composicion) {
      this.composicion = new Chart(comp, {
        type: 'doughnut',
        data: {
          labels: ['Combustible / km', 'Costo fijo flota', 'Operación acopio', 'Valor de merma'],
          datasets: [{ data: [1, 1, 1, 1], backgroundColor: [VERDE, BORGOÑA, AMBAR, '#f87171'], borderWidth: 0, hoverOffset: 6 }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '68%',
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'circle', padding: 12, font: { size: 10 } } },
            tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${money(ctx.raw)}` } },
          },
        },
      });
    }

    if (aho && !this.ahorro) {
      this.ahorro = new Chart(aho, {
        type: 'bar',
        data: {
          labels: ['Costo', 'Kilómetros', 'Tiempo', 'Viajes'],
          datasets: [{
            label: 'Ahorro %', data: [0, 0, 0, 0],
            backgroundColor: [VERDE, VERDE_CLARO, BORGOÑA, '#c084fc'],
            borderRadius: 6, barPercentage: 0.65,
          }],
        },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => ` ${num(ctx.raw, 1)}% de ahorro` } } },
          scales: { x: { beginAtZero: true, suggestedMax: 60, grid: { color: '#f1f5f9' }, ticks: { callback: (v) => `${v}%` } }, y: { grid: { display: false } } },
        },
      });
    }
  }

  /** Actualiza todos los gráficos a partir del resultado del optimizador. */
  actualizar(resultado) {
    if (!window.Chart) return;
    this.init();
    if (!resultado?.ok || !resultado.metricas) return;

    const base = resultado.baseline ?? {};
    const opt = resultado.metricas ?? {};
    const claves = [
      ['costo_total', 'S/'], ['distancia_km', 'km'], ['viajes', 'viajes'], ['tiempo_h', 'h'], ['merma_t', 't'],
    ];
    const indices = [];
    const absolutos = [];
    const ahorros = [];

    claves.forEach(([key, unidad]) => {
      const b = Number(base[key] ?? 0);
      const o = Number(opt[key] ?? 0);
      indices.push(b > 0 ? Math.round((o / b) * 100) : 100);
      absolutos.push({ base: b, opt: o, unidad });
      ahorros.push(b > 0 ? ((b - o) / b) * 100 : 0);
    });

    if (this.comparativa) {
      this.comparativa.data.datasets[1].data = indices;
      this.comparativa.$absolutos = absolutos;
      this.comparativa.$ahorros = ahorros;
      this.comparativa.update();
    }

    if (this.composicion) {
      const d = opt.desglose ?? {};
      this.composicion.data.datasets[0].data = [
        d.costo_variable ?? 0, d.costo_fijo ?? 0, d.costo_acopio ?? 0, d.costo_merma ?? 0,
      ];
      this.composicion.update();
    }

    if (this.ahorro) {
      this.ahorro.data.datasets[0].data = [
        resultado.ahorro?.costo_pct ?? 0,
        resultado.ahorro?.distancia_pct ?? 0,
        resultado.ahorro?.tiempo_pct ?? 0,
        resultado.ahorro?.viajes_pct ?? 0,
      ];
      this.ahorro.update();
    }
  }
}

export const formatoMoney = money;
