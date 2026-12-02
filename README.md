# AgroOpti Cañete

Plataforma web de optimización logística para la cadena de uva de pequeños productores de **Imperial y Nuevo Imperial (Cañete, Lima, Perú)**. Incluye dashboard ejecutivo, CRUD de entidades, motor MILP + VRP con conexión a FastAPI/OR-Tools, mapa GIS y reportes académicos.

## 🚀 Ejecutar la demo (sin configuración)

El proyecto funciona **inmediatamente** con datos semilla realistas almacenados en `localStorage` (20 socios ADADEC, 20 parcelas, 6 vehículos, 3 centros de acopio y 4 compradores).

Los módulos ES requieren servirse por HTTP (no abrir con `file://`):

```bash
python -m http.server 8080
```

Luego abrir: **http://localhost:8080**

> Requiere conexión a internet para los CDN de Tailwind, Leaflet, Chart.js, Supabase JS y Lucide.

## 🔗 Supabase (ya conectado)

El proyecto apunta al Supabase **`feiwnmksscsmwykndwng`** configurado en `js/supabaseClient.js`:

```js
export const SUPABASE_URL = 'https://feiwnmksscsmwykndwng.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...';
export const SUPABASE_JWKS_URL = 'https://feiwnmksscsmwykndwng.supabase.co/auth/v1/.well-known/jwks.json';
```

El esquema `supabase/schema.sql` ya está aplicado: `productores`, `parcelas`, `vehiculos`, `centros_acopio`, `compradores`, `escenarios_optimizacion` y `resultados_rutas`.

El badge del topbar mostrará **“Supabase conectado”**. Si la conexión falla, la app vuelve automáticamente al modo local sin interrumpir la demo.

> 🔒 **Seguridad:** solo la clave *publishable* (`sb_publishable_...`) va en el frontend. La clave secreta (`sb_secret_...`) **nunca** debe incluirse en el navegador: expuesta permitiría saltarse RLS. Úsala únicamente en un backend/Edge Function. Si la compartiste en texto plano, rótala desde el panel de Supabase.

> Las políticas RLS del script son permisivas y están pensadas **solo para la exposición académica**. En producción deben sustituirse por autenticación y roles.

## 🔐 Login de administradores

La app arranca con una pantalla de acceso. Solo pueden entrar las cuentas autorizadas que estén en `ADMIN_EMAILS` (`js/supabaseClient.js`) y existan en **Supabase Auth**.

- Cuenta creada: `admin@agroopti.pe` (cambia la contraseña desde **Authentication → Users**).
- Para agregar otro administrador: créalo en Supabase Auth y añade su correo a `ADMIN_EMAILS`.
- Sin conexión o sin cliente Supabase, el modo demo local acepta `admin / agroopti`.

> ⚠️ El login es una barrera de interfaz, no un sistema de seguridad completo. En producción desactiva el registro público en Supabase Auth y ejecuta `supabase/auth_rls.sql`, que reemplaza las políticas permisivas por acceso exclusivo del correo administrador autenticado.

## 🧠 Conectar el motor Python / OR-Tools

Dejar la URL base del servicio en `js/supabaseClient.js`:

```js
export const FASTAPI_URL = 'http://127.0.0.1:8000';
```

El contrato esperado es:

```http
POST /api/optimize
Content-Type: application/json

{
  "productores": [...],
  "parcelas": [...],
  "vehiculos": [...],
  "centros_acopio": [...],
  "compradores": [...],
  "parametros": {
    "merma_max_pct": 6,
    "prioridad": "costo",        // o "tiempo"
    "flota_heterogenea": true,
    "balance_masa": true
  }
}
```

Si el servicio no responde en 4 segundos o no está configurado, se ejecuta el **simulador heurístico local** (asignación por distancia/merma/ocupación, balance de masa y VRP capacitado multi-viaje). La UI es idéntica en ambos casos.

## 📁 Estructura

```
.
├── index.html                 # SPA completa (5 vistas + modal + estilos de impresión)
├── assets/
│   └── img/                   # Ilustraciones SVG (hero, cadena de valor, variedades, flota)
├── js/
│   ├── app.js                 # Orquestador: navegación, CRUD, reportes, exports
│   ├── supabaseClient.js      # Cliente Supabase + fallback localStorage + seed data
│   ├── optimizerService.js    # FastAPI + simulador MILP/VRP local + diagnósticos
│   ├── mapManager.js          # Leaflet: capas, marcadores SVG, rutas, itinerario
│   └── charts.js              # Chart.js: comparativa, composición de costo y ahorro
├── supabase/
│   └── schema.sql             # Tablas, relaciones, RLS demo y datos semilla
└── README.md
```

## 🧪 Pruebas rápidas sugeridas para la exposición

- **Escenario factible:** botón *Ejecutar optimización integrada* → 20/20 productores, 3/3 acopios, 4/4 compradores.
- **Diagnóstico de merma:** subir la merma máxima a 2% → alerta *“Tasa de merma inalcanzable”*.
- **Diagnóstico de flota:** desactivar *Flota heterogénea* o eliminar vehículos → *“Déficit de capacidad de transporte: faltan X toneladas de flota”*.
- **Diagnóstico de demanda:** editar compradores y duplicar demanda → *“Déficit de oferta agrícola”*.
- **CRUD:** crear una parcela con el mini-mapa → vuelve a optimizarse automáticamente.
- **GIS:** vista `#mapa`, activar/desactivar capas y elegir un vehículo para ver su itinerario.
- **Reportes:** exportar CSV e imprimir/PDF (diseño A4 apaisado).
