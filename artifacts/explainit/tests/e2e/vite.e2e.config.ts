import path from "path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Local UI harness only: the real pages with Clerk replaced by a cookie identity,
// proxied to the harness API. The production config (vite.config.ts) is untouched.
const root = path.resolve(import.meta.dirname, "../..");
const stub = (file: string) => path.resolve(import.meta.dirname, file);
export default defineConfig({
  root, base: "/",
  plugins: [react(), tailwindcss({ optimize: false })],
  resolve: {
    alias: [
      { find: /^@clerk\/react\/internal$/, replacement: stub("clerk-other-stubs.ts") },
      { find: /^@clerk\/react$/, replacement: stub("clerk-react-stub.tsx") },
      { find: /^@clerk\/themes$/, replacement: stub("clerk-other-stubs.ts") },
      { find: "@", replacement: path.resolve(root, "src") },
    ],
    dedupe: ["react", "react-dom"],
  },
  server: { port: 5173, strictPort: true, host: "0.0.0.0", allowedHosts: true, proxy: { "/api": { target: `http://127.0.0.1:${process.env.EXPLAINIT_PREVIEW_API_PORT ?? "8080"}`, changeOrigin: false, xfwd: true } } },
});
