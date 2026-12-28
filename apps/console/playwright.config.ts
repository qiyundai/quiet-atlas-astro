import { defineConfig } from '@playwright/test';

const port = 8811;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: 'test/browser',
  outputDir: '.test-build/browser',
  reporter: 'list',
  use: { baseURL, screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 960 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
  ],
  webServer: {
    command: `node node_modules/wrangler/bin/wrangler.js dev --env local --ip 127.0.0.1 --port ${port} --local`,
    url: baseURL
  }
});
