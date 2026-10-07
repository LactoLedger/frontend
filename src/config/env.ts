// Empty string = same origin (dev: Vite proxies /api). Production sets VITE_API_BASE_URL explicitly.
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? ''
