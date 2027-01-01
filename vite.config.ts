import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true, target: 'es2020', cssTarget: 'chrome80', assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://localhost:3000', '/photos': 'http://localhost:3000' } },
})
