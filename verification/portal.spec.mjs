import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { arch, cpus, totalmem } from 'node:os';

const movements = /\/api\/v1\/cuentas\/[^/]+\/movimientos(?:\?|$)/;
const renewal = /\/api\/v1\/sesion\/renovacion$/;
const submitUrl = /\/api\/v1\/cuentas-destino$/;
const standard = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function audit(page, state) {
  const { violations } = await new AxeBuilder({ page }).withTags(standard).analyze();
  const summary = violations.map(({ id, impact, nodes }) => ({
    id, impact, targets: nodes.map(({ target }) => target),
  }));
  expect(summary, `axe: ${state}`).toEqual([]);
}

async function checkMotionSample(page, browserName) {
  const data = await page.evaluate(() => {
    const { longTasks, eventTimes } = window.portalSample;
    return {
      longTaskSupported: PerformanceObserver.supportedEntryTypes.includes('longtask'),
      eventTimingSupported: PerformanceObserver.supportedEntryTypes.includes('event'),
      longestTaskMs: longTasks.length ? Math.round(Math.max(...longTasks)) : null,
      longestObservedEventMs: eventTimes.length ? Math.round(Math.max(...eventTimes)) : null,
      renderedRows: document.querySelectorAll('[data-testid="movement-table"] tbody tr').length,
    };
  });
  let jsHeapUsedMiB = null;
  let jsHeapCommittedMiB = null;
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    try {
      const heap = await session.send('Runtime.getHeapUsage');
      jsHeapUsedMiB = Number((heap.usedSize / 1024 ** 2).toFixed(2));
      jsHeapCommittedMiB = Number((heap.totalSize / 1024 ** 2).toFixed(2));
    } finally {
      await session.detach();
    }
  }
  return { ...data, jsHeapUsedMiB, jsHeapCommittedMiB };
}

async function observeMotion(page) {
  await page.addInitScript(() => {
    // Synthetic measurements only; no field values, tokens or identifiers.
    const sample = { longTasks: [], eventTimes: [] };
    window.portalSample = sample;
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      new PerformanceObserver((list) => {
        sample.longTasks.push(...list.getEntries().map((entry) => entry.duration));
      }).observe({ type: 'longtask', buffered: true });
    }
    if (PerformanceObserver.supportedEntryTypes.includes('event')) {
      new PerformanceObserver((list) => {
        sample.eventTimes.push(...list.getEntries()
          .filter((entry) => entry.interactionId > 0).map((entry) => entry.duration));
      }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
    }
  });
}

test('consulta 50.000 movimientos por páginas y búsqueda; mide la vista y audita accesibilidad', async ({ page, browser, browserName }, info) => {
  await observeMotion(page);
  const navigationStarted = performance.now();
  const [firstCall] = await Promise.all([
    page.waitForResponse((response) => movements.test(response.url()) && response.ok()),
    page.goto('/ingreso'),
  ]);
  const table = page.getByTestId('movement-table');
  await expect(table.getByText('COM-0050000', { exact: true })).toBeVisible();
  const firstRowsMs = Math.round(performance.now() - navigationStarted);
  const initialRenderedRows = await table.locator('tbody tr').count();
  expect(initialRenderedRows).toBeLessThanOrEqual(100);
  const initial = await firstCall.json();
  expect(initial.totalElementos).toBe(50000);
  expect(initial.elementos.length).toBeLessThanOrEqual(100);
  expect(initial.elementos.length).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Movimientos', exact: true })).toBeVisible();

  const [secondCall] = await Promise.all([
    page.waitForResponse((response) => movements.test(response.url()) &&
      new URL(response.url()).searchParams.get('pagina') === '2' && response.ok()),
    page.getByRole('navigation', { name: 'Paginación de movimientos', exact: true })
      .getByRole('button', { name: 'Siguiente', exact: true }).click(),
  ]);
  const second = await secondCall.json();
  expect(second.pagina).toBe(2);
  expect(second.elementos[0].id).not.toBe(initial.elementos[0].id);
  await expect(table.getByText(second.elementos[0].referencia, { exact: true })).toBeVisible();

  // Check the opposite end without adding a jump-to-page control solely for tests.
  const lastUrl = new URL(firstCall.url());
  const finalPage = Math.ceil(initial.totalElementos / initial.limite);
  lastUrl.searchParams.set('pagina', String(finalPage));
  const authorization = (await firstCall.request().allHeaders()).authorization;
  expect(Boolean(authorization)).toBe(true);
  const lastCall = await page.request.get(lastUrl.toString(), { headers: { authorization } });
  expect(lastCall.status()).toBe(200);
  const last = await lastCall.json();
  expect(last.pagina).toBe(finalPage);
  expect(last.elementos.at(-1).referencia).toBe('REC-0000001');
  expect(last.elementos.every((item, index, entries) =>
    !index || Date.parse(entries[index - 1].fechaOperacion) > Date.parse(item.fechaOperacion),
  )).toBe(true);

  const search = page.getByLabel('Buscar movimientos', { exact: true });
  const searchStarted = performance.now();
  await search.pressSequentially('REC-0000001');
  await expect(table.getByText('REC-0000001', { exact: true })).toBeVisible();
  const searchResultMs = Math.round(performance.now() - searchStarted);

  const performanceSample = {
    browser: info.project.name,
    version: browser.version(),
    viewport: { width: 1366, height: 768 },
    host: { os: process.platform, arch: arch(), processor: cpus()[0]?.model ?? 'unknown', memoryGiB: Number((totalmem() / 1024 ** 3).toFixed(1)) },
    firstRowsMs,
    initialRenderedRows,
    searchResultMs,
    ...await checkMotionSample(page, browserName),
    jsHeapOnly: true,
  };
  console.log(JSON.stringify(performanceSample));
  const evidencePath = info.outputPath('rendimiento-local.json');
  await mkdir(dirname(evidencePath), { recursive: true });
  await writeFile(evidencePath, JSON.stringify(performanceSample, null, 2) + '\n', 'utf8');
  await info.attach('rendimiento-local', { path: evidencePath, contentType: 'application/json' });
  if (process.env.PORTAL_ENFORCE_PERF_BUDGET === '1') {
    expect(firstRowsMs).toBeLessThan(2000);
    if (performanceSample.longestTaskMs !== null) {
      expect(performanceSample.longestTaskMs).toBeLessThanOrEqual(200);
    }
  }

  await audit(page, 'consulta con resultados');

  await search.fill('');
  await page.getByRole('combobox', { name: 'Cuenta', exact: true }).selectOption('9003');
  const status = page.getByTestId('movement-status');
  await expect(status).toContainText(/sin movimientos|no hay movimientos|no encontramos movimientos|no se encontraron/i);
  await audit(page, 'consulta sin resultados');
});

test('inscripción por teclado, restauración de borrador sin OTP y seguridad de cookie', async ({ page }, info) => {
  const session = await page.request.get('/ingreso', { maxRedirects: 0 });
  expect(session.status()).toBe(302);
  const cookies = session.headersArray().filter(({ name }) => name.toLowerCase() === 'set-cookie');
  // Assertions consume booleans, not the credential.
  const cookieProperties = cookies.some(({ value }) =>
    /^rt=/.test(value) && /(?:;\s*)Secure(?:;|$)/i.test(value) &&
    /(?:;\s*)HttpOnly(?:;|$)/i.test(value) && /(?:;\s*)SameSite=Strict(?:;|$)/i.test(value));
  expect(cookieProperties).toBe(true);

  await page.goto('/cuentas-destino/nueva');
  const heading = page.getByRole('heading', { name: 'Inscribir cuenta destino', exact: true });
  await expect(heading).toBeVisible();
  expect(await page.evaluate(() => window.isSecureContext && Boolean(crypto.subtle))).toBe(true);
  expect(await page.evaluate(() => document.cookie.split(';').some((part) => part.trim().startsWith('rt=')))).toBe(false);
  await audit(page, 'formulario inicial');

  const bank = page.getByRole('combobox', { name: 'Entidad financiera', exact: true });
  await bank.focus();
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(12);
  await audit(page, 'selector de entidades abierto');
  await bank.pressSequentially('Andino');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Banco Andino de Fomento' })).toBeVisible();
  await bank.press('ArrowDown');
  await expect(bank).toHaveAttribute('aria-activedescendant', 'bank-option-0101');
  await bank.press('Enter');
  await expect(bank).toHaveValue('Banco Andino de Fomento');
  await expect(bank).toBeFocused();
  await expect(bank).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('combobox', { name: 'Tipo de cuenta', exact: true }).selectOption('AHORROS');
  const account = page.getByLabel('Número de cuenta', { exact: true });
  const accountNo = String(Date.now()).slice(-12);
  await account.fill(accountNo);
  await page.getByRole('combobox', { name: 'Tipo de documento', exact: true }).selectOption('CC');
  const document = page.getByLabel('Número de documento', { exact: true });
  await document.fill('1020304050');
  const holder = page.getByLabel('Nombre del titular', { exact: true });
  await holder.fill('Titular Sintético');
  await page.getByLabel('Alias (opcional)', { exact: true }).fill('Proveedor de prueba');
  const otp = page.getByLabel('Clave dinámica', { exact: true });
  await otp.fill('123450');

  await expect.poll(async () => await page.evaluate(() => Object.values(sessionStorage).join('|').length)).toBeGreaterThan(0);
  const hasPlaintext = await page.evaluate(([a, d, o]) =>
    Object.values(sessionStorage).join('|').includes(a) ||
    Object.values(sessionStorage).join('|').includes(d) ||
    Object.values(sessionStorage).join('|').includes(o), [accountNo, '1020304050', '123450']);
  expect(hasPlaintext).toBe(false);
  const [refresh] = await Promise.all([
    page.waitForResponse((response) => renewal.test(response.url()) && response.ok()),
    page.reload(),
  ]);
  expect(refresh.ok()).toBe(true);
  await expect(holder).toHaveValue('Titular Sintético');
  await expect(bank).toHaveValue('Banco Andino de Fomento');
  await expect(account).toHaveValue(accountNo);
  await expect(document).toHaveValue('1020304050');
  await expect(otp).toHaveValue('');

  // Avoid crossing the one-use demo code's minute boundary mid-submit.
  const remaining = 60_000 - Date.now() % 60_000;
  if (remaining < 3500) await new Promise((resolve) => setTimeout(resolve, remaining + 100));
  await otp.fill(String(Math.floor(Date.now() / 60_000) % 1_000_000).padStart(6, '0'));
  const submit = page.getByRole('button', { name: 'Inscribir cuenta', exact: true });
  await submit.focus();
  const [result] = await Promise.all([
    page.waitForResponse((response) => submitUrl.test(response.url()) && response.request().method() === 'POST'),
    page.keyboard.press('Enter'),
  ]);
  expect(result.status()).toBe(201);
  expect(['INSCRITA', 'EN_VALIDACION']).toContain((await result.json()).estado);
  await expect(page.getByText(/cuenta inscrita|en validación/i).first()).toBeVisible();
  await audit(page, 'formulario después de inscribir');
  info.annotations.push({ type: 'alcance', description: 'axe no demuestra WCAG completa ni sustituye un lector de pantalla.' });
});
