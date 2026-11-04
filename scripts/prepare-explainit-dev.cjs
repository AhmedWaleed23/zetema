// Post-merge DEVELOPMENT setup only. Production schema changes belong to Replit Publish.
// The composite identity is necessarily unique because id is already a primary key.
// Add it without drizzle-kit's optional truncate prompt; never discard existing drafts.
if (process.env.NODE_ENV === "production") throw new Error("Do not run development schema setup in production.");
const { createRequire } = require("node:module");
const dbRequire = createRequire(require("node:path").resolve("lib/db/package.json"));
const { Pool } = dbRequire("pg");
const pool = new Pool({connectionString:process.env.DATABASE_URL});
pool.query(`DO $$ BEGIN
  IF to_regclass('public.explanations') IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='explanation_author_identity' AND conrelid='public.explanations'::regclass) THEN
    ALTER TABLE explanations ADD CONSTRAINT explanation_author_identity UNIQUE(id,author_id);
  END IF;
END $$;`).finally(()=>pool.end()).catch(error=>{console.error(error.name);process.exitCode=1;});
