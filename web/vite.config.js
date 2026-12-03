import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// Sürüm numarasının tek kaynağı desktop/package.json; derleme sırasında arayüze gömülür.
const { version } = JSON.parse(readFileSync(new URL('../desktop/package.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: {
    port: 5173,
    host: true,
  },
});
