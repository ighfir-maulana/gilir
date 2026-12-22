import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true },
  // assetsInlineLimit 0: font tidak disisipkan sebagai data:, karena CSP hanya mengizinkan font-src 'self'.
  build: { sourcemap: false, target: 'es2022', assetsInlineLimit: 0 },
  test: { environment: 'node' },
});
