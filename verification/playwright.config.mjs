import { defineConfig } from '@playwright/test';

const base = new URL(process.env.PORTAL_BASE_URL ?? 'https://localhost:8443');
if (base.protocol !== 'https:' || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Las pruebas que inscriben datos sintéticos solo se ejecutan en HTTPS de loopback.');
}
const channels = (process.env.PORTAL_BROWSER_CHANNELS ?? '').split(',').filter(Boolean);
const knownChannels = channels.filter((channel) => ['chrome', 'msedge'].includes(channel));
const chromium = { name: 'Chromium', use: { browserName: 'chromium' } };
const branded = knownChannels.map((channel) => ({ name: channel, use: { browserName: 'chromium', channel } }));

export default defineConfig({
  testDir: '.',
  testMatch: /portal\.spec\.mjs$/,
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  preserveOutput: 'always',
  use: {
    baseURL: base.origin,
    ignoreHTTPSErrors: true,
    viewport: { width: 1366, height: 768 },
    locale: 'es-CO',
    timezoneId: 'America/Bogota',
    actionTimeout: 8_000,
    navigationTimeout: 15_000,
    trace: 'off',
  },
  projects: [
    ...(knownChannels.includes('chrome') ? branded : [chromium, ...branded]),
    { name: 'Firefox (Playwright)', use: { browserName: 'firefox' } },
  ],
});
