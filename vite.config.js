import { defineConfig } from 'vite';
import { attachLocalApi } from './scripts/local-api.mjs';

function localMouseApiPlugin() {
  return {
    name: 'local-mouse-api',
    apply: 'serve',
    configureServer(server) {
      attachLocalApi(server);
    },
    configurePreviewServer(server) {
      attachLocalApi(server);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [localMouseApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 5173,
  },
});
