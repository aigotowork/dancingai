import { debugToolsPlugin } from "@dancingai/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const runtimeServerUrl = process.env.DANCINGAI_SERVER_URL ?? "ws://localhost:5177/runtime";

export default defineConfig({
  optimizeDeps: { include: ["@dancingai/inspection-page"] },
  resolve: { dedupe: ["react", "react-dom"] },
  plugins: [
    react(),
    debugToolsPlugin({
      reviewPageHostEntry: "@dancingai/inspection-page",
      serverUrl: runtimeServerUrl,
      ...(process.env.DANCINGAI_PROJECT_ID === undefined
        ? {}
        : { projectId: process.env.DANCINGAI_PROJECT_ID }),
    }),
  ],
  server: {
    host: "127.0.0.1",
    port: 5188,
    strictPort: true,
  },
});
