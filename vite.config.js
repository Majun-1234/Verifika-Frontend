import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// La extensión tiene 3 puntos de entrada que Chrome ejecuta por separado,
// cada uno con requisitos distintos de bundling:
//   - popup      -> app normal (HTML + JS + CSS con code-splitting)
//   - content    -> un único archivo IIFE (se inyecta como <script> clásico
//                   en la página, no soporta imports ES module)
//   - background -> service worker, sí soporta ES modules
//
// Se selecciona con: vite build --mode content | --mode background | (sin mode = popup)
export default defineConfig(({ mode }) => {
  const resolvePath = (p) => fileURLToPath(new URL(p, import.meta.url))

  if (mode === 'content') {
    return {
      plugins: [react()],
      define: {
        'process.env.NODE_ENV': JSON.stringify('production'),
      },
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        lib: {
          entry: resolvePath('./src/content/main.jsx'),
          name: 'VerifikaContent',
          formats: ['iife'],
          fileName: () => 'content-script.js',
        },
        rollupOptions: {
          output: {
            extend: true,
            assetFileNames: 'content-script.[ext]',
          },
        },
      },
    }
  }

  if (mode === 'background') {
    return {
      define: {
        'process.env.NODE_ENV': JSON.stringify('production'),
      },
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        lib: {
          entry: resolvePath('./src/background/service-worker.js'),
          name: 'VerifikaBackground',
          formats: ['es'],
          fileName: () => 'service-worker.js',
        },
      },
    }
  }

  // Popup (target por defecto) — también sirve para `npm run dev`,
  // que sigue usando index.html/App.jsx como banco de pruebas visual.
  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          popup: resolvePath('./popup.html'),
        },
      },
    },
  }
})
