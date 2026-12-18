import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    emptyOutDir: false,
    rollupOptions: {
      input: {
        main: 'index.html',
        walls: 'walls.html',
      },
      output: { manualChunks: id => id.includes('/node_modules/three/') ? 'three' : undefined },
    },
    chunkSizeWarningLimit: 800,
  },
})
