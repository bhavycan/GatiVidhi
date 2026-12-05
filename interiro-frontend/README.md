# GatiVidhi app (web + Android/iOS)

React 19 + Vite + Tailwind 4 single-page app, packaged for mobile with Capacitor 8.
One app serves three roles: **admin** (`/admin/*`), **client** (`/user/*`) and **worker** (`/worker/*`).

```bash
npm install
npm run dev            # http://localhost:5173 — proxies API calls to http://localhost:3000
npm run lint
npm run build          # production web build into dist/
npm run build:mobile   # build + `npx cap sync` for the Android/iOS projects
npm run open:android   # open the Android project in Android Studio
```

For production builds set `VITE_API_URL` (see `.env.production.example`).

See [`../CLAUDE.md`](../CLAUDE.md) for the architecture, conventions and feature map.
