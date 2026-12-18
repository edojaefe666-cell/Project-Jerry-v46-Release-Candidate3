import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: process.env.VITE_BASE_PATH ?? '/',
    // Android 10 ships Chromium 74; keep its bundled UI below unsupported ES2020 syntax.
    ...(process.env.VITE_ANDROID_WEBVIEW_TARGET === 'chrome74'
      ? { build: { target: 'chrome74' } }
      : {}),
    plugins: [react(), tailwindcss()],
    // Android 10 ships Chromium/WebView 74; transpile modern JS and CSS for that runtime.
    build: { target: 'chrome74', cssTarget: 'chrome74' },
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
