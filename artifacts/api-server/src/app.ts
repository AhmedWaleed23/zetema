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

const app: Express = express();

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
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ origin: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use("/api", router);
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
