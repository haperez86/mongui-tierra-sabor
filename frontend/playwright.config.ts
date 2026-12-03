import { defineConfig } from '@playwright/test';

/**
 * Responsive suite (Phase 1, S16). Runs the same specs at 360, 390, 768 and 1280 px wide with the system
 * Chrome (`channel: 'chrome'`, no browser download). The API is mocked in the tests, so no backend is needed.
 * Phone and tablet projects emulate a touch device so the viewport meta tag is honoured.
 */
export default defineConfig({
  testDir: './e2e',
  // Artifacts go here; screenshots the parent looks at are written to test-results/screens (kept between runs).
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: 'http://localhost:4202',
    channel: 'chrome',
    locale: 'es-CO',
    trace: 'off',
  },
  projects: [
    { name: 'phone-360', use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true } },
    { name: 'phone-390', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'tablet-768', use: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true } },
    { name: 'desktop-1280', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'npx ng serve --port 4202',
    url: 'http://localhost:4202',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
