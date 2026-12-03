import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { getAuth } from "@clerk/express";

const REVIEWER_COOKIE = "zetema_reviewer";
const REVIEWER_ID_RE = /^rev_[a-f0-9]{12}$/;
const REVIEWER_TTL_SECONDS = 7 * 24 * 60 * 60;
const FALLBACK_RUNTIME_SECRET = randomBytes(32).toString("hex");

export function reviewerAccessEnabled(): boolean {
  return process.env.EXPLAINIT_REVIEWER_ACCESS === "1";
}

export function clerkEnabled(): boolean {
  return Boolean(process.env.CLERK_SECRET_KEY && process.env.CLERK_PUBLISHABLE_KEY);
}

function signingKey(): Buffer {
  const seed =
    process.env.EXPLAINIT_REVIEWER_SECRET ||
    process.env.OWNER_METRICS_TOKEN ||
    process.env.DATABASE_URL ||
    FALLBACK_RUNTIME_SECRET;
  return createHash("sha256").update(`zetema-reviewer-cookie-v1:${seed}`).digest();
}

function signPayload(payload: string): string {
  return createHmac("sha256", signingKey()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function getReviewerId(req: Request): string | null {
  if (!reviewerAccessEnabled()) return null;
  const raw = parseCookies(req)[REVIEWER_COOKIE];
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, expRaw, sig] = parts;
  if (!id || !expRaw || !sig || !REVIEWER_ID_RE.test(id)) return null;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp <= Math.floor(Date.now() / 1000)) return null;
  const expected = signPayload(`${id}.${expRaw}`);
  if (!safeEqual(sig, expected)) return null;
  return id;
}

export function createReviewerId(): string {
  return `rev_${randomBytes(6).toString("hex")}`;
}

function isSecureRequest(req: Request): boolean {
  const proto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return Boolean(req.secure || proto === "https");
}

export function setReviewerCookie(req: Request, res: Response, id: string): void {
  const exp = Math.floor(Date.now() / 1000) + REVIEWER_TTL_SECONDS;
  const payload = `${id}.${exp}`;
  const value = `${payload}.${signPayload(payload)}`;
  const attrs = [
    `${REVIEWER_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${REVIEWER_TTL_SECONDS}`,
  ];
  if (isSecureRequest(req)) attrs.push("Secure");
  res.append("Set-Cookie", attrs.join("; "));
}

export function clearReviewerCookie(req: Request, res: Response): void {
  const attrs = [
    `${REVIEWER_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isSecureRequest(req)) attrs.push("Secure");
  res.append("Set-Cookie", attrs.join("; "));
}

function clerkUserId(req: Request): string | null {
  try {
    const id = getAuth(req)?.userId;
    return typeof id === "string" && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

export function resolveUserId(req: Request): string | null {
  return clerkUserId(req) ?? getReviewerId(req);
}

export function resolveUserDisplayName(req: Request): string {
  if (clerkUserId(req)) return "Learner";
  if (getReviewerId(req)) return "Reviewer";
  return "Learner";
}

export function isSameOriginWrite(req: Request): boolean {
  const origin = req.get("origin");
  if (!origin) return true;
  const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
