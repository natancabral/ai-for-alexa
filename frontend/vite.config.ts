import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backend = "http://localhost:9979";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    fs: { allow: [".."] },
    proxy: {
      "/api": backend,
      "^/setup/.*": backend,
      "/ws": { target: backend, ws: true },
    },
  },
});
