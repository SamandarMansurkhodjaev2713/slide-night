import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['PORT'] ?? 5207);
const metal =
  process.platform === 'darwin'
    ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
    : {};

export default defineConfig({
  testDir: 'tests',
  // One graphics card, one projector at a time.
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}/`, trace: 'off' },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium', launchOptions: metal },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    {
      name: 'phone',
      use: {
        ...devices['Pixel 7'],
        deviceScaleFactor: 1,
        channel: 'chromium',
        launchOptions: metal,
      },
    },
  ],
});
