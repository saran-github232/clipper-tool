import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';

const FRAMEWORK_PACKAGES = [
  '/node_modules/react/',
  '/node_modules/react-dom/',
  '/node_modules/scheduler/',
  '/node_modules/react-router/',
  '/node_modules/react-router-dom/',
  '/node_modules/lucide-react/',
];

const APP_SHARED = [
  '/shared/frame-presets.mjs',
  '/src/api.ts',
  '/src/preferences.ts',
  '/src/frame-picker.tsx',
];

export default defineConfig({
  plugins: [react(), wasm()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('?raw')) return;
          const normalized = id.replace(/\\/g, '/');
          if (FRAMEWORK_PACKAGES.some((pkg) => normalized.includes(pkg))) {
            return 'react-vendor';
          }
          if (APP_SHARED.some((file) => normalized.includes(file))) {
            return 'app-shared';
          }
          if (
            normalized.includes('/vendor/artcraft-video-editor/src/') ||
            normalized.includes('/src/adapters.ts')
          ) {
            return 'editor-vendor';
          }
        },
      },
    },
  },
  optimizeDeps: { exclude: ['opencut-wasm'] },
  server: { host: '127.0.0.1' },
});
