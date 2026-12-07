import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test/browser', fullyParallel: false, workers: 1, timeout: 30000,
  // The app's own sources load as written, as in the app: its site scripts are made from function
  // text, and a transformed copy would write scripts the app never made and later refuses.
  build: { external: ['**/src/**'] },
  reporter: 'list', use: { browserName: 'chromium', headless: true, viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure' }
});
