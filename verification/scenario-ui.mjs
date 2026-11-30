import { chromium, expect } from '@playwright/test';

const target = new URL(process.env.PORTAL_BASE_URL ?? 'https://localhost:8443');
if (target.protocol !== 'https:' || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
  throw new Error('Los escenarios de verificación solo se ejecutan contra HTTPS de loopback.');
}
const mode = process.argv[2];
if (!['cierre', 'core'].includes(mode)) {
  throw new Error('Usa `node scenario-ui.mjs cierre` o `node scenario-ui.mjs core` con el simulador configurado.');
}

const browser = await chromium.launch({ channel: process.env.PORTAL_SCENARIO_CHANNEL || undefined });
try {
  const context = await browser.newContext({ baseURL: target.origin, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.goto('/ingreso');
  const status = page.getByTestId('movement-status');
  if (mode === 'cierre') {
    await expect(status).toContainText('En cierre contable');
    await expect(status).toContainText(/consolidados hasta/i);
    await expect(status).toContainText(/disponibles desde/i);
    console.log('UI: aviso de cierre, corte consolidado y disponibilidad verificados.');
  } else {
    await expect(status).toContainText(/servicio|disponible|reintenta|error|intenta/i);
    const retry = page.getByRole('button', { name: 'Reintentar consulta' });
    await expect(retry).toBeVisible();
    const nextResponse = page.waitForResponse((response) =>
      /\/api\/v1\/cuentas\/[^/]+\/movimientos/.test(response.url()) && response.status() === 503,
    );
    await retry.focus();
    await retry.press('Enter');
    await nextResponse;
    await expect(status).toContainText(/servicio|disponible|reintenta|error|intenta/i);
    console.log('UI: error 503 real, aviso recuperable y nuevo intento por teclado verificados.');
  }
} finally {
  await browser.close();
}
