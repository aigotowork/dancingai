/** @aiPurpose Configures the isolated browser package with shared React/Tailwind composition. */
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** @aiPurpose Exposes one browser build with loopback-only development defaults. @aiUsage Production access is same-origin through the Product launcher; this fixture preview opens no providers. */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ["react", "react-dom"], alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {host: "127.0.0.1", port: 6196, strictPort: true},
  preview: { host: "127.0.0.1", port: 6198, strictPort: true },
  build: { target: "es2022", outDir: "dist" },
});
