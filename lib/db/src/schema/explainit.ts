import { pgTable, text, integer, boolean, jsonb, timestamp, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";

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
  reviewStartedAt: timestamp("review_started_at", { withTimezone: true }),
  published: jsonb("published"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("one_explanation_per_author_problem").on(t.authorId, t.problemId)]);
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
  cacheHit: boolean("cache_hit").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
