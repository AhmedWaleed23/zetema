import express from "express";
import { FIXTURE_MODEL, installFixtureProvider } from "./fixture-provider";
import { uploaded } from "./private-images-stub";

// Local UI harness: the real routes and services with a cookie identity instead of Clerk,
// in-memory image storage, and (only when HARNESS_PROVIDER=fixture) a scripted provider.
if (process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT) throw new Error("The UI harness must never run in production.");
if (process.env.HARNESS_PROVIDER === "fixture") {
  process.env.OPENROUTER_API_KEY = "fixture-placeholder-not-a-key";
  process.env.OPENROUTER_MODEL = FIXTURE_MODEL;
  process.env.OPENROUTER_VISION_MODEL = FIXTURE_MODEL;
  installFixtureProvider();
}
const { default: app } = await import("../../src/app");
const { seedExamples } = await import("../../src/lib/seed");
const { pool } = await import("@workspace/db");

app.put("/api/e2e-upload/:id", express.raw({ type: () => true, limit: "6mb" }), (req, res) => {
  uploaded.set(String(req.params.id), req.body as Buffer);
  res.status(200).end();
});
// Lets a harness run start from a clean inference budget; it only touches harness identities.
app.post("/api/e2e-reset-budget", async (_req, res) => {
  await pool.query("DELETE FROM inference_requests WHERE author_id LIKE 'e2e-%'");
  res.json({ ok: true });
});
await seedExamples();
app.listen({ port: Number(process.env.PORT ?? 8080), host: process.env.HARNESS_HOST }, () => {
  console.info(`UI harness API listening (provider: ${process.env.HARNESS_PROVIDER === "fixture" ? "fixture" : "none"})`);
});
