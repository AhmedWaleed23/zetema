import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { AppError } from "./openrouter";
import { visibleProblem } from "./explanation-store";

export const reportSql = `EXISTS(SELECT 1 FROM reports r WHERE r.explanation_id=e.id AND r.revision=(e.published->>'revision')::int AND r.resolved_at IS NULL)`;
export const activeSql = `p.shared AND NOT p.flagged AND e.published IS NOT NULL
  AND (e.published->>'solutionVersion')::int=p.solution_version
  AND NOT COALESCE((p.data->>'uncertainty')::boolean,false)`;

export async function helpful(id: string, voter: string, revision: number, value: boolean) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const {rows} = await client.query(`SELECT e.*,p.shared,p.flagged,p.solution_version current_solution,
      ${reportSql} under_review FROM explanations e JOIN problems p ON p.id=e.problem_id WHERE e.id=$1 FOR UPDATE OF e`,[id]);
    const e = rows[0];
    if (!e || (!e.shared && e.author_id !== voter)) throw new AppError(404,"Explanation not found.");
    if (e.author_id === voter) throw new AppError(400,"You cannot vote for your own explanation.");
    if (value) {
      if (!e.shared || e.flagged || !e.published || e.under_review ||
        e.published.solutionVersion !== e.current_solution || e.published.revision !== revision) {
        throw new AppError(409,"This published version is not eligible for helpful votes. Refresh to see its current state.");
      }
      await client.query(`INSERT INTO helpful_votes(explanation_id,author_id,voter_id,revision)
        VALUES($1,$2,$3,$4) ON CONFLICT(explanation_id,voter_id) DO NOTHING`,[id,e.author_id,voter,revision]);
    } else await client.query("DELETE FROM helpful_votes WHERE explanation_id=$1 AND voter_id=$2",[id,voter]);
    await client.query("COMMIT");
    return {message:value ? "Marked helpful." : "Helpful vote removed; vote XP recalculated."};
  } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
}
export async function report(owner: string, input: {problemId:string;reason:string;explanationId?:string;revision?:number}) {
  await visibleProblem(input.problemId,owner);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Bounded private feedback; no report content is ever returned to other learners.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`reports:${owner}`]);
    const {rows:count} = await client.query("SELECT count(*)::int n FROM reports WHERE reporter_id=$1 AND created_at>now()-interval '1 day'",[owner]);
    if (count[0].n >= 20) throw new AppError(429,"Daily reporting limit reached.","application_rate_limit");
    if (input.explanationId) {
      const {rows} = await client.query("SELECT * FROM explanations WHERE id=$1 AND problem_id=$2 FOR UPDATE",[input.explanationId,input.problemId]);
      if (!rows[0]?.published || rows[0].published.revision !== input.revision) throw new AppError(409,"Published explanation changed. Refresh before reporting.");
      const {rowCount} = await client.query("SELECT id FROM reports WHERE reporter_id=$1 AND explanation_id=$2 AND revision=$3",[owner,input.explanationId,input.revision]);
      if (rowCount) throw new AppError(409,"You have already reported this version.");
    } else {
      await client.query("UPDATE problems SET flagged=true WHERE id=$1",[input.problemId]);
    }
    await client.query("INSERT INTO reports(id,reporter_id,problem_id,explanation_id,revision,reason) VALUES($1,$2,$3,$4,$5,$6)",
      [randomUUID(),owner,input.problemId,input.explanationId ?? null,input.revision ?? null,input.reason]);
    await client.query("COMMIT");
    return {message:input.explanationId ? "Report saved privately. This version is under review and excluded from recommendations." : "Reference error reported privately. Publication is paused for this problem."};
  } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
}

export async function rewards(onlyId?: string) {
  const {rows} = await pool.query(`WITH vote_counts AS (
    SELECT e.author_id,e.problem_id,count(*)::int n FROM helpful_votes v
    JOIN explanations e ON e.id=v.explanation_id JOIN problems p ON p.id=e.problem_id
    WHERE ${activeSql} AND NOT ${reportSql} AND v.voter_id<>e.author_id
    AND v.revision=(e.published->>'revision')::int GROUP BY e.author_id,e.problem_id
  ), vote_xp AS (
    SELECT author_id,sum(LEAST(20,2*n))::int xp FROM vote_counts GROUP BY author_id
  ), distinct_helpers AS (
    SELECT e.author_id,count(DISTINCT v.voter_id)::int n FROM helpful_votes v
    JOIN explanations e ON e.id=v.explanation_id JOIN problems p ON p.id=e.problem_id
    WHERE ${activeSql} AND NOT ${reportSql} AND v.voter_id<>e.author_id AND v.revision=(e.published->>'revision')::int
    GROUP BY e.author_id
  ), pubs AS (
    SELECT author_id,count(*)::int n,count(*) FILTER (WHERE reasoning>=4)::int clear FROM publication_awards GROUP BY author_id
  )
  SELECT u.id,u.name,COALESCE(pubs.n,0)*20 publication_xp,COALESCE(vote_xp.xp,0) vote_xp,
    COALESCE(pubs.n,0) publications,COALESCE(pubs.clear,0) clear,COALESCE(h.n,0) helpers
  FROM learners u LEFT JOIN pubs ON pubs.author_id=u.id LEFT JOIN vote_xp ON vote_xp.author_id=u.id
  LEFT JOIN distinct_helpers h ON h.author_id=u.id WHERE ($1::text IS NULL OR u.id=$1)`,[onlyId ?? null]);
  return rows.map(r => {
    const publicationXp = Number(r.publication_xp),voteXp=Number(r.vote_xp),xp=publicationXp+voteXp;
    return {id:r.id,name:r.name,publicationXp,voteXp,xp,level:1+Math.floor(xp/100),progress:xp%100,
      badges:[...(r.publications>=1 ? ["First Explanation"] : []),...(r.clear>=3 ? ["Clear Thinker"] : []),...(r.helpers>=5 ? ["Community Helper"] : [])]};
  }).filter(r => onlyId || r.xp>0).sort((a,b) => b.xp-a.xp || a.id.localeCompare(b.id,"en"));
}
