import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwind()],
  build: {
    outDir: mode === 'localai' ? 'dist-local' : 'dist',
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/echarts/') || id.includes('/node_modules/zrender/'))
            return 'visualization'
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  server: { host: '127.0.0.1' },
  test: { include: ['src/**/*.test.ts'] },
}))
