import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// Two pages: index.html (the shop app) and central.html (the hosted central site, src/central/).
// /api/* goes to the FastAPI backend with the prefix stripped: the shop backend (uvicorn app.main:app on
// :8001), or with `--mode central` (npm run dev:central) the central site (uvicorn app.central.main:app on :8002).
// /analytics goes to the same backend: the Analytical Dashboard is part of it (backend/app/routers/analytics_api.py).
//
// The dev-server proxy targets come from frontend/.env: DEV_BACKEND_URL and DEV_CENTRAL_URL (no VITE_ prefix, so they
// never reach the built files). Proxies apply only to `npm run dev`; `npm run build` ignores them, so a deployment
// build has no port in it: change the port in .env, never in this file.
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backend = env.DEV_BACKEND_URL || 'http://127.0.0.1:8001'
  const central = env.DEV_CENTRAL_URL || 'http://localhost:8002'
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    build: {
      rolldownOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          central: path.resolve(import.meta.dirname, 'central.html'),
        },
        output: {
          // The React runtime and the icon set rarely change: their own files stay cached across app updates. The
          // charts library is only reached through the Dashboard's lazy pie chart, so it loads on its own, later.
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /node_modules[/\\](react|react-dom|scheduler)[/\\]/, priority: 20 },
              { name: 'vendor-icons', test: /node_modules[/\\]lucide-react[/\\]/, priority: 10 },
            ],
          },
        },
      },
    },
    server: {
      proxy: {
        '/analytics': { target: backend, xfwd: true },
        '/api': { target: mode === 'central' ? central : backend, rewrite: path => path.replace(/^\/api/, ''), xfwd: true },   // xfwd: the backend names the calling PC from its address
      },
    },
  }
})
