import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Servidor de desenvolvimento sobe na porta 5173 e faz proxy reverso
// para o backend FastAPI (processamento local de frames via WebSocket).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:8000",
        ws: true,
      },
    },
  },
});
