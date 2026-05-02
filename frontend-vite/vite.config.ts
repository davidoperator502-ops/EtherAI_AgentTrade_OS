import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const BACKEND_URL = process.env.VITE_BACKEND_URL || 'http://158.180.47.254:3001';

export default defineConfig({
  base: './',
  server: {
    host: "0.0.0.0",
    port: 8082,
    hmr: {
      overlay: false,
    },
    proxy: {
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  plugins: [
    react({ jsxRuntime: 'automatic' })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});