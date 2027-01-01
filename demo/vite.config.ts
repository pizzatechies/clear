import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/** Builds the real screens with demo/api.ts answering for the server, as plain files that work at any address. */
export default defineConfig({
  root: here('.'),
  base: './',
  publicDir: false,
  define: { 'import.meta.env.VITE_HASH_ROUTES': 'true' },
  resolve: { alias: [{ find: /^\.{1,2}\/api\.ts$/, replacement: here('api.ts') }] },
  plugins: [
    react(),
    {
      name: 'copy-pictures',
      closeBundle() {
        cpSync(here('photos'), here('../dist/demo/photos'), { recursive: true, filter: (path) => !path.endsWith('.md') })
        cpSync(here('../web/public/categories'), here('../dist/demo/categories'), { recursive: true })
      },
    },
  ],
  build: {
    outDir: here('../dist/demo'), emptyOutDir: true, target: 'es2020', cssTarget: 'chrome80', assetsInlineLimit: 0,
    // The same names every time, so that publishing again replaces files instead of adding more.
    rolldownOptions: { output: { codeSplitting: false, entryFileNames: 'assets/clear.js', assetFileNames: 'assets/[name][extname]' } },
  },
  server: { fs: { allow: [here('..')] } },
})
