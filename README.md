# Chancho

Aplicación web instalable (PWA) minimalista y local-first para llevar el control de **Efectivo** y **Tarjeta de Crédito** en **pesos dominicanos (RD$)** y **dólares (US$)**.

## Características principales
- **100% privada y local-first**: los datos se guardan en **IndexedDB** directamente en el dispositivo (funciona sin internet).
- **Efectivo y Tarjeta de Crédito en doble moneda (RD$ y US$)**: sub-balances reales independientes por moneda y total unificado en RD$ con tasa de cambio editable.
- **Límites independientes en Tarjeta**: barras de uso y disponible separadas para RD$ y US$, más ciclo de facturación con día de corte y fecha límite de pago.
- **Pago de tarjeta sin doble conteo**: abona a la deuda en RD$ o US$ desde efectivo (misma moneda o cruzada) o como pago externo sin duplicar gastos mensuales.
- **Presupuestos mensuales y plantillas rápidas**: alertas visuales al acercarse (≥80%) o exceder (≥100%) un presupuesto, y botones de 1 toque para gastos/ingresos frecuentes con opción de **Deshacer**.
- **Respaldo JSON**: exporta e importa todos tus datos en cualquier momento desde **Ajustes**.

## Cómo correr en local
Desde esta carpeta ejecuta:

```bash
python3 -m http.server 8000
```

Luego abre `http://localhost:8000` en tu navegador.

## Cómo instalar en el teléfono (iPhone / Android)
1. Publica esta carpeta en cualquier hosting estático con HTTPS (por ejemplo Vercel, Netlify o GitHub Pages) o ábrela en tu red local.
2. En **iPhone (Safari)**: toca **Compartir** → **Agregar a pantalla de inicio**.
3. En **Android (Chrome)**: toca el menú **⋮** → **Instalar aplicación**.
