import { Router, type Request } from "express";
import { getAuth } from "@clerk/express";
import { pool } from "@workspace/db";
import {
  GetProblemParams, SaveDraftBody, ReviewExplanationParams, PublishExplanationParams,
  GetProblemResponse, ListProblemsResponse, GetContributionsResponse,
  SaveDraftResponse, ReviewExplanationResponse, PublishExplanationResponse, GetStatusResponse,
} from "@workspace/api-zod";
import { AppError, aiAvailable } from "../lib/openrouter";
import { visibleProblem, presentExplanation, presentPublicExplanation, saveExplanation } from "../lib/explanation-store";
import { reviewExplanation, publishExplanation } from "../lib/review-service";

const router = Router();
function userId(req: Request) {
  const id = getAuth(req).userId;
  if (!id) throw new AppError(401, "Sign in to access ExplainIt.");
  return id;
}
// No fake accounts: the local record is bridged only from Clerk's verified session.
router.use(async (req, res, next): Promise<void> => {
  const id = getAuth(req).userId;
  if (!id) { res.status(401).json({ error: "Sign in to access ExplainIt." }); return; }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
    if (origin && new URL(origin).host !== host) {
      res.status(403).json({ error: "Cross-origin writes are not allowed." }); return;
    }
  }
  await pool.query("INSERT INTO learners(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING", [id, "Learner"]);
  next();
});
router.get("/status", (_req, res) => {
  res.json(GetStatusResponse.parse({
    aiEnabled: aiAvailable(), paidAiEnabled: false,
    message: aiAvailable()
      ? "Free-only OpenRouter review is configured. Availability depends on provider quota; paid AI is disabled."
      : "Live AI review is unavailable. Checked examples and private draft saving still work. Paid AI is disabled.",
  }));
});
router.get("/problems", async (_req, res): Promise<void> => {
  const { rows } = await pool.query(`SELECT p.*, (SELECT count(*)::int FROM explanations e
    WHERE e.problem_id=p.id AND e.published IS NOT NULL AND NOT p.flagged
    AND (e.published->>'solutionVersion')::int=p.solution_version) AS published_count
    FROM problems p ORDER BY p.id`);
  res.json(ListProblemsResponse.parse(rows.map(p => ({
    ...p.data, flagged: p.flagged, solutionVersion: p.solution_version, publishedCount: p.published_count,
  }))));
});
router.get("/problems/:id", async (req, res): Promise<void> => {
  const { id } = GetProblemParams.parse(req.params);
  const p = await visibleProblem(id);
  const { rows: published } = await pool.query(`SELECT e.*, u.name AS author_name, p.data->>'title' AS problem_title
    FROM explanations e JOIN learners u ON u.id=e.author_id JOIN problems p ON p.id=e.problem_id
    WHERE e.problem_id=$1 AND e.published IS NOT NULL AND NOT p.flagged
    AND (e.published->>'solutionVersion')::int=p.solution_version
    ORDER BY (e.published->'review'->>'combined')::int DESC,e.updated_at DESC,e.id`, [id]);
  const { rows: own } = await pool.query(`SELECT e.*,u.name AS author_name, p.data->>'title' AS problem_title
    FROM explanations e JOIN learners u ON u.id=e.author_id JOIN problems p ON p.id=e.problem_id
    WHERE e.problem_id=$1 AND e.author_id=$2`, [id, userId(req)]);
  res.json(GetProblemResponse.parse({
    problem: { ...p.data, flagged: p.flagged, solutionVersion: p.solution_version, publishedCount: published.length },
    explanations: published.map(presentPublicExplanation),
    draft: own[0] ? presentExplanation(own[0]) : null,
  }));
});
router.put("/problems/:id/draft", async (req, res): Promise<void> => {
  const { id } = GetProblemParams.parse(req.params);
  const input = SaveDraftBody.parse(req.body);
  res.json(SaveDraftResponse.parse(await saveExplanation(id, userId(req), input.content, input.expectedRevision)));
});
router.get("/contributions", async (req, res): Promise<void> => {
  const { rows } = await pool.query(`SELECT e.*,u.name AS author_name,p.data->>'title' AS problem_title
    FROM explanations e JOIN learners u ON u.id=e.author_id JOIN problems p ON p.id=e.problem_id
    WHERE e.author_id=$1 ORDER BY e.updated_at DESC`, [userId(req)]);
  res.json(GetContributionsResponse.parse(rows.map(presentExplanation)));
});
router.post("/explanations/:id/review", async (req, res): Promise<void> => {
  const { id } = ReviewExplanationParams.parse(req.params);
  res.json(ReviewExplanationResponse.parse(await reviewExplanation(id, userId(req))));
});
router.post("/explanations/:id/publish", async (req, res): Promise<void> => {
  const { id } = PublishExplanationParams.parse(req.params);
  res.json(PublishExplanationResponse.parse(await publishExplanation(id, userId(req))));
});
export default router;
