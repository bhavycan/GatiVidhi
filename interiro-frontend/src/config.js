// Base URL of the GatiVidhi API.
//  - Production / Capacitor builds: set VITE_API_URL (see .env.production.example).
//  - Local dev: leave it unset and the Vite dev server proxies API paths to localhost:3000.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
