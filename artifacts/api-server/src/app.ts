import { existsSync } from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { AppError } from "./lib/openrouter";
import { ZodError } from "zod";
import { failureCategory } from "./lib/failure-category";
import { clerkEnabled } from "./lib/reviewer-auth";
import { MAX_IMAGE, saveLocalUpload, verifyLocalUploadSignature } from "./lib/private-images";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
if (clerkEnabled()) {
  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
}
app.use(cors({ origin: false }));
app.put(
  "/api/local-upload/:id",
  express.raw({ type: ["image/png", "image/jpeg", "application/octet-stream"], limit: MAX_IMAGE + 1024 }),
  async (req, res, next): Promise<void> => {
    try {
      const id = String(req.params.id ?? "");
      const exp = typeof req.query.exp === "string" ? req.query.exp : "";
      const sig = typeof req.query.sig === "string" ? req.query.sig : "";
      if (!verifyLocalUploadSignature(id, exp, sig)) {
        res.status(403).json({ error: "Upload URL is invalid or expired." });
        return;
      }
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "Expected raw image bytes." });
        return;
      }
      await saveLocalUpload(id, req.body);
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: true }));
if (clerkEnabled()) {
  app.use(
    clerkMiddleware((req) => ({
      publishableKey: publishableKeyFromHost(
        getClerkProxyHost(req) ?? "",
        process.env.CLERK_PUBLISHABLE_KEY,
      ),
    })),
  );
}

app.use("/api", router);

const staticDir =
  process.env.STATIC_WEB_DIR ||
  path.resolve(process.cwd(), "artifacts/explainit/dist/public");
if (existsSync(path.join(staticDir, "index.html"))) {
  app.use(
    express.static(staticDir, {
      index: "index.html",
      maxAge: "1d",
      setHeaders(res, filePath) {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(staticDir, "index.html"));
  });
}

app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof AppError) {
    const retry = err.diagnostics.retryAfter;
    if (typeof retry === "string") res.setHeader("Retry-After",retry);
    res.status(err.status).json({ error: err.message, classification:err.classification, category:failureCategory(err.classification) }); return;
  }
  if (err instanceof ZodError || err?.name === "ZodError") {
    res.status(400).json({ error: "Invalid request data." }); return;
  }
  if (err?.type === "entity.too.large") { res.status(413).json({ error: "Request is too large." }); return; }
  req.log.error({ errorType: err?.name || "Error" }, "Request failed");
  res.status(500).json({ error: "The request could not be completed. Please try again." });
});

export default app;
