import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Builds the local UI harness API. Clerk and private storage are swapped for stubs here only;
// the production build (build.mjs) never sees this file or these aliases.
const here = path.dirname(fileURLToPath(import.meta.url));
const stub = name => path.resolve(here, name);
await build({
  entryPoints: [stub("server.ts")], platform: "node", bundle: true, format: "esm", logLevel: "warning",
  outfile: path.resolve(here, "../../generated-artifacts/e2e-server.mjs"),
  external: ["sharp", "pg-native", "@google-cloud/*", "pino", "pino-http", "pino-pretty", "pyodide"],
  alias: { "@clerk/express": stub("clerk-express-stub.ts"), "@clerk/shared/keys": stub("keys-stub.ts") },
  plugins: [{ name: "harness-storage", setup(b) {
    b.onResolve({ filter: /^\.\/private-images$/ }, () => ({ path: stub("private-images-stub.ts") }));
    b.onResolve({ filter: /private-images-real$/ }, () => ({ path: path.resolve(here, "../../src/lib/private-images.ts") }));
  } }],
  banner: { js: "import { createRequire as __cr } from 'node:module'; globalThis.require = __cr(import.meta.url);" },
});
