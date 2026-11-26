import type { Request, RequestHandler } from "express";

// Test-only identity for the local UI harness. It is aliased in by tests/e2e/build.mjs
// and is never part of the production bundle built by build.mjs.
export const clerkMiddleware = (): RequestHandler => (_req, _res, next) => next();
export function getAuth(req: Request) {
  const match = /(?:^|;\s*)e2e_user=([A-Za-z0-9_-]{1,40})/.exec(req.headers.cookie ?? "");
  return { userId: match ? `e2e-${match[1]}` : null };
}
