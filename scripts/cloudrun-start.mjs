import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireFromDb = createRequire(new URL("../lib/db/package.json", import.meta.url));
const { Pool } = requireFromDb("pg");

function runCommand(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: process.env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with code ${code ?? signal}`));
    });
  });
}

async function ensureSchema() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is required.");
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let hasTable = false;
  try {
    const { rows } = await pool.query("SELECT to_regclass('public.tutor_sessions') AS reg");
    hasTable = Boolean(rows[0]?.reg);
  } finally {
    await pool.end();
  }

  if (hasTable) {
    console.log("[cloudrun-start] Database schema detected (public.tutor_sessions exists).");
    return;
  }

  console.log("[cloudrun-start] Empty database detected; pushing Drizzle schema...");
  await runCommand("pnpm", ["--filter", "@workspace/db", "run", "push-force"], rootDir);
  console.log("[cloudrun-start] Database schema push complete.");
}

async function main() {
  await ensureSchema();

  const serverEntry = path.resolve(rootDir, "artifacts/api-server/dist/index.mjs");
  const child = spawn(process.execPath, ["--enable-source-maps", serverEntry], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: process.env.PORT || "8080",
    },
    stdio: "inherit",
  });

  const forward = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGTERM", () => forward("SIGTERM"));
  process.on("SIGINT", () => forward("SIGINT"));

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error("[cloudrun-start] Startup failed:", err);
  process.exit(1);
});
