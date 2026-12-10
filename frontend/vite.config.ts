import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Las librerías van en archivos propios: cambian mucho menos que el
        // código de la app, así que tras cada despliegue el navegador las
        // sigue teniendo en caché y solo descarga lo que cambió.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (/node_modules[\\/](react-router|react-router-dom)[\\/]/.test(id)) return 'router'
          if (/node_modules[\\/](@mui|@emotion|@popperjs|stylis)[\\/]/.test(id)) return 'mui'
          if (/node_modules[\\/]@tanstack[\\/]/.test(id)) return 'query'
          return undefined
        },
      },
    },
  },
  server: {
    proxy: {
      // Same-origin /api in dev too, so the app never needs to know whether it
      // runs behind Vite or behind nginx. The backend serves its routes at the
      // root, so the prefix is stripped.
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
