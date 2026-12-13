import { defineConfig, devices } from '@playwright/test';
import { SUPABASE_URL } from './e2e/fake-supabase.mjs';

const port = 4173;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}/suma-operacoes/`,
    trace: 'off',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [{ name: 'celular', use: { ...devices['Pixel 7'] } }],
  webServer: {
    // Build separado (dist-e2e) apontando para o Supabase simulado.
    command: `vite build --config pages/vite.config.ts --outDir ../dist-e2e && vite preview --config pages/vite.config.ts --outDir ../dist-e2e --port ${port} --strictPort --host 127.0.0.1`,
    env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake' },
    url: `http://127.0.0.1:${port}/suma-operacoes/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
