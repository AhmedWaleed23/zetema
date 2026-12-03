import { Router, type Request } from "express";
import { pool } from "@workspace/db";
import {
  GetProblemParams, SaveDraftBody, ReviewExplanationParams, PublishExplanationParams,
  GetProblemResponse, ListProblemsResponse, GetContributionsResponse,
  SaveDraftResponse, ReviewExplanationResponse, PublishExplanationResponse, GetStatusResponse,
  RequestImageUploadBody,RequestImageUploadResponse,TranscribeImageResponse,ConfirmProblemBody,
  ConfirmProblemResponse,GenerateSolutionResponse,ShareProblemResponse,SetHelpfulBody,
  SetHelpfulResponse,ReportErrorBody,ReportErrorResponse,GetRewardsResponse,GetLeaderboardResponse,GetDiagnosticsResponse,
  StartTutorSessionBody, SaveTutorDraftBody, SubmitTutorTurnBody, UpdateTutorProblemBody, DisputeLearningRecordBody,
  StartTutorSessionResponse, GetLearningRecordResponse, GetTutorTurnDraftResponse,
} from "@workspace/api-zod";
import { AppError, aiAvailable, paidRoute } from "../lib/openrouter";
import { resolveUserDisplayName, resolveUserId } from "../lib/reviewer-auth";
import { visibleProblem, presentExplanation, presentPublicExplanation, saveExplanation } from "../lib/explanation-store";
import { reviewExplanation, publishExplanation } from "../lib/review-service";
import { reserveUpload,transcribe,confirmSubmission,generate,presentProblem } from "../lib/problem-service";
import { activeSql,reportSql,helpful,report,rewards } from "../lib/community-service";
import { startSession, getSession, saveDraft, retryPlan, updateProblem, submitTurn, turnDraft, startFollowUp, learningRecord, disputeRecord } from "../lib/tutor/service";

const router = Router();
function userId(req: Request) {
  const id = resolveUserId(req);
  if (!id) throw new AppError(401, "Sign in to access Zetema.");
  return id;
}
// Bridged from Clerk's verified session or an explicitly enabled, server-signed reviewer cookie.
router.use(async (req, res, next): Promise<void> => {
  res.setHeader("Cache-Control","no-store");
  const id = resolveUserId(req);
  if (!id) { res.status(401).json({ error: "Sign in to access Zetema." }); return; }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
    if (origin && new URL(origin).host !== host) {
      res.status(403).json({ error: "Cross-origin writes are not allowed." }); return;
    }
  }
  await pool.query("INSERT INTO learners(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING", [id, resolveUserDisplayName(req)]);
  next();
});
router.get("/status", (_req, res) => {
  res.json(GetStatusResponse.parse({
    aiEnabled: aiAvailable(), paidAiEnabled: aiAvailable() && !!paidRoute(),
    message: aiAvailable() && paidRoute()
      ? "An owner-approved paid test model is configured with request and spending ceilings."
      : aiAvailable()
      ? "Free-only OpenRouter review is configured. Availability depends on provider quota; paid AI is disabled."
      : "Live AI review is unavailable. Checked examples and private draft saving still work. Paid AI is disabled.",
  }));
});
router.get("/problems", async (req, res): Promise<void> => {
  const { rows } = await pool.query(`SELECT p.*, (SELECT count(*)::int FROM explanations e
    WHERE e.problem_id=p.id AND e.published IS NOT NULL AND NOT p.flagged
    AND (e.published->>'solutionVersion')::int=p.solution_version) AS published_count
    FROM problems p WHERE p.shared OR p.owner_id=$1 ORDER BY p.created_at DESC,p.id`,[userId(req)]);
  // The list schema carries no steps or answers, so opening Explore never preloads a solution.
  res.json(ListProblemsResponse.parse(rows.map(p => presentProblem(p,userId(req),p.published_count))));
});
router.get("/problems/:id", async (req, res): Promise<void> => {
  const { id } = GetProblemParams.parse(req.params);
  const viewer = userId(req);
  const p = await visibleProblem(id,viewer);
  // This response carries the worked solution; later practice on this problem records that it was seen.
  await pool.query("INSERT INTO solution_exposures(owner_id,problem_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [viewer, id]);
  const { rows: published } = await pool.query(`SELECT e.*, u.name AS author_name, p.data->>'title' AS problem_title,
    ${reportSql} under_review,
    (SELECT count(*)::int FROM helpful_votes v WHERE v.explanation_id=e.id AND v.revision=(e.published->>'revision')::int) helpful_count,
    EXISTS(SELECT 1 FROM helpful_votes v WHERE v.explanation_id=e.id AND v.voter_id=$2 AND v.revision=(e.published->>'revision')::int) viewer_helpful,
    (e.author_id<>$2 AND NOT ${reportSql}) can_vote
    FROM explanations e JOIN learners u ON u.id=e.author_id JOIN problems p ON p.id=e.problem_id
    WHERE e.problem_id=$1 AND ${activeSql}
    ORDER BY helpful_count DESC,(e.published->'review'->>'combined')::int DESC,
      COALESCE((e.published->>'publishedAt')::timestamptz,e.updated_at) DESC,e.id`, [id,viewer]);
  const { rows: own } = await pool.query(`SELECT e.*,u.name AS author_name, p.data->>'title' AS problem_title,
    ${reportSql} under_review,
    (SELECT count(*)::int FROM helpful_votes v WHERE v.explanation_id=e.id AND v.revision=(e.published->>'revision')::int) helpful_count
    FROM explanations e JOIN learners u ON u.id=e.author_id JOIN problems p ON p.id=e.problem_id
    WHERE e.problem_id=$1 AND e.author_id=$2`, [id, userId(req)]);
  res.json(GetProblemResponse.parse({
    problem: presentProblem(p,viewer,published.length),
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
  const { rows } = await pool.query(`SELECT e.*,u.name AS author_name,p.data->>'title' AS problem_title,
    ${reportSql} under_review,
    (SELECT count(*)::int FROM helpful_votes v WHERE v.explanation_id=e.id AND v.revision=(e.published->>'revision')::int) helpful_count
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
router.post("/uploads",async(req,res) => {
  const input = RequestImageUploadBody.strict().parse(req.body);
  res.json(RequestImageUploadResponse.parse(await reserveUpload(userId(req),input.size,input.contentType)));
});
router.post("/uploads/:id/transcribe",async(req,res) => {
  res.json(TranscribeImageResponse.parse(await transcribe(String(req.params.id),userId(req))));
});
router.post("/submissions",async(req,res) => {
  const input = ConfirmProblemBody.strict().parse(req.body);
  res.json(ConfirmProblemResponse.parse(await confirmSubmission(userId(req),input.text,input.uploadId)));
});
router.post("/submissions/:id/generate",async(req,res) => {
  res.json(GenerateSolutionResponse.parse(await generate(String(req.params.id),userId(req))));
});
router.post("/problems/:id/share",async(req,res) => {
  const id = String(req.params.id),owner=userId(req);
  const {rows} = await pool.query("UPDATE problems SET shared=true WHERE id=$1 AND owner_id=$2 RETURNING *",[id,owner]);
  if (!rows[0]) throw new AppError(404,"Your problem was not found.");
  res.json(ShareProblemResponse.parse(presentProblem(rows[0],owner)));
});
router.put("/explanations/:id/helpful",async(req,res) => {
  const input = SetHelpfulBody.strict().parse(req.body);
  res.json(SetHelpfulResponse.parse(await helpful(String(req.params.id),userId(req),input.revision,input.helpful)));
});
router.post("/reports",async(req,res) => {
  res.json(ReportErrorResponse.parse(await report(userId(req),ReportErrorBody.strict().parse(req.body))));
});
router.get("/rewards",async(req,res) => {
  res.json(GetRewardsResponse.parse((await rewards(userId(req)))[0]));
});
router.get("/leaderboard",async(_req,res) => {
  res.json(GetLeaderboardResponse.parse(await rewards()));
});
router.get("/diagnostics",async(req,res) => {
  // Owner must explicitly configure this server-only Clerk user ID; never grant first-sign-in access.
  if (!process.env.EXPLAINIT_OWNER_ID || userId(req) !== process.env.EXPLAINIT_OWNER_ID) throw new AppError(403,"Owner-only usage diagnostics.");
  const {rows} = await pool.query(`SELECT kind,model,status,COALESCE(failure->>'classification','none') classification,
    count(*)::int requests,count(*) FILTER (WHERE cache_hit)::int "cacheHits",
    sum((usage->>'total_tokens')::bigint)::int "totalTokens",
    sum((usage->>'reasoning_tokens')::bigint)::int "reasoningTokens"
    FROM inference_requests GROUP BY kind,model,status,classification ORDER BY kind,model,status,classification`);
  res.json(GetDiagnosticsResponse.parse({groups:rows,costNote:"App inference only, not Replit build or deployment usage. Costs not supplied by the provider are unknown, not zero."}));
});
// Tutor responses are parsed against the student-safe schema, which has no field for private evidence or unrevealed steps.
const session = (value: unknown) => StartTutorSessionResponse.parse(value);
router.post("/tutor/sessions", async (req, res) => {
  const { mode: _ignored, ...input } = StartTutorSessionBody.strict().parse(req.body);
  res.json(session(await startSession(userId(req), input)));
});
router.get("/tutor/sessions/:id", async (req, res) => {
  res.json(session(await getSession(userId(req), String(req.params.id))));
});
router.put("/tutor/sessions/:id/draft", async (req, res) => {
  const input = SaveTutorDraftBody.strict().parse(req.body);
  res.json(session(await saveDraft(userId(req), String(req.params.id), input.draft, input.expectedRevision)));
});
router.post("/tutor/sessions/:id/prepare", async (req, res) => {
  res.json(session(await retryPlan(userId(req), String(req.params.id))));
});
router.put("/tutor/sessions/:id/problem", async (req, res) => {
  res.json(session(await updateProblem(userId(req), String(req.params.id), UpdateTutorProblemBody.strict().parse(req.body))));
});
router.post("/tutor/sessions/:id/turns", async (req, res) => {
  // A page left open from the earlier build sends its old request shape; it is told to reload instead of guessing what it meant.
  if (req.body && typeof req.body === "object" && !("action" in req.body)) throw new AppError(409, "This page is from an earlier version of practice. Reload it to continue; your work is saved.", "client_outdated");
  const input = SubmitTutorTurnBody.strict().parse(req.body);
  res.json(session(await submitTurn(userId(req), String(req.params.id), { ...input, message: input.message ?? "", selection: input.selection ?? null, input: input.input ?? "", stepIndex: input.stepIndex ?? null })));
});
router.get("/tutor/sessions/:id/turns/:turnId/draft", async (req, res) => {
  res.json(GetTutorTurnDraftResponse.parse(await turnDraft(userId(req), String(req.params.id), String(req.params.turnId))));
});
router.all(["/tutor/sessions/:id/mode", "/tutor/sessions/:id/reveal"], () => {
  throw new AppError(409, "This page is from an earlier version of practice. Reload it to continue; your work is saved.", "client_outdated");
});
router.post("/tutor/sessions/:id/follow-up", async (req, res) => {
  res.json(session(await startFollowUp(userId(req), String(req.params.id))));
});
router.get("/tutor/record", async (req, res) => {
  res.json(GetLearningRecordResponse.parse(await learningRecord(userId(req))));
});
router.post("/tutor/record/:id/dispute", async (req, res) => {
  res.json(GetLearningRecordResponse.parse(await disputeRecord(userId(req), String(req.params.id), DisputeLearningRecordBody.strict().parse(req.body).note)));
});
export default router;
