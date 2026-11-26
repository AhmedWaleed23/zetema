import { pool } from "@workspace/db";
import { AppError } from "./openrouter";
import { failureCategory } from "./failure-category";

export async function visibleProblem(id: string, authorId?: string) {
  const { rows } = await pool.query("SELECT * FROM problems WHERE id=$1 AND (shared OR owner_id=$2)", [id, authorId ?? null]);
  if (!rows[0]) throw new AppError(404, "Problem not found.");
  return rows[0];
}
export function presentExplanation(row: any) {
  const failure = row.review ? null : row.failure ?? (row.state === "review_uncertain" ? {classification:"unknown",message:"Review unavailable. No completed assessment is recorded. Your draft remains saved."} : null);
  return {
    id: row.id, problemId: row.problem_id, problemTitle: row.problem_title,
    content: row.content, revision: row.revision,
    state: row.state === "review_uncertain" && !row.review ? "review_unavailable" : row.state, review: row.review ?? null,
    // Only the classification, message, retry time and a coarse category leave the server; validation paths stay private.
    failure: failure && {classification:failure.classification, message:failure.message, retryAfter:failure.retryAfter ?? null, category:failureCategory(failure.classification)},
    helpfulCount: row.helpful_count ?? 0, viewerHelpful:row.viewer_helpful ?? false,
    canVote:row.can_vote ?? false, underReview:row.under_review ?? false,
    authorName: row.author_name,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
export function presentPublicExplanation(row: any) {
  const snapshot = row.published;
  const feedback = snapshot.review;
  // Only approved text and score metadata are public. The author's actionable
  // AI feedback/evidence stays private even after explicit publication.
  return presentExplanation({
    ...row, ...snapshot, state: "published", failure:null,
    updated_at:snapshot.publishedAt ?? row.updated_at,
    review: {
      correctness: feedback.correctness, reasoning: feedback.reasoning,
      clarity: feedback.clarity, combined: feedback.combined,
      model: feedback.model, rubricVersion: feedback.rubricVersion,
      material_errors: [], strengths: [], improvements: [], evidence: [],
      uncertainty: false, uncertainty_reason: "", reference_issue: false,
    },
  });
}
export async function ownExplanation(id: string, authorId: string) {
  const { rows } = await pool.query(`
    SELECT e.*, p.data->>'title' AS problem_title, u.name AS author_name
    FROM explanations e JOIN problems p ON p.id=e.problem_id JOIN learners u ON u.id=e.author_id
    WHERE e.id=$1 AND e.author_id=$2`, [id, authorId]);
  if (!rows[0]) throw new AppError(404, "Explanation not found.");
  return rows[0];
}
export async function saveExplanation(problemId: string, authorId: string, content: string, expectedRevision: number) {
  await visibleProblem(problemId, authorId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize first-create requests as well as edits for this stable author/problem pair.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${authorId}:${problemId}`]);
    const { rows: problems } = await client.query("SELECT * FROM problems WHERE id=$1 FOR SHARE", [problemId]);
    if (!problems[0]) throw new AppError(404, "Problem not found.");
    const { rows } = await client.query("SELECT * FROM explanations WHERE problem_id=$1 AND author_id=$2 FOR UPDATE", [problemId, authorId]);
    const prior = rows[0];
    if ((prior?.revision ?? 0) !== expectedRevision) throw new AppError(409, "This draft changed in another tab. Reload before saving.");
    const id = prior?.id ?? crypto.randomUUID();
    if (!prior || prior.content !== content || prior.solution_version !== problems[0].solution_version) {
      const revision = expectedRevision + 1;
      await client.query(`INSERT INTO explanations(id,author_id,problem_id,content,revision,solution_version)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE
        SET content=$4,revision=$5,solution_version=$6,state='draft',review=NULL,failure=NULL,review_started_at=NULL,updated_at=now()`,
        [id, authorId, problemId, content, revision, problems[0].solution_version]);
      await client.query("INSERT INTO explanation_revisions(explanation_id,revision,content,solution_version) VALUES($1,$2,$3,$4)",
        [id, revision, content, problems[0].solution_version]);
    }
    await client.query("COMMIT");
    return presentExplanation(await ownExplanation(id, authorId));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
