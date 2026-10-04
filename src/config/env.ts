// Falls back to the local backend URL only if VITE_API_BASE_URL is unset.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'
