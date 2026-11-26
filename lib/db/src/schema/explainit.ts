import { pgTable, text, integer, boolean, jsonb, timestamp, uniqueIndex, primaryKey, check, foreignKey, unique } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const learners = pgTable("learners", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const problems = pgTable("problems", {
  id: text("id").primaryKey(),
  data: jsonb("data").notNull(),
  solutionVersion: integer("solution_version").default(1).notNull(),
  flagged: boolean("flagged").default(false).notNull(),
  ownerId: text("owner_id").references(() => learners.id),
  shared: boolean("shared").default(false).notNull(),
  textHash: text("text_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const explanations = pgTable("explanations", {
  id: text("id").primaryKey(),
  authorId: text("author_id").notNull().references(() => learners.id),
  problemId: text("problem_id").notNull().references(() => problems.id),
  content: text("content").notNull(),
  revision: integer("revision").notNull(),
  solutionVersion: integer("solution_version").notNull(),
  state: text("state").default("draft").notNull(),
  review: jsonb("review"),
  failure: jsonb("failure"),
  reviewStartedAt: timestamp("review_started_at", { withTimezone: true }),
  reviewCompletedAt: timestamp("review_completed_at", {withTimezone:true}),
  published: jsonb("published"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("one_explanation_per_author_problem").on(t.authorId, t.problemId),
  unique("explanation_author_identity").on(t.id,t.authorId)]);
export const explanationRevisions = pgTable("explanation_revisions", {
  explanationId: text("explanation_id").notNull().references(() => explanations.id),
  revision: integer("revision").notNull(),
  content: text("content").notNull(),
  solutionVersion: integer("solution_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({columns: [t.explanationId, t.revision]})]);
export const reviewCache = pgTable("review_cache", {
  key: text("key").primaryKey(),
  review: jsonb("review").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const inferenceRequests = pgTable("inference_requests", {
  id: text("id").primaryKey(),
  authorId: text("author_id").notNull().references(() => learners.id),
  status: text("status").notNull(),
  model: text("model").notNull(),
  usage: jsonb("usage"),
  failure: jsonb("failure"),
  kind: text("kind").default("review").notNull(),
  cacheHit: boolean("cache_hit").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const uploads = pgTable("uploads", {
  id:text("id").primaryKey(),
  ownerId:text("owner_id").notNull().references(() => learners.id),
  objectPath:text("object_path").notNull(),
  size:integer("size").notNull(),
  contentType:text("content_type").notNull(),
  transcription:jsonb("transcription"),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
});
export const submissions = pgTable("submissions", {
  id:text("id").primaryKey(),
  ownerId:text("owner_id").notNull().references(() => learners.id),
  text:text("text").notNull(),
  uploadId:text("upload_id").references(() => uploads.id),
  problemId:text("problem_id").references(() => problems.id),
  state:text("state").default("confirmed").notNull(),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
});
export const helpfulVotes = pgTable("helpful_votes", {
  explanationId:text("explanation_id").notNull().references(() => explanations.id),
  authorId:text("author_id").notNull().references(() => learners.id),
  voterId:text("voter_id").notNull().references(() => learners.id),
  revision:integer("revision").notNull(),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
}, t => [primaryKey({columns:[t.explanationId,t.voterId]}),
  foreignKey({columns:[t.explanationId,t.authorId],foreignColumns:[explanations.id,explanations.authorId]}),
  check("no_self_vote", sql`${t.authorId} <> ${t.voterId}`)]);
export const publicationAwards = pgTable("publication_awards", {
  authorId:text("author_id").notNull().references(() => learners.id),
  problemId:text("problem_id").notNull().references(() => problems.id),
  reasoning:integer("reasoning").notNull(),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
}, t => [primaryKey({columns:[t.authorId,t.problemId]})]);
export const reports = pgTable("reports", {
  id:text("id").primaryKey(),
  reporterId:text("reporter_id").notNull().references(() => learners.id),
  problemId:text("problem_id").notNull().references(() => problems.id),
  explanationId:text("explanation_id").references(() => explanations.id),
  revision:integer("revision"),
  reason:text("reason").notNull(),
  resolvedAt:timestamp("resolved_at",{withTimezone:true}),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
});
export const tutorSessions = pgTable("tutor_sessions", {
  id:text("id").primaryKey(),
  ownerId:text("owner_id").notNull().references(() => learners.id),
  problemId:text("problem_id").references(() => problems.id),
  submissionId:text("submission_id").references(() => submissions.id),
  parentId:text("parent_id"),
  kind:text("kind").default("original").notNull(),
  packId:text("pack_id"),
  variantId:text("variant_id"),
  attempt:integer("attempt").default(1).notNull(),
  mode:text("mode").notNull(),
  stage:text("stage").default("working").notNull(),
  problemText:text("problem_text").notNull(),
  draft:text("draft").default("").notNull(),
  revision:integer("revision").default(0).notNull(),
  // Private tutor material: reference, reveal ledger, pending expectations and evidence. Never returned raw.
  state:jsonb("state").notNull(),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
  updatedAt:timestamp("updated_at", {withTimezone:true}).defaultNow().notNull(),
});
export const tutorTurns = pgTable("tutor_turns", {
  id:text("id").notNull(),
  sessionId:text("session_id").notNull().references(() => tutorSessions.id),
  ownerId:text("owner_id").notNull().references(() => learners.id),
  seq:integer("seq").notNull(),
  revision:integer("revision").notNull(),
  kind:text("kind").notNull(),
  status:text("status").notNull(),
  request:jsonb("request").notNull(),
  // Learner-visible reply exactly as delivered; null until delivered.
  reply:jsonb("reply"),
  // Private assessment and evidence for this turn.
  evidence:jsonb("evidence"),
  createdAt:timestamp("created_at", {withTimezone:true}).defaultNow().notNull(),
  completedAt:timestamp("completed_at", {withTimezone:true}),
}, t => [primaryKey({columns:[t.sessionId,t.id]})]);
export const solutionExposures = pgTable("solution_exposures", {
  ownerId:text("owner_id").notNull().references(() => learners.id),
  problemId:text("problem_id").notNull().references(() => problems.id),
  firstSeenAt:timestamp("first_seen_at", {withTimezone:true}).defaultNow().notNull(),
}, t => [primaryKey({columns:[t.ownerId,t.problemId]})]);
export const tutorPlans = pgTable("tutor_plans", {
  id:text("id").primaryKey(),
  // Null for a reviewed plan attached to a shared problem; otherwise private to its owner.
  ownerId:text("owner_id").references(() => learners.id),
  key:text("key").notNull(),
  status:text("status").notNull(),
  // Identifies the preparation run allowed to write its result, so a slow older run cannot overwrite a newer one.
  job:text("job").notNull(),
  plan:jsonb("plan"),
  checks:jsonb("checks"),
  failure:jsonb("failure"),
  model:text("model"),
  attempts:integer("attempts").default(1).notNull(),
  startedAt:timestamp("started_at", {withTimezone:true}).defaultNow().notNull(),
  completedAt:timestamp("completed_at", {withTimezone:true}),
}, t => [unique("one_plan_per_owner_and_text").on(t.ownerId, t.key)]);
