// iPhone companion web app (docs/design-sync.md, option (a)). Static build: pwa/dist → any HTTPS static host.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Relative URLs so the app works under a sub-path (e.g. https://<user>.github.io/shoppiii/).
  base: './',
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  build: { outDir: 'dist', emptyOutDir: true, target: 'safari16' },
  server: { host: true },
  preview: { host: true },
});
