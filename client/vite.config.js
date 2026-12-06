import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development, requests to /api are passed on to our Express server,
    // so the browser never runs into cross-origin problems.
    proxy: { '/api': 'http://localhost:4000' },
  },
})