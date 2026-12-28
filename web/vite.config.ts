import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // HTTPS in dev: passkeys (WebAuthn) only work in a secure context, and the phone reaches the laptop by IP.
  plugins: [react(), basicSsl()],
  // ../circuits/js/evenhand.mjs is shared with the scripts; resolve its circomlibjs from web/node_modules,
  // so the web build doesn't depend on circuits/ being installed.
  resolve: { dedupe: ['circomlibjs'] },
  server: {
    fs: { allow: ['..'] },
    // The relayer behind the same HTTPS origin: no mixed content, no CORS, no second port for the phone.
    proxy: { '/api': { target: `http://localhost:${process.env.RELAYER_PORT ?? 8787}`, rewrite: (p) => p.replace(/^\/api/, '') } },
  },
})
