import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Separate HTML, module graph, environment, and output from the authenticated app.
// No Replit plugins, API proxy, or environment variables are needed.
export default defineConfig({
  root: fileURLToPath(new URL("./demo", import.meta.url)),
  envDir: false,
  plugins: [react()],
  resolve: { dedupe: ["react", "react-dom"] },
  server: { host: "0.0.0.0", port: 4173, strictPort: true },
  preview: { host: "0.0.0.0", port: 4173, strictPort: true },
  build: {
    outDir: fileURLToPath(new URL("./dist/demo", import.meta.url)),
    emptyOutDir: true,
  },
});
