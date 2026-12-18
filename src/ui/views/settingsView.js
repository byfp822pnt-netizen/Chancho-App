import { escapeHtml, round2 } from '../../lib/formatters.js';

export function renderSettingsView(container, store) {
  const { settings } = store.state;

  container.innerHTML = `
    <header class="top-header">
      <div>
        <h1 class="brand-title">Ajustes</h1>
        <p class="brand-subtitle">Configura tu plan, tasa y apariencia</p>
      </div>
    </header>

    <!-- Monthly Plan, Exchange Rate & Credit Card -->
    <form class="card settings-group" id="settings-form" novalidate>
      <h2 class="section-title">Plan mensual 50/50</h2>

      <div class="field-grid-2">
        <div class="field">
          <label class="field-label" for="set-salary">Salario mensual (RD$)</label>
          <input id="set-salary" class="input tabular-nums" type="number" inputmode="decimal" step="100" min="0" value="${escapeHtml(settings.monthlySalaryDOP)}" />
        </div>
        <div class="field">
          <label class="field-label" for="set-savings-pct">Meta de ahorro (%)</label>
          <input id="set-savings-pct" class="input tabular-nums" type="number" inputmode="numeric" min="0" max="100" value="${escapeHtml(settings.savingsGoalPct)}" />
        </div>
      </div>

      <h2 class="section-title" style="margin-top:6px;">Tasa de cambio</h2>

      <div class="field">
        <label class="field-label" for="set-rate">Tasa de cambio (RD$ por 1 US$)</label>
        <input id="set-rate" class="input tabular-nums" type="number" inputmode="decimal" step="0.01" min="0.01" value="${escapeHtml(settings.exchangeRate)}" />
      </div>

      <button type="submit" class="btn btn-primary btn-block">Guardar configuración</button>
    </form>

    <!-- Appearance -->
    <section class="card settings-group">
      <h2 class="section-title">Apariencia</h2>
      <div class="segmented">
        <button type="button" class="seg-btn ${settings.theme === 'light' ? 'active' : ''}" data-theme-opt="light">Claro</button>
        <button type="button" class="seg-btn ${settings.theme === 'dark' ? 'active' : ''}" data-theme-opt="dark">Oscuro</button>
        <button type="button" class="seg-btn ${settings.theme === 'system' ? 'active' : ''}" data-theme-opt="system">Sistema</button>
      </div>
    </section>
  `;

  container.querySelector('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const monthlySalaryDOP = Math.max(0, round2(Number(container.querySelector('#set-salary').value) || 0));
    const savingsGoalPct = Math.min(100, Math.max(0, Math.round(Number(container.querySelector('#set-savings-pct').value) || 0)));
    const rate = Math.max(0.01, round2(Number(container.querySelector('#set-rate').value) || 60));

    await store.updateSettings({
      monthlySalaryDOP,
      savingsGoalPct,
      exchangeRate: rate,
    });
    store.showToast('Configuración guardada');
  });

  container.querySelectorAll('[data-theme-opt]').forEach((btn) => {
    btn.addEventListener('click', () => store.updateSettings({ theme: btn.dataset.themeOpt }));
  });
}
