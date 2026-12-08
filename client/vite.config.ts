import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Server-side only: without the VITE_ prefix this never reaches the browser.
  const env = loadEnv(mode, import.meta.dirname, '')
  const target = env.API_PROXY_TARGET || 'http://localhost:3000'
  // Object form keeps Host and Origin as the browser sent them.
  const proxy = { target, changeOrigin: false }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { '/auth': proxy, '/chat': proxy, '/health': proxy },
    },
  }
})
