import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: process.env.VITE_BASE_PATH ?? '/',
    // Android 10 devices may ship older System WebView/Chromium versions.
    // Transpile optional chaining/nullish coalescing and newer syntax for API 29.
    build: {
      target: 'chrome74',
    },
    plugins: [react(), tailwindcss()],
    // Android 10 WebView uses an older Chromium engine; avoid ES2020+ syntax such as optional chaining/nullish coalescing.
    build: { target: 'es2018' },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
