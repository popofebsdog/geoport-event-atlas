import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  optimizeDeps: { include: ["pdfjs-dist"] },
  base: "./",
  server: { port: 5174, hmr: process.env.ATLAS_E2E !== "true" },
});
