import { createHash, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { ownExplanation, visibleProblem, presentExplanation } from "./explanation-store";
import { AppError, reviewModel, requestReview } from "./openrouter";
import { RUBRIC_VERSION, assessReview, eligible } from "./review-policy";
import { failInference, finishInference, reserveInference } from "./inference-budget";

export async function reviewExplanation(id: string, authorId: string) {
  const initial = await ownExplanation(id, authorId);
  if (initial.content.trim().length < 20) throw new AppError(400, "Write an explanation of at least 20 characters before review.");
  const problem = await visibleProblem(initial.problem_id, authorId);
  if (problem.data.uncertainty) throw new AppError(409,"Clarify the problem before requesting review. No complete reference solution is available.");
  const key = createHash("sha256").update(JSON.stringify([
    authorId, problem.id, problem.solution_version, problem.data, initial.content, RUBRIC_VERSION, reviewModel(), "short-verbatim-quotes-v1",
  ])).digest("hex");
  const { rows: cached } = await pool.query(`SELECT review FROM review_cache WHERE key=$1
    AND NOT EXISTS(SELECT 1 FROM reports WHERE explanation_id=$2 AND revision=$3 AND resolved_at IS NULL)`, [key,id,initial.revision]);
  const requestId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('explainit-review-budget'))");
    const { rows } = await client.query("SELECT * FROM explanations WHERE id=$1 AND author_id=$2 FOR UPDATE", [id, authorId]);
    const current = rows[0];
    if (!current || current.revision !== initial.revision || current.content !== initial.content) throw new AppError(409, "Draft changed. Save and review the current revision.");
    if (current.state === "reviewing" && Date.now() - new Date(current.review_started_at).getTime() < 90000) {
      throw new AppError(409, "A review is already in progress.");
    }
    if (!cached[0]) {
      const { rows: limits } = await client.query(`SELECT
        count(*) FILTER (WHERE author_id=$1)::int AS personal,
        count(*)::int AS total,
        count(*) FILTER (WHERE author_id=$1 AND created_at>now()-interval '1 minute')::int AS recent
        FROM inference_requests WHERE created_at>now()-interval '1 day' AND NOT cache_hit`, [authorId]);
      if (limits[0].personal >= 20 || limits[0].total >= 100 || limits[0].recent >= 2) {
        throw new AppError(429, "Application review limit reached. Try later; your draft remains saved.", "application_rate_limit");
      }
    }
    await client.query("UPDATE explanations SET state='reviewing',review=NULL,failure=NULL,review_started_at=now() WHERE id=$1", [id]);
    await client.query("INSERT INTO inference_requests(id,author_id,status,model,cache_hit) VALUES($1,$2,'pending',$3,$4)",
      [requestId, authorId, reviewModel(), !!cached[0]]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }

  try {
    let review;
    let usage: unknown = null;
    if (cached[0]) {
      const { combined: _combined, model, rubricVersion: _rubric, ...raw } = cached[0].review;
      review = assessReview(raw, initial.content, model);
    } else {
      const result = await requestReview(problem.data.text, {
        title: problem.data.title, subject: problem.data.subject,
        assumptions: problem.data.assumptions, steps: problem.data.steps,
        final_answer: problem.data.finalAnswer, solutionVersion: problem.solution_version,
      }, initial.content, {
        reserve: async () => {
          const current = await ownExplanation(id, authorId);
          if (current.revision !== initial.revision || current.content !== initial.content || current.state !== "reviewing") {
            throw new AppError(409, "Draft changed during review. Save and review the current revision.");
          }
          return reserveInference(authorId, "review_quote_repair");
        },
        finish: finishInference,
        fail: failInference,
      });
      review = result.review; usage = result.usage;
      await pool.query("INSERT INTO review_cache(key,review) VALUES($1,$2) ON CONFLICT(key) DO NOTHING", [key, JSON.stringify(review)]);
    }
    if (review.reference_issue) {
      review.uncertainty = true;
      if (!review.uncertainty_reason) review.uncertainty_reason = "The reference solution may be incorrect. Your explanation remains private.";
    }
    const finish = await pool.connect();
    try {
      await finish.query("BEGIN");
      const { rows: currentProblems } = await finish.query("SELECT * FROM problems WHERE id=$1 FOR UPDATE", [problem.id]);
      const p = currentProblems[0];
      if (review.reference_issue) await finish.query("UPDATE problems SET flagged=true WHERE id=$1", [problem.id]);
      const staleSolution = p.solution_version !== initial.solution_version;
      const state = staleSolution || review.uncertainty || review.reference_issue
        ? "review_uncertain" : eligible(review, p.flagged) ? "eligible" : "revision_needed";
      const changed = await finish.query(`UPDATE explanations SET state=$1,review=$2,review_started_at=NULL,review_completed_at=now(),updated_at=now()
        WHERE id=$3 AND author_id=$4 AND revision=$5 AND state='reviewing' AND content=$6
        RETURNING id`, [state, JSON.stringify(review), id, authorId, initial.revision, initial.content]);
      await finish.query("UPDATE inference_requests SET status=$2, model=$3,usage=$4 WHERE id=$1",
        [requestId, changed.rowCount ? "success" : "stale", review.model, usage && JSON.stringify(usage)]);
      await finish.query("COMMIT");
      if (!changed.rowCount) throw new AppError(409, "Draft changed during review. The old review cannot approve your new text.");
    } catch (error) { await finish.query("ROLLBACK"); throw error; }
    finally { finish.release(); }
    return presentExplanation(await ownExplanation(id, authorId));
  } catch (error) {
    const failure = error instanceof AppError ? { classification:error.classification, message:error.message, ...error.diagnostics } : { classification:"invalid_output", message:"Review unavailable: invalid or failed provider response. No assessment was completed." };
    await pool.query(`UPDATE explanations SET state='review_unavailable',review=NULL,failure=$4,review_started_at=NULL
      WHERE id=$1 AND author_id=$2 AND revision=$3 AND state='reviewing'`, [id, authorId, initial.revision, JSON.stringify(failure)]);
    const {rows:pending} = await pool.query("SELECT status FROM inference_requests WHERE id=$1",[requestId]);
    if (pending[0]?.status === "pending") await failInference(requestId,error);
    if (error instanceof AppError) throw error;
    throw new AppError(503, "Review unavailable: the provider failed or returned invalid feedback. Your draft remains saved; no approval was granted.");
  }
}

export async function publishExplanation(id: string, authorId: string) {
  const initial = await ownExplanation(id, authorId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: ps } = await client.query("SELECT * FROM problems WHERE id=$1 FOR SHARE", [initial.problem_id]);
    const { rows } = await client.query("SELECT * FROM explanations WHERE id=$1 AND author_id=$2 FOR UPDATE", [id, authorId]);
    const current = rows[0]; const problem = ps[0];
    if (!current || !problem) throw new AppError(404, "Explanation not found.");
    if (!problem.shared) throw new AppError(409,"Choose Share problem before publishing an explanation. Your saved review remains private.");
    if (problem.data.uncertainty) throw new AppError(409,"Clarify this problem before publication.");
    if (!["eligible", "published"].includes(current.state) || !current.review ||
      current.solution_version !== problem.solution_version) {
      throw new AppError(409, "Save and pass review on the current solution before publishing.");
    }
    const { combined: _combined, model, rubricVersion, ...raw } = current.review;
    const review = assessReview(raw, current.content, model);
    if (rubricVersion !== RUBRIC_VERSION || !eligible(review, problem.flagged)) {
      throw new AppError(409, "This explanation is not eligible for publication.");
    }
    const {rows:unreviewedReports} = await client.query(`SELECT id FROM reports WHERE explanation_id=$1 AND revision=$2 AND resolved_at IS NULL
      AND ( $3::timestamptz IS NULL OR created_at >= $3::timestamptz ) LIMIT 1`,[id,current.revision,current.review_completed_at]);
    if (unreviewedReports.length) throw new AppError(409,"This version was reported after its assessment. Request a fresh review before publishing.");
    const published = { content: current.content, revision: current.revision, review, solutionVersion: current.solution_version,
      publishedAt:current.published?.revision === current.revision ? current.published.publishedAt : new Date().toISOString() };
    if (current.published && current.published.revision !== current.revision) {
      // Votes assess an immutable public snapshot, not unknown replacement text.
      await client.query("DELETE FROM helpful_votes WHERE explanation_id=$1",[id]);
    }
    await client.query("UPDATE explanations SET state='published',published=$1,updated_at=now() WHERE id=$2",
      [JSON.stringify(published), id]);
    await client.query("UPDATE reports SET resolved_at=now() WHERE explanation_id=$1 AND revision=$2 AND created_at<$3",
      [id,current.revision,current.review_completed_at]);
    // Seed example text has no explanation row; genuine learner contributions on seeds qualify.
    await client.query(`INSERT INTO publication_awards(author_id,problem_id,reasoning) VALUES($1,$2,$3)
      ON CONFLICT(author_id,problem_id) DO UPDATE SET reasoning=GREATEST(publication_awards.reasoning,EXCLUDED.reasoning)`,
      [authorId,problem.id,review.reasoning]);
    await client.query("COMMIT");
    return presentExplanation(await ownExplanation(id, authorId));
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
