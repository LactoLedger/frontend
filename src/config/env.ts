// Empty string = same origin. Dev: Vite proxies /api. Production: Caddy serves the app and proxies /api, so leave VITE_API_BASE_URL empty.
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? ''
