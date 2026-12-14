import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

/** The studio asks the customer site for designs by code: the live one, or the one on this Mac. */
const site = (target: string, from: RegExp): ProxyOptions => ({
  target, changeOrigin: true, rewrite: (path) => path.replace(from, '/api'),
  configure: (proxy) => { proxy.on('proxyReq', (request) => request.removeHeader('origin')) },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/live-api': site('https://muni-crochet.pages.dev', /^\/live-api/),
      '/mac-api': site('http://localhost:5180', /^\/mac-api/),
    },
  },
})

