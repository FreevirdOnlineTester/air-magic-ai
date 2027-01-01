import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { attachGeminiRelay } from './server/relay.mjs';

function geminiRelayPlugin() {
  return {
    name: 'air-magic-gemini-relay',
    configureServer(server) {
      attachGeminiRelay(server);
    },
    configurePreviewServer(server) {
      attachGeminiRelay(server);
    },
  };
}

export default defineConfig({
  plugins: [react(), geminiRelayPlugin()],
  server: {
    port: 5173,
    open: false,
  },
});
