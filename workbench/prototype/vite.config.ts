/** @aiPurpose Review the fixture-based Workbench with its own real DancingAI inspection and feedback service. */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { dancingAI } from "@dancingai/vite-plugin";

const port = Number(process.env.WORKBENCH_PROTOTYPE_PORT ?? 6213);
const publicOrigin = process.env.DANCINGAI_PUBLIC_ORIGIN ?? `http://localhost:${port}`;

export default defineConfig({
  plugins: [
    dancingAI({
      includeInBuild: true,
      service: {
        publicOrigin,
        dataDirectory: process.env.WORKBENCH_PROTOTYPE_DATA_DIRECTORY ?? join(tmpdir(), `dancingai-workbench-prototype-${port}`),
        projectId: "workbench-prototype",
        name: "Workbench 原型评审",
      },
    }),
    react(),
  ],
  server: { host: "0.0.0.0", port, strictPort: true, watch: { usePolling: true } },
  preview: { host: "0.0.0.0", port, strictPort: true },
  resolve: { dedupe: ["react", "react-dom"] },
  build: { outDir: "dist-inspected", target: "es2022" },
});
