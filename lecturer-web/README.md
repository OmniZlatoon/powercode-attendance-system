# Lecturer web environment

## Requirements

- Node.js 20.19 or newer
- npm
- The backend available at `http://localhost:4000` for the API status indicator

## Run locally

```powershell
npm ci
npm run dev
```

Open the URL Vite prints (default `http://localhost:5173`). Requests under `/api` are proxied to `VITE_API_PROXY_TARGET`; copy `.env.example` to `.env` only when a different local backend address is required.

## Validate and build

```powershell
npm run build
npm run preview
```
