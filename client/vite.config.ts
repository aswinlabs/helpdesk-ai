import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Server-side only: without the VITE_ prefix this never reaches the browser.
  const env = loadEnv(mode, import.meta.dirname, '')
  const target = env.API_PROXY_TARGET || 'http://localhost:3000'
  const isLocal = target.startsWith('http://localhost') || target.startsWith('http://127.0.0.1')
  // Keep Host/Origin for local dev; use changeOrigin for remote HTTPS targets (e.g. Render/Cloudflare).
  const proxy = { target, changeOrigin: !isLocal }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { '/auth': proxy, '/chat': proxy, '/health': proxy },
    },
  }
})
