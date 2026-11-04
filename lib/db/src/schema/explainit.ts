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
