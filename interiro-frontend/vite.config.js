import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// API route prefixes served by interior-backend. In `npm run dev` (with VITE_API_URL
// unset) these are proxied to the local API so cookies stay same-origin.
const API_PREFIXES = [
  'user', 'project', 'admin', 'update', 'report', 'chat', 'task', 'comment',
  'note', 'template', 'material', 'worker', 'approval', 'payment', 'ar', 'health',
  'push', 'quotation', 'ai-image', 'budget', 'purchase',
]
const API_TARGET = process.env.API_PROXY_TARGET || 'http://localhost:3000'

const ICON_SIZES = [48, 72, 96, 128, 192, 256, 512]

// White-label: fills %APP_NAME% / %COMPANY_NAME% / %BRAND_COLOR% / %APP_TAGLINE% in
// index.html and generates manifest.webmanifest from the same VITE_* variables.
const brandPlugin = (env) => {
  const appName = env.VITE_APP_NAME || 'GatiVidhi'
  const companyName = env.VITE_COMPANY_NAME || 'Tanika Associates'
  const tagline = env.VITE_APP_TAGLINE || 'Your interior project, step by step'
  const brandColor = env.VITE_BRAND_COLOR || '#883bbc'
  const manifest = JSON.stringify(
    {
      name: `${appName} — ${companyName}`,
      short_name: appName,
      description: `${tagline}. Track progress, approvals, payments and reports for your interior project.`,
      start_url: './',
      scope: './',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#ffffff',
      theme_color: brandColor,
      icons: ICON_SIZES.map((size) => ({
        src: `icons/icon-${size}.webp`,
        type: 'image/webp',
        sizes: `${size}x${size}`,
        purpose: 'any',
      })),
    },
    null,
    2
  )
  const values = { APP_NAME: appName, COMPANY_NAME: companyName, BRAND_COLOR: brandColor, APP_TAGLINE: tagline }

  return {
    name: 'gatividhi-brand',
    transformIndexHtml: (html) => html.replace(/%(APP_NAME|COMPANY_NAME|BRAND_COLOR|APP_TAGLINE)%/g, (_, key) => values[key]),
    configureServer(server) {
      server.middlewares.use('/manifest.webmanifest', (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json')
        res.end(manifest)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), tailwindcss(), brandPlugin(env)],
    base: './',
    build: {
      outDir: 'dist',
      chunkSizeWarningLimit: 1500,
    },
    optimizeDeps: {
      entries: ['index.html'],
    },
    server: {
      host: true,
      proxy: {
        ...Object.fromEntries(API_PREFIXES.map((prefix) => [`/${prefix}`, API_TARGET])),
        '/socket.io': { target: API_TARGET, ws: true },
      },
      watch: {
        ignored: ['**/ios/**', '**/android/**'],
      },
    },
  }
})
