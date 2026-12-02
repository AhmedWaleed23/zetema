import { type ReactNode, useEffect, useState } from "react";

// Test-only replacement for @clerk/react used by tests/e2e/vite.e2e.config.ts.
// Identity is a cookie that the harness API reads; no real accounts are involved.
const NAME_RE = /^[A-Za-z0-9_-]{1,40}$/;
const read = () => /(?:^|;\s*)e2e_user=([A-Za-z0-9_-]{1,40})/.exec(document.cookie)?.[1] ?? null;
const write = (name: string | null) => { document.cookie = name ? `e2e_user=${name}; path=/` : "e2e_user=; path=/; max-age=0"; };

export function ClerkProvider({ children }: { children: ReactNode }) { return <>{children}</>; }
export function ClerkLoading() { return null; }
export function ClerkFailed() { return null; }
export function ClerkLoaded({ children }: { children: ReactNode }) { return <>{children}</>; }
export function Show({ when, children }: { when: "signed-in" | "signed-out"; children: ReactNode }) {
  return (when === "signed-in") === !!read() ? <>{children}</> : null;
}
export const useAuth = () => ({ isLoaded: true, isSignedIn: !!read() });
export const useUser = () => { const name = read(); return { user: name ? { id: `e2e-${name}`, firstName: name, username: name, primaryEmailAddress: null } : null }; };
export const useClerk = () => ({
  addListener: () => () => {},
  signOut: ({ redirectUrl }: { redirectUrl?: string } = {}) => { write(null); window.location.assign(redirectUrl || "/"); },
});
function Entry({ title }: { title: string }) {
  const params = new URLSearchParams(window.location.search);
  const rawLearner = params.get("learner")?.trim() ?? "";
  const validLearner = NAME_RE.test(rawLearner) ? rawLearner : "";
  const auto = params.get("auto") === "1";
  const rawNext = params.get("next") ?? "";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";
  const [name, setName] = useState(validLearner);

  useEffect(() => {
    if (validLearner && auto) {
      write(validLearner);
      window.location.replace(safeNext || "/home");
    }
  }, [validLearner, auto, safeNext]);

  return (
    <form className="w-80 space-y-3 rounded-3xl border bg-card p-6" onSubmit={(e) => { e.preventDefault(); if (NAME_RE.test(name)) { write(name); window.location.assign(safeNext || "/explore"); } }}>
      <h1 className="font-display text-xl font-bold">{title}</h1>
      <p className="text-sm text-muted-foreground">Local UI harness. Pick any test learner name; this is not Clerk.</p>
      <label className="block text-sm font-semibold" htmlFor="harness-name">Test learner name</label>
      <input id="harness-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border bg-background p-2" />
      <button type="submit" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Continue</button>
    </form>
  );
}
export const SignIn = () => <Entry title="Zetema local preview" />;
export const SignUp = () => <Entry title="Zetema local sign-up" />;
