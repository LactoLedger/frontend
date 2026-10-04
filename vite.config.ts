import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'LactoLedger',
        short_name: 'LactoLedger',
        description: 'Milk collection and Ledger app for Farmers and Collection Centers.',
        start_url: '/',
        display: 'standalone',
        theme_color: '#0b5cad', // placeholder
        background_color: '#ffffff', // placeholder
        // TODO: add 192x192 and 512x512 PNG icons
      },
    }),
  ],
})
