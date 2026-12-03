import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import {
  clearReviewerCookie,
  clerkEnabled,
  createReviewerId,
  getReviewerId,
  isSameOriginWrite,
  reviewerAccessEnabled,
  setReviewerCookie,
} from "../lib/reviewer-auth";

const router: IRouter = Router();

router.get("/reviewer/status", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const enabled = reviewerAccessEnabled();
  const userId = enabled ? getReviewerId(req) : null;
  res.json({
    enabled,
    clerkEnabled: clerkEnabled(),
    active: Boolean(userId),
    userId,
    displayName: userId ? "Reviewer" : null,
  });
});

router.post("/reviewer/enter", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!reviewerAccessEnabled()) {
    res.status(403).json({ error: "Reviewer access is not enabled on this deployment." });
    return;
  }
  if (!isSameOriginWrite(req)) {
    res.status(403).json({ error: "Cross-origin writes are not allowed." });
    return;
  }
  const id = getReviewerId(req) ?? createReviewerId();
  await pool.query(
    "INSERT INTO learners(id, name) VALUES($1, $2) ON CONFLICT(id) DO NOTHING",
    [id, "Reviewer"],
  );
  setReviewerCookie(req, res, id);
  res.json({ ok: true, userId: id, displayName: "Reviewer" });
});

router.post("/reviewer/sign-out", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!isSameOriginWrite(req)) {
    res.status(403).json({ error: "Cross-origin writes are not allowed." });
    return;
  }
  clearReviewerCookie(req, res);
  res.json({ ok: true });
});

export default router;
