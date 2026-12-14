import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  base: './',
  plugins: [tailwind()],
  build: {
    license: true,
    outDir: '../../dist/web',
    emptyOutDir: true,
    chunkSizeWarningLimit: 950,
  },
  server: { host: '127.0.0.1' },
})
