import { type ReactNode, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SignIn, SignUp, ClerkLoading, ClerkFailed, ClerkLoaded } from "@clerk/react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Route, Switch, Redirect, Link, useLocation, Router as WouterRouter } from "wouter";
import { ErrorBoundary } from "@/components/error-boundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import Explore from "@/pages/explore";
import ProblemPage from "@/pages/problem";
import Contributions from "@/pages/contributions";
import SubmitPage from "@/pages/submit";
import LeaderboardPage from "@/pages/leaderboard";
import WorkspacePage from "@/pages/workspace";
import HomePage from "@/pages/home";
import RecordPage from "@/pages/record";
import { AppShell } from "@/components/app-shell";
import { APP_NAME, LogoMark } from "@/components/brand";
import { AppAuthProvider, AuthShow, hasClerk, useAppAuth } from "@/lib/auth";
import { basePath, errStatus } from "@/lib/explain";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry(failureCount, error) {
        const status = errStatus(error);
        if (status !== undefined && status >= 400 && status < 500 && status !== 408) {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="paper-dots flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10">{children}</div>;
}

function AuthUnavailable() {
  return (
    <div className="max-w-sm text-center">
      <h1 className="font-display text-2xl font-bold">Sign-in is unavailable</h1>
      <p role="status" className="mt-3 text-sm text-muted-foreground">Please try again. You can still explore the example without an account.</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground">Retry sign-in</button>
      <Link href="/" className="mt-4 block text-sm underline">Back to the example</Link>
    </div>
  );
}

function AuthLoading() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timeout = window.setTimeout(() => setTimedOut(true), 8000);
    return () => window.clearTimeout(timeout);
  }, []);
  return timedOut ? <AuthUnavailable /> : <p role="status">Loading sign-in…</p>;
}

function AuthAvailability({ children }: { children: ReactNode }) {
  return (
    <>
      <ClerkLoading><AuthLoading /></ClerkLoading>
      <ClerkFailed><AuthUnavailable /></ClerkFailed>
      <ClerkLoaded>{children}</ClerkLoaded>
    </>
  );
}

function ReviewerEntryCard() {
  const { reviewerAccessEnabled, enterReviewerMode, enteringReviewer, reviewerError } = useAppAuth();
  if (!reviewerAccessEnabled) return null;
  return (
    <div className="w-[440px] max-w-full rounded-3xl border border-[#E4DDD0] bg-[hsl(40_45%_99%)] p-6 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center">
        <LogoMark className="h-10 w-10" />
      </div>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-primary">Instant Reviewer Access</p>
      <h1 className="font-display mt-1 text-2xl font-extrabold text-[#171B2C]">Try {APP_NAME} in one click</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Start an isolated private workspace immediately—no sign-up needed. Full Python execution, live AI tutor, and solo transfer checks included.
      </p>
      <button
        type="button"
        disabled={enteringReviewer}
        onClick={() => void enterReviewerMode()}
        data-testid="button-reviewer-enter"
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
      >
        {enteringReviewer ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {enteringReviewer ? "Opening workspace…" : "Continue as Reviewer (No Account)"}
        {!enteringReviewer ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
      </button>
      {reviewerError && <p role="alert" className="mt-3 text-xs font-medium text-destructive">{reviewerError}</p>}
      <Link href="/" className="mt-4 inline-block text-xs text-muted-foreground underline hover:text-foreground">Back to overview</Link>
    </div>
  );
}

function AuthPortal({ mode }: { mode: "sign-in" | "sign-up" }) {
  const { isLoaded, isSignedIn, reviewerAccessEnabled } = useAppAuth();
  if (isLoaded && isSignedIn) return <Redirect to="/home" />;
  return (
    <AuthFrame>
      <div className="flex w-full flex-col items-center gap-5">
        <ReviewerEntryCard />
        {hasClerk ? (
          <>
            {reviewerAccessEnabled && (
              <div className="flex w-[440px] max-w-full items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
                <span className="h-px flex-1 bg-[#E4DDD0]" />
                <span>or sign in with an account</span>
                <span className="h-px flex-1 bg-[#E4DDD0]" />
              </div>
            )}
            <AuthAvailability>
              {mode === "sign-in" ? (
                <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
              ) : (
                <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
              )}
            </AuthAvailability>
          </>
        ) : !isLoaded ? (
          <p role="status" className="text-sm text-muted-foreground">Loading access options…</p>
        ) : !reviewerAccessEnabled ? (
          <AuthUnavailable />
        ) : null}
      </div>
    </AuthFrame>
  );
}

function SignInPage() {
  return <AuthPortal mode="sign-in" />;
}

function SignUpPage() {
  return <AuthPortal mode="sign-up" />;
}

function HomeRedirect() {
  const { isLoaded, isSignedIn } = useAppAuth();
  // Public content must not wait for authentication. Keep the same Landing
  // mounted as auth loads so the selected example stage survives.
  return isLoaded && isSignedIn ? <Redirect to="/home" /> : <Landing />;
}

function Protected({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthShow when="signed-in"><AppShell>{children}</AppShell></AuthShow>
      <AuthShow when="signed-out"><Redirect to="/" /></AuthShow>
    </>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={HomeRedirect} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        <Route path="/home"><Protected><HomePage /></Protected></Route>
        <Route path="/explore"><Protected><Explore /></Protected></Route>
        <Route path="/problems/:id"><Protected><ProblemPage /></Protected></Route>
        <Route path="/contributions"><Protected><Contributions /></Protected></Route>
        <Route path="/submit"><Protected><SubmitPage /></Protected></Route>
        <Route path="/leaderboard"><Protected><LeaderboardPage /></Protected></Route>
        <Route path="/practice/problem/:problemId"><Protected><WorkspacePage /></Protected></Route>
        <Route path="/practice/submission/:submissionId"><Protected><WorkspacePage /></Protected></Route>
        <Route path="/practice/:id"><Protected><WorkspacePage /></Protected></Route>
        <Route path="/record"><Protected><RecordPage /></Protected></Route>
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <QueryClientProvider client={queryClient}>
        <AppAuthProvider>
          <TooltipProvider>
            <Router />
            <Toaster />
          </TooltipProvider>
        </AppAuthProvider>
      </QueryClientProvider>
    </WouterRouter>
  );
}

export default App;
