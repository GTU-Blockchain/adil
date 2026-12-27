import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // ../circuits/js/adil.mjs is shared with the scripts; resolve its circomlibjs from web/node_modules,
  // so the web build doesn't depend on circuits/ being installed.
  resolve: { dedupe: ['circomlibjs'] },
  server: { fs: { allow: ['..'] } },
})
