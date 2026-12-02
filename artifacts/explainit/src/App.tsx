import { type ReactNode, useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ClerkProvider, SignIn, SignUp, Show, useClerk, useAuth, ClerkLoading, ClerkFailed, ClerkLoaded } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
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
import { APP_NAME } from "@/components/brand";
import { errStatus } from "@/lib/explain";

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

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

const ink = "hsl(230 28% 14%)";
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(276 48% 34%)",
    colorForeground: ink,
    colorMutedForeground: "hsl(230 12% 40%)",
    colorDanger: "hsl(2 70% 48%)",
    colorBackground: "hsl(40 45% 99%)",
    colorInput: "hsl(40 38% 96%)",
    colorInputForeground: ink,
    colorNeutral: ink,
    fontFamily: "'DM Sans', sans-serif",
    borderRadius: "0.85rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[hsl(40_45%_99%)] rounded-3xl w-[440px] max-w-full overflow-hidden border border-[hsl(36_22%_86%)] shadow-none",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[hsl(230_28%_14%)] font-extrabold text-2xl",
    headerSubtitle: "text-[hsl(230_12%_40%)]",
    socialButtonsBlockButtonText: "text-[hsl(230_28%_14%)] font-medium",
    formFieldLabel: "text-[hsl(230_28%_14%)] font-medium",
    footerActionLink: "text-[hsl(276_48%_34%)] font-semibold",
    footerActionText: "text-[hsl(230_12%_40%)]",
    dividerText: "text-[hsl(230_12%_40%)]",
    identityPreviewEditButton: "text-[hsl(276_48%_34%)]",
    formFieldSuccessText: "text-[hsl(152_55%_30%)]",
    alertText: "text-[hsl(230_28%_14%)]",
    logoBox: "justify-center",
    logoImage: "h-11 w-11",
    socialButtonsBlockButton: "border border-[hsl(36_22%_86%)] bg-[hsl(40_38%_96%)] rounded-full",
    formButtonPrimary: "bg-[hsl(276_48%_34%)] text-[hsl(40_45%_98%)] rounded-full font-semibold",
    formFieldInput: "bg-[hsl(40_38%_96%)] border border-[hsl(36_20%_80%)] text-[hsl(230_28%_14%)] rounded-xl",
    footerAction: "justify-center",
    dividerLine: "bg-[hsl(36_22%_86%)]",
    alert: "border border-[hsl(36_22%_86%)] bg-[hsl(42_90%_92%)]",
    otpCodeFieldInput: "border border-[hsl(36_20%_80%)] text-[hsl(230_28%_14%)]",
    formFieldRow: "gap-2",
    main: "gap-5",
  },
};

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

function SignInPage() {
  return <AuthFrame><AuthAvailability><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></AuthAvailability></AuthFrame>;
}

function SignUpPage() {
  return <AuthFrame><AuthAvailability><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></AuthAvailability></AuthFrame>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);
  return null;
}

function HomeRedirect() {
  const { isLoaded, isSignedIn } = useAuth();
  // Public content must not wait for authentication. Keep the same Landing
  // mounted as Clerk loads or fails so the selected example stage survives.
  return isLoaded && isSignedIn ? <Redirect to="/home" /> : <Landing />;
}

function Protected({ children }: { children: ReactNode }) {
  return (
    <>
      <Show when="signed-in"><AppShell>{children}</AppShell></Show>
      <Show when="signed-out"><Redirect to="/" /></Show>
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

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: `Welcome back to ${APP_NAME}`, subtitle: "Sign in to keep practising" } },
        signUp: { start: { title: `Join ${APP_NAME}`, subtitle: "Understand it. Keep the idea yours." } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <Router />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
