// The customer site (site/), which is what goes live: `npm run dev:site` to work on it, `npm run build` to build it.
// The internal studio keeps its own vite.config.ts (`npm run dev`, `npm run build:studio`).
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { apiInDev } from './server/dev.ts'

export default defineConfig({
  root: 'site',
  envDir: '..',
  // Its own cache: the studio runs from the same folder.
  cacheDir: '../node_modules/.vite-site',
  plugins: [react(), apiInDev()],
  server: { port: 5180, fs: { allow: ['..'] } },
  build: { outDir: '../dist', emptyOutDir: true },
})
